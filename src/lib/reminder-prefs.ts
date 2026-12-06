import type { TtsLanguage } from "./tts";
import type { DueReminderPayload } from "./alarm-types";

const VOICE_KEY = "suaraubat:voice-lang";
const SNOOZE_KEY = "suaraubat:snoozed";
const DISMISS_KEY = "suaraubat:dismissed";

export const SHOW_REMINDER_EVENT = "suaraubat:show-reminder";
export const SNOOZE_MINUTES = 10;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: preference lasts for this visit only.
  }
}

export function getVoiceLanguage(): TtsLanguage {
  const value = read<string>(VOICE_KEY, "ms");
  return value === "en" || value === "zh" || value === "yue" || value === "ta" ? value : "ms";
}

export function setVoiceLanguage(language: TtsLanguage): void {
  write(VOICE_KEY, language);
}

export function isSnoozed(key: string, now = Date.now()): boolean {
  const map = read<Record<string, number>>(SNOOZE_KEY, {});
  return typeof map[key] === "number" && map[key] > now;
}

export function snooze(key: string, now = Date.now()): void {
  const map = read<Record<string, number>>(SNOOZE_KEY, {});
  // Drop expired entries so storage stays small.
  for (const [k, until] of Object.entries(map)) if (until <= now) delete map[k];
  map[key] = now + SNOOZE_MINUTES * 60_000;
  write(SNOOZE_KEY, map);
}

export function isDismissed(key: string): boolean {
  return read<string[]>(DISMISS_KEY, []).includes(key);
}

export function dismiss(key: string): void {
  const list = read<string[]>(DISMISS_KEY, []).filter((k) => k !== key).slice(-20);
  list.push(key);
  write(DISMISS_KEY, list);
}

export function showReminder(payload: DueReminderPayload): void {
  window.dispatchEvent(new CustomEvent(SHOW_REMINDER_EVENT, { detail: payload }));
}
