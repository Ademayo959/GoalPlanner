"use client";

import { useState, useTransition } from "react";
import { Bell, ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from "lucide-react";
import { deleteGoal, deleteHabit, moveGoal, saveGoal, saveHabit } from "@/app/actions/goals";
import { GoalSelect } from "@/components/task-list";
import { WEEKDAY_LABELS } from "@/lib/dates";
import type { Goal, GoalHorizon, Habit } from "@/lib/types";

const ADD_LABEL: Record<GoalHorizon, string> = {
  project: "Add a project",
  mid: "Add a mid goal (gig, hackathon…)",
  months: "Add a 4–5 month goal",
  year: "Add a big goal",
};

function dueLabel(due: string, today: string) {
  const days = Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
  const date = new Date(`${due}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
  if (days < 0) return { text: `Overdue · ${date}`, urgent: true };
  if (days === 0) return { text: "Due today", urgent: true };
  if (days <= 7) return { text: `Due in ${days} day${days === 1 ? "" : "s"} · ${date}`, urgent: true };
  return { text: `Due ${date}`, urgent: false };
}

// ---------- Goals (any horizon) ----------

export function GoalsEditor({
  goals,
  horizon,
  ranked = false,
  today,
  emptyHint,
}: {
  goals: Goal[];
  horizon: GoalHorizon;
  ranked?: boolean;
  today: string;
  emptyHint?: string;
}) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const move = (id: string, dir: "up" | "down") =>
    startTransition(async () => {
      setError((await moveGoal(id, dir)).error);
    });

  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-danger">{error}</p>}
      {goals.length === 0 && editing !== "new" && emptyHint && <p className="px-1 text-sm text-muted">{emptyHint}</p>}
      {goals.map((g, i) => {
        if (editing === g.id) return <GoalForm key={g.id} goal={g} horizon={horizon} onDone={() => setEditing(null)} />;
        const due = g.due_date ? dueLabel(g.due_date, today) : null;
        return (
          <div key={g.id} className={`card flex items-start gap-3 ${g.status !== "active" ? "opacity-60" : ""}`}>
            {ranked && (
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold tabular-nums">
                {i + 1}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-snug">{g.title}</p>
              {g.target && <p className="mt-1 text-sm text-muted">{g.target}</p>}
              {g.description && <p className="mt-1 line-clamp-2 text-[13px] text-muted/80">{g.description}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                {g.status !== "active" && <span className="rounded-md bg-surface-2 px-1.5 py-0.5 capitalize text-muted">{g.status}</span>}
                {due && (
                  <span className={`rounded-md px-1.5 py-0.5 ${due.urgent ? "bg-accent-soft text-accent" : "bg-surface-2 text-muted"}`}>
                    {due.text}
                  </span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-center">
              <button onClick={() => setEditing(g.id)} className="icon-btn" aria-label="Edit goal">
                <Pencil size={15} />
              </button>
              {ranked && goals.length > 1 && (
                <>
                  <button
                    onClick={() => move(g.id, "up")}
                    disabled={i === 0}
                    className="icon-btn disabled:opacity-20"
                    aria-label="Higher priority"
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    onClick={() => move(g.id, "down")}
                    disabled={i === goals.length - 1}
                    className="icon-btn disabled:opacity-20"
                    aria-label="Lower priority"
                  >
                    <ChevronDown size={16} />
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
      {editing === "new" ? (
        <GoalForm horizon={horizon} onDone={() => setEditing(null)} />
      ) : (
        <AddButton onClick={() => setEditing("new")}>{ADD_LABEL[horizon]}</AddButton>
      )}
    </div>
  );
}

function GoalForm({ goal, horizon, onDone }: { goal?: Goal; horizon: GoalHorizon; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const finish = (res: { error?: string }) => (res.error ? setError(res.error) : onDone());
  return (
    <form
      className="card space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(async () => finish(await saveGoal(fd)));
      }}
    >
      {goal && <input type="hidden" name="id" value={goal.id} />}
      <Field label="Goal">
        <input
          name="title"
          className="input"
          defaultValue={goal?.title}
          placeholder={
            horizon === "project"
              ? "e.g. VoteLive v2, or a Go URL shortener"
              : horizon === "mid"
                ? "e.g. Liquor Spice site, or HackFUTA 2027"
                : "e.g. Pass 300 on LeetCode"
          }
          required
          autoFocus
        />
      </Field>
      <Field label="Target (how you'll know it's done)">
        <input name="target" className="input" defaultValue={goal?.target} placeholder="e.g. Site live with Paystack checkout" />
      </Field>
      <Field label="Details">
        <textarea
          name="description"
          className="input min-h-20"
          defaultValue={goal?.description}
          placeholder="Why it matters, where you're starting from, constraints…"
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Timeframe">
          <select name="horizon" className="input" defaultValue={goal?.horizon ?? horizon}>
            <option value="project">Project</option>
            <option value="mid">Mid (1–2 months)</option>
            <option value="months">4–5 months</option>
            <option value="year">Big goal (year)</option>
          </select>
        </Field>
        <Field label="Due date (optional)">
          <input type="date" name="due_date" className="input" defaultValue={goal?.due_date ?? ""} />
        </Field>
      </div>
      <Field label="Status">
        <select name="status" className="input" defaultValue={goal?.status ?? "active"}>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="done">Done</option>
        </select>
      </Field>
      {error && <p className="text-sm text-danger">{error}</p>}
      <FormButtons
        pending={pending}
        onCancel={onDone}
        onDelete={
          goal
            ? () => {
                if (confirm(`Delete "${goal.title}"? Tasks linked to it stay but lose the link.`))
                  startTransition(async () => finish(await deleteGoal(goal.id)));
              }
            : undefined
        }
      />
    </form>
  );
}

// ---------- Daily habits ----------

function formatTime(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export function HabitsEditor({ habits, goals }: { habits: Habit[]; goals: { id: string; title: string }[] }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const goalTitle = new Map(goals.map((g) => [g.id, g.title]));

  return (
    <div className="space-y-2">
      {habits.map((h) =>
        editing === h.id ? (
          <HabitForm key={h.id} habit={h} goals={goals} onDone={() => setEditing(null)} />
        ) : (
          <div key={h.id} className={`card flex items-start justify-between gap-3 ${h.active ? "" : "opacity-50"}`}>
            <div className="min-w-0">
              <p className="font-medium">{h.title}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                <span>{describeDays(h.days_of_week)}</span>
                {h.remind_at && (
                  <span className="inline-flex items-center gap-1">
                    · <Bell size={11} /> {formatTime(h.remind_at)}
                  </span>
                )}
                {h.goal_id && goalTitle.get(h.goal_id) && <span>· {goalTitle.get(h.goal_id)}</span>}
                {!h.active && <span>· paused</span>}
              </p>
            </div>
            <button onClick={() => setEditing(h.id)} className="icon-btn" aria-label="Edit habit">
              <Pencil size={15} />
            </button>
          </div>
        ),
      )}
      {editing === "new" ? (
        <HabitForm goals={goals} onDone={() => setEditing(null)} />
      ) : (
        <AddButton onClick={() => setEditing("new")}>Add a daily habit</AddButton>
      )}
    </div>
  );
}

function HabitForm({ habit, goals, onDone }: { habit?: Habit; goals: { id: string; title: string }[]; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [days, setDays] = useState<number[]>(habit?.days_of_week ?? [0, 1, 2, 3, 4, 5, 6]);
  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  const [error, setError] = useState<string>();
  const finish = (res: { error?: string }) => (res.error ? setError(res.error) : onDone());

  return (
    <form
      className="card space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(async () => finish(await saveHabit(fd)));
      }}
    >
      {habit && <input type="hidden" name="id" value={habit.id} />}
      {days.map((d) => (
        <input key={d} type="hidden" name="days" value={d} />
      ))}
      <Field label="Habit">
        <input name="title" className="input" defaultValue={habit?.title} placeholder="e.g. Read 20 pages" required autoFocus />
      </Field>
      <Field label="Which days">
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => toggleDay(d)}
              className={`h-9 flex-1 rounded-lg text-xs font-medium transition ${
                days.includes(d) ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted"
              }`}
            >
              {WEEKDAY_LABELS[d]}
            </button>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Remind me at">
          <input type="time" name="remind_at" className="input" defaultValue={habit?.remind_at?.slice(0, 5) ?? ""} />
        </Field>
        <Field label="Works towards">
          <GoalSelect name="goal_id" goals={goals} defaultValue={habit?.goal_id ?? ""} />
        </Field>
      </div>
      {habit && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" value="on" defaultChecked={habit.active} className="accent-[var(--accent)]" />
          <input type="hidden" name="active" value="off" />
          Active
        </label>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      <FormButtons
        pending={pending}
        onCancel={onDone}
        onDelete={
          habit
            ? () => {
                if (confirm(`Delete "${habit.title}"?`))
                  startTransition(async () => finish(await deleteHabit(habit.id)));
              }
            : undefined
        }
      />
    </form>
  );
}

function describeDays(days: number[]) {
  if (days.length === 7) return "Every day";
  const set = new Set(days);
  if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))) return "Weekdays";
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => set.has(d)).map((d) => WEEKDAY_LABELS[d]).join(", ");
}

// ---------- Shared bits ----------

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

function FormButtons({ pending, onCancel, onDelete }: { pending: boolean; onCancel: () => void; onDelete?: () => void }) {
  return (
    <div className="flex items-center gap-2">
      {onDelete && (
        <button type="button" onClick={onDelete} className="btn text-danger hover:bg-danger/10" disabled={pending}>
          <Trash2 size={16} /> Delete
        </button>
      )}
      <div className="flex-1" />
      <button type="button" className="btn-ghost" onClick={onCancel}>
        Cancel
      </button>
      <button className="btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
    </div>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-2xl px-4 py-2.5 text-sm text-muted transition hover:bg-surface-2 hover:text-fg"
    >
      <Plus size={16} /> {children}
    </button>
  );
}
