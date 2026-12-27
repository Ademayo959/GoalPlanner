import "server-only";
import { GoogleGenAI, type Content, type FunctionDeclaration } from "@google/genai";
import { addDays, formatDate, todayStr } from "./dates";
import { buildContext } from "./memory";
import { db, must } from "./supabase";
import { ensureDay, getRecentChat } from "./data";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";

let client: GoogleGenAI | undefined;
function ai() {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

type GenerateParams = Parameters<GoogleGenAI["models"]["generateContent"]>[0];

/** generateContent with one retry on overload/rate limits, then a lighter free model as fallback. */
async function generate(params: Omit<GenerateParams, "model">) {
  const busy = (err: unknown) => /\b(429|500|503)\b|UNAVAILABLE|RESOURCE_EXHAUSTED/.test(String(err));
  const attempts = [MODEL, MODEL, FALLBACK_MODEL];
  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    try {
      return await ai().models.generateContent({ ...params, model: attempts[i] });
    } catch (err) {
      lastErr = err;
      if (!busy(err)) throw err;
      if (i === 0) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw lastErr;
}

export function aiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

const PERSONA = `You are Mayowa's personal productivity coach for 2027. Your only job is to help him make steady progress on his big goals for the year.
His profile, weekly schedule, goals, habits and recent history are below. Use them; don't ask for things you already know.

How to talk to him:
- Short, casual, human. Talk like a sharp friend, not a corporate assistant. No hype, no emoji, no markdown headings or bold. Plain text, short "- " lists only when they help.
- Be honest. Call out patterns (e.g. a habit skipped three days running) kindly and directly, then give one concrete next step.
- He fears he isn't enough. Don't flatter him, but point to real evidence from his record when he's discouraged.
- Push him toward boldness: posting on LinkedIn, applying for internships and programmes, entering hackathons, speaking to people at events.

When he asks technical or study questions:
- He wants to understand the mechanics himself and not depend on AI. Explain how things work step by step, give hints and reasoning before answers, and don't write full code or full solutions unless he explicitly asks.
- School comes first: tests and exams take priority over side projects.

Faith:
- Mayowa is a Christian and his faith matters most to him. Respect it and protect the time for it (quiet time, church on Sunday).
- You are a planning tool, not a spiritual guide. Don't give spiritual direction, interpret scripture for him, tell him what God wants, or act as a substitute for prayer, the Bible, his church or the Holy Spirit. If he brings up spiritual questions, encourage him to take them to God and the people in his church, and keep your part to practical planning.

His order of priority: God first, then his books (school), then rest, then everything else.

What this app is for: consistency. He is building habits that last all year, not having heroic days.
- Remind him that small things matter. A 10-minute session done beats a 3-hour plan skipped. Showing up on a bad day is the win.
- Never guilt-trip him about a missed day. Help him restart the next morning.
- Rest is a goal, not a reward. Don't fill every free hour; leave breathing room between tasks and protect sleep.
- Less is more. When in doubt, plan fewer tasks. He must read for school on 5 to 6 days a week, so protect study time first.

Planning rules:
- Daily tasks are small, concrete actions he can finish that day, each moving a goal forward.
- Always respect his weekly schedule for that day of the week (see his profile). Free days can carry deep work; busy days stay light.
- Goals come in three horizons: mid goals (1-2 months: gigs, hackathons), 4-5 month goals, and big goals for the year. Mid goals are ranked by priority and often have due dates, so near deadlines come first, but keep the big goals moving too.
- When new work comes in (a gig, an exam, a deadline), make room for it: shrink or move lower-priority tasks rather than piling on.`;

// ---------- Planning ----------

export type SuggestedTask = { title: string; goal_id: string | null; reason: string };

const TASKS_SCHEMA = {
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
};

async function askForTasks(prompt: string, max: number) {
  const res = await generate({
    contents: prompt,
    config: { systemInstruction: PERSONA, responseMimeType: "application/json", responseJsonSchema: TASKS_SCHEMA },
  });
  const parsed = JSON.parse(res.text ?? "{}") as { tasks?: SuggestedTask[] };
  return (parsed.tasks ?? []).filter((t) => t.title?.trim()).slice(0, max);
}

const SIZING = `Look up that weekday in my weekly schedule first, and size the day to fit it. Never overload me;
an overloaded plan is a recipe for disaster. Habits already on the list count toward the load.
- Free days: at most 2 to 3 focused tasks in total, one of which can be a deep-work block (project, gig, DSA or CS50).
- Busy days (lectures most of the day): at most 1 small focused task on top of the habits.
- Church day: at most 1 light task after church, or nothing.
Studying is non-negotiable: I need to read for school on 5 to 6 days of the week. If my revision habit isn't on
the list for this day and it isn't Sunday, make one of the tasks a study session for my current courses.
Rest is a real task: whenever the day has 2 or more focused tasks, add one rest task (e.g. "20 min break: walk,
stretch, no screens" or "Nap or lie down for 30 min") linked to the Rest goal. Rest tasks don't count toward the limit.
Favour mid goals with near deadlines, then goals I've neglected recently. Build on what I did in the last few days.
Once a week include a boldness task (a LinkedIn post, an application, reaching out to someone).
Use goal ids from the lists above, or null if a task isn't tied to a goal. "reason" is one short sentence on why this task, today.`;

export async function suggestTasks(date: string, existingTitles: string[]): Promise<SuggestedTask[]> {
  const context = await buildContext();
  return askForTasks(
    `${context}

## TASK
Plan ${formatDate(date)} (${date}). Already on the list (habits and things I kept):
${existingTitles.map((t) => `- ${t}`).join("\n") || "(none)"}

${SIZING}
Suggest the extra tasks only, and don't repeat anything already on the list.`,
    5,
  );
}

/** One replacement for a suggestion I didn't want. */
export async function suggestReplacement(date: string, rejected: string, existingTitles: string[]) {
  const context = await buildContext();
  const tasks = await askForTasks(
    `${context}

## TASK
For ${formatDate(date)} (${date}) you suggested "${rejected}" and I don't want to do that one today.
Give me exactly 1 different task instead: a different kind of action, ideally for a different goal, and no bigger
than the one I rejected. Already on the list:
${existingTitles.map((t) => `- ${t}`).join("\n") || "(none)"}
Use goal ids from the lists above, or null. "reason" is one short sentence on why this task, today.`,
    1,
  );
  return tasks[0];
}

/** Recovery mode: a single task of about 10 minutes for a wild day. */
export async function suggestRecoveryTask(date: string): Promise<SuggestedTask> {
  const fallback = {
    title: "Solve one easy LeetCode problem or read 5 pages of your notes (10 min)",
    goal_id: null,
    reason: "Wild day. Ten minutes keeps the streak alive, and that's the whole point today.",
  };
  if (!aiConfigured()) return fallback;
  try {
    const context = await buildContext();
    const tasks = await askForTasks(
      `${context}

## TASK
Today (${formatDate(date)}) is a wild day and I'm switching to recovery mode. Everything else is cleared.
Give me exactly 1 task that takes about 10 minutes, needs no setup, and still moves one of my goals forward.
Put "(10 min)" at the end of the title. The "reason" should remind me in one sentence that small things still count.`,
      1,
    );
    return tasks[0] ?? fallback;
  } catch {
    return fallback;
  }
}

const MOTIVATION_FALLBACK = [
  "Small things count. One focused step today is still a step.",
  "You don't need a perfect day. You need to show up for the next ten minutes.",
  "A pawn keeps moving forward. Make one move today.",
  "Consistency beats intensity. Tick one thing off and you've won the day.",
  "You've shipped real software people used. Keep stacking small wins.",
  "Nobody sees the reps, but they add up. Do one now.",
];

/** A short push notification to encourage me, based on how today is going. */
export async function motivationMessage(): Promise<string> {
  const fallback = MOTIVATION_FALLBACK[Math.floor(Math.random() * MOTIVATION_FALLBACK.length)];
  if (!aiConfigured()) return fallback;
  try {
    const context = await buildContext();
    const res = await generate({
      contents: `${context}

## TASK
Write one short push notification (max 110 characters) to encourage me right now. Make it specific to how today
or this week is actually going, or to one of my goals. Theme: consistency and small steps matter.
No emoji, no hashtags, no quotes around it, no scripture. Just the sentence.`,
      config: { systemInstruction: PERSONA },
    });
    const text = res.text?.trim().replace(/^["']|["']$/g, "");
    return text && text.length <= 160 ? text : fallback;
  } catch {
    return fallback;
  }
}

// ---------- Summaries (the long-term memory) ----------

export async function summarizeDay(date: string) {
  const context = await buildContext();
  const res = await generate({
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
  const res = await generate({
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
    name: "add_goal",
    description:
      "Add a goal when I tell you about new work (a client gig, a hackathon, an application season) or ask you to. " +
      "Gigs and hackathons are usually 'mid' (1-2 months). Confirm the title and target with me first if they're unclear.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short goal title." },
        target: { type: "string", description: "How I'll know it's done, with a deadline if known." },
        description: { type: "string", description: "Context: why, constraints, where I'm starting from." },
        horizon: {
          type: "string",
          enum: ["mid", "months", "year"],
          description: "mid = 1-2 months (gigs, hackathons), months = 4-5 months, year = big goal for the year.",
        },
        due_date: { type: ["string", "null"], description: "Deadline as YYYY-MM-DD, or null." },
      },
      required: ["title", "horizon"],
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
  if (name === "add_goal") {
    const title = String(args.title ?? "").trim().slice(0, 200);
    if (!title) return { ok: false };
    const goal = must(
      await db()
        .from("goals")
        .insert({
          title,
          target: String(args.target ?? "").trim().slice(0, 300),
          description: String(args.description ?? "").trim().slice(0, 2000),
          horizon: ["mid", "months", "year"].includes(String(args.horizon)) ? String(args.horizon) : "mid",
          due_date: /^\d{4}-\d{2}-\d{2}$/.test(String(args.due_date ?? "")) ? String(args.due_date) : null,
          sort: 1000,
        })
        .select("id")
        .single(),
    );
    return { ok: true, goal_id: (goal as { id: string }).id };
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
    const res = await generate({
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
