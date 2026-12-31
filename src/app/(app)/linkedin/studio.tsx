"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Copy, ExternalLink, PenLine, Send, Trash2, UserPlus, Wand2 } from "lucide-react";
import { createDraft, deleteDraft, markShared, markUnposted, reviseDraft, saveDraft } from "@/app/actions/linkedin";
import { MicButton } from "@/components/voice";
import type { Draft } from "@/lib/types";

type RecordItem = { id: string; label: string; text: string };

const TOPICS = ["Shipped a project", "Got an opportunity", "Learned something", "Weekly win", "Event or conference", "Lesson from a setback"];

const CONNECT_LIMIT = 300;
const CONNECT_SAFE = 200;

export type PostStats = { week: number; month: number; total: number; connectWeek: number };

export function Studio({ record, drafts, stats }: { record: RecordItem[]; drafts: Draft[]; stats: PostStats }) {
  const [mode, setMode] = useState<"post" | "connect">("post");
  const [active, setActive] = useState<Draft | null>(null);

  return (
    <>
      <div className="mb-5 grid grid-cols-4 gap-2">
        {[
          ["This week", stats.week],
          ["This month", stats.month],
          ["All time", stats.total],
          ["Notes this week", stats.connectWeek],
        ].map(([label, n]) => (
          <div key={label} className="card px-3 py-2.5">
            <p className="text-[11px] text-muted">{label}</p>
            <p className="text-xl font-semibold tabular-nums tracking-tight">{n}</p>
          </div>
        ))}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
        {(["post", "connect"] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              setActive(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition ${
              mode === m ? "bg-surface text-fg shadow-card" : "text-muted"
            }`}
          >
            {m === "post" ? <PenLine size={15} /> : <UserPlus size={15} />}
            {m === "post" ? "Post" : "Connect"}
          </button>
        ))}
      </div>

      {active ? (
        <Editor key={active.id} draft={active} onClose={() => setActive(null)} />
      ) : mode === "post" ? (
        <PostBrief record={record} onDraft={setActive} />
      ) : (
        <ConnectBrief onDraft={setActive} />
      )}

      {!active && drafts.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-[13px] font-semibold text-muted">Recent drafts</h2>
          <div className="space-y-2">
            {drafts
              .filter((d) => d.kind === mode)
              .map((d) => (
                <button
                  key={d.id}
                  onClick={() => setActive(d)}
                  className="card block w-full py-3 text-left transition hover:bg-surface-2"
                >
                  <p className="mb-1 flex items-center justify-between gap-2 text-xs text-muted">
                    <span className="truncate">{d.topic}</span>
                    <span className={d.status === "shared" ? "text-accent" : ""}>
                      {d.status === "shared" ? (d.kind === "post" ? "Posted" : "Sent") : "Draft"}
                    </span>
                  </p>
                  <p className="line-clamp-2 text-sm">{d.content}</p>
                </button>
              ))}
          </div>
        </section>
      )}
    </>
  );
}

function VoiceBox({
  value,
  onChange,
  placeholder,
  rows = 4,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  rows?: number;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface shadow-card focus-within:border-fg/30">
      <textarea
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full resize-none bg-transparent px-4 pt-3 text-[15px] leading-relaxed outline-none placeholder:text-muted"
      />
      <div className="flex justify-end p-1.5">
        <MicButton value={value} onChange={onChange} className="h-9 w-9" />
      </div>
    </div>
  );
}

function PostBrief({ record, onDraft }: { record: RecordItem[]; onDraft: (d: Draft) => void }) {
  const [topic, setTopic] = useState(TOPICS[0]);
  const [recordId, setRecordId] = useState("");
  const [brief, setBrief] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setError(undefined);
          const res = await createDraft({
            kind: "post",
            topic,
            brief,
            record: record.find((r) => r.id === recordId)?.text,
          });
          if (res.error) setError(res.error);
          else if (res.draft) onDraft(res.draft);
        });
      }}
    >
      <div>
        <span className="label">What&apos;s it about?</span>
        <div className="flex flex-wrap gap-1.5">
          {TOPICS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTopic(t)}
              className={`rounded-full border px-3 py-1.5 text-[13px] transition ${
                topic === t ? "border-fg bg-primary text-primary-fg" : "border-line bg-surface text-muted hover:text-fg"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {record.length > 0 && (
        <label className="block">
          <span className="label">From your record (optional)</span>
          <select className="input" value={recordId} onChange={(e) => setRecordId(e.target.value)}>
            <option value="">Nothing specific</option>
            {record.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div>
        <span className="label">What happened? Talk it through</span>
        <VoiceBox
          value={brief}
          onChange={setBrief}
          placeholder="e.g. Finished VoteLive v2. Added live results and it handled 400 votes in our department election. The hardest part was…"
          rows={5}
        />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={pending}>
        <Wand2 size={16} /> {pending ? "Writing your draft…" : "Draft my post"}
      </button>
    </form>
  );
}

function ConnectBrief({ onDraft }: { onDraft: (d: Draft) => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [brief, setBrief] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setError(undefined);
          const res = await createDraft({ kind: "connect", name, role, brief });
          if (res.error) setError(res.error);
          else if (res.draft) onDraft(res.draft);
        });
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Their name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ada Obi" required />
        </label>
        <label className="block">
          <span className="label">Role / company</span>
          <input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. SWE intern, Bloomberg" />
        </label>
      </div>
      <div>
        <span className="label">Why do you want to connect?</span>
        <VoiceBox
          value={brief}
          onChange={setBrief}
          placeholder="e.g. Saw her post about getting the Bloomberg internship from Nigeria. Want to learn how she prepared."
        />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full py-3" disabled={pending}>
        <Wand2 size={16} /> {pending ? "Writing your note…" : "Draft my note"}
      </button>
    </form>
  );
}

function safeLinkedInUrl(u: string) {
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" && /(^|\.)linkedin\.com$/.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

function Editor({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const [text, setText] = useState(draft.content);
  const [instruction, setInstruction] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [shared, setShared] = useState(draft.status === "shared");
  const [pending, startTransition] = useTransition();
  const isConnect = draft.kind === "connect";

  const revise = () =>
    startTransition(async () => {
      setError(undefined);
      const res = await reviseDraft(draft.id, text, instruction);
      if (res.error) setError(res.error);
      else if (res.content) {
        setText(res.content);
        setInstruction("");
      }
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const markPosted = () =>
    startTransition(async () => {
      setError(undefined);
      const res = await markShared(draft.id, text);
      if (res.error) setError(res.error);
      else {
        setShared(true);
        setStatus(isConnect ? "Marked as sent." : "Marked as posted. That's one more rep.");
      }
    });
  const unmark = () =>
    startTransition(async () => {
      const res = await markUnposted(draft.id);
      if (res.error) setError(res.error);
      else setShared(false);
    });

  const sharePost = async () => {
    setError(undefined);
    const copied = await copy(); // backup: some LinkedIn app versions drop shared text
    if (navigator.share) {
      try {
        await navigator.share({ text });
        setStatus(
          `${copied ? "Opened. If the text didn't come through, paste it, it's copied." : "Opened."} Once it's live, tap Mark as posted.`,
        );
        return;
      } catch (err) {
        if ((err as Error).name === "AbortError") return; // closed the share sheet
      }
    }
    window.open(`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    setStatus("Opened LinkedIn. The text is also copied. Once it's live, tap Mark as posted.");
  };

  const connect = async () => {
    setError(undefined);
    const copied = await copy();
    const url =
      safeLinkedInUrl(profileUrl) ??
      `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(draft.topic)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    setStatus(
      copied
        ? "Note copied. On their profile tap Connect, then Add a note, then paste. Then tap Mark as sent."
        : "Couldn't copy automatically. Long-press the note above to copy it.",
    );
  };

  const count = text.length;

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <span className="label mb-0">{isConnect ? `Note to ${draft.topic}` : "Your draft"}</span>
          <span
            className={`text-xs tabular-nums ${
              isConnect && count > CONNECT_LIMIT ? "text-danger" : isConnect && count > CONNECT_SAFE ? "text-accent" : "text-muted"
            }`}
          >
            {count}
            {isConnect ? `/${CONNECT_LIMIT}` : ""}
          </span>
        </div>
        <VoiceBox value={text} onChange={setText} placeholder="" rows={isConnect ? 5 : 12} />
        {isConnect && count > CONNECT_SAFE && count <= CONNECT_LIMIT && (
          <p className="mt-1 text-xs text-muted">Free LinkedIn accounts often allow only 200 characters. Ask the coach to shorten it if it won&apos;t fit.</p>
        )}
      </div>

      <div>
        <span className="label">Ask for a change</span>
        <div className="flex items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card focus-within:border-fg/30">
          <input
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && instruction.trim()) {
                e.preventDefault();
                revise();
              }
            }}
            placeholder="e.g. shorter, more casual, mention the spam attack"
            className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-[15px] outline-none placeholder:text-muted"
          />
          <MicButton value={instruction} onChange={setInstruction} className="h-9 w-9" />
          <button className="btn-ghost px-3 py-2" disabled={pending || !instruction.trim()} onClick={revise}>
            <Wand2 size={15} /> {pending ? "…" : "Rewrite"}
          </button>
        </div>
      </div>

      {isConnect && (
        <label className="block">
          <span className="label">Their LinkedIn profile link (optional)</span>
          <input
            className="input"
            value={profileUrl}
            onChange={(e) => setProfileUrl(e.target.value)}
            placeholder="https://www.linkedin.com/in/…"
            inputMode="url"
          />
        </label>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}
      {status && <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">{status}</p>}

      <div className="grid gap-2 sm:grid-cols-2">
        <button className="btn-primary py-3" onClick={isConnect ? connect : sharePost} disabled={!text.trim()}>
          {isConnect ? <ExternalLink size={16} /> : <Send size={16} />}
          {isConnect ? "Copy note and open LinkedIn" : "Share to LinkedIn"}
        </button>
        <button
          className="btn-ghost py-3"
          onClick={async () => {
            const ok = await copy();
            setStatus(ok ? "Copied." : "Couldn't copy. Long-press the text to copy it.");
            startTransition(async () => {
              await saveDraft(draft.id, text);
            });
          }}
        >
          <Copy size={16} /> Copy
        </button>
      </div>

      {shared ? (
        <div className="flex items-center justify-between rounded-2xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 size={17} className="text-accent" /> {isConnect ? "Sent" : "Posted"}
          </span>
          <button className="text-muted hover:text-fg" onClick={unmark} disabled={pending}>
            Undo
          </button>
        </div>
      ) : (
        <button className="btn-ghost w-full py-3" onClick={markPosted} disabled={pending || !text.trim()}>
          <CheckCircle2 size={16} /> {isConnect ? "Mark as sent" : "Mark as posted"}
        </button>
      )}

      <div className="flex items-center justify-between pt-2 text-sm">
        <button
          className="text-muted hover:text-fg"
          onClick={() =>
            startTransition(async () => {
              await saveDraft(draft.id, text);
              onClose();
            })
          }
        >
          ← Back
        </button>
        <span className="flex items-center gap-3">
          <button
            className="flex items-center gap-1 text-muted hover:text-danger"
            onClick={() => {
              if (confirm("Delete this draft?"))
                startTransition(async () => {
                  await deleteDraft(draft.id);
                  onClose();
                });
            }}
          >
            <Trash2 size={14} /> Delete
          </button>
        </span>
      </div>
    </div>
  );
}
