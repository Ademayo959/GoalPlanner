import "server-only";
import { GoogleGenAI, type Content, type FunctionDeclaration } from "@google/genai";
import { addDays, formatDate, todayStr } from "./dates";
import { buildContext } from "./memory";
import { db, must } from "./supabase";
import { ensureDay, getRecentChat } from "./data";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

let client: GoogleGenAI | undefined;
function ai() {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

export function aiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

const PERSONA = `You are my personal goal coach for the year. You know my big goals, my daily habits and my history.
Be direct, warm and specific. Keep answers short unless I ask for detail. Use plain language.
Daily tasks should be small, concrete actions I can finish in one day that move a big goal forward.`;

// ---------- Planning ----------

export type SuggestedTask = { title: string; goal_id: string | null; reason: string };

export async function suggestTasks(date: string, existingTitles: string[]): Promise<SuggestedTask[]> {
  const context = await buildContext();
  const prompt = `${context}

## TASK
Plan ${formatDate(date)} (${date}). My habits are already on the list:
${existingTitles.map((t) => `- ${t}`).join("\n") || "(none)"}

Suggest 2 to 4 extra tasks for that day that move my active big goals forward.
Favour goals I've neglected recently, build on what I did in the last few days, and keep the total load realistic.
Don't repeat the habits. Use the goal ids from the list above, or null if a task isn't tied to a goal.
"reason" is one short sentence on why this task, today.`;

  const res = await ai().models.generateContent({
    model: MODEL,
    contents: prompt,
    config: {
      systemInstruction: PERSONA,
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: {
          tasks: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                goal_id: { type: ["string", "null"] },
                reason: { type: "string" },
              },
              required: ["title", "goal_id", "reason"],
            },
          },
        },
        required: ["tasks"],
      },
    },
  });

  const parsed = JSON.parse(res.text ?? "{}") as { tasks?: SuggestedTask[] };
  return (parsed.tasks ?? []).filter((t) => t.title?.trim()).slice(0, 4);
}

// ---------- Summaries (the long-term memory) ----------

export async function summarizeDay(date: string) {
  const context = await buildContext();
  const res = await ai().models.generateContent({
    model: MODEL,
    contents: `${context}

## TASK
Write a 2-3 sentence factual summary of ${date} for your own memory: what I did, what I skipped,
any pattern worth noticing (e.g. a habit skipped several days running), and anything from my note.
Plain text, no greeting.`,
    config: { systemInstruction: PERSONA },
  });
  const summary = res.text?.trim();
  if (summary) must(await db().from("days").update({ summary }).eq("date", date));
  return summary;
}

export async function summarizeWeek(weekStartDate: string) {
  const context = await buildContext();
  const res = await ai().models.generateContent({
    model: MODEL,
    contents: `${context}

## TASK
Write a 3-4 sentence summary of the week starting ${weekStartDate}: progress per big goal,
habit consistency, and the main thing to focus on next week. Plain text.`,
    config: { systemInstruction: PERSONA },
  });
  const summary = res.text?.trim();
  if (summary) {
    must(
      await db()
        .from("weekly_summaries")
        .upsert({ week_start: weekStartDate, summary }, { onConflict: "week_start" }),
    );
  }
  return summary;
}

// ---------- Chat ----------

const tools: FunctionDeclaration[] = [
  {
    name: "save_memory",
    description:
      "Save a lasting fact about me (preference, constraint, life event, decision) so you remember it in future. " +
      "Only use for things that will still matter in a week or more.",
    parametersJsonSchema: {
      type: "object",
      properties: { content: { type: "string", description: "The fact, written as a short sentence." } },
      required: ["content"],
    },
  },
  {
    name: "add_task",
    description: "Add a task to my list for today or tomorrow when I ask you to.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        day: { type: "string", enum: ["today", "tomorrow"] },
        title: { type: "string" },
        goal_id: { type: ["string", "null"], description: "Id of the related big goal, or null." },
      },
      required: ["day", "title"],
    },
  },
];

async function runTool(name: string, args: Record<string, unknown>) {
  if (name === "save_memory") {
    const content = String(args.content ?? "").trim().slice(0, 500);
    if (!content) return { ok: false };
    must(await db().from("memories").insert({ content, source: "chat" }));
    return { ok: true };
  }
  if (name === "add_task") {
    const date = args.day === "tomorrow" ? addDays(todayStr(), 1) : todayStr();
    const title = String(args.title ?? "").trim().slice(0, 200);
    if (!title) return { ok: false };
    await ensureDay(date);
    const goal_id = typeof args.goal_id === "string" && args.goal_id ? args.goal_id : null;
    const { error } = await db().from("tasks").insert({ date, title, goal_id, source: "manual", sort: 100 });
    if (error) {
      // Most likely an invalid goal id from the model. Retry without it.
      must(await db().from("tasks").insert({ date, title, source: "manual", sort: 100 }));
    }
    return { ok: true, date };
  }
  return { ok: false, error: "unknown tool" };
}

/** Sends a message, lets Gemini call tools, stores both sides, returns the reply. */
export async function chat(message: string) {
  const [context, history] = await Promise.all([buildContext(), getRecentChat(30)]);

  const contents: Content[] = history.map((m) => ({ role: m.role, parts: [{ text: m.content }] }));
  contents.push({ role: "user", parts: [{ text: message }] });

  const systemInstruction = `${PERSONA}

Below is everything you remember about me. Use it. If I tell you something lasting about myself, call save_memory.

${context}`;

  let reply = "";
  for (let round = 0; round < 4; round++) {
    const res = await ai().models.generateContent({
      model: MODEL,
      contents,
      config: { systemInstruction, tools: [{ functionDeclarations: tools }] },
    });
    const calls = res.functionCalls ?? [];
    if (!calls.length) {
      reply = res.text?.trim() ?? "";
      break;
    }
    const modelContent = res.candidates?.[0]?.content;
    if (modelContent) contents.push(modelContent);
    const responses = [];
    for (const call of calls) {
      const result = await runTool(call.name ?? "", (call.args ?? {}) as Record<string, unknown>);
      responses.push({ functionResponse: { id: call.id, name: call.name, response: result } });
    }
    contents.push({ role: "user", parts: responses });
  }

  if (!reply) reply = "Done.";
  must(
    await db().from("chat_messages").insert([
      { role: "user", content: message },
      { role: "model", content: reply },
    ]),
  );
  return reply;
}
