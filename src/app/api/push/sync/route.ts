import { type NextRequest } from "next/server";
import { PUSH_PAYLOAD_MAX_BYTES, isPushSyncPayload, PUSH_DEVICE_ID_PATTERN } from "../../../../lib/push-types";
import { getPushStore, PushStoreError } from "../../../../lib/push-store";

export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}

export async function POST(request: NextRequest): Promise<Response> {
  const store = getPushStore();
  if (!store.configured) {
    return json({ ok: false, configured: false }, 503);
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return errorJson("Could not read request body.", 400);
  }
  if (raw.length > PUSH_PAYLOAD_MAX_BYTES) {
    return errorJson("Payload too large.", 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return errorJson("Body must be valid JSON.", 400);
  }
  if (!isPushSyncPayload(body)) {
    return errorJson("Body must be a valid push sync payload.", 400);
  }

  try {
    await store.upsertDevice(body);
    return json({ ok: true });
  } catch (cause) {
    if (cause instanceof PushStoreError) return errorJson(cause.message, cause.status);
    return errorJson("Could not save push state.", 500);
  }
}

export async function DELETE(request: NextRequest): Promise<Response> {
  const store = getPushStore();
  if (!store.configured) {
    return json({ ok: false, configured: false }, 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson("Body must be valid JSON.", 400);
  }
  const deviceId =
    typeof body === "object" && body !== null && typeof (body as { deviceId?: unknown }).deviceId === "string"
      ? (body as { deviceId: string }).deviceId
      : null;
  if (!deviceId || !PUSH_DEVICE_ID_PATTERN.test(deviceId)) {
    return errorJson("Body must include a valid deviceId.", 400);
  }

  try {
    await store.removeDevice(deviceId);
    return json({ ok: true });
  } catch (cause) {
    if (cause instanceof PushStoreError) return errorJson(cause.message, cause.status);
    return errorJson("Could not remove push state.", 500);
  }
}
