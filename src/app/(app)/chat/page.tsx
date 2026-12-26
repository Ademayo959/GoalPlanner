import { Suspense } from "react";
import { connection } from "next/server";
import { Skeleton } from "@/components/ui";
import { aiConfigured } from "@/lib/ai";
import { getProfile, getRecentChat } from "@/lib/data";
import { ChatView } from "./chat-view";

export default function ChatPage() {
  return (
    <Suspense fallback={<Skeleton rows={3} />}>
      <Chat />
    </Suspense>
  );
}

async function Chat() {
  await connection();
  const [messages, profile] = await Promise.all([getRecentChat(60), getProfile()]);
  return (
    <ChatView
      initial={messages.map((m) => ({ id: String(m.id), role: m.role, content: m.content }))}
      configured={aiConfigured()}
      name={profile.name.split(" ")[0]}
    />
  );
}
