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
  { key: "en", label: "English", locale: "en-MY" },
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

/** Alarm "HH:mm" → localized 12-hour clock label, e.g. "8:00 pagi" / "上午8:00". */
export function formatClock(time: string, locale = "ms-MY"): string {
  const [h, m] = time.split(":").map((part) => Number.parseInt(part, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return time;

  if (locale.startsWith("ms")) {
    // Intl's ms-MY day period switches to PTG all evening; Malay usage
    // separates petang from malam at 19:00, matching the alarm slots.
    const suffix = h < 12 ? "pagi" : h < 19 ? "ptg" : "malam";
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`;
  }

  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(2024, 0, 1, h, m));
}

/** Formats an ISO timestamp as an MYT clock label in the given locale. */
export function formatTakenAt(iso: string, locale = "ms-MY"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return formatClock(parts, locale);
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

export function formatLongDate(now = new Date(), locale = "ms-MY"): string {
  return new Intl.DateTimeFormat(locale, {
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

type DosageUnitKey = "tablet" | "capsule" | "teaspoon" | "tablespoon" | "spoon" | "sachet" | "ml" | "drop";

const dosageUnitLabels: Record<DosageUnitKey, Record<TtsLanguage, { singular: string; plural: string }>> = {
  tablet: {
    en: { singular: "tablet", plural: "tablets" },
    ms: { singular: "biji", plural: "biji" },
    zh: { singular: "粒", plural: "粒" },
    yue: { singular: "粒", plural: "粒" },
    ta: { singular: "மாத்திரை", plural: "மாத்திரைகள்" },
  },
  capsule: {
    en: { singular: "capsule", plural: "capsules" },
    ms: { singular: "kapsul", plural: "kapsul" },
    zh: { singular: "颗胶囊", plural: "颗胶囊" },
    yue: { singular: "粒膠囊", plural: "粒膠囊" },
    ta: { singular: "காப்ஸ்யூல்", plural: "காப்ஸ்யூல்கள்" },
  },
  teaspoon: {
    en: { singular: "teaspoon", plural: "teaspoons" },
    ms: { singular: "sudu teh", plural: "sudu teh" },
    zh: { singular: "茶匙", plural: "茶匙" },
    yue: { singular: "茶匙", plural: "茶匙" },
    ta: { singular: "தேக்கரண்டி", plural: "தேக்கரண்டி" },
  },
  tablespoon: {
    en: { singular: "tablespoon", plural: "tablespoons" },
    ms: { singular: "sudu besar", plural: "sudu besar" },
    zh: { singular: "汤匙", plural: "汤匙" },
    yue: { singular: "湯匙", plural: "湯匙" },
    ta: { singular: "மேசைக்கரண்டி", plural: "மேசைக்கரண்டி" },
  },
  spoon: {
    en: { singular: "spoon", plural: "spoons" },
    ms: { singular: "sudu", plural: "sudu" },
    zh: { singular: "匙", plural: "匙" },
    yue: { singular: "匙", plural: "匙" },
    ta: { singular: "கரண்டி", plural: "கரண்டி" },
  },
  sachet: {
    en: { singular: "sachet", plural: "sachets" },
    ms: { singular: "peket", plural: "peket" },
    zh: { singular: "包", plural: "包" },
    yue: { singular: "包", plural: "包" },
    ta: { singular: "பாக்கெட்", plural: "பாக்கெட்டுகள்" },
  },
  ml: {
    en: { singular: "ml", plural: "ml" },
    ms: { singular: "ml", plural: "ml" },
    zh: { singular: "毫升", plural: "毫升" },
    yue: { singular: "毫升", plural: "毫升" },
    ta: { singular: "மில்லி", plural: "மில்லி" },
  },
  drop: {
    en: { singular: "drop", plural: "drops" },
    ms: { singular: "titik", plural: "titik" },
    zh: { singular: "滴", plural: "滴" },
    yue: { singular: "滴", plural: "滴" },
    ta: { singular: "சொட்டு", plural: "சொட்டுகள்" },
  },
};

const dosageUnitMatchers: Array<[DosageUnitKey, RegExp]> = [
  ["teaspoon", /(?:sudu\s+teh|teaspoons?|tsp|茶匙|தேக்கரண்டி)/i],
  ["tablespoon", /(?:sudu\s+besar|tablespoons?|tbsp|汤匙|湯匙|மேசைக்கரண்டி)/i],
  ["capsule", /(?:kapsul|capsules?|caps?\b|胶囊|膠囊|காப்ஸ்யூல்)/i],
  ["sachet", /(?:sachets?|peket|包|பாக்கெட்)/i],
  ["ml", /(?:\bml\b|mililiter|毫升|மில்லி)/i],
  ["drop", /(?:titik|titis|drops?|滴|சொட்டு)/i],
  ["spoon", /(?:sudu|spoons?|匙|கரண்டி)/i],
  ["tablet", /(?:biji|tablets?|tabs?\b|粒|片|颗|顆|மாத்திரை)/i],
];

const wordQuantityMap: Record<string, string> = {
  satu: "1",
  one: "1",
  dua: "2",
  two: "2",
  tiga: "3",
  three: "3",
  empat: "4",
  four: "4",
  lima: "5",
  five: "5",
  separuh: "1/2",
  setengah: "1/2",
  half: "1/2",
  suku: "1/4",
  quarter: "1/4",
};

/**
 * Translates a dosage amount like "1 Tablet 粒" or "2 biji" into the active
 * UI language ("1 மாத்திரை" in Tamil, "1 粒" in Chinese/Cantonese, "1 biji" in BM).
 */
export function formatDosageForLanguage(dosage: string, language: TtsLanguage): string {
  const trimmed = dosage.trim();
  if (!trimmed) return "";

  const qtyMatch = /^(\d+(?:[./]\d+)?|½|¼|¾|satu|dua|tiga|empat|lima|separuh|setengah|suku|one|two|three|four|five|half|quarter)\b/i.exec(
    trimmed,
  );
  const rawQty = qtyMatch?.[1] ?? "";
  const qty = wordQuantityMap[rawQty.toLowerCase()] ?? rawQty;

  const matchedUnit = dosageUnitMatchers.find(([, pattern]) => pattern.test(trimmed))?.[0];
  if (!matchedUnit) return trimmed;

  const numericQty = qty.includes("/")
    ? Number(qty.split("/")[0]) / Number(qty.split("/")[1])
    : Number.parseFloat(qty);
  const isPlural = !Number.isNaN(numericQty) && numericQty > 1;
  const label = dosageUnitLabels[matchedUnit][language][isPlural ? "plural" : "singular"];

  return qty ? `${qty} ${label}` : label;
}
