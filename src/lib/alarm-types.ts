export type AlarmSlot = "morning" | "afternoon" | "night";

export const ALARM_SLOTS: readonly AlarmSlot[] = ["morning", "afternoon", "night"] as const;

const HH_MM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export interface SlotAlarmConfig {
  slot: AlarmSlot;
  time: string;
  enabled: boolean;
}

export interface AlarmSettings {
  timezone: "Asia/Kuala_Lumpur";
  slots: Record<AlarmSlot, SlotAlarmConfig>;
  updatedAt: string;
}

export function createDefaultAlarmSettings(): AlarmSettings {
  return {
    timezone: "Asia/Kuala_Lumpur",
    slots: {
      morning: { slot: "morning", time: "08:00", enabled: true },
      afternoon: { slot: "afternoon", time: "13:00", enabled: true },
      night: { slot: "night", time: "20:00", enabled: true },
    },
    updatedAt: new Date().toISOString(),
  };
}

export type MealRelation = "before_meal" | "after_meal" | "anytime";

export interface DueMedicineItem {
  id: string;
  medicineName: string;
  dosageAmount: string;
  mealRelation: MealRelation;
  photoDataUrl?: string;
}

export interface ReminderScripts {
  en: string;
  ms: string;
  zh: string;
  yue: string;
  ta: string;
}

export interface DueReminderPayload {
  slot: AlarmSlot;
  scheduledTime: string;
  medicines: DueMedicineItem[];
  reminderScripts: ReminderScripts;
}

export function isAlarmSlot(value: unknown): value is AlarmSlot {
  return value === "morning" || value === "afternoon" || value === "night";
}

export function isValidTimeString(value: unknown): value is string {
  return typeof value === "string" && HH_MM_PATTERN.test(value);
}

export function isAlarmSettings(value: unknown): value is AlarmSettings {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  if (candidate.timezone !== "Asia/Kuala_Lumpur" || typeof candidate.updatedAt !== "string") {
    return false;
  }

  const slots = candidate.slots;
  if (typeof slots !== "object" || slots === null || Array.isArray(slots)) {
    return false;
  }

  const slotKeys = Object.keys(slots);
  if (slotKeys.length !== ALARM_SLOTS.length) {
    return false;
  }

  return ALARM_SLOTS.every((alarmSlot) => {
    if (!slotKeys.includes(alarmSlot)) {
      return false;
    }

    const config = (slots as Record<string, unknown>)[alarmSlot];
    if (typeof config !== "object" || config === null || Array.isArray(config)) {
      return false;
    }

    const configRecord = config as Record<string, unknown>;
    return (
      configRecord.slot === alarmSlot &&
      isValidTimeString(configRecord.time) &&
      typeof configRecord.enabled === "boolean"
    );
  });
}
