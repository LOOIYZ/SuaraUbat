// Regression tests for PR #1 fixes. Zero test-framework dependencies:
// compiles the TypeScript libs to a temp directory with the project's own tsc,
// imports them, and asserts with node:assert. Each test uses an isolated data
// directory under .data/tests/<name>/ (cleaned up afterwards), so the real
// .data/schedule.json, alarms.json, and doses.json files are never touched.
//
// Rerun with: node tests/run-tests.mjs

import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildDir = path.join(repoRoot, ".data", "tests", "build");

async function compileTypeScript() {
  await fs.rm(buildDir, { recursive: true, force: true });
  // Run the TypeScript compiler's JS entry directly so this works the same on
  // Windows and POSIX regardless of npm .bin shim execution policy.
  const tscJs = path.join(repoRoot, "node_modules", "typescript", "bin", "tsc");
  const { status, stderr } = spawnSync(process.execPath, [
    tscJs,
    "--module",
    "nodenext",
    "--moduleResolution",
    "nodenext",
    "--target",
    "es2022",
    "--outDir",
    buildDir,
    "--skipLibCheck",
    "src/lib/alarm-types.ts",
    "src/lib/alarm-service.ts",
    "src/lib/async-mutex.ts",
      "src/lib/dose-types.ts",
      "src/lib/dose-service.ts",
      "src/lib/schedule-types.ts",
      "src/lib/schedule-route-helpers.ts",
      "src/lib/scan-result.ts",
      "src/app/api/doses/route.ts",
  ], { cwd: repoRoot });
  if (status !== 0) {
    throw new Error(`tsc failed (status ${status}): ${stderr}`);
  }
}

const withSourceMapping = { fromSource: undefined };

function makeTestDir(name) {
  return path.join(repoRoot, ".data", "tests", name);
}

async function freshTestDir(name) {
  const dir = makeTestDir(name);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

function medicine(id, overrides = {}) {
  return {
    id,
    medicineName: "Metformin 500mg",
    dosageAmount: "1 biji",
    slots: ["morning", "night"],
    mealRelation: "after_meal",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function doseLog(date, medicineId, slot, takenAt = "2026-12-02T15:00:00.000Z") {
  return { key: `${date}_${medicineId}_${slot}`, date, medicineId, slot, status: "taken", takenAt };
}

// ---------------------------------------------------------------------------
// Test 1 — fractional dosages survive in all four reminder scripts
// ---------------------------------------------------------------------------
async function testFractionalDosage({ buildReminderScripts }) {
  const scripts = buildReminderScripts("morning", [
    { id: "med-1", medicineName: "Metformin 500mg", dosageAmount: "1/2 biji", mealRelation: "after_meal" },
  ]);

  for (const [language, script] of Object.entries(scripts)) {
    assert.ok(
      script.includes("1/2 biji"),
      `${language} script should contain "1/2 biji", got: ${script}`,
    );
    assert.ok(
      !script.includes("1 2 biji"),
      `${language} script must not mangle the fraction into "1 2 biji", got: ${script}`,
    );
  }

  // Medicine-name cleanup is preserved: slashes in names still become spaces.
  const nameScripts = buildReminderScripts("night", [
    { id: "med-2", medicineName: "Metformin 500mg / Glucophage", dosageAmount: "1/2 biji", mealRelation: "anytime" },
  ]);
  assert.ok(nameScripts.ms.includes("Metformin 500mg Glucophage"));
  assert.ok(nameScripts.ms.includes("sebanyak 1/2 biji"));
}

// ---------------------------------------------------------------------------
// Test 2 — concurrent dose marks do not lose writes
// ---------------------------------------------------------------------------
async function testConcurrentDoseMarks({ JsonDoseRepository }) {
  const dir = await freshTestDir("concurrent-doses");
  const repo = new JsonDoseRepository(dir);

  // Two concurrent marks for different doses: both persist.
  await Promise.all([
    repo.markTaken({ date: "2026-12-02", medicineId: "med-a", slot: "morning" }),
    repo.markTaken({ date: "2026-12-02", medicineId: "med-b", slot: "morning" }),
  ]);
  let persisted = JSON.parse(await fs.readFile(path.join(dir, "doses.json"), "utf8"));
  assert.equal(persisted.length, 2, "two different concurrent marks must both persist");
  assert.ok(persisted.some((log) => log.medicineId === "med-a"));
  assert.ok(persisted.some((log) => log.medicineId === "med-b"));

  // Two concurrent marks for the SAME dose: one log, original timestamp kept.
  const first = await repo.markTaken({ date: "2026-12-02", medicineId: "med-a", slot: "night" });
  const firstTakenAt = first.log.takenAt;
  await new Promise((resolve) => setTimeout(resolve, 5));
  const [second, third] = await Promise.all([
    repo.markTaken({ date: "2026-12-02", medicineId: "med-a", slot: "night" }),
    repo.markTaken({ date: "2026-12-02", medicineId: "med-a", slot: "night" }),
  ]);
  assert.equal(second.alreadyTaken, true);
  assert.equal(third.alreadyTaken, true);
  assert.equal(second.log.takenAt, firstTakenAt, "duplicate mark must keep the original timestamp");
  persisted = JSON.parse(await fs.readFile(path.join(dir, "doses.json"), "utf8"));
  const sameKeyLogs = persisted.filter((log) => log.key === "2026-12-02_med-a_night");
  assert.equal(sameKeyLogs.length, 1, "same-dose concurrent marks must produce exactly one log");

  // Concurrent mark + undo on different doses: both take effect.
  await Promise.all([
    repo.markTaken({ date: "2026-12-02", medicineId: "med-c", slot: "afternoon" }),
    repo.unmarkTaken({ date: "2026-12-02", medicineId: "med-b", slot: "morning" }),
  ]);
  persisted = JSON.parse(await fs.readFile(path.join(dir, "doses.json"), "utf8"));
  assert.ok(persisted.some((log) => log.medicineId === "med-c"), "mark during undo must persist");
  assert.ok(!persisted.some((log) => log.medicineId === "med-b"), "undo during mark must persist");

  // Undo of a missing dose still returns false.
  const undoMissing = await repo.unmarkTaken({ date: "2026-12-02", medicineId: "nope", slot: "night" });
  assert.equal(undoMissing, false);
}

// ---------------------------------------------------------------------------
// Test 3 — concurrent alarm PATCHes do not lose edits
// ---------------------------------------------------------------------------
async function testConcurrentAlarmPatches({ JsonAlarmRepository }) {
  const dir = await freshTestDir("concurrent-alarms");
  const repo = new JsonAlarmRepository(dir);

  // Two simultaneous PATCHes changing DIFFERENT fields on the SAME slot.
  await Promise.all([
    repo.applySlotPatches({ night: { time: "23:55" } }),
    repo.applySlotPatches({ night: { enabled: false } }),
  ]);
  const settings = await repo.getSettings();
  assert.equal(settings.slots.night.time, "23:55", "time edit must survive a concurrent enabled edit");
  assert.equal(settings.slots.night.enabled, false, "enabled edit must survive a concurrent time edit");
  // Untouched slots keep their defaults.
  assert.equal(settings.slots.morning.time, "08:00");
  assert.equal(settings.slots.afternoon.time, "13:00");

  // Persisted file matches in-memory state and the stored format is unchanged.
  const persisted = JSON.parse(await fs.readFile(path.join(dir, "alarms.json"), "utf8"));
  assert.equal(persisted.slots.night.time, "23:55");
  assert.equal(persisted.slots.night.enabled, false);
  assert.equal(persisted.timezone, "Asia/Kuala_Lumpur");
}

// ---------------------------------------------------------------------------
// Test 4 — taken reminders are suppressed across midnight (MYT)
// ---------------------------------------------------------------------------
async function testMidnightSuppression({ getDueReminders, createDefaultAlarmSettings }) {
  // 2026-12-02T16:05:00Z == 2026-12-03 00:05 MYT. A 23:55 night alarm is due
  // (10 minutes elapsed) and its occurrence belongs to 2 Dec.
  const now = new Date("2026-12-02T16:05:00Z");
  const settings = createDefaultAlarmSettings();
  settings.slots.night.time = "23:55";
  const meds = [medicine("med-1", { slots: ["night"] })];
  const logsFor = (date) => [doseLog(date, "med-1", "night")];
  const mapFor = (date) => new Map([[date, logsFor(date)]]);

  // No log at all: the reminder appears.
  let result = getDueReminders(settings, meds, { now, doseLogsByDate: new Map() });
  assert.equal(result.dueReminders.length, 1, "unlogged midnight-crossing alarm must appear");

  // Log dated 2 Dec (the occurrence date): suppressed.
  result = getDueReminders(settings, meds, { now, doseLogsByDate: mapFor("2026-12-02") });
  assert.equal(result.dueReminders.length, 0, "a dose taken on the occurrence date must suppress the reminder");

  // Log dated 3 Dec only: the 2 Dec occurrence stays due.
  result = getDueReminders(settings, meds, { now, doseLogsByDate: mapFor("2026-12-03") });
  assert.equal(
    result.dueReminders.length,
    1,
    "a log for the wrong date must NOT suppress the previous-day occurrence",
  );

  // Both dates loaded (as the route does): the 2 Dec log suppresses it.
  result = getDueReminders(settings, meds, {
    now,
    doseLogsByDate: new Map([
      ["2026-12-02", logsFor("2026-12-02")],
      ["2026-12-03", []],
    ]),
  });
  assert.equal(result.dueReminders.length, 0);

  // Outside the window (00:30 MYT, 35 minutes after 23:55): expired.
  const late = new Date("2026-12-02T16:30:00Z");
  result = getDueReminders(settings, meds, { now: late, doseLogsByDate: new Map() });
  assert.equal(result.dueReminders.length, 0, "alarm must expire outside the window");

  // Inclusive window edge: exactly windowMinutes after 23:55 (00:10 MYT) is due.
  const edge = new Date("2026-12-02T16:10:00Z");
  result = getDueReminders(settings, meds, { now: edge, doseLogsByDate: new Map() });
  assert.equal(result.dueReminders.length, 1, "inclusive window edge must still fire");

  // Disabled alarms stay silent even when due.
  settings.slots.night.enabled = false;
  result = getDueReminders(settings, meds, { now, doseLogsByDate: new Map() });
  assert.equal(result.dueReminders.length, 0, "disabled alarm must never fire");
  settings.slots.night.enabled = true;

  // simulateSlot bypasses time and enabled, and uses today's MYT date.
  settings.slots.night.enabled = false;
  const midday = new Date("2026-12-02T04:05:00Z"); // 12:05 MYT, far outside the night window
  result = getDueReminders(settings, meds, {
    now: midday,
    simulateSlot: "night",
    doseLogsByDate: mapFor("2026-12-02"),
  });
  assert.equal(
    result.dueReminders.length,
    0,
    "simulateSlot must still respect today's taken-dose filter",
  );
  result = getDueReminders(settings, meds, { now: midday, simulateSlot: "night", doseLogsByDate: new Map() });
  assert.equal(result.dueReminders.length, 1, "simulateSlot bypasses time and enabled checks");
}

// ---------------------------------------------------------------------------
// Test 5 — /api/doses slot error message and evening rejection
// ---------------------------------------------------------------------------
async function testDosesSlotValidation({ imports }) {
  // Import route handlers compiled by tsc via a temp build of the routes.
  const { POST, DELETE } = await import(
    pathToFileURL(path.join(buildDir, "app/api/doses/route.js")).href
  );

  const medicineId = "med-1";
  const postInvalid = await POST(
    new Request("http://localhost/api/doses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ medicineId, slot: "evening" }),
    }),
  );
  assert.equal(postInvalid.status, 400);
  const postError = await postInvalid.json();
  assert.equal(postError.error, "slot must be one of: morning, afternoon, night, as_needed.");

  const deleteInvalid = await DELETE(
    new NextRequestShim(`http://localhost/api/doses?medicineId=${medicineId}&slot=evening`),
  );
  assert.equal(deleteInvalid.status, 400);
  const deleteError = await deleteInvalid.json();
  assert.equal(deleteError.error, "slot must be one of: morning, afternoon, night, as_needed.");

  // "night" passes slot validation (fails later on medicine lookup with 404,
  // which proves slot validation itself succeeded).
  const postNight = await POST(
    new Request("http://localhost/api/doses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ medicineId, slot: "night" }),
    }),
  );
  assert.equal(postNight.status, 404, "night must pass slot validation (medicine not found here)");

  const deleteNight = await DELETE(
    new NextRequestShim(`http://localhost/api/doses?medicineId=${medicineId}&slot=night`),
  );
  assert.equal(deleteNight.status, 404, "night must pass slot validation (dose log not found here)");
}

// Minimal NextRequest stand-in: the handlers only use request.nextUrl.searchParams.
class NextRequestShim extends Request {
  get nextUrl() {
    return { searchParams: new URL(this.url).searchParams };
  }
}

// ---------------------------------------------------------------------------
// Test 6 — frequencyPerDay accepts only integers 0–4 and exact string forms
// ---------------------------------------------------------------------------
async function testFrequencyNormalization({ scanResult }) {
  const baseScan = {
    medicineName: "Paracetamol 500mg",
    dosageAmount: "1 biji",
    frequencyPerDay: 2,
    timingSlots: ["morning", "night"],
    mealRelation: "after_meal",
    translations: { ms: "ms text", zh: "zh text", yue: "yue text", ta: "ta text" },
    warnings: "",
    needsReview: false,
    reviewReason: null,
  };

  const scanWith = (frequencyPerDay) => ({ ...baseScan, frequencyPerDay });

  // Valid: integers 0..4 and their exact trimmed string spellings.
  const validCases = [0, "0", 2, " 2 ", 4];
  for (const value of validCases) {
    const normalized = scanResult.normalizeScanResult(scanWith(value));
    assert.ok(normalized, `frequencyPerDay ${JSON.stringify(value)} should be valid`);
    const expected = typeof value === "string" ? Number(value.trim()) : value;
    assert.equal(normalized.frequencyPerDay, expected);
    assert.equal(normalized.needsReview, false);
  }

  // Explicit 0 (as-needed PRN dose) stays valid and is not "fixed up".
  const prn = scanResult.normalizeScanResult(scanWith(0));
  assert.equal(prn.frequencyPerDay, 0);

  // Invalid: never normalized into a successful scan with needsReview: false.
  const invalidCases = [-1, 2.5, "2.5", 5, "", null];
  for (const value of invalidCases) {
    const normalized = scanResult.normalizeScanResult(scanWith(value));
    assert.equal(
      normalized,
      undefined,
      `frequencyPerDay ${JSON.stringify(value)} must be rejected, got: ${JSON.stringify(normalized)}`,
    );
    assert.equal(
      scanResult.isScanResult(scanWith(value)),
      false,
      `isScanResult must reject frequencyPerDay ${JSON.stringify(value)}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
async function main() {
  console.log("Compiling TypeScript libs...");
  await compileTypeScript();

  const alarmService = await import(pathToFileURL(path.join(buildDir, "lib/alarm-service.js")).href);
  const doseService = await import(pathToFileURL(path.join(buildDir, "lib/dose-service.js")).href);
  const alarmTypes = await import(pathToFileURL(path.join(buildDir, "lib/alarm-types.js")).href);
  const scanResult = await import(pathToFileURL(path.join(buildDir, "lib/scan-result.js")).href);

  const tests = [
    ["fractional dosage in reminder scripts", () => testFractionalDosage(alarmService)],
    ["concurrent dose marks", () => testConcurrentDoseMarks(doseService)],
    ["concurrent alarm patches", () => testConcurrentAlarmPatches(alarmService)],
    ["midnight taken suppression", () => testMidnightSuppression({ ...alarmService, ...alarmTypes })],
    ["doses slot validation", () => testDosesSlotValidation({ imports: null })],
    ["frequencyPerDay normalization", () => testFrequencyNormalization({ scanResult })],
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

  // Clean up isolated test data; the compiled build dir is left for reuse.
  for (const name of ["concurrent-doses", "concurrent-alarms"]) {
    await fs.rm(makeTestDir(name), { recursive: true, force: true });
  }

  if (failures > 0) {
    console.error(`\n${failures} test(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
