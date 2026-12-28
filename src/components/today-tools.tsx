"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowRight, ArrowUp, LifeBuoy } from "lucide-react";
import { sendChat } from "@/app/actions/me";
import { setRecovery } from "@/app/actions/tasks";
import { MicButton, speak } from "./voice";

/** Ask the coach straight from the Today page. The reply shows inline; the full thread lives in Coach. */
export function QuickChat({ name }: { name: string }) {
  const [input, setInput] = useState("");
  const [asked, setAsked] = useState<string>();
  const [reply, setReply] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const send = () => {
    const t = input.trim();
    if (!t || pending) return;
    setAsked(t);
    setReply(undefined);
    setError(undefined);
    setInput("");
    startTransition(async () => {
      const res = await sendChat(t);
      setError(res.error);
      setReply(res.reply);
      if (res.changedTasks) router.refresh();
      if (res.reply && localStorage.getItem("gh-read-aloud") === "1") speak(res.reply);
    });
  };

  return (
    <div className="mb-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex items-end gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card focus-within:border-fg/30"
      >
        <MicButton value={input} onChange={setInput} className="h-10 w-10" size={19} />
        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 768px)").matches) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={`Ask your coach to change your day${name ? `, ${name}` : ""}…`}
          className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] outline-none placeholder:text-muted"
        />
        <button
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-fg transition disabled:opacity-30"
          disabled={pending || !input.trim()}
          aria-label="Send"
        >
          <ArrowUp size={19} />
        </button>
      </form>

      {asked && (
        <div className="mt-3 rounded-2xl bg-surface-2/60 p-4">
          <p className="mb-2 text-[13px] text-muted">You: {asked}</p>
          {pending ? (
            <div className="flex items-center gap-1.5 py-1">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
          ) : error ? (
            <p className="text-sm text-danger">{error}</p>
          ) : (
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{reply}</p>
          )}
          {!pending && (
            <Link href="/chat" className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-fg">
              Continue in Coach <ArrowRight size={13} />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** Wild day switch. On: clears unfinished tasks and leaves one ~10 minute task. Off: rebuilds the normal plan. */
export function RecoveryToggle({ date, on }: { date: string; on: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  const run = (next: boolean) =>
    startTransition(async () => {
      setError(undefined);
      const res = await setRecovery(date, next);
      setError(res.error);
    });

  if (on) {
    return (
      <div className="mb-6 rounded-2xl border border-accent/30 bg-accent-soft p-4">
        <p className="flex items-center gap-2 font-medium">
          <LifeBuoy size={17} className="text-accent" /> Recovery mode
        </p>
        <p className="mt-1 text-sm text-muted">
          Wild day. Just do the one thing below. Ten minutes still counts, and it keeps your streak alive.
        </p>
        <button onClick={() => run(false)} disabled={pending} className="mt-3 text-[13px] font-medium text-muted underline-offset-2 hover:text-fg hover:underline">
          {pending ? "Rebuilding your plan…" : "I'm back, restore my normal plan"}
        </button>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={() => {
          if (confirm("Switch to recovery mode? Unfinished tasks for today are cleared and you get one 10-minute task.")) run(true);
        }}
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm text-muted transition hover:bg-surface-2 hover:text-fg"
      >
        <LifeBuoy size={15} /> {pending ? "Clearing the day…" : "Wild day? Switch to recovery mode"}
      </button>
      {error && <p className="mt-1 text-center text-sm text-danger">{error}</p>}
    </div>
  );
}
