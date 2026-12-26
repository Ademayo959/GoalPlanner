import { Suspense } from "react";
import { connection } from "next/server";
import { Flame, Trophy } from "lucide-react";
import { Notice, PageHeader, ProgressBar, Section, Skeleton } from "@/components/ui";
import { addDays, formatDate, todayStr } from "@/lib/dates";
import { getGoals, getHabits, getTasksBetween } from "@/lib/data";
import { average, bestStreak, currentStreak, dailyStats, goalStats, habitStats, HIT_THRESHOLD } from "@/lib/stats";
import { DailyChart, YearHeatmap } from "./charts";

export default function ProgressPage() {
  return (
    <>
      <PageHeader title="Progress" />
      <Suspense fallback={<Skeleton rows={5} />}>
        <Progress />
      </Suspense>
    </>
  );
}

async function Progress() {
  await connection();
  const today = todayStr();
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const from30 = addDays(today, -29);
  const from = from30 < yearStart ? from30 : yearStart;

  const [tasks, goals, habits] = await Promise.all([getTasksBetween(from, today), getGoals(), getHabits()]);

  if (!tasks.length) {
    return <Notice>No history yet. Your charts will appear after your first day of tasks.</Notice>;
  }

  const year = dailyStats(tasks.filter((t) => t.date >= yearStart), yearStart, today);
  const last30 = dailyStats(tasks, from30, today);
  const last7 = last30.slice(-7);
  const tasks30 = tasks.filter((t) => t.date >= from30);
  const tasksYear = tasks.filter((t) => t.date >= yearStart);
  const heat = dailyStats(tasksYear, yearStart, `${today.slice(0, 4)}-12-31`).map((d) => ({
    date: d.date,
    pct: d.pct,
    total: d.total,
    future: d.date > today,
  }));

  const pct = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <>
      <div className="mb-8 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Current streak" value={`${currentStreak(year)} days`} icon={<Flame size={16} className="text-accent" />} />
        <Stat label="Best streak" value={`${bestStreak(year)} days`} icon={<Trophy size={16} className="text-muted" />} />
        <Stat label="Last 7 days" value={pct(average(last7))} />
        <Stat label="Last 30 days" value={pct(average(last30))} />
      </div>

      <Section title="Last 30 days">
        <div className="card">
          <DailyChart data={last30.map((d) => ({ date: d.date, pct: Math.round(d.pct * 100), total: d.total, done: d.done }))} threshold={HIT_THRESHOLD * 100} />
          <p className="mt-2 text-xs text-muted">
            Bars show the share of each day&apos;s tasks you finished. Highlighted bars hit {pct(HIT_THRESHOLD)} or more.
          </p>
        </div>
      </Section>

      <Section title={`Your ${today.slice(0, 4)}`}>
        <div className="card overflow-x-auto">
          <YearHeatmap days={heat} />
        </div>
      </Section>

      <Section title="Big goals this year">
        <div className="space-y-2">
          {goalStats(goals, tasksYear).map((g) => (
            <div key={g.id} className="card">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{g.title}</span>
                <span className="shrink-0 text-sm text-muted">
                  {g.done} / {g.total}
                </span>
              </div>
              <ProgressBar value={g.total ? g.done / g.total : 0} />
              <p className="mt-1.5 text-xs text-muted">
                {g.lastDone ? `Last worked on ${formatDate(g.lastDone, { weekday: "short", month: "short" })}` : "Not worked on yet"}
              </p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Habits, last 30 days">
        <div className="card space-y-3">
          {habitStats(habits, tasks30).map((h) => (
            <div key={h.id}>
              <div className="mb-1 flex justify-between text-sm">
                <span>{h.title}</span>
                <span className="text-muted">
                  {h.done} / {h.total}
                </span>
              </div>
              <ProgressBar value={h.total ? h.done / h.total : 0} />
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

function Stat({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="card">
      <div className="flex items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight">{value}</div>
    </div>
  );
}
