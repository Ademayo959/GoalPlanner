export type GoalStatus = "active" | "paused" | "done";

export type Goal = {
  id: string;
  title: string;
  description: string;
  target: string;
  status: GoalStatus;
  sort: number;
  created_at: string;
};

export type Habit = {
  id: string;
  title: string;
  goal_id: string | null;
  days_of_week: number[];
  active: boolean;
  created_at: string;
};

export type Day = {
  date: string;
  plan_status: "draft" | "confirmed";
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
