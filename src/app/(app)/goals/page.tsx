import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, Section, Skeleton } from "@/components/ui";
import { todayStr } from "@/lib/dates";
import { getGoals, getHabits } from "@/lib/data";
import { goalsInSection } from "@/lib/goal-order";
import type { GoalHorizon } from "@/lib/types";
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
  const of = (h: GoalHorizon) => goalsInSection(goals, h);

  return (
    <>
      <Section title="Daily habits">
        <HabitsEditor habits={habits} goals={goals.map((g) => ({ id: g.id, title: g.title }))} />
      </Section>
      <Section title="Projects · things you're building">
        <GoalsEditor
          goals={of("project")}
          horizon="project"
          ranked
          today={today}
          emptyHint="Add a project and your coach will break it into small build steps on your free days."
        />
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
