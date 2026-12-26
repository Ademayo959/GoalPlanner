"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarCheck, MessageCircle, Target, User } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Today", icon: CalendarCheck, match: ["/", "/checkin", "/plan"] },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/progress", label: "Progress", icon: BarChart3 },
  { href: "/chat", label: "Chat", icon: MessageCircle },
  { href: "/me", label: "Me", icon: User },
];

function useActive() {
  const pathname = usePathname();
  return (item: (typeof ITEMS)[number]) =>
    item.match ? item.match.includes(pathname) : pathname.startsWith(item.href);
}

/** Bottom tab bar on phones. */
export function BottomNav() {
  const isActive = useActive();
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 backdrop-blur md:hidden">
      <ul className="mx-auto flex max-w-md">
        {ITEMS.map((item) => {
          const active = isActive(item);
          const Icon = item.icon;
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${
                  active ? "text-accent" : "text-muted"
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.4 : 1.8} />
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
    <nav className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col gap-1 border-r border-line p-4 md:flex">
      <div className="mb-6 px-3 text-lg font-semibold">Goal Helper</div>
      {ITEMS.map((item) => {
        const active = isActive(item);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
              active ? "bg-surface-2 text-accent" : "text-muted hover:text-fg"
            }`}
          >
            <Icon size={18} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
