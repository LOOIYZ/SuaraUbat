// Unit tests for the web-push layer: payload validation, Redis due-bucket
// indexing, the 3-minute cron catch-up/dedup window, already-taken
// suppression, and dead-subscription pruning. Same zero-dependency approach
// as local-store.test.mjs: compile the TypeScript with the project's own tsc
// into a temp directory, import, assert with node:assert. No real Redis and
// no network: every test injects an in-memory Redis mock plus a fake sender.
//
// Rerun with: node tests/push-store.test.mjs

import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = path.join(repoRoot, ".data", "tests", "build-push");

async function compileTypeScript() {
  await fs.rm(buildDir, { recursive: true, force: true });
  const tscJs = path.join(repoRoot, "node_modules", "typescript", "bin", "tsc");
  const { status, stderr } = spawnSync(process.execPath, [
    tscJs,
    "--module",
    "nodenext",
    "--moduleResolution",
    "nodenext",
    "--target",
    "es2022",
    "--lib",
    "es2022,dom",
    "--outDir",
    buildDir,
    "--skipLibCheck",
    "src/lib/push-types.ts",
    "src/lib/push-copy.ts",
    "src/lib/push-store.ts",
    "src/lib/push-cron.ts",
  ], { cwd: repoRoot });
  if (status !== 0) {
    throw new Error(`tsc failed (status ${status}): ${stderr}`);
  }
}

// ---------------------------------------------------------------------------
// In-memory Redis mock
// ---------------------------------------------------------------------------

class MemoryRedis {
  constructor() {
    this.strings = new Map(); // key -> { value, ex }
    this.sets = new Map(); // key -> Set<string>
  }

  async get(key) {
    const entry = this.strings.get(key);
    return entry ? entry.value : null;
  }

  async set(key, value, options) {
    this.strings.set(key, { value, ex: options?.ex });
  }

  async sadd(key, ...members) {
    if (!this.sets.has(key)) this.sets.set(key, new Set());
    for (const member of members) this.sets.get(key).add(member);
  }

  async srem(key, ...members) {
    const set = this.sets.get(key);
    if (!set) return;
    for (const member of members) set.delete(member);
  }

  async del(key) {
    this.strings.delete(key);
    this.sets.delete(key);
  }

  async sunion(...keys) {
    const union = new Set();
    for (const key of keys) {
      const set = this.sets.get(key);
      if (set) for (const member of set) union.add(member);
    }
    return [...union];
  }

  bucket(time) {
    return [...(this.sets.get(`push:due:${time}`) ?? [])];
  }
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makePayload(overrides = {}) {
  return {
    deviceId: "testdevice01",
    subscription: {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
      expirationTime: null,
      keys: { p256dh: "BPk publicKeyBase64UrlEncodedString", auth: "authSecret12" },
    },
    uiLang: "en",
    todayDateMYT: "2026-12-06",
    slots: {
      morning: {
        enabled: true,
        time: "08:00",
        allTakenForToday: false,
        medicines: [{ medicineName: "Metformin 500mg", dosageAmount: "1 biji" }],
      },
      afternoon: {
        enabled: true,
        time: "13:00",
        allTakenForToday: false,
        medicines: [{ medicineName: "Amlodipine 5mg", dosageAmount: "1 biji" }],
      },
      night: {
        enabled: false,
        time: "20:00",
        allTakenForToday: false,
        medicines: [],
      },
    },
    ...overrides,
  };
}

// A fixed clock that behaves like a Malaysia-time Date for runPushCron.
// MYT is UTC+8 with no DST.
function mytDate(dateString, hh, mm) {
  const [y, m, d] = dateString.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh - 8, mm, 0, 0));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function main() {
  await compileTypeScript();
  const types = await import(pathToFileURL(path.join(buildDir, "push-types.js")).href);
  const storeModule = await import(pathToFileURL(path.join(buildDir, "push-store.js")).href);
  const cronModule = await import(pathToFileURL(path.join(buildDir, "push-cron.js")).href);
  const { PushStore } = storeModule;
  const { runPushCron } = cronModule;

  const tests = [];
  const test = (name, fn) => tests.push({ name, fn });

  test("payload validation: rejects invalid payloads", () => {
    assert.equal(types.isPushSyncPayload(makePayload()), true, "baseline fixture must pass");

    const bad = [
      ["missing deviceId", makePayload({ deviceId: "short" })],
      ["non-https endpoint", { ...makePayload(), subscription: { ...makePayload().subscription, endpoint: "http://example.com" } }],
      ["invalid uiLang", makePayload({ uiLang: "yue" })],
      ["invalid date", makePayload({ todayDateMYT: "2026-13-45" })],
      ["invalid time", { ...makePayload(), slots: { ...makePayload().slots, morning: { ...makePayload().slots.morning, time: "25:00" } } }],
    ];
    for (const [label, payload] of bad) {
      assert.equal(types.isPushSyncPayload(payload), false, `expected rejection: ${label}`);
    }

    const base = makePayload();
    assert.equal(
      types.isPushSyncPayload({ ...base, slots: { ...base.slots, morning: { ...base.slots.morning, medicines: [{ ...base.slots.morning.medicines[0], photoDataUrl: "data:image/png;base64,AAAA" }] } } }),
      false,
      "photoDataUrl must be rejected",
    );
    assert.equal(
      types.isPushSyncPayload({ ...base, slots: { ...base.slots, morning: { ...base.slots.morning, medicines: [{ medicineName: "Tan IC 900101011234", dosageAmount: "1 biji" }] } } }),
      false,
      "IC numbers must be rejected",
    );
  });

  test("upsertDevice indexes buckets and moves them on time change", async () => {
    const redis = new MemoryRedis();
    const store = new PushStore(redis);
    const payload = makePayload();
    const stored = await store.upsertDevice(payload);

    assert.deepEqual(redis.bucket("08:00"), ["testdevice01:morning"]);
    assert.deepEqual(redis.bucket("13:00"), ["testdevice01:afternoon"]);
    assert.deepEqual(redis.bucket("20:00"), [], "disabled slot must not be indexed");
    assert.equal(stored.lastSentDate.morning, undefined);

    // Change the morning time: bucket entry moves, lastSentDate resets.
    await store.upsertDevice({
      ...payload,
      slots: { ...payload.slots, morning: { ...payload.slots.morning, time: "09:30" } },
    });
    assert.deepEqual(redis.bucket("08:00"), [], "old bucket entry removed");
    assert.deepEqual(redis.bucket("09:30"), ["testdevice01:morning"]);

    // Disable the afternoon slot: bucket entry removed.
    await store.upsertDevice({
      ...payload,
      slots: {
        ...payload.slots,
        morning: { ...payload.slots.morning, time: "09:30" },
        afternoon: { ...payload.slots.afternoon, enabled: false, medicines: [] },
      },
    });
    assert.deepEqual(redis.bucket("13:00"), []);
  });

  test("removeDevice cleans up buckets and record", async () => {
    const redis = new MemoryRedis();
    const store = new PushStore(redis);
    const payload = makePayload();
    await store.upsertDevice(payload);

    await store.removeDevice(payload.deviceId);
    assert.equal(await store.getDevice(payload.deviceId), null);
    assert.deepEqual(redis.bucket("08:00"), []);
    assert.deepEqual(redis.bucket("13:00"), []);
  });

  test("cron catch-up: fires once within the 3-minute window, dedupes after", async () => {
    const redis = new MemoryRedis();
    const store = new PushStore(redis);
    const payload = makePayload({ slots: { ...makePayload().slots, afternoon: { ...makePayload().slots.afternoon, enabled: false, medicines: [] }, night: { ...makePayload().slots.night, enabled: false, medicines: [] } } });
    await store.upsertDevice(payload);

    const sent = [];
    const sender = {
      sendNotification: async (subscription, body, options) => {
        sent.push({ subscription, body: JSON.parse(body), options });
      },
    };

    // First tick: exactly on time.
    let result = await runPushCron(store, sender, mytDate("2026-12-06", 8, 0));
    assert.equal(result.sent, 1, "first tick sends");
    const notif = sent[0].body;
    assert.match(notif.title, /Morning/i);
    assert.match(notif.title, /8:00/);
    assert.equal(notif.slot, "morning");
    assert.equal(notif.tag, "suaraubat-morning");
    assert.equal(notif.url, "/today?remind=morning");
    assert.match(notif.body, /Metformin 500mg — 1 biji/);
    assert.equal(sender === null ? null : sent[0].options.urgency, "high");

    // Second tick: 1 minute late (still inside catch-up) must NOT resend.
    result = await runPushCron(store, sender, mytDate("2026-12-06", 8, 1));
    assert.equal(result.sent, 0, "dedupe via lastSentDate");
    assert.equal(sent.length, 1);

    // Third tick: 2 minutes late, still no resend.
    result = await runPushCron(store, sender, mytDate("2026-12-06", 8, 2));
    assert.equal(result.sent, 0);

    // Next day: sends again (occurrence date changed).
    result = await runPushCron(store, sender, mytDate("2026-12-07", 8, 0));
    assert.equal(result.sent, 1, "next day re-arms");
    assert.equal(sent.length, 2);
  });

  test("cron: all-taken suppression skips sending", async () => {
    const redis = new MemoryRedis();
    const store = new PushStore(redis);
    const payload = makePayload({
      slots: {
        ...makePayload().slots,
        afternoon: { ...makePayload().slots.afternoon, enabled: false, medicines: [] },
        night: { ...makePayload().slots.night, enabled: false, medicines: [] },
        morning: { ...makePayload().slots.morning, allTakenForToday: true },
      },
    });
    await store.upsertDevice(payload);

    let sends = 0;
    const sender = { sendNotification: async () => { sends += 1; } };
    const result = await runPushCron(store, sender, mytDate("2026-12-06", 8, 0));
    assert.equal(result.sent, 0, "all-taken slot suppressed");
    assert.equal(sends, 0);
  });

  test("cron: midnight wrap attributes the occurrence to yesterday", async () => {
    const redis = new MemoryRedis();
    const store = new PushStore(redis);
    // Night slot at 23:59; cron fires at 00:01 the next day (2 minutes late).
    const payload = makePayload({
      slots: {
        ...makePayload().slots,
        morning: { ...makePayload().slots.morning, enabled: false, medicines: [] },
        afternoon: { ...makePayload().slots.afternoon, enabled: false, medicines: [] },
        night: { enabled: true, time: "23:59", allTakenForToday: false, medicines: [{ medicineName: "Metformin 500mg", dosageAmount: "1 biji" }] },
      },
      todayDateMYT: "2026-12-06",
    });
    await store.upsertDevice(payload);

    const sent = [];
    const sender = { sendNotification: async (sub, body) => { sent.push(JSON.parse(body)); } };
    // Client synced "2026-12-06" as todayDateMYT; occurrence is 2026-12-06.
    let result = await runPushCron(store, sender, mytDate("2026-12-07", 0, 1));
    assert.equal(result.sent, 1, "midnight wrap sends");
    assert.equal(sent[0].slot, "night");

    // Same wrap again immediately: deduped against yesterday's occurrence.
    result = await runPushCron(store, sender, mytDate("2026-12-07", 0, 2));
    assert.equal(result.sent, 0, "no duplicate for wrapped occurrence");
  });

  test("cron: 404/410 dead subscriptions are pruned", async () => {
    const redis = new MemoryRedis();
    const store = new PushStore(redis);
    const payload = makePayload({
      slots: {
        ...makePayload().slots,
        afternoon: { ...makePayload().slots.afternoon, enabled: false, medicines: [] },
        night: { ...makePayload().slots.night, enabled: false, medicines: [] },
      },
    });
    await store.upsertDevice(payload);

    const dead = new Error("Registration gone");
    dead.statusCode = 410;
    const sender = { sendNotification: async () => { throw dead; } };

    const result = await runPushCron(store, sender, mytDate("2026-12-06", 8, 0));
    assert.equal(result.pruned, 1, "dead subscription pruned");
    assert.equal(await store.getDevice(payload.deviceId), null, "device record deleted");
    assert.deepEqual(redis.bucket("08:00"), [], "bucket cleaned up");
  });

  test("cron: empty buckets cost one idle SUNION and send nothing", async () => {
    const redis = new MemoryRedis();
    const store = new PushStore(redis);
    let sunionCalls = 0;
    const countingRedis = Object.create(redis);
    countingRedis.sunion = async (...keys) => {
      sunionCalls += 1;
      return redis.sunion(...keys);
    };
    const sender = { sendNotification: async () => { throw new Error("must not send"); } };
    const result = await runPushCron(new PushStore(countingRedis), sender, mytDate("2026-12-06", 3, 0));
    assert.equal(result.sent, 0);
    assert.equal(sunionCalls, 1, "exactly one SUNION");
  });

  test("push-copy: localized titles per uiLang", async () => {
    const copy = await import(pathToFileURL(path.join(buildDir, "push-copy.js")).href);
    assert.match(copy.formatPushNotificationTitle("ms", "morning", "08:00"), /^Ubat Pagi · /);
    assert.match(copy.formatPushNotificationTitle("zh", "night", "20:00"), /晚上药提醒/);
    assert.match(copy.formatPushNotificationTitle("en", "afternoon", "13:00"), /Afternoon/);
    assert.equal(copy.pushNotificationUrl("morning"), "/today?remind=morning");
  });

  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`ok   ${name}`);
    } catch (cause) {
      failed += 1;
      console.error(`FAIL ${name}`);
      console.error(cause);
    }
  }
  if (failed > 0) process.exit(1);
  console.log(`\n${tests.length} tests, ${failed} failures`);
}

main().catch((cause) => {
  console.error(cause);
  process.exit(1);
});
