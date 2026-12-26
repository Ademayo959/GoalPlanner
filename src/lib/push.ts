import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { db, rows } from "./supabase";

let configured = false;
function configure() {
  if (configured) return;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!pub || !priv || !subject) throw new Error("VAPID keys are not set");
  setVapidDetails(subject, pub, priv);
  configured = true;
}

export type PushPayload = { title: string; body: string; url: string };

/** Sends to every saved device. Removes subscriptions the browser has expired. */
export async function sendPush(payload: PushPayload) {
  configure();
  const subs: { endpoint: string; p256dh: string; auth: string }[] = rows(
    await db().from("push_subscriptions").select("*"),
  );
  let sent = 0;
  for (const s of subs) {
    try {
      await sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
      );
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await db().from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      } else {
        console.error("Push failed", status, err);
      }
    }
  }
  return sent;
}
