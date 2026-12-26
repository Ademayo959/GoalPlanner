import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, Section, Skeleton } from "@/components/ui";
import { todayStr } from "@/lib/dates";
import { getGoals, getHabits } from "@/lib/data";
import type { Goal, GoalHorizon } from "@/lib/types";
import { GoalsEditor, HabitsEditor } from "./editors";

export default function GoalsPage() {
  return (
    <>
      <PageHeader title="Goals" subtitle="God first, then your books, then rest. Everything else builds from there." />
      <Suspense fallback={<Skeleton />}>
        <Goals />
      </Suspense>
    </>
  );
}

async function Goals() {
  await connection();
  const [goals, habits] = await Promise.all([getGoals(), getHabits()]);
  const today = todayStr();
  // Active goals first, then paused, then done; within that, the saved priority order.
  const rank = { active: 0, paused: 1, done: 2 } as const;
  const of = (h: GoalHorizon) =>
    goals.filter((g) => (g.horizon ?? "year") === h).sort((a: Goal, b: Goal) => rank[a.status] - rank[b.status] || a.sort - b.sort);

  return (
    <>
      <Section title="Daily habits">
        <HabitsEditor habits={habits} goals={goals.map((g) => ({ id: g.id, title: g.title }))} />
      </Section>
      <Section title="Mid goals · 1–2 months, by priority">
        <GoalsEditor
          goals={of("mid")}
          horizon="mid"
          ranked
          today={today}
          emptyHint="Gigs, hackathons and short pushes go here. Use the arrows to set priority."
        />
      </Section>
      <Section title="4–5 month goals">
        <GoalsEditor goals={of("months")} horizon="months" ranked today={today} emptyHint="Nothing here yet." />
      </Section>
      <Section title="Big goals for the year">
        <GoalsEditor goals={of("year")} horizon="year" today={today} />
      </Section>
    </>
  );
}
