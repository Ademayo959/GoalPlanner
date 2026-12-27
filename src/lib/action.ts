import "server-only";
import { unstable_rethrow } from "next/navigation";

export type Result = { error?: string };

const MIGRATION_HINT =
  "Your database is missing the latest update. Run supabase/migrations/002_horizons_reminders.sql in the Supabase SQL editor, then try again.";

/** Turns an internal error into something worth showing on screen. */
export function friendlyError(err: unknown, fallback = "Something went wrong. Try again.") {
  const msg = err instanceof Error ? err.message : String(err);
  if (/schema cache|does not exist|PGRST20\d|42703|42P01/.test(msg)) return MIGRATION_HINT;
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network/i.test(msg)) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  if (/is required|Invalid date/.test(msg)) return msg;
  return fallback;
}

/**
 * Runs a server action body and returns { error } instead of throwing,
 * so the screen can show a message. Next.js redirects still go through.
 */
export async function safe(fn: () => Promise<void | Result>, fallback?: string): Promise<Result> {
  try {
    return (await fn()) ?? {};
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { error: friendlyError(err, fallback) };
  }
}
