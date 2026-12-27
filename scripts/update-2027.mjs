// One-off update: new weekly schedule and priorities in the profile, new big goals, habit reminder times.
// Run after supabase/migrations/002_horizons_reminders.sql:  npm run update-2027
// Safe to re-run.
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});

function check(res, what) {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

const SCHEDULE = `PRIORITIES (in this order)
1. God first: quiet time daily, church on Sunday.
2. My books: school, tests and exams. Read for school 5 to 6 days a week.
3. Rest.
4. Everything else: DSA, backend, projects, gigs, hackathons, visibility.

WEEKLY SCHEDULE
- Monday: FREE. Deep-work day.
- Tuesday: classes until about 2pm (sometimes in school longer). Lighter day, work after 2pm.
- Wednesday: VERY BUSY with lectures (full timetable to come). Keep it to 1-2 small tasks.
- Thursday: VERY BUSY with lectures (full timetable to come). Keep it to 1-2 small tasks.
- Friday: FREE. Deep-work day.
- Saturday: FREE, but washing clothes. Work around laundry. Still a study day.
- Sunday: church until about 1pm, then cooking. Light: at most 1 small task after church.
- Client gigs come in now and then and need time carved out for them (they go in Mid goals).
(Full lecture timetable still to be added.)`;

const profile = check(await db.from("profile").select("about").eq("id", 1).single(), "read profile");
const about = profile.about;
const start = about.search(/^(PRIORITIES|WEEKLY SCHEDULE)/m);
const end = about.search(/^SCHOOL$/m);
if (start >= 0 && end > start) {
  const next = `${about.slice(0, start)}${SCHEDULE}\n\n${about.slice(end)}`;
  check(await db.from("profile").update({ about: next, updated_at: new Date().toISOString() }).eq("id", 1), "profile");
  console.log("Profile: schedule and priorities updated.");
} else {
  console.log("Profile: couldn't find the schedule section, left as is. Paste the new schedule in the Me tab.");
}

const NEW_GOALS = [
  {
    title: "Go deep on backend",
    target: "Build and deploy a real backend from scratch: auth, database design, caching, queues, tests",
    description: "Understand how it works underneath (HTTP, databases, indexing, concurrency), not just Express routes.",
  },
  {
    title: "Actually learn DSA",
    target: "Implement the core algorithms and structures by hand and explain each one",
    description:
      "Sorting (insertion, selection, bubble, merge, quick, heap), searching, recursion, linked lists, stacks, queues, trees, graphs, hashing, dynamic programming. Learn the idea first, then code it myself.",
  },
  {
    title: "Complete CS50",
    target: "Finish every CS50 lecture and problem set (already downloaded)",
    description: "Watch a lecture, then do the problem set myself before looking anything up.",
  },
  {
    title: "Rest well",
    target: "Sleep 7+ hours most nights and keep one proper rest block every week",
    description: "Rest is part of the plan, not a reward. Third priority after God and my books.",
  },
];

const goals = check(await db.from("goals").select("id, title, horizon, sort"), "read goals");
const have = new Set(goals.map((g) => g.title));
const maxSort = Math.max(0, ...goals.filter((g) => g.horizon === "year").map((g) => g.sort));
const toAdd = NEW_GOALS.filter((g) => !have.has(g.title)).map((g, i) => ({ ...g, horizon: "year", sort: maxSort + 1 + i }));
if (toAdd.length) check(await db.from("goals").insert(toAdd), "goals");
console.log(`Goals: added ${toAdd.length} (${toAdd.map((g) => g.title).join(", ") || "none new"}).`);

// Reminder times, picked to fit the schedule.
const REMINDERS = {
  "Quiet time": "06:30",
  "Solve 1 LeetCode problem": "19:00",
  "Revise today's courses (45 min)": "20:30",
  "Apply to one opportunity (internship, programme or hackathon)": "11:00",
  "Post on LinkedIn": "12:00",
};
const habits = check(await db.from("habits").select("id, title, remind_at"), "read habits");
let set = 0;
for (const h of habits) {
  const t = REMINDERS[h.title];
  if (t && !h.remind_at) {
    check(await db.from("habits").update({ remind_at: t }).eq("id", h.id), `habit ${h.title}`);
    set++;
  }
}
console.log(`Habits: set ${set} reminder times.`);

// Study 6 days a week (Monday to Saturday).
const revise = habits.find((h) => h.title === "Revise today's courses (45 min)");
if (revise) {
  check(await db.from("habits").update({ days_of_week: [1, 2, 3, 4, 5, 6] }).eq("id", revise.id), "revise habit");
  console.log("Habits: course revision now Monday to Saturday.");
}
