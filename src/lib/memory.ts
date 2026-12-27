import "server-only";
import { addDays, formatDate, todayStr } from "./dates";
import {
  getDaysBetween,
  getGoals,
  getHabits,
  getMemories,
  getProfile,
  getTasksBetween,
  getWeeklySummaries,
} from "./data";
import type { Opportunity, Task } from "./types";
import { db, rows } from "./supabase";

/**
 * Builds the memory context Gemini sees on every request:
 * profile, goals, habits, saved notes, weekly summaries,
 * the last 7 days in detail, and 30-day stats per goal.
 */
export async function buildContext() {
  const today = todayStr();
  const from30 = addDays(today, -30);
  const from7 = addDays(today, -7);

  const [profile, goals, habits, memories, weeks, days, tasks, opps, posts] = await Promise.all([
    getProfile(),
    getGoals(),
    getHabits(),
    getMemories(),
    getWeeklySummaries(8),
    getDaysBetween(from7, today),
    getTasksBetween(from30, today),
    // Opportunities queue. Empty if the table doesn't exist yet.
    db()
      .from("opportunities")
      .select("id, title, status, deadline")
      .in("status", ["new", "scheduled", "applied"])
      .order("created_at", { ascending: false })
      .limit(25)
      .then((r) => (r.error ? [] : rows<Pick<Opportunity, "id" | "title" | "status" | "deadline">>(r))),
    // Recently shared LinkedIn posts, so drafts don't repeat themselves.
    db()
      .from("drafts")
      .select("content, shared_at")
      .eq("kind", "post")
      .eq("status", "shared")
      .order("shared_at", { ascending: false })
      .limit(5)
      .then((r) => (r.error ? [] : rows<{ content: string; shared_at: string }>(r))),
  ]);

  const goalTitle = new Map(goals.map((g) => [g.id, g.title]));
  const lines: string[] = [];

  lines.push(`TODAY: ${formatDate(today)} (${today})`);

  lines.push("\n## ABOUT ME");
  if (profile.name) lines.push(`Name: ${profile.name}`);
  lines.push(profile.about || "(nothing written yet)");

  const goalLine = (g: (typeof goals)[number], rank?: number) =>
    `- ${rank ? `#${rank} ` : ""}[id:${g.id}] ${g.title} (${g.status})` +
    (g.due_date ? ` | due ${g.due_date}` : "") +
    (g.target ? ` | target: ${g.target}` : "") +
    (g.description ? `\n  ${g.description}` : "");

  const sections: [string, string, boolean][] = [
    ["project", "PROJECTS (things he is building), in priority order", true],
    ["mid", "MID GOALS (1-2 months: gigs, hackathons, short pushes), in priority order", true],
    ["months", "4-5 MONTH GOALS, in priority order", true],
    ["year", "BIG GOALS FOR THE YEAR", false],
  ];
  for (const [horizon, heading, ranked] of sections) {
    const list = goals.filter((g) => (g.horizon ?? "year") === horizon && g.status !== "done");
    lines.push(`\n## ${heading}`);
    if (!list.length) lines.push("(none right now)");
    list.forEach((g, i) => lines.push(goalLine(g, ranked ? i + 1 : undefined)));
  }
  const finished = goals.filter((g) => g.status === "done");
  if (finished.length) lines.push(`\nFinished goals: ${finished.map((g) => g.title).join("; ")}`);

  lines.push("\n## DAILY HABITS");
  const activeHabits = habits.filter((h) => h.active);
  if (!activeHabits.length) lines.push("(none yet)");
  for (const h of activeHabits) {
    const goal = h.goal_id ? ` -> ${goalTitle.get(h.goal_id) ?? "?"}` : "";
    const when = h.remind_at ? ` (reminder ${h.remind_at.slice(0, 5)})` : "";
    lines.push(`- ${h.title}${goal}${when}`);
  }

  if (opps.length) {
    lines.push("\n## OPPORTUNITIES");
    for (const o of opps) lines.push(`- (${o.status}) ${o.title}${o.deadline ? ` | deadline ${o.deadline}` : ""}`);
  }

  if (posts.length) {
    lines.push("\n## RECENT LINKEDIN POSTS");
    for (const p of posts) lines.push(`- ${p.shared_at.slice(0, 10)}: ${p.content.slice(0, 160).replace(/\s+/g, " ")}…`);
  }

  lines.push("\n## THINGS I'VE TOLD YOU TO REMEMBER");
  if (!memories.length) lines.push("(none yet)");
  for (const m of memories) lines.push(`- ${m.content}`);

  if (weeks.length) {
    lines.push("\n## WEEKLY SUMMARIES");
    for (const w of weeks) lines.push(`Week of ${w.week_start}: ${w.summary}`);
  }

  lines.push("\n## LAST 7 DAYS");
  const byDate = groupByDate(tasks);
  for (const d of days) {
    const t = byDate.get(d.date) ?? [];
    const done = t.filter((x) => x.done).length;
    const recovery = d.day_mode === "recovery" ? " [RECOVERY MODE: wild day, plan cut to one small task]" : "";
    lines.push(`\n${d.date} (${formatDate(d.date, { month: "short" })}): ${done}/${t.length} done${recovery}`);
    for (const x of t) lines.push(`  [${x.done ? "x" : " "}] ${x.title}`);
    if (d.note) lines.push(`  My note: ${d.note}`);
    if (d.summary) lines.push(`  Summary: ${d.summary}`);
  }

  lines.push("\n## LAST 30 DAYS PER GOAL");
  for (const g of goals.filter((g) => g.status === "active")) {
    const t = tasks.filter((x) => x.goal_id === g.id);
    const done = t.filter((x) => x.done).length;
    const last = t.filter((x) => x.done).at(-1)?.date;
    lines.push(`- ${g.title}: ${done}/${t.length} tasks done${last ? `, last done ${last}` : ", nothing done"}`);
  }

  return lines.join("\n");
}

export function groupByDate(tasks: Task[]) {
  const map = new Map<string, Task[]>();
  for (const t of tasks) {
    const list = map.get(t.date) ?? [];
    list.push(t);
    map.set(t.date, list);
  }
  return map;
}
