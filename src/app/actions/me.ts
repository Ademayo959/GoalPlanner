"use server";

import { revalidatePath } from "next/cache";
import { friendlyError, safe, type Result } from "@/lib/action";
import { chat } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { sendPush } from "@/lib/push";
import { db, must } from "@/lib/supabase";

const ID_RE = /^[0-9a-f-]{36}$/i;

function refresh() {
  revalidatePath("/", "layout");
}

export async function saveProfile(formData: FormData): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    must(
      await db()
        .from("profile")
        .update({
          name: String(formData.get("name") ?? "").trim().slice(0, 100),
          about: String(formData.get("about") ?? "").trim().slice(0, 10000),
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1),
    );
    refresh();
  }, "Couldn't save your profile. Try again.");
}

export async function addMemory(content: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    const c = String(content ?? "").trim().slice(0, 500);
    if (!c) return;
    must(await db().from("memories").insert({ content: c, source: "manual" }));
    refresh();
  }, "Couldn't save that. Try again.");
}

export async function deleteMemory(id: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    if (!ID_RE.test(id)) throw new Error("Invalid id");
    must(await db().from("memories").delete().eq("id", id));
    refresh();
  }, "Couldn't delete that. Try again.");
}

export async function sendChat(message: string): Promise<{ reply?: string; error?: string; changedTasks?: boolean }> {
  await requireAuth();
  const m = String(message ?? "").trim().slice(0, 4000);
  if (!m) return {};
  try {
    const { reply, changedTasks } = await chat(m);
    refresh();
    return { reply, changedTasks };
  } catch (err) {
    console.error(err);
    return { error: friendlyError(err, "The coach didn't respond (Gemini may be busy). Try again in a minute.") };
  }
}

export async function clearChat(): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    must(await db().from("chat_messages").delete().gte("id", 0));
    refresh();
  }, "Couldn't clear the chat. Try again.");
}

type SubJSON = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

export async function savePushSubscription(sub: SubJSON): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    const endpoint = String(sub?.endpoint ?? "");
    const p256dh = String(sub?.keys?.p256dh ?? "");
    const auth = String(sub?.keys?.auth ?? "");
    if (!endpoint.startsWith("https://") || endpoint.length > 1000 || !p256dh || !auth) {
      throw new Error("Invalid subscription");
    }
    must(await db().from("push_subscriptions").upsert({ endpoint, p256dh, auth }, { onConflict: "endpoint" }));
  }, "Couldn't save this device for notifications. Try again.");
}

export async function removePushSubscription(endpoint: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    must(await db().from("push_subscriptions").delete().eq("endpoint", String(endpoint)));
  }, "Couldn't turn off notifications. Try again.");
}

export async function sendTestPush(): Promise<{ sent?: number; error?: string }> {
  await requireAuth();
  try {
    const sent = await sendPush({ title: "Goal Helper", body: "Notifications are working.", url: "/" });
    return { sent };
  } catch (err) {
    console.error(err);
    return { error: /VAPID/.test(String(err)) ? "Push keys aren't set on the server." : "Couldn't send the test. Try again." };
  }
}
