import { NextRequest } from "next/server";
import { isAlarmSlot } from "../../../../lib/alarm-types";
import { alarmRepository, getDueReminders } from "../../../../lib/alarm-service";
import { doseRepository, getMalaysiaDateString } from "../../../../lib/dose-service";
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

  const [settings, medicines, todayDoseLogs] = await Promise.all([
    alarmRepository.getSettings(),
    scheduleRepository.list(),
    doseRepository.listByDate(getMalaysiaDateString()),
  ]);

  const { nowMYT, dueReminders } = getDueReminders(settings, medicines, {
    windowMinutes,
    simulateSlot,
    takenDoseKeys: new Set(todayDoseLogs.map((log) => log.key)),
  });

  return json({ nowMYT, dueReminders });
}
