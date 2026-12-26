import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowRight, CheckCircle2, Moon } from "lucide-react";
import { GeneratePlanButton } from "@/components/plan-buttons";
import { TaskList } from "@/components/task-list";
import { PageHeader, ProgressBar, Skeleton } from "@/components/ui";
import { formatDate, todayStr } from "@/lib/dates";
import { getDay, getGoals, getTasks } from "@/lib/data";

export default function TodayPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader title="Today" />
          <Skeleton />
        </>
      }
    >
      <Today />
    </Suspense>
  );
}

async function Today() {
  await connection();
  const date = todayStr();
  const [day, tasks, goals] = await Promise.all([getDay(date), getTasks(date), getGoals()]);
  const activeGoals = goals.filter((g) => g.status === "active");
  const done = tasks.filter((t) => t.done).length;

  return (
    <>
      <PageHeader title="Today" subtitle={formatDate(date)} />

      {tasks.length > 0 && (
        <div className="card mb-4">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-sm text-muted">Progress</span>
            <span className="text-sm font-medium">
              {done} / {tasks.length}
            </span>
          </div>
          <ProgressBar value={done / tasks.length} />
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="card mb-4 space-y-3 text-center">
          <p className="text-sm text-muted">No plan for today yet.</p>
          <GeneratePlanButton date={date} label="Plan my day" />
        </div>
      ) : (
        <div className="mb-6">
          <TaskList date={date} tasks={tasks} goals={activeGoals} showReasons />
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {day?.checked_in_at ? (
          <div className="card flex items-center gap-2 text-sm text-accent">
            <CheckCircle2 size={18} /> Checked in for today
          </div>
        ) : (
          <Link href="/checkin" className="card flex items-center justify-between text-sm hover:bg-surface-2">
            <span className="flex items-center gap-2">
              <Moon size={18} className="text-accent" /> Finish the day
            </span>
            <ArrowRight size={16} className="text-muted" />
          </Link>
        )}
        <Link href="/plan" className="card flex items-center justify-between text-sm hover:bg-surface-2">
          <span>Plan tomorrow</span>
          <ArrowRight size={16} className="text-muted" />
        </Link>
      </div>
    </>
  );
}
