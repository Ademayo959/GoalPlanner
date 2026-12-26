"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth";
import { db, must } from "@/lib/supabase";
import type { GoalStatus } from "@/lib/types";

const STATUSES: GoalStatus[] = ["active", "paused", "done"];

function text(v: FormDataEntryValue | null, max: number) {
  return String(v ?? "").trim().slice(0, max);
}

export async function saveGoal(formData: FormData) {
  await requireAuth();
  const id = text(formData.get("id"), 64);
  const title = text(formData.get("title"), 200);
  if (!title) throw new Error("Title is required");
  const status = text(formData.get("status"), 10) as GoalStatus;
  const row = {
    title,
    description: text(formData.get("description"), 2000),
    target: text(formData.get("target"), 300),
    status: STATUSES.includes(status) ? status : "active",
  };
  if (id) must(await db().from("goals").update(row).eq("id", id));
  else must(await db().from("goals").insert(row));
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
  const row = {
    title,
    goal_id: text(formData.get("goal_id"), 64) || null,
    days_of_week: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
    active: formData.get("active") !== "off",
  };
  if (id) must(await db().from("habits").update(row).eq("id", id));
  else must(await db().from("habits").insert(row));
  revalidatePath("/", "layout");
}

export async function deleteHabit(id: string) {
  await requireAuth();
  must(await db().from("habits").delete().eq("id", id));
  revalidatePath("/", "layout");
}
