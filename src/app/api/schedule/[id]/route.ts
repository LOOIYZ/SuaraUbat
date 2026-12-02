import { isObject } from "../../../../lib/scan-result";
import {
  containsIcNumber,
  isMealRelation,
  isScheduledMedicine,
  type ScheduledMedicine,
} from "../../../../lib/schedule-types";
import { normalizeTimingSlots } from "../../../../lib/schedule-service";
import { errorJson, getGroupedSchedule, json, scheduleRepository } from "../../../../lib/schedule-route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_DOSAGE_AMOUNT_LENGTH = 100;

type RouteContext = { params: Promise<{ id: string }> };

async function findMedicine(id: string): Promise<ScheduledMedicine | undefined> {
  const medicines = await scheduleRepository.list();
  return medicines.find((medicine) => medicine.id === id);
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson("Request body must be valid JSON.", 400);
  }

  if (!isObject(body) || Object.keys(body).length === 0) {
    return errorJson(
      "Request body must be a JSON object with at least one field to update.",
      400,
    );
  }

  const existing = await findMedicine(id);
  if (!existing) {
    return errorJson("Medicine not found.", 404);
  }

  const { dosageAmount, timingSlots, mealRelation, slots } = body;
  const keys = Object.keys(body);
  const allowedKeys = new Set(["dosageAmount", "slots", "timingSlots", "mealRelation"]);
  if (keys.some((key) => !allowedKeys.has(key))) {
    return errorJson(
      "Only dosageAmount, slots, and mealRelation can be updated.",
      400,
    );
  }

  let nextDosage = existing.dosageAmount;
  if (dosageAmount !== undefined) {
    if (typeof dosageAmount !== "string" || dosageAmount.trim().length === 0) {
      return errorJson("dosageAmount must be a non-empty string.", 400);
    }
    nextDosage = dosageAmount.trim().slice(0, MAX_DOSAGE_AMOUNT_LENGTH);
  }

  let nextSlots = existing.slots;
  const rawSlots = timingSlots ?? slots;
  if (rawSlots !== undefined) {
    if (
      !Array.isArray(rawSlots) ||
      rawSlots.some((slot: unknown) => typeof slot !== "string")
    ) {
      return errorJson("slots must be an array of strings.", 400);
    }
    nextSlots = normalizeTimingSlots(rawSlots);
  }

  let nextMealRelation = existing.mealRelation;
  if (mealRelation !== undefined) {
    if (!isMealRelation(mealRelation)) {
      return errorJson("mealRelation must be one of: before_meal, after_meal, anytime.", 400);
    }
    nextMealRelation = mealRelation;
  }

  if (containsIcNumber(nextDosage)) {
    return errorJson("Medicine fields must not contain IC numbers or personal data.", 400);
  }

  const updated: ScheduledMedicine = {
    ...existing,
    dosageAmount: nextDosage,
    slots: nextSlots,
    mealRelation: nextMealRelation,
    updatedAt: new Date().toISOString(),
  };

  if (!isScheduledMedicine(updated)) {
    return errorJson("The update would produce an invalid medicine record.", 400);
  }

  try {
    await scheduleRepository.save(updated);
    const grouped = await getGroupedSchedule();
    return json({ medicine: updated, grouped });
  } catch {
    return errorJson("The schedule service could not update the medicine.", 500);
  }
}

export async function DELETE(_request: Request, context: RouteContext): Promise<Response> {
  const { id } = await context.params;

  try {
    const removed = await scheduleRepository.remove(id);
    if (!removed) {
      return errorJson("Medicine not found.", 404);
    }
    const grouped = await getGroupedSchedule();
    return json({ ok: true, grouped });
  } catch {
    return errorJson("The schedule service could not remove the medicine.", 500);
  }
}
