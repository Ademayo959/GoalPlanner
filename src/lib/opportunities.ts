import "server-only";
import { aiConfigured, pickOpportunities, type OpportunityCandidate } from "./ai";
import { todayStr } from "./dates";
import { db, must, rows } from "./supabase";
import type { Opportunity } from "./types";

/** Free sources with real, current listings. Links are taken from these feeds, never invented. */
const SITES = [
  { name: "Opportunity Desk", base: "https://opportunitydesk.org" },
  { name: "Opportunities for Africans", base: "https://www.opportunitiesforafricans.com" },
  { name: "Opportunities Corners", base: "https://opportunitiescorners.com" },
];
type Feed = { name: string; url: string };
/** Latest posts plus each site's internships category. */
const DEFAULT_FEEDS: Feed[] = SITES.flatMap((site) => [
  { name: site.name, url: `${site.base}/feed/` },
  { name: site.name, url: `${site.base}/category/internships/feed/` },
]);
/** The same sites' search, for when you ask for something specific. */
const searchFeeds = (query: string): Feed[] =>
  SITES.map((site) => ({ name: site.name, url: `${site.base}/?s=${encodeURIComponent(query)}&feed=rss2` }));
const devpostUrl = (query?: string) =>
  "https://devpost.com/api/hackathons?status[]=upcoming&status[]=open&open_to[]=public&order_by=deadline" +
  (query ? `&search=${encodeURIComponent(query)}` : "&challenge_type[]=online");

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

/** Reads "Deadline: January 17, 2027" / "Application deadline is 17th Jan 2027" from listing text. */
export function parseDeadline(text: string) {
  const lead = "(?:deadline|closing date|applications close|apply by|closes)[^a-z0-9]{0,12}(?:is\\s|on\\s)?(?:[a-z]+day,?\\s)?";
  const m =
    text.match(new RegExp(`${lead}([a-z]{3,9})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})`, "i")) ??
    text.match(new RegExp(`${lead}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s)?([a-z]{3,9})\\.?,?\\s+(\\d{4})`, "i"));
  if (!m) return null;
  const [month, day] = /^\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
  const mi = MONTHS.findIndex((name) => name.startsWith(month.toLowerCase().slice(0, 3)));
  if (mi < 0 || Number(day) < 1 || Number(day) > 31) return null;
  return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
}

async function getText(url: string) {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000), cache: "no-store" });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
}

async function fromRss(feed: Feed): Promise<OpportunityCandidate[]> {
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

async function fromDevpost(query?: string): Promise<OpportunityCandidate[]> {
  const data = JSON.parse(await getText(devpostUrl(query))) as {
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
        // "Nov 11, 2026 - Jan 11, 2027": the end date is the submission deadline.
        text: `Hackathon. Deadline: ${(h.submission_period_dates ?? "").split(" - ").at(-1)}. ${h.time_left_to_submission ?? ""}. Prizes: ${prize}. Themes: ${themes}.`,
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

/** Opens a listing page and looks for its deadline. */
async function lookUpDeadline(url: string) {
  try {
    const html = await getText(url);
    const body = decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " "));
    return parseDeadline(body);
  } catch {
    return null;
  }
}

/**
 * Pulls fresh listings, lets the coach pick the ones that fit, and saves new ones.
 * Pass a query ("AI internships in Europe") to search for something specific.
 * Returns how many were added.
 */
export async function findOpportunities(query?: string) {
  if (!aiConfigured()) throw new Error("GEMINI_API_KEY is not set");
  const q = query?.trim().slice(0, 100) || undefined;
  const feeds = q ? searchFeeds(q) : DEFAULT_FEEDS;
  const results = await Promise.allSettled([...feeds.map(fromRss), fromDevpost(q)]);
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
  const picks = await pickOpportunities(candidates, today, q);
  // Deadline: from the feed text, else from the listing page itself, else whatever the coach read.
  const deadlines = await Promise.all(
    picks.map(async (p) => {
      const c = candidates[p.n];
      return (
        parseDeadline(c.text) ??
        (await lookUpDeadline(c.url)) ??
        (p.deadline && /^\d{4}-\d{2}-\d{2}$/.test(p.deadline) ? p.deadline : null)
      );
    }),
  );
  const rowsToAdd = picks.flatMap((p, i) => {
    const c = candidates[p.n];
    const deadline = deadlines[i];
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

/** Finds deadlines for saved opportunities that don't have one yet. */
export async function fillMissingDeadlines() {
  const missing: Pick<Opportunity, "id" | "url">[] = rows(
    await db().from("opportunities").select("id, url").is("deadline", null).in("status", ["new", "scheduled"]).limit(15),
  );
  let found = 0;
  await Promise.all(
    missing.map(async (o) => {
      const deadline = await lookUpDeadline(o.url);
      if (!deadline) return;
      must(await db().from("opportunities").update({ deadline }).eq("id", o.id));
      found++;
    }),
  );
  return found;
}

/** Keeps the queue topped up. Used by the evening cron. */
export async function topUpOpportunities(min = 4) {
  const { count } = await db().from("opportunities").select("id", { count: "exact", head: true }).eq("status", "new");
  if ((count ?? 0) >= min) return 0;
  return findOpportunities();
}
