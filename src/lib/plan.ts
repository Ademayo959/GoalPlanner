import "server-only";
import { aiConfigured, suggestRecoveryTask, suggestReplacement, suggestTasks } from "./ai";
import { weekday } from "./dates";
import { ensureDay, getDay, getGoals, getHabits, getTasks } from "./data";
import { db, must } from "./supabase";
import type { Task } from "./types";

async function validGoalIds() {
  return new Set((await getGoals()).map((g) => g.id));
}

/**
 * Builds the plan for a day: adds habit tasks scheduled for that weekday (once),
 * then replaces any unfinished AI suggestions with fresh ones.
 * Manual tasks and finished tasks are never touched. Recovery days are left alone.
 */
export async function generatePlan(date: string, { withAi = true } = {}) {
  await ensureDay(date);
  const day = await getDay(date);
  if (day?.day_mode === "recovery") return;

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
    }));
  if (habitRows.length) must(await db().from("tasks").insert(habitRows));

  if (!withAi || !aiConfigured()) return;

  const staleAi = existing.filter((t) => t.source === "ai" && !t.done).map((t) => t.id);
  if (staleAi.length) must(await db().from("tasks").delete().in("id", staleAi));

  const keep = existing.filter((t) => !staleAi.includes(t.id)).map((t) => t.title);
  const suggestions = await suggestTasks(date, [...keep, ...habitRows.map((h) => h.title)]);

  if (suggestions.length) {
    must(
      await db()
        .from("tasks")
        .insert(
          suggestions.map((s, i) => ({
            date,
            title: s.title.slice(0, 200),
            reason: s.reason?.slice(0, 300) ?? "",
            goal_id: s.goal_id && goalIds.has(s.goal_id) ? s.goal_id : null,
            source: "ai",
            sort: 50 + i,
          })),
        ),
    );
  }
}

/** Replaces one task with a different suggestion, in the same spot. */
export async function swapTask(taskId: string) {
  const task = must(await db().from("tasks").select("*").eq("id", taskId).single<Task>())!;
  const [others, goalIds] = await Promise.all([getTasks(task.date), validGoalIds()]);
  const next = await suggestReplacement(
    task.date,
    task.title,
    others.filter((t) => t.id !== task.id).map((t) => t.title),
  );
  if (!next) throw new Error("No replacement suggested");
  must(
    await db()
      .from("tasks")
      .update({
        title: next.title.slice(0, 200),
        reason: next.reason?.slice(0, 300) ?? "",
        goal_id: next.goal_id && goalIds.has(next.goal_id) ? next.goal_id : null,
        source: "ai",
        habit_id: null,
        done: false,
      })
      .eq("id", task.id),
  );
}

/** Wild day: clear everything unfinished and leave one ~10 minute task. */
export async function startRecovery(date: string) {
  await ensureDay(date);
  const [task, goalIds] = await Promise.all([suggestRecoveryTask(date), validGoalIds()]);
  must(await db().from("days").update({ day_mode: "recovery" }).eq("date", date));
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
      }),
  );
}

/** Back to a normal day: restores habits and fresh suggestions. */
export async function endRecovery(date: string) {
  must(await db().from("days").update({ day_mode: "normal" }).eq("date", date));
  await generatePlan(date);
}
