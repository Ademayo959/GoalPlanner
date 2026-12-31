import "server-only";
import { aiConfigured, suggestPlan, suggestRecoveryTask, suggestReplacement } from "./ai";
import { addDays, nowTime, todayStr, weekday, weekStart, zonedTime } from "./dates";
import { ensureDay, getDay, getGoals, getHabits, getTasks } from "./data";
import { getOpenOpportunities } from "./opportunities";
import { db, must, rows } from "./supabase";
import type { Task } from "./types";

export const APPLICATIONS_PER_WEEK = 2;

/** "14:50" + 10 -> "15:00" (caps at 23:59). */
function addMinutes(time: string, mins: number) {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + mins);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

async function validGoalIds() {
  return new Set((await getGoals()).map((g) => g.id));
}

/** Application tasks in the Monday-Sunday week containing `date`. */
export async function applicationsThisWeek(date: string) {
  const from = weekStart(date);
  const list: Pick<Task, "id" | "date" | "done" | "opportunity_id">[] = rows(
    await db()
      .from("tasks")
      .select("id, date, done, opportunity_id")
      .not("opportunity_id", "is", null)
      .gte("date", from)
      .lte("date", addDays(from, 6)),
  );
  // Also count opportunities marked "Applied" directly on the Apply tab without a task this week.
  const taskOpps = new Set(list.map((t) => t.opportunity_id));
  const direct: { id: string }[] = rows(
    await db()
      .from("opportunities")
      .select("id")
      .eq("status", "applied")
      .gte("applied_at", zonedTime(from, "00:00").toISOString())
      .lt("applied_at", zonedTime(addDays(from, 7), "00:00").toISOString()),
  );
  const extra = direct.filter((o) => !taskOpps.has(o.id)).length;
  const done = list.filter((t) => t.done).length + extra;
  return { done, planned: list.length + extra, list };
}

/** Text block telling the planner how the weekly application target stands. */
async function applicationsBrief(date: string, alreadyToday: boolean) {
  const [week, open] = await Promise.all([applicationsThisWeek(date), getOpenOpportunities()]);
  // Only offer opportunities that are still open on this date, nearest deadline first.
  const unscheduled = open.filter((o) => o.status === "new" && (!o.deadline || o.deadline >= date)).slice(0, 6);
  const remaining = Math.max(0, APPLICATIONS_PER_WEEK - week.planned);
  const lines = [
    "## APPLICATIONS",
    `Target: at least ${APPLICATIONS_PER_WEEK} applications a week. This week: ${week.done} done, ${week.planned} planned.`,
  ];
  if (alreadyToday) lines.push("Today already has an application block. Don't add another.");
  else if (remaining === 0) lines.push("The weekly target is covered. Don't add an application block.");
  else if (!unscheduled.length) lines.push("No unscheduled opportunities right now. Don't add an application block.");
  else {
    lines.push(
      `${remaining} more needed this week. If this is a free or light day, add ONE application block (about 60 min).`,
      "Pick the most urgent deadline first. Unscheduled opportunities:",
      ...unscheduled.map((o) => `- [opportunity_id:${o.id}] ${o.title}${o.deadline ? ` (deadline ${o.deadline})` : ""}`),
    );
  }
  return { text: lines.join("\n"), allowedIds: new Set(unscheduled.map((o) => o.id)), url: new Map(open.map((o) => [o.id, o.url])) };
}

const REST_RE = /\b(rest|break|nap|walk|stretch|lie down|comics)\b/i;

/**
 * Copies unfinished tasks from the previous day onto `date` (once each).
 * Habits come back by themselves and rest blocks aren't worth carrying, so both are skipped.
 * The original stays as "not done" for the record. Returns how many were carried.
 */
export async function carryOver(date: string) {
  const from = addDays(date, -1);
  const prev = await getDay(from);
  if (prev?.day_mode === "recovery") return 0; // a wild day's leftovers were cleared on purpose
  // Skip habits (they come back by themselves, even when added by hand) and anything already on the new day.
  const [prevTasks, target, habits] = await Promise.all([getTasks(from), getTasks(date), getHabits()]);
  const norm = (t: string) => t.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const skip = new Set([...target.map((t) => norm(t.title)), ...habits.filter((h) => h.active).map((h) => norm(h.title))]);
  const candidates = prevTasks.filter((t) => !t.done && !t.carried_to);
  const leftovers = candidates.filter((t) => !t.habit_id && !REST_RE.test(t.title) && !skip.has(norm(t.title)));
  // Mark the rest as handled too, so they aren't checked again on every page load.
  const handled = candidates.filter((t) => !leftovers.includes(t)).map((t) => t.id);
  if (handled.length) must(await db().from("tasks").update({ carried_to: date }).in("id", handled));
  if (!leftovers.length) return 0;
  await ensureDay(date);
  must(
    await db()
      .from("tasks")
      .insert(
        leftovers.map((t, i) => ({
          date,
          title: t.title,
          goal_id: t.goal_id,
          // Manual source so a regenerate keeps it; the coach can still move or remove it.
          source: "manual",
          reason: t.reason,
          sort: 40 + i,
          start_time: null, // re-timed by the planner to fit the new day
          duration_min: t.duration_min,
          link: t.link,
          opportunity_id: t.opportunity_id,
          carried_from: from,
        })),
      ),
  );
  must(await db().from("tasks").update({ carried_to: date }).in("id", leftovers.map((t) => t.id)));
  return leftovers.length;
}

const byTime = (a: { start_time: string | null }, b: { start_time: string | null }) =>
  (a.start_time ?? "99").localeCompare(b.start_time ?? "99");

/**
 * Builds the plan for a day as a timeline: adds habit tasks scheduled for that weekday (once),
 * replaces unfinished AI suggestions with fresh ones, and gives everything a start time and duration.
 * Manual tasks and finished tasks are kept. Recovery days are left alone.
 */
export async function generatePlan(date: string, { withAi = true } = {}) {
  await ensureDay(date);
  if ((await getDay(date))?.day_mode === "recovery") return;
  await carryOver(date);
  const [habits, existing, goalIds] = await Promise.all([getHabits(), getTasks(date), validGoalIds()]);

  const haveHabit = new Set(existing.map((t) => t.habit_id).filter(Boolean));
  const wd = weekday(date);
  const habitRows = habits
    .filter((h) => h.active && h.days_of_week.includes(wd) && !haveHabit.has(h.id))
    .map((h, i) => ({
      date,
      title: h.title,
      habit_id: h.id,
      goal_id: h.goal_id,
      source: "habit",
      sort: i,
      start_time: h.remind_at,
    }));
  const inserted: Task[] = habitRows.length ? rows(await db().from("tasks").insert(habitRows).select("*")) : [];

  if (!withAi || !aiConfigured()) return;

  // Fresh suggestions replace unfinished ones. Application blocks stay unless they're replaced below.
  const staleAi = existing.filter((t) => t.source === "ai" && !t.done && !t.opportunity_id);
  const kept = [...existing.filter((t) => !staleAi.includes(t)), ...inserted].sort(byTime);
  // Manual tasks with a time, and anything done, are fixed. The rest can be re-timed.
  const fixed = (t: Task) => t.done || (t.source === "manual" && Boolean(t.start_time) && !t.carried_from);
  const isToday = date === todayStr();
  const apps = await applicationsBrief(date, kept.some((t) => t.opportunity_id));

  const now = isToday ? nowTime() : null;
  const plan = await suggestPlan({
    date,
    existing: kept.map((t) => ({
      title: t.carried_from ? `${t.title} (carried over from ${t.carried_from})` : t.title,
      start_time: t.start_time,
      duration_min: t.duration_min,
      fixed: fixed(t),
    })),
    applications: apps.text,
    now,
  });

  // Only touch the database once the plan is back, so a failed call never leaves a half-empty day.
  if (staleAi.length) must(await db().from("tasks").delete().in("id", staleAi.map((t) => t.id)));

  // Today's plan runs from now onwards. Anything the model put in the past gets no time.
  const earliest = now ? addMinutes(now, 10) : null;
  const inPast = (time: string | null) => Boolean(earliest && time && time.slice(0, 5) < earliest);
  plan.tasks.forEach((t) => {
    if (inPast(t.start_time)) t.start_time = null;
  });

  await Promise.all(
    plan.existing.map(async (e) => {
      const t = kept[e.n];
      if (!t || fixed(t) || !e.start_time || inPast(e.start_time)) return;
      must(await db().from("tasks").update({ start_time: e.start_time, duration_min: e.duration_min }).eq("id", t.id));
    }),
  );

  let appAdded = false;
  const newRows = plan.tasks.flatMap((s, i) => {
    const oppId = s.opportunity_id && apps.allowedIds.has(s.opportunity_id) && !appAdded ? s.opportunity_id : null;
    if (oppId) appAdded = true;
    else if (s.opportunity_id) return []; // invalid or second application block
    return [
      {
        date,
        title: s.title.slice(0, 200),
        reason: s.reason?.slice(0, 300) ?? "",
        goal_id: s.goal_id && goalIds.has(s.goal_id) ? s.goal_id : null,
        source: "ai",
        sort: 50 + i,
        start_time: s.start_time,
        duration_min: s.duration_min,
        opportunity_id: oppId,
        link: oppId ? (apps.url.get(oppId) ?? null) : null,
      },
    ];
  });
  if (newRows.length) must(await db().from("tasks").insert(newRows));
  const oppIds = newRows.map((r) => r.opportunity_id).filter(Boolean) as string[];
  if (oppIds.length) must(await db().from("opportunities").update({ status: "scheduled" }).in("id", oppIds));
}

/** Replaces one task with a different suggestion, in the same time slot. */
export async function swapTask(taskId: string) {
  const task = must(await db().from("tasks").select("*").eq("id", taskId).single<Task>())!;
  const [others, goalIds] = await Promise.all([getTasks(task.date), validGoalIds()]);
  const next = await suggestReplacement(
    task.date,
    task.title,
    task.duration_min,
    others.filter((t) => t.id !== task.id).map((t) => t.title),
  );
  if (!next) throw new Error("No replacement suggested");
  // Swapping away an application block puts the opportunity back in the queue.
  if (task.opportunity_id) {
    must(await db().from("opportunities").update({ status: "new" }).eq("id", task.opportunity_id).eq("status", "scheduled"));
  }
  must(
    await db()
      .from("tasks")
      .update({
        title: next.title.slice(0, 200),
        reason: next.reason?.slice(0, 300) ?? "",
        goal_id: next.goal_id && goalIds.has(next.goal_id) ? next.goal_id : null,
        source: "ai",
        habit_id: null,
        opportunity_id: null,
        link: null,
        done: false,
      })
      .eq("id", task.id),
  );
}

/** Wild day: clear everything unfinished and leave one ~10 minute task. */
export async function startRecovery(date: string) {
  await ensureDay(date);
  const [task, goalIds, current] = await Promise.all([suggestRecoveryTask(date), validGoalIds(), getTasks(date)]);
  must(await db().from("days").update({ day_mode: "recovery" }).eq("date", date));
  const apps = current.filter((t) => !t.done && t.opportunity_id).map((t) => t.opportunity_id!) ;
  if (apps.length) must(await db().from("opportunities").update({ status: "new" }).in("id", apps).eq("status", "scheduled"));
  must(await db().from("tasks").delete().eq("date", date).eq("done", false));
  must(
    await db()
      .from("tasks")
      .insert({
        date,
        title: task.title.slice(0, 200),
        reason: task.reason?.slice(0, 300) ?? "",
        goal_id: task.goal_id && goalIds.has(task.goal_id) ? task.goal_id : null,
        source: "ai",
        sort: 0,
        duration_min: 10,
      }),
  );
}

/** Back to a normal day: restores habits and fresh suggestions. */
export async function endRecovery(date: string) {
  must(await db().from("days").update({ day_mode: "normal" }).eq("date", date));
  await generatePlan(date);
}
