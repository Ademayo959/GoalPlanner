"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { aiConfigured, summarizeDay, summarizeWeek } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { weekday, weekStart } from "@/lib/dates";
import { ensureDay } from "@/lib/data";
import { endRecovery, generatePlan, startRecovery, swapTask } from "@/lib/plan";
import { db, must } from "@/lib/supabase";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function checkDate(date: string) {
  if (!DATE_RE.test(date)) throw new Error("Invalid date");
}
function cleanTitle(title: string) {
  const t = title.trim().slice(0, 200);
  if (!t) throw new Error("Title is required");
  return t;
}
function refreshAll() {
  revalidatePath("/", "layout");
}

export async function toggleTask(id: string, done: boolean) {
  await requireAuth();
  must(await db().from("tasks").update({ done }).eq("id", id));
  refreshAll();
}

export async function addTask(date: string, title: string, goalId: string | null) {
  await requireAuth();
  checkDate(date);
  await ensureDay(date);
  must(
    await db()
      .from("tasks")
      .insert({ date, title: cleanTitle(title), goal_id: goalId || null, source: "manual", sort: 100 }),
  );
  refreshAll();
}

export async function updateTask(id: string, title: string, goalId: string | null) {
  await requireAuth();
  must(await db().from("tasks").update({ title: cleanTitle(title), goal_id: goalId || null }).eq("id", id));
  refreshAll();
}

export async function deleteTask(id: string) {
  await requireAuth();
  must(await db().from("tasks").delete().eq("id", id));
  refreshAll();
}

export async function generateDayPlan(date: string) {
  await requireAuth();
  checkDate(date);
  try {
    await generatePlan(date);
  } catch (err) {
    console.error(err);
    return { error: "Couldn't reach Gemini. Your habits were added; try again in a minute." };
  }
  refreshAll();
  return {};
}

export async function swapTaskAction(id: string) {
  await requireAuth();
  try {
    await swapTask(id);
  } catch (err) {
    console.error(err);
    return { error: "Couldn't get another suggestion right now. Try again in a minute." };
  }
  refreshAll();
  return {};
}

export async function setRecovery(date: string, on: boolean) {
  await requireAuth();
  checkDate(date);
  try {
    if (on) await startRecovery(date);
    else await endRecovery(date);
  } catch (err) {
    console.error(err);
    refreshAll();
    return { error: on ? "Recovery mode is on, but the coach couldn't pick a task." : "Couldn't rebuild the plan. Try again." };
  }
  refreshAll();
  return {};
}

export async function confirmPlan(date: string) {
  await requireAuth();
  checkDate(date);
  await ensureDay(date);
  must(await db().from("days").update({ plan_status: "confirmed" }).eq("date", date));
  refreshAll();
}

/** End-of-day check-in. Saves the note, writes the AI summary in the background, then goes to tomorrow's plan. */
export async function checkIn(date: string, note: string) {
  await requireAuth();
  checkDate(date);
  await ensureDay(date);
  must(
    await db()
      .from("days")
      .update({ note: note.trim().slice(0, 2000), checked_in_at: new Date().toISOString() })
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
  redirect("/plan");
}
