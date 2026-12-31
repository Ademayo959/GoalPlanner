"use server";

import { revalidatePath } from "next/cache";
import { safe, type Result } from "@/lib/action";
import { draftLinkedIn, reviseLinkedIn } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { todayStr } from "@/lib/dates";
import { getTasks } from "@/lib/data";
import { db, must } from "@/lib/supabase";
import type { Draft } from "@/lib/types";

const ID_RE = /^[0-9a-f-]{36}$/i;
const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

export type DraftInput =
  | { kind: "post"; topic: string; brief: string; record?: string }
  | { kind: "connect"; name: string; role: string; brief: string };

export async function createDraft(input: DraftInput): Promise<Result & { draft?: Draft }> {
  await requireAuth();
  let draft: Draft | undefined;
  const res = await safe(async () => {
    const brief =
      input.kind === "post"
        ? { kind: "post" as const, topic: str(input.topic, 60), brief: str(input.brief, 2000), record: str(input.record, 500) }
        : { kind: "connect" as const, name: str(input.name, 100), role: str(input.role, 150), brief: str(input.brief, 1000) };
    if (brief.kind === "connect" && !brief.name) throw new Error("Name is required");
    if (brief.kind === "post" && !brief.brief && !brief.record) return { error: "Tell the coach what happened first." };
    const content = await draftLinkedIn(brief);
    if (!content) throw new Error("Empty draft");
    draft = must(
      await db()
        .from("drafts")
        .insert({
          kind: brief.kind,
          topic: brief.kind === "post" ? brief.topic : `${brief.name}${brief.role ? `, ${brief.role}` : ""}`,
          brief: brief.brief,
          content,
        })
        .select("*")
        .single<Draft>(),
    )!;
    revalidatePath("/linkedin");
  }, "The coach couldn't write a draft right now (Gemini may be busy). Try again in a minute.");
  return { ...res, draft };
}

export async function reviseDraft(id: string, current: string, instruction: string): Promise<Result & { content?: string }> {
  await requireAuth();
  let content: string | undefined;
  const res = await safe(async () => {
    if (!ID_RE.test(id)) throw new Error("Invalid id");
    const d = must(await db().from("drafts").select("kind").eq("id", id).single<{ kind: Draft["kind"] }>())!;
    content = await reviseLinkedIn(d.kind, str(current, 3000), str(instruction, 500));
    if (!content) throw new Error("Empty draft");
    must(await db().from("drafts").update({ content }).eq("id", id));
  }, "Couldn't rewrite it right now. Try again in a minute.");
  return { ...res, content };
}

export async function saveDraft(id: string, content: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    if (!ID_RE.test(id)) throw new Error("Invalid id");
    must(await db().from("drafts").update({ content: str(content, 3000) }).eq("id", id));
  }, "Couldn't save the draft.");
}

/** Marks a draft as posted (or sent, for a connection note). A post also ticks today's LinkedIn habit, if there is one. */
export async function markShared(id: string, content: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    if (!ID_RE.test(id)) throw new Error("Invalid id");
    const d = must(
      await db()
        .from("drafts")
        .update({ content: str(content, 3000), status: "shared", shared_at: new Date().toISOString() })
        .eq("id", id)
        .select("kind")
        .single<{ kind: Draft["kind"] }>(),
    )!;
    if (d.kind === "post") {
      const habitTask = (await getTasks(todayStr())).find((t) => !t.done && /linkedin/i.test(t.title));
      if (habitTask) must(await db().from("tasks").update({ done: true }).eq("id", habitTask.id));
    }
    revalidatePath("/", "layout");
  }, "Couldn't mark it as posted. Try again.");
}

/** Undo "Mark as posted". */
export async function markUnposted(id: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    if (!ID_RE.test(id)) throw new Error("Invalid id");
    must(await db().from("drafts").update({ status: "draft", shared_at: null }).eq("id", id));
    revalidatePath("/", "layout");
  });
}

export async function deleteDraft(id: string): Promise<Result> {
  await requireAuth();
  return safe(async () => {
    if (!ID_RE.test(id)) throw new Error("Invalid id");
    must(await db().from("drafts").delete().eq("id", id));
    revalidatePath("/linkedin");
  });
}
