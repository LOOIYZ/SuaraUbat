import { Redis } from "@upstash/redis";
import type { AlarmSlot } from "./alarm-types";
import { PUSH_SLOTS, type PushSyncPayload, type StoredPushDevice } from "./push-types";

/**
 * Redis-backed push device registry (Upstash REST). Keys:
 *   push:device:<deviceId>  — StoredPushDevice JSON, 60-day sliding TTL
 *   push:due:<HH:MM>        — Set of "<deviceId>:<slot>" due-bucket entries
 *
 * The client is injectable so tests can supply an in-memory fake; production
 * reads UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN and stays dormant
 * (configured: false) when they are unset, so the app runs local-only.
 */

export const PUSH_DEVICE_TTL_SECONDS = 5_184_000; // 60 days, sliding on each sync.

function deviceKey(deviceId: string): string {
  return `push:device:${deviceId}`;
}

function dueKey(time: string): string {
  return `push:due:${time}`;
}

function member(deviceId: string, slot: AlarmSlot): string {
  return `${deviceId}:${slot}`;
}

/** Subset of @upstash/redis used by the push store (keeps the fake trivial). */
export interface PushRedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  set(key: string, value: string, options: { ex: number }): Promise<unknown>;
  sadd(key: string, ...members: string[]): Promise<unknown>;
  srem(key: string, ...members: string[]): Promise<unknown>;
  del(key: string): Promise<unknown>;
  sunion(...keys: string[]): Promise<string[]>;
}

function createUpstashClient(): PushRedisLike | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  try {
    return new Redis({ url, token }) as unknown as PushRedisLike;
  } catch {
    // Malformed env values (quotes, whitespace, redis:// scheme) must not
    // crash the route; surface as "not configured" instead.
    console.error("Invalid UPSTASH_REDIS_REST_URL/TOKEN: check for quotes or whitespace.");
    return null;
  }
}

export class PushStoreError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

export class PushStore {
  private readonly redis: PushRedisLike | null;

  constructor(redis?: PushRedisLike | null) {
    this.redis = redis !== undefined ? redis : createUpstashClient();
  }

  get configured(): boolean {
    return this.redis !== null;
  }

  private requireRedis(): PushRedisLike {
    if (!this.redis) {
      throw new PushStoreError("Push storage is not configured.", 503);
    }
    return this.redis;
  }

  async getDevice(deviceId: string): Promise<StoredPushDevice | null> {
    const redis = this.requireRedis();
    const raw: unknown = await redis.get(deviceKey(deviceId));
    if (!raw) return null;
    if (typeof raw === "object") {
      return raw as StoredPushDevice;
    }
    if (typeof raw !== "string") return null;
    try {
      return JSON.parse(raw) as StoredPushDevice;
    } catch {
      return null;
    }
  }

  /**
   * Writes the device record and maintains the due buckets:
   * moves "<deviceId>:<slot>" between push:due:<HH:MM> sets when the alarm
   * time changes or the slot empties, resetting lastSentDate[slot] only when
   * the time changed (a later time may legitimately fire again today).
   */
  async upsertDevice(payload: PushSyncPayload): Promise<StoredPushDevice> {
    const redis = this.requireRedis();
    const existing = await this.getDevice(payload.deviceId);

    const lastSentDate: Partial<Record<AlarmSlot, string>> = {};
    for (const slot of PUSH_SLOTS) {
      const oldSlot = existing?.slots?.[slot];
      const newSlot = payload.slots[slot];
      const activeBefore = Boolean(oldSlot?.enabled && oldSlot.medicines.length > 0);
      const activeNow = newSlot.enabled && newSlot.medicines.length > 0;
      if (oldSlot && existing && activeBefore) {
        if (oldSlot.time !== newSlot.time || !activeNow) {
          // Remove the stale bucket entry: the alarm time changed, or the
          // slot was disabled/emptied. A time change also resets lastSentDate
          // so a newly chosen later time can still fire today.
          await redis.srem(dueKey(oldSlot.time), member(payload.deviceId, slot));
        } else if (existing.lastSentDate?.[slot]) {
          lastSentDate[slot] = existing.lastSentDate[slot];
        }
      }
      if (activeNow) {
        await redis.sadd(dueKey(newSlot.time), member(payload.deviceId, slot));
      }
    }

    const stored: StoredPushDevice = {
      ...payload,
      lastSentDate,
      updatedAt: new Date().toISOString(),
    };
    await redis.set(deviceKey(payload.deviceId), JSON.stringify(stored), {
      ex: PUSH_DEVICE_TTL_SECONDS,
    });
    return stored;
  }

  async removeDevice(deviceId: string): Promise<void> {
    const redis = this.requireRedis();
    const existing = await this.getDevice(deviceId);
    if (existing) {
      for (const slot of PUSH_SLOTS) {
        const slotConfig = existing.slots?.[slot];
        if (slotConfig) {
          await redis.srem(dueKey(slotConfig.time), member(deviceId, slot));
        }
      }
    }
    await redis.del(deviceKey(deviceId));
  }

  /** Single SUNION across the 3 catch-up minute buckets (1 command when idle). */
  async sunDueBuckets(times: string[]): Promise<string[]> {
    const redis = this.requireRedis();
    if (times.length === 0) return [];
    const keys = [...new Set(times.map(dueKey))];
    const members = await redis.sunion(...keys);
    return members ?? [];
  }

  async removeBucketEntry(time: string, deviceId: string, slot: AlarmSlot): Promise<void> {
    const redis = this.requireRedis();
    await redis.srem(dueKey(time), member(deviceId, slot));
  }

  async saveDevice(device: StoredPushDevice): Promise<void> {
    const redis = this.requireRedis();
    await redis.set(deviceKey(device.deviceId), JSON.stringify(device), {
      ex: PUSH_DEVICE_TTL_SECONDS,
    });
  }
}

let pushStore: PushStore | null = null;

export function getPushStore(): PushStore {
  if (!pushStore) pushStore = new PushStore();
  return pushStore;
}
