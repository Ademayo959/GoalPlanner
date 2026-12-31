import "server-only";
import { aiConfigured, pickOpportunities, type OpportunityCandidate } from "./ai";
import { todayStr } from "./dates";
import { db, must, rows } from "./supabase";
import type { Opportunity } from "./types";

/** Free sources with real, current listings. Links are taken from these feeds, never invented. */
const SITES: { name: string; base: string; sections: string[] }[] = [
  { name: "Opportunity Desk", base: "https://opportunitydesk.org", sections: ["internships", "fellowships", "contests"] },
  {
    name: "Opportunities for Africans",
    base: "https://www.opportunitiesforafricans.com",
    sections: ["internships", "scholarships", "fellowships"],
  },
  { name: "Opportunities Corners", base: "https://opportunitiescorners.com", sections: ["internships"] },
  { name: "Opportunities for Youth", base: "https://opportunitiesforyouth.org", sections: [] },
  { name: "Scholars4Dev", base: "https://www.scholars4dev.com", sections: [] },
  { name: "Scholarship Region", base: "https://www.scholarshipregion.com", sections: [] },
];
type Feed = { name: string; url: string };
/** Each site's latest posts plus its internship, scholarship, fellowship and contest sections. */
const DEFAULT_FEEDS: Feed[] = SITES.flatMap((site) => [
  { name: site.name, url: `${site.base}/feed/` },
  ...site.sections.map((sec) => ({ name: site.name, url: `${site.base}/category/${sec}/feed/` })),
]);
/** Every site's search, for when you ask for something specific. */
const searchFeeds = (query: string): Feed[] =>
  SITES.map((site) => ({ name: site.name, url: `${site.base}/?s=${encodeURIComponent(query)}&feed=rss2` }));
const devpostUrl = (query: string | undefined, page: number) =>
  `https://devpost.com/api/hackathons?status[]=upcoming&status[]=open&open_to[]=public&order_by=deadline&page=${page}` +
  (query ? `&search=${encodeURIComponent(query)}` : "");
/** Job board with a free API; filtered to internships and student roles. */
const ARBEITNOW = "https://www.arbeitnow.com/api/job-board-api";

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
  const pages = await Promise.all([1, 2].map((page) => getText(devpostUrl(query, page)).catch(() => "{}")));
  const data = {
    hackathons: pages.flatMap(
      (p) =>
        (JSON.parse(p) as {
          hackathons?: {
            title: string;
            url: string;
            submission_period_dates?: string;
            prize_amount?: string;
            themes?: { name: string }[];
            time_left_to_submission?: string;
            displayed_location?: { location?: string };
          }[];
        }).hackathons ?? [],
    ),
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
        text: `Hackathon (${h.displayed_location?.location ?? "online"}). Deadline: ${(h.submission_period_dates ?? "").split(" - ").at(-1)}. ${h.time_left_to_submission ?? ""}. Prizes: ${prize}. Themes: ${themes}.`,
        source: "Devpost",
      },
    ];
  });
}

const STUDENT_ROLE = /\b(intern(ship)?s?|werkstudent|working student|trainee|graduate program|student)\b/i;
const TECH_ROLE = /software|developer|engineer|backend|frontend|full.?stack|data|machine learning|\bai\b|it\b|web|mobile|devops|cloud|security/i;

async function fromArbeitnow(query?: string): Promise<OpportunityCandidate[]> {
  const data = JSON.parse(await getText(ARBEITNOW)) as {
    data?: { title: string; url: string; company_name: string; location: string; remote: boolean; tags?: string[]; description?: string }[];
  };
  const q = query?.toLowerCase();
  return (data.data ?? [])
    .filter((j) => STUDENT_ROLE.test(j.title) && TECH_ROLE.test(`${j.title} ${(j.tags ?? []).join(" ")}`))
    .filter((j) => !q || `${j.title} ${j.company_name} ${j.location}`.toLowerCase().includes(q.split(" ")[0]))
    .flatMap((j) => {
      const url = safeUrl(j.url);
      if (!url) return [];
      return [
        {
          title: `${j.title} at ${j.company_name}`,
          url,
          text: `Internship/student role. ${j.remote ? "Remote" : j.location}. ${decode(j.description ?? "").slice(0, 250)}`,
          source: "Arbeitnow",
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

// ---------- Community opportunities tracker (Google Sheet) ----------

const SHEET_ID = process.env.OPPORTUNITY_SHEET_ID || "1qVU4Kj6ARd_QiFxU2sOAe7QwPxAwm6okqzeOnfUfNcc";
const SHEET_CSV = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Opportunities`;

/** Minimal CSV parser (quoted fields, commas and newlines inside quotes). */
function parseCsv(text: string) {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      out.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    out.push(row);
  }
  return out;
}

/** "06 Jan 2027" -> "2027-01-06" */
function sheetDate(v: string) {
  const m = v.trim().match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (!m) return null;
  const mi = MONTHS.findIndex((name) => name.startsWith(m[2].toLowerCase().slice(0, 3)));
  return mi < 0 ? null : `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

const SHEET_KIND: Record<string, string> = {
  Hackathon: "hackathon",
  Competition: "competition",
  Grant: "grant",
  "Call for proposals": "grant",
  Accelerator: "programme",
  "Travel grant": "conference",
  Scholarship: "scholarship",
};

/**
 * Adds everything from the community tracker that's still open and that a Nigerian student could apply for.
 * The sheet is already curated, so it goes straight into the queue without the coach filtering it.
 */
export async function importSheet() {
  const rowsCsv = parseCsv(await getText(SHEET_CSV));
  const [header, ...data] = rowsCsv;
  if (!header) return 0;
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const idx = {
    name: col("Opportunity name"),
    sector: col("Sector"),
    type: col("Type"),
    org: col("Organiser"),
    who: col("Who can apply"),
    nigeria: col("Nigeria eligible?"),
    students: col("For students?"),
    prize: col("Funding or prize"),
    deadline: col("Deadline"),
    status: col("Status"),
    link: col("Link"),
  };
  if (idx.name < 0 || idx.link < 0) throw new Error("Opportunity sheet layout changed");

  const today = todayStr();
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const existing = new Set(rows<{ url: string }>(await db().from("opportunities").select("url")).map((o) => o.url));

  const toAdd = data.flatMap((r) => {
    const title = get(r, idx.name);
    const url = safeUrl(get(r, idx.link));
    if (!title || !url || existing.has(url)) return [];
    const deadline = sheetDate(get(r, idx.deadline));
    if (get(r, idx.status) === "Closed" || (deadline && deadline < today)) return [];
    if (/^no$/i.test(get(r, idx.nigeria)) || /^no$/i.test(get(r, idx.students))) return [];
    existing.add(url);
    const startupsOnly = /startup/i.test(get(r, idx.students));
    const prize = get(r, idx.prize);
    return [
      {
        url,
        title: title.slice(0, 300),
        org: get(r, idx.org).slice(0, 200),
        kind: SHEET_KIND[get(r, idx.type)] ?? "other",
        region: "international",
        deadline,
        summary: [get(r, idx.type), get(r, idx.sector), prize && `Prize/funding: ${prize}`, get(r, idx.who)]
          .filter(Boolean)
          .join(". ")
          .slice(0, 500),
        why_you: startupsOnly
          ? "For startups. Check if VoteLive or one of your projects counts before you rule it out."
          : get(r, idx.status) === "Check link"
            ? "Open the link to confirm the deadline and details."
            : "",
        source: "Community tracker",
      },
    ];
  });
  if (toAdd.length) must(await db().from("opportunities").upsert(toAdd, { onConflict: "url", ignoreDuplicates: true }));
  return toAdd.length;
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
  let fromSheet = 0;
  if (!q) fromSheet = await importSheet().catch((err) => (console.error("Sheet import failed", err), 0));
  const feeds = q ? searchFeeds(q) : DEFAULT_FEEDS;
  const results = await Promise.allSettled([...feeds.map(fromRss), fromDevpost(q), fromArbeitnow(q)]);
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
  if (!fresh.length) return fromSheet;

  const today = todayStr();
  // Round-robin across sources so no single feed crowds out the rest.
  const bySource = new Map<string, OpportunityCandidate[]>();
  for (const c of fresh) bySource.set(c.source, [...(bySource.get(c.source) ?? []), c]);
  const mixed: OpportunityCandidate[] = [];
  for (let i = 0; mixed.length < fresh.length; i++) {
    for (const list of bySource.values()) if (list[i]) mixed.push(list[i]);
  }
  const candidates = mixed.slice(0, 70);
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
  return rowsToAdd.length + fromSheet;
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
