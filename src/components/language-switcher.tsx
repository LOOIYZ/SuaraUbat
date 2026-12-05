"use client";

import { useEffect, useRef, useState } from "react";
import { uiLanguageOptions, useUiLanguage } from "../lib/ui-i18n";
import { Icon } from "./icons";

export function LanguageSwitcher() {
  const { lang, setLang, t } = useUiLanguage();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const current = uiLanguageOptions.find((opt) => opt.key === lang) ?? uiLanguageOptions[0];

  return (
    <div className="lang-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className="header-pill"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t.header.switchLang}
        title={t.header.switchLang}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Icon name="globe" />
        <span>{current.short}</span>
      </button>

      {open && (
        <div className="lang-menu" role="menu" aria-label={t.header.switchLang}>
          {uiLanguageOptions.map((option) => {
            const active = option.key === lang;
            return (
              <button
                key={option.key}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                lang={option.locale}
                className="lang-menu-item"
                data-active={active}
                onClick={() => {
                  setLang(option.key);
                  setOpen(false);
                }}
              >
                <span>{option.label}</span>
                {active && <Icon name="check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AppFooter() {
  const { t } = useUiLanguage();
  return (
    <footer className="app-footer">
      <p lang={t.locale}>{t.footer}</p>
    </footer>
  );
}
