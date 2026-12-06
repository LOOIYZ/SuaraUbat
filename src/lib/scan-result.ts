const frequencies = [0, 1, 2, 3, 4] as const;
const timingSlots = ["morning", "afternoon", "evening", "night", "as_needed"] as const;
const mealRelations = ["after_meal", "before_meal", "anytime"] as const;
const languages = ["ms", "zh", "yue", "ta"] as const;
const courseCompletions = ["must_finish", "as_needed", "follow_doctor"] as const;
export const verificationStatuses = ["verified", "corrected", "needs_review"] as const;
export const drugClasses = [
  "nsaid",
  "antibiotic",
  "analgesic",
  "antihistamine",
  "gastroprotective",
  "cough_flu",
  "laxative",
  "antihypertensive",
  "antidiabetic",
  "lipid_lowering",
  "corticosteroid",
  "other",
  "unknown",
] as const;

export type CourseCompletion = (typeof courseCompletions)[number];
export type VerificationStatus = (typeof verificationStatuses)[number];
export type DrugClass = (typeof drugClasses)[number];
export type CheckboxMarkState = "checked" | "unchecked" | "not_present";

export type CheckboxStates = {
  gastric_pain_after_food: CheckboxMarkState;
  drowsiness_avoid_alcohol: CheckboxMarkState;
  complete_antibiotic_course: CheckboxMarkState;
  other_checked_warnings?: string[];
};

export type ScanResult = {
  medicineName: string;
  dosageAmount: string;
  frequencyPerDay: (typeof frequencies)[number];
  timingSlots: Array<(typeof timingSlots)[number]>;
  mealRelation: (typeof mealRelations)[number];
  translations: Record<(typeof languages)[number], string> & { en?: string };
  warnings: string;
  warningTranslations?: Record<(typeof languages)[number], string> & { en?: string };
  medicineFunction?: Record<(typeof languages)[number], string> & { en?: string };
  courseCompletion?: CourseCompletion;
  needsReview: boolean;
  reviewReason: string | null;
  verificationStatus?: VerificationStatus;
  correctionsMade?: string[];
  confidence?: number;
  handwrittenIndication?: string | null;
  rawOcrDrugName?: string;
  drugClass?: DrugClass;
};

export type Pass1Extraction = {
  handwritten_indication: string | null;
  raw_ocr_drug_name: string;
  normalized_drug_name: string;
  drug_class: DrugClass;
  dosage: string;
  meal_rule: ScanResult["mealRelation"];
  warnings: string;
  must_finish_course: boolean;
  checkbox_states: CheckboxStates;
  extraction_confidence: number;
  scanResult: ScanResult;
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
};
const requiredFieldNames = Object.keys(requiredFields);

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeDrugClass(value: unknown): DrugClass {
  if (typeof value !== "string") return "unknown";
  const cleaned = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((drugClasses as readonly string[]).includes(cleaned)) {
    return cleaned as DrugClass;
  }
  if (cleaned.includes("antibiotic") || cleaned.includes("antimicrobial") || cleaned.includes("antibacterial")) {
    return "antibiotic";
  }
  if (cleaned.includes("nsaid") || cleaned.includes("anti_inflammatory")) {
    return "nsaid";
  }
  if (cleaned.includes("analgesic") || cleaned.includes("painkiller") || cleaned.includes("antipyretic")) {
    return "analgesic";
  }
  if (cleaned.includes("antihistamine") || cleaned.includes("allergy")) {
    return "antihistamine";
  }
  if (cleaned.includes("gastro") || cleaned.includes("ppi") || cleaned.includes("antacid") || cleaned.includes("antiemetic") || cleaned.includes("antidiarr")) {
    return "gastroprotective";
  }
  if (cleaned.includes("cough") || cleaned.includes("mucolytic") || cleaned.includes("bronchodilator") || cleaned.includes("flu") || cleaned.includes("decongestant")) {
    return "cough_flu";
  }
  if (cleaned.includes("laxative") || cleaned.includes("stool")) {
    return "laxative";
  }
  if (cleaned.includes("antihypertens") || cleaned.includes("blood_pressure")) {
    return "antihypertensive";
  }
  if (cleaned.includes("antidiabet") || cleaned.includes("diabetes")) {
    return "antidiabetic";
  }
  if (cleaned.includes("statin") || cleaned.includes("lipid") || cleaned.includes("cholesterol")) {
    return "lipid_lowering";
  }
  if (cleaned.includes("steroid") || cleaned.includes("corticosteroid")) {
    return "corticosteroid";
  }
  return cleaned ? "other" : "unknown";
}

function normalizeCheckboxMark(value: unknown): CheckboxMarkState {
  if (value === true) return "checked";
  if (value === false) return "unchecked";
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "checked" || v === "ticked" || v === "marked" || v === "circled" || v === "crossed" || v === "slashed" || v === "yes" || v === "true") {
      return "checked";
    }
    if (v === "unchecked" || v === "blank" || v === "empty" || v === "unmarked" || v === "no" || v === "false") {
      return "unchecked";
    }
  }
  return "not_present";
}

export function normalizeCheckboxStates(value: unknown): CheckboxStates {
  if (!isObject(value)) {
    return {
      gastric_pain_after_food: "not_present",
      drowsiness_avoid_alcohol: "not_present",
      complete_antibiotic_course: "not_present",
    };
  }

  const otherRaw = value.other_checked_warnings;
  const otherChecked = Array.isArray(otherRaw)
    ? otherRaw.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((s) => s.trim())
    : undefined;

  return {
    gastric_pain_after_food: normalizeCheckboxMark(
      value.gastric_pain_after_food ?? value.gastric_pain ?? value.after_food_gastric,
    ),
    drowsiness_avoid_alcohol: normalizeCheckboxMark(
      value.drowsiness_avoid_alcohol ?? value.drowsiness ?? value.avoid_alcohol,
    ),
    complete_antibiotic_course: normalizeCheckboxMark(
      value.complete_antibiotic_course ?? value.antibiotic_course ?? value.complete_course,
    ),
    ...(otherChecked && otherChecked.length > 0 ? { other_checked_warnings: otherChecked } : {}),
  };
}

export function normalizeConfidence(value: unknown): number | undefined {
  let num: number;
  if (typeof value === "number") {
    num = value;
  } else if (typeof value === "string" && value.trim() !== "") {
    num = Number(value.trim());
  } else {
    return undefined;
  }
  if (!Number.isFinite(num) || num < 0 || num > 1) {
    return undefined;
  }
  return Math.round(num * 1000) / 1000;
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

  if (
    value.verificationStatus !== undefined &&
    !verificationStatuses.some((status) => status === value.verificationStatus)
  ) {
    return false;
  }

  if (
    value.correctionsMade !== undefined &&
    (!Array.isArray(value.correctionsMade) ||
      !value.correctionsMade.every((item: unknown) => typeof item === "string"))
  ) {
    return false;
  }

  if (value.confidence !== undefined && normalizeConfidence(value.confidence) === undefined) {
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

  const record = value as Record<string, unknown>;
  const frequency = normalizeFrequencyPerDay(value.frequencyPerDay) as ScanResult["frequencyPerDay"];
  const needsReview = value.needsReview;
  const rawReviewReason =
    value.reviewReason === undefined || value.reviewReason === null ? null : value.reviewReason;

  const rawWarningTranslations = record.warningTranslations;
  let warningTranslations: ScanResult["warningTranslations"];
  if (
    isObject(rawWarningTranslations) &&
    languages.every((language) => typeof rawWarningTranslations[language] === "string")
  ) {
    warningTranslations = {
      ...(typeof rawWarningTranslations.en === "string" ? { en: rawWarningTranslations.en } : {}),
      ms: rawWarningTranslations.ms as string,
      zh: rawWarningTranslations.zh as string,
      yue: rawWarningTranslations.yue as string,
      ta: rawWarningTranslations.ta as string,
    };
  }

  const rawFunction = record.medicineFunction;
  let medicineFunction: ScanResult["medicineFunction"];
  if (
    isObject(rawFunction) &&
    languages.every((language) => typeof rawFunction[language] === "string")
  ) {
    medicineFunction = {
      ...(typeof rawFunction.en === "string" ? { en: rawFunction.en } : {}),
      ms: rawFunction.ms as string,
      zh: rawFunction.zh as string,
      yue: rawFunction.yue as string,
      ta: rawFunction.ta as string,
    };
  }

  const rawCourse = record.courseCompletion;
  const courseCompletion = courseCompletions.find((option) => option === rawCourse);

  const rawStatus = record.verificationStatus ?? record.verification_status;
  const verificationStatus = verificationStatuses.find((status) => status === rawStatus);

  const rawCorrections = record.correctionsMade ?? record.corrections_made;
  const correctionsMade = Array.isArray(rawCorrections)
    ? rawCorrections
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim())
    : undefined;

  const confidence = normalizeConfidence(record.confidence);

  const rawIndication = record.handwrittenIndication ?? record.handwritten_indication;
  const handwrittenIndication =
    typeof rawIndication === "string"
      ? rawIndication.trim() || null
      : rawIndication === null
        ? null
        : undefined;

  const rawOcr = record.rawOcrDrugName ?? record.raw_ocr_drug_name;
  const rawOcrDrugName = typeof rawOcr === "string" && rawOcr.trim() ? rawOcr.trim() : undefined;

  const rawClass = record.drugClass ?? record.drug_class;
  const drugClass = typeof rawClass === "string" ? normalizeDrugClass(rawClass) : undefined;

  return {
    medicineName: value.medicineName,
    dosageAmount: value.dosageAmount,
    frequencyPerDay: frequency,
    timingSlots: value.timingSlots,
    mealRelation: value.mealRelation,
    translations: {
      ...(typeof (value.translations as Record<string, unknown>).en === "string"
        ? { en: (value.translations as Record<string, unknown>).en as string }
        : {}),
      ms: value.translations.ms,
      zh: value.translations.zh,
      yue: value.translations.yue,
      ta: value.translations.ta,
    },
    warnings:
      value.warnings === undefined || value.warnings === null ? "" : value.warnings,
    ...(warningTranslations ? { warningTranslations } : {}),
    ...(medicineFunction ? { medicineFunction } : {}),
    ...(courseCompletion ? { courseCompletion } : {}),
    ...(verificationStatus ? { verificationStatus } : {}),
    ...(correctionsMade ? { correctionsMade } : {}),
    ...(confidence !== undefined ? { confidence } : {}),
    ...(handwrittenIndication !== undefined ? { handwrittenIndication } : {}),
    ...(rawOcrDrugName ? { rawOcrDrugName } : {}),
    ...(drugClass ? { drugClass } : {}),
    needsReview,
    reviewReason: needsReview && typeof rawReviewReason === "string" ? rawReviewReason : null,
  };
}

/**
 * Normalizes Pass 1 grounded vision output into a structured Pass1Extraction,
 * bridging both Pass 1 snake_case fields (`normalized_drug_name`, `dosage`,
 * `meal_rule`, `must_finish_course`) and standard ScanResult fields.
 */
export function normalizePass1Extraction(value: unknown): Pass1Extraction | undefined {
  if (!isObject(value)) {
    return undefined;
  }

  const hasPass1Envelope =
    "raw_ocr_drug_name" in value ||
    "normalized_drug_name" in value ||
    "extraction_confidence" in value ||
    "checkbox_states" in value;

  const medicineName =
    typeof value.normalized_drug_name === "string" && value.normalized_drug_name.trim()
      ? value.normalized_drug_name.trim()
      : typeof value.medicineName === "string" && value.medicineName.trim()
        ? value.medicineName.trim()
        : typeof value.raw_ocr_drug_name === "string" && value.raw_ocr_drug_name.trim()
          ? value.raw_ocr_drug_name.trim()
          : typeof value.medicineName === "string"
            ? value.medicineName
            : typeof value.normalized_drug_name === "string"
              ? value.normalized_drug_name
              : typeof value.raw_ocr_drug_name === "string"
                ? value.raw_ocr_drug_name
                : undefined;

  const dosageAmount =
    typeof value.dosageAmount === "string" && value.dosageAmount.trim()
      ? value.dosageAmount
      : typeof value.dosage === "string" && value.dosage.trim()
        ? value.dosage
        : typeof value.dosageAmount === "string"
          ? value.dosageAmount
          : typeof value.dosage === "string"
            ? value.dosage
            : undefined;

  const mealRelation = value.mealRelation ?? value.meal_rule;
  const mustFinishBool =
    typeof value.must_finish_course === "boolean"
      ? value.must_finish_course
      : value.courseCompletion === "must_finish";

  const derivedCourseCompletion = courseCompletions.some((c) => c === value.courseCompletion)
    ? value.courseCompletion
    : mustFinishBool
      ? "must_finish"
      : undefined;

  const needsReview = typeof value.needsReview === "boolean" ? value.needsReview : undefined;
  const reviewReason =
    needsReview === true &&
    hasPass1Envelope &&
    (typeof value.reviewReason !== "string" || value.reviewReason.trim().length === 0)
      ? "Tulisan pada label kurang jelas dan memerlukan semakan lanjut."
      : value.reviewReason;

  const candidateScanInput: Record<string, unknown> = {
    ...value,
    ...(medicineName !== undefined ? { medicineName } : {}),
    ...(dosageAmount !== undefined ? { dosageAmount } : {}),
    ...(mealRelation !== undefined ? { mealRelation } : {}),
    ...(derivedCourseCompletion !== undefined ? { courseCompletion: derivedCourseCompletion } : {}),
    ...(reviewReason !== undefined ? { reviewReason } : {}),
  };

  // Strip Pass 1 raw confidence/status fields before strict ScanResult check if out of range,
  // then normalize extraction_confidence explicitly below.
  delete candidateScanInput.verificationStatus;
  delete candidateScanInput.correctionsMade;
  delete candidateScanInput.confidence;

  const scanResult = normalizeScanResult(candidateScanInput);
  if (!scanResult) {
    return undefined;
  }

  const handwrittenIndication =
    typeof value.handwritten_indication === "string" && value.handwritten_indication.trim()
      ? value.handwritten_indication.trim()
      : typeof value.handwrittenIndication === "string" && value.handwrittenIndication.trim()
        ? value.handwrittenIndication.trim()
        : null;

  const rawOcrDrugName =
    typeof value.raw_ocr_drug_name === "string" && value.raw_ocr_drug_name.trim()
      ? value.raw_ocr_drug_name.trim()
      : scanResult.medicineName;

  const normalizedDrugName =
    typeof value.normalized_drug_name === "string" && value.normalized_drug_name.trim()
      ? value.normalized_drug_name.trim()
      : scanResult.medicineName;

  const drugClass = normalizeDrugClass(value.drug_class ?? value.drugClass);
  const checkboxStates = normalizeCheckboxStates(value.checkbox_states);

  let extractionConfidence = normalizeConfidence(value.extraction_confidence);
  if (extractionConfidence === undefined) {
    if (typeof value.extraction_confidence === "number" && Number.isFinite(value.extraction_confidence)) {
      extractionConfidence = Math.min(1, Math.max(0, value.extraction_confidence));
    } else {
      extractionConfidence = scanResult.needsReview ? 0.5 : 0.9;
    }
  }

  return {
    handwritten_indication: handwrittenIndication,
    raw_ocr_drug_name: rawOcrDrugName,
    normalized_drug_name: normalizedDrugName,
    drug_class: drugClass,
    dosage: scanResult.dosageAmount,
    meal_rule: scanResult.mealRelation,
    warnings: scanResult.warnings,
    must_finish_course: mustFinishBool || scanResult.courseCompletion === "must_finish",
    checkbox_states: checkboxStates,
    extraction_confidence: extractionConfidence,
    scanResult: {
      ...scanResult,
      handwrittenIndication,
      rawOcrDrugName,
      ...(drugClass !== "unknown" ? { drugClass } : {}),
    },
  };
}
