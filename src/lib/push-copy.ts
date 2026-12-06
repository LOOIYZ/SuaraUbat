import type { AlarmSlot } from "./alarm-types";
import { formatClock } from "./dose-format";
import type { PushMedicineItem, PushUiLanguage } from "./push-types";

/**
 * Server-safe notification copy for /api/push/cron. The UI dictionaries live
 * in ui-i18n.tsx behind "use client", so this module duplicates the minimal
 * strings the server needs to render localized lock-screen notifications.
 */
const notificationTitles: Record<PushUiLanguage, string> = {
  en: "Medicine Reminder — {slot}",
  ms: "Ubat {slot}",
  zh: "{slot}药提醒",
  ta: "{slot} மருந்நின்றை",
};

const slotLabels: Record<PushUiLanguage, Record<AlarmSlot, string>> = {
  en: { morning: "Morning", afternoon: "Afternoon", night: "Night" },
  ms: { morning: "Pagi", afternoon: "Tengah Hari", night: "Malam" },
  zh: { morning: "早上", afternoon: "中午", night: "晚上" },
  ta: { morning: "காலை", afternoon: "மதியம்", night: "இரவு" },
};

const clockLocales: Record<PushUiLanguage, string> = {
  en: "en-MY",
  ms: "ms-MY",
  zh: "zh-CN",
  ta: "ta-IN",
};

/** Notification title, e.g. "Ubat Pagi · 8:00 pagi". */
export function formatPushNotificationTitle(
  uiLang: PushUiLanguage,
  slot: AlarmSlot,
  time: string,
): string {
  const slotLabel = notificationTitles[uiLang].replace("{slot}", slotLabels[uiLang][slot]);
  return `${slotLabel} · ${formatClock(time, clockLocales[uiLang])}`;
}

/** Notification body, e.g. "Metformin 500mg — 1 biji\nAmlodipine 5mg — 1 biji". */
export function formatPushNotificationBody(medicines: PushMedicineItem[]): string {
  return medicines.map((m) => `${m.medicineName} — ${m.dosageAmount}`).join("\n");
}

/** Deep link opened when the user taps the notification. */
export function pushNotificationUrl(slot: AlarmSlot): string {
  return `/today?remind=${slot}`;
}
