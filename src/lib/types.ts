export type GoalStatus = "active" | "paused" | "done";

/** year = big goals, months = 4-5 month goals, mid = 1-2 month goals (gigs, hackathons). */
export type GoalHorizon = "year" | "months" | "mid";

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
