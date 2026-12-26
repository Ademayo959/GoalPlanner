"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { Bell, BellOff, Plus, Trash2 } from "lucide-react";
import {
  addMemory,
  deleteMemory,
  removePushSubscription,
  savePushSubscription,
  saveProfile,
  sendTestPush,
} from "@/app/actions/me";
import type { Profile } from "@/lib/types";

export function ProfileForm({ profile }: { profile: Profile }) {
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="card space-y-3"
      action={(fd) =>
        startTransition(async () => {
          await saveProfile(fd);
          setSaved(true);
          setTimeout(() => setSaved(false), 2000);
        })
      }
    >
      <label className="block">
        <span className="label">Name</span>
        <input name="name" className="input" defaultValue={profile.name} />
      </label>
      <label className="block">
        <span className="label">Who I am, what I&apos;ve done, how I work</span>
        <textarea
          name="about"
          className="input min-h-48"
          defaultValue={profile.about}
          placeholder="Your background, job, routine, what you've achieved, what usually gets in your way…"
        />
      </label>
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Saving…" : saved ? "Saved" : "Save"}
      </button>
    </form>
  );
}

type MemoryItem = { id: string; content: string; source: "chat" | "manual" };

export function MemoryList({ memories }: { memories: MemoryItem[] }) {
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">
        Facts your coach saved from chat, plus any you add. Delete anything that&apos;s wrong or out of date.
      </p>
      {memories.map((m) => (
        <div key={m.id} className="card flex items-start gap-3 py-3">
          <p className="flex-1 text-sm">{m.content}</p>
          <button
            onClick={() => startTransition(() => deleteMemory(m.id))}
            className="p-1 text-muted hover:text-red-400"
            aria-label="Delete memory"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            await addMemory(text);
            setText("");
          });
        }}
      >
        <input
          className="input"
          placeholder="e.g. I work night shifts on Fridays"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn-ghost px-3" disabled={pending || !text.trim()} aria-label="Add memory">
          <Plus size={18} />
        </button>
      </form>
    </div>
  );
}

const noopSubscribe = () => () => {};

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function NotificationSettings({ vapidKey }: { vapidKey: string }) {
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => "serviceWorker" in navigator && "PushManager" in window,
    () => null,
  );
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [status, setStatus] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (supported) navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then(setSub);
  }, [supported]);

  if (supported === null) return <div className="card h-16 animate-pulse" />;
  if (!supported) {
    return <div className="card text-sm text-muted">This browser doesn&apos;t support notifications. Install the app from Chrome first.</div>;
  }
  if (!vapidKey) {
    return <div className="card text-sm text-muted">Push keys aren&apos;t configured on the server yet.</div>;
  }

  const enable = () =>
    startTransition(async () => {
      setStatus(undefined);
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("Permission denied. Enable notifications for this app in Android settings.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const s = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      await savePushSubscription(JSON.parse(JSON.stringify(s)));
      setSub(s);
      setStatus("Notifications on.");
    });

  const disable = () =>
    startTransition(async () => {
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setSub(null);
      setStatus("Notifications off.");
    });

  const test = () =>
    startTransition(async () => {
      const { sent } = await sendTestPush();
      setStatus(sent ? "Test sent." : "No devices subscribed.");
    });

  return (
    <div className="card space-y-3">
      <p className="text-sm">
        {sub ? "You'll get a check-in reminder every evening." : "Get a reminder every evening to check in and plan tomorrow."}
      </p>
      <div className="flex gap-2">
        {sub ? (
          <>
            <button className="btn-ghost flex-1" onClick={test} disabled={pending}>
              <Bell size={16} /> Send test
            </button>
            <button className="btn-ghost" onClick={disable} disabled={pending}>
              <BellOff size={16} /> Turn off
            </button>
          </>
        ) : (
          <button className="btn-primary w-full" onClick={enable} disabled={pending}>
            <Bell size={16} /> Turn on notifications
          </button>
        )}
      </div>
      {status && <p className="text-xs text-muted">{status}</p>}
    </div>
  );
}
