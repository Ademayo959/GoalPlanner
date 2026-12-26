import { Suspense } from "react";
import { connection } from "next/server";
import { CheckCircle2 } from "lucide-react";
import { ConfirmPlanButton, GeneratePlanButton } from "@/components/plan-buttons";
import { TaskList } from "@/components/task-list";
import { PageHeader, Skeleton } from "@/components/ui";
import { addDays, formatDate, todayStr } from "@/lib/dates";
import { getDay, getGoals, getTasks } from "@/lib/data";

export default function PlanPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader title="Tomorrow" />
          <Skeleton />
        </>
      }
    >
      <Plan />
    </Suspense>
  );
}

async function Plan() {
  await connection();
  const date = addDays(todayStr(), 1);
  const [day, tasks, goals] = await Promise.all([getDay(date), getTasks(date), getGoals()]);
  const confirmed = day?.plan_status === "confirmed";

  return (
    <>
      <PageHeader title="Tomorrow" subtitle={formatDate(date)} />
      <p className="mb-4 text-sm text-muted">
        Keep what you want, delete what you don&apos;t, and add anything missing.
      </p>

      {tasks.length === 0 ? (
        <div className="card mb-4 space-y-3 text-center">
          <p className="text-sm text-muted">No plan drafted yet.</p>
          <GeneratePlanButton date={date} label="Draft tomorrow's plan" />
        </div>
      ) : (
        <div className="mb-4">
          <TaskList date={date} tasks={tasks} goals={goals.filter((g) => g.status === "active")} checkable={false} showReasons />
        </div>
      )}

      {tasks.length > 0 && (
        <div className="space-y-2">
          <GeneratePlanButton date={date} label="Get new suggestions" />
          {confirmed ? (
            <div className="card flex items-center justify-center gap-2 text-sm text-accent">
              <CheckCircle2 size={18} /> Plan locked in. You can still edit it.
            </div>
          ) : (
            <ConfirmPlanButton date={date} />
          )}
        </div>
      )}
    </>
  );
}
