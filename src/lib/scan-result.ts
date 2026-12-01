const frequencies = [0, 1, 2, 3, 4] as const;
const timingSlots = ["morning", "afternoon", "evening", "night", "as_needed"] as const;
const mealRelations = ["after_meal", "before_meal", "anytime"] as const;
const languages = ["ms", "zh", "yue", "ta"] as const;

export type ScanResult = {
  medicineName: string;
  dosageAmount: string;
  frequencyPerDay: (typeof frequencies)[number];
  timingSlots: Array<(typeof timingSlots)[number]>;
  mealRelation: (typeof mealRelations)[number];
  translations: Record<(typeof languages)[number], string>;
  warnings: string;
  needsReview: boolean;
  reviewReason: string | null;
};

const requiredFields = {
  medicineName: true,
  dosageAmount: true,
  frequencyPerDay: true,
  timingSlots: true,
  mealRelation: true,
  translations: true,
  warnings: true,
  needsReview: true,
  reviewReason: true,
} satisfies Record<keyof ScanResult, true>;
const fieldCount = Object.keys(requiredFields).length;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isScanResult(value: unknown): value is ScanResult {
  if (!isObject(value) || Object.keys(value).length !== fieldCount) {
    return false;
  }

  const { translations, needsReview, reviewReason } = value;
  return (
    typeof value.medicineName === "string" &&
    typeof value.dosageAmount === "string" &&
    frequencies.some((frequency) => frequency === value.frequencyPerDay) &&
    Array.isArray(value.timingSlots) &&
    value.timingSlots.every((slot: unknown) => timingSlots.some((allowed) => allowed === slot)) &&
    mealRelations.some((relation) => relation === value.mealRelation) &&
    isObject(translations) &&
    Object.keys(translations).length === languages.length &&
    languages.every((language) => typeof translations[language] === "string") &&
    typeof value.warnings === "string" &&
    typeof needsReview === "boolean" &&
    (reviewReason === null || typeof reviewReason === "string") &&
    (!needsReview || (typeof reviewReason === "string" && reviewReason.trim().length > 0))
  );
}
