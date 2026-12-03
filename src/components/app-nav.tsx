"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const tabs: ReadonlyArray<{ href: string; ms: string; en: string; icon: IconName }> = [
  { href: "/", ms: "Imbas", en: "Scan", icon: "scan" },
  { href: "/today", ms: "Hari Ini", en: "Today", icon: "calendar" },
  { href: "/reminders", ms: "Peringatan", en: "Reminders", icon: "bell" },
];

export function AppNav() {
  const pathname = usePathname();

  return (
    <nav className="tab-bar" aria-label="Utama · Main">
      {tabs.map((tab) => {
        const active = tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className="tab"
            aria-current={active ? "page" : undefined}
          >
            <Icon name={tab.icon} />
            <span lang="ms">{tab.ms}</span>
            <span className="sr-only"> · {tab.en}</span>
          </Link>
        );
      })}
    </nav>
  );
}
