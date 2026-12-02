import { isObject } from "./scan-result";

export type ScheduleSlot = "morning" | "afternoon" | "night" | "as_needed";

export type MealRelation = "before_meal" | "after_meal" | "anytime";

export type ScheduledMedicine = {
  id: string;
  medicineName: string;
  dosageAmount: string;
  slots: ScheduleSlot[];
  mealRelation: MealRelation;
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

const scheduledMedicineFields = {
  id: true,
  medicineName: true,
  dosageAmount: true,
  slots: true,
  mealRelation: true,
  createdAt: true,
  updatedAt: true,
} satisfies Record<keyof ScheduledMedicine, true>;
const scheduledMedicineFieldNames = Object.keys(scheduledMedicineFields);

export function isScheduledMedicine(value: unknown): value is ScheduledMedicine {
  if (
    !isObject(value) ||
    Object.keys(value).length !== scheduledMedicineFieldNames.length ||
    scheduledMedicineFieldNames.some((field) => !(field in value))
  ) {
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
