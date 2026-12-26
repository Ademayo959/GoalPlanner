import { Suspense } from "react";
import { connection } from "next/server";
import { LogOut } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { PageHeader, Section, Skeleton } from "@/components/ui";
import { TIMEZONE } from "@/lib/dates";
import { getMemories, getProfile } from "@/lib/data";
import { MemoryList, NotificationSettings, ProfileForm } from "./sections";

export default function MePage() {
  return (
    <>
      <PageHeader title="Me" subtitle="What your coach knows about you" />
      <Suspense fallback={<Skeleton />}>
        <Me />
      </Suspense>
    </>
  );
}

async function Me() {
  await connection();
  const [profile, memories] = await Promise.all([getProfile(), getMemories()]);
  return (
    <>
      <Section title="About me">
        <ProfileForm profile={profile} />
      </Section>
      <Section title="Memory">
        <MemoryList memories={memories.map((m) => ({ id: m.id, content: m.content, source: m.source }))} />
      </Section>
      <Section title="Notifications">
        <NotificationSettings vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} />
        <p className="mt-2 text-xs text-muted">Timezone: {TIMEZONE}</p>
      </Section>
      <form action={logout}>
        <button className="btn-ghost w-full">
          <LogOut size={16} /> Lock app
        </button>
      </form>
    </>
  );
}
