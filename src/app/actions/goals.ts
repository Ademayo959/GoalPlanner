"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth";
import { getGoals } from "@/lib/data";
import { clearHabitSchedule } from "@/lib/schedule";
import { db, must } from "@/lib/supabase";
import type { GoalHorizon, GoalStatus } from "@/lib/types";

const STATUSES: GoalStatus[] = ["active", "paused", "done"];
const HORIZONS: GoalHorizon[] = ["mid", "months", "year"];

function text(v: FormDataEntryValue | null, max: number) {
  return String(v ?? "").trim().slice(0, max);
}

export async function saveGoal(formData: FormData) {
  await requireAuth();
  const id = text(formData.get("id"), 64);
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
    const last = (await getGoals()).filter((g) => g.horizon === row.horizon).at(-1);
    must(await db().from("goals").insert({ ...row, sort: (last?.sort ?? 0) + 1 }));
  }
  revalidatePath("/", "layout");
}

/** Moves a goal up or down within its section (priority order). */
export async function moveGoal(id: string, direction: "up" | "down") {
  await requireAuth();
  const goals = await getGoals();
  const goal = goals.find((g) => g.id === id);
  if (!goal) return;
  const list = goals.filter((g) => g.horizon === goal.horizon);
  const i = list.findIndex((g) => g.id === id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  // Rewrite the whole section's order so duplicate sort values can't get stuck.
  await Promise.all(list.map((g, idx) => db().from("goals").update({ sort: idx }).eq("id", g.id)));
  revalidatePath("/", "layout");
}

export async function deleteGoal(id: string) {
  await requireAuth();
  must(await db().from("goals").delete().eq("id", id));
  revalidatePath("/", "layout");
}

export async function saveHabit(formData: FormData) {
  await requireAuth();
  const id = text(formData.get("id"), 64);
  const title = text(formData.get("title"), 200);
  if (!title) throw new Error("Title is required");
  const days = formData
    .getAll("days")
    .map(Number)
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  const remind = text(formData.get("remind_at"), 5);
  const row = {
    title,
    goal_id: text(formData.get("goal_id"), 64) || null,
    days_of_week: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
    remind_at: /^\d{2}:\d{2}$/.test(remind) ? remind : null,
    active: formData.get("active") !== "off",
  };
  if (id) {
    must(await db().from("habits").update(row).eq("id", id));
    await clearHabitSchedule(id);
  } else {
    must(await db().from("habits").insert(row));
  }
  revalidatePath("/", "layout");
}

export async function deleteHabit(id: string) {
  await requireAuth();
  must(await db().from("habits").delete().eq("id", id));
  revalidatePath("/", "layout");
}
