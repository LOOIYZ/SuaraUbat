"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../components/icons";
import { ALARM_SLOTS, type AlarmSettings, type AlarmSlot } from "../../lib/alarm-types";
import { isAudioUnlocked, playChime, unlockAudio } from "../../lib/chime";
import { api, ApiError } from "../../lib/client-api";
import { formatClock, slotMeta, voiceLanguages } from "../../lib/dose-format";
import { getVoiceLanguage, setVoiceLanguage, showReminder } from "../../lib/reminder-prefs";
import { speakInstruction, type TtsLanguage } from "../../lib/tts";

type PermState = NotificationPermission | "unsupported";

function getPermission(): PermState {
  if (typeof window === "undefined" || typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

const sampleVoice: Record<TtsLanguage, string> = {
  ms: "Masa untuk makan ubat anda sekarang.",
  zh: "现在是您吃药的时间了。",
  yue: "而家係你食藥嘅時間啦。",
  ta: "இப்போது உங்கள் மருந்து சாப்பிடும் நேரம்.",
};

export default function RemindersPage() {
  const [alarms, setAlarms] = useState<AlarmSettings | null>(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [testingSlot, setTestingSlot] = useState<AlarmSlot | null>(null);
  const [savingSlot, setSavingSlot] = useState<AlarmSlot | null>(null);
  const [permission, setPermission] = useState<PermState>("default");
  const [audioReady, setAudioReady] = useState(false);
  const [voiceLang, setVoiceLang] = useState<TtsLanguage>("ms");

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
    setPermission(getPermission());
    setAudioReady(isAudioUnlocked());
    setVoiceLang(getVoiceLanguage());
    void load();
  }, [load]);

  async function enableAlerts() {
    setError("");
    setFeedback("");
    const unlocked = await unlockAudio();
    setAudioReady(unlocked);

    let nextPerm = getPermission();
    if (nextPerm === "default" && typeof Notification !== "undefined") {
      try {
        nextPerm = await Notification.requestPermission();
      } catch {
        // Ignore if browser blocks programmatic request.
      }
      setPermission(nextPerm);
    }

    if (unlocked) {
      await playChime();
      setFeedback(
        nextPerm === "denied"
          ? "Bunyi peringatan aktif, tetapi notifikasi pelayar disekat. · Sound enabled; browser notifications are blocked."
          : "Peringatan bunyi & notifikasi diaktifkan. · Sound and alerts enabled.",
      );
    } else {
      setFeedback("Bunyi tidak dapat diaktifkan pada pelayar ini. · Audio could not be unlocked.");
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
        `${slotMeta[slot].ms}: ${updated.enabled ? formatClock(updated.time) : "Dimatikan · Off"}`,
      );
    } catch (cause) {
      setAlarms(previous);
      setError(cause instanceof ApiError ? cause.message : "Could not update alarm.");
    } finally {
      setSavingSlot(null);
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
        setFeedback(
          `Tiada ubat belum diambil untuk waktu ${slotMeta[slot].ms.toLowerCase()}. · No untaken medicines scheduled for ${slotMeta[slot].en.toLowerCase()}.`,
        );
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
    setVoiceLang(language);
    setVoiceLanguage(language);
    setFeedback("");
  }

  function previewVoice() {
    const started = speakInstruction(sampleVoice[voiceLang], voiceLang, () => {
      setFeedback("Suara tidak dapat dimainkan. · Voice playback failed.");
    });
    if (!started) setFeedback("Suara tidak disokong pada pelayar ini. · Voice unavailable.");
  }

  const alertsActive = audioReady && (permission === "granted" || permission === "unsupported");

  return (
    <main className="page" aria-labelledby="reminders-heading">
      <header className="page-head">
        <p className="eyebrow">Penggera &amp; Suara · Alarms</p>
        <h1 id="reminders-heading" className="display">Masa <em>peringatan</em></h1>
        <p>Tetapkan waktu bunyi dan suara untuk ubat pagi, tengah hari dan malam.</p>
      </header>

      <section className="card permission-card" aria-label="Status peringatan · Alert status">
        <div className="permission-row">
          <span className="slot-icon"><Icon name="bell" /></span>
          <div>
            <strong lang="ms">Bunyi &amp; notifikasi</strong>
            <p>
              {alertsActive
                ? "Peringatan aktif selagi tab SuaraUbat dibuka. · Active while this tab is open."
                : permission === "denied"
                  ? "Notifikasi disekat dalam tetapan pelayar. Bunyi masih boleh diaktifkan di bawah. · Notifications are blocked in browser settings."
                  : "Tekan sekali untuk membenarkan bunyi loceng dan notifikasi. · Tap once to enable chime and alerts."}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
          <span className={`status-dot ${audioReady ? "status-on" : "status-off"}`}>
            {audioReady ? "Bunyi sedia · Sound ready" : "Bunyi belum diaktifkan · Sound locked"}
          </span>
          <button type="button" className={`btn ${alertsActive ? "btn-secondary" : "btn-primary"}`} onClick={() => void enableAlerts()}>
            <Icon name="bell" />
            <span lang="ms">{alertsActive ? "Uji loceng · Test chime" : "Hidupkan Peringatan"}</span>
          </button>
        </div>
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
            <h2 id="alarm-times-heading" lang="ms">Waktu penggera</h2>
            <p>Zon masa Malaysia (MYT) · Tap a time to change</p>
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
                    <strong lang="ms">{meta.ms}</strong>
                    <span>{meta.en} · {formatClock(config.time)}</span>
                    <input
                      type="time"
                      className="alarm-time-input"
                      aria-label={`Masa penggera ${meta.ms} · ${meta.en} alarm time`}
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
                    aria-label={`Penggera ${meta.ms} · ${meta.en} alarm`}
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
                    <span lang="ms">
                      {testingSlot === slot ? "Membuka ujian…" : `Uji peringatan ${meta.ms.toLowerCase()} · Test`}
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
          <h2 id="voice-heading" lang="ms">Bahasa suara automatik</h2>
          <p>Auto-voice language when an alarm rings</p>
        </div>

        <fieldset>
          <legend className="sr-only">Bahasa suara · Voice language</legend>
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
          <span lang="ms">Dengar contoh suara · Preview voice</span>
        </button>
      </section>

      <p className="feedback" role="status">{feedback}</p>
    </main>
  );
}
