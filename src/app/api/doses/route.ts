import { NextRequest } from "next/server";
import { isObject } from "../../../lib/scan-result";
import { isValidDateString } from "../../../lib/dose-types";
import {
  buildDailyDoseSummary,
  doseRepository,
  getMalaysiaDateString,
  isScheduleSlot,
} from "../../../lib/dose-service";
import { scheduleRepository } from "../../../lib/schedule-route-helpers";

export const dynamic = "force-dynamic";

function json(body: Record<string, unknown> | object, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}

async function buildSummary(date: string) {
  const [medicines, logs] = await Promise.all([
    scheduleRepository.list(),
    doseRepository.listByDate(date),
  ]);
  return buildDailyDoseSummary(date, medicines, logs);
}

export async function GET(request: NextRequest): Promise<Response> {
  const rawDate = request.nextUrl.searchParams.get("date");
  let date: string;
  if (rawDate === null) {
    date = getMalaysiaDateString();
  } else if (isValidDateString(rawDate)) {
    date = rawDate;
  } else {
    return errorJson("date must be a valid YYYY-MM-DD calendar date.", 400);
  }

  return json(await buildSummary(date));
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

  const { medicineId, slot, date: rawDate } = body;
  if (typeof medicineId !== "string" || medicineId.length === 0) {
    return errorJson("medicineId must be a non-empty string.", 400);
  }
  if (!isScheduleSlot(slot)) {
    return errorJson(
      "slot must be one of: morning, afternoon, evening, night, as_needed.",
      400,
    );
  }

  let date: string;
  if (rawDate === undefined || rawDate === null) {
    date = getMalaysiaDateString();
  } else if (isValidDateString(rawDate)) {
    date = rawDate;
  } else {
    return errorJson("date must be a valid YYYY-MM-DD calendar date.", 400);
  }

  const medicines = await scheduleRepository.list();
  const medicine = medicines.find((entry) => entry.id === medicineId);
  if (!medicine) {
    return errorJson("Medicine not found", 404);
  }
  if (!medicine.slots.includes(slot)) {
    return errorJson("Medicine is not scheduled for this slot", 400);
  }

  const { log, alreadyTaken } = await doseRepository.markTaken({ date, medicineId, slot });
  const summary = await buildSummary(date);

  return json({ log, alreadyTaken, summary }, alreadyTaken ? 200 : 201);
}

export async function DELETE(request: NextRequest): Promise<Response> {
  const searchParams = request.nextUrl.searchParams;

  const medicineId = searchParams.get("medicineId");
  if (medicineId === null || medicineId.length === 0) {
    return errorJson("medicineId must be a non-empty string.", 400);
  }

  const slot = searchParams.get("slot");
  if (slot === null || !isScheduleSlot(slot)) {
    return errorJson(
      "slot must be one of: morning, afternoon, evening, night, as_needed.",
      400,
    );
  }

  const rawDate = searchParams.get("date");
  let date: string;
  if (rawDate === null) {
    date = getMalaysiaDateString();
  } else if (isValidDateString(rawDate)) {
    date = rawDate;
  } else {
    return errorJson("date must be a valid YYYY-MM-DD calendar date.", 400);
  }

  const removed = await doseRepository.unmarkTaken({ date, medicineId, slot });
  if (!removed) {
    return errorJson("Dose log not found", 404);
  }

  const summary = await buildSummary(date);
  return json({ undone: true, date, medicineId, slot, summary });
}
