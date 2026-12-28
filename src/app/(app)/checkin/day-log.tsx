"use client";

import { useState, useTransition } from "react";
import { Check, Circle, Plus, Wand2 } from "lucide-react";
import { logDay, type DayLogResult } from "@/app/actions/tasks";
import { MicButton } from "@/components/voice";

/** "Tell the coach what you did": it ticks matching tasks and adds the extras as done. */
export function DayLog({ date }: { date: string }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<DayLogResult>();
  const [pending, startTransition] = useTransition();

  return (
    <div className="mb-8">
      <div className="rounded-2xl border border-line bg-surface shadow-card focus-within:border-fg/30">
        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tell your coach what you did today, e.g. Did quiet time and LeetCode. Skipped LinkedIn. Something came up so I read for the OS test for an hour."
          className="w-full resize-none bg-transparent px-4 pt-3 text-[15px] leading-relaxed outline-none placeholder:text-muted"
        />
        <div className="flex items-center justify-between gap-2 p-1.5">
          <MicButton value={text} onChange={setText} className="h-9 w-9" />
          <button
            className="btn-primary py-2"
            disabled={pending || !text.trim()}
            onClick={() =>
              startTransition(async () => {
                const res = await logDay(date, text);
                setResult(res);
                if (!res.error) setText("");
              })
            }
          >
            <Wand2 size={15} /> {pending ? "Updating your day…" : "Update my day"}
          </button>
        </div>
      </div>

      {result?.error && <p className="mt-2 text-sm text-danger">{result.error}</p>}
      {result && !result.error && (
        <div className="mt-3 space-y-1.5 rounded-2xl bg-surface-2/60 p-4 text-sm">
          {result.ticked?.map((t) => (
            <p key={`t-${t}`} className="flex items-start gap-2">
              <Check size={15} className="mt-0.5 shrink-0 text-accent" /> {t}
            </p>
          ))}
          {result.added?.map((t) => (
            <p key={`a-${t}`} className="flex items-start gap-2">
              <Plus size={15} className="mt-0.5 shrink-0 text-accent" /> {t} <span className="text-muted">(added)</span>
            </p>
          ))}
          {result.notDone?.map((t) => (
            <p key={`n-${t}`} className="flex items-start gap-2 text-muted">
              <Circle size={13} className="mt-1 shrink-0" /> {t} <span>(not done, saved)</span>
            </p>
          ))}
          {!result.ticked?.length && !result.added?.length && (
            <p className="text-muted">Nothing matched. Tick things off below or try saying it differently.</p>
          )}
          <p className="pt-1 text-xs text-muted">Showing up counts. Whatever you got done today matters.</p>
        </div>
      )}
    </div>
  );
}
