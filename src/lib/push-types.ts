import { ALARM_SLOTS, type AlarmSlot, isValidTimeString } from "./alarm-types";
import { isValidDateString } from "./dose-types";
import { containsIcNumber } from "./schedule-types";

export type PushMedicineItem = {
  medicineName: string;
  dosageAmount: string;
};

export type PushSlotSnapshot = {
  enabled: boolean;
  time: string;
  allTakenForToday: boolean;
  medicines: PushMedicineItem[];
};

export type PushSubscriptionInfo = {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
};

export type PushUiLanguage = "en" | "ms" | "zh" | "ta";

export type PushSyncPayload = {
  deviceId: string;
  subscription: PushSubscriptionInfo;
  uiLang: PushUiLanguage;
  todayDateMYT: string;
  slots: Record<AlarmSlot, PushSlotSnapshot>;
};

export type StoredPushDevice = PushSyncPayload & {
  lastSentDate: Partial<Record<AlarmSlot, string>>;
  updatedAt: string;
};

export const PUSH_DEVICE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
export const PUSH_PAYLOAD_MAX_BYTES = 16_384;
export const PUSH_MAX_MEDICINES_PER_SLOT = 25;
export const PUSH_MEDICINE_NAME_MAX_CHARS = 200;
export const PUSH_DOSAGE_MAX_CHARS = 100;

const PUSH_UI_LANGS: readonly PushUiLanguage[] = ["en", "ms", "zh", "ta"];

const MYT_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isMytDateString(value: unknown): value is string {
  return typeof value === "string" && MYT_DATE_PATTERN.test(value) && isValidDateString(value);
}

function isPushUiLanguage(value: unknown): value is PushUiLanguage {
  return typeof value === "string" && (PUSH_UI_LANGS as readonly string[]).includes(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isMedicineItem(value: unknown): value is PushMedicineItem {
  if (!isPlainObject(value)) return false;
  const { medicineName, dosageAmount } = value;
  if (!isNonEmptyString(medicineName) || !isNonEmptyString(dosageAmount)) return false;
  if (medicineName.length > PUSH_MEDICINE_NAME_MAX_CHARS) return false;
  if (dosageAmount.length > PUSH_DOSAGE_MAX_CHARS) return false;
  // Privacy boundary: the server must never receive pill photos or identity data.
  if ("photoDataUrl" in value || "photo" in value) return false;
  if (containsIcNumber(medicineName, dosageAmount)) return false;
  return true;
}

function isSlotSnapshot(slot: AlarmSlot, value: unknown): value is PushSlotSnapshot {
  if (!isPlainObject(value)) return false;
  if (typeof value.enabled !== "boolean") return false;
  if (!isValidTimeString(value.time)) return false;
  if (typeof value.allTakenForToday !== "boolean") return false;
  if (!Array.isArray(value.medicines)) return false;
  if (value.medicines.length > PUSH_MAX_MEDICINES_PER_SLOT) return false;
  if (!value.medicines.every(isMedicineItem)) return false;
  if (containsIcNumber(value.time)) return false;
  // A slot key must never smuggle in extra fields (photoDataUrl, patient names…).
  const allowed = new Set(["enabled", "time", "allTakenForToday", "medicines"]);
  return Object.keys(value).every((key) => allowed.has(key));
}

function isSubscriptionInfo(value: unknown): value is PushSubscriptionInfo {
  if (!isPlainObject(value)) return false;
  if (!isNonEmptyString(value.endpoint)) return false;
  let url: URL;
  try {
    url = new URL(value.endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (value.expirationTime !== undefined && value.expirationTime !== null) {
    if (typeof value.expirationTime !== "number" || !Number.isFinite(value.expirationTime)) {
      return false;
    }
  }
  if (!isPlainObject(value.keys)) return false;
  if (!isNonEmptyString(value.keys.p256dh) || !isNonEmptyString(value.keys.auth)) return false;
  const allowed = new Set(["endpoint", "expirationTime", "keys"]);
  return Object.keys(value).every((key) => allowed.has(key));
}

export function isPushSyncPayload(value: unknown): value is PushSyncPayload {
  if (!isPlainObject(value)) return false;
  if (typeof value.deviceId !== "string" || !PUSH_DEVICE_ID_PATTERN.test(value.deviceId)) return false;
  if (!isSubscriptionInfo(value.subscription)) return false;
  if (!isPushUiLanguage(value.uiLang)) return false;
  if (!isMytDateString(value.todayDateMYT)) return false;
  if (containsIcNumber(value.todayDateMYT, value.deviceId)) return false;
  if (!isPlainObject(value.slots)) return false;
  for (const slot of ALARM_SLOTS) {
    if (!isSlotSnapshot(slot, value.slots[slot])) return false;
  }
  const allowedTop = new Set(["deviceId", "subscription", "uiLang", "todayDateMYT", "slots"]);
  return Object.keys(value).every((key) => allowedTop.has(key));
}

/** Raw request-body size guard, before JSON parsing (16 KB per spec). */
export function isWithinPushPayloadSize(raw: string): boolean {
  return raw.length <= PUSH_PAYLOAD_MAX_BYTES;
}

export const PUSH_SLOTS: readonly AlarmSlot[] = ALARM_SLOTS;
