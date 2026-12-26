import "server-only";
import { aiConfigured, suggestTasks } from "./ai";
import { weekday } from "./dates";
import { ensureDay, getGoals, getHabits, getTasks } from "./data";
import { db, must } from "./supabase";

/**
 * Builds the plan for a day: adds habit tasks scheduled for that weekday (once),
 * then replaces any unfinished AI suggestions with fresh ones.
 * Manual tasks and finished tasks are never touched.
 */
export async function generatePlan(date: string, { withAi = true } = {}) {
  await ensureDay(date);
  const [habits, existing, goals] = await Promise.all([getHabits(), getTasks(date), getGoals()]);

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
  const goalIds = new Set(goals.map((g) => g.id));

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
