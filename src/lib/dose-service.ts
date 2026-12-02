import { promises as fs } from "node:fs";
import path from "node:path";
import { isDoseLog, buildDoseKey, type DailyDoseSummary, type DoseLog } from "./dose-types";
import { isScheduleSlot, type ScheduleSlot, type ScheduledMedicine } from "./schedule-types";
import { getMalaysiaTimeParts, getPreviousMalaysiaDateString } from "./alarm-service";
import { AsyncMutex } from "./async-mutex";

const recurringSlots: readonly ScheduleSlot[] = ["morning", "afternoon", "night"];

export function getMalaysiaDateString(now: Date = new Date()): string {
  const parts = getMalaysiaTimeParts(now);
  // nowMYT is "YYYY-MM-DD HH:mm:ss MYT"; the date is the first 10 characters.
  return parts.nowMYT.slice(0, 10);
}

// F-02 and F-03 each own their own globalThis fallback key; the doses fallback
// must never collide with either, so use a dedicated plain key.
type GlobalWithDoseFallback = typeof globalThis & {
  __suaraubatDosesFallback?: DoseLog[];
};
const globalWithDoseFallback = globalThis as GlobalWithDoseFallback;

export interface DoseRepository {
  listByDate(date: string): Promise<DoseLog[]>;
  markTaken(input: {
    date: string;
    medicineId: string;
    slot: ScheduleSlot;
  }): Promise<{ log: DoseLog; alreadyTaken: boolean }>;
  unmarkTaken(input: { date: string; medicineId: string; slot: ScheduleSlot }): Promise<boolean>;
}

export class JsonDoseRepository implements DoseRepository {
  private readonly doseFilePath: string;
  // Serializes read–modify–write cycles within this process so concurrent
  // requests cannot lose writes. Cross-instance consistency would require
  // shared transactional storage.
  private readonly mutex = new AsyncMutex();
  private tempFileCounter = 0;

  constructor(dataDirectory: string = path.join(process.cwd(), ".data")) {
    this.doseFilePath = path.join(dataDirectory, "doses.json");
  }

  async listByDate(date: string): Promise<DoseLog[]> {
    return (await this.readAll()).filter((log) => log.date === date);
  }

  async markTaken(input: {
    date: string;
    medicineId: string;
    slot: ScheduleSlot;
  }): Promise<{ log: DoseLog; alreadyTaken: boolean }> {
    return this.mutex.withLock(async () => {
      const logs = await this.readAll();
      const key = buildDoseKey(input.date, input.medicineId, input.slot);
      const existing = logs.find((log) => log.key === key);
      if (existing) {
        // Idempotent: never duplicate or refresh an already-taken dose.
        return { log: existing, alreadyTaken: true };
      }

      const log: DoseLog = {
        key,
        date: input.date,
        medicineId: input.medicineId,
        slot: input.slot,
        status: "taken",
        takenAt: new Date().toISOString(),
      };
      logs.push(log);
      await this.writeAll(logs);
      return { log, alreadyTaken: false };
    });
  }

  async unmarkTaken(input: {
    date: string;
    medicineId: string;
    slot: ScheduleSlot;
  }): Promise<boolean> {
    return this.mutex.withLock(async () => {
      const logs = await this.readAll();
      const key = buildDoseKey(input.date, input.medicineId, input.slot);
      const next = logs.filter((log) => log.key !== key);
      if (next.length === logs.length) {
        return false;
      }
      await this.writeAll(next);
      return true;
    });
  }

  private async readAll(): Promise<DoseLog[]> {
    if (globalWithDoseFallback.__suaraubatDosesFallback) {
      return [...globalWithDoseFallback.__suaraubatDosesFallback];
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(await fs.readFile(this.doseFilePath, "utf8"));
    } catch {
      return [];
    }

    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((entry: unknown) => isDoseLog(entry));
  }

  private async writeAll(logs: DoseLog[]): Promise<void> {
    globalWithDoseFallback.__suaraubatDosesFallback = logs;
    const payload = JSON.stringify(logs, null, 2);

    try {
      await fs.mkdir(path.dirname(this.doseFilePath), { recursive: true });
    } catch {
      // Read-only filesystem (e.g. serverless): the globalThis fallback above
      // already holds the logs, so the write is complete for this process.
      return;
    }

    // Atomic write: readers never see a half-written log file. The suffix is
    // unique per write so concurrent in-process writes cannot collide.
    const tempPath = `${this.doseFilePath}.${process.pid}.${++this.tempFileCounter}.tmp`;
    try {
      await fs.writeFile(tempPath, payload);
      await fs.rename(tempPath, this.doseFilePath);
    } catch (error) {
      // Windows/OneDrive commonly EPERM/EBUSY the rename while a sync client
      // holds the destination open; fall back to a direct non-atomic write.
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code !== "EPERM" && code !== "EBUSY") {
        await fs.rm(tempPath, { force: true }).catch(() => undefined);
        return;
      }
      try {
        await fs.writeFile(this.doseFilePath, payload);
      } catch {
        // Disk write failed; the in-memory fallback keeps this process consistent.
      } finally {
        await fs.rm(tempPath, { force: true }).catch(() => undefined);
      }
    }
  }
}

export const doseRepository: DoseRepository = new JsonDoseRepository();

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

// isScheduleSlot is re-exported for convenience by API route files.
export { isScheduleSlot, getPreviousMalaysiaDateString };
