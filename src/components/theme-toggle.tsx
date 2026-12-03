"use client";

import { useLayoutEffect, useState } from "react";
import { Icon } from "./icons";

export const THEME_KEY = "suaraubat:theme";
type Theme = "light" | "dark";

export const themeScript = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

function effectiveTheme(): Theme {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "light" || attr === "dark") return attr;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  // Re-apply the stored theme after React's dev remount clears <html> attributes.
  useLayoutEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored === "light" || stored === "dark") {
        document.documentElement.setAttribute("data-theme", stored);
      }
    } catch {
      // Storage blocked: follow the system preference.
    }
    setTheme(effectiveTheme());

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setTheme(effectiveTheme());
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  function toggle() {
    const next: Theme = effectiveTheme() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Not persisted; still applied for this visit.
    }
    setTheme(next);
  }

  const label = theme === "dark" ? "Tukar ke mod cerah · Switch to light mode" : "Tukar ke mod gelap · Switch to dark mode";

  return (
    <button type="button" className="icon-button" onClick={toggle} aria-label={label} title={label}>
      <Icon name={theme === "dark" ? "sun" : "moon"} />
    </button>
  );
}
