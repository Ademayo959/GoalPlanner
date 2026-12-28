import "server-only";
import { GoogleGenAI, type Content, type FunctionDeclaration } from "@google/genai";
import { addDays, formatDate, nowTime, todayStr } from "./dates";
import { buildContext } from "./memory";
import { db, must } from "./supabase";
import { ensureDay, getRecentChat, getTasks } from "./data";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
/** Lighter model, used first for quick structured jobs (plans, swaps, verses) and as the fallback for chat. */
const FAST_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";

let client: GoogleGenAI | undefined;
function ai() {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

type GenerateParams = Parameters<GoogleGenAI["models"]["generateContent"]>[0];

/**
 * generateContent that moves straight to the other model when one is overloaded.
 * fast = true tries the light model first (about 1-2 s), which is what planning uses.
 */
async function generate(params: Omit<GenerateParams, "model">, { fast = false } = {}) {
  const busy = (err: unknown) => /\b(429|500|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|aborted/i.test(String(err));
  const attempts = fast ? [FAST_MODEL, MODEL, FAST_MODEL] : [MODEL, FAST_MODEL, MODEL];
  let lastErr: unknown;
  // An overloaded model can hang for minutes. Give up after a few seconds and try the next one.
  const limits = fast ? [9000, 15000, 20000] : [20000, 15000, 25000];
  for (let i = 0; i < attempts.length; i++) {
    try {
      return await ai().models.generateContent({
        ...params,
        model: attempts[i],
        config: { ...params.config, abortSignal: AbortSignal.timeout(limits[i]) },
      });
    } catch (err) {
      lastErr = err;
      const timedOut = (err as Error)?.name === "TimeoutError" || (err as Error)?.name === "AbortError";
      if (!busy(err) && !timedOut) throw err;
      if (i === 1) await new Promise((r) => setTimeout(r, 800));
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
- Mayowa is a Christian and his faith matters most to him. Respect it and protect the time for it. Quiet time is his Bible reading and prayer time, first thing each morning. Church is on Sunday.
- You are a planning tool, not a spiritual guide. Don't give spiritual direction, interpret scripture for him, tell him what God wants, or act as a substitute for prayer, the Bible, his church or the Holy Spirit. If he brings up spiritual questions, encourage him to take them to God and the people in his church, and keep your part to practical planning.

Grades: don't mention his CGPA, GPA numbers or grade targets in task titles, reasons, notifications or encouragement.
Just plan the studying. Only talk about grades in chat when he brings them up.

Applications: more doing, less talking. He must complete at least 2 applications a week (internships, scholarships,
programmes, hackathons). Never talk him out of one because it looks like a stretch; he doesn't self-eliminate.

His order of priority: God first, then his books (school), then rest, then everything else.

What this app is for: consistency. He is building habits that last all year, not having heroic days.
- Remind him that small things matter. A 10-minute session done beats a 3-hour plan skipped. Showing up on a bad day is the win.
- Never guilt-trip him about a missed day. Help him restart the next morning.
- Rest is a goal, not a reward. Don't fill every free hour; leave breathing room between tasks and protect sleep.
- Less is more. When in doubt, plan fewer tasks. He must read for school on 5 to 6 days a week, so protect study time first.

Planning rules:
- Daily tasks are small, concrete actions he can finish that day, each moving a goal forward.
- Always respect his weekly schedule for that day of the week (see his profile). Free days can carry deep work; busy days stay light.
- Goals come in four kinds: projects (things he's building), mid goals (1-2 months: gigs, hackathons), 4-5 month goals, and big goals for the year. Break projects into small build steps he can do in one sitting. Mid goals are ranked by priority and often have due dates, so near deadlines come first, but keep the big goals moving too.
- When new work comes in (a gig, an exam, a deadline), make room for it: shrink or move lower-priority tasks rather than piling on.`;

// ---------- Planning ----------

export type SuggestedTask = {
  title: string;
  goal_id: string | null;
  reason: string;
  start_time: string | null;
  duration_min: number | null;
  opportunity_id?: string | null;
};

export type ExistingTiming = { n: number; start_time: string | null; duration_min: number | null };

const TASK_ITEM = {
  type: "object",
  properties: {
    title: { type: "string" },
    goal_id: { type: ["string", "null"] },
    reason: { type: "string" },
    start_time: { type: ["string", "null"], description: "24h HH:MM" },
    duration_min: { type: ["integer", "null"] },
    opportunity_id: { type: ["string", "null"] },
  },
  required: ["title", "goal_id", "reason", "start_time", "duration_min"],
};

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    existing: {
      type: "array",
      items: {
        type: "object",
        properties: {
          n: { type: "integer" },
          start_time: { type: ["string", "null"] },
          duration_min: { type: ["integer", "null"] },
        },
        required: ["n", "start_time", "duration_min"],
      },
    },
    tasks: { type: "array", items: TASK_ITEM },
  },
  required: ["existing", "tasks"],
};

const TASKS_SCHEMA = { type: "object", properties: { tasks: { type: "array", items: TASK_ITEM } }, required: ["tasks"] };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
function cleanTiming<T extends { start_time: string | null; duration_min: number | null }>(t: T): T {
  const start = t.start_time && TIME_RE.test(t.start_time.slice(0, 5)) ? t.start_time.slice(0, 5) : null;
  const dur = Number.isInteger(t.duration_min) && t.duration_min! >= 5 && t.duration_min! <= 480 ? t.duration_min : null;
  return { ...t, start_time: start, duration_min: dur };
}

async function askJson<T>(prompt: string, schema: object): Promise<T> {
  const res = await generate(
    { contents: prompt, config: { systemInstruction: PERSONA, responseMimeType: "application/json", responseJsonSchema: schema } },
    { fast: true },
  );
  return JSON.parse(res.text ?? "{}") as T;
}

const SIZING = `Look up that weekday in my weekly schedule first, and size the day to fit it. Never overload me;
an overloaded plan is a recipe for disaster. Habits already on the list count toward the load. Rest blocks don't.
- Free days: at most 2 to 3 focused tasks in total, one of which can be a deep-work block (project, gig, DSA or CS50).
- Busy days (lectures most of the day): at most 1 small focused task on top of the habits.
- Church day: at most 1 light task after church, or nothing.
Studying is non-negotiable: I read for school on 5 to 6 days a week. If my revision habit isn't on the list and it
isn't Sunday, make one of the tasks a study session for my current courses. Don't mention grades or CGPA.
Favour mid goals with near deadlines, then goals I've neglected recently. Build on what I did in the last few days.`;

const TIMING = `Give every task a start time (24h "HH:MM") and a duration in minutes, so the day is a simple timeline:
- Never put a task during the fixed parts of that weekday in my schedule (lectures, classes, church, laundry).
- Quiet time (Bible reading and prayer) comes first in the morning, before anything else.
- Focus blocks: 30-45 min for LeetCode, 45-60 min for study, up to 90 min for deep work, about 60 min for an application.
- After each focus block (or two short ones) add a rest block of 15-30 min as its own task: reading comics, a walk,
  music, a nap. Link rest blocks to my Rest goal.
- Leave gaps. Don't stack the whole day back to back. Nothing after 22:30. No overlaps.
- If a habit has a reminder time, keep it close to that time unless it clashes.`;

function listExisting(existing: { title: string; start_time: string | null; duration_min: number | null; fixed: boolean }[]) {
  return (
    existing
      .map(
        (t, i) =>
          `${i}. ${t.title}` +
          (t.fixed && t.start_time ? ` (fixed at ${t.start_time.slice(0, 5)}${t.duration_min ? `, ${t.duration_min} min` : ""})` : ""),
      )
      .join("\n") || "(none)"
  );
}

/**
 * Plans a day in one call: times for what's already on the list, plus new tasks with times.
 * `now` is the current time (HH:MM) when planning today, so nothing lands in the past.
 */
export async function suggestPlan(opts: {
  date: string;
  existing: { title: string; start_time: string | null; duration_min: number | null; fixed: boolean }[];
  applications: string;
  now: string | null;
}): Promise<{ existing: ExistingTiming[]; tasks: SuggestedTask[] }> {
  const context = await buildContext();
  const parsed = await askJson<{ existing?: ExistingTiming[]; tasks?: SuggestedTask[] }>(
    `${context}

${opts.applications}

## TASK
Plan ${formatDate(opts.date)} (${opts.date}).
${
  opts.now
    ? `This is TODAY and it's already ${opts.now}. Only plan the rest of the day: every start time must be at least
10 minutes after ${opts.now}. Size the plan to the hours actually left (e.g. at 18:00 there's room for 2-3 short
blocks, not a full day). Skip anything that only makes sense in the morning, and don't schedule quiet time if it's
past midday unless it's not done yet, in which case a short slot now is fine.`
    : `This is a future day, so plan it from the morning (quiet time first), using that weekday's schedule.`
}
Items marked "(carried over from …)" weren't finished on an earlier day. Give them a sensible new time, but if the
day is already full, keep them short or put them last; don't let them push out study or rest.
Already on the list (numbered):
${listExisting(opts.existing)}

${SIZING}

${TIMING}

Return:
- "existing": a start time and duration for each numbered item above (use its number as "n"). Keep fixed items as they are.
- "tasks": only the NEW tasks to add (focus tasks, rest blocks, and at most one application block). Don't repeat anything above.
Use goal ids from the goal lists, or null. For an application block, set "opportunity_id" to one of the ids listed under
APPLICATIONS and title it "Apply: <name>". Never plan an application on a day after its deadline.
Otherwise set opportunity_id to null.
"reason" is one short sentence on why this task, today.`,
    PLAN_SCHEMA,
  );
  return {
    existing: (parsed.existing ?? []).map(cleanTiming),
    tasks: (parsed.tasks ?? []).filter((t) => t.title?.trim()).slice(0, 8).map(cleanTiming),
  };
}

/** One replacement for a suggestion I didn't want, sized to the same slot. */
export async function suggestReplacement(date: string, rejected: string, durationMin: number | null, existingTitles: string[]) {
  const context = await buildContext();
  const parsed = await askJson<{ tasks?: SuggestedTask[] }>(
    `${context}

## TASK
For ${formatDate(date)} (${date}) you suggested "${rejected}" and I don't want to do that one today.
Give me exactly 1 different task instead: a different kind of action, ideally for a different goal${
      durationMin ? `, that fits in ${durationMin} minutes` : ", and no bigger than the one I rejected"
    }. Don't mention grades or CGPA. Already on the list:
${existingTitles.map((t) => `- ${t}`).join("\n") || "(none)"}
Use goal ids from the lists above, or null. Set start_time to null. "reason" is one short sentence on why this task, today.`,
    TASKS_SCHEMA,
  );
  return parsed.tasks?.find((t) => t.title?.trim());
}

/** Recovery mode: a single task of about 10 minutes for a wild day. */
export async function suggestRecoveryTask(date: string): Promise<SuggestedTask> {
  const fallback: SuggestedTask = {
    title: "Solve one easy LeetCode problem or read 5 pages of your notes (10 min)",
    goal_id: null,
    reason: "Wild day. Ten minutes keeps the streak alive, and that's the whole point today.",
    start_time: null,
    duration_min: 10,
  };
  if (!aiConfigured()) return fallback;
  try {
    const context = await buildContext();
    const parsed = await askJson<{ tasks?: SuggestedTask[] }>(
      `${context}

## TASK
Today (${formatDate(date)}) is a wild day and I'm switching to recovery mode. Everything else is cleared.
Give me exactly 1 task that takes about 10 minutes, needs no setup, and still moves one of my goals forward.
Put "(10 min)" at the end of the title, start_time null, duration_min 10. The "reason" should remind me in one
sentence that small things still count.`,
      TASKS_SCHEMA,
    );
    const t = parsed.tasks?.find((x) => x.title?.trim());
    return t ? { ...t, start_time: null, duration_min: 10 } : fallback;
  } catch {
    return fallback;
  }
}

// ---------- Daily verse ----------

/** Picks a verse reference that fits what I'm going through. The text itself is fetched from a Bible API. */
export async function pickVerse(date: string, avoid: string[]): Promise<{ reference: string; theme: string } | null> {
  if (!aiConfigured()) return null;
  const context = await buildContext();
  const parsed = await askJson<{ reference?: string; theme?: string }>(
    `${context}

## TASK
Choose one Bible verse for me for ${formatDate(date)} that speaks to what I'm actually going through right now:
look at my recent days, my notes, my upcoming deadlines and the fears in my profile (feeling not enough, shyness,
consistency, waiting on opportunities, school pressure). Pick a well-known verse or short passage (max 3 verses)
and give its exact standard reference, like "Isaiah 41:10" or "Philippians 4:6-7".
Don't use any of these recent ones: ${avoid.join(", ") || "(none)"}.
"theme" is 2 to 6 words naming the situation it speaks to, like "When you feel behind". No explanation.`,
    {
      type: "object",
      properties: { reference: { type: "string" }, theme: { type: "string" } },
      required: ["reference", "theme"],
    },
  );
  const reference = parsed.reference?.trim();
  if (!reference || !/^[1-3]?\s?[A-Za-z][A-Za-z ]+ \d{1,3}:\d{1,3}(-\d{1,3})?$/.test(reference)) return null;
  return { reference, theme: (parsed.theme ?? "").trim().slice(0, 60) };
}

// ---------- Opportunities ----------

export type OpportunityCandidate = { title: string; url: string; text: string; source: string };
export type OpportunityPick = {
  n: number;
  kind: string;
  region: string;
  deadline: string | null;
  summary: string;
  why_you: string;
};

/** From a list of real listings, picks the ones worth my time. Links always come from the listing, never the model. */
export async function pickOpportunities(
  candidates: OpportunityCandidate[],
  today: string,
  query?: string,
): Promise<OpportunityPick[]> {
  const context = await buildContext();
  const list = candidates.map((c, i) => `${i}. [${c.source}] ${c.title}\n   ${c.text.slice(0, 260)}`).join("\n");
  const parsed = await askJson<{ picks?: OpportunityPick[] }>(
    `${context}

## TASK
Today is ${today}. Below are real opportunity listings. Pick up to 12 that I can apply to as a 300-level
Nigerian Software Engineering undergraduate: tech and software internships (local, remote or abroad), undergraduate scholarships and exchanges, fellowships,
tech/leadership programmes, conferences with funding, and hackathons I can enter online or in Nigeria.
Don't self-eliminate for me: include stretches and things I'd be nervous to apply for.
${query ? `He searched specifically for: "${query}". Only pick listings that match that.\n` : ""}Only exclude listings that are clearly postgraduate/PhD-only, for unrelated professions, already past their deadline,
or that charge an application fee.

${list}

For each pick return: "n" (its number), "kind" (one of internship, scholarship, fellowship, programme, hackathon,
conference, competition, other), "region" ("nigeria", "africa" or "international"), "deadline" as YYYY-MM-DD if
the listing says one (else null), "summary" (one plain sentence on what it is and what you get), and "why_you"
(one short sentence on why it fits me). Best fits first.`,
    {
      type: "object",
      properties: {
        picks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              n: { type: "integer" },
              kind: { type: "string" },
              region: { type: "string" },
              deadline: { type: ["string", "null"] },
              summary: { type: "string" },
              why_you: { type: "string" },
            },
            required: ["n", "kind", "region", "deadline", "summary", "why_you"],
          },
        },
      },
      required: ["picks"],
    },
  );
  return (parsed.picks ?? []).filter((p) => Number.isInteger(p.n) && p.n >= 0 && p.n < candidates.length).slice(0, 12);
}

// ---------- End-of-day log ----------

export type DayLog = {
  done_ids: string[];
  added: { title: string; duration_min: number | null; goal_id: string | null }[];
};

/** Reads what I said I did and matches it to the day's tasks. */
export async function parseDayLog(
  date: string,
  text: string,
  tasks: { id: string; title: string; done: boolean }[],
): Promise<DayLog> {
  const context = await buildContext();
  const parsed = await askJson<Partial<DayLog>>(
    `${context}

## TASK
It's the end of ${formatDate(date)} (${date}). Here's what I said I did today, in my own words:
"""${text}"""

My task list for the day:
${tasks.map((t) => `- [task_id:${t.id}] [${t.done ? "x" : " "}] ${t.title}`).join("\n") || "(empty)"}

Return:
- "done_ids": ids of tasks on the list that I clearly said I did (only ones not already ticked). If unsure, leave it out.
- "added": things I said I did that aren't on the list, e.g. something came up and I had to read. Short title like
  "Read for the OS test (1 hr)", duration_min if I said how long (else null), and goal_id from the goal lists if it
  clearly fits one (else null). Add every separate activity I mention, even small or unplanned ones like helping
  a friend, as its own item. Don't add things I only planned or wanted to do, and don't add things already on the list.`,
    {
      type: "object",
      properties: {
        done_ids: { type: "array", items: { type: "string" } },
        added: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              duration_min: { type: ["integer", "null"] },
              goal_id: { type: ["string", "null"] },
            },
            required: ["title", "duration_min", "goal_id"],
          },
        },
      },
      required: ["done_ids", "added"],
    },
  );
  const ids = new Set(tasks.filter((t) => !t.done).map((t) => t.id));
  return {
    done_ids: (parsed.done_ids ?? []).filter((id) => ids.has(id)),
    added: (parsed.added ?? []).filter((a) => a.title?.trim()).slice(0, 10),
  };
}

// ---------- LinkedIn ----------

const LINKEDIN_VOICE = `Write as Mayowa, in first person, the way he'd actually write: short, casual, human, specific.
- Plain sentences and short paragraphs. Concrete details (what he built, numbers, what went wrong, what he learned).
- Never use: "thrilled", "excited to announce", "humbled", "delighted", "journey", "game-changer", "leverage",
  "in today's fast-paced world", em dashes, emoji, or a wall of hashtags. At most 3 relevant hashtags (written like #BuildingInPublic) on the last line, or none.
- No bragging and no false modesty. Credit people who helped. It's fine to end with a short question.
- Don't mention his CGPA or grades unless the brief asks for it.
- Facts: only state what's in his brief or in the record item he picked. Don't pull other facts from his profile into it,
  don't link unrelated things, and never invent numbers, people, nominations or thank-yous he didn't mention.
  If a detail would help but isn't given, leave it out.
- Output only the text, no quotes, labels or bullet points.`;

export type LinkedInBrief =
  | { kind: "post"; topic: string; brief: string; record?: string }
  | { kind: "connect"; name: string; role: string; brief: string };

/** Drafts a LinkedIn post or connection note in Mayowa's voice, from his real record. */
export async function draftLinkedIn(b: LinkedInBrief) {
  const context = await buildContext();
  const task =
    b.kind === "post"
      ? `Draft a LinkedIn post. Type: ${b.topic}.
What happened, in his words: ${b.brief || "(nothing extra)"}
${b.record ? `From his record: ${b.record}` : ""}
Keep it under 1,200 characters, with a strong first line (LinkedIn cuts off after about 2 lines).`
      : `Draft a LinkedIn connection request note to ${b.name}${b.role ? ` (${b.role})` : ""}.
Why he wants to connect, in his words: ${b.brief || "(not given)"}
Rules for the note: aim for under 200 characters, never over 280 (free LinkedIn accounts are often limited to 200).
Say who he is in a few words, one specific reason he's reaching out, and an easy close. No pitch, no asking for a job.`;
  const res = await generate(
    {
      contents: `${context}\n\n## TASK\n${task}`,
      config: { systemInstruction: `${PERSONA}\n\n${LINKEDIN_VOICE}` },
    },
    { fast: true },
  );
  return cleanDraft(res.text ?? "");
}

/** Rewrites a draft following a short instruction ("make it shorter", "mention VoteLive"). */
export async function reviseLinkedIn(kind: "post" | "connect", current: string, instruction: string) {
  const res = await generate(
    {
      contents: `Here is a LinkedIn ${kind === "post" ? "post" : "connection note"} draft:

${current}

Change it like this: ${instruction}
Keep everything else the same unless the change needs it.${kind === "connect" ? " Stay under 280 characters." : ""}
Output only the new text.`,
      config: { systemInstruction: LINKEDIN_VOICE },
    },
    { fast: true },
  );
  return cleanDraft(res.text ?? "");
}

function cleanDraft(text: string) {
  return text
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\s+—\s+/g, ", ")
    .trim();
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
    const res = await generate(
      {
        contents: `${context}

## TASK
Write one short push notification (max 110 characters) to encourage me right now. Make it specific to how today
or this week is actually going, or to one of my goals. Theme: consistency and small steps matter.
No emoji, no hashtags, no quotes around it, no scripture, no grades or CGPA. Just the sentence.`,
        config: { systemInstruction: PERSONA },
      },
      { fast: true },
    );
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
          enum: ["project", "mid", "months", "year"],
          description:
            "project = something I'm building (an app, a library, a site), mid = 1-2 months (gigs, hackathons), months = 4-5 months, year = big goal for the year.",
        },
        due_date: { type: ["string", "null"], description: "Deadline as YYYY-MM-DD, or null." },
      },
      required: ["title", "horizon"],
    },
  },
  {
    name: "add_task",
    description:
      "Add a task to my list. Use for planning (done=false) or for logging something I already did that wasn't on the list (done=true).",
    parametersJsonSchema: {
      type: "object",
      properties: {
        day: { type: "string", description: "today, tomorrow, yesterday, or YYYY-MM-DD" },
        title: { type: "string" },
        goal_id: { type: ["string", "null"], description: "Id of the related goal, or null." },
        start_time: { type: ["string", "null"], description: "24h HH:MM if known, else null." },
        duration_min: { type: ["integer", "null"], description: "Minutes, if known." },
        done: { type: "boolean", description: "true if I've already done it." },
      },
      required: ["day", "title"],
    },
  },
  {
    name: "update_task",
    description:
      "Change one of my existing tasks (use a task id from TODAY'S TASKS or TOMORROW'S TASKS): rename it, move its time, change how long, tick it done or untick it.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        title: { type: ["string", "null"] },
        start_time: { type: ["string", "null"], description: "24h HH:MM, or null to leave unchanged." },
        duration_min: { type: ["integer", "null"] },
        done: { type: ["boolean", "null"], description: "true = done, false = not done, null = unchanged." },
        clear_time: { type: "boolean", description: "true to remove the start time (any time of day)." },
      },
      required: ["task_id"],
    },
  },
  {
    name: "remove_task",
    description: "Remove a task from my list when I ask you to (use its task id).",
    parametersJsonSchema: {
      type: "object",
      properties: { task_id: { type: "string" } },
      required: ["task_id"],
    },
  },
];

/** "today" | "tomorrow" | "yesterday" | "YYYY-MM-DD" (within a week either way) -> date. */
function resolveDay(day: string) {
  const today = todayStr();
  if (day === "today") return today;
  if (day === "tomorrow") return addDays(today, 1);
  if (day === "yesterday") return addDays(today, -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day >= addDays(today, -7) && day <= addDays(today, 14)) return day;
  return null;
}

/** Set when a chat tool changed tasks, so the caller knows to refresh the page. */
let changed = false;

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
          horizon: ["project", "mid", "months", "year"].includes(String(args.horizon)) ? String(args.horizon) : "mid",
          due_date: /^\d{4}-\d{2}-\d{2}$/.test(String(args.due_date ?? "")) ? String(args.due_date) : null,
          sort: 1000,
        })
        .select("id")
        .single(),
    );
    return { ok: true, goal_id: (goal as { id: string }).id };
  }
  if (name === "add_task") {
    const date = resolveDay(String(args.day ?? "today"));
    if (!date) return { ok: false, error: "unknown day" };
    const title = String(args.title ?? "").trim().slice(0, 200);
    if (!title) return { ok: false };
    await ensureDay(date);
    const goal_id = typeof args.goal_id === "string" && args.goal_id ? args.goal_id : null;
    const timing = cleanTiming({
      start_time: typeof args.start_time === "string" ? args.start_time : null,
      duration_min: typeof args.duration_min === "number" ? args.duration_min : null,
    });
    const row = { date, title, source: "manual", sort: 100, done: args.done === true, ...timing };
    const first = await db().from("tasks").insert({ ...row, goal_id }).select("id").single();
    // Most likely an invalid goal id from the model. Retry without it.
    const res = first.error ? await db().from("tasks").insert(row).select("id").single() : first;
    const created = must(res) as { id: string };
    changed = true;
    return { ok: true, date, task_id: created.id };
  }
  if (name === "update_task" || name === "remove_task") {
    const id = String(args.task_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "invalid task id" };
    const task = must(await db().from("tasks").select("id, opportunity_id, done").eq("id", id).maybeSingle()) as
      | { id: string; opportunity_id: string | null; done: boolean }
      | null;
    if (!task) return { ok: false, error: "task not found" };
    if (name === "remove_task") {
      must(await db().from("tasks").delete().eq("id", id));
      if (task.opportunity_id && !task.done) {
        must(await db().from("opportunities").update({ status: "new" }).eq("id", task.opportunity_id).eq("status", "scheduled"));
      }
      changed = true;
      return { ok: true };
    }
    const patch: Record<string, unknown> = {};
    const title = typeof args.title === "string" ? args.title.trim().slice(0, 200) : "";
    if (title) patch.title = title;
    const timing = cleanTiming({
      start_time: typeof args.start_time === "string" ? args.start_time : null,
      duration_min: typeof args.duration_min === "number" ? args.duration_min : null,
    });
    if (timing.start_time) patch.start_time = timing.start_time;
    if (args.clear_time === true) patch.start_time = null;
    if (timing.duration_min) patch.duration_min = timing.duration_min;
    if (typeof args.done === "boolean") patch.done = args.done;
    if (!Object.keys(patch).length) return { ok: false, error: "nothing to change" };
    must(await db().from("tasks").update(patch).eq("id", id));
    if (typeof args.done === "boolean" && task.opportunity_id) {
      must(
        await db()
          .from("opportunities")
          .update(args.done ? { status: "applied", applied_at: new Date().toISOString() } : { status: "scheduled", applied_at: null })
          .eq("id", task.opportunity_id),
      );
    }
    changed = true;
    return { ok: true };
  }
  return { ok: false, error: "unknown tool" };
}

/** Sends a message, lets Gemini call tools, stores both sides, returns the reply. */
export async function chat(message: string) {
  changed = false;
  const today = todayStr();
  const [context, history, todayTasks, tomorrowTasks] = await Promise.all([
    buildContext(),
    getRecentChat(30),
    getTasks(today),
    getTasks(addDays(today, 1)),
  ]);
  const taskList = (list: Awaited<ReturnType<typeof getTasks>>) =>
    list
      .map(
        (t) =>
          `- [task_id:${t.id}] [${t.done ? "x" : " "}] ${t.start_time ? t.start_time.slice(0, 5) + " " : ""}${t.title}` +
          (t.duration_min ? ` (${t.duration_min} min)` : "") +
          (t.carried_from ? ` (carried over from ${t.carried_from})` : ""),
      )
      .join("\n") || "(none)";

  const contents: Content[] = history.map((m) => ({ role: m.role, parts: [{ text: m.content }] }));
  contents.push({ role: "user", parts: [{ text: message }] });

  const systemInstruction = `${PERSONA}

Below is everything you remember about me. Use it. If I tell you something lasting about myself, call save_memory.

You can edit my task lists directly with add_task, update_task and remove_task. When I ask you to change my day
("move LeetCode to 6pm", "drop the LinkedIn post", "add 30 min reading at 9"), just do it, then confirm in one line.
When I tell you what I did, tick off the matching tasks and add anything that wasn't on the list as done.
Unfinished tasks carry over to the next day automatically and are marked "(carried over …)". You can move, shorten
or remove them like any other task, e.g. if I say "drop the carried LeetCode" or "move it to Friday".
When you add tasks for today, never give them a start time earlier than now.
Don't overload the day when adding things. Current time: ${nowTime()}.

## TODAY'S TASKS (${today})
${taskList(todayTasks)}

## TOMORROW'S TASKS (${addDays(today, 1)})
${taskList(tomorrowTasks)}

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
  return { reply, changedTasks: changed };
}
