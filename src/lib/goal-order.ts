import type { Goal, GoalHorizon } from "./types";

const STATUS_RANK = { active: 0, paused: 1, done: 2 } as const;

/** Goals of one horizon in display order: active, then paused, then done; each by saved priority. */
export function goalsInSection(goals: Goal[], horizon: GoalHorizon) {
  return goals
    .filter((g) => (g.horizon ?? "year") === horizon)
    .sort(
      (a, b) =>
        STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
        a.sort - b.sort ||
        a.created_at.localeCompare(b.created_at),
    );
}
