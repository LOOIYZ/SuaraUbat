import { isObject } from "../../../lib/scan-result";
import {
  containsIcNumber,
  isMealRelation,
  isValidPhotoDataUrl,
  type MealRelation,
  type ScheduledMedicine,
} from "../../../lib/schedule-types";
import { normalizeTimingSlots, groupMedicinesBySlot } from "../../../lib/schedule-service";
import {
  errorJson,
  getGroupedSchedule,
  json,
  scheduleRepository,
} from "../../../lib/schedule-route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MEDICINE_NAME_LENGTH = 200;
const MAX_DOSAGE_AMOUNT_LENGTH = 100;

export async function GET(): Promise<Response> {
  try {
    const medicines = await scheduleRepository.list();
    const grouped = groupMedicinesBySlot(medicines);
    return json({ medicines, grouped });
  } catch {
    return errorJson("The schedule service is unavailable.", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson("Request body must be valid JSON.", 400);
  }

  if (!isObject(body)) {
    return errorJson("Request body must be a JSON object.", 400);
  }

  const { medicineName, dosageAmount, timingSlots, mealRelation, photoDataUrl } = body;

  if (typeof medicineName !== "string" || medicineName.trim().length === 0) {
    return errorJson("medicineName must be a non-empty string.", 400);
  }
  if (typeof dosageAmount !== "string" || dosageAmount.trim().length === 0) {
    return errorJson("dosageAmount must be a non-empty string.", 400);
  }
  if (
    typeof timingSlots !== "string" &&
    !(Array.isArray(timingSlots) && timingSlots.every((slot: unknown) => typeof slot === "string"))
  ) {
    return errorJson("timingSlots must be an array of strings.", 400);
  }
  if (mealRelation !== undefined && !isMealRelation(mealRelation)) {
    return errorJson(
      "mealRelation must be one of: before_meal, after_meal, anytime.",
      400,
    );
  }
  if (photoDataUrl !== undefined && !isValidPhotoDataUrl(photoDataUrl)) {
    return errorJson("photoDataUrl must be a valid base64 JPEG, PNG, or WebP image.", 400);
  }

  const name = medicineName.trim().slice(0, MAX_MEDICINE_NAME_LENGTH);
  const dosage = dosageAmount.trim().slice(0, MAX_DOSAGE_AMOUNT_LENGTH);
  if (containsIcNumber(name, dosage)) {
    return errorJson("Medicine fields must not contain IC numbers or personal data.", 400);
  }

  const slots = normalizeTimingSlots(
    typeof timingSlots === "string" ? [timingSlots] : (timingSlots as string[]),
  );
  const relation: MealRelation = mealRelation ?? "anytime";

  const now = new Date().toISOString();
  const medicine: ScheduledMedicine = {
    id: crypto.randomUUID(),
    medicineName: name,
    dosageAmount: dosage,
    slots,
    mealRelation: relation,
    ...(photoDataUrl ? { photoDataUrl } : {}),
    createdAt: now,
    updatedAt: now,
  };

  try {
    await scheduleRepository.save(medicine);
    const grouped = await getGroupedSchedule();
    return json({ medicine, grouped }, 201);
  } catch {
    return errorJson("The schedule service could not save the medicine.", 500);
  }
}
