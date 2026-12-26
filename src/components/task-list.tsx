"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Check, Pencil, Plus, Repeat, Sparkles, Trash2, X } from "lucide-react";
import { addTask, deleteTask, toggleTask, updateTask } from "@/app/actions/tasks";
import type { Task } from "@/lib/types";

type GoalOption = { id: string; title: string };

type Props = {
  date: string;
  tasks: Task[];
  goals: GoalOption[];
  /** Show the checkbox. Off for tomorrow's plan. */
  checkable?: boolean;
  /** Show why the AI suggested each task. */
  showReasons?: boolean;
};

type Op = { type: "toggle"; id: string; done: boolean } | { type: "delete"; id: string };

export function TaskList({ date, tasks, goals, checkable = true, showReasons = false }: Props) {
  const [optimistic, apply] = useOptimistic(tasks, (state: Task[], op: Op) =>
    op.type === "toggle"
      ? state.map((t) => (t.id === op.id ? { ...t, done: op.done } : t))
      : state.filter((t) => t.id !== op.id),
  );
  const [, startTransition] = useTransition();
  const goalTitle = new Map(goals.map((g) => [g.id, g.title]));

  const onToggle = (t: Task) =>
    startTransition(async () => {
      apply({ type: "toggle", id: t.id, done: !t.done });
      await toggleTask(t.id, !t.done);
    });
  const onDelete = (t: Task) =>
    startTransition(async () => {
      apply({ type: "delete", id: t.id });
      await deleteTask(t.id);
    });

  return (
    <div className="space-y-2">
      {optimistic.map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          goals={goals}
          goalTitle={t.goal_id ? goalTitle.get(t.goal_id) : undefined}
          checkable={checkable}
          showReason={showReasons}
          onToggle={() => onToggle(t)}
          onDelete={() => onDelete(t)}
        />
      ))}
      <AddTask date={date} goals={goals} />
    </div>
  );
}

function TaskRow({
  task,
  goals,
  goalTitle,
  checkable,
  showReason,
  onToggle,
  onDelete,
}: {
  task: Task;
  goals: GoalOption[];
  goalTitle?: string;
  checkable: boolean;
  showReason: boolean;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [goalId, setGoalId] = useState(task.goal_id ?? "");
  const [pending, startTransition] = useTransition();

  if (editing) {
    return (
      <form
        className="card space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            await updateTask(task.id, title, goalId || null);
            setEditing(false);
          });
        }}
      >
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        <GoalSelect goals={goals} value={goalId} onChange={setGoalId} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>
            <X size={16} /> Cancel
          </button>
          <button className="btn-primary" disabled={pending || !title.trim()}>
            <Check size={16} /> Save
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="card flex items-start gap-3 py-3">
      {checkable && (
        <button
          onClick={onToggle}
          aria-label={task.done ? "Mark as not done" : "Mark as done"}
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition ${
            task.done ? "border-accent bg-accent text-accent-fg" : "border-line"
          }`}
        >
          {task.done && <Check size={16} strokeWidth={3} />}
        </button>
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-[15px] leading-snug ${task.done ? "text-muted line-through" : ""}`}>{task.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {task.source === "habit" && (
            <span className="inline-flex items-center gap-1">
              <Repeat size={12} /> Daily
            </span>
          )}
          {task.source === "ai" && (
            <span className="inline-flex items-center gap-1 text-accent/80">
              <Sparkles size={12} /> Suggested
            </span>
          )}
          {goalTitle && <span className="rounded-md bg-surface-2 px-1.5 py-0.5">{goalTitle}</span>}
        </div>
        {showReason && task.reason && <p className="mt-1.5 text-xs text-muted">{task.reason}</p>}
      </div>
      <div className="flex shrink-0 gap-1">
        <button onClick={() => setEditing(true)} className="rounded-lg p-1.5 text-muted hover:text-fg" aria-label="Edit">
          <Pencil size={16} />
        </button>
        <button onClick={onDelete} className="rounded-lg p-1.5 text-muted hover:text-red-400" aria-label="Delete">
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}

function AddTask({ date, goals }: { date: string; goals: GoalOption[] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [goalId, setGoalId] = useState("");
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted hover:text-fg"
      >
        <Plus size={16} /> Add a task
      </button>
    );
  }

  return (
    <form
      className="card space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          await addTask(date, title, goalId || null);
          setTitle("");
          setGoalId("");
          setOpen(false);
        });
      }}
    >
      <input
        className="input"
        placeholder="What do you want to do?"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        autoFocus
      />
      <GoalSelect goals={goals} value={goalId} onChange={setGoalId} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button className="btn-primary" disabled={pending || !title.trim()}>
          <Plus size={16} /> Add
        </button>
      </div>
    </form>
  );
}

export function GoalSelect({
  goals,
  value,
  onChange,
  name,
  defaultValue,
}: {
  goals: GoalOption[];
  value?: string;
  onChange?: (v: string) => void;
  name?: string;
  defaultValue?: string;
}) {
  const controlled = onChange
    ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value) }
    : { defaultValue: defaultValue ?? "" };
  return (
    <select name={name} className="input" {...controlled}>
      <option value="">No linked goal</option>
      {goals.map((g) => (
        <option key={g.id} value={g.id}>
          {g.title}
        </option>
      ))}
    </select>
  );
}
