"use client";

import { useState, useTransition } from "react";
import { Lock, Sparkles } from "lucide-react";
import { confirmPlan, generateDayPlan } from "@/app/actions/tasks";

export function GeneratePlanButton({ date, label = "Generate plan" }: { date: string; label?: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <button
        className="btn-ghost w-full"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await generateDayPlan(date);
            setError(res.error);
          })
        }
      >
        <Sparkles size={16} className={pending ? "animate-spin" : ""} />
        {pending ? "Thinking…" : label}
      </button>
      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
    </div>
  );
}

export function ConfirmPlanButton({ date }: { date: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button className="btn-primary w-full" disabled={pending} onClick={() => startTransition(() => confirmPlan(date))}>
      <Lock size={16} /> Lock in tomorrow&apos;s plan
    </button>
  );
}
