import "server-only";
import { motivationMessage } from "./ai";
import { formatTime, todayStr, weekday, zonedTime } from "./dates";
import { getDay, getHabits, getTasks } from "./data";
import { sendPush } from "./push";
import { db, must, rows } from "./supabase";
import type { Habit } from "./types";

/** Encouragement pushes per weekday, at random times in this window (your timezone). */
const MOTIVATION_PER_DAY = 2;
const MOTIVATION_START = 7 * 60; // 07:00
const MOTIVATION_END = 23 * 60; // 23:00
const MOTIVATION_MIN_GAP = 120; // minutes between them

/** A push that's this late (server was down, etc.) is skipped rather than sent. */
const STALE_MS = 90 * 60 * 1000;

function randomMinutes(count: number) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const picks = Array.from(
      { length: count },
      () => MOTIVATION_START + Math.floor(Math.random() * (MOTIVATION_END - MOTIVATION_START)),
    ).sort((a, b) => a - b);
    if (picks.every((m, i) => i === 0 || m - picks[i - 1] >= MOTIVATION_MIN_GAP)) return picks;
  }
  return [10 * 60, 16 * 60].slice(0, count);
}

/** Check-in reminders (your timezone). The second only goes out if you still haven't checked in. */
const CHECKIN_TIMES = ["21:30", "22:30"];

const hhmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

type Row = {
  ref: string;
  date: string;
  kind: "habit" | "motivation" | "task";
  habit_id: string | null;
  task_id?: string | null;
  send_at: string;
};

/** Creates today's habit reminders and encouragement times. Idempotent: existing rows are kept. */
export async function ensureSchedule(date: string) {
  const wd = weekday(date);
  const habits = await getHabits();
  const planned: Row[] = habits
    .filter((h) => h.active && h.remind_at && h.days_of_week.includes(wd))
    .map((h) => ({
      ref: `${date}:habit:${h.id}`,
      date,
      kind: "habit" as const,
      habit_id: h.id,
      send_at: zonedTime(date, h.remind_at!).toISOString(),
    }));

  const isWeekday = wd >= 1 && wd <= 5;
  if (isWeekday) {
    randomMinutes(MOTIVATION_PER_DAY).forEach((m, i) =>
      planned.push({
        ref: `${date}:motivation:${i + 1}`,
        date,
        kind: "motivation",
        habit_id: null,
        send_at: zonedTime(date, hhmm(m)).toISOString(),
      }),
    );
  }

  CHECKIN_TIMES.forEach((time, i) =>
    planned.push({
      ref: `${date}:checkin:${i + 1}`,
      date,
      // Stored under "motivation" so no database change is needed; the ref tells them apart.
      kind: "motivation",
      habit_id: null,
      send_at: zonedTime(date, time).toISOString(),
    }),
  );

  if (planned.length) {
    must(await db().from("scheduled_pushes").upsert(planned, { onConflict: "ref", ignoreDuplicates: true }));
  }

  // One push at the start of each timed task. Re-upserted every tick so a changed time moves the reminder.
  const soon = Date.now() - 5 * 60 * 1000;
  const taskRows: Row[] = (await getTasks(date))
    .filter((t) => t.start_time && !t.done)
    .map((t) => ({
      ref: `${date}:task:${t.id}`,
      date,
      kind: "task" as const,
      habit_id: null,
      task_id: t.id,
      send_at: zonedTime(date, t.start_time!.slice(0, 5)).toISOString(),
    }))
    .filter((r) => Date.parse(r.send_at) > soon);
  if (taskRows.length) {
    // Only reschedule reminders that haven't gone out yet.
    const sent = new Set(
      rows<{ ref: string }>(
        await db().from("scheduled_pushes").select("ref").in("ref", taskRows.map((r) => r.ref)).neq("status", "pending"),
      ).map((r) => r.ref),
    );
    const pending = taskRows.filter((r) => !sent.has(r.ref));
    if (pending.length) must(await db().from("scheduled_pushes").upsert(pending, { onConflict: "ref" }));
  }
}


/** Sends every push that's due. Skips habits already ticked off and anything on a recovery day. */
export async function sendDue() {
  const now = Date.now();
  const due: Row[] = rows(
    await db()
      .from("scheduled_pushes")
      .select("ref, date, kind, habit_id, task_id, send_at")
      .eq("status", "pending")
      .lte("send_at", new Date(now).toISOString())
      .order("send_at"),
  );

  const habits = new Map((await getHabits()).map((h) => [h.id, h]));
  const results: string[] = [];

  for (const row of due) {
    try {
      results.push(await sendOne(row, now, habits));
    } catch (err) {
      console.error("Scheduled push failed", row.ref, err);
      results.push(`${row.ref}: failed, will retry`);
    }
  }
  return results;
}

async function sendOne(row: Row, now: number, habits: Map<string, Habit>): Promise<string> {
  {
    const mark = (status: "sent" | "skipped") =>
      db().from("scheduled_pushes").update({ status, sent_at: new Date().toISOString() }).eq("ref", row.ref);

    if (now - new Date(row.send_at).getTime() > STALE_MS) {
      await mark("skipped");
      return `${row.ref}: stale`;
    }

    const day = await getDay(row.date);
    if (day?.day_mode === "recovery") {
      await mark("skipped");
      return `${row.ref}: recovery day`;
    }

    if (row.kind === "habit") {
      const habit = row.habit_id ? habits.get(row.habit_id) : undefined;
      const task = (await getTasks(row.date)).find((t) => t.habit_id === row.habit_id);
      if (!habit || !habit.active || task?.done) {
        await mark("skipped");
        return `${row.ref}: done or inactive`;
      }
      if (task?.start_time) {
        await mark("skipped");
        return `${row.ref}: covered by the task's own time`;
      }
      await sendPush({ title: habit.title, body: "Small steps count. Do it, then tick it off.", url: "/" });
    } else if (row.kind === "task") {
      const task = (await getTasks(row.date)).find((t) => t.id === row.task_id);
      if (!task || task.done || !task.start_time) {
        await mark("skipped");
        return `${row.ref}: done or removed`;
      }
      const when = `${formatTime(task.start_time)}${task.duration_min ? ` · ${task.duration_min} min` : ""}`;
      if (task.opportunity_id) {
        await sendPush({
          title: "Time to apply",
          body: `${task.title.replace(/^Apply:\s*/, "")} (${when}). Done beats perfect. Open it and start.`,
          url: "/",
        });
      } else {
        await sendPush({ title: task.title, body: `Now: ${when}. Small steps count.`, url: "/" });
      }
    } else if (row.ref.includes(":checkin:")) {
      if (day?.checked_in_at) {
        await mark("skipped");
        return `${row.ref}: already checked in`;
      }
      const tasks = await getTasks(row.date);
      const left = tasks.filter((t) => !t.done).length;
      const first = row.ref.endsWith(":1");
      await sendPush({
        title: first ? "Time to check in" : "Still time to check in",
        body: tasks.length
          ? `${tasks.length - left}/${tasks.length} done. Tell your coach what you did, then look at tomorrow.`
          : "Tell your coach what you did today, even if it wasn't on the list.",
        url: "/checkin",
      });
    } else {
      await sendPush({ title: "Keep going", body: await motivationMessage(), url: "/" });
    }
    await mark("sent");
    return `${row.ref}: sent`;
  }
}

/** Drops unsent reminders for a habit, so a changed time takes effect on the next tick. */
export async function clearHabitSchedule(habitId: string) {
  must(
    await db().from("scheduled_pushes").delete().eq("habit_id", habitId).eq("status", "pending").gte("date", todayStr()),
  );
}
