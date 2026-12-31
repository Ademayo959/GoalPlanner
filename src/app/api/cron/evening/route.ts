import { aiConfigured, summarizeDay } from "@/lib/ai";
import { addDays, todayStr } from "@/lib/dates";
import { getDay, getTasks } from "@/lib/data";
import { carryOver, generatePlan } from "@/lib/plan";
import { fillMissingDeadlines, importSheet, topUpOpportunities } from "@/lib/opportunities";
import { getDailyVerse } from "@/lib/verse";

export const maxDuration = 60;

/**
 * Runs once every evening (see vercel.json).
 * 1. Fills in yesterday's summary if you never checked in.
 * 2. Tops up the opportunity queue (so the planner has applications to schedule).
 * 3. Drafts tomorrow's plan and picks tomorrow's verse.
 * (Check-in reminders are sent by /api/cron/tick.)
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const today = todayStr();
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);
  const log: string[] = [];

  if (aiConfigured()) {
    try {
      const y = await getDay(yesterday);
      if (y && !y.summary && (await getTasks(yesterday)).length) {
        await summarizeDay(yesterday);
        log.push("summarized yesterday");
      }
    } catch (err) {
      console.error(err);
      log.push("yesterday summary failed");
    }
  }

  if (aiConfigured()) {
    try {
      const fromSheet = await importSheet().catch(() => 0);
      if (fromSheet) log.push(`added ${fromSheet} from the community tracker`);
      const added = await topUpOpportunities();
      if (added) log.push(`found ${added} opportunities`);
      const dated = await fillMissingDeadlines();
      if (dated) log.push(`found ${dated} deadlines`);
    } catch (err) {
      console.error(err);
      log.push("opportunity search failed");
    }
  }

  try {
    const carried = await carryOver(tomorrow);
    if (carried) log.push(`carried ${carried} to tomorrow`);
  } catch (err) {
    console.error(err);
    log.push("carry-over failed");
  }

  try {
    const existing = (await getTasks(tomorrow)).filter((t) => !t.carried_from);
    if (!existing.length) {
      await generatePlan(tomorrow);
      log.push("drafted tomorrow");
    }
  } catch (err) {
    console.error(err);
    log.push("plan failed");
  }

  try {
    await getDailyVerse(tomorrow);
  } catch (err) {
    console.error(err);
    log.push("verse failed");
  }

  // The check-in reminder itself is sent by the 10-minute scheduler (/api/cron/tick) at 21:30 and 22:30.
  return Response.json({ ok: true, today, log });
}
