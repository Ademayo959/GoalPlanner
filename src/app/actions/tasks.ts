"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { safe, type Result } from "@/lib/action";
import { aiConfigured, parseDayLog, summarizeDay, summarizeWeek } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { weekday, weekStart } from "@/lib/dates";
import { ensureDay, getGoals, getTasks } from "@/lib/data";
import { endRecovery, generatePlan, startRecovery, swapTask } from "@/lib/plan";
import { db, must } from "@/lib/supabase";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[0-9a-f-]{36}$/i;

function checkDate(date: string) {
  if (!DATE_RE.test(date)) throw new Error("Invalid date");
}
function checkId(id: string | null) {
  if (id !== null && !ID_RE.test(id)) throw new Error("Invalid id");
}
function cleanTitle(title: string) {
  const t = String(title ?? "").trim().slice(0, 200);
  if (!t) throw new Error("Title is required");
  return t;
}
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export type Timing = { start_time: string | null; duration_min: number | null };
function cleanTiming(t?: Partial<Timing>): Timing {
  const start = String(t?.start_time ?? "").slice(0, 5);
  const dur = Number(t?.duration_min);
  return {
    start_time: TIME_RE.test(start) ? start : null,
    duration_min: Number.isInteger(dur) && dur >= 5 && dur <= 480 ? dur : null,
  };
}
function refreshAll() {
  revalidatePath("/", "layout");
}

export async function toggleTask(id: string, done: boolean): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    checkId(id);
    const task = must(await db().from("tasks").update({ done: Boolean(done) }).eq("id", id).select("opportunity_id").single<{ opportunity_id: string | null }>());
    // Ticking an application block marks the opportunity as applied (and un-ticking puts it back).
    if (task?.opportunity_id) {
      must(
        await db()
          .from("opportunities")
          .update(done ? { status: "applied", applied_at: new Date().toISOString() } : { status: "scheduled", applied_at: null })
          .eq("id", task.opportunity_id),
      );
    }
    refreshAll();
  }, "Couldn't save that tick. Try again.");
}

export async function addTask(date: string, title: string, goalId: string | null, timing?: Partial<Timing>): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    checkDate(date);
    checkId(goalId || null);
    await ensureDay(date);
    must(
      await db()
        .from("tasks")
        .insert({ date, title: cleanTitle(title), goal_id: goalId || null, source: "manual", sort: 100, ...cleanTiming(timing) }),
    );
    refreshAll();
  }, "Couldn't add the task. Try again.");
}

export async function updateTask(id: string, title: string, goalId: string | null, timing?: Partial<Timing>): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    checkId(id);
    checkId(goalId || null);
    must(
      await db()
        .from("tasks")
        .update({ title: cleanTitle(title), goal_id: goalId || null, ...cleanTiming(timing) })
        .eq("id", id),
    );
    refreshAll();
  }, "Couldn't save the task. Try again.");
}

export async function deleteTask(id: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    checkId(id);
    const task = must(await db().from("tasks").delete().eq("id", id).select("opportunity_id, done").maybeSingle<{ opportunity_id: string | null; done: boolean }>());
    // Deleting an unfinished application block puts the opportunity back in the queue.
    if (task?.opportunity_id && !task.done) {
      must(await db().from("opportunities").update({ status: "new" }).eq("id", task.opportunity_id).eq("status", "scheduled"));
    }
    refreshAll();
  }, "Couldn't delete the task. Try again.");
}

export async function generateDayPlan(date: string): Promise<Result> {
  await requireAuth();
  const res = await safe(async () => {
    checkDate(date);
    await generatePlan(date);
  }, "The coach couldn't plan right now (Gemini may be busy). Your habits were added; try again in a minute.");
  refreshAll();
  return res;
}

export async function swapTaskAction(id: string): Promise<Result> {
  await requireAuth();
  const res = await safe(async () => {
    checkId(id);
    await swapTask(id);
  }, "Couldn't get another suggestion right now. Try again in a minute.");
  refreshAll();
  return res;
}

export async function setRecovery(date: string, on: boolean): Promise<Result> {
  await requireAuth();
  const res = await safe(async () => {
    checkDate(date);
    if (on) await startRecovery(date);
    else await endRecovery(date);
  }, on ? "Couldn't switch to recovery mode. Try again." : "Couldn't rebuild the plan. Try again.");
  refreshAll();
  return res;
}

export async function confirmPlan(date: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    checkDate(date);
    await ensureDay(date);
    must(await db().from("days").update({ plan_status: "confirmed" }).eq("date", date));
    refreshAll();
  }, "Couldn't lock in the plan. Try again.");
}

/** End-of-day check-in. Saves the note, writes the AI summary in the background, then goes to tomorrow's plan. */
export async function checkIn(date: string, note: string): Promise<Result> {
  await requireAuth();
  const res = await safe(async () => {
    checkDate(date);
    await ensureDay(date);
    must(
      await db()
        .from("days")
        .update({ note: String(note ?? "").trim().slice(0, 2000), checked_in_at: new Date().toISOString() })
        .eq("date", date),
    );
    if (aiConfigured()) {
      after(async () => {
        try {
          await summarizeDay(date);
          if (weekday(date) === 0) await summarizeWeek(weekStart(date));
        } catch (err) {
          console.error("Summary failed", err);
        }
      });
    }
    refreshAll();
  }, "Couldn't save your check-in. Try again.");
  if (res.error) return res;
  redirect("/plan");
}

export type DayLogResult = Result & { ticked?: string[]; added?: string[]; notDone?: string[] };

/**
 * "Here's what I did today": ticks matching tasks, adds anything extra as done,
 * keeps the rest as not done, and saves the words to the day's note.
 */
export async function logDay(date: string, text: string): Promise<DayLogResult> {
  await requireAuth();
  let out: DayLogResult = {};
  const res = await safe(async () => {
    checkDate(date);
    const said = String(text ?? "").trim().slice(0, 3000);
    if (!said) return { error: "Tell the coach what you did first." };
    await ensureDay(date);
    const [tasks, goals] = await Promise.all([getTasks(date), getGoals()]);
    const log = await parseDayLog(date, said, tasks);
    const goalIds = new Set(goals.map((g) => g.id));

    if (log.done_ids.length) must(await db().from("tasks").update({ done: true }).in("id", log.done_ids));
    // Ticked application blocks count as applied.
    const apps = tasks.filter((t) => log.done_ids.includes(t.id) && t.opportunity_id).map((t) => t.opportunity_id!);
    if (apps.length) {
      must(await db().from("opportunities").update({ status: "applied", applied_at: new Date().toISOString() }).in("id", apps));
    }
    if (log.added.length) {
      must(
        await db()
          .from("tasks")
          .insert(
            log.added.map((a, i) => ({
              date,
              title: a.title.trim().slice(0, 200),
              goal_id: a.goal_id && goalIds.has(a.goal_id) ? a.goal_id : null,
              duration_min: Number.isInteger(a.duration_min) && a.duration_min! >= 5 && a.duration_min! <= 480 ? a.duration_min : null,
              source: "manual",
              done: true,
              reason: "Logged at check-in",
              sort: 200 + i,
            })),
          ),
      );
    }

    // Keep what was said in the day's note, so the daily summary and the coach remember it.
    const day = must(await db().from("days").select("note").eq("date", date).single<{ note: string }>())!;
    const note = [day.note, `What I did: ${said}`].filter(Boolean).join("\n").slice(0, 4000);
    must(await db().from("days").update({ note }).eq("date", date));

    const doneNow = new Set([...tasks.filter((t) => t.done).map((t) => t.id), ...log.done_ids]);
    out = {
      ticked: tasks.filter((t) => log.done_ids.includes(t.id)).map((t) => t.title),
      added: log.added.map((a) => a.title),
      notDone: tasks.filter((t) => !doneNow.has(t.id)).map((t) => t.title),
    };
    refreshAll();
  }, "The coach couldn't read that right now (Gemini may be busy). Tick things off by hand or try again.");
  return { ...res, ...out };
}
