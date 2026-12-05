"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUiLanguage } from "../lib/ui-i18n";
import { Icon, type IconName } from "./icons";

export function AppNav() {
  const pathname = usePathname();
  const { t } = useUiLanguage();

  const tabs: ReadonlyArray<{ href: string; label: string; icon: IconName }> = [
    { href: "/", label: t.nav.scan, icon: "scan" },
    { href: "/today", label: t.nav.myMeds, icon: "calendar" },
  ];

  return (
    <nav className="tab-bar" aria-label="Main navigation">
      {tabs.map((tab) => {
        const active =
          tab.href === "/"
            ? pathname === "/"
            : pathname.startsWith("/today") || pathname.startsWith("/reminders");
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className="tab"
            data-tour={tab.href === "/today" ? "my-meds-tab" : undefined}
            aria-current={active ? "page" : undefined}
          >
            <Icon name={tab.icon} />
            <span lang={t.locale}>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
