"use client";

import { useState, useTransition } from "react";
import { CalendarPlus, Check, Clock, ExternalLink, RotateCw, Search, X } from "lucide-react";
import { MicButton } from "@/components/voice";
import {
  findMoreOpportunities,
  scheduleApplication,
  setOpportunityStatus,
  snoozeOpportunity,
} from "@/app/actions/opportunities";
import type { Opportunity } from "@/lib/types";

function deadlineLabel(deadline: string | null, today?: string) {
  if (!deadline) return null;
  const date = new Date(`${deadline}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
  if (!today) return `Deadline ${date}`;
  const days = Math.round((Date.parse(deadline) - Date.parse(today)) / 86400000);
  return days <= 7 ? `Closes in ${days} day${days === 1 ? "" : "s"} · ${date}` : `Deadline ${date}`;
}

export function NextUp({
  opportunity: o,
  remaining,
  defaultDate,
  today,
}: {
  opportunity: Opportunity;
  remaining: number;
  defaultDate: string;
  today: string;
}) {
  const [scheduling, setScheduling] = useState(false);
  // Default to the next free day, but never after the deadline.
  const latest = o.deadline ?? undefined;
  const [date, setDate] = useState(latest && defaultDate > latest ? (latest > today ? latest : today) : defaultDate);
  const [time, setTime] = useState("16:00");
  const [duration, setDuration] = useState("60");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) =>
    startTransition(async () => {
      setError(undefined);
      const res = await fn();
      setError(res.error);
      if (!res.error) setScheduling(false);
    });
  const deadline = deadlineLabel(o.deadline, today);
  const urgent = o.deadline && Date.parse(o.deadline) - Date.parse(today) <= 7 * 86400000;

  return (
    <div className={`card transition ${pending ? "opacity-60" : ""}`}>
      <div className="mb-2 flex flex-wrap gap-1.5 text-xs">
        <span className="rounded-md bg-surface-2 px-1.5 py-0.5 capitalize text-muted">{o.kind}</span>
        <span className="rounded-md bg-surface-2 px-1.5 py-0.5 capitalize text-muted">{o.region}</span>
        {deadline && (
          <span className={`rounded-md px-1.5 py-0.5 ${urgent ? "bg-accent-soft text-accent" : "bg-surface-2 text-muted"}`}>
            {deadline}
          </span>
        )}
      </div>
      <p className="text-[17px] font-semibold leading-snug tracking-tight">{o.title}</p>
      {o.summary && <p className="mt-2 text-sm leading-relaxed text-muted">{o.summary}</p>}
      {o.why_you && <p className="mt-2 text-sm leading-relaxed">{o.why_you}</p>}
      <a
        href={o.url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
      >
        Open the listing <ExternalLink size={14} />
      </a>
      <p className="mt-1 text-xs text-muted">via {o.source}</p>

      {scheduling ? (
        <div className="mt-4 space-y-2 border-t border-line pt-4">
          <p className="text-sm font-medium">When will you apply?</p>
          {latest && <p className="text-xs text-muted">Pick a day before the deadline ({latest}). You&apos;ll get a notification at the time you set.</p>}
          {!latest && <p className="text-xs text-muted">No deadline found, so go soon. You&apos;ll get a notification at the time you set.</p>}
          <div className="grid grid-cols-3 gap-2">
            <input type="date" className="input" value={date} min={today} max={latest} onChange={(e) => setDate(e.target.value)} />
            <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
            <select className="input" value={duration} onChange={(e) => setDuration(e.target.value)}>
              {[30, 45, 60, 90, 120].map((d) => (
                <option key={d} value={d}>
                  {d} min
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setScheduling(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              disabled={pending || !date}
              onClick={() => run(() => scheduleApplication(o.id, date, time, Number(duration)))}
            >
              <CalendarPlus size={16} /> Add to my plan
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4">
          <button className="btn-primary col-span-3 sm:col-span-1" onClick={() => setScheduling(true)} disabled={pending}>
            <CalendarPlus size={16} /> I&apos;ll apply
          </button>
          <button className="btn-ghost col-span-3 sm:col-span-1" onClick={() => run(() => snoozeOpportunity(o.id))} disabled={pending}>
            <Clock size={16} /> Later
          </button>
          <button
            className="btn-ghost col-span-3 sm:col-span-1"
            onClick={() => run(() => setOpportunityStatus(o.id, "skipped"))}
            disabled={pending}
          >
            <X size={16} /> Not this one
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {remaining > 0 && <p className="mt-3 text-center text-xs text-muted">{remaining} more waiting after this one</p>}
    </div>
  );
}

export function OpportunityRow({ opportunity: o }: { opportunity: Opportunity }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className={`card flex items-start gap-3 py-3 ${pending ? "opacity-60" : ""}`}>
      <div className="min-w-0 flex-1">
        <a href={o.url} target="_blank" rel="noopener noreferrer" className="font-medium leading-snug hover:underline">
          {o.title}
        </a>
        <p className="mt-1 text-xs text-muted">
          {o.status === "applied" && o.applied_at
            ? `Applied ${new Date(o.applied_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
            : (deadlineLabel(o.deadline) ?? "No deadline listed")}
        </p>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </div>
      {o.status === "scheduled" && (
        <button
          className="btn-ghost shrink-0 px-3 py-1.5 text-[13px]"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError((await setOpportunityStatus(o.id, "applied")).error);
            })
          }
        >
          <Check size={14} /> Applied
        </button>
      )}
    </div>
  );
}

export function FindMoreButton() {
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string>();
  const search = (q?: string) =>
    startTransition(async () => {
      setMsg(undefined);
      const res = await findMoreOpportunities(q);
      setMsg(
        res.error ??
          (res.added
            ? `Found ${res.added} new${q ? ` for "${q}"` : ""}.`
            : q
              ? `Nothing new for "${q}". Try other words.`
              : "Nothing new right now. Check back tomorrow."),
      );
      if (res.added) setQuery("");
    });

  return (
    <div className="space-y-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) search(query.trim());
        }}
        className="flex items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card focus-within:border-fg/30"
      >
        <Search size={17} className="ml-2 shrink-0 text-muted" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for something specific, e.g. software internships in Europe"
          className="min-w-0 flex-1 bg-transparent px-2 py-2 text-[15px] outline-none placeholder:text-muted"
        />
        <MicButton value={query} onChange={setQuery} className="h-9 w-9" />
        <button className="btn-primary px-3 py-2" disabled={pending || !query.trim()}>
          Search
        </button>
      </form>
      <button
        className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-50"
        disabled={pending}
        onClick={() => search()}
      >
        <RotateCw size={15} className={pending ? "animate-spin" : ""} />
        {pending ? "Searching internships, scholarships and hackathons…" : "Find more (internships, scholarships, hackathons)"}
      </button>
      {msg && <p className="text-center text-sm text-muted">{msg}</p>}
    </div>
  );
}
