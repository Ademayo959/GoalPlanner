"use server";

import { revalidatePath } from "next/cache";
import { safe, type Result } from "@/lib/action";
import { requireAuth } from "@/lib/auth";
import { getGoals } from "@/lib/data";
import { goalsInSection } from "@/lib/goal-order";
import { clearHabitSchedule } from "@/lib/schedule";
import { db, must } from "@/lib/supabase";
import type { GoalHorizon, GoalStatus } from "@/lib/types";

const STATUSES: GoalStatus[] = ["active", "paused", "done"];
const HORIZONS: GoalHorizon[] = ["project", "mid", "months", "year"];
const ID_RE = /^[0-9a-f-]{36}$/i;

function text(v: FormDataEntryValue | null, max: number) {
  return String(v ?? "").trim().slice(0, max);
}
function optionalId(v: FormDataEntryValue | null) {
  const id = text(v, 64);
  if (id && !ID_RE.test(id)) throw new Error("Invalid id");
  return id || null;
}
function refresh() {
  revalidatePath("/", "layout");
}

export async function saveGoal(formData: FormData): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    const id = optionalId(formData.get("id"));
    const title = text(formData.get("title"), 200);
    if (!title) throw new Error("Title is required");
    const status = text(formData.get("status"), 10) as GoalStatus;
    const horizon = text(formData.get("horizon"), 10) as GoalHorizon;
    const due = text(formData.get("due_date"), 10);
    const row = {
      title,
      description: text(formData.get("description"), 2000),
      target: text(formData.get("target"), 300),
      status: STATUSES.includes(status) ? status : "active",
      horizon: HORIZONS.includes(horizon) ? horizon : "year",
      due_date: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null,
    };
    if (id) {
      must(await db().from("goals").update(row).eq("id", id));
    } else {
      // New goals go to the bottom of their section.
      const section = (await getGoals()).filter((g) => g.horizon === row.horizon);
      const maxSort = Math.max(-1, ...section.map((g) => g.sort));
      must(await db().from("goals").insert({ ...row, sort: maxSort + 1 }));
    }
    refresh();
  }, "Couldn't save the goal. Try again.");
}

/** Moves a goal up or down within its section (priority order). */
export async function moveGoal(id: string, direction: "up" | "down"): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    const goals = await getGoals();
    const goal = goals.find((g) => g.id === id);
    if (!goal) return;
    const list = goalsInSection(goals, goal.horizon ?? "year");
    const i = list.findIndex((g) => g.id === id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    // Rewrite the whole section's order so duplicate sort values can't get stuck.
    const results = await Promise.all(list.map((g, idx) => db().from("goals").update({ sort: idx }).eq("id", g.id)));
    results.forEach((r) => must(r));
    refresh();
  }, "Couldn't reorder. Try again.");
}

export async function deleteGoal(id: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    if (!ID_RE.test(id)) throw new Error("Invalid id");
    must(await db().from("goals").delete().eq("id", id));
    refresh();
  }, "Couldn't delete the goal. Try again.");
}

export async function saveHabit(formData: FormData): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    const id = optionalId(formData.get("id"));
    const title = text(formData.get("title"), 200);
    if (!title) throw new Error("Title is required");
    const days = [
      ...new Set(
        formData
          .getAll("days")
          .map(Number)
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
      ),
    ];
    const remind = text(formData.get("remind_at"), 5);
    const row = {
      title,
      goal_id: optionalId(formData.get("goal_id")),
      days_of_week: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
      remind_at: /^([01]\d|2[0-3]):[0-5]\d$/.test(remind) ? remind : null,
      // The form sends "on" (checkbox) and/or "off" (hidden fallback); "on" wins.
      active: !id || formData.getAll("active").includes("on"),
    };
    if (id) {
      must(await db().from("habits").update(row).eq("id", id));
      await clearHabitSchedule(id);
    } else {
      must(await db().from("habits").insert(row));
    }
    refresh();
  }, "Couldn't save the habit. Try again.");
}

export async function deleteHabit(id: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    if (!ID_RE.test(id)) throw new Error("Invalid id");
    must(await db().from("habits").delete().eq("id", id));
    refresh();
  }, "Couldn't delete the habit. Try again.");
}
