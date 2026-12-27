// Data update for migration 003. Run after the SQL:  npm run update-003   (safe to re-run)
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const check = (res, what) => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
};

const habits = check(await db.from("habits").select("id, title, active, remind_at"), "read habits");

// Quiet time is Bible reading and prayer.
const quiet = habits.find((h) => /^quiet time/i.test(h.title));
if (quiet && quiet.title !== "Quiet time: Bible reading and prayer") {
  check(await db.from("habits").update({ title: "Quiet time: Bible reading and prayer" }).eq("id", quiet.id), "quiet time");
  console.log("Habit renamed: Quiet time: Bible reading and prayer");
}

// Application blocks are now planned for you (2 a week), so the fixed Monday habit would double up.
const apply = habits.find((h) => /^apply to one opportunity/i.test(h.title));
if (apply?.active) {
  check(await db.from("habits").update({ active: false }).eq("id", apply.id), "apply habit");
  console.log("Habit paused: Apply to one opportunity (the planner schedules 2 applications a week instead)");
}

const profile = check(await db.from("profile").select("about").eq("id", 1).single(), "profile");
const NOTE = "Quiet time = Bible reading and prayer, first thing in the morning.";
if (!profile.about.includes(NOTE)) {
  const about = profile.about.replace(/(1\. God first[^\n]*)/, `$1 ${NOTE}`);
  const next = about === profile.about ? `${profile.about}\n\n${NOTE}` : about;
  const APPS = "\nAPPLICATIONS: at least 2 applications a week (internships, scholarships, programmes, hackathons). More doing, less talking.";
  check(
    await db.from("profile").update({ about: next.includes("APPLICATIONS:") ? next : next + APPS, updated_at: new Date().toISOString() }).eq("id", 1),
    "profile",
  );
  console.log("Profile updated (quiet time, applications target).");
}
console.log("Done.");
