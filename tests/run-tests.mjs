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
    "--lib",
    "es2022,dom",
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
      "src/lib/medicineValidator.ts",
      "src/lib/tts.ts",
      "src/app/api/doses/route.ts",
      "src/app/api/scan/route.ts",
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
// Test 7 — /api/scan rejects ILMU responses that did not finish with "stop"
// ---------------------------------------------------------------------------
async function testScanFinishReason() {
  const { POST } = await import(
    pathToFileURL(path.join(buildDir, "app/api/scan/route.js")).href
  );

  const validScan = {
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

  // Builds an ILMU chat completion with the given finish_reason on the
  // choice. finishReason === null omits the key entirely.
  const ilmuBody = (finishReason, content, refusal) => ({
    choices: [
      {
        ...(finishReason === null ? {} : { finish_reason: finishReason }),
        message: { role: "assistant", content, ...(refusal ? { refusal } : {}) },
      },
    ],
  });

  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const originalKey = process.env.ILMU_API_KEY;
  process.env.ILMU_API_KEY = "test-key";
  // The invalid-result path logs the rejected payload; silence it for the
  // test run output.
  console.error = () => {};

  const request = () =>
    new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: "AAAA", mimeType: "image/png" }),
    });

  // The same valid payload is sent for every finish-reason case so the test
  // isolates the completion check from everything else the route validates.
  const postScan = async (body) => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const response = await POST(request());
    return { status: response.status, body: await response.json() };
  };

  try {
    // "stop" with valid JSON is the one accepted case.
    const ok = await postScan(ilmuBody("stop", JSON.stringify(validScan)));
    assert.equal(ok.status, 200, `"stop" with valid JSON must return 200`);
    assert.equal(ok.body.medicineName, "Paracetamol 500mg");
    assert.equal(ok.body.frequencyPerDay, 2);
    assert.ok(!("error" in ok.body), "successful scan must not carry an error");

    // Every non-"stop" completion — including a missing finish_reason —
    // must be rejected even though the JSON itself parses.
    for (const finishReason of ["length", "content_filter", null]) {
      const label = finishReason === null ? "omitted finish_reason" : `"${finishReason}"`;
      const rejected = await postScan(ilmuBody(finishReason, JSON.stringify(validScan)));
      assert.equal(
        rejected.status,
        502,
        `${label} with valid-looking JSON must return 502, got ${rejected.status}`,
      );
      assert.ok(rejected.body.error, `${label} must return an error message`);
      assert.ok(
        !("medicineName" in rejected.body),
        `${label} must not return a scan result`,
      );
    }

    // The strict frequencyPerDay validation is preserved behind "stop".
    const fractional = await postScan(
      ilmuBody("stop", JSON.stringify({ ...validScan, frequencyPerDay: 2.5 })),
    );
    assert.equal(fractional.status, 502, `"stop" with frequencyPerDay 2.5 must return 502`);

    // Markdown-wrapped JSON with "stop" still extracts and succeeds.
    const fenced = await postScan(
      ilmuBody("stop", "```json\n" + JSON.stringify(validScan) + "\n```"),
    );
    assert.equal(fenced.status, 200, "markdown-wrapped JSON with \"stop\" must return 200");
    assert.equal(fenced.body.medicineName, "Paracetamol 500mg");

    // Assistant refusals are still rejected.
    const refusal = await postScan(ilmuBody("stop", "I cannot help with that.", "can't assist"));
    assert.equal(refusal.status, 502, "assistant refusal must return 502");
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
    if (originalKey === undefined) {
      delete process.env.ILMU_API_KEY;
    } else {
      process.env.ILMU_API_KEY = originalKey;
    }
  }
}

// ---------------------------------------------------------------------------
// Test 8 — Cantonese never plays through a Mandarin voice
// ---------------------------------------------------------------------------
const makeVoice = (lang) => ({ lang, name: `Mock ${lang}` });

// Installs a mock window.speechSynthesis + SpeechSynthesisUtterance and
// records every utterance submitted to speak(). The default voice list can
// be mutated afterwards to simulate deferred voice loading, and
// dispatchVoicesChanged() fires the captured voiceschanged listeners.
function mockSpeechSynthesis(voices) {
  const spoken = [];
  const utterances = [];
  const listeners = new Set();
  class MockUtterance {
    constructor(text) {
      this.text = text;
      utterances.push(this);
    }
  }
  const synthesis = {
    _voices: voices,
    getVoices: () => synthesis._voices,
    speak: (utterance) => spoken.push(utterance),
    cancel: () => {},
    addEventListener: (type, listener) => listeners.add(listener),
    removeEventListener: (type, listener) => listeners.delete(listener),
  };
  globalThis.window = { speechSynthesis: synthesis, SpeechSynthesisUtterance: MockUtterance };
  const dispatchVoicesChanged = () => listeners.forEach((listener) => listener());
  return { spoken, utterances, synthesis, dispatchVoicesChanged };
}

async function testCantoneseVoiceSelection({ tts }) {
  const trySpeak = (language, voices) => {
    const ctx = mockSpeechSynthesis(voices);
    let failures = 0;
    const started = tts.speakMedicationInstructions("食一粒藥。", language, () => {
      failures += 1;
    });
    return { ...ctx, started, failures };
  };

  try {
    // Only zh-CN (Mandarin) available: Cantonese must not speak at all and
    // must report exactly one playback failure.
    const mandarinOnly = trySpeak("yue", [makeVoice("zh-CN")]);
    assert.equal(mandarinOnly.started, false, "Cantonese with only zh-CN must not report playback as started");
    assert.equal(mandarinOnly.failures, 1, "Cantonese with only zh-CN must signal one playback failure");
    assert.equal(mandarinOnly.spoken.length, 0, "Cantonese with only zh-CN must never call speak()");
    assert.equal(mandarinOnly.utterances.length, 0, "no utterance may be created for Cantonese without a Cantonese voice");

    // zh-HK is available: Cantonese selects it.
    const withHk = trySpeak("yue", [makeVoice("zh-CN"), makeVoice("zh-HK")]);
    assert.equal(withHk.started, true);
    assert.equal(withHk.failures, 0);
    assert.equal(withHk.spoken.length, 1, "Cantonese with zh-HK available must speak once");
    assert.equal(withHk.utterances[0].voice.lang, "zh-HK", "Cantonese must select the zh-HK voice");
    assert.equal(withHk.utterances[0].lang, "zh-HK");

    // A yue-tagged voice is selected when present.
    const withYue = trySpeak("yue", [makeVoice("zh-CN"), makeVoice("yue-Hant-HK")]);
    assert.equal(withYue.started, true);
    assert.equal(withYue.spoken.length, 1);
    assert.equal(withYue.utterances[0].voice.lang, "yue-Hant-HK", "a yue-tagged voice must be selected for Cantonese");

    // Mandarin, Malay, and Tamil voice selection is preserved.
    const mandarin = trySpeak("zh", [makeVoice("zh-CN"), makeVoice("zh-HK")]);
    assert.equal(mandarin.started, true);
    assert.equal(mandarin.spoken.length, 1);
    assert.equal(mandarin.utterances[0].voice.lang, "zh-CN", "Mandarin must still select the zh-CN voice");

    const malay = trySpeak("ms", [makeVoice("ms-MY")]);
    assert.equal(malay.started, true);
    assert.equal(malay.spoken.length, 1);
    assert.equal(malay.utterances[0].voice.lang, "ms-MY");

    const tamil = trySpeak("ta", [makeVoice("ta-IN")]);
    assert.equal(tamil.started, true);
    assert.equal(tamil.spoken.length, 1);
    assert.equal(tamil.utterances[0].voice.lang, "ta-IN");

    // Deferred voice loading: the list starts empty, then voiceschanged
    // delivers only zh-CN. Same rule applies when the wait resolves.
    const deferred = mockSpeechSynthesis([]);
    let deferredFailures = 0;
    const deferredStarted = tts.speakMedicationInstructions("食一粒藥。", "yue", () => {
      deferredFailures += 1;
    });
    assert.equal(deferredStarted, true, "deferred load must still report the call as started");
    deferred.synthesis._voices = [makeVoice("zh-CN")];
    deferred.dispatchVoicesChanged();
    assert.equal(deferredFailures, 1, "deferred load with only zh-CN must signal one failure");
    assert.equal(deferred.spoken.length, 0, "deferred load with only zh-CN must never call speak()");

    // Timeout fallback: the voice list never loads at all.
    const timedOut = mockSpeechSynthesis([]);
    let timeoutFailures = 0;
    tts.speakMedicationInstructions("食一粒藥。", "yue", () => {
      timeoutFailures += 1;
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(timeoutFailures, 1, "voices that never load must signal one failure");
    assert.equal(timedOut.spoken.length, 0, "voices that never load must never call speak()");

    // Spoken text keeps numeric fractions but collapses list slashes.
    const fractionCtx = mockSpeechSynthesis([makeVoice("zh-CN")]);
    const fractionStarted = tts.speakInstruction("satu 1/2 biji selepas makan / waktu pagi", "zh");
    assert.equal(fractionStarted, true);
    assert.equal(fractionCtx.utterances.length, 1);
    assert.equal(
      fractionCtx.utterances[0].text,
      "satu 1/2 biji selepas makan waktu pagi",
      "numeric fractions must survive speech sanitization while list slashes become spaces",
    );

    // Spaced fractions ("1 / 2") are compacted back to "1/2".
    const spacedCtx = mockSpeechSynthesis([makeVoice("zh-CN")]);
    tts.speakInstruction("makan 1 / 2 biji", "zh");
    assert.equal(
      spacedCtx.utterances[0].text,
      "makan 1/2 biji",
      "spaced numeric fractions must be compacted to \"1/2\"",
    );

    // A trailing slash or plain list slash is still stripped.
    const slashCtx = mockSpeechSynthesis([makeVoice("zh-CN")]);
    tts.speakInstruction("pagi/ malam", "zh");
    assert.equal(slashCtx.utterances[0].text, "pagi malam", "non-fraction slashes must still become spaces");
  } finally {
    delete globalThis.window;
  }
}

// ---------------------------------------------------------------------------
// Test 9 — canceling or superseding a voice-load wait never speaks stale text
// ---------------------------------------------------------------------------
async function testStalePlaybackCancellation({ tts }) {
  try {
    // 1. Cancel before voices load: the canceled instruction must never
    //    speak, not via voiceschanged nor the timeout fallback.
    const canceled = mockSpeechSynthesis([]);
    let canceledFailures = 0;
    tts.speakMedicationInstructions("arahan lama", "zh", () => {
      canceledFailures += 1;
    });
    tts.stopSpeaking();
    canceled.synthesis._voices = [makeVoice("zh-CN")];
    canceled.dispatchVoicesChanged();
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(canceled.spoken.length, 0, "a canceled request must never call speak()");
    assert.equal(canceledFailures, 0, "a canceled request must never report an error");

    // 2. Latest request wins: two requests while loading, only the second
    //    speaks once voices arrive.
    const superseded = mockSpeechSynthesis([]);
    let supersededFailures = 0;
    const trackFailures = () => {
      supersededFailures += 1;
    };
    tts.speakMedicationInstructions("arahan pertama", "zh", trackFailures);
    tts.speakMedicationInstructions("arahan kedua", "zh", trackFailures);
    superseded.synthesis._voices = [makeVoice("zh-CN")];
    superseded.dispatchVoicesChanged();
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(superseded.spoken.length, 1, "only the latest request may speak");
    assert.equal(superseded.spoken[0].text, "arahan kedua", "the latest instruction must be the one spoken");
    assert.equal(superseded.utterances.length, 1, "no utterance may be created for the superseded request");
    assert.equal(supersededFailures, 0, "a superseded request must not report an error");

    // 3. An immediate request supersedes a pending one: the latest speaks
    //    right away, and the stale voiceschanged listener stays silent.
    const immediate = mockSpeechSynthesis([]);
    tts.speakMedicationInstructions("arahan tertunda", "zh");
    immediate.synthesis._voices = [makeVoice("zh-CN")]; // no voiceschanged yet
    tts.speakMedicationInstructions("arahan terkini", "zh");
    assert.equal(immediate.spoken.length, 1, "the immediate request must speak right away");
    assert.equal(immediate.spoken[0].text, "arahan terkini");
    immediate.dispatchVoicesChanged();
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(immediate.spoken.length, 1, "the stale listener must not add another utterance");

    // 4. The timeout still completes the active request when
    //    voiceschanged never fires.
    const timedOutActive = mockSpeechSynthesis([]);
    let activeFailures = 0;
    tts.speakMedicationInstructions("arahan timeout", "zh", () => {
      activeFailures += 1;
    });
    timedOutActive.synthesis._voices = [makeVoice("zh-CN")]; // available but no event
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(timedOutActive.spoken.length, 1, "the timeout fallback must speak the active request");
    assert.equal(timedOutActive.spoken[0].text, "arahan timeout");
    assert.equal(activeFailures, 0, "a successful timeout playback must not report an error");
    timedOutActive.dispatchVoicesChanged();
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(timedOutActive.spoken.length, 1, "a late voiceschanged after the timeout must not duplicate playback");
  } finally {
    delete globalThis.window;
    // Clear any leftover module-level pending request between tests.
    tts.stopSpeaking();
  }
}

// ---------------------------------------------------------------------------
// Test 10 — MOLAXICON 75 + PAIN + unchecked antibiotic checkbox regression
// ---------------------------------------------------------------------------
async function testMolaxiconRegression({ scanResult, medicineValidator }) {
  const { POST } = await import(
    pathToFileURL(path.join(buildDir, "app/api/scan/route.js")).href
  );

  const rawPass1Failure = {
    handwritten_indication: "PAIN",
    raw_ocr_drug_name: "MOLAXICON 75",
    normalized_drug_name: "MOLAXICON 75",
    drug_class: "laxative",
    dosage: "1 biji",
    meal_rule: "after_meal",
    checkbox_states: {
      gastric_pain_after_food: "unchecked",
      drowsiness_avoid_alcohol: "unchecked",
      complete_antibiotic_course: "unchecked",
    },
    must_finish_course: true,
    extraction_confidence: 0.78,
    medicineName: "MOLAXICON 75",
    dosageAmount: "1 biji",
    frequencyPerDay: 2,
    timingSlots: ["morning", "night"],
    mealRelation: "after_meal",
    translations: {
      ms: "Ambil satu biji selepas makan pada waktu pagi dan malam.",
      zh: "早晚饭后各服一粒。",
      yue: "朝早同夜晚食飯後各食一粒。",
      ta: "காலை மற்றும் இரவு உணவுக்குப் பின் ஒரு மாத்திரை எடுத்துக்கொள்ளவும்.",
    },
    medicineFunction: {
      ms: "Ubat pencahar untuk meransang pergerakan usus",
      zh: "促进肠道蠕动的通便药",
      yue: "幫助通便嘅瀉藥",
      ta: "மலச்சிக்கலை போக்கும் மருந்து",
    },
    courseCompletion: "must_finish",
    warnings: "Habiskan semua antibiotik",
    warningTranslations: {
      ms: "Habiskan semua antibiotik",
      zh: "服完所有抗生素",
      yue: "食晒所有抗生素",
      ta: "அனைத்து ஆன்டிபயாடிக் மருந்துகளையும் முடிக்கவும்",
    },
    needsReview: false,
    reviewReason: null,
  };

  const pass1 = scanResult.normalizePass1Extraction(rawPass1Failure);
  assert.ok(pass1, "Pass 1 failure fixture should normalize cleanly");
  assert.equal(pass1.handwritten_indication, "PAIN");
  assert.equal(pass1.must_finish_course, true);

  // Layer 2 deterministic validation checks
  const report = medicineValidator.validateExtraction(pass1);
  assert.equal(report.isValid, false, "MOLAXICON 75 failure case must fail deterministic validation");
  assert.equal(report.hasCriticalFlags, true, "MOLAXICON 75 failure case must produce critical flags");
  assert.equal(report.shouldRunFactCheck, true);

  const flagCodes = new Set(report.flags.map((f) => f.code));
  assert.ok(flagCodes.has("unknown_drug_name"), "must flag unknown_drug_name for MOLAXICON 75");
  assert.ok(flagCodes.has("suspected_decimal_drop"), "must flag suspected_decimal_drop for 75 -> 7.5 mg");
  assert.ok(flagCodes.has("non_antibiotic_finish_course"), "must flag non_antibiotic_finish_course");
  assert.ok(flagCodes.has("indication_drug_mismatch"), "must flag PAIN vs laxative mismatch");
  assert.ok(flagCodes.has("unchecked_warning_included"), "must flag unchecked antibiotic box warning leak");

  assert.ok(report.candidateMatches.length > 0, "must propose candidate matches");
  assert.equal(report.candidateMatches[0].canonicalName, "Meloxicam", "top candidate must be Meloxicam");
  assert.equal(report.candidateMatches[0].suggestedFullName, "Meloxicam 7.5 mg");
  assert.equal(report.candidateMatches[0].drugClass, "nsaid");
  assert.equal(report.candidateMatches[0].decimalDropDetected, true);
  assert.equal(report.candidateMatches[0].matchesIndication, true);

  // Pass 2 auditor resolves to Meloxicam 7.5 mg with clean warnings & NSAID function
  const pass2AuditPayload = {
    verification_status: "corrected",
    corrections_made: [
      "Dibetulkan nama & kekuatan ubat daripada 'MOLAXICON 75' kepada 'Meloxicam 7.5 mg' mengikut tulisan tangan dan indikasi 'PAIN'.",
      "Dikemas kini kegunaan utama kepada ubat tahan sakit & radang (NSAID).",
      "Dibuang amaran antibiotik kerana semua kotak semak [ ] kosong dan Meloxicam bukan antibiotik.",
    ],
    confidence: 0.94,
    verified_data: {
      drug_class: "nsaid",
      must_finish_course: false,
      medicineName: "Meloxicam 7.5 mg",
      dosageAmount: "1 biji",
      frequencyPerDay: 2,
      timingSlots: ["morning", "night"],
      mealRelation: "after_meal",
      translations: {
        ms: "Ambil satu biji selepas makan pada waktu pagi dan malam.",
        zh: "早晚饭后各服一粒。",
        yue: "朝早同夜晚食飯後各食一粒。",
        ta: "காலை மற்றும் இரவு உணவுக்குப் பின் ஒரு மாத்திரை எடுத்துக்கொள்ளவும்.",
      },
      medicineFunction: {
        ms: "Ubat tahan sakit dan surut radang sendi atau otot",
        zh: "缓解疼痛及消炎药",
        yue: "止痛消炎藥",
        ta: "வலி மற்றும் வீக்கத்தைக் குறைக்கும் மருந்து",
      },
      courseCompletion: "follow_doctor",
      warnings: "",
      warningTranslations: { ms: "", zh: "", yue: "", ta: "" },
      needsReview: false,
      reviewReason: null,
    },
  };

  const merged = medicineValidator.mergeAuditResponse(pass1, report, pass2AuditPayload);
  assert.ok(merged, "merged Pass 2 result must succeed");
  assert.equal(merged.medicineName, "Meloxicam 7.5 mg");
  assert.equal(merged.verificationStatus, "corrected");
  assert.equal(merged.courseCompletion, "follow_doctor");
  assert.equal(merged.warnings, "");
  assert.equal(merged.warningTranslations.ms, "");
  assert.equal(merged.needsReview, false);
  assert.equal(merged.drugClass, "nsaid");
  assert.ok(merged.correctionsMade.length >= 3);

  // Defense-in-depth: even if Pass 2 fixed the drug name to Meloxicam 7.5 mg
  // but mistakenly left must_finish + antibiotic warning, mergeAuditResponse strips them!
  const leakyPass2 = {
    ...pass2AuditPayload,
    verified_data: {
      ...pass2AuditPayload.verified_data,
      must_finish_course: true,
      courseCompletion: "must_finish",
      warnings: "Habiskan semua antibiotik\nAmbil selepas makan jika pedih perut",
      warningTranslations: {
        ms: "Habiskan semua antibiotik\nAmbil selepas makan jika pedih perut",
        zh: "服完所有抗生素\n如胃部不适请饭后服用",
        yue: "食晒所有抗生素\n如果胃痛請食飯後食",
        ta: "அனைத்து ஆன்டிபயாடிக் முடிக்கவும்\nவயிற்று வலி இருந்தால் உணவுக்குப் பின் எடுக்கவும்",
      },
    },
  };
  const sanitized = medicineValidator.mergeAuditResponse(pass1, report, leakyPass2);
  assert.equal(sanitized.courseCompletion, "follow_doctor", "non-antibiotic must never retain must_finish");
  assert.ok(!/antibiotik|habiskan/i.test(sanitized.warnings), "antibiotic line must be stripped");
  assert.equal(sanitized.warnings, "Ambil selepas makan jika pedih perut", "non-antibiotic lines survive");
  assert.ok(!/抗生素/.test(sanitized.warningTranslations.zh));

  // Route-level two-pass integration check (Pass 1 -> Layer 2 -> Pass 2)
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.ILMU_API_KEY;
  const originalMode = process.env.FACT_CHECK_MODE;
  process.env.ILMU_API_KEY = "test-key";
  process.env.FACT_CHECK_MODE = "always";

  const capturedBodies = [];
  try {
    let callIdx = 0;
    globalThis.fetch = async (_url, init) => {
      capturedBodies.push(JSON.parse(init.body));
      callIdx += 1;
      const content = callIdx === 1 ? JSON.stringify(rawPass1Failure) : JSON.stringify(pass2AuditPayload);
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: "stop", message: { role: "assistant", content } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const res = await POST(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: "AAAA", mimeType: "image/jpeg" }),
      }),
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(capturedBodies.length, 2, "must perform both Pass 1 and Pass 2 vision calls");
    const pass2UserText = JSON.stringify(capturedBodies[1].messages[1].content);
    assert.ok(pass2UserText.includes("Meloxicam 7.5 mg"), "Pass 2 prompt must include Layer 2 candidate");
    assert.ok(pass2UserText.includes("indication_drug_mismatch"), "Pass 2 prompt must include validator flags");
    assert.equal(body.medicineName, "Meloxicam 7.5 mg");
    assert.equal(body.verificationStatus, "corrected");
    assert.equal(body.courseCompletion, "follow_doctor");
    assert.equal(body.warnings, "");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.ILMU_API_KEY;
    else process.env.ILMU_API_KEY = originalKey;
    if (originalMode === undefined) delete process.env.FACT_CHECK_MODE;
    else process.env.FACT_CHECK_MODE = originalMode;
  }
}

// ---------------------------------------------------------------------------
// Test 11 — Genuine antibiotic (Amoxicillin 500mg with ticked box) preserves must_finish
// ---------------------------------------------------------------------------
async function testGenuineAntibioticPreserved({ scanResult, medicineValidator }) {
  const { POST } = await import(
    pathToFileURL(path.join(buildDir, "app/api/scan/route.js")).href
  );

  const rawAmoxPass1 = {
    handwritten_indication: "INFECTION",
    raw_ocr_drug_name: "Amoxicillin 500mg",
    normalized_drug_name: "Amoxicillin 500mg",
    drug_class: "antibiotic",
    dosage: "1 kapsul",
    meal_rule: "after_meal",
    checkbox_states: {
      gastric_pain_after_food: "unchecked",
      drowsiness_avoid_alcohol: "unchecked",
      complete_antibiotic_course: "checked",
    },
    must_finish_course: true,
    extraction_confidence: 0.96,
    medicineName: "Amoxicillin 500mg",
    dosageAmount: "1 kapsul",
    frequencyPerDay: 3,
    timingSlots: ["morning", "afternoon", "night"],
    mealRelation: "after_meal",
    translations: {
      ms: "Ambil satu kapsul selepas makan tiga kali sehari pada waktu pagi, tengah hari, dan malam.",
      zh: "每天三次，早午晚饭后各服一粒胶囊。",
      yue: "每日三次，朝早、晏晝同夜晚食飯後各食一粒膠囊。",
      ta: "தினமும் மூன்று முறை காலை, மதியம் மற்றும் இரவு உணவுக்குப் பின் ஒரு காப்ஸ்யூல் எடுக்கவும்.",
    },
    medicineFunction: {
      ms: "Antibiotik untuk merawat jangkitan bakteria",
      zh: "治疗细菌感染的抗生素",
      yue: "醫治細菌感染嘅抗生素",
      ta: "பாக்டீரியா தொற்றை குணப்படுத்தும் ஆன்டிபயாடிக்",
    },
    courseCompletion: "must_finish",
    warnings: "Habiskan semua antibiotik\nJika ruam berlaku, hentikan ubat dan jumpa doktor",
    warningTranslations: {
      ms: "Habiskan semua antibiotik\nJika ruam berlaku, hentikan ubat dan jumpa doktor",
      zh: "必须服完整个抗生素疗程\n如出现皮疹请停药就医",
      yue: "一定要食晒成個抗生素療程\n如果出疹請停藥睇醫生",
      ta: "ஆன்டிபயாடிக் மருந்தை முழுமையாக முடிக்கவும்\nசொறி ஏற்பட்டால் நிறுத்தி மருத்துவரை அணுகவும்",
    },
    needsReview: false,
    reviewReason: null,
  };

  const pass1 = scanResult.normalizePass1Extraction(rawAmoxPass1);
  assert.ok(pass1);
  const report = medicineValidator.validateExtraction(pass1);
  assert.equal(report.isValid, true, "clean Amoxicillin 500mg with ticked box must have zero flags");
  assert.equal(report.hasCriticalFlags, false);
  assert.equal(report.effectiveDrugClass, "antibiotic");
  assert.equal(report.matchedDrug?.canonicalName, "Amoxicillin");
  assert.equal(report.shouldRunFactCheck, false);

  const pass2Verified = {
    verification_status: "verified",
    corrections_made: [],
    confidence: 0.97,
    verified_data: {
      drug_class: "antibiotic",
      must_finish_course: true,
      medicineName: "Amoxicillin 500mg",
      dosageAmount: "1 kapsul",
      frequencyPerDay: 3,
      timingSlots: ["morning", "afternoon", "night"],
      mealRelation: "after_meal",
      translations: rawAmoxPass1.translations,
      medicineFunction: rawAmoxPass1.medicineFunction,
      courseCompletion: "must_finish",
      warnings: rawAmoxPass1.warnings,
      warningTranslations: rawAmoxPass1.warningTranslations,
      needsReview: false,
      reviewReason: null,
    },
  };

  const merged = medicineValidator.mergeAuditResponse(pass1, report, pass2Verified);
  assert.ok(merged);
  assert.equal(merged.verificationStatus, "verified");
  assert.equal(merged.courseCompletion, "must_finish", "genuine antibiotic MUST keep courseCompletion = must_finish");
  assert.ok(merged.warnings.includes("Habiskan semua antibiotik"), "antibiotic warning must remain intact");
  assert.equal(merged.needsReview, false);
  assert.equal(merged.drugClass, "antibiotic");

  // Verify FACT_CHECK_MODE=conditional skips Pass 2 when clean
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.ILMU_API_KEY;
  const originalMode = process.env.FACT_CHECK_MODE;
  process.env.ILMU_API_KEY = "test-key";
  process.env.FACT_CHECK_MODE = "conditional";

  try {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(rawAmoxPass1) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const res = await POST(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: "AAAA", mimeType: "image/png" }),
      }),
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(calls, 1, "conditional mode must skip Pass 2 when Layer 2 finds zero flags & high confidence");
    assert.equal(body.verificationStatus, "verified");
    assert.equal(body.courseCompletion, "must_finish");
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.ILMU_API_KEY;
    else process.env.ILMU_API_KEY = originalKey;
    if (originalMode === undefined) delete process.env.FACT_CHECK_MODE;
    else process.env.FACT_CHECK_MODE = originalMode;
  }
}

// ---------------------------------------------------------------------------
// Test 12 — Low-confidence illegible label & NDJSON progress streaming
// ---------------------------------------------------------------------------
async function testLowConfidenceNeedsReview({ scanResult, medicineValidator }) {
  const { POST } = await import(
    pathToFileURL(path.join(buildDir, "app/api/scan/route.js")).href
  );

  // Empty / non-alpha OCR input edge case
  const emptyCandidates = medicineValidator.findDrugCandidates("??? 50", null);
  assert.equal(emptyCandidates.exactEntry, null);
  assert.equal(emptyCandidates.candidates.length, 0);

  const blurryPass1Raw = {
    handwritten_indication: null,
    raw_ocr_drug_name: "??? 50",
    normalized_drug_name: "Unclear",
    drug_class: "unknown",
    dosage: "1 biji",
    meal_rule: "after_meal",
    checkbox_states: {
      gastric_pain_after_food: "not_present",
      drowsiness_avoid_alcohol: "not_present",
      complete_antibiotic_course: "not_present",
    },
    must_finish_course: false,
    extraction_confidence: 0.38,
    medicineName: "Unclear",
    dosageAmount: "1 biji",
    frequencyPerDay: 1,
    timingSlots: ["morning"],
    mealRelation: "after_meal",
    translations: {
      ms: "Nama ubat tidak jelas pada label.",
      zh: "药袋上的药名模糊不清。",
      yue: "藥袋上面嘅藥名唔清楚。",
      ta: "மருந்தின் பெயர் தெளிவாகத் தெரியவில்லை.",
    },
    warnings: "",
    needsReview: true,
    reviewReason: "Tulisan tangan nama ubat terlalu kabur untuk dibaca dengan selamat.",
  };

  const pass1 = scanResult.normalizePass1Extraction(blurryPass1Raw);
  assert.ok(pass1);
  const report = medicineValidator.validateExtraction(pass1);
  assert.equal(report.hasCriticalFlags, true);
  assert.ok(report.flags.some((f) => f.code === "low_extraction_confidence"));

  // Even if Pass 2 accidentally claims "verified" with low confidence (0.45) or "Unclear" name,
  // mergeAuditResponse MUST escalate to needs_review!
  const lowConfPass2 = {
    verification_status: "verified",
    corrections_made: [],
    confidence: 0.45,
    verified_data: {
      drug_class: "unknown",
      must_finish_course: false,
      medicineName: "Unclear",
      dosageAmount: "1 biji",
      frequencyPerDay: 1,
      timingSlots: ["morning"],
      mealRelation: "after_meal",
      translations: blurryPass1Raw.translations,
      warnings: "",
      needsReview: false,
      reviewReason: null,
    },
  };

  const merged = medicineValidator.mergeAuditResponse(pass1, report, lowConfPass2);
  assert.ok(merged);
  assert.equal(merged.verificationStatus, "needs_review", "low-confidence illegible scan must force needs_review");
  assert.equal(merged.needsReview, true, "needsReview boolean must be forced to true");
  assert.ok(typeof merged.reviewReason === "string" && merged.reviewReason.trim().length > 0);

  //Impossible strength on known drug ("Meloxicam 75 mg") unresolved after Pass 2 -> needs_review
  const impossibleStrengthMerged = medicineValidator.mergeAuditResponse(
    pass1,
    report,
    {
      verification_status: "corrected",
      corrections_made: ["Read as Meloxicam 75 mg"],
      confidence: 0.91,
      verified_data: {
        ...lowConfPass2.verified_data,
        drug_class: "nsaid",
        medicineName: "Meloxicam 75 mg",
      },
    },
  );
  assert.equal(
    impossibleStrengthMerged.verificationStatus,
    "needs_review",
    "impossible strength (Meloxicam 75 mg) must trigger needs_review",
  );
  assert.equal(impossibleStrengthMerged.needsReview, true);

  // Verify NDJSON two-stage streaming emits stage:extracting -> stage:verifying -> result
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.ILMU_API_KEY;
  process.env.ILMU_API_KEY = "test-key";

  try {
    let callIdx = 0;
    globalThis.fetch = async () => {
      callIdx += 1;
      const payload =
        callIdx === 1
          ? blurryPass1Raw
          : {
              verification_status: "needs_review",
              corrections_made: [],
              confidence: 0.42,
              verified_data: {
                ...lowConfPass2.verified_data,
                needsReview: true,
                reviewReason: "Tulisan nama ubat kabur. Sila rujuk ahli farmasi.",
              },
            };
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(payload) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const res = await POST(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson",
        },
        body: JSON.stringify({ imageBase64: "AAAA", mimeType: "image/png" }),
      }),
    );
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("content-type")?.includes("application/x-ndjson"));
    const lines = (await res.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.equal(lines.length, 3);
    assert.deepEqual(lines[0], { type: "stage", stage: "extracting" });
    assert.deepEqual(lines[1], { type: "stage", stage: "verifying" });
    assert.equal(lines[2].type, "result");
    assert.equal(lines[2].data.verificationStatus, "needs_review");
    assert.equal(lines[2].data.needsReview, true);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.ILMU_API_KEY;
    else process.env.ILMU_API_KEY = originalKey;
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
  const medicineValidator = await import(pathToFileURL(path.join(buildDir, "lib/medicineValidator.js")).href);
  const tts = await import(pathToFileURL(path.join(buildDir, "lib/tts.js")).href);

  const tests = [
    ["fractional dosage in reminder scripts", () => testFractionalDosage(alarmService)],
    ["concurrent dose marks", () => testConcurrentDoseMarks(doseService)],
    ["concurrent alarm patches", () => testConcurrentAlarmPatches(alarmService)],
    ["midnight taken suppression", () => testMidnightSuppression({ ...alarmService, ...alarmTypes })],
    ["doses slot validation", () => testDosesSlotValidation({ imports: null })],
    ["frequencyPerDay normalization", () => testFrequencyNormalization({ scanResult })],
    ["scan finish_reason rejection", () => testScanFinishReason()],
    ["Cantonese voice selection", () => testCantoneseVoiceSelection({ tts })],
    ["stale playback cancellation", () => testStalePlaybackCancellation({ tts })],
    ["MOLAXICON 75 + PAIN + unchecked antibiotic regression", () => testMolaxiconRegression({ scanResult, medicineValidator })],
    ["genuine antibiotic (Amoxicillin 500mg) preserves must_finish", () => testGenuineAntibioticPreserved({ scanResult, medicineValidator })],
    ["low-confidence illegible label & NDJSON stage stream", () => testLowConfidenceNeedsReview({ scanResult, medicineValidator })],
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
