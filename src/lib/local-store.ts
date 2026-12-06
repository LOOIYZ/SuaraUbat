// Browser-side persistence for the SuaraUbat schedule, alarm settings, and
// daily dose logs. Serverless deployments (Vercel) have read-only, ephemeral
// filesystems, so the client keeps its own copy of the data in localStorage
// and mirrors the exact response shapes the server routes produced, so every
// UI consumer of client-api works unchanged.
//
// Nothing here may import node:fs/node:path or the *-service modules: this
// file ships in the client bundle. Only pure type/validator modules are safe:
// schedule-types, alarm-types, and dose-types import nothing Node-specific.

import {
  containsIcNumber,
  isMealRelation,
  isScheduledMedicine,
  isScheduleSlot,
  isValidPhotoDataUrl,
  type GroupedSchedule,
  type MealRelation,
  type ScheduleSlot,
  type ScheduledMedicine,
} from "./schedule-types";
import {
  ALARM_SLOTS,
  createDefaultAlarmSettings,
  isAlarmSettings,
  isValidTimeString,
  type AlarmSettings,
  type AlarmSlot,
  type DueMedicineItem,
  type DueReminderPayload,
  type ReminderScripts,
} from "./alarm-types";
import {
  buildDoseKey,
  isDoseLog,
  isValidDateString,
  type DailyDoseSummary,
  type DoseCounters,
  type DoseLog,
} from "./dose-types";

// ---------------------------------------------------------------------------
// Storage keys
// ---------------------------------------------------------------------------

export const MEDICINES_KEY = "suaraubat:medicines:v1";
export const ALARMS_KEY = "suaraubat:alarms:v1";
export const DOSES_KEY = "suaraubat:doses:v1";

/** Dose logs older than this many Malaysia calendar days are pruned on write. */
const DOSE_RETENTION_DAYS = 30;

const MAX_MEDICINE_NAME_LENGTH = 200;
const MAX_DOSAGE_AMOUNT_LENGTH = 100;

/** Slots that count toward the daily progress total (PRN never blocks allDone). */
const recurringSlots: readonly ScheduleSlot[] = ["morning", "afternoon", "night"];

// ---------------------------------------------------------------------------
// Safe ID generation
// ---------------------------------------------------------------------------

// crypto.randomUUID is only guaranteed in secure contexts (https or
// localhost); plain-http LAN testing (http://192.168.x.x:3000) lacks it, so
// fall back to a collision-resistant time+random id.
export function generateId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// Malaysia timezone helpers (Asia/Kuala_Lumpur, UTC+8) — parity with
// alarm-service.ts / dose-service.ts
// ---------------------------------------------------------------------------

export type MalaysiaTimeParts = {
  hour: number;
  minute: number;
  nowMYT: string;
};

const mytFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuala_Lumpur",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function getMalaysiaTimeParts(now: Date): MalaysiaTimeParts {
  const parts = mytFormatter.formatToParts(now);
  const get = (type: string): string => {
    const part = parts.find((entry) => entry.type === type);
    return part?.value ?? "";
  };

  const rawHour = get("hour");
  const parsedHour = Number.parseInt(rawHour, 10);
  // Some ICU builds render midnight as "24" in en-GB with hour12: false.
  const hour = Number.isNaN(parsedHour) ? 0 : parsedHour % 24;
  const rawMinute = get("minute");
  const parsedMinute = Number.parseInt(rawMinute, 10);
  const minute = Number.isNaN(parsedMinute) ? 0 : parsedMinute;

  return {
    hour,
    minute,
    nowMYT: `${get("year")}-${get("month")}-${get("day")} ${rawHour}:${rawMinute}:${get("second")} MYT`,
  };
}

// Derives the previous Malaysia calendar date ("YYYY-MM-DD") from a moment in
// time, using MYT Y/M/D arithmetic rather than UTC day subtraction.
export function getPreviousMalaysiaDateString(now: Date): string {
  const today = getMalaysiaTimeParts(now).nowMYT.slice(0, 10);
  const [year, month, day] = today.split("-").map((part) => Number.parseInt(part, 10));
  const yesterday = new Date(Date.UTC(year, month - 1, day - 1));
  const pad = (value: number) => `${value}`.padStart(2, "0");
  return `${yesterday.getUTCFullYear()}-${pad(yesterday.getUTCMonth() + 1)}-${pad(yesterday.getUTCDate())}`;
}

export function getMalaysiaDateString(now: Date = new Date()): string {
  const parts = getMalaysiaTimeParts(now);
  // nowMYT is "YYYY-MM-DD HH:mm:ss MYT"; the date is the first 10 characters.
  return parts.nowMYT.slice(0, 10);
}

// ---------------------------------------------------------------------------
// Slot normalization & grouping — parity with schedule-service.ts
// ---------------------------------------------------------------------------

// Raw scan results use "evening"; the schedule collapses it into "night".
const slotAliases: Record<string, ScheduleSlot> = {
  morning: "morning",
  afternoon: "afternoon",
  evening: "night",
  night: "night",
  as_needed: "as_needed",
};

export function normalizeTimingSlots(timingSlots: string[]): ScheduleSlot[] {
  const slots: ScheduleSlot[] = [];
  for (const raw of timingSlots) {
    const slot = slotAliases[raw];
    if (slot && !slots.includes(slot)) {
      slots.push(slot);
    }
  }
  return slots.length > 0 ? slots : ["as_needed"];
}

export function groupMedicinesBySlot(medicines: ScheduledMedicine[]): GroupedSchedule {
  const grouped: GroupedSchedule = {
    morning: { medicines: [], medicineCount: 0 },
    afternoon: { medicines: [], medicineCount: 0 },
    night: { medicines: [], medicineCount: 0 },
    as_needed: { medicines: [], medicineCount: 0 },
  };

  for (const medicine of medicines) {
    for (const slot of medicine.slots) {
      grouped[slot].medicines.push(medicine);
      grouped[slot].medicineCount += 1;
    }
  }

  return grouped;
}

// ---------------------------------------------------------------------------
// Resilient storage wrapper — never let storage problems crash the UI
// ---------------------------------------------------------------------------

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

// In-memory fallback for private/incognito windows where localStorage access
// throws SecurityError, or when quota is exceeded. Session-scoped: data lasts
// only for the visit, but the app stays fully usable.
class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/**
 * Wraps a Storage-like interface so every read/write is safe:
 * - SSR-guarded (no window → memory storage),
 * - every operation in try/catch with a memory fallback on throw
 *   (SecurityError / QuotaExceededError in private mode),
 * - JSON parsed defensively on read: corrupt payloads yield the fallback
 *   value instead of throwing or leaking undefined/NaN into React.
 */
export class SafeStorage {
  private readonly primary: StorageLike;
  private fallback: MemoryStorage | null = null;

  constructor(primary?: StorageLike) {
    if (primary) {
      this.primary = primary;
      return;
    }
    // SSR and static prerendering have no localStorage; use the same memory
    // path as a blocked storage so the module never throws on import.
    this.primary =
      typeof window !== "undefined" ? (window.localStorage as StorageLike) : new MemoryStorage();
  }

  private readThrough(): StorageLike {
    return this.fallback ?? this.primary;
  }

  read(key: string): string | null {
    try {
      return this.readThrough().getItem(key);
    } catch {
      this.fallback ??= new MemoryStorage();
      try {
        return this.fallback.getItem(key);
      } catch {
        return null;
      }
    }
  }

  write(key: string, value: string): void {
    try {
      this.readThrough().setItem(key, value);
    } catch {
      this.fallback ??= new MemoryStorage();
      try {
        this.fallback.setItem(key, value);
      } catch {
        // Even the memory path failed; the app keeps running without persisting.
      }
    }
  }

  remove(key: string): void {
    try {
      this.readThrough().removeItem(key);
    } catch {
      this.fallback ??= new MemoryStorage();
      try {
        this.fallback.removeItem(key);
      } catch {
        // Ignore: nothing to clean up.
      }
    }
  }
}

/** Parses JSON from storage; corrupt/missing values fall back to `fallback`. */
function readJson<T>(storage: SafeStorage, key: string, fallback: T): T {
  const raw = storage.read(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Domain store — the client-side mirror of the three JSON repositories
// ---------------------------------------------------------------------------

/**
 * Returned by LocalStore write methods instead of throwing, so callers can
 * discriminate success values from validation failures with instanceof.
 * `status` mirrors the HTTP status the equivalent server route would return.
 */
export class StoreError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "StoreError";
    this.status = status;
  }
}

export type LocalStoreOptions = {
  storage?: StorageLike;
  now?: () => Date;
  idFactory?: () => string;
};

export class LocalStore {
  private readonly storage: SafeStorage;
  private readonly now: () => Date;
  private readonly idFactory: () => string;

  constructor(options: LocalStoreOptions = {}) {
    this.storage = new SafeStorage(options.storage);
    this.now = options.now ?? (() => new Date());
    this.idFactory = options.idFactory ?? generateId;
  }

  // -- low-level collection readers (validated on every read) ---------------

  private readMedicines(): ScheduledMedicine[] {
    const parsed = readJson<unknown>(this.storage, MEDICINES_KEY, []);
    if (!Array.isArray(parsed)) return [];
    // Drop schema-drifted records instead of propagating them to React.
    return parsed.filter((entry): entry is ScheduledMedicine => isScheduledMedicine(entry));
  }

  private writeMedicines(medicines: ScheduledMedicine[]): void {
    this.storage.write(MEDICINES_KEY, JSON.stringify(medicines));
  }

  private readDoses(): DoseLog[] {
    const parsed = readJson<unknown>(this.storage, DOSES_KEY, []);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is DoseLog => isDoseLog(entry));
  }

  private writeDoses(logs: DoseLog[]): void {
    this.storage.write(DOSES_KEY, JSON.stringify(logs));
  }

  private readAlarms(): AlarmSettings {
    const parsed = readJson<unknown>(this.storage, ALARMS_KEY, null);
    return isAlarmSettings(parsed) ? parsed : createDefaultAlarmSettings();
  }

  private writeAlarms(settings: AlarmSettings): void {
    this.storage.write(ALARMS_KEY, JSON.stringify(settings));
  }

  // -- schedule CRUD — parity with /api/schedule and /api/schedule/[id] -----

  async listMedicines(): Promise<{ medicines: ScheduledMedicine[]; grouped: GroupedSchedule }> {
    const medicines = this.readMedicines();
    return { medicines, grouped: groupMedicinesBySlot(medicines) };
  }

  async addMedicine(input: {
    medicineName: string;
    dosageAmount: string;
    timingSlots: string[] | string;
    mealRelation?: MealRelation;
    photoDataUrl?: string;
  }): Promise<{ medicine: ScheduledMedicine; grouped: GroupedSchedule } | StoreError> {
    const { medicineName, dosageAmount, timingSlots, mealRelation, photoDataUrl } = input;

    if (typeof medicineName !== "string" || medicineName.trim().length === 0) {
      return new StoreError(400, "medicineName must be a non-empty string.");
    }
    if (typeof dosageAmount !== "string" || dosageAmount.trim().length === 0) {
      return new StoreError(400, "dosageAmount must be a non-empty string.");
    }
    if (
      typeof timingSlots !== "string" &&
      !(Array.isArray(timingSlots) && timingSlots.every((slot: unknown) => typeof slot === "string"))
    ) {
      return new StoreError(400, "timingSlots must be an array of strings.");
    }
    if (mealRelation !== undefined && !isMealRelation(mealRelation)) {
      return new StoreError(400, "mealRelation must be one of: before_meal, after_meal, anytime.");
    }
    if (photoDataUrl !== undefined && !isValidPhotoDataUrl(photoDataUrl)) {
      return new StoreError(400, "photoDataUrl must be a valid base64 JPEG, PNG, or WebP image.");
    }

    const name = medicineName.trim().slice(0, MAX_MEDICINE_NAME_LENGTH);
    const dosage = dosageAmount.trim().slice(0, MAX_DOSAGE_AMOUNT_LENGTH);
    if (containsIcNumber(name, dosage)) {
      return new StoreError(400, "Medicine fields must not contain IC numbers or personal data.");
    }

    const slots = normalizeTimingSlots(
      typeof timingSlots === "string" ? [timingSlots] : timingSlots,
    );
    const relation: MealRelation = mealRelation ?? "anytime";

    const timestamp = this.now().toISOString();
    const medicine: ScheduledMedicine = {
      id: this.idFactory(),
      medicineName: name,
      dosageAmount: dosage,
      slots,
      mealRelation: relation,
      ...(photoDataUrl ? { photoDataUrl } : {}),
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    const medicines = this.readMedicines();
    medicines.push(medicine);
    this.writeMedicines(medicines);

    return { medicine, grouped: groupMedicinesBySlot(medicines) };
  }

  async updateMedicine(
    id: string,
    patch: {
      dosageAmount?: string;
      slots?: ScheduleSlot[];
      timingSlots?: string[];
      mealRelation?: MealRelation;
      photoDataUrl?: string | null;
    },
  ): Promise<{ medicine: ScheduledMedicine; grouped: GroupedSchedule } | StoreError> {
    const medicines = this.readMedicines();
    const existing = medicines.find((medicine) => medicine.id === id);
    if (!existing) {
      return new StoreError(404, "Medicine not found.");
    }

    const keys = Object.keys(patch);
    const allowedKeys = new Set(["dosageAmount", "slots", "timingSlots", "mealRelation", "photoDataUrl"]);
    if (keys.length === 0 || keys.some((key) => !allowedKeys.has(key))) {
      return new StoreError(400, "Only dosageAmount, slots, mealRelation, and photoDataUrl can be updated.");
    }

    let nextDosage = existing.dosageAmount;
    if (patch.dosageAmount !== undefined) {
      if (typeof patch.dosageAmount !== "string" || patch.dosageAmount.trim().length === 0) {
        return new StoreError(400, "dosageAmount must be a non-empty string.");
      }
      nextDosage = patch.dosageAmount.trim().slice(0, MAX_DOSAGE_AMOUNT_LENGTH);
    }

    let nextSlots = existing.slots;
    const rawSlots = patch.timingSlots ?? patch.slots;
    if (rawSlots !== undefined) {
      if (
        !Array.isArray(rawSlots) ||
        rawSlots.some((slot: unknown) => typeof slot !== "string")
      ) {
        return new StoreError(400, "slots must be an array of strings.");
      }
      nextSlots = normalizeTimingSlots(rawSlots);
    }

    let nextMealRelation = existing.mealRelation;
    if (patch.mealRelation !== undefined) {
      if (!isMealRelation(patch.mealRelation)) {
        return new StoreError(400, "mealRelation must be one of: before_meal, after_meal, anytime.");
      }
      nextMealRelation = patch.mealRelation;
    }

    let nextPhotoDataUrl = existing.photoDataUrl;
    if (patch.photoDataUrl !== undefined) {
      if (patch.photoDataUrl === null) {
        nextPhotoDataUrl = undefined;
      } else if (!isValidPhotoDataUrl(patch.photoDataUrl)) {
        return new StoreError(400, "photoDataUrl must be a valid base64 JPEG, PNG, or WebP image.");
      } else {
        nextPhotoDataUrl = patch.photoDataUrl;
      }
    }

    if (containsIcNumber(nextDosage)) {
      return new StoreError(400, "Medicine fields must not contain IC numbers or personal data.");
    }

    const updated: ScheduledMedicine = {
      id: existing.id,
      medicineName: existing.medicineName,
      dosageAmount: nextDosage,
      slots: nextSlots,
      mealRelation: nextMealRelation,
      ...(nextPhotoDataUrl ? { photoDataUrl: nextPhotoDataUrl } : {}),
      createdAt: existing.createdAt,
      updatedAt: this.now().toISOString(),
    };

    if (!isScheduledMedicine(updated)) {
      return new StoreError(400, "The update would produce an invalid medicine record.");
    }

    const next = medicines.map((medicine) => (medicine.id === id ? updated : medicine));
    this.writeMedicines(next);

    // Removing a timing slot orphans its dose log: purge today's log for the
    // removed slots so the progress bar (taken / total) stays accurate.
    const removedSlots = existing.slots.filter((slot) => !nextSlots.includes(slot));
    if (removedSlots.length > 0) {
      this.purgeDoseLogs({
        medicineId: id,
        slots: removedSlots,
        date: getMalaysiaDateString(this.now()),
      });
    }

    return { medicine: updated, grouped: groupMedicinesBySlot(next) };
  }

  async removeMedicine(id: string): Promise<{ ok: true; grouped: GroupedSchedule } | StoreError> {
    const medicines = this.readMedicines();
    const next = medicines.filter((medicine) => medicine.id !== id);
    if (next.length === medicines.length) {
      return new StoreError(404, "Medicine not found.");
    }
    this.writeMedicines(next);

    // Cascading cleanup: a deleted medicine's dose logs must never linger and
    // inflate a future day's "taken" counts (the id could be reused otherwise).
    const logs = this.readDoses();
    const remainingLogs = logs.filter((log) => log.medicineId !== id);
    if (remainingLogs.length !== logs.length) {
      this.writeDoses(remainingLogs);
    }

    return { ok: true, grouped: groupMedicinesBySlot(next) };
  }

  // -- alarm settings — parity with /api/alarms ------------------------------

  async getAlarms(): Promise<{ alarms: AlarmSettings }> {
    return { alarms: this.readAlarms() };
  }

  async patchAlarms(
    patches: Partial<Record<AlarmSlot, { time?: string; enabled?: boolean }>>,
  ): Promise<{ alarms: AlarmSettings } | StoreError> {
    if (!isObjectRecord(patches) || Object.keys(patches).length === 0) {
      return new StoreError(400, "body.slots must be an object with at least one slot.");
    }

    for (const key of Object.keys(patches)) {
      if (!isAlarmSlotKey(key)) {
        return new StoreError(400, "body.slots keys must be one of: morning, afternoon, night.");
      }
      const patch = (patches as Record<string, unknown>)[key];
      if (!isObjectRecord(patch)) {
        return new StoreError(400, `slots.${key} must be an object.`);
      }
      const { time, enabled } = patch as Record<string, unknown>;
      if (time === undefined && enabled === undefined) {
        return new StoreError(400, `slots.${key} must provide at least time or enabled.`);
      }
      if (time !== undefined && !isValidTimeString(time)) {
        return new StoreError(400, `slots.${key}.time must be a valid 24-hour "HH:mm" time.`);
      }
      if (enabled !== undefined && typeof enabled !== "boolean") {
        return new StoreError(400, `slots.${key}.enabled must be a boolean.`);
      }
    }

    // Merge onto the latest settings, applying only provided fields.
    const current = this.readAlarms();
    const slots: Record<AlarmSlot, { slot: AlarmSlot; time: string; enabled: boolean }> = {
      morning: { ...current.slots.morning },
      afternoon: { ...current.slots.afternoon },
      night: { ...current.slots.night },
    };
    for (const key of ["morning", "afternoon", "night"] as const) {
      const patch = (patches as Partial<Record<AlarmSlot, { time?: string; enabled?: boolean }>>)[key];
      if (!patch) continue;
      if (patch.time !== undefined && isValidTimeString(patch.time)) {
        slots[key].time = patch.time;
      }
      if (patch.enabled !== undefined && typeof patch.enabled === "boolean") {
        slots[key].enabled = patch.enabled;
      }
    }

    const settings: AlarmSettings = {
      timezone: current.timezone,
      slots,
      updatedAt: this.now().toISOString(),
    };
    this.writeAlarms(settings);
    return { alarms: settings };
  }

  // -- dose tracker — parity with /api/doses ---------------------------------

  async getDailySummary(date?: string): Promise<DailyDoseSummary> {
    const target =
      date !== undefined && isValidDateString(date)
        ? date
        : getMalaysiaDateString(this.now());
    const logs = this.listLogsByDate(target);
    const medicines = this.readMedicines();
    return buildDailyDoseSummary(target, medicines, logs);
  }

  async markDoseTaken(
    medicineId: string,
    slot: ScheduleSlot,
    date?: string,
  ): Promise<{ log: DoseLog; alreadyTaken: boolean; summary: DailyDoseSummary } | StoreError> {
    if (typeof medicineId !== "string" || medicineId.length === 0) {
      return new StoreError(400, "medicineId must be a non-empty string.");
    }
    if (!isScheduleSlot(slot)) {
      return new StoreError(400, "slot must be one of: morning, afternoon, night, as_needed.");
    }

    let target: string;
    if (date === undefined || date === null) {
      target = getMalaysiaDateString(this.now());
    } else if (isValidDateString(date)) {
      target = date;
    } else {
      return new StoreError(400, "date must be a valid YYYY-MM-DD calendar date.");
    }

    const medicines = this.readMedicines();
    const medicine = medicines.find((entry) => entry.id === medicineId);
    if (!medicine) {
      return new StoreError(404, "Medicine not found");
    }
    if (!medicine.slots.includes(slot)) {
      return new StoreError(400, "Medicine is not scheduled for this slot");
    }

    const logs = this.prunedLogs();
    const key = buildDoseKey(target, medicineId, slot);
    const existing = logs.find((log) => log.key === key);
    if (existing) {
      // Idempotent: never duplicate or refresh an already-taken dose.
      return {
        log: existing,
        alreadyTaken: true,
        summary: this.summaryFor(target, medicines, logs),
      };
    }

    const log: DoseLog = {
      key,
      date: target,
      medicineId,
      slot,
      status: "taken",
      takenAt: this.now().toISOString(),
    };
    logs.push(log);
    this.writeDoses(logs);

    return {
      log,
      alreadyTaken: false,
      summary: this.summaryFor(target, medicines, logs),
    };
  }

  async undoDoseTaken(
    medicineId: string,
    slot: ScheduleSlot,
    date?: string,
  ): Promise<{ undone: true; summary: DailyDoseSummary } | StoreError> {
    if (typeof medicineId !== "string" || medicineId.length === 0) {
      return new StoreError(400, "medicineId must be a non-empty string.");
    }
    if (!isScheduleSlot(slot)) {
      return new StoreError(400, "slot must be one of: morning, afternoon, night, as_needed.");
    }

    let target: string;
    if (date === undefined || date === null) {
      target = getMalaysiaDateString(this.now());
    } else if (isValidDateString(date)) {
      target = date;
    } else {
      return new StoreError(400, "date must be a valid YYYY-MM-DD calendar date.");
    }

    const logs = this.readDoses();
    const key = buildDoseKey(target, medicineId, slot);
    const next = logs.filter((log) => log.key !== key);
    if (next.length === logs.length) {
      return new StoreError(404, "Dose log not found");
    }
    this.writeDoses(next);

    return { undone: true, summary: this.summaryFor(target, this.readMedicines(), next) };
  }

  // -- due reminders — parity with /api/alarms/due + alarm-service.ts --------

  async getDueReminders(options?: {
    simulateSlot?: AlarmSlot;
  }): Promise<{ nowMYT: string; dueReminders: DueReminderPayload[] }> {
    const now = this.now();
    const todayDate = getMalaysiaDateString(now);
    const previousDate = getPreviousMalaysiaDateString(now);

    const settings = this.readAlarms();
    const medicines = this.readMedicines();
    const logs = this.readDoses();
    // An alarm whose window wraps midnight belongs to yesterday's occurrence,
    // so logs for both dates must be available to the due calculation.
    const doseLogsByDate = new Map<string, ReadonlyArray<{ key: string }>>([
      [todayDate, logs.filter((log) => log.date === todayDate)],
      [previousDate, logs.filter((log) => log.date === previousDate)],
    ]);

    return getDueReminders(settings, medicines, {
      now,
      simulateSlot: options?.simulateSlot,
      doseLogsByDate,
    });
  }

  // -- internal helpers -------------------------------------------------------

  private listLogsByDate(date: string): DoseLog[] {
    return this.readDoses().filter((log) => log.date === date);
  }

  private summaryFor(date: string, medicines: ScheduledMedicine[], logs: DoseLog[]): DailyDoseSummary {
    return buildDailyDoseSummary(date, medicines, logs.filter((log) => log.date === date));
  }

  /** Reads logs, drops anything older than the retention window. */
  private prunedLogs(): DoseLog[] {
    const logs = this.readDoses();
    const cutoff = getPreviousMalaysiaDateString(
      addDays(this.now(), -(DOSE_RETENTION_DAYS - 1)),
    );
    const kept = logs.filter((log) => log.date >= cutoff);
    if (kept.length !== logs.length) {
      this.writeDoses(kept);
    }
    return kept;
  }

  /** Removes dose logs for a medicine's specific slots on one date. */
  private purgeDoseLogs(input: { medicineId: string; slots: ScheduleSlot[]; date: string }): void {
    const logs = this.readDoses();
    const { medicineId, slots, date } = input;
    const next = logs.filter(
      (log) => !(log.medicineId === medicineId && log.date === date && slots.includes(log.slot)),
    );
    if (next.length !== logs.length) {
      this.writeDoses(next);
    }
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAlarmSlotKey(value: string): value is AlarmSlot {
  return value === "morning" || value === "afternoon" || value === "night";
}

/** Shifts a Date by whole calendar days (keeps the wall clock time). */
function addDays(now: Date, days: number): Date {
  return new Date(now.getTime() + days * 86_400_000);
}

// ---------------------------------------------------------------------------
// Daily summary — parity with dose-service.ts buildDailyDoseSummary
// ---------------------------------------------------------------------------

export function buildDailyDoseSummary(
  date: string,
  medicines: ScheduledMedicine[],
  logs: DoseLog[],
): DailyDoseSummary {
  const takenKeys = new Set(
    logs.filter((log) => log.date === date).map((log) => log.key),
  );

  // PRN (as_needed) medicines are excluded so optional doses never block allDone.
  const scheduledPairs = medicines.flatMap((medicine) =>
    recurringSlots
      .filter((slot) => medicine.slots.includes(slot))
      .map((slot) => ({ medicineId: medicine.id, slot })),
  );

  const totalScheduledDoses = scheduledPairs.length;
  const takenCount = scheduledPairs.filter((pair) =>
    takenKeys.has(buildDoseKey(date, pair.medicineId, pair.slot)),
  ).length;
  const remainingCount = Math.max(0, totalScheduledDoses - takenCount);

  return {
    date,
    logs,
    takenKeys: [...takenKeys],
    summary: {
      totalScheduledDoses,
      takenCount,
      remainingCount,
      allDone: totalScheduledDoses > 0 && remainingCount === 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Due-reminder engine — parity with alarm-service.ts getDueReminders
// ---------------------------------------------------------------------------

const ALARM_SLOT_LABELS: Record<AlarmSlot, { ms: string; zh: string; yue: string; ta: string }> = {
  morning: { ms: "pagi", zh: "早上", yue: "朝早", ta: "காலை" },
  afternoon: { ms: "tengah hari", zh: "中午", yue: "晏昼", ta: "மதியம்" },
  night: { ms: "malam", zh: "晚上", yue: "夜晚", ta: "இரவு" },
};

// Medicine names may carry slashes ("Metformin 500mg / Glucophage") that a
// voice would read aloud as the word "slash"; replace them with spaces.
function sanitizeMedicineName(text: string): string {
  return text.replaceAll("/", " ").replace(/\s+/g, " ").trim();
}

// Dosage text keeps "/" — fractional doses like "1/2 biji" must be spoken as
// "half", not mangled into "1 2 biji".
function sanitizeDosageAmount(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function buildReminderScripts(
  slot: AlarmSlot,
  medicines: DueMedicineItem[],
): ReminderScripts {
  const labels = ALARM_SLOT_LABELS[slot];

  const list = {
    en: medicines
      .map(
        (medicine) =>
          `${sanitizeMedicineName(medicine.medicineName)}, ${sanitizeDosageAmount(medicine.dosageAmount)}`,
      )
      .join(", "),
    ms: medicines
      .map(
        (medicine) =>
          `${sanitizeMedicineName(medicine.medicineName)} sebanyak ${sanitizeDosageAmount(medicine.dosageAmount)}`,
      )
      .join(", "),
    zh: medicines
      .map(
        (medicine) =>
          `${sanitizeMedicineName(medicine.medicineName)} ${sanitizeDosageAmount(medicine.dosageAmount)}`,
      )
      .join("、"),
    yue: medicines
      .map(
        (medicine) =>
          `${sanitizeMedicineName(medicine.medicineName)} ${sanitizeDosageAmount(medicine.dosageAmount)}`,
      )
      .join("、"),
    ta: medicines
      .map(
        (medicine) =>
          `${sanitizeMedicineName(medicine.medicineName)} ${sanitizeDosageAmount(medicine.dosageAmount)}`,
      )
      .join(", "),
  };

  return {
    en: `Time for your ${slot} medicine. Please take ${list.en}.`,
    ms: `Masa untuk makan ubat waktu ${labels.ms}. Sila ambil ${list.ms}.`,
    zh: `现在是${labels.zh}吃药时间。请服用${list.zh}。`,
    yue: `依家系${labels.yue}食药时间。请食${list.yue}。`,
    ta: `இது ${labels.ta} மருந்து எடுக்கும் நேரம். தயவுசெய்து ${list.ta} எடுத்துக்கொள்ளுங்கள்.`,
  };
}

export type DueRemindersOptions = {
  now?: Date;
  windowMinutes?: number;
  simulateSlot?: AlarmSlot;
  /**
   * Dose logs already marked taken, keyed by their MYT calendar date
   * ("YYYY-MM-DD"). A medicine whose dose for the alarm's occurrence date is
   * taken stops firing reminders — including occurrences that started shortly
   * before midnight.
   */
  doseLogsByDate?: ReadonlyMap<string, ReadonlyArray<{ key: string }>>;
};

function takenKeysFor(
  logsByDate: ReadonlyMap<string, ReadonlyArray<{ key: string }>> | undefined,
  date: string,
): ReadonlySet<string> {
  return new Set((logsByDate?.get(date) ?? []).map((log) => log.key));
}

export function getDueReminders(
  settings: AlarmSettings,
  medicines: ScheduledMedicine[],
  options?: DueRemindersOptions,
): { nowMYT: string; dueReminders: DueReminderPayload[] } {
  const now = options?.now ?? new Date();
  const windowMinutes = options?.windowMinutes ?? 15;

  const { hour, minute, nowMYT } = getMalaysiaTimeParts(now);
  const nowMinutes = hour * 60 + minute;
  const todayDate = nowMYT.slice(0, 10);
  const previousDate = getPreviousMalaysiaDateString(now);

  const dueReminders: DueReminderPayload[] = [];

  for (const slot of ALARM_SLOTS) {
    const config = settings.slots[slot];
    const simulate = options?.simulateSlot === slot;

    // In normal mode, decide which calendar date this alarm occurrence belongs
    // to. If the window wraps midnight — the scheduled clock time is later
    // than the current clock time — the occurrence started on the previous
    // MYT date. simulateSlot bypasses time and enabled checks and uses today.
    let occurrenceDate = todayDate;
    if (simulate) {
      // Simulation bypasses both the time window and the enabled check.
    } else {
      if (!config.enabled) {
        continue;
      }

      const [hourPart, minutePart] = config.time.split(":");
      const scheduledMinutes =
        Number.parseInt(hourPart, 10) * 60 + Number.parseInt(minutePart, 10);

      // Forward elapsed minutes with midnight wraparound: due at the scheduled
      // time and stays due for windowMinutes after — never early.
      const diff = (nowMinutes - scheduledMinutes + 1440) % 1440;
      if (diff < 0 || diff > windowMinutes) {
        continue;
      }

      if (scheduledMinutes > nowMinutes) {
        occurrenceDate = previousDate;
      }
    }

    if (options?.simulateSlot && !simulate) {
      continue;
    }

    const takenKeys = options?.doseLogsByDate
      ? takenKeysFor(options.doseLogsByDate, occurrenceDate)
      : undefined;
    let slotMedicines: DueMedicineItem[] = medicines
      .filter((medicine) => medicine.slots.includes(slot))
      .map((medicine) => ({
        id: medicine.id,
        medicineName: medicine.medicineName,
        dosageAmount: medicine.dosageAmount,
        mealRelation: medicine.mealRelation,
        ...(medicine.photoDataUrl ? { photoDataUrl: medicine.photoDataUrl } : {}),
      }));
    if (takenKeys) {
      slotMedicines = slotMedicines.filter(
        (medicine) => !takenKeys.has(buildDoseKey(occurrenceDate, medicine.id, slot)),
      );
    }
    if (slotMedicines.length === 0) {
      // Never return an empty reminder: skip slots with no (untaken) medicines.
      continue;
    }

    dueReminders.push({
      slot,
      scheduledTime: config.time,
      medicines: slotMedicines,
      reminderScripts: buildReminderScripts(slot, slotMedicines),
    });
  }

  return { nowMYT, dueReminders };
}

// ---------------------------------------------------------------------------
// Singleton shared by client-api so all tabs and hooks see one store
// ---------------------------------------------------------------------------

// Survive Next.js dev-mode hot reloads: the module re-instantiates, but the
// singleton (and its memory fallback) must not. Kept on globalThis.
type GlobalWithStore = typeof globalThis & {
  __suaraubatLocalStore?: LocalStore;
};
const globalWithStore = globalThis as GlobalWithStore;

export const localStore: LocalStore =
  globalWithStore.__suaraubatLocalStore ?? new LocalStore();
globalWithStore.__suaraubatLocalStore = localStore;
