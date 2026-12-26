// Loads Mayowa's profile, 2027 goals and starter habits.
// Run: npm run seed
// Safe to re-run: it only fills the profile if it's empty, and only adds goals/habits if those tables are empty.
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});

const ABOUT = `Oluwamayowa Adeleye Charles (Mayowa), 18, from Lagos. Software Engineering student at FUTA, Akure, Nigeria. Currently in 300 level (resumed third year in November 2026), graduating 2029. Christian; faith comes first.

Motto: "A pawn can become anything as long as it keeps on moving forward." We can and we will do it.

WEEKLY SCHEDULE
- Monday: no lectures. Free deep-work day.
- Tuesday: teaching SS1 maths and physics, 7am to 4pm.
- Wednesday: lectures.
- Thursday: teaching SS1 maths and physics, 7am to 4pm.
- Friday: no lectures. Free deep-work day.
- Saturday: teaching 8am to 2pm, then washing clothes.
- Sunday: church until about 1pm, then cooking. Keep it light.
- Client gigs come in now and then and need time carved out for them.
(Full lecture timetable still to be added.)

SCHOOL
- CGPA 4.68, aiming above 4.75 for a First Class. 100L GPAs: 4.48 then 4.72.
- Tests and exams take priority over everything else.
- Courses so far include Discrete Structures, Theory of Computation, software requirements, operating systems, data structures.
- Learns best with simple exam-style explanations, worked examples, and hints before full solutions.

TECH
- Stack: HTML, CSS, Tailwind, JavaScript, TypeScript, React, Framer Motion, Node.js, Express, MongoDB, Firebase. Learning Next.js; interested in GSAP, PostgreSQL, Go, React Native.
- Focus: backend, data structures and algorithms, and eventually agentic AI.
- About 70 LeetCode problems solved; goal is 300 in 2027.
- Wants to deeply understand how computers work. Has a real fear of leaning on AI too much, so explain the mechanics and let him write the code himself.

WHAT HE'S BUILT
- VoteLive (flagship): student election platform (React, Tailwind, Firebase). Ran a real departmental association election, got HOD backing, survived spam and rate-limit attacks. The first faculty-wide test only got 3% turnout.
- Cascade.js (regex/validation npm package, under 15 downloads), Reekol (tutorial and PDF marketplace for students, paused), futaEVENTS (API with JWT, bcrypt, rate limiting), Sailor (GitHub-to-portfolio tool), Skillnest, Tidings, PlanPixie, portfolio at mayowa.tech.
- Client work: Grainsbank, Mastery Workforce, DFlegal (law firm), Liquor Spice (Lekki drinks store, in progress), Waymark (in progress).

WHERE HE'S HEADED
- Internship at Bloomberg or a Silicon Valley company. Applied to Apple and Stripe, has reached out to Bloomberg interns. School IT placement is in 400L second semester; local options are limited.
- Approved in-person delegate for IYC15 in Los Angeles, May 20 to 23, 2027. Nominated by FUTA for the Bridge Program 2026 Winter Cohort. Submitted Kiroween re:os.
- Wants to be bolder: post on LinkedIn, apply for more internships and programmes, enter lots of hackathons, go to tech events. Avoid pay-to-register conferences without a track record.

WHAT HOLDS HIM BACK
- Consistency and shyness. Tends to overdo things.
- Often feels he doesn't know enough or isn't enough. Setbacks include LFX and Macondo rejections and removal from Hack Club.
- The record says otherwise: real users in a real election, paying clients, international selections.

OTHER
- Former Head Boy (Nifmat High School). Volunteered with Near Impact Nigeria.
- Role models: Jesus, Steve Jobs, Mark Zuckerberg, Robert Herjavec, Vusi Thembekwayo.
- Laptop: 2019 Intel MacBook Air with a worn battery and a dead USB-C port; wants an M1/M2 MacBook.
- Prefers short, casual, human writing for applications and outreach.
- Likes books (The Odyssey), soul and retro-funk, Minecraft; built drones and DVD-motor cars as a kid.`;

const GOALS = [
  {
    title: "Land a top internship",
    target: "Signed offer from Bloomberg or a global tech company in 2027",
    description:
      "Applied to Apple and Stripe, reached out to Bloomberg interns. Needs strong DSA, a sharp CV and steady applications. School IT placement is in 400L second semester.",
  },
  {
    title: "Pass 300 on LeetCode",
    target: "300 problems solved by 31 Dec 2027 (about 70 now, so roughly 5 a week)",
    description: "Core prep for internship interviews. Understand each pattern, don't just collect ticks.",
  },
  {
    title: "Get a CGPA above 4.75",
    target: "Above 4.75 by the end of 2027 (4.68 now)",
    description: "Tests and exams come first. Keep up with lectures weekly instead of cramming.",
  },
  {
    title: "Get my passport",
    target: "Passport in hand early in 2027, then the US visa for IYC15",
    description: "Needed for IYC15 in Los Angeles (May 20 to 23, 2027). Visa appointments can take a long time, so start early.",
  },
  {
    title: "Travel out of the country",
    target: "Attend IYC15 in Los Angeles, May 20 to 23, 2027",
    description: "Approved as an in-person delegate. Look for travel funding; avoid pay-to-register events with no track record.",
  },
  {
    title: "Get a solid tech certification",
    target: "Pick one recognised certification and pass it in 2027",
    description: "Choose one that supports the internship goal and commit to it.",
  },
  {
    title: "Win hackathons",
    target: "Enter hackathons regularly through 2027 and win at least one",
    description: "Also a way to meet people and build in public.",
  },
  {
    title: "Build a big freelance profile and save millions",
    target: "Steady flow of clients and millions of naira saved by end of 2027",
    description:
      "Past clients: Grainsbank, Mastery Workforce, DFlegal. In progress: Liquor Spice, Waymark. Savings fund the MacBook, iPhone and travel.",
  },
  {
    title: "Get a new MacBook",
    target: "M1 or M2 MacBook, ideally 16 GB",
    description: "Current 2019 Intel Air has a worn battery and a dead USB-C port. Funded from freelance savings, possibly with a trade-in.",
  },
  {
    title: "Get a new iPhone",
    target: "New iPhone in 2027",
    description: "Funded from freelance savings.",
  },
  {
    title: "Be bold and visible",
    target: "Post on LinkedIn every week, take good pictures, sharpen my fashion sense, conquer shyness",
    description: "Shyness is one of the things holding me back. Show my work publicly and talk to people.",
  },
  {
    title: "Attend Moonshot and lots of tech events",
    target: "Attend Moonshot, about one tech event a month, and meet Robinson Honour",
    description: "Go to meet people, not just to attend.",
  },
];

// days: 0 = Sunday ... 6 = Saturday
const HABITS = [
  { title: "Quiet time", days: [0, 1, 2, 3, 4, 5, 6], goal: null },
  { title: "Solve 1 LeetCode problem", days: [1, 2, 3, 4, 5, 6], goal: "Pass 300 on LeetCode" },
  { title: "Revise today's courses (45 min)", days: [1, 2, 3, 4, 5], goal: "Get a CGPA above 4.75" },
  { title: "Apply to one opportunity (internship, programme or hackathon)", days: [1], goal: "Land a top internship" },
  { title: "Post on LinkedIn", days: [5], goal: "Be bold and visible" },
];

function check(res, what) {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

const profile = check(await db.from("profile").select("name, about").eq("id", 1).single(), "read profile");
if (!profile.about.trim()) {
  check(await db.from("profile").update({ name: "Mayowa", about: ABOUT, updated_at: new Date().toISOString() }).eq("id", 1), "profile");
  console.log("Profile saved.");
} else {
  console.log("Profile already filled in, left as is.");
}

const existingGoals = check(await db.from("goals").select("id, title"), "read goals");
let goals = existingGoals;
if (!existingGoals.length) {
  goals = check(
    await db.from("goals").insert(GOALS.map((g, i) => ({ ...g, sort: i }))).select("id, title"),
    "goals",
  );
  console.log(`Added ${goals.length} goals.`);
} else {
  console.log(`Goals already exist (${existingGoals.length}), left as is.`);
}

const existingHabits = check(await db.from("habits").select("id"), "read habits");
if (!existingHabits.length) {
  const byTitle = new Map(goals.map((g) => [g.title, g.id]));
  check(
    await db.from("habits").insert(
      HABITS.map((h) => ({ title: h.title, days_of_week: h.days, goal_id: h.goal ? byTitle.get(h.goal) ?? null : null })),
    ),
    "habits",
  );
  console.log(`Added ${HABITS.length} habits.`);
} else {
  console.log("Habits already exist, left as is.");
}
