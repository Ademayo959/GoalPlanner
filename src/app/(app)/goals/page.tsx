import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, Section, Skeleton } from "@/components/ui";
import { getGoals, getHabits } from "@/lib/data";
import { GoalsEditor, HabitsEditor } from "./editors";

export default function GoalsPage() {
  return (
    <>
      <PageHeader title="Goals" subtitle="Your big goals for the year and the things you do every day" />
      <Suspense fallback={<Skeleton />}>
        <Goals />
      </Suspense>
    </>
  );
}

async function Goals() {
  await connection();
  const [goals, habits] = await Promise.all([getGoals(), getHabits()]);
  return (
    <>
      <Section title="Big goals">
        <GoalsEditor goals={goals} />
      </Section>
      <Section title="Daily habits">
        <HabitsEditor habits={habits} goals={goals.map((g) => ({ id: g.id, title: g.title }))} />
      </Section>
    </>
  );
}
