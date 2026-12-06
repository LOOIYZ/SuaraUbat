import { ALARM_SLOTS, type AlarmSettings } from "./alarm-types";
import { malaysiaToday } from "./dose-format";
import type { ScheduledMedicine } from "./schedule-types";
import type { UiCopy } from "./ui-i18n";

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function formatUtcStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * Generates an RFC 5545 .ics calendar file with daily recurring alarms
 * (Asia/Kuala_Lumpur) for every enabled Morning / Afternoon / Night slot.
 * Works natively on Android (Google/Samsung Calendar) and iOS (Apple Calendar)
 * even when Chrome is completely closed.
 */
export function buildDailyCalendarIcs(
  alarms: AlarmSettings,
  medicines: ScheduledMedicine[],
  copy: UiCopy,
): { ics: string; eventCount: number } {
  const todayCompact = malaysiaToday().replaceAll("-", "");
  const stamp = formatUtcStamp(new Date());

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SuaraUbat//Medicine Reminders//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:SuaraUbat",
    "X-WR-TIMEZONE:Asia/Kuala_Lumpur",
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Kuala_Lumpur",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:+0800",
    "TZOFFSETTO:+0800",
    "TZNAME:MYT",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];

  let eventCount = 0;

  for (const slot of ALARM_SLOTS) {
    const config = alarms.slots[slot];
    if (!config.enabled) continue;

    const slotMeds = medicines.filter((m) => m.slots.includes(slot));
    const [hourStr, minStr] = config.time.split(":");
    const startLocal = `${todayCompact}T${hourStr}${minStr}00`;

    // End 15 minutes after start.
    const startMins = Number.parseInt(hourStr, 10) * 60 + Number.parseInt(minStr, 10);
    const endMins = (startMins + 15) % 1440;
    const endH = String(Math.floor(endMins / 60)).padStart(2, "0");
    const endM = String(endMins % 60).padStart(2, "0");
    const endLocal = `${todayCompact}T${endH}${endM}00`;

    const summary = `SuaraUbat — ${copy.slots[slot]}`;
    const description =
      slotMeds.length > 0
        ? slotMeds
            .map((m) => `• ${m.medicineName} — ${m.dosageAmount} (${copy.meals[m.mealRelation]})`)
            .join("\n")
        : copy.reminders.subtitle;

    lines.push(
      "BEGIN:VEVENT",
      `UID:suaraubat-${slot}@suaraubat.app`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Asia/Kuala_Lumpur:${startLocal}`,
      `DTEND;TZID=Asia/Kuala_Lumpur:${endLocal}`,
      "RRULE:FREQ=DAILY",
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(description)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(summary)}`,
      "TRIGGER:PT0M",
      "END:VALARM",
      "END:VEVENT",
    );
    eventCount += 1;
  }

  lines.push("END:VCALENDAR", "");
  return { ics: lines.join("\r\n"), eventCount };
}

export function downloadCalendarIcs(ics: string): void {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "suaraubat-reminders.ics";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
