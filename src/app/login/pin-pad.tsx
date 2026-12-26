"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { login, type LoginState } from "@/app/actions/auth";

export function PinPad() {
  const [pin, setPin] = useState("");
  const [state, action, pending] = useActionState<LoginState, FormData>(async (prev, fd) => {
    const res = await login(prev, fd);
    if (res.error) setPin(""); // clear after a failed attempt
    return res;
  }, {});
  const formRef = useRef<HTMLFormElement>(null);

  // Submit automatically on the 4th digit.
  useEffect(() => {
    if (pin.length === 4) formRef.current?.requestSubmit();
  }, [pin]);

  // Physical keyboard support on desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 4 ? p + e.key : p));
      if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const press = (d: string) => !pending && setPin((p) => (p.length < 4 ? p + d : p));

  return (
    <form ref={formRef} action={action} className="flex flex-col items-center">
      <input type="hidden" name="pin" value={pin} />
      <div className="mb-3 flex gap-4">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`h-4 w-4 rounded-full border-2 transition ${
              i < pin.length ? "border-accent bg-accent" : "border-line"
            }`}
          />
        ))}
      </div>
      <p className="mb-8 h-5 text-sm text-red-400" aria-live="polite">
        {pending ? <span className="text-muted">Checking…</span> : state.error}
      </p>
      <div className="grid grid-cols-3 gap-4">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <Key key={d} onClick={() => press(d)}>
            {d}
          </Key>
        ))}
        <span />
        <Key onClick={() => press("0")}>0</Key>
        <Key onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Delete">
          <Delete size={22} />
        </Key>
      </div>
    </form>
  );
}

function Key(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="flex h-18 w-18 items-center justify-center rounded-full bg-surface-2 text-2xl font-medium transition active:bg-line"
    />
  );
}
