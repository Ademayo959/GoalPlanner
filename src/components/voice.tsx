"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mic, Square } from "lucide-react";

/*
 * Voice input with the browser's built-in Web Speech API (Chrome on Android uses Google's recogniser).
 * Speech is turned into text and handed back to the input. Nothing is sent automatically,
 * so you can read and fix the text first.
 */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type RecognitionCtor = new () => Recognition;

function getRecognition(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const noopSubscribe = () => () => {};

export function useSpeechSupported() {
  return useSyncExternalStore(noopSubscribe, () => Boolean(getRecognition()), () => false);
}

export function useDictation(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string>();
  const recRef = useRef<Recognition | null>(null);
  const wantRef = useRef(false);
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  useEffect(
    () => () => {
      wantRef.current = false;
      recRef.current?.abort();
    },
    [],
  );

  const start = () => {
    const Ctor = getRecognition();
    if (!Ctor) return;
    setError(undefined);
    wantRef.current = true;

    const rec = new Ctor();
    rec.lang = "en-NG";
    // One phrase per session, restarted on end. More reliable on Android than continuous mode.
    rec.continuous = false;
    rec.interimResults = true;

    rec.onresult = (e) => {
      let final = "";
      let partial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript;
        else partial += r[0].transcript;
      }
      if (final.trim()) onFinalRef.current(final.trim());
      setInterim(partial);
    };
    rec.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") setTimeout(() => setError(undefined), 5000);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantRef.current = false;
        setError("Microphone is blocked. Allow it for this app in Chrome site settings.");
      } else if (e.error === "network") {
        wantRef.current = false;
        setError("Voice needs an internet connection.");
      }
      // "no-speech" and "aborted" are normal pauses; onend restarts.
    };
    rec.onend = () => {
      setInterim("");
      if (wantRef.current) {
        try {
          rec.start();
          return;
        } catch {
          wantRef.current = false;
        }
      }
      setListening(false);
    };

    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  const stop = () => {
    wantRef.current = false;
    recRef.current?.stop();
    setListening(false);
  };

  return { listening, interim, error, start, stop, toggle: () => (listening ? stop() : start()) };
}

/** Appends recognised speech to `value` via `onChange`. Render `interim` yourself if you want a live preview. */
export function MicButton({
  value,
  onChange,
  className = "",
  size = 18,
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  size?: number;
}) {
  const supported = useSpeechSupported();
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const { listening, interim, error, toggle } = useDictation((text) => {
    const cur = valueRef.current.trimEnd();
    const next = cur ? `${cur} ${text}` : text.charAt(0).toUpperCase() + text.slice(1);
    valueRef.current = next;
    onChange(next);
  });

  if (!supported) return null;

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        aria-label={listening ? "Stop voice input" : "Speak"}
        aria-pressed={listening}
        className={`relative inline-flex shrink-0 items-center justify-center rounded-xl transition ${
          listening ? "bg-accent text-white" : "text-muted hover:bg-surface-2 hover:text-fg"
        } ${className}`}
      >
        {listening && <span className="absolute inset-0 animate-ping rounded-xl bg-accent/40" />}
        {listening ? <Square size={size - 4} fill="currentColor" className="relative" /> : <Mic size={size} />}
      </button>
      <VoiceStatus listening={listening} interim={interim} error={error} />
    </>
  );
}

/** Small floating line above the bottom nav showing what's being heard. */
function VoiceStatus({ listening, interim, error }: { listening: boolean; interim: string; error?: string }) {
  if (!listening && !error) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 md:bottom-6">
      <div className="max-w-md rounded-full border border-line bg-surface px-4 py-2 text-sm shadow-float">
        {error ? (
          <span className="text-danger">{error}</span>
        ) : (
          <span className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
            <span className={interim ? "text-fg" : "text-muted"}>{interim || "Listening… tap stop when you're done"}</span>
          </span>
        )}
      </div>
    </div>
  );
}

/** Read text aloud with the browser's built-in voices. */
export function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim();
  if (!clean) return;
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = "en-GB";
  u.rate = 1.02;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
