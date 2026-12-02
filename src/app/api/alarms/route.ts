import { isObject } from "../../../lib/scan-result";
import { isAlarmSlot, isValidTimeString, type AlarmSettings, type SlotAlarmConfig } from "../../../lib/alarm-types";
import { alarmRepository } from "../../../lib/alarm-service";

export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}

function applySlotPatch(existing: SlotAlarmConfig, patch: Record<string, unknown>): SlotAlarmConfig {
  return {
    slot: existing.slot,
    time: patch.time !== undefined && isValidTimeString(patch.time) ? patch.time : existing.time,
    enabled:
      patch.enabled !== undefined && typeof patch.enabled === "boolean"
        ? patch.enabled
        : existing.enabled,
  };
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

  const existing: AlarmSettings = await alarmRepository.getSettings();

  // Deep-merge: untouched slots and untouched fields keep their current values.
  const next: AlarmSettings = {
    ...existing,
    slots: {
      morning: existing.slots.morning,
      afternoon: existing.slots.afternoon,
      night: existing.slots.night,
    },
    updatedAt: new Date().toISOString(),
  };

  for (const [key, patch] of Object.entries(slotPatches)) {
    if (isAlarmSlot(key) && isObject(patch)) {
      next.slots[key] = applySlotPatch(next.slots[key], patch);
    }
  }

  const alarms = await alarmRepository.saveSettings(next);
  return json({ alarms });
}
