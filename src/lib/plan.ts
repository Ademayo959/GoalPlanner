import "server-only";
import { aiConfigured, suggestPlan, suggestRecoveryTask, suggestReplacement } from "./ai";
import { nowTime, todayStr, weekday, weekStart, addDays } from "./dates";
import { ensureDay, getDay, getGoals, getHabits, getTasks } from "./data";
import { getOpenOpportunities } from "./opportunities";
import { db, must, rows } from "./supabase";
import type { Task } from "./types";

export const APPLICATIONS_PER_WEEK = 2;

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
  return { done: list.filter((t) => t.done).length, planned: list.length, list };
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

const byTime = (a: { start_time: string | null }, b: { start_time: string | null }) =>
  (a.start_time ?? "99").localeCompare(b.start_time ?? "99");

/**
 * Builds the plan for a day as a timeline: adds habit tasks scheduled for that weekday (once),
 * replaces unfinished AI suggestions with fresh ones, and gives everything a start time and duration.
 * Manual tasks and finished tasks are kept. Recovery days are left alone.
 */
export async function generatePlan(date: string, { withAi = true } = {}) {
  await ensureDay(date);
  const [day, habits, existing, goalIds] = await Promise.all([getDay(date), getHabits(), getTasks(date), validGoalIds()]);
  if (day?.day_mode === "recovery") return;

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
  const fixed = (t: Task) => t.done || (t.source === "manual" && Boolean(t.start_time));
  const isToday = date === todayStr();
  const apps = await applicationsBrief(date, kept.some((t) => t.opportunity_id));

  const plan = await suggestPlan({
    date,
    existing: kept.map((t) => ({ title: t.title, start_time: t.start_time, duration_min: t.duration_min, fixed: fixed(t) })),
    applications: apps.text,
    now: isToday ? nowTime() : null,
  });

  // Only touch the database once the plan is back, so a failed call never leaves a half-empty day.
  if (staleAi.length) must(await db().from("tasks").delete().in("id", staleAi.map((t) => t.id)));

  await Promise.all(
    plan.existing.map(async (e) => {
      const t = kept[e.n];
      if (!t || fixed(t) || !e.start_time) return;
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
