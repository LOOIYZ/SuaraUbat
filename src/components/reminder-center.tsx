"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AlarmSlot, DueReminderPayload } from "../lib/alarm-types";
import { isAudioUnlocked, playChime, unlockAudio } from "../lib/chime";
import { api } from "../lib/client-api";
import { formatClock, malaysiaToday } from "../lib/dose-format";
import { useUiLanguage } from "../lib/ui-i18n";
import {
  dismiss,
  getVoiceLanguage,
  isDismissed,
  isSnoozed,
  SHOW_REMINDER_EVENT,
  snooze,
  SNOOZE_MINUTES,
} from "../lib/reminder-prefs";
import { speakInstruction, stopSpeaking } from "../lib/tts";
import { useDoses } from "../lib/use-doses";
import { Icon } from "./icons";
import { MedicineCard } from "./medicine-card";

const POLL_MS = 30_000;

type Active = { payload: DueReminderPayload; key: string; test: boolean };

function isValidSlot(value: string): value is AlarmSlot {
  return value === "morning" || value === "afternoon" || value === "night";
}

export function ReminderCenter() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState<Active | null>(null);
  const activeRef = useRef<Active | null>(null);
  const [voiceBlocked, setVoiceBlocked] = useState(false);
  const doses = useDoses();
  const { t } = useUiLanguage();

  activeRef.current = active;

  const announce = useCallback((payload: DueReminderPayload) => {
    const text = payload.reminderScripts[getVoiceLanguage()];
    // Android Chrome blocks autoplay after a cold launch from a notification
    // tap: surface a prominent "Tap to Hear" button whenever audio or speech
    // cannot start, and retry both from a real user gesture.
    const speechFailed = () => setVoiceBlocked(true);
    if (!isAudioUnlocked()) {
      setVoiceBlocked(true);
      speakInstruction(text, getVoiceLanguage(), speechFailed);
    } else {
      setVoiceBlocked(false);
      speakInstruction(text, getVoiceLanguage(), speechFailed);
    }
    void playChime().then(() => {
      if (activeRef.current?.payload === payload) speakInstruction(text, getVoiceLanguage(), speechFailed);
    });

    if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
      const title = `${t.reminderDialog.notificationTitle.replace("{slot}", t.slots[payload.slot])} · ${formatClock(payload.scheduledTime, t.locale)}`;
      const options = {
        body: payload.medicines.map((m) => `${m.medicineName} — ${m.dosageAmount}`).join("\n"),
        tag: `suaraubat-${payload.slot}`,
        requireInteraction: true,
      };
      // Mobile browsers only fire notifications from a service worker when
      // one is registered, so prefer it before the page-context fallback.
      const viaServiceWorker =
        typeof navigator !== "undefined" && "serviceWorker" in navigator
          ? navigator.serviceWorker
              .ready.then((registration) =>
                registration.showNotification(title, { ...options, data: { url: `/today?remind=${payload.slot}`, slot: payload.slot } }),
              )
              .catch(() => false)
          : Promise.resolve(false);
      void viaServiceWorker.then((shown) => {
        if (shown === false) {
          try {
            const notice = new Notification(title, options);
            notice.onclick = () => { window.focus(); notice.close(); };
          } catch {
            // Some mobile browsers only allow notifications from a service worker.
          }
        }
      });
    }
  }, [t.locale, t.reminderDialog, t.slots]);

  const refreshDoses = doses.refresh;
  const open = useCallback((payload: DueReminderPayload, test: boolean) => {
    const key = `${malaysiaToday()}:${payload.slot}`;
    void refreshDoses();
    setActive({ payload, key, test });
    announce(payload);
  }, [announce, refreshDoses]);

  const openSlotFromNotification = useCallback(async (slot: AlarmSlot) => {
    try {
      // Filters out medicines already taken today, so a stale notification
      // tap with everything done shows the all-taken dialog or nothing.
      const { dueReminders } = await api.alarms.due(slot);
      if (dueReminders.length > 0) open(dueReminders[0], false);
    } catch {
      // Offline: the in-tab polling will pick the reminder up shortly.
    }
  }, [open]);

  // Open directly when cold-launched from a notification tap (?remind=<slot>).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const slot = params.get("remind");
    if (slot && isValidSlot(slot)) {
      // Strip the param so a page refresh does not re-pop the dialog.
      window.history.replaceState(null, "", window.location.pathname);
      void openSlotFromNotification(slot);
    }
  }, [openSlotFromNotification]);

  // Focus an already-open tab via the service worker's notificationclick.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; slot?: string } | null;
      if (data?.type === "SUARAUBAT_OPEN_REMINDER" && data.slot && isValidSlot(data.slot)) {
        void openSlotFromNotification(data.slot);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [openSlotFromNotification]);

  // Poll for due reminders.
  useEffect(() => {
    let stopped = false;

    async function check() {
      if (stopped || activeRef.current) return;
      try {
        const { dueReminders } = await api.alarms.due();
        const today = malaysiaToday();
        const next = dueReminders.find((reminder) => {
          const key = `${today}:${reminder.slot}`;
          return !isDismissed(key) && !isSnoozed(key);
        });
        if (next && !activeRef.current && !stopped) open(next, false);
      } catch {
        // Offline or server unavailable: try again on the next tick.
      }
    }

    void check();
    const timer = window.setInterval(check, POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [open]);

  // Test reminders triggered from the Reminders page.
  useEffect(() => {
    const onShow = (event: Event) => {
      const payload = (event as CustomEvent<DueReminderPayload>).detail;
      if (payload) open(payload, true);
    };
    window.addEventListener(SHOW_REMINDER_EVENT, onShow);
    return () => window.removeEventListener(SHOW_REMINDER_EVENT, onShow);
  }, [open]);

  // Sync the native dialog with state.
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (active && !node.open) node.showModal();
    if (!active && node.open) node.close();
  }, [active]);

  const close = useCallback((mode: "dismiss" | "snooze") => {
    const current = activeRef.current;
    stopSpeaking();
    if (current && !current.test) {
      if (mode === "snooze") snooze(current.key);
      else dismiss(current.key);
    }
    setActive(null);
  }, []);

  // Close automatically once every listed medicine is taken.
  const allTaken =
    active !== null &&
    active.payload.medicines.length > 0 &&
    active.payload.medicines.every((m) => doses.takenAt(m.id, active.payload.slot));

  useEffect(() => {
    if (!allTaken) return;
    const timer = window.setTimeout(() => close("dismiss"), 1600);
    return () => window.clearTimeout(timer);
  }, [allTaken, close]);

  const payload = active?.payload;

  // Retries audio and speech from a real user gesture (Android autoplay quirk).
  const handleTapToHear = useCallback(() => {
    if (!activeRef.current) return;
    const current = activeRef.current.payload;
    setVoiceBlocked(false);
    void unlockAudio().then((ok) => { if (ok) void playChime(); });
    speakInstruction(
      current.reminderScripts[getVoiceLanguage()],
      getVoiceLanguage(),
      () => setVoiceBlocked(true),
    );
  }, []);

  return (
    <dialog
      ref={dialog}
      className="reminder"
      aria-labelledby="reminder-title"
      aria-describedby="reminder-desc"
      onCancel={(event) => { event.preventDefault(); close("dismiss"); }}
    >
      {payload && (
        <div className="reminder-inner">
          <span className="reminder-bell" aria-hidden="true"><Icon name="bell" /></span>
          <div className="reminder-head">
            <p className="eyebrow" lang={t.locale}>
              {active?.test ? t.reminderDialog.testEyebrow : t.reminderDialog.eyebrow} · {formatClock(payload.scheduledTime, t.locale)}
            </p>
            <h2 id="reminder-title" className="display" lang={t.locale}>
              {t.reminderDialog.titlePrefix} <em>{t.slots[payload.slot]}</em>
            </h2>
            <p id="reminder-desc" className="muted" lang={t.locale}>
              {t.reminderDialog.countLine.replace("{count}", String(payload.medicines.length))}
            </p>
          </div>

          {voiceBlocked && !allTaken && (
            <button
              type="button"
              className="btn btn-primary btn-block reminder-tap-hear"
              onClick={handleTapToHear}
              lang={t.locale}
            >
              <Icon name="speaker" />
              <span>{t.reminderDialog.tapToHear}</span>
            </button>
          )}

          {allTaken && (
            <p className="all-done" role="status" lang={t.locale}>
              <Icon name="check" />
              <strong>{t.reminderDialog.allDone}</strong>
            </p>
          )}

          <div className="reminder-list">
            {payload.medicines.map((medicine) => (
              <MedicineCard
                key={medicine.id}
                medicine={medicine}
                headingLevel="h3"
                takenAt={doses.takenAt(medicine.id, payload.slot)}
                busy={doses.isBusy(medicine.id, payload.slot)}
                onTake={() => void doses.take(medicine.id, payload.slot)}
                onUndo={() => void doses.undo(medicine.id, payload.slot)}
              />
            ))}
          </div>

          {doses.error && (
            <p className="notice notice-error" role="alert"><Icon name="alert" /><span>{doses.error}</span></p>
          )}

          <div className="reminder-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => speakInstruction(payload.reminderScripts[getVoiceLanguage()], getVoiceLanguage())}
            >
              <Icon name="speaker" /> {t.reminderDialog.listenAgain}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => close("snooze")}>
              <Icon name="clock" /> {t.reminderDialog.snooze.replace("{minutes}", String(SNOOZE_MINUTES))}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => close("dismiss")}>
              {t.reminderDialog.close}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
