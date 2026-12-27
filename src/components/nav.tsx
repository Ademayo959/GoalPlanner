"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Briefcase, CalendarCheck, MessageCircle, PenLine, Target, User } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Today", icon: CalendarCheck, match: ["/", "/checkin", "/plan"] },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/opportunities", label: "Apply", icon: Briefcase },
  { href: "/linkedin", label: "Post", icon: PenLine },
  { href: "/progress", label: "Progress", icon: BarChart3 },
  { href: "/chat", label: "Coach", icon: MessageCircle },
  // On phones, Me is the icon at the top of Today instead of a tab.
  { href: "/me", label: "Me", icon: User, desktopOnly: true },
] as { href: string; label: string; icon: typeof Target; match?: string[]; desktopOnly?: boolean }[];

function useActive() {
  const pathname = usePathname();
  return (item: (typeof ITEMS)[number]) =>
    item.match ? item.match.includes(pathname) : pathname.startsWith(item.href);
}

/** Floating tab bar on phones. */
export function BottomNav() {
  const isActive = useActive();
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 px-3 pb-2 md:hidden">
      <ul className="mx-auto flex max-w-md rounded-2xl border border-line bg-surface/90 p-1 shadow-float backdrop-blur-xl">
        {ITEMS.filter((item) => !item.desktopOnly).map((item) => {
          const active = isActive(item);
          const Icon = item.icon;
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-2 text-[10.5px] font-medium transition ${
                  active ? "bg-surface-2 text-fg" : "text-muted"
                }`}
              >
                <Icon size={20} strokeWidth={active ? 2.2 : 1.7} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Sidebar on desktop. */
export function SideNav() {
  const isActive = useActive();
  return (
    <nav className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-0.5 border-r border-line px-3 py-6 md:flex">
      <div className="mb-6 flex items-center gap-2 px-3">
        <span className="h-2.5 w-2.5 rounded-full bg-accent" />
        <span className="text-[15px] font-semibold tracking-tight">Goal Helper</span>
      </div>
      {ITEMS.map((item) => {
        const active = isActive(item);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
              active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2/60 hover:text-fg"
            }`}
          >
            <Icon size={17} strokeWidth={active ? 2.2 : 1.8} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
