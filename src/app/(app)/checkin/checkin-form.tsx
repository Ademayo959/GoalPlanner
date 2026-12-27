"use client";

import { useState, useTransition } from "react";
import { ArrowRight } from "lucide-react";
import { checkIn } from "@/app/actions/tasks";
import { MicButton } from "@/components/voice";

export function CheckInForm({ date, initialNote }: { date: string; initialNote: string }) {
  const [note, setNote] = useState(initialNote);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setError((await checkIn(date, note)).error);
        });
      }}
      className="space-y-3"
    >
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="label mb-0">How did today go? (optional)</span>
        </div>
        <div className="rounded-2xl border border-line bg-surface shadow-card focus-within:border-fg/30">
          <textarea
            className="min-h-28 w-full resize-none bg-transparent px-4 pt-3 text-[15px] outline-none placeholder:text-muted"
            placeholder="What got in the way, what went well, anything worth remembering…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex justify-end p-1.5">
            <MicButton value={note} onChange={setNote} className="h-9 w-9" />
          </div>
        </div>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={pending}>
        {pending ? "Saving…" : "Save and plan tomorrow"} <ArrowRight size={16} />
      </button>
    </form>
  );
}
