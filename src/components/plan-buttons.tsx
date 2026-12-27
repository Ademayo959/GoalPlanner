"use client";

import { useState, useTransition } from "react";
import { Check, RotateCw } from "lucide-react";
import { confirmPlan, generateDayPlan } from "@/app/actions/tasks";

export function GeneratePlanButton({
  date,
  label = "Generate plan",
  primary = false,
  quiet = false,
}: {
  date: string;
  label?: string;
  primary?: boolean;
  /** Low-key text button, for use under a task list. */
  quiet?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <button
        className={
          quiet
            ? "flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm text-muted transition hover:bg-surface-2 hover:text-fg disabled:opacity-50"
            : `${primary ? "btn-primary" : "btn-ghost"} w-full`
        }
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await generateDayPlan(date);
            setError(res.error);
          })
        }
      >
        <RotateCw size={15} className={pending ? "animate-spin" : ""} />
        {pending ? "Planning…" : label}
      </button>
      {error && <p className="mt-2 text-center text-sm text-danger">{error}</p>}
    </div>
  );
}

export function ConfirmPlanButton({ date }: { date: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <button
        className="btn-primary w-full"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError((await confirmPlan(date)).error);
          })
        }
      >
        <Check size={16} /> Lock in tomorrow&apos;s plan
      </button>
      {error && <p className="mt-2 text-center text-sm text-danger">{error}</p>}
    </div>
  );
}
