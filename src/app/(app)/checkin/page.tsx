import { Suspense } from "react";
import { connection } from "next/server";
import { TaskList } from "@/components/task-list";
import { PageHeader, Section, Skeleton } from "@/components/ui";
import { formatDate, todayStr } from "@/lib/dates";
import { getDay, getGoals, getTasks } from "@/lib/data";
import { CheckInForm } from "./checkin-form";
import { DayLog } from "./day-log";

export default function CheckInPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader title="Check in" />
          <Skeleton />
        </>
      }
    >
      <CheckIn />
    </Suspense>
  );
}

async function CheckIn() {
  await connection();
  const date = todayStr();
  const [day, tasks, goals] = await Promise.all([getDay(date), getTasks(date), getGoals()]);

  return (
    <>
      <PageHeader title="Check in" subtitle={`Step 1 of 2 · ${formatDate(date)}`} />
      <Section title="Tell your coach what you did">
        <DayLog date={date} />
      </Section>
      <Section title="Or tick things off">
        <TaskList date={date} tasks={tasks} goals={goals.filter((g) => g.status === "active")} />
      </Section>
      <CheckInForm date={date} initialNote={day?.note ?? ""} />
    </>
  );
}
