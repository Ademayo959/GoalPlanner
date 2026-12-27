"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { ArrowUp, Trash2, Volume2, VolumeX } from "lucide-react";
import { clearChat, sendChat } from "@/app/actions/me";
import { MicButton, speak, stopSpeaking } from "@/components/voice";

type Msg = { id: string; role: "user" | "model"; content: string };

const STARTERS = [
  "How am I doing this week?",
  "Which goal am I neglecting?",
  "A new gig just came in. Help me fit it into my week",
  "Add 30 minutes of LeetCode to tomorrow",
];

// "Read replies aloud" preference, kept in localStorage.
const READ_KEY = "gh-read-aloud";
const listeners = new Set<() => void>();
const readStore = {
  subscribe: (cb: () => void) => (listeners.add(cb), () => listeners.delete(cb)),
  get: () => localStorage.getItem(READ_KEY) === "1",
  set: (v: boolean) => {
    localStorage.setItem(READ_KEY, v ? "1" : "0");
    listeners.forEach((l) => l());
  },
};

export function ChatView({ initial, configured, name }: { initial: Msg[]; configured: boolean; name: string }) {
  const [messages, setMessages] = useState(initial);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const readAloud = useSyncExternalStore(readStore.subscribe, readStore.get, () => false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pending]);

  // Grow the textarea with its content, so dictated text is easy to review.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  useEffect(() => stopSpeaking, []);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || pending) return;
    setInput("");
    setError(undefined);
    stopSpeaking();
    setMessages((m) => [...m, { id: `u-${Date.now()}`, role: "user", content: t }]);
    startTransition(async () => {
      const res = await sendChat(t);
      if (res.error) setError(res.error);
      if (res.reply) {
        setMessages((m) => [...m, { id: `m-${Date.now()}`, role: "model", content: res.reply! }]);
        if (readStore.get()) speak(res.reply);
      }
    });
  };

  return (
    <div className="flex min-h-[calc(100dvh-9rem)] flex-col md:min-h-[calc(100dvh-5rem)]">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em]">Coach</h1>
          <p className="mt-1 text-sm text-muted">Type or tap the mic. You can edit before sending.</p>
        </div>
        <div className="flex gap-1">
          <button
            onClick={() => {
              readStore.set(!readAloud);
              if (readAloud) stopSpeaking();
            }}
            className={`icon-btn ${readAloud ? "text-accent" : ""}`}
            aria-label={readAloud ? "Stop reading replies aloud" : "Read replies aloud"}
            title={readAloud ? "Reading replies aloud" : "Read replies aloud"}
          >
            {readAloud ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </button>
          {messages.length > 0 && (
            <button
              onClick={() => {
                if (confirm("Clear the chat history? Saved memories are kept.")) {
                  setMessages([]);
                  startTransition(async () => {
                    setError((await clearChat()).error);
                  });
                }
              }}
              className="icon-btn hover:text-danger"
              aria-label="Clear chat"
            >
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </header>

      {!configured && (
        <div className="card mb-4 text-sm text-muted">Add GEMINI_API_KEY to your environment to enable chat.</div>
      )}

      <div className="flex-1 space-y-4">
        {messages.length === 0 && (
          <div className="pt-2">
            <p className="mb-4 text-lg font-medium tracking-tight">
              What&apos;s on your mind{name ? `, ${name}` : ""}?
            </p>
            <div className="space-y-2">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="block w-full rounded-xl border border-line bg-surface px-4 py-3 text-left text-sm shadow-card transition hover:bg-surface-2"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-surface-2 px-4 py-2.5 text-[15px] leading-relaxed">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={m.id} className="group">
              <div className="whitespace-pre-wrap text-[15px] leading-relaxed">{m.content}</div>
              <button
                onClick={() => speak(m.content)}
                className="mt-1 inline-flex items-center gap-1 text-xs text-muted opacity-70 hover:text-fg"
                aria-label="Read this reply aloud"
              >
                <Volume2 size={13} /> Listen
              </button>
            </div>
          ),
        )}
        {pending && (
          <div className="flex items-center gap-1.5 py-1">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted"
                style={{ animationDelay: `${i * 120}ms` }}
              />
            ))}
          </div>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="sticky bottom-[calc(6.25rem+env(safe-area-inset-bottom))] mt-6 md:bottom-4"
      >
        <div className="flex items-end gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-float">
          <MicButton value={input} onChange={setInput} className="h-10 w-10" size={19} />
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 768px)").matches) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="Message your coach…"
            className="max-h-[200px] min-h-10 flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] outline-none placeholder:text-muted"
          />
          <button
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-fg transition disabled:opacity-30"
            disabled={pending || !input.trim()}
            aria-label="Send"
          >
            <ArrowUp size={19} />
          </button>
        </div>
      </form>
    </div>
  );
}
