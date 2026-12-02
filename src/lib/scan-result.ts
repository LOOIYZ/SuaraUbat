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
const requiredFieldNames = Object.keys(requiredFields);

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Models sometimes return frequencyPerDay as a numeric string ("2"). Accept
// only the integers 0–4 and their exact string forms after trimming; anything
// else is invalid so the scan route takes its invalid-result path. 0 stays
// valid for explicitly as-needed (PRN) doses; invalid values are never
// coerced into 0 or any other frequency.
function normalizeFrequencyPerDay(value: unknown): number | undefined {
  let numeric: number;
  if (typeof value === "number") {
    numeric = value;
  } else if (typeof value === "string" && value.trim() !== "") {
    const trimmed = value.trim();
    // Only exact decimal integer spellings pass; "2.5" and "1e1" must not.
    if (!/^[+-]?\d+$/.test(trimmed)) {
      return undefined;
    }
    numeric = Number(trimmed);
  } else {
    return undefined;
  }

  return frequencies.includes(numeric as (typeof frequencies)[number]) ? numeric : undefined;
}

export function isScanResult(value: unknown): value is ScanResult {
  if (!isObject(value)) {
    return false;
  }

  // Extra unexpected keys are allowed; only the 9 required fields are checked.
  if (!requiredFieldNames.every((field) => field in value)) {
    return false;
  }

  const translations = value.translations;
  if (!isObject(translations)) {
    return false;
  }

  const frequency = normalizeFrequencyPerDay(value.frequencyPerDay);
  if (frequency === undefined) {
    return false;
  }

  const needsReview = value.needsReview;
  if (typeof needsReview !== "boolean") {
    return false;
  }

  const reviewReason =
    value.reviewReason === undefined || value.reviewReason === null
      ? null
      : value.reviewReason;
  if (reviewReason !== null && typeof reviewReason !== "string") {
    return false;
  }

  const warnings = value.warnings === undefined || value.warnings === null ? "" : value.warnings;
  if (typeof warnings !== "string") {
    return false;
  }

  return (
    typeof value.medicineName === "string" &&
    typeof value.dosageAmount === "string" &&
    Array.isArray(value.timingSlots) &&
    value.timingSlots.every((slot: unknown) => timingSlots.some((allowed) => allowed === slot)) &&
    mealRelations.some((relation) => relation === value.mealRelation) &&
    languages.every((language) => typeof translations[language] === "string") &&
    (!needsReview || (typeof reviewReason === "string" && reviewReason.trim().length > 0))
  );
}

// Applies the same coercion isScanResult tolerates, producing a clean ScanResult
// with defaults filled in (warnings "", reviewReason null) and a normalized
// frequency, without extra model-added keys.
export function normalizeScanResult(value: unknown): ScanResult | undefined {
  if (!isScanResult(value)) {
    return undefined;
  }

  const frequency = normalizeFrequencyPerDay(value.frequencyPerDay) as ScanResult["frequencyPerDay"];
  const needsReview = value.needsReview;
  const rawReviewReason =
    value.reviewReason === undefined || value.reviewReason === null ? null : value.reviewReason;

  return {
    medicineName: value.medicineName,
    dosageAmount: value.dosageAmount,
    frequencyPerDay: frequency,
    timingSlots: value.timingSlots,
    mealRelation: value.mealRelation,
    translations: {
      ms: value.translations.ms,
      zh: value.translations.zh,
      yue: value.translations.yue,
      ta: value.translations.ta,
    },
    warnings:
      value.warnings === undefined || value.warnings === null ? "" : value.warnings,
    needsReview,
    reviewReason: needsReview && typeof rawReviewReason === "string" ? rawReviewReason : null,
  };
}
