import { aiConfigured, summarizeDay } from "@/lib/ai";
import { addDays, todayStr } from "@/lib/dates";
import { getDay, getTasks } from "@/lib/data";
import { carryOver, generatePlan } from "@/lib/plan";
import { fillMissingDeadlines, topUpOpportunities } from "@/lib/opportunities";
import { sendPush } from "@/lib/push";
import { getDailyVerse } from "@/lib/verse";

export const maxDuration = 60;

/**
 * Runs once every evening (see vercel.json).
 * 1. Fills in yesterday's summary if you never checked in.
 * 2. Tops up the opportunity queue (so the planner has applications to schedule).
 * 3. Drafts tomorrow's plan and picks tomorrow's verse.
 * 4. Sends the check-in notification.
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

  let sent = 0;
  try {
    sent = await sendPush({
      title: "Time to check in",
      body: "Tick off what you did today, then review tomorrow's plan.",
      url: "/checkin",
    });
  } catch (err) {
    console.error(err);
    log.push("push failed");
  }

  return Response.json({ ok: true, today, sent, log });
}
