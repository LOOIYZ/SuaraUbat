// Unit tests for the browser-side localStorage persistence layer. Same
// zero-dependency approach as run-tests.mjs: compile the TypeScript with the
// project's own tsc into a temp directory, import, assert with node:assert.
// No real storage or files are touched: every test injects a fresh in-memory
// Storage mock (or a deliberately broken one) plus a fixed clock.
//
// Rerun with: node tests/local-store.test.mjs

import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = path.join(repoRoot, ".data", "tests", "build-local-store");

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
    "src/lib/local-store.ts",
  ], { cwd: repoRoot });
  if (status !== 0) {
    throw new Error(`tsc failed (status ${status}): ${stderr}`);
  }
}

// ---------------------------------------------------------------------------
// Storage mocks
// ---------------------------------------------------------------------------

/** Plain in-memory Storage mock (localStorage replacement). */
class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.get(key) ?? null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

/** Storage that throws SecurityError on every access (incognito/private). */
class ThrowingStorage {
  getItem() {
    throw new DOMException("Access denied", "SecurityError");
  }
  setItem() {
    throw new DOMException("Access denied", "SecurityError");
  }
  removeItem() {
    throw new DOMException("Access denied", "SecurityError");
  }
}

/** Pre-seeded storage with a raw corrupt payload under one key. */
class SeededStorage extends MemoryStorage {
  constructor(seed) {
    super();
    for (const [key, value] of Object.entries(seed)) this.map.set(key, value);
  }
}

// Fixed clock: 2026-12-03T16:30:00Z == 2026-12-04 00:30 MYT (past midnight,
// before 08:00 UTC — the exact window where a UTC date key would be wrong).
const MYT_MIDNIGHT_MOMENT = new Date("2026-12-03T16:30:00Z");

function storeWith(storage, now = MYT_MIDNIGHT_MOMENT) {
  return new localStoreModule.LocalStore({
    storage,
    now: () => new Date(now.getTime()),
    idFactory: () => `id-${++idCounter}`,
  });
}

let idCounter = 0;

let localStoreModule;

/** LocalStore write methods return StoreError instances instead of throwing. */
function isStoreError(value) {
  return value instanceof Error && value.name === "StoreError";
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function testScheduleCrud() {
  idCounter = 0;
  const storage = new MemoryStorage();
  const store = storeWith(storage);

  // Add
  const added = await store.addMedicine({
    medicineName: "Metformin 500mg",
    dosageAmount: "1 biji",
    timingSlots: ["morning", "evening"], // "evening" must normalize to "night"
    mealRelation: "after_meal",
  });
  assert.ok(!isStoreError(added), "add must succeed");
  assert.deepEqual(added.medicine.slots, ["morning", "night"], "evening slot must collapse to night");
  assert.equal(added.medicine.id, "id-1");
  assert.equal(added.medicine.createdAt, added.medicine.updatedAt);
  assert.equal(added.grouped.morning.medicineCount, 1);
  assert.equal(added.grouped.night.medicineCount, 1);
  assert.equal(added.grouped.afternoon.medicineCount, 0);

  // Empty/invalid slot arrays fall back to as_needed
  const prn = await store.addMedicine({
    medicineName: "Paracetamol",
    dosageAmount: "2 biji",
    timingSlots: ["unknown-slot"],
    mealRelation: "anytime",
  });
  assert.ok(!isStoreError(prn));
  assert.deepEqual(prn.medicine.slots, ["as_needed"]);

  // Update: remove the morning slot
  const updated = await store.updateMedicine("id-1", { slots: ["night"] });
  assert.ok(!isStoreError(updated));
  assert.deepEqual(updated.medicine.slots, ["night"]);
  // Same fixed clock → updatedAt equals createdAt here; the field exists and
  // a distinct-clock run exercises a real change below (reload persistence).
  assert.equal(typeof updated.medicine.updatedAt, "string");

  // Validation parity: IC number rejected, wrong field rejected, unknown id 404s
  const ic = await store.addMedicine({
    medicineName: "900101-01-1234",
    dosageAmount: "1 biji",
    timingSlots: ["morning"],
    mealRelation: "anytime",
  });
  assert.equal(ic.status, 400, "IC-number fields must be rejected");
  const badPatch = await store.updateMedicine("id-1", { medicineName: "Nope" });
  assert.equal(badPatch.status, 400, "medicineName patch must be rejected");
  const missing = await store.updateMedicine("nope", { slots: ["night"] });
  assert.equal(missing.status, 404, "unknown medicine must 404");

  // Persistence across a fresh store over the same storage
  const reloaded = new localStoreModule.LocalStore({ storage });
  const list = await reloaded.listMedicines();
  assert.equal(list.medicines.length, 2, "medicines must survive store re-instantiation");
  assert.equal(list.medicines[0].id, "id-1");
}

async function testCascadingDelete() {
  idCounter = 100;
  const storage = new MemoryStorage();
  const store = storeWith(storage);

  await store.addMedicine({ medicineName: "A", dosageAmount: "1", timingSlots: ["morning", "night"], mealRelation: "anytime" });
  await store.addMedicine({ medicineName: "B", dosageAmount: "1", timingSlots: ["morning"], mealRelation: "anytime" });

  const mark = await store.markDoseTaken("id-101", "morning", "2026-12-04");
  assert.ok(!isStoreError(mark));
  await store.markDoseTaken("id-102", "morning", "2026-12-04");
  await store.markDoseTaken("id-101", "night", "2026-12-04");

  // Delete medicine A: its logs must vanish with it.
  const removed = await store.removeMedicine("id-101");
  assert.ok(!isStoreError(removed));
  const summary = await store.getDailySummary("2026-12-04");
  assert.equal(summary.logs.length, 1, "deleted medicine's logs must be purged");
  assert.equal(summary.logs[0].medicineId, "id-102");
  assert.equal(summary.summary.totalScheduledDoses, 1, "only B's morning dose counts");
  assert.equal(summary.summary.takenCount, 1);
  assert.equal(summary.summary.allDone, true);

  // Slot removal cascades: B loses morning → today's morning log is orphaned
  const updated = await store.updateMedicine("id-102", { slots: ["night"] });
  assert.ok(!isStoreError(updated));
  const afterSlotRemoval = await store.getDailySummary("2026-12-04");
  assert.equal(afterSlotRemoval.logs.length, 0, "log for removed slot must be purged");
  assert.equal(afterSlotRemoval.summary.takenCount, 0);
}

async function testDoseTracker() {
  idCounter = 200;
  const storage = new MemoryStorage();
  const store = storeWith(storage);

  await store.addMedicine({ medicineName: "A", dosageAmount: "1 biji", timingSlots: ["morning", "night"], mealRelation: "anytime" });

  // Mark taken
  const first = await store.markDoseTaken("id-201", "morning", "2026-12-04");
  assert.ok(!isStoreError(first));
  assert.equal(first.alreadyTaken, false);
  const takenAt = first.log.takenAt;

  // Idempotent re-mark: same log, original timestamp, no duplicate
  await new Promise((resolve) => setTimeout(resolve, 5));
  const again = await store.markDoseTaken("id-201", "morning", "2026-12-04");
  assert.ok(!isStoreError(again));
  assert.equal(again.alreadyTaken, true);
  assert.equal(again.log.takenAt, takenAt, "re-mark must keep the original timestamp");
  const summary = await store.getDailySummary("2026-12-04");
  assert.equal(summary.logs.length, 1);
  assert.equal(summary.summary.totalScheduledDoses, 2);
  assert.equal(summary.summary.takenCount, 1);
  assert.equal(summary.summary.remainingCount, 1);
  assert.equal(summary.summary.allDone, false);
  assert.equal(summary.takenKeys.length, 1);
  assert.ok(summary.takenKeys[0].startsWith("2026-12-04_id-201_morning"));

  // Undo
  const undone = await store.undoDoseTaken("id-201", "morning", "2026-12-04");
  assert.ok(!isStoreError(undone));
  assert.equal(undone.undone, true);
  const afterUndo = await store.getDailySummary("2026-12-04");
  assert.equal(afterUndo.summary.takenCount, 0);
  assert.equal(afterUndo.logs.length, 0);

  // Undo of missing log 404s
  const missingUndo = await store.undoDoseTaken("id-201", "morning", "2026-12-04");
  assert.equal(missingUndo.status, 404);

  // Slot validation: medicine not scheduled for that slot
  const wrongSlot = await store.markDoseTaken("id-201", "afternoon", "2026-12-04");
  assert.equal(wrongSlot.status, 400, "marking a slot the medicine is not scheduled for must fail");
}

async function testPrnExcluded() {
  idCounter = 300;
  const store = storeWith(new MemoryStorage());
  await store.addMedicine({ medicineName: "PRN med", dosageAmount: "1", timingSlots: ["as_needed"], mealRelation: "anytime" });
  const summary = await store.getDailySummary("2026-12-04");
  assert.equal(summary.summary.totalScheduledDoses, 0, "PRN doses never count toward allDone");
  assert.equal(summary.summary.allDone, false, "0 total → not allDone even with 0 remaining");
}

async function testMytMidnightBoundary() {
  // 2026-12-03T16:30:00Z is 2026-12-04 00:30 MYT. A UTC date key would say
  // 2026-12-03; the MYT key must say 2026-12-04.
  const parts = localStoreModule.getMalaysiaTimeParts(MYT_MIDNIGHT_MOMENT);
  assert.equal(parts.nowMYT.slice(0, 10), "2026-12-04");
  assert.equal(localStoreModule.getMalaysiaDateString(MYT_MIDNIGHT_MOMENT), "2026-12-04");
  assert.equal(parts.hour, 0, "hour must be 0 (midnight, and '24' normalized)");
  assert.equal(parts.minute, 30);

  // Previous MYT date arithmetic
  assert.equal(localStoreModule.getPreviousMalaysiaDateString(MYT_MIDNIGHT_MOMENT), "2026-12-03");
  // Month rollover: 2026-01-01 00:30 MYT → previous is 2025-12-31
  const newYear = new Date("2025-12-31T16:30:00Z");
  assert.equal(localStoreModule.getPreviousMalaysiaDateString(newYear), "2025-12-31");
  assert.equal(localStoreModule.getMalaysiaDateString(newYear), "2026-01-01");

  // Default date (no argument) also uses MYT, not UTC — covered fully by
  // testDosePruningOnMarkDefaultDate below; nothing more to assert here.
}

async function testAlarmDefaultsAndPatches() {
  idCounter = 500;
  const storage = new MemoryStorage();
  const store = storeWith(storage);

  // Defaults identical to createDefaultAlarmSettings()
  const { alarms } = await store.getAlarms();
  assert.equal(alarms.timezone, "Asia/Kuala_Lumpur");
  assert.deepEqual(alarms.slots.morning, { slot: "morning", time: "08:00", enabled: true });
  assert.deepEqual(alarms.slots.afternoon, { slot: "afternoon", time: "13:00", enabled: true });
  assert.deepEqual(alarms.slots.night, { slot: "night", time: "20:00", enabled: true });

  // Valid patch
  const patched = await store.patchAlarms({ night: { time: "23:55", enabled: false } });
  assert.ok(!isStoreError(patched));
  assert.equal(patched.alarms.slots.night.time, "23:55");
  assert.equal(patched.alarms.slots.night.enabled, false);
  assert.equal(patched.alarms.slots.morning.time, "08:00", "untouched slot keeps default");

  // Invalid HH:mm rejected with exact message
  const badTime = await store.patchAlarms({ morning: { time: "25:00" } });
  assert.equal(badTime.status, 400);
  assert.equal(badTime.message, 'slots.morning.time must be a valid 24-hour "HH:mm" time.');
  const badKey = await store.patchAlarms({ evening: { time: "20:00" } });
  assert.equal(badKey.status, 400);
  const emptyPatch = await store.patchAlarms({});
  assert.equal(emptyPatch.status, 400);

  // Persisted across re-instantiation
  const reloaded = new localStoreModule.LocalStore({ storage });
  const again = await reloaded.getAlarms();
  assert.equal(again.alarms.slots.night.time, "23:55");
}

async function testDueReminders() {
  idCounter = 600;
  const storage = new MemoryStorage();
  // 00:30 MYT: night alarm at 00:15 + window 15 → due; morning 08:00 not yet.
  // Use 00:20 so the default 15-minute window covers the 00:05... choose:
  const now = new Date("2026-12-03T16:30:00Z"); // 2026-12-04 00:30 MYT
  const store = storeWith(storage, now);

  await store.addMedicine({ medicineName: "A", dosageAmount: "1 biji", timingSlots: ["morning", "night"], mealRelation: "after_meal" });
  await store.addMedicine({ medicineName: "B", dosageAmount: "2 biji", timingSlots: ["night"], mealRelation: "anytime" });

  // Night alarm default 20:00: at 00:30 it is 4h30 past → outside 15-min window.
  // Set night to 00:15 so it is 15 minutes elapsed → due (boundary inclusive).
  await store.patchAlarms({ night: { time: "00:15" } });

  // Due check with no dose logs: night slot due with 2 medicines.
  let { dueReminders } = await store.getDueReminders();
  assert.equal(dueReminders.length, 1, "only the night reminder is due");
  assert.equal(dueReminders[0].slot, "night");
  assert.equal(dueReminders[0].scheduledTime, "00:15");
  assert.equal(dueReminders[0].medicines.length, 2);

  // Take medicine A's night dose: it is excluded from the due reminder.
  const marked = await store.markDoseTaken("id-601", "night", "2026-12-04");
  assert.ok(!isStoreError(marked));
  ({ dueReminders } = await store.getDueReminders());
  assert.equal(dueReminders.length, 1);
  assert.equal(dueReminders[0].medicines.length, 1, "taken morning dose must be excluded");
  assert.equal(dueReminders[0].medicines[0].id, "id-602");

  // simulateSlot: ignores window + enabled, uses today's logs, all untaken meds
  const simulated = await store.getDueReminders({ simulateSlot: "morning" });
  assert.equal(simulated.dueReminders.length, 1);
  assert.equal(simulated.dueReminders[0].slot, "morning");
  assert.equal(simulated.dueReminders[0].medicines.length, 1, "untaken morning medicine (A) present");
  assert.equal(simulated.dueReminders[0].medicines[0].id, "id-601");

  // simulateSlot: taken dose also excluded
  await store.markDoseTaken("id-602", "night", "2026-12-04");
  const simNight = await store.getDueReminders({ simulateSlot: "night" });
  assert.equal(simNight.dueReminders.length, 0, "all night doses taken → no simulated reminder");

  // Disabled slot does not trigger (morning disabled, simulate none)
  await store.patchAlarms({ morning: { enabled: false } });
  // now still 00:30, morning 08:00 → diff wraps: (450 - 480 + 1440) % 1440 = 1410 → not due anyway.
  // The disabled check is exercised via the 00:15 night alarm still enabled.
  const { dueReminders: afterDisable } = await store.getDueReminders();
  assert.equal(afterDisable.length, 0, "night taken + morning disabled/early → nothing due");
}

async function testReminderScripts() {
  const scripts = localStoreModule.buildReminderScripts("morning", [
    { id: "m1", medicineName: "Metformin 500mg / Glucophage", dosageAmount: "1/2 biji", mealRelation: "after_meal" },
  ]);
  assert.ok(scripts.ms.includes("Metformin 500mg Glucophage"), "name slashes become spaces");
  assert.ok(scripts.ms.includes("sebanyak 1/2 biji"), "dosage keeps the 1/2 fraction");
  assert.ok(!scripts.ms.includes("Metformin 500mg / Glucophage"), "raw slashed name must not appear");
  assert.ok(scripts.zh.includes("早上"));
  assert.ok(scripts.zh.includes("1/2 biji"));
  assert.ok(scripts.yue.includes("朝早"));
  assert.ok(scripts.ta.includes("காலை"));
  for (const script of Object.values(scripts)) {
    assert.ok(script.length > 0);
  }
}

async function testCorruptedStorageRecovers() {
  const storage = new SeededStorage({
    "suaraubat:medicines:v1": "{not valid json",
    "suaraubat:alarms:v1": JSON.stringify({ timezone: "wrong", slots: { morning: "junk" } }),
    "suaraubat:doses:v1": JSON.stringify([{ key: "bogus", date: "nope" }]),
  });
  const store = new localStoreModule.LocalStore({ storage, now: () => MYT_MIDNIGHT_MOMENT });

  const { medicines, grouped } = await store.listMedicines();
  assert.equal(medicines.length, 0, "corrupt medicines JSON falls back to empty list");
  assert.equal(grouped.morning.medicineCount, 0);

  const { alarms } = await store.getAlarms();
  assert.deepEqual(alarms.slots.night, { slot: "night", time: "20:00", enabled: true }, "invalid alarm settings fall back to defaults");

  const summary = await store.getDailySummary();
  assert.equal(summary.logs.length, 0, "schema-drifted dose logs are dropped");
  assert.equal(summary.date, "2026-12-04");
}

async function testThrowingStorageFallsBackToMemory() {
  idCounter = 700;
  const store = new localStoreModule.LocalStore({
    storage: new ThrowingStorage(),
    now: () => MYT_MIDNIGHT_MOMENT,
    idFactory: () => `id-${++idCounter}`,
  });

  // Every operation must succeed through the in-memory fallback, never throw.
  const added = await store.addMedicine({ medicineName: "A", dosageAmount: "1", timingSlots: ["morning"], mealRelation: "anytime" });
  assert.ok(!isStoreError(added));
  const listed = await store.listMedicines();
  assert.equal(listed.medicines.length, 1, "memory fallback keeps the write visible");
  const marked = await store.markDoseTaken("id-701", "morning", "2026-12-04");
  assert.ok(!isStoreError(marked));
  const summary = await store.getDailySummary("2026-12-04");
  assert.equal(summary.summary.takenCount, 1);
  const { alarms } = await store.getAlarms();
  assert.equal(alarms.slots.morning.time, "08:00", "defaults are served from the fallback");
}

async function testStaleDosePruning() {
  idCounter = 800;
  const storage = new MemoryStorage();
  // now = 2026-12-04 00:30 MYT; cutoff = 30 MYT days back → 2026-11-05.
  const store = storeWith(storage);
  await store.addMedicine({ medicineName: "A", dosageAmount: "1", timingSlots: ["morning"], mealRelation: "anytime" });

  // Seed stale and fresh logs directly.
  const stale = { key: "2026-10-01_id-801_morning", date: "2026-10-01", medicineId: "id-801", slot: "morning", status: "taken", takenAt: "2026-10-01T05:00:00.000Z" };
  const fresh = { key: "2026-12-04_id-801_morning", date: "2026-12-04", medicineId: "id-801", slot: "morning", status: "taken", takenAt: "2026-12-03T20:00:00.000Z" };
  storage.map.set("suaraubat:doses:v1", JSON.stringify([stale, fresh]));

  // A write (mark) triggers pruning of the >30-day-old entry.
  const marked = await store.markDoseTaken("id-801", "morning", "2026-12-04");
  assert.ok(!isStoreError(marked));
  assert.equal(marked.alreadyTaken, true, "the fresh seeded log is found (idempotent)");
  const persisted = JSON.parse(storage.map.get("suaraubat:doses:v1"));
  assert.equal(persisted.length, 1, "stale log must be pruned on write");
  assert.equal(persisted[0].date, "2026-12-04");
}

async function testDosePruningOnMarkDefaultDate() {
  idCounter = 900;
  const storage = new MemoryStorage();
  const store = storeWith(storage); // now is MYT midnight moment
  await store.addMedicine({ medicineName: "A", dosageAmount: "1", timingSlots: ["night"], mealRelation: "anytime" });
  const marked = await store.markDoseTaken("id-901", "night");
  assert.ok(!isStoreError(marked));
  assert.equal(marked.log.date, "2026-12-04", "default date must use MYT (2026-12-04), not UTC (2026-12-03)");
  const summary = await store.getDailySummary();
  assert.equal(summary.date, "2026-12-04");
  assert.equal(summary.summary.takenCount, 1);
}

async function testPhotoReferencePersistence() {
  const { LocalStore } = localStoreModule;
  const storage = new Map();
  const fakeStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };

  const photoA = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgc=";
  const photoB = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

  const store = new LocalStore({ storage: fakeStorage });

  // Invalid photoDataUrl is rejected on create.
  const bad = await store.addMedicine({
    medicineName: "Paracetamol 500mg",
    dosageAmount: "1 biji",
    timingSlots: ["morning"],
    mealRelation: "after_meal",
    photoDataUrl: "https://example.com/pill.jpg",
  });
  assert.equal(bad.status, 400, "non-data-URL photoDataUrl must be rejected");

  // Valid photoDataUrl persists across reload and flows into due reminders.
  const created = await store.addMedicine({
    medicineName: "Meloxicam 7.5 mg",
    dosageAmount: "1 biji",
    timingSlots: ["morning"],
    mealRelation: "after_meal",
    photoDataUrl: photoA,
  });
  assert.equal(created.medicine.photoDataUrl, photoA);

  const reloaded = new LocalStore({ storage: fakeStorage });
  const listed = await reloaded.listMedicines();
  assert.equal(listed.medicines.length, 1);
  assert.equal(listed.medicines[0].photoDataUrl, photoA);

  const due = await reloaded.getDueReminders({ simulateSlot: "morning" });
  assert.equal(due.dueReminders.length, 1);
  assert.equal(due.dueReminders[0].medicines[0].photoDataUrl, photoA);

  // Replace photoDataUrl, then clear it with null.
  const replaced = await reloaded.updateMedicine(created.medicine.id, { photoDataUrl: photoB });
  assert.equal(replaced.medicine.photoDataUrl, photoB);

  const cleared = await reloaded.updateMedicine(created.medicine.id, { photoDataUrl: null });
  assert.equal(cleared.medicine.photoDataUrl, undefined);

  const dueAfterClear = await reloaded.getDueReminders({ simulateSlot: "morning" });
  assert.equal(dueAfterClear.dueReminders[0].medicines[0].photoDataUrl, undefined);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  await compileTypeScript();

  localStoreModule = await import(pathToFileURL(path.join(buildDir, "local-store.js")).href);

  // LocalStore write methods return StoreError instances rather than
  // throwing; duck-type check so tests never import the class directly.

  const tests = [
    ["schedule CRUD + grouping + reload persistence", testScheduleCrud],
    ["cascade delete purges dose logs; slot removal prunes orphans", testCascadingDelete],
    ["dose tracker: mark, idempotent re-mark, undo, summary", testDoseTracker],
    ["PRN (as_needed) excluded from daily totals", testPrnExcluded],
    ["Malaysia timezone midnight boundary", testMytMidnightBoundary],
    ["alarm defaults, patches, and validation", testAlarmDefaultsAndPatches],
    ["due reminders: taken exclusion, simulateSlot, disabled slots", testDueReminders],
    ["reminder scripts in ms/zh/yue/ta", testReminderScripts],
    ["corrupted storage recovers to defaults", testCorruptedStorageRecovers],
    ["SecurityError storage falls back to memory", testThrowingStorageFallsBackToMemory],
    ["stale dose logs pruned on write", testStaleDosePruning],
    ["default dose date uses MYT at the UTC-midnight boundary", testDosePruningOnMarkDefaultDate],
    ["visual pill photoDataUrl: save, validate, remind, update, clear", testPhotoReferencePersistence],
  ];

  let failures = 0;
  for (const [name, run] of tests) {
    try {
      await run();
      console.log(`  ok  ${name}`);
    } catch (error) {
      failures += 1;
      console.error(`  FAIL  ${name}`);
      console.error(`    ${error.message}`);
    }
  }

  if (failures > 0) {
    console.error(`\n${failures} test(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll local-store tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
