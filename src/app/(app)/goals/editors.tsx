"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { deleteGoal, deleteHabit, saveGoal, saveHabit } from "@/app/actions/goals";
import { GoalSelect } from "@/components/task-list";
import { WEEKDAY_LABELS } from "@/lib/dates";
import type { Goal, Habit } from "@/lib/types";

const STATUS_STYLE: Record<Goal["status"], string> = {
  active: "text-accent",
  paused: "text-muted",
  done: "text-muted",
};

// ---------- Big goals ----------

export function GoalsEditor({ goals }: { goals: Goal[] }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);

  return (
    <div className="space-y-2">
      {goals.map((g) =>
        editing === g.id ? (
          <GoalForm key={g.id} goal={g} onDone={() => setEditing(null)} />
        ) : (
          <div key={g.id} className="card">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{g.title}</p>
                {g.target && <p className="mt-0.5 text-sm text-muted">Target: {g.target}</p>}
                {g.description && <p className="mt-1 text-sm text-muted">{g.description}</p>}
                <p className={`mt-1.5 text-xs font-medium capitalize ${STATUS_STYLE[g.status]}`}>{g.status}</p>
              </div>
              <button onClick={() => setEditing(g.id)} className="p-1.5 text-muted hover:text-fg" aria-label="Edit goal">
                <Pencil size={16} />
              </button>
            </div>
          </div>
        ),
      )}
      {editing === "new" ? (
        <GoalForm onDone={() => setEditing(null)} />
      ) : (
        <AddButton onClick={() => setEditing("new")}>Add a big goal</AddButton>
      )}
    </div>
  );
}

function GoalForm({ goal, onDone }: { goal?: Goal; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="card space-y-3"
      action={(fd) =>
        startTransition(async () => {
          await saveGoal(fd);
          onDone();
        })
      }
    >
      {goal && <input type="hidden" name="id" value={goal.id} />}
      <Field label="Goal">
        <input name="title" className="input" defaultValue={goal?.title} placeholder="e.g. Run a half marathon" required autoFocus />
      </Field>
      <Field label="Target (how you'll know you hit it)">
        <input name="target" className="input" defaultValue={goal?.target} placeholder="e.g. Under 2 hours by October" />
      </Field>
      <Field label="Details">
        <textarea name="description" className="input min-h-20" defaultValue={goal?.description} placeholder="Why it matters, where you're starting from…" />
      </Field>
      <Field label="Status">
        <select name="status" className="input" defaultValue={goal?.status ?? "active"}>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="done">Done</option>
        </select>
      </Field>
      <FormButtons
        pending={pending}
        onCancel={onDone}
        onDelete={
          goal
            ? () => {
                if (confirm(`Delete "${goal.title}"? Tasks linked to it stay but lose the link.`))
                  startTransition(async () => {
                    await deleteGoal(goal.id);
                    onDone();
                  });
              }
            : undefined
        }
      />
    </form>
  );
}

// ---------- Daily habits ----------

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
              <p className="mt-0.5 text-xs text-muted">
                {describeDays(h.days_of_week)}
                {h.goal_id && goalTitle.get(h.goal_id) ? ` · ${goalTitle.get(h.goal_id)}` : ""}
                {h.active ? "" : " · paused"}
              </p>
            </div>
            <button onClick={() => setEditing(h.id)} className="p-1.5 text-muted hover:text-fg" aria-label="Edit habit">
              <Pencil size={16} />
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

  return (
    <form
      className="card space-y-3"
      action={(fd) =>
        startTransition(async () => {
          await saveHabit(fd);
          onDone();
        })
      }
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
              className={`h-9 flex-1 rounded-lg text-xs font-medium ${
                days.includes(d) ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted"
              }`}
            >
              {WEEKDAY_LABELS[d]}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Works towards">
        <GoalSelect name="goal_id" goals={goals} defaultValue={habit?.goal_id ?? ""} />
      </Field>
      {habit && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" value="on" defaultChecked={habit.active} className="accent-[var(--accent)]" />
          <input type="hidden" name="active" value="off" />
          Active
        </label>
      )}
      <FormButtons
        pending={pending}
        onCancel={onDone}
        onDelete={
          habit
            ? () => {
                if (confirm(`Delete "${habit.title}"?`))
                  startTransition(async () => {
                    await deleteHabit(habit.id);
                    onDone();
                  });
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
      className="flex w-full items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted hover:text-fg"
    >
      <Plus size={16} /> {children}
    </button>
  );
}
