"use client";

import { useState, useTransition } from "react";
import { Check, RotateCw } from "lucide-react";
import { confirmPlan, generateDayPlan } from "@/app/actions/tasks";

export function GeneratePlanButton({
  date,
  label = "Generate plan",
  primary = false,
}: {
  date: string;
  label?: string;
  primary?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <button
        className={`${primary ? "btn-primary" : "btn-ghost"} w-full`}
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
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

export function ConfirmPlanButton({ date }: { date: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button className="btn-primary w-full" disabled={pending} onClick={() => startTransition(() => confirmPlan(date))}>
      <Check size={16} /> Lock in tomorrow&apos;s plan
    </button>
  );
}
