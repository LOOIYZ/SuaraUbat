import { isObject } from "./scan-result";

export type ScheduleSlot = "morning" | "afternoon" | "night" | "as_needed";

export type MealRelation = "before_meal" | "after_meal" | "anytime";

export type ScheduledMedicine = {
  id: string;
  medicineName: string;
  dosageAmount: string;
  slots: ScheduleSlot[];
  mealRelation: MealRelation;
  photoDataUrl?: string;
  createdAt: string;
  updatedAt: string;
};

export type SlotSummary = {
  medicines: ScheduledMedicine[];
  medicineCount: number;
};

export type GroupedSchedule = {
  morning: SlotSummary;
  afternoon: SlotSummary;
  night: SlotSummary;
  as_needed: SlotSummary;
};

export const scheduleSlots = ["morning", "afternoon", "night", "as_needed"] as const;

// Privacy: reject free-text fields that look like a Malaysian IC number.
const icNumberPattern = /\b\d{6}[-\s]?\d{2}[-\s]?\d{4}\b/;

export function isScheduleSlot(value: unknown): value is ScheduleSlot {
  return scheduleSlots.some((slot) => slot === value);
}

export function isMealRelation(value: unknown): value is MealRelation {
  return value === "before_meal" || value === "after_meal" || value === "anytime";
}

export function containsIcNumber(...texts: Array<string | undefined>): boolean {
  return texts.some((text) => typeof text === "string" && icNumberPattern.test(text));
}

const MAX_PHOTO_DATA_URL_LENGTH = 130_000;
const PHOTO_DATA_URL_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidPhotoDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_PHOTO_DATA_URL_LENGTH &&
    PHOTO_DATA_URL_PATTERN.test(value)
  );
}

const requiredScheduledMedicineFields = [
  "id",
  "medicineName",
  "dosageAmount",
  "slots",
  "mealRelation",
  "createdAt",
  "updatedAt",
] as const;

const allowedScheduledMedicineFields = new Set<string>([
  ...requiredScheduledMedicineFields,
  "photoDataUrl",
]);

export function isScheduledMedicine(value: unknown): value is ScheduledMedicine {
  if (!isObject(value)) {
    return false;
  }

  const keys = Object.keys(value);
  if (
    requiredScheduledMedicineFields.some((field) => !(field in value)) ||
    keys.some((key) => !allowedScheduledMedicineFields.has(key))
  ) {
    return false;
  }

  if (value.photoDataUrl !== undefined && !isValidPhotoDataUrl(value.photoDataUrl)) {
    return false;
  }

  if (
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    typeof value.medicineName !== "string" ||
    typeof value.dosageAmount !== "string" ||
    typeof value.mealRelation !== "string" ||
    !isMealRelation(value.mealRelation) ||
    typeof value.createdAt !== "string" ||
    typeof value.updatedAt !== "string"
  ) {
    return false;
  }

  return (
    !Number.isNaN(Date.parse(value.createdAt)) &&
    !Number.isNaN(Date.parse(value.updatedAt)) &&
    Array.isArray(value.slots) &&
    value.slots.length > 0 &&
    value.slots.every((slot: unknown) => isScheduleSlot(slot))
  );
}
