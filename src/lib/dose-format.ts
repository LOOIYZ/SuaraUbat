import type { MealRelation, ScheduleSlot } from "./schedule-types";
import type { TtsLanguage } from "./tts";

export type SlotIcon = "sunrise" | "sun" | "moon" | "hand";

export const slotMeta: Record<ScheduleSlot, { ms: string; en: string; icon: SlotIcon }> = {
  morning: { ms: "Pagi", en: "Morning", icon: "sunrise" },
  afternoon: { ms: "Tengah Hari", en: "Afternoon", icon: "sun" },
  night: { ms: "Malam", en: "Night", icon: "moon" },
  as_needed: { ms: "Bila Perlu", en: "As needed", icon: "hand" },
};

export const slotOrder: readonly ScheduleSlot[] = ["morning", "afternoon", "night", "as_needed"];

export const mealMeta: Record<MealRelation, { ms: string; en: string }> = {
  after_meal: { ms: "Selepas makan", en: "After meal" },
  before_meal: { ms: "Sebelum makan", en: "Before meal" },
  anytime: { ms: "Bila-bila masa", en: "Any time" },
};

export const voiceLanguages: ReadonlyArray<{ key: TtsLanguage; label: string; locale: string }> = [
  { key: "ms", label: "Bahasa Melayu", locale: "ms-MY" },
  { key: "zh", label: "华语", locale: "zh-CN" },
  { key: "yue", label: "粤语", locale: "yue-HK" },
  { key: "ta", label: "தமிழ்", locale: "ta-IN" },
];

/** Splits "2 biji / 2 tablets" into a hero numeral and the remaining unit text. */
export function splitDose(dosage: string): { count: string | null; unit: string } {
  const text = dosage.trim();
  const match = /^(\d+(?:[.,]\d+)?|½|¼|¾)\s*(.*)$/.exec(text);
  if (!match) return { count: null, unit: text };
  return { count: match[1], unit: match[2] };
}

/** "13:05" → "1:05 ptg" style label in Malay 12-hour clock. */
export function formatClock(time: string): string {
  const [h, m] = time.split(":").map((part) => Number.parseInt(part, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return time;
  const suffix = h < 12 ? "pagi" : h < 19 ? "ptg" : "malam";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Formats an ISO timestamp as an MYT clock label. */
export function formatTakenAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return formatClock(parts);
}

/** Today's date in Malaysia as YYYY-MM-DD. */
export function malaysiaToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function formatLongDate(now = new Date()): string {
  return new Intl.DateTimeFormat("ms-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
}

export const DOSES_CHANGED_EVENT = "suaraubat:doses-changed";
export const SCHEDULE_CHANGED_EVENT = "suaraubat:schedule-changed";

export function emit(eventName: string): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(eventName));
}

const LEADING_FILLER = /^(?:iaitu|that is|namely)\s+/i;
const CONTINUATION_CLAUSE = /^(?:jika terjejas|kalau terjejas|if affected)\b/i;

/**
 * Splits a dense instruction or warning paragraph into short, scannable bullet
 * points for elderly readers without altering the original TTS sentence.
 */
export function toBulletPoints(text: string, options?: { splitClauses?: boolean }): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const splitPattern = options?.splitClauses
    ? /(?:\n+|(?:\s*[•▪●]\s*)|(?<=[.!?。！？;；])\s+|(?<=[。！？；])\s*|,\s+|[，、]+)/u
    : /(?:\n+|(?:\s*[•▪●]\s*)|(?<=[.!?。！？;；])\s+|(?<=[。！？；])\s*)/u;

  const rawParts = normalized
    .split(splitPattern)
    .map((part) =>
      part
        .replace(/^[-–—*•▪●\d.)\s]+/, "")
        .replace(LEADING_FILLER, "")
        .replace(/[.。;；,，]+$/, "")
        .trim(),
    )
    .filter(Boolean);

  const points: string[] = [];
  for (const part of rawParts) {
    // Attach dangling conditional clauses ("Jika terjejas, ...") to the warning right above.
    if (!options?.splitClauses && CONTINUATION_CLAUSE.test(part) && points.length > 0) {
      points[points.length - 1] = `${points[points.length - 1]} — ${part.charAt(0).toLowerCase()}${part.slice(1)}`;
      continue;
    }
    const formatted = /^[a-z]/.test(part) ? part.charAt(0).toUpperCase() + part.slice(1) : part;
    points.push(formatted);
  }

  return points;
}
