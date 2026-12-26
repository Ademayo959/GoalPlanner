"use server";

import { revalidatePath } from "next/cache";
import { chat } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { sendPush } from "@/lib/push";
import { db, must } from "@/lib/supabase";

export async function saveProfile(formData: FormData) {
  await requireAuth();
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
  revalidatePath("/", "layout");
}

export async function addMemory(content: string) {
  await requireAuth();
  const c = content.trim().slice(0, 500);
  if (!c) return;
  must(await db().from("memories").insert({ content: c, source: "manual" }));
  revalidatePath("/", "layout");
}

export async function deleteMemory(id: string) {
  await requireAuth();
  must(await db().from("memories").delete().eq("id", id));
  revalidatePath("/", "layout");
}

export async function sendChat(message: string): Promise<{ reply?: string; error?: string }> {
  await requireAuth();
  const m = message.trim().slice(0, 4000);
  if (!m) return {};
  try {
    const reply = await chat(m);
    revalidatePath("/", "layout");
    return { reply };
  } catch (err) {
    console.error(err);
    return { error: "Gemini didn't respond. Check GEMINI_API_KEY or try again shortly." };
  }
}

export async function clearChat() {
  await requireAuth();
  must(await db().from("chat_messages").delete().gte("id", 0));
  revalidatePath("/", "layout");
}

type SubJSON = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

export async function savePushSubscription(sub: SubJSON) {
  await requireAuth();
  if (!sub.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) {
    throw new Error("Invalid subscription");
  }
  must(
    await db()
      .from("push_subscriptions")
      .upsert(
        { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        { onConflict: "endpoint" },
      ),
  );
}

export async function removePushSubscription(endpoint: string) {
  await requireAuth();
  must(await db().from("push_subscriptions").delete().eq("endpoint", endpoint));
}

export async function sendTestPush() {
  await requireAuth();
  const sent = await sendPush({
    title: "Goal Helper",
    body: "Notifications are working.",
    url: "/",
  });
  return { sent };
}
