import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowRight, CheckCircle2, Moon, Sunrise } from "lucide-react";
import { GeneratePlanButton } from "@/components/plan-buttons";
import { TaskList } from "@/components/task-list";
import { QuickChat, RecoveryToggle } from "@/components/today-tools";
import { PageHeader, ProgressBar, Skeleton } from "@/components/ui";
import { formatDate, TIMEZONE, todayStr } from "@/lib/dates";
import { getDay, getGoals, getProfile, getTasks } from "@/lib/data";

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

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: TIMEZONE }).format(new Date()),
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

async function Today() {
  await connection();
  const date = todayStr();
  const [day, tasks, goals, profile] = await Promise.all([getDay(date), getTasks(date), getGoals(), getProfile()]);
  const activeGoals = goals.filter((g) => g.status === "active");
  const done = tasks.filter((t) => t.done).length;
  const firstName = profile.name.split(" ")[0];
  const recovery = day?.day_mode === "recovery";
  const hasSuggestions = tasks.some((t) => t.source === "ai" && !t.done);

  return (
    <>
      <PageHeader title={`${greeting()}${firstName ? `, ${firstName}` : ""}`} subtitle={formatDate(date)} />

      <QuickChat name={firstName} />

      {recovery && <RecoveryToggle date={date} on />}

      {tasks.length > 0 && (
        <div className="mb-6">
          <div className="mb-2 flex items-baseline justify-between text-sm">
            <span className="text-muted">
              {done === tasks.length ? "All done. Well played." : `${tasks.length - done} left today`}
            </span>
            <span className="font-medium tabular-nums">
              {done}/{tasks.length}
            </span>
          </div>
          <ProgressBar value={done / tasks.length} />
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="card mb-6 py-8 text-center">
          <Sunrise size={22} className="mx-auto mb-3 text-accent" />
          <p className="mb-1 font-medium">No plan for today yet</p>
          <p className="mx-auto mb-5 max-w-xs text-sm text-muted">
            Your coach will add your habits and a few tasks shaped around your big goals.
          </p>
          <div className="mx-auto max-w-xs">
            <GeneratePlanButton date={date} label="Plan my day" primary />
          </div>
          <div className="mx-auto mt-2 max-w-xs">
            <RecoveryToggle date={date} on={false} />
          </div>
        </div>
      ) : (
        <div className="mb-6 space-y-2">
          <TaskList date={date} tasks={tasks} goals={activeGoals} showReasons />
          {!recovery && (
            <div className="grid gap-1 sm:grid-cols-2">
              <GeneratePlanButton
                date={date}
                label={hasSuggestions ? "Regenerate suggestions" : "Suggest more tasks"}
                quiet
              />
              {!day?.checked_in_at && <RecoveryToggle date={date} on={false} />}
            </div>
          )}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {day?.checked_in_at ? (
          <div className="card flex items-center gap-2.5 text-sm">
            <CheckCircle2 size={18} className="text-accent" /> Checked in for today
          </div>
        ) : (
          <Link href="/checkin" className="card flex items-center justify-between text-sm transition hover:bg-surface-2">
            <span className="flex items-center gap-2.5 font-medium">
              <Moon size={17} className="text-accent" /> Finish the day
            </span>
            <ArrowRight size={16} className="text-muted" />
          </Link>
        )}
        <Link href="/plan" className="card flex items-center justify-between text-sm transition hover:bg-surface-2">
          <span className="font-medium">Plan tomorrow</span>
          <ArrowRight size={16} className="text-muted" />
        </Link>
      </div>
    </>
  );
}
