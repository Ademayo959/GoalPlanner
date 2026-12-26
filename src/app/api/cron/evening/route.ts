import { aiConfigured, summarizeDay } from "@/lib/ai";
import { addDays, todayStr } from "@/lib/dates";
import { getDay, getTasks } from "@/lib/data";
import { generatePlan } from "@/lib/plan";
import { sendPush } from "@/lib/push";

export const maxDuration = 60;

/**
 * Runs once every evening (see vercel.json).
 * 1. Fills in yesterday's summary if you never checked in.
 * 2. Drafts tomorrow's plan.
 * 3. Sends the check-in notification.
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

  try {
    const existing = await getTasks(tomorrow);
    if (!existing.length) {
      await generatePlan(tomorrow);
      log.push("drafted tomorrow");
    }
  } catch (err) {
    console.error(err);
    log.push("plan failed");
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
