"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useUiLanguage } from "../lib/ui-i18n";
import { Icon, type IconName } from "./icons";

const OPEN_TUTORIAL_EVENT = "suaraubat:open-tutorial";
const PENDING_TUTORIAL_KEY = "suaraubat:tutorial-pending";

type TourPage = "scan" | "today";

const SEEN_KEYS: Record<TourPage, string> = {
  scan: "suaraubat:tutorial-seen:v1",
  today: "suaraubat:tutorial-today-seen:v1",
};

type TourStepConfig = {
  selector: string;
  icon: IconName;
  placement: "below" | "above";
  copyIndex: number;
};

const tourCatalog: Record<TourPage, readonly TourStepConfig[]> = {
  scan: [
    { selector: '[data-tour="scan-btn"]', icon: "camera", placement: "below", copyIndex: 0 },
    { selector: '[data-tour="sample-card"]', icon: "scan", placement: "above", copyIndex: 1 },
    { selector: '[data-tour="my-meds-tab"]', icon: "calendar", placement: "above", copyIndex: 2 },
  ],
  today: [
    { selector: '[data-tour="alarm-shortcut"]', icon: "bell", placement: "below", copyIndex: 0 },
    { selector: '[data-tour="taken-btn"]', icon: "check", placement: "above", copyIndex: 1 },
    { selector: '[data-tour="add-medicine-btn"]', icon: "plus", placement: "above", copyIndex: 2 },
    { selector: '[data-tour="sample-schedule-btn"]', icon: "calendar", placement: "above", copyIndex: 3 },
  ],
};

function getTourPage(pathname: string): TourPage | null {
  if (pathname === "/") return "scan";
  if (pathname === "/today") return "today";
  return null;
}

type SpotlightRect = { top: number; left: number; width: number; height: number };

function markSeen(page: TourPage): void {
  try {
    window.localStorage.setItem(SEEN_KEYS[page], "1");
  } catch {
    // Storage blocked: tutorial still closes for this session.
  }
}

function hasSeenTutorial(page: TourPage): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEYS[page]) === "1";
  } catch {
    return false;
  }
}

export function TutorialButton() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useUiLanguage();

  function openTutorial() {
    if (getTourPage(pathname)) {
      window.dispatchEvent(new Event(OPEN_TUTORIAL_EVENT));
    } else {
      try {
        window.sessionStorage.setItem(PENDING_TUTORIAL_KEY, "1");
      } catch {
        // Fallback: navigate to today anyway.
      }
      router.push("/today");
    }
  }

  return (
    <button
      type="button"
      className="icon-button"
      onClick={openTutorial}
      aria-label={`${t.header.tutorial} · New User Tutorial`}
      title={t.header.tutorial}
    >
      <Icon name="help" />
    </button>
  );
}

export function OnboardingTutorial() {
  const pathname = usePathname();
  const tourPage = getTourPage(pathname);
  const { t } = useUiLanguage();
  const [open, setOpen] = useState(false);
  const [activeSteps, setActiveSteps] = useState<TourStepConfig[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);

  const startTour = useCallback((page: TourPage) => {
    const candidates = tourCatalog[page];
    const available = candidates.filter((item) => Boolean(document.querySelector(item.selector)));
    const resolved = available.length > 0 ? available : [...candidates];
    setActiveSteps(resolved);
    setStepIndex(0);
    setOpen(true);
  }, []);

  const closeTour = useCallback(() => {
    if (tourPage) markSeen(tourPage);
    setOpen(false);
    setRect(null);
  }, [tourPage]);

  useEffect(() => {
    setOpen(false);
    setRect(null);
    if (!tourPage) return;

    let pendingReplay = false;
    try {
      if (window.sessionStorage.getItem(PENDING_TUTORIAL_KEY) === "1") {
        window.sessionStorage.removeItem(PENDING_TUTORIAL_KEY);
        pendingReplay = true;
      }
    } catch {
      // Ignore sessionStorage errors.
    }

    if (pendingReplay) {
      const timer = window.setTimeout(() => startTour(tourPage), 220);
      return () => window.clearTimeout(timer);
    }

    if (!hasSeenTutorial(tourPage)) {
      const timer = window.setTimeout(() => startTour(tourPage), 420);
      return () => window.clearTimeout(timer);
    }
  }, [tourPage, startTour]);

  useEffect(() => {
    if (!tourPage) return;
    const onOpen = () => startTour(tourPage);
    window.addEventListener(OPEN_TUTORIAL_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TUTORIAL_EVENT, onOpen);
  }, [tourPage, startTour]);

  const step = activeSteps[stepIndex];

  const measure = useCallback(() => {
    if (!open || !step) return;
    const target = document.querySelector<HTMLElement>(step.selector);
    if (!target) {
      setRect(null);
      return;
    }
    const box = target.getBoundingClientRect();
    const pad = 8;
    setRect({
      top: Math.max(8, box.top - pad),
      left: Math.max(8, box.left - pad),
      width: Math.min(window.innerWidth - 16, box.width + pad * 2),
      height: box.height + pad * 2,
    });
  }, [open, step]);

  useEffect(() => {
    if (!open || !step) return;
    const target = document.querySelector<HTMLElement>(step.selector);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    measure();
    const t1 = window.setTimeout(measure, 150);
    const t2 = window.setTimeout(measure, 420);
    const vv = window.visualViewport;
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("scrollend", measure, { passive: true });
    vv?.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("scrollend", measure);
      vv?.removeEventListener("resize", measure);
    };
  }, [open, step, measure]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeTour();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeTour]);

  if (!open || !step || !tourPage) return null;

  const stepCopy = t.tour[tourPage][step.copyIndex];
  const isLast = stepIndex === activeSteps.length - 1;
  const viewportHeight =
    typeof window !== "undefined" ? (window.visualViewport?.height ?? window.innerHeight) : 800;

  let tooltipStyle: React.CSSProperties = { top: "50%", transform: "translate(-50%, -50%)" };
  if (rect) {
    const spaceBelow = viewportHeight - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const placeBelow = step.placement === "below" ? spaceBelow >= 230 : spaceAbove < 230 && spaceBelow > spaceAbove;
    tooltipStyle = placeBelow
      ? { top: Math.max(12, Math.min(viewportHeight - 230, rect.top + rect.height + 12)) }
      : { bottom: Math.max(12, Math.min(viewportHeight - 230, viewportHeight - rect.top + 12)) };
  }

  return (
    <div
      className="tour-layer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      aria-describedby="tour-desc"
    >
      <div className="tour-backdrop" onClick={closeTour} aria-hidden="true" />

      {rect ? (
        <div
          className="tour-spotlight"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
          aria-hidden="true"
        />
      ) : (
        <div className="tour-scrim-fallback" aria-hidden="true" />
      )}

      <div className="tour-card" style={tooltipStyle} lang={t.locale}>
        <div className="tour-card-head">
          <span className="tour-icon-badge" aria-hidden="true">
            <Icon name={step.icon} />
          </span>
          <div className="tour-title-wrap">
            <p className="eyebrow">
              {t.tour.stepLabel} · {stepIndex + 1} / {activeSteps.length}
            </p>
            <h2 id="tour-title" className="display">
              {stepCopy.title}
            </h2>
          </div>
          <button
            type="button"
            className="icon-button tour-close"
            onClick={closeTour}
            aria-label={t.scan.close}
          >
            <Icon name="x" />
          </button>
        </div>

        <div id="tour-desc" className="tour-body">
          <p>{stepCopy.body}</p>
        </div>

        <div className="tour-dots" aria-hidden="true">
          {activeSteps.map((_, idx) => (
            <span key={idx} className="tour-dot" data-active={idx === stepIndex} />
          ))}
        </div>

        <div className="tour-actions">
          <button type="button" className="btn btn-ghost" onClick={closeTour}>
            {t.tour.skip}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (isLast) closeTour();
              else setStepIndex((prev) => prev + 1);
            }}
          >
            <span>{isLast ? t.tour.done : t.tour.next}</span>
            <Icon name={isLast ? "check" : "chevron"} />
          </button>
        </div>
      </div>
    </div>
  );
}
