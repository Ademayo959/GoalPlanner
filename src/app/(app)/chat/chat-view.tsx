"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { SendHorizontal, Trash2 } from "lucide-react";
import { clearChat, sendChat } from "@/app/actions/me";

type Msg = { id: string; role: "user" | "model"; content: string };

const STARTERS = [
  "How am I doing this week?",
  "Which goal am I neglecting?",
  "Add a 30 min study session to tomorrow",
];

export function ChatView({ initial, configured }: { initial: Msg[]; configured: boolean }) {
  const [messages, setMessages] = useState(initial);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pending]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || pending) return;
    setInput("");
    setError(undefined);
    setMessages((m) => [...m, { id: `u-${Date.now()}`, role: "user", content: t }]);
    startTransition(async () => {
      const res = await sendChat(t);
      if (res.error) setError(res.error);
      if (res.reply) setMessages((m) => [...m, { id: `m-${Date.now()}`, role: "model", content: res.reply! }]);
    });
  };

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col md:min-h-[calc(100dvh-5rem)]">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Chat</h1>
        {messages.length > 0 && (
          <button
            onClick={() => {
              if (confirm("Clear the chat history? Saved memories are kept.")) {
                setMessages([]);
                startTransition(() => clearChat());
              }
            }}
            className="p-1.5 text-muted hover:text-red-400"
            aria-label="Clear chat"
          >
            <Trash2 size={18} />
          </button>
        )}
      </header>

      {!configured && (
        <div className="card mb-4 text-sm text-muted">Add GEMINI_API_KEY to your environment to enable chat.</div>
      )}

      <div className="flex-1 space-y-3">
        {messages.length === 0 && (
          <div className="space-y-2 pt-4">
            <p className="text-sm text-muted">
              Ask about your progress, talk through a goal, or tell me something to remember.
            </p>
            {STARTERS.map((s) => (
              <button key={s} onClick={() => send(s)} className="btn-ghost w-full justify-start text-left">
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${
                m.role === "user" ? "bg-accent text-accent-fg" : "bg-surface"
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}
        {pending && (
          <div className="flex">
            <div className="rounded-2xl bg-surface px-4 py-3 text-muted">
              <span className="animate-pulse">Thinking…</span>
            </div>
          </div>
        )}
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] mt-4 flex gap-2 bg-bg py-2 md:bottom-0"
      >
        <textarea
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
          className="input max-h-32 resize-none"
        />
        <button className="btn-primary px-3" disabled={pending || !input.trim()} aria-label="Send">
          <SendHorizontal size={18} />
        </button>
      </form>
    </div>
  );
}
