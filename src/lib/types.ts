export type GoalStatus = "active" | "paused" | "done";

/** year = big goals, months = 4-5 month goals, mid = 1-2 month goals (gigs, hackathons), project = a build you are working on. */
export type GoalHorizon = "year" | "months" | "mid" | "project";

export type Goal = {
  id: string;
  title: string;
  description: string;
  target: string;
  status: GoalStatus;
  horizon: GoalHorizon;
  due_date: string | null;
  sort: number;
  created_at: string;
};

export type Habit = {
  id: string;
  title: string;
  goal_id: string | null;
  days_of_week: number[];
  remind_at: string | null;
  active: boolean;
  created_at: string;
};

export type Day = {
  date: string;
  plan_status: "draft" | "confirmed";
  day_mode: "normal" | "recovery";
  note: string;
  summary: string | null;
  checked_in_at: string | null;
  verse_ref: string | null;
  verse_text: string | null;
  verse_theme: string | null;
};

export type TaskSource = "habit" | "ai" | "manual";

export type Task = {
  id: string;
  date: string;
  title: string;
  goal_id: string | null;
  habit_id: string | null;
  source: TaskSource;
  reason: string;
  done: boolean;
  sort: number;
  /** "HH:MM:SS" in your timezone, or null for "any time". */
  start_time: string | null;
  duration_min: number | null;
  link: string | null;
  opportunity_id: string | null;
  /** Set on a task that was carried over from an earlier day. */
  carried_from?: string | null;
  /** Set on the original once it has been carried to a later day. */
  carried_to?: string | null;
};

export type Memory = {
  id: string;
  content: string;
  source: "chat" | "manual";
  created_at: string;
};

export type ChatMessage = {
  id: number;
  role: "user" | "model";
  content: string;
  created_at: string;
};

export type Profile = { name: string; about: string };

export type OpportunityStatus = "new" | "scheduled" | "applied" | "skipped";

export type Opportunity = {
  id: string;
  url: string;
  title: string;
  org: string;
  kind: string;
  region: string;
  deadline: string | null;
  summary: string;
  why_you: string;
  source: string;
  status: OpportunityStatus;
  snoozed_until: string | null;
  applied_at: string | null;
  created_at: string;
};

export type Draft = {
  id: string;
  kind: "post" | "connect";
  topic: string;
  brief: string;
  content: string;
  status: "draft" | "shared";
  shared_at: string | null;
  created_at: string;
};
