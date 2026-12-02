import { NextRequest } from "next/server";
import { isAlarmSlot } from "../../../../lib/alarm-types";
import { alarmRepository, getDueReminders } from "../../../../lib/alarm-service";
import {
  doseRepository,
  getMalaysiaDateString,
  getPreviousMalaysiaDateString,
} from "../../../../lib/dose-service";
import { scheduleRepository } from "../../../../lib/schedule-route-helpers";

export const dynamic = "force-dynamic";

const WINDOW_MINUTES_PATTERN = /^\d+$/;

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}

export async function GET(request: NextRequest): Promise<Response> {
  const searchParams = request.nextUrl.searchParams;

  const rawSimulateSlot = searchParams.get("simulateSlot");
  if (rawSimulateSlot !== null && !isAlarmSlot(rawSimulateSlot)) {
    return errorJson("simulateSlot must be one of: morning, afternoon, night.", 400);
  }
  const simulateSlot = rawSimulateSlot ?? undefined;

  const rawWindowMinutes = searchParams.get("windowMinutes");
  let windowMinutes: number | undefined;
  if (rawWindowMinutes !== null) {
    if (!WINDOW_MINUTES_PATTERN.test(rawWindowMinutes)) {
      return errorJson("windowMinutes must be an integer.", 400);
    }
    const parsed = Number.parseInt(rawWindowMinutes, 10);
    if (parsed < 1 || parsed > 180) {
      return errorJson("windowMinutes must be between 1 and 180.", 400);
    }
    windowMinutes = parsed;
  }

  // One captured moment drives every Asia/Kuala_Lumpur calculation in this
  // request, so logs and reminder logic can never disagree about "today".
  const now = new Date();
  const todayDate = getMalaysiaDateString(now);
  const previousDate = getPreviousMalaysiaDateString(now);

  // An alarm whose window wraps midnight belongs to yesterday's occurrence,
  // so logs for both dates must be available to the due calculation.
  const [settings, medicines, todayLogs, previousLogs] = await Promise.all([
    alarmRepository.getSettings(),
    scheduleRepository.list(),
    doseRepository.listByDate(todayDate),
    doseRepository.listByDate(previousDate),
  ]);

  const { nowMYT, dueReminders } = getDueReminders(settings, medicines, {
    now,
    windowMinutes,
    simulateSlot,
    doseLogsByDate: new Map([
      [todayDate, todayLogs],
      [previousDate, previousLogs],
    ]),
  });

  return json({ nowMYT, dueReminders });
}
