import { isObject } from "../../../lib/scan-result";
import { isAlarmSlot, isValidTimeString } from "../../../lib/alarm-types";
import { alarmRepository } from "../../../lib/alarm-service";

export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}

export async function GET(): Promise<Response> {
  const alarms = await alarmRepository.getSettings();
  return json({ alarms });
}

export async function PATCH(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson("Request body must be valid JSON.", 400);
  }

  if (!isObject(body)) {
    return errorJson("Request body must be a JSON object.", 400);
  }

  const slotPatches = body.slots;
  if (!isObject(slotPatches) || Object.keys(slotPatches).length === 0) {
    return errorJson("body.slots must be an object with at least one slot.", 400);
  }

  for (const key of Object.keys(slotPatches)) {
    if (!isAlarmSlot(key)) {
      return errorJson("body.slots keys must be one of: morning, afternoon, night.", 400);
    }

    const patch = slotPatches[key];
    if (!isObject(patch)) {
      return errorJson(`slots.${key} must be an object.`, 400);
    }

    const { time, enabled } = patch;
    if (time === undefined && enabled === undefined) {
      return errorJson(`slots.${key} must provide at least time or enabled.`, 400);
    }
    if (time !== undefined && !isValidTimeString(time)) {
      return errorJson(`slots.${key}.time must be a valid 24-hour "HH:mm" time.`, 400);
    }
    if (enabled !== undefined && typeof enabled !== "boolean") {
      return errorJson(`slots.${key}.enabled must be a boolean.`, 400);
    }
  }

  // The repository merges the validated patches onto the latest settings under
  // its write lock, so concurrent PATCHes cannot overwrite each other.
  // Every entry above has passed isObject + field validation, so the value
  // shape is narrowed from unknown to a slot patch record here.
  const validatedPatches: Record<string, Record<string, unknown>> = {};
  for (const [key, patch] of Object.entries(slotPatches)) {
    if (isAlarmSlot(key) && isObject(patch)) {
      validatedPatches[key] = patch;
    }
  }
  const alarms = await alarmRepository.applySlotPatches(validatedPatches);
  return json({ alarms });
}
