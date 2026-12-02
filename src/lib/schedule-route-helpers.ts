import { createJsonFileScheduleRepository, groupMedicinesBySlot } from "./schedule-service";
import type { GroupedSchedule } from "./schedule-types";

export const scheduleRepository = createJsonFileScheduleRepository();

export function json(body: Record<string, unknown> | Array<unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function getGroupedSchedule(): Promise<GroupedSchedule> {
  return groupMedicinesBySlot(await scheduleRepository.list());
}
