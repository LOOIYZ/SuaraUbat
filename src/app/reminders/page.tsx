"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../components/icons";
import { ALARM_SLOTS, type AlarmSettings, type AlarmSlot } from "../../lib/alarm-types";
import { buildDailyCalendarIcs, downloadCalendarIcs } from "../../lib/calendar-export";
import { isAudioUnlocked, playChime, unlockAudio } from "../../lib/chime";
import { api, ApiError } from "../../lib/client-api";
import { formatClock, slotMeta, voiceLanguages } from "../../lib/dose-format";
import { getVoiceLanguage, setVoiceLanguage, showReminder } from "../../lib/reminder-prefs";
import { registerAndSubscribePush, sendTestPush } from "../../lib/push-client";
import { speakInstruction, stopSpeaking, type TtsLanguage } from "../../lib/tts";
import { useUiLanguage } from "../../lib/ui-i18n";

type PermState = NotificationPermission | "unsupported";

function getPermission(): PermState {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

function isIosBrowserNotStandalone(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return !standalone;
}

const sampleVoice: Record<TtsLanguage, string> = {
  en: "It is time to take your medicine now.",
  ms: "Masa untuk makan ubat anda sekarang.",
  zh: "现在是您吃药的时间了。",
  yue: "而家係你食藥嘅時間啦。",
  ta: "இப்போது உங்கள் மருந்து சாப்பிடும் நேரம்.",
};

export default function RemindersPage() {
  const { t } = useUiLanguage();
  const [alarms, setAlarms] = useState<AlarmSettings | null>(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [testingSlot, setTestingSlot] = useState<AlarmSlot | null>(null);
  const [savingSlot, setSavingSlot] = useState<AlarmSlot | null>(null);
  const [permission, setPermission] = useState<PermState>("default");
  const [audioReady, setAudioReady] = useState(false);
  const [voiceLang, setVoiceLang] = useState<TtsLanguage>("ms");
  const [pushStatus, setPushStatus] = useState<"idle" | "checking" | "ready" | "error">("idle");
  const [pushError, setPushError] = useState("");
  const [testingPush, setTestingPush] = useState(false);
  const [needsIosInstall, setNeedsIosInstall] = useState(false);

  const syncPushRegistration = useCallback(async () => {
    setPushStatus("checking");
    setPushError("");
    const result = await registerAndSubscribePush();
    if (result.subscribed && result.synced) {
      setPushStatus("ready");
      setPushError("");
    } else {
      setPushStatus("error");
      setPushError(result.reason || "Background push could not be enabled.");
    }
    return result;
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await api.alarms.get();
      setAlarms(data.alarms);
      setError("");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load alarm settings.");
    }
  }, []);

  useEffect(() => {
    const perm = getPermission();
    setPermission(perm);
    setAudioReady(isAudioUnlocked());
    setVoiceLang(getVoiceLanguage());
    setNeedsIosInstall(isIosBrowserNotStandalone());
    void load();
    if (perm === "granted") {
      void syncPushRegistration();
    }
  }, [load, syncPushRegistration]);

  async function enableAlerts() {
    setError("");
    setFeedback("");

    // Initiate both Notification.requestPermission() and AudioContext.resume()
    // synchronously inside the tap gesture so iOS Safari PWA does not drop
    // user activation before the permission prompt appears.
    let nextPerm = getPermission();
    const permPromise =
      nextPerm === "default" && typeof Notification !== "undefined"
        ? Notification.requestPermission().catch(() => getPermission())
        : null;
    const unlockPromise = unlockAudio();

    if (permPromise) {
      nextPerm = await permPromise;
      setPermission(nextPerm);
    }

    const unlocked = await unlockPromise;
    setAudioReady(unlocked);

    // Background reminders: register the service worker and subscribe to web
    // push so alerts keep arriving after the browser is closed.
    let pushOk = false;
    if (nextPerm === "granted") {
      const reg = await syncPushRegistration();
      pushOk = reg.subscribed && reg.synced;
    }

    if (unlocked) {
      await playChime();
      if (nextPerm === "denied") {
        setFeedback(t.reminders.soundBlockedFeedback);
      } else if (nextPerm === "granted" && !pushOk) {
        setFeedback("Sound enabled, but background push setup failed — see notice below.");
      } else {
        setFeedback(t.reminders.soundActiveFeedback);
      }
    } else {
      setFeedback(t.reminders.audioUnlockFailed);
    }
  }

  async function handleTestPush() {
    if (testingPush) return;
    setTestingPush(true);
    setError("");
    setFeedback("");
    try {
      const result = await sendTestPush();
      if (result.ok) {
        setPushStatus("ready");
        setPushError("");
        const slotNote =
          result.activeSlots === 0
            ? " Note: you have 0 active alarm slots with medicines assigned — add a medicine to an enabled slot for scheduled alerts to fire."
            : ` (${result.activeSlots} active slot${result.activeSlots === 1 ? "" : "s"} synced.)`;
        setFeedback(`Test push sent! You should receive a phone notification now.${slotNote}`);
      } else {
        setPushStatus("error");
        setPushError(result.error || "Test push failed.");
      }
    } finally {
      setTestingPush(false);
    }
  }

  async function updateSlot(slot: AlarmSlot, patch: { time?: string; enabled?: boolean }) {
    if (!alarms) return;
    const previous = alarms;
    const next: AlarmSettings = {
      ...alarms,
      slots: {
        ...alarms.slots,
        [slot]: { ...alarms.slots[slot], ...patch },
      },
    };
    setAlarms(next);
    setSavingSlot(slot);
    setError("");
    setFeedback("");

    try {
      const res = await api.alarms.patch({ [slot]: patch });
      setAlarms(res.alarms);
      const updated = res.alarms.slots[slot];
      setFeedback(
        `${t.slots[slot]}: ${updated.enabled ? formatClock(updated.time, t.locale) : t.reminders.alarmOff}`,
      );
    } catch (cause) {
      setAlarms(previous);
      setError(cause instanceof ApiError ? cause.message : "Could not update alarm.");
    } finally {
      setSavingSlot(null);
    }
  }

  async function exportToCalendar() {
    if (!alarms) return;
    setError("");
    try {
      const { medicines } = await api.schedule.list();
      const { ics, eventCount } = buildDailyCalendarIcs(alarms, medicines, t);
      if (eventCount === 0) {
        setFeedback("Turn on at least one alarm slot before exporting to calendar.");
        return;
      }
      downloadCalendarIcs(ics);
      setFeedback(t.reminders.calendarExported);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not export calendar.");
    }
  }

  async function testReminder(slot: AlarmSlot) {
    if (testingSlot) return;
    setTestingSlot(slot);
    setError("");
    setFeedback("");
    const unlocked = await unlockAudio();
    setAudioReady(unlocked);

    try {
      const { dueReminders } = await api.alarms.due(slot);
      const payload = dueReminders[0];
      if (!payload) {
        setFeedback(t.reminders.noUntakenMeds.replace("{slot}", t.slots[slot].toLowerCase()));
      } else {
        showReminder(payload);
      }
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not test reminder.");
    } finally {
      setTestingSlot(null);
    }
  }

  function selectVoice(language: TtsLanguage) {
    stopSpeaking();
    setVoiceLang(language);
    setVoiceLanguage(language);
    setFeedback("");
  }

  function previewVoice() {
    const started = speakInstruction(sampleVoice[voiceLang], voiceLang, () => {
      setFeedback(t.reminders.voicePlaybackFailed);
    });
    if (!started) setFeedback(t.reminders.voiceUnavailable);
  }

  const alertsActive = audioReady && (permission === "granted" || permission === "unsupported");

  return (
    <main className="page" aria-labelledby="reminders-heading" lang={t.locale}>
      <div>
        <Link href="/today" className="btn btn-secondary back-pill">
          <Icon name="chevron" style={{ transform: "rotate(180deg)" }} />
          <span>{t.reminders.back}</span>
        </Link>
      </div>

      <header className="page-head">
        <p className="eyebrow">{t.reminders.eyebrow}</p>
        <h1 id="reminders-heading" className="display">{t.reminders.titlePrefix} <em>{t.reminders.titleAccent}</em></h1>
        <p>{t.reminders.subtitle}</p>
      </header>

      <section className="card permission-card" aria-label={t.reminders.soundTitle}>
        <div className="permission-row">
          <span className="slot-icon"><Icon name="bell" /></span>
          <div>
            <strong>{t.reminders.soundTitle}</strong>
            <p>
              {alertsActive
                ? t.reminders.soundActive
                : permission === "denied"
                  ? t.reminders.soundBlocked
                  : t.reminders.soundPrompt}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
          <span className={`status-dot ${audioReady ? "status-on" : "status-off"}`}>
            {audioReady ? t.reminders.statusReady : t.reminders.statusLocked}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <button type="button" className={`btn ${alertsActive ? "btn-secondary" : "btn-primary"}`} onClick={() => void enableAlerts()}>
              <Icon name="bell" />
              <span>{alertsActive ? t.reminders.testChimeBtn : t.reminders.enableBtn}</span>
            </button>
            {permission === "granted" && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={testingPush || pushStatus === "checking"}
                onClick={() => void handleTestPush()}
              >
                <Icon name="bell" />
                <span>{testingPush ? "Sending test…" : "Send test push"}</span>
              </button>
            )}
          </div>
        </div>

        {needsIosInstall && (
          <p className="notice" role="status" style={{ marginTop: "0.75rem" }}>
            <Icon name="alert" />
            <span>
              On iPhone/iPad, open SuaraUbat in Safari, tap <strong>Share → Add to Home Screen</strong>, and open it from your Home Screen to enable background notifications.
            </span>
          </p>
        )}

        {permission === "granted" && pushStatus === "error" && pushError && (
          <p className="notice notice-error" role="alert" style={{ marginTop: "0.75rem" }}>
            <Icon name="alert" />
            <span>Background push error: {pushError}</span>
          </p>
        )}
      </section>

      {error && (
        <p className="notice notice-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </p>
      )}

      {!alarms && !error && (
        <div aria-busy="true" aria-label="Loading" style={{ display: "grid", gap: "1rem" }}>
          <div className="skeleton" style={{ height: "18rem" }} />
        </div>
      )}

      {alarms && (
        <section className="section" aria-labelledby="alarm-times-heading">
          <div className="section-head">
            <h2 id="alarm-times-heading">{t.reminders.alarmTimesTitle}</h2>
            <p>{t.reminders.alarmTimesSub}</p>
          </div>

          <div className="card alarm-list">
            {ALARM_SLOTS.map((slot) => {
              const config = alarms.slots[slot];
              const meta = slotMeta[slot];
              const isBusy = savingSlot === slot;

              return (
                <div key={slot} className="alarm-row" data-enabled={config.enabled}>
                  <span className="slot-icon"><Icon name={meta.icon} /></span>

                  <div className="alarm-label">
                    <strong>{t.slots[slot]}</strong>
                    <span>{formatClock(config.time, t.locale)}</span>
                    <input
                      type="time"
                      className="alarm-time-input"
                      aria-label={t.slots[slot]}
                      value={config.time}
                      disabled={isBusy}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        if (value) void updateSlot(slot, { time: value });
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    role="switch"
                    className="switch"
                    aria-checked={config.enabled}
                    aria-label={t.slots[slot]}
                    disabled={isBusy}
                    onClick={() => void updateSlot(slot, { enabled: !config.enabled })}
                  />

                  <button
                    type="button"
                    className="link-button alarm-test"
                    disabled={testingSlot !== null}
                    onClick={() => void testReminder(slot)}
                  >
                    <Icon name="speaker" />
                    <span>
                      {testingSlot === slot ? t.reminders.openingTest : t.reminders.testReminder}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="voice-heading">
        <div className="section-head">
          <h2 id="voice-heading">{t.reminders.voiceTitle}</h2>
          <p>{t.reminders.voiceSub}</p>
        </div>

        <fieldset>
          <legend className="sr-only">{t.reminders.voiceTitle}</legend>
          <div className="lang-grid">
            {voiceLanguages.map(({ key, label, locale }) => (
              <label key={key} className="toggle-chip" lang={locale}>
                <input
                  type="radio"
                  name="voice-lang"
                  value={key}
                  checked={voiceLang === key}
                  onChange={() => selectVoice(key)}
                />
                <span>{label}</span>
                <span className="tick" aria-hidden="true"><Icon name="check" /></span>
              </label>
            ))}
          </div>
        </fieldset>

        <button type="button" className="btn btn-secondary btn-block" onClick={previewVoice}>
          <Icon name="speaker" />
          <span>{t.reminders.previewVoice}</span>
        </button>
      </section>

      {alarms && (
        <section className="card permission-card" aria-labelledby="calendar-backup-heading">
          <div className="permission-row">
            <span className="slot-icon"><Icon name="calendar" /></span>
            <div>
              <strong id="calendar-backup-heading">{t.reminders.calendarTitle}</strong>
              <p>{t.reminders.calendarSub}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => void exportToCalendar()}
          >
            <Icon name="calendar" />
            <span>{t.reminders.calendarBtn}</span>
          </button>
        </section>
      )}

      <p className="feedback" role="status">{feedback}</p>
    </main>
  );
}
