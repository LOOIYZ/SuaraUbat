import { type NextRequest } from "next/server";
import { type PushSenderLike } from "../../../../lib/push-cron";
import { createWebPushSender, formatWebPushError } from "../../../../lib/push-sender";
import { getPushStore } from "../../../../lib/push-store";
import { PUSH_DEVICE_ID_PATTERN, PUSH_SLOTS } from "../../../../lib/push-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest): Promise<Response> {
  const store = getPushStore();
  if (!store.configured) {
    return json(
      { ok: false, configured: false, error: "Upstash Redis is not configured on the server." },
      503,
    );
  }

  let sender: PushSenderLike | null;
  try {
    sender = createWebPushSender();
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Invalid VAPID configuration.";
    console.error("Test push VAPID setup failed:", message);
    return json({ ok: false, error: `Invalid VAPID configuration: ${message}` }, 500);
  }

  if (!sender) {
    return json({ ok: false, configured: false, error: "VAPID keys are missing on the server." }, 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Body must be valid JSON." }, 400);
  }

  const deviceId =
    typeof body === "object" && body !== null && typeof (body as { deviceId?: unknown }).deviceId === "string"
      ? (body as { deviceId: string }).deviceId
      : null;
  if (!deviceId || !PUSH_DEVICE_ID_PATTERN.test(deviceId)) {
    return json({ ok: false, error: "Body must include a valid deviceId." }, 400);
  }

  const device = await store.getDevice(deviceId);
  if (!device) {
    return json(
      { ok: false, error: "Device is not registered in Redis yet. Tap Enable Alerts first." },
      404,
    );
  }

  const activeSlots = PUSH_SLOTS.filter((slot) => {
    const cfg = device.slots[slot];
    return Boolean(cfg?.enabled && cfg.medicines.length > 0);
  }).length;

  const payload = JSON.stringify({
    title: "SuaraUbat · Test Notification",
    body: "Background alerts are working! Reminders will arrive even when the website is closed.",
    tag: "suaraubat-test",
    url: "/reminders",
  });

  try {
    await sender.sendNotification(device.subscription, payload, { TTL: 60, urgency: "high" });
    return json({ ok: true, activeSlots });
  } catch (cause) {
    const formatted = formatWebPushError(cause);
    console.error(`Test push failed for ${deviceId}:`, formatted.message);
    if (formatted.statusCode === 404 || formatted.statusCode === 410) {
      await store.removeDevice(deviceId);
      return json(
        {
          ok: false,
          statusCode: formatted.statusCode,
          error: "Push subscription expired or invalid. Tap Enable Alerts again to re-register.",
        },
        410,
      );
    }
    return json(
      { ok: false, statusCode: formatted.statusCode, error: formatted.message },
      502,
    );
  }
}
