import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, Skeleton } from "@/components/ui";
import { getGoals } from "@/lib/data";
import { getAllOpportunities } from "@/lib/opportunities";
import { db, rows } from "@/lib/supabase";
import type { Draft } from "@/lib/types";
import { todayStr, weekStart, zonedTime } from "@/lib/dates";
import { Studio } from "./studio";

export default function LinkedInPage() {
  return (
    <>
      <PageHeader title="Post" subtitle="Share what you did. Draft it here, make it yours, post it on LinkedIn." />
      <Suspense fallback={<Skeleton rows={3} />}>
        <LinkedIn />
      </Suspense>
    </>
  );
}

async function LinkedIn() {
  await connection();
  const [goals, opps, drafts] = await Promise.all([
    getGoals(),
    getAllOpportunities(),
    db()
      .from("drafts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20)
      .then((r) => (r.error ? [] : rows<Draft>(r))),
  ]);

  // Things worth posting about: finished projects and goals, applications sent.
  const record = [
    ...goals
      .filter((g) => g.status === "done" || g.horizon === "project")
      .map((g) => ({
        id: `goal:${g.id}`,
        label: `${g.horizon === "project" ? "Project" : "Goal"}${g.status === "done" ? " (done)" : ""}: ${g.title}`,
        text: `${g.title}. ${g.target} ${g.description}`.trim(),
      })),
    ...opps
      .filter((o) => o.status === "applied")
      .map((o) => ({ id: `opp:${o.id}`, label: `Applied: ${o.title}`, text: `${o.title}. ${o.summary}` })),
  ];

  // Posting stats, counted from "Mark as posted".
  const today = todayStr();
  const weekFrom = zonedTime(weekStart(today), "00:00").getTime();
  const monthFrom = zonedTime(`${today.slice(0, 7)}-01`, "00:00").getTime();
  const posted = await db()
    .from("drafts")
    .select("kind, shared_at")
    .eq("status", "shared")
    .then((r) => (r.error ? [] : rows<{ kind: string; shared_at: string }>(r)));
  const at = (d: { shared_at: string }) => Date.parse(d.shared_at);
  const posts = posted.filter((d) => d.kind === "post");
  const stats = {
    week: posts.filter((d) => at(d) >= weekFrom).length,
    month: posts.filter((d) => at(d) >= monthFrom).length,
    total: posts.length,
    connectWeek: posted.filter((d) => d.kind === "connect" && at(d) >= weekFrom).length,
  };

  return <Studio record={record} drafts={drafts} stats={stats} />;
}
