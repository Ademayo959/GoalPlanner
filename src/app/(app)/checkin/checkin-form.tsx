"use client";

import { useState, useTransition } from "react";
import { ArrowRight } from "lucide-react";
import { checkIn } from "@/app/actions/tasks";

export function CheckInForm({ date, initialNote }: { date: string; initialNote: string }) {
  const [note, setNote] = useState(initialNote);
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(() => checkIn(date, note));
      }}
      className="space-y-3"
    >
      <label className="block">
        <span className="label">How did today go? (optional)</span>
        <textarea
          className="input min-h-24"
          placeholder="Anything worth remembering: what got in the way, what went well…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Saving…" : "Save and plan tomorrow"} <ArrowRight size={16} />
      </button>
    </form>
  );
}
