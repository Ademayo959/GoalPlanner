import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, Skeleton } from "@/components/ui";
import { getGoals } from "@/lib/data";
import { getAllOpportunities } from "@/lib/opportunities";
import { db, rows } from "@/lib/supabase";
import type { Draft } from "@/lib/types";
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

  return <Studio record={record} drafts={drafts} />;
}
