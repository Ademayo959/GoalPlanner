"use server";

import { revalidatePath } from "next/cache";
import { safe, type Result } from "@/lib/action";
import { requireAuth } from "@/lib/auth";
import { addDays, todayStr } from "@/lib/dates";
import { ensureDay, getGoals } from "@/lib/data";
import { findOpportunities } from "@/lib/opportunities";
import { db, must } from "@/lib/supabase";
import type { Opportunity } from "@/lib/types";

const ID_RE = /^[0-9a-f-]{36}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function checkId(id: string) {
  if (!ID_RE.test(id)) throw new Error("Invalid id");
}
function refresh() {
  revalidatePath("/", "layout");
}

export async function findMoreOpportunities(query?: string): Promise<Result & { added?: number }> {
  await requireAuth();
  let added = 0;
  const res = await safe(async () => {
    added = await findOpportunities(typeof query === "string" ? query : undefined);
    refresh();
  }, "Couldn't search right now. Try again in a minute.");
  return { ...res, added };
}

/** "I'll apply": puts a timed application block on the chosen day, with the link. */
export async function scheduleApplication(id: string, date: string, time: string, duration: number): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    checkId(id);
    if (!DATE_RE.test(date) || date < todayStr() || date > addDays(todayStr(), 60)) throw new Error("Invalid date");
    const opp = must(await db().from("opportunities").select("*").eq("id", id).single<Opportunity>())!;
    if (opp.deadline && date > opp.deadline) {
      return { error: `Pick a day on or before the deadline (${opp.deadline}).` };
    }
    const internship = (await getGoals()).find((g) => /internship/i.test(g.title));
    await ensureDay(date);
    must(
      await db()
        .from("tasks")
        .insert({
          date,
          title: `Apply: ${opp.title}`.slice(0, 200),
          reason: opp.deadline ? `Deadline ${opp.deadline}. Done beats perfect.` : "Done beats perfect.",
          source: "manual",
          sort: 60,
          start_time: TIME_RE.test(time) ? time : null,
          duration_min: Number.isInteger(duration) && duration >= 15 && duration <= 240 ? duration : 60,
          link: opp.url,
          opportunity_id: opp.id,
          goal_id: opp.kind === "internship" ? (internship?.id ?? null) : null,
        }),
    );
    must(await db().from("opportunities").update({ status: "scheduled" }).eq("id", id));
    refresh();
  }, "Couldn't schedule it. Try again.");
}

/** "Later": hides it for a few days, then it comes back round. */
export async function snoozeOpportunity(id: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    checkId(id);
    must(await db().from("opportunities").update({ snoozed_until: addDays(todayStr(), 3) }).eq("id", id));
    refresh();
  });
}

export async function setOpportunityStatus(id: string, status: "new" | "applied" | "skipped"): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    checkId(id);
    must(
      await db()
        .from("opportunities")
        .update({ status, snoozed_until: null, applied_at: status === "applied" ? new Date().toISOString() : null })
        .eq("id", id),
    );
    if (status === "applied") {
      must(await db().from("tasks").update({ done: true }).eq("opportunity_id", id));
    }
    refresh();
  });
}
