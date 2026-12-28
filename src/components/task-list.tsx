"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Check, ExternalLink, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { addTask, deleteTask, swapTaskAction, toggleTask, updateTask } from "@/app/actions/tasks";
import { formatTime } from "@/lib/dates";
import type { Task } from "@/lib/types";
import { MicButton } from "./voice";

type GoalOption = { id: string; title: string };

type Props = {
  date: string;
  tasks: Task[];
  goals: GoalOption[];
  /** Show the checkbox. Off for tomorrow's plan. */
  checkable?: boolean;
  /** Show why the coach suggested each task. */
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
  const [error, setError] = useState<string>();
  const goalTitle = new Map(goals.map((g) => [g.id, g.title]));

  // Optimistic: the change shows instantly and rolls back by itself if the save fails.
  const onToggle = (t: Task) =>
    startTransition(async () => {
      setError(undefined);
      apply({ type: "toggle", id: t.id, done: !t.done });
      setError((await toggleTask(t.id, !t.done)).error);
    });
  const onDelete = (t: Task) =>
    startTransition(async () => {
      setError(undefined);
      apply({ type: "delete", id: t.id });
      setError((await deleteTask(t.id)).error);
    });

  return (
    <div className="space-y-3">
      {error && <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {optimistic.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {optimistic.map((t, i) => (
            <TaskRow
              key={t.id}
              task={t}
              first={i === 0}
              goals={goals}
              goalTitle={t.goal_id ? goalTitle.get(t.goal_id) : undefined}
              checkable={checkable}
              showReason={showReasons}
              onToggle={() => onToggle(t)}
              onDelete={() => onDelete(t)}
            />
          ))}
        </div>
      )}
      <AddTask date={date} goals={goals} />
    </div>
  );
}

const SOURCE_LABEL: Record<Task["source"], string> = { habit: "Daily", ai: "Suggested", manual: "" };

function TaskRow({
  task,
  first,
  goals,
  goalTitle,
  checkable,
  showReason,
  onToggle,
  onDelete,
}: {
  task: Task;
  first: boolean;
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
  const [time, setTime] = useState(task.start_time?.slice(0, 5) ?? "");
  const [duration, setDuration] = useState(task.duration_min ? String(task.duration_min) : "");
  const [pending, startTransition] = useTransition();
  const [swapping, startSwap] = useTransition();
  const [swapError, setSwapError] = useState<string>();
  const [editError, setEditError] = useState<string>();
  const border = first ? "" : "border-t border-line";
  const onSwap = () =>
    startSwap(async () => {
      setSwapError(undefined);
      const res = await swapTaskAction(task.id);
      setSwapError(res.error);
    });

  if (editing) {
    return (
      <form
        className={`space-y-2 bg-surface-2/40 p-3 ${border}`}
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await updateTask(task.id, title, goalId || null, {
              start_time: time || null,
              duration_min: duration ? Number(duration) : null,
            });
            setEditError(res.error);
            if (!res.error) setEditing(false);
          });
        }}
      >
        <TitleInput value={title} onChange={setTitle} />
        <TimingFields time={time} setTime={setTime} duration={duration} setDuration={setDuration} />
        <GoalSelect goals={goals} value={goalId} onChange={setGoalId} />
        {editError && <p className="text-sm text-danger">{editError}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>
            Cancel
          </button>
          <button className="btn-primary" disabled={pending || !title.trim()}>
            Save
          </button>
        </div>
      </form>
    );
  }

  // Goal names stay on the Goals tab; the daily list only shows when and how long.
  void goalTitle;
  const when = task.start_time
    ? `${formatTime(task.start_time)}${task.duration_min ? ` · ${task.duration_min} min` : ""}`
    : task.duration_min
      ? `${task.duration_min} min`
      : "";
  const carried = task.carried_from
    ? `Carried over from ${new Date(`${task.carried_from}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" })}`
    : "";
  const meta = [carried || SOURCE_LABEL[task.source]].filter(Boolean).join(" · ");

  return (
    <div className={`group flex items-start gap-3 px-4 py-3.5 transition ${border} ${swapping ? "opacity-50" : ""}`}>
      {checkable ? (
        <button
          onClick={onToggle}
          aria-label={task.done ? "Mark as not done" : "Mark as done"}
          className={`mt-px flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition ${
            task.done ? "border-accent bg-accent text-white" : "border-muted/50 hover:border-fg"
          }`}
        >
          {task.done && <Check size={13} strokeWidth={3} />}
        </button>
      ) : (
        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted/60" />
      )}
      <div className="min-w-0 flex-1">
        {when && <p className="mb-0.5 text-xs font-medium tabular-nums text-accent">{when}</p>}
        <p className={`text-[15px] leading-snug transition ${task.done ? "text-muted line-through decoration-muted/50" : ""}`}>
          {task.title}
        </p>
        {meta && <p className="mt-1 text-xs text-muted">{meta}</p>}
        {task.link && !task.done && (
          <a
            href={task.link}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-[13px] font-medium shadow-card hover:bg-surface-2"
          >
            Open application <ExternalLink size={13} />
          </a>
        )}
        {showReason && task.reason && !task.done && (
          <p className="mt-1.5 text-[13px] leading-snug text-muted">{task.reason}</p>
        )}
        {swapping && <p className="mt-1.5 text-[13px] text-muted">Finding something else…</p>}
        {swapError && <p className="mt-1.5 text-[13px] text-danger">{swapError}</p>}
      </div>
      <div className="flex shrink-0 gap-0.5 md:opacity-0 md:transition md:group-hover:opacity-100">
        {task.source === "ai" && !task.done && (
          <button onClick={onSwap} disabled={swapping} className="icon-btn" aria-label="Suggest something else" title="Suggest something else">
            <RefreshCw size={15} className={swapping ? "animate-spin" : ""} />
          </button>
        )}
        <button onClick={() => setEditing(true)} className="icon-btn" aria-label="Edit">
          <Pencil size={15} />
        </button>
        <button onClick={onDelete} className="icon-btn hover:text-danger" aria-label="Delete">
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
}

function TitleInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-xl border border-line bg-surface pr-1 focus-within:border-fg/30">
      <input
        className="min-w-0 flex-1 bg-transparent px-3.5 py-2.5 text-[15px] outline-none placeholder:text-muted"
        placeholder="What do you want to do?"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoFocus
      />
      <MicButton value={value} onChange={onChange} className="h-9 w-9" />
    </div>
  );
}

function AddTask({ date, goals }: { date: string; goals: GoalOption[] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [goalId, setGoalId] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 rounded-2xl px-4 py-2.5 text-sm text-muted transition hover:bg-surface-2 hover:text-fg"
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
          const res = await addTask(date, title, goalId || null, {
            start_time: time || null,
            duration_min: duration ? Number(duration) : null,
          });
          setError(res.error);
          if (res.error) return;
          setTitle("");
          setGoalId("");
          setTime("");
          setDuration("");
          setOpen(false);
        });
      }}
    >
      <TitleInput value={title} onChange={setTitle} />
      <TimingFields time={time} setTime={setTime} duration={duration} setDuration={setDuration} />
      <GoalSelect goals={goals} value={goalId} onChange={setGoalId} />
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button className="btn-primary" disabled={pending || !title.trim()}>
          Add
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

const DURATIONS = [10, 15, 20, 30, 45, 60, 90, 120];

function TimingFields({
  time,
  setTime,
  duration,
  setDuration,
}: {
  time: string;
  setTime: (v: string) => void;
  duration: string;
  setDuration: (v: string) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="block">
        <span className="label">Start time</span>
        <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label className="block">
        <span className="label">How long</span>
        <select className="input" value={duration} onChange={(e) => setDuration(e.target.value)}>
          <option value="">Any</option>
          {DURATIONS.map((d) => (
            <option key={d} value={d}>
              {d < 60 ? `${d} min` : `${d / 60} hr${d > 60 ? "s" : ""}`}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
