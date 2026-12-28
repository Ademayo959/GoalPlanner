import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, ProgressBar, Section, Skeleton } from "@/components/ui";
import { addDays, todayStr, weekday } from "@/lib/dates";
import { getAllOpportunities } from "@/lib/opportunities";
import { applicationsThisWeek, APPLICATIONS_PER_WEEK } from "@/lib/plan";
import { FindMoreButton, NextUp, OpportunityRow } from "./parts";

export default function OpportunitiesPage() {
  return (
    <>
      <PageHeader title="Apply" subtitle="More doing, less talking. Don't rule yourself out; let them decide." />
      <Suspense fallback={<Skeleton rows={3} />}>
        <Opportunities />
      </Suspense>
    </>
  );
}

/** Next Monday or Friday (free days), or today if it is one. */
function nextFreeDay(today: string) {
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    if ([1, 5].includes(weekday(d))) return d;
  }
  return today;
}

async function Opportunities() {
  await connection();
  const today = todayStr();
  const [all, week] = await Promise.all([getAllOpportunities(), applicationsThisWeek(today)]);

  const queue = all
    .filter((o) => o.status === "new" && (!o.snoozed_until || o.snoozed_until <= today) && (!o.deadline || o.deadline >= today))
    // Nearest deadline first, then newest.
    .sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || b.created_at.localeCompare(a.created_at));
  const scheduled = all.filter((o) => o.status === "scheduled");
  const applied = all.filter((o) => o.status === "applied");

  return (
    <>
      <div className="card mb-6">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <span className="font-medium">This week</span>
          <span className="tabular-nums text-muted">
            {week.done}/{APPLICATIONS_PER_WEEK} applications done
          </span>
        </div>
        <ProgressBar value={Math.min(1, week.done / APPLICATIONS_PER_WEEK)} />
        <p className="mt-2 text-xs text-muted">
          {week.done > APPLICATIONS_PER_WEEK
            ? `${week.done - APPLICATIONS_PER_WEEK} more than your target. That's how doors open.`
            : week.done === APPLICATIONS_PER_WEEK
            ? "Target hit. Anything extra is a bonus."
            : week.planned >= APPLICATIONS_PER_WEEK
              ? "Both are on your plan. Show up for the blocks."
              : `Schedule ${APPLICATIONS_PER_WEEK - week.planned} more. Your coach also adds application blocks to free days.`}
        </p>
      </div>

      <Section title="Up next">
        {queue.length ? (
          <NextUp opportunity={queue[0]} remaining={queue.length - 1} defaultDate={nextFreeDay(today)} today={today} />
        ) : (
          <div className="card py-6 text-center text-sm text-muted">
            <p className="mb-4">Nothing in the queue. Search for fresh opportunities.</p>
          </div>
        )}
        <div className="mt-2">
          <FindMoreButton />
        </div>
      </Section>

      {scheduled.length > 0 && (
        <Section title="Scheduled">
          <div className="space-y-2">
            {scheduled.map((o) => (
              <OpportunityRow key={o.id} opportunity={o} />
            ))}
          </div>
        </Section>
      )}

      {applied.length > 0 && (
        <Section title={`Applied · ${applied.length}`}>
          <div className="space-y-2">
            {applied.slice(0, 20).map((o) => (
              <OpportunityRow key={o.id} opportunity={o} />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
