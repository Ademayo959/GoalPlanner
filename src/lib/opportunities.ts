import "server-only";
import { aiConfigured, pickOpportunities, type OpportunityCandidate } from "./ai";
import { todayStr } from "./dates";
import { db, must, rows } from "./supabase";
import type { Opportunity } from "./types";

/** Free sources with real, current listings. Links are taken from these feeds, never invented. */
const RSS_FEEDS = [
  { name: "Opportunity Desk", url: "https://opportunitydesk.org/feed/" },
  { name: "Opportunities for Africans", url: "https://www.opportunitiesforafricans.com/feed/" },
  { name: "Opportunities Corners", url: "https://opportunitiescorners.com/feed/" },
];
const DEVPOST =
  "https://devpost.com/api/hackathons?status[]=upcoming&status[]=open&open_to[]=public&challenge_type[]=online&order_by=deadline";

const UA = "Mozilla/5.0 (compatible; GoalHelper/1.0; personal opportunity tracker)";

export function safeUrl(u: string) {
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Reads "Deadline: January 17, 2027" (or "17 January 2027") from listing text. */
export function parseDeadline(text: string) {
  const m =
    text.match(/deadline[^a-z0-9]{0,5}(?:is\s)?([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i) ??
    text.match(/deadline[^a-z0-9]{0,5}(?:is\s)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+),?\s+(\d{4})/i);
  if (!m) return null;
  const [month, day] = /^\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
  const mi = MONTHS.indexOf(month.toLowerCase());
  if (mi < 0) return null;
  return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
}

async function getText(url: string) {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000), cache: "no-store" });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
}

async function fromRss(feed: (typeof RSS_FEEDS)[number]): Promise<OpportunityCandidate[]> {
  const xml = await getText(feed.url);
  return xml
    .split("<item>")
    .slice(1)
    .flatMap((item) => {
      const tag = (t: string) => decode(item.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] ?? "");
      const url = safeUrl(tag("link"));
      const title = tag("title");
      if (!url || !title) return [];
      const categories = [...item.matchAll(/<category>([\s\S]*?)<\/category>/g)].map((m) => decode(m[1])).join(", ");
      return [{ title, url, text: `${categories ? `[${categories}] ` : ""}${tag("description")}`, source: feed.name }];
    });
}

async function fromDevpost(): Promise<OpportunityCandidate[]> {
  const data = JSON.parse(await getText(DEVPOST)) as {
    hackathons?: {
      title: string;
      url: string;
      submission_period_dates?: string;
      prize_amount?: string;
      themes?: { name: string }[];
      time_left_to_submission?: string;
    }[];
  };
  return (data.hackathons ?? []).flatMap((h) => {
    const url = safeUrl(h.url);
    if (!url) return [];
    const prize = decode(h.prize_amount ?? "");
    const themes = (h.themes ?? []).map((t) => t.name).join(", ");
    return [
      {
        title: h.title,
        url,
        text: `Online hackathon. ${h.submission_period_dates ?? ""}. ${h.time_left_to_submission ?? ""}. Prizes: ${prize}. Themes: ${themes}.`,
        source: "Devpost",
      },
    ];
  });
}

export async function getOpenOpportunities(): Promise<Opportunity[]> {
  return rows(
    await db()
      .from("opportunities")
      .select("*")
      .in("status", ["new", "scheduled"])
      .order("deadline", { ascending: true, nullsFirst: false })
      .order("created_at"),
  );
}

export async function getAllOpportunities(): Promise<Opportunity[]> {
  return rows(await db().from("opportunities").select("*").order("created_at", { ascending: false }).limit(300));
}

/**
 * Pulls fresh listings, lets the coach pick the ones that fit, and saves new ones.
 * Returns how many were added.
 */
export async function findOpportunities() {
  if (!aiConfigured()) throw new Error("GEMINI_API_KEY is not set");
  const results = await Promise.allSettled([...RSS_FEEDS.map(fromRss), fromDevpost()]);
  results.forEach((r) => r.status === "rejected" && console.error("Opportunity source failed", r.reason));
  const all = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!all.length) throw new Error("Couldn't reach any opportunity sources");

  // Skip anything already seen (in any status) and duplicates across feeds.
  const seen = new Set(
    rows<{ url: string; title: string }>(await db().from("opportunities").select("url, title")).flatMap((o) => [
      o.url,
      o.title.toLowerCase(),
    ]),
  );
  const fresh: OpportunityCandidate[] = [];
  for (const c of all) {
    if (seen.has(c.url) || seen.has(c.title.toLowerCase())) continue;
    seen.add(c.url).add(c.title.toLowerCase());
    fresh.push(c);
  }
  if (!fresh.length) return 0;

  const today = todayStr();
  const candidates = fresh.slice(0, 45);
  const picks = await pickOpportunities(candidates, today);
  const rowsToAdd = picks.flatMap((p) => {
    const c = candidates[p.n];
    const deadline = parseDeadline(c.text) ?? (p.deadline && /^\d{4}-\d{2}-\d{2}$/.test(p.deadline) ? p.deadline : null);
    if (deadline && deadline < today) return [];
    return [
      {
        url: c.url,
        title: c.title.slice(0, 300),
        org: "",
        kind: p.kind.slice(0, 30),
        region: p.region.slice(0, 30),
        deadline,
        summary: p.summary.slice(0, 500),
        why_you: p.why_you.slice(0, 300),
        source: c.source,
      },
    ];
  });
  if (rowsToAdd.length) {
    must(await db().from("opportunities").upsert(rowsToAdd, { onConflict: "url", ignoreDuplicates: true }));
  }
  return rowsToAdd.length;
}

/** Keeps the queue topped up. Used by the evening cron. */
export async function topUpOpportunities(min = 4) {
  const { count } = await db().from("opportunities").select("id", { count: "exact", head: true }).eq("status", "new");
  if ((count ?? 0) >= min) return 0;
  return findOpportunities();
}
