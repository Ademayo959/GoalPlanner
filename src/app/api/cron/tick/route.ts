import { todayStr } from "@/lib/dates";
import { ensureSchedule, sendDue } from "@/lib/schedule";

export const maxDuration = 60;

/**
 * Called every 10 minutes by Supabase pg_cron (see README).
 * Plans today's habit reminders and encouragement pushes, then sends whatever is due.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const today = todayStr();
  try {
    await ensureSchedule(today);
    const results = await sendDue();
    return Response.json({ ok: true, today, results });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
