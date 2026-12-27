import "server-only";
import { db, must, rows } from "./supabase";
import type { ChatMessage, Day, Goal, Habit, Memory, Profile, Task } from "./types";

export async function getProfile(): Promise<Profile> {
  const row = must(await db().from("profile").select("name, about").eq("id", 1).maybeSingle());
  return row ?? { name: "", about: "" };
}

export async function getGoals(): Promise<Goal[]> {
  return rows(await db().from("goals").select("*").order("sort").order("created_at"));
}

export async function getHabits(): Promise<Habit[]> {
  return rows(await db().from("habits").select("*").order("created_at"));
}

export async function getDay(date: string): Promise<Day | null> {
  return must(await db().from("days").select("*").eq("date", date).maybeSingle());
}

export async function getTasks(date: string): Promise<Task[]> {
  return rows(
    await db()
      .from("tasks")
      .select("*")
      .eq("date", date)
      .order("start_time", { ascending: true, nullsFirst: false })
      .order("sort")
      .order("created_at"),
  );
}

/** All tasks in a date range. Paged, because Supabase returns at most 1,000 rows per request. */
export async function getTasksBetween(from: string, to: string): Promise<Task[]> {
  const PAGE = 1000;
  const all: Task[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page: Task[] = rows(
      await db()
        .from("tasks")
        .select("*")
        .gte("date", from)
        .lte("date", to)
        .order("date")
        .order("id")
        .range(offset, offset + PAGE - 1),
    );
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

export async function getDaysBetween(from: string, to: string): Promise<Day[]> {
  return rows(await db().from("days").select("*").gte("date", from).lte("date", to).order("date"));
}

export async function getMemories(): Promise<Memory[]> {
  return rows(await db().from("memories").select("*").order("created_at", { ascending: false }));
}

export async function getWeeklySummaries(limit = 8) {
  const list: { week_start: string; summary: string }[] = rows(
    await db()
      .from("weekly_summaries")
      .select("week_start, summary")
      .order("week_start", { ascending: false })
      .limit(limit),
  );
  return list.reverse();
}

export async function getRecentChat(limit = 40): Promise<ChatMessage[]> {
  const list: ChatMessage[] = rows(
    await db()
      .from("chat_messages")
      .select("*")
      .order("id", { ascending: false })
      .limit(limit),
  );
  return list.reverse();
}

export async function ensureDay(date: string) {
  must(await db().from("days").upsert({ date }, { onConflict: "date", ignoreDuplicates: true }));
}
