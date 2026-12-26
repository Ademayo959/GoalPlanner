import { Suspense } from "react";
import { connection } from "next/server";
import { Skeleton } from "@/components/ui";
import { aiConfigured } from "@/lib/ai";
import { getRecentChat } from "@/lib/data";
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
  const messages = await getRecentChat(60);
  return (
    <ChatView
      initial={messages.map((m) => ({ id: String(m.id), role: m.role, content: m.content }))}
      configured={aiConfigured()}
    />
  );
}
