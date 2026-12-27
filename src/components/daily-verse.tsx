import { connection } from "next/server";
import { todayStr } from "@/lib/dates";
import { getDailyVerse } from "@/lib/verse";

/** Today's verse, picked for what you're going through. Streams in so it never slows the page. */
export async function DailyVerse() {
  await connection();
  let verse = null;
  try {
    verse = await getDailyVerse(todayStr());
  } catch (err) {
    console.error("Daily verse failed", err);
  }
  if (!verse) return null;
  return (
    <figure className="mb-6 rounded-2xl border border-line bg-surface p-5 shadow-card">
      {verse.theme && <p className="mb-2 text-xs font-medium text-accent">{verse.theme}</p>}
      <blockquote className="text-[16px] leading-relaxed">&ldquo;{verse.text}&rdquo;</blockquote>
      <figcaption className="mt-3 text-[13px] text-muted">{verse.reference} · WEB</figcaption>
    </figure>
  );
}

export function DailyVerseSkeleton() {
  return <div className="mb-6 h-32 animate-pulse rounded-2xl bg-surface-2" />;
}
