import "server-only";
import { pickVerse } from "./ai";
import { addDays } from "./dates";
import { ensureDay, getDay, getDaysBetween } from "./data";
import { db, must } from "./supabase";

export type Verse = { reference: string; text: string; theme: string };

/** Used when the coach or the Bible API is unavailable. Rotates by date. */
const FALLBACK: { reference: string; theme: string }[] = [
  { reference: "Isaiah 41:10", theme: "When you feel afraid" },
  { reference: "Philippians 4:13", theme: "When it feels too much" },
  { reference: "Galatians 6:9", theme: "When progress feels slow" },
  { reference: "Zechariah 4:10", theme: "Small beginnings matter" },
  { reference: "2 Timothy 1:7", theme: "When shyness holds you back" },
  { reference: "Proverbs 16:3", theme: "Committing your plans" },
  { reference: "Jeremiah 29:11", theme: "Waiting on what's next" },
  { reference: "Matthew 11:28-29", theme: "When you need rest" },
  { reference: "Psalm 46:1", theme: "On a hard day" },
  { reference: "Colossians 3:23", theme: "Working with purpose" },
  { reference: "Ecclesiastes 9:10", theme: "Giving your best" },
  { reference: "Joshua 1:9", theme: "Being bold" },
  { reference: "Proverbs 3:5-6", theme: "When the path is unclear" },
  { reference: "Psalm 127:2", theme: "Rest is not laziness" },
];

async function fetchText(reference: string) {
  const res = await fetch(`https://bible-api.com/${encodeURIComponent(reference)}?translation=web`, {
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { reference?: string; text?: string };
  const text = data.text?.replace(/\s+/g, " ").trim();
  return text ? { reference: data.reference ?? reference, text } : null;
}

/** Today's verse: picked for your situation once per day, then stored. */
export async function getDailyVerse(date: string): Promise<Verse | null> {
  const day = await getDay(date);
  if (day?.verse_text && day.verse_ref) return { reference: day.verse_ref, text: day.verse_text, theme: day.verse_theme ?? "" };

  const recent = (await getDaysBetween(addDays(date, -21), addDays(date, -1))).map((d) => d.verse_ref).filter(Boolean) as string[];
  let pick: { reference: string; theme: string } | null = null;
  try {
    pick = await pickVerse(date, recent);
  } catch (err) {
    console.error("Verse pick failed", err);
  }

  let found = pick ? await fetchText(pick.reference).catch(() => null) : null;
  let theme = pick?.theme ?? "";
  if (!found) {
    const start = Math.floor(Date.parse(date) / 86400000) % FALLBACK.length;
    for (let i = 0; i < FALLBACK.length && !found; i++) {
      const f = FALLBACK[(start + i) % FALLBACK.length];
      if (recent.includes(f.reference) && i < FALLBACK.length - 1) continue;
      found = await fetchText(f.reference).catch(() => null);
      theme = f.theme;
    }
  }
  if (!found) return null;

  await ensureDay(date);
  must(
    await db()
      .from("days")
      .update({ verse_ref: found.reference, verse_text: found.text.slice(0, 1500), verse_theme: theme })
      .eq("date", date),
  );
  return { reference: found.reference, text: found.text, theme };
}
