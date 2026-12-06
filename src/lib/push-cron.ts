import { isAlarmSlot, type AlarmSlot } from "./alarm-types";
import { getMalaysiaDateString, getMalaysiaTimeParts, getPreviousMalaysiaDateString } from "./local-store";
import { formatPushNotificationBody, formatPushNotificationTitle, pushNotificationUrl } from "./push-copy";
import type { PushStore } from "./push-store";

/**
 * Cron worker: checks the 3-minute Malaysia-time due buckets and fires web
 * push notifications. Kept free of Next.js imports so tests can exercise the
 * full window/dedupe/prune logic with an in-memory Redis and a fake sender.
 */

/** Web Push sender injectable for tests. */
export interface PushSenderLike {
  sendNotification(
    subscription: unknown,
    payload: string,
    options: { TTL: number; urgency: "very-low" | "low" | "normal" | "high" },
  ): Promise<unknown>;
}

interface WebPushErrorShape {
  statusCode?: number;
  body?: string;
  message?: string;
}

function isWebPushError(cause: unknown): cause is WebPushErrorShape {
  return cause instanceof Error && "statusCode" in cause && typeof (cause as WebPushErrorShape).statusCode === "number";
}

function describePushError(cause: unknown): string {
  if (isWebPushError(cause)) {
    const body = typeof cause.body === "string" && cause.body.trim() ? ` (${cause.body.trim().slice(0, 120)})` : "";
    return `HTTP ${cause.statusCode}${body}`;
  }
  return cause instanceof Error ? cause.message : "Unknown push error";
}

/** "HH:MM" bucket labels for now and the previous two minutes (MYT). */
export function catchUpBuckets(now: Date): string[] {
  const buckets: string[] = [];
  for (const offsetMs of [0, -60_000, -120_000]) {
    const parts = getMalaysiaTimeParts(new Date(now.getTime() + offsetMs));
    buckets.push(`${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`);
  }
  return buckets;
}

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map((part) => Number.parseInt(part, 10));
  return h * 60 + m;
}

export type CronResult = {
  checkedBuckets: string[];
  sent: number;
  pruned: number;
  failed: number;
  errors?: string[];
};

export async function runPushCron(
  store: PushStore,
  sender: PushSenderLike | null,
  now = new Date(),
): Promise<CronResult> {
  const checkedBuckets = catchUpBuckets(now);
  const result: CronResult = { checkedBuckets, sent: 0, pruned: 0, failed: 0 };
  if (!sender) return result;

  const entries = await store.sunDueBuckets(checkedBuckets);
  if (entries.length === 0) return result;

  // Group by device so each record is fetched at most once.
  const byDevice = new Map<string, AlarmSlot[]>();
  for (const entry of entries) {
    const separator = entry.lastIndexOf(":");
    if (separator <= 0) continue;
    const deviceId = entry.slice(0, separator);
    const slot = entry.slice(separator + 1);
    if (!isAlarmSlot(slot)) continue;
    const slots = byDevice.get(deviceId) ?? [];
    slots.push(slot);
    byDevice.set(deviceId, slots);
  }

  const todayMYT = getMalaysiaDateString(now);

  for (const [deviceId, slots] of byDevice) {
    const device = await store.getDevice(deviceId);
    if (!device) {
      // TTL expired: prune the stale bucket members.
      for (const slot of slots) {
        for (const bucket of checkedBuckets) {
          await store.removeBucketEntry(bucket, deviceId, slot);
        }
      }
      result.pruned += slots.length;
      continue;
    }

    for (const slot of slots) {
      const slotConfig = device.slots[slot];
      if (!slotConfig) continue;

      if (!slotConfig.enabled || slotConfig.medicines.length === 0) {
        // The sync payload outranks the stale bucket entry.
        await store.removeBucketEntry(slotConfig.time, deviceId, slot);
        result.pruned += 1;
        continue;
      }

      const scheduledMinutes = toMinutes(slotConfig.time);
      const nowParts = getMalaysiaTimeParts(now);
      const nowMinutes = nowParts.hour * 60 + nowParts.minute;
      // Midnight wrap: a slot scheduled late yesterday that is still inside
      // the catch-up window belongs to yesterday's occurrence.
      const occurrenceDate =
        scheduledMinutes > nowMinutes ? getPreviousMalaysiaDateString(now) : todayMYT;

      if (device.lastSentDate?.[slot] === occurrenceDate) continue;
      if (device.todayDateMYT === occurrenceDate && slotConfig.allTakenForToday) continue;

      const payload = JSON.stringify({
        title: formatPushNotificationTitle(device.uiLang, slot, slotConfig.time),
        body: formatPushNotificationBody(slotConfig.medicines),
        tag: `suaraubat-${slot}`,
        slot,
        url: pushNotificationUrl(slot),
      });

      try {
        await sender.sendNotification(device.subscription, payload, { TTL: 900, urgency: "high" });
        device.lastSentDate[slot] = occurrenceDate;
        await store.saveDevice(device);
        result.sent += 1;
      } catch (cause) {
        if (isWebPushError(cause) && (cause.statusCode === 404 || cause.statusCode === 410)) {
          await store.removeDevice(deviceId);
          result.pruned += 1;
          break; // Device record is gone; skip its remaining slots.
        }
        const detail = describePushError(cause);
        console.error(`Web Push send failed for ${deviceId}:${slot}:`, detail);
        result.failed += 1;
        if (!result.errors) result.errors = [];
        if (result.errors.length < 10) result.errors.push(`${slot}: ${detail}`);
      }
    }
  }

  return result;
}
