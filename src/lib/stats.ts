import { addDays } from "./dates";
import type { Goal, Habit, Task } from "./types";

/** A day counts as "hit" when at least this share of its tasks is done. */
export const HIT_THRESHOLD = 0.7;

export type DayStat = { date: string; total: number; done: number; pct: number };

export function dailyStats(tasks: Task[], from: string, to: string): DayStat[] {
  const map = new Map<string, { total: number; done: number }>();
  for (const t of tasks) {
    const s = map.get(t.date) ?? { total: 0, done: 0 };
    s.total++;
    if (t.done) s.done++;
    map.set(t.date, s);
  }
  const out: DayStat[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const s = map.get(d) ?? { total: 0, done: 0 };
    out.push({ date: d, ...s, pct: s.total ? s.done / s.total : 0 });
  }
  return out;
}

const isHit = (d: DayStat) => d.total > 0 && d.pct >= HIT_THRESHOLD;

/** Streak of hit days ending today, or yesterday if today isn't hit yet. */
export function currentStreak(days: DayStat[]) {
  let i = days.length - 1;
  if (i >= 0 && !isHit(days[i])) i--;
  let n = 0;
  while (i >= 0 && isHit(days[i])) {
    n++;
    i--;
  }
  return n;
}

export function bestStreak(days: DayStat[]) {
  let best = 0;
  let cur = 0;
  for (const d of days) {
    cur = isHit(d) ? cur + 1 : 0;
    best = Math.max(best, cur);
  }
  return best;
}

export function average(days: DayStat[]) {
  const planned = days.filter((d) => d.total > 0);
  if (!planned.length) return 0;
  return planned.reduce((sum, d) => sum + d.pct, 0) / planned.length;
}

export function goalStats(goals: Goal[], tasks: Task[]) {
  return goals
    .filter((g) => g.status !== "done" || tasks.some((t) => t.goal_id === g.id))
    .map((g) => {
      const t = tasks.filter((x) => x.goal_id === g.id);
      const done = t.filter((x) => x.done);
      return {
        id: g.id,
        title: g.title,
        status: g.status,
        total: t.length,
        done: done.length,
        lastDone: done.at(-1)?.date ?? null,
      };
    });
}

export function habitStats(habits: Habit[], tasks: Task[]) {
  return habits
    .filter((h) => h.active)
    .map((h) => {
      const t = tasks.filter((x) => x.habit_id === h.id);
      return { id: h.id, title: h.title, total: t.length, done: t.filter((x) => x.done).length };
    });
}
