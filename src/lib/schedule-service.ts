import { promises as fs } from "node:fs";
import path from "node:path";
import {
  isScheduledMedicine,
  type GroupedSchedule,
  type ScheduleSlot,
  type ScheduledMedicine,
} from "./schedule-types";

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

// Swap this for a Firestore adapter later without touching the API routes.
export interface ScheduleRepository {
  list(): Promise<ScheduledMedicine[]>;
  save(medicine: ScheduledMedicine): Promise<void>;
  remove(id: string): Promise<boolean>;
}

type JsonFileScheduleRepositoryOptions = {
  dataDirectory?: string;
};

// Survive Next.js dev-mode route reloads: the module re-instantiates, but the
// fallback store must not. Keep a per-path store on globalThis.
const memoryStoreSymbol = Symbol.for("suaraubat.schedule-memory-stores");
type MemoryStoreRegistry = Map<string, Map<string, ScheduledMedicine>>;
type GlobalWithRegistry = typeof globalThis & {
  [memoryStoreSymbol]?: MemoryStoreRegistry;
};

function getMemoryStore(dataDirectory: string): Map<string, ScheduledMedicine> {
  const registry = (globalThis as GlobalWithRegistry)[memoryStoreSymbol];
  const existing = registry?.get(dataDirectory);
  if (existing) {
    return existing;
  }
  const created = new Map<string, ScheduledMedicine>();
  if (registry) {
    registry.set(dataDirectory, created);
  } else {
    (globalThis as GlobalWithRegistry)[memoryStoreSymbol] = new Map([
      [dataDirectory, created],
    ]);
  }
  return created;
}

export function createJsonFileScheduleRepository(
  options: JsonFileScheduleRepositoryOptions = {},
): ScheduleRepository {
  const dataDirectory = options.dataDirectory ?? path.join(process.cwd(), ".data");
  const filePath = path.join(dataDirectory, "schedule.json");
  // Fallback store for read-only/serverless filesystems; data is not durable there.
  const memory = getMemoryStore(dataDirectory);
  let fileAccessFailed = false;

  async function readFromFile(): Promise<ScheduledMedicine[]> {
    if (fileAccessFailed) {
      return [...memory.values()];
    }

    let raw: string;
    try {
      raw = await fs.readFile(filePath, "utf8");
    } catch {
      return [...memory.values()];
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [...memory.values()];
    }

    if (!Array.isArray(parsed)) {
      return [...memory.values()];
    }

    const fromDisk = parsed.filter((entry: unknown) => isScheduledMedicine(entry));
    if (fromDisk.length > parsed.length) {
      // Persisted records that no longer validate (schema drift) are dropped, but
      // anything still in memory is kept so nothing is silently lost.
      return [...memory.values(), ...fromDisk.filter((entry) => !memory.has(entry.id))];
    }
    return fromDisk;
  }

  async function writeToFile(medicines: ScheduledMedicine[]): Promise<void> {
    const payload = JSON.stringify(medicines, null, 2);
    try {
      await fs.mkdir(dataDirectory, { recursive: true });
    } catch {
      fileAccessFailed = true;
      return;
    }

    // Atomic write: readers never see a half-written store.
    const tempPath = `${filePath}.${process.pid}.tmp`;
    try {
      await fs.writeFile(tempPath, payload);
      await fs.rename(tempPath, filePath);
    } catch (error) {
      // Windows/OneDrive commonly EPERM/EBUSY the rename while a sync client
      // holds the destination open; fall back to a direct non-atomic write.
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code !== "EPERM" && code !== "EBUSY") {
        fileAccessFailed = true;
        return;
      }
      try {
        await fs.writeFile(filePath, payload);
      } catch {
        fileAccessFailed = true;
      } finally {
        await fs.rm(tempPath, { force: true }).catch(() => undefined);
      }
    }
  }

  return {
    async list() {
      return readFromFile();
    },

    async save(medicine: ScheduledMedicine) {
      const medicines = await readFromFile();
      const index = medicines.findIndex((existing) => existing.id === medicine.id);
      if (index === -1) {
        medicines.push(medicine);
      } else {
        medicines[index] = medicine;
      }
      memory.set(medicine.id, medicine);
      await writeToFile(medicines);
    },

    async remove(id: string) {
      const medicines = await readFromFile();
      const next = medicines.filter((medicine) => medicine.id !== id);
      if (next.length === medicines.length) {
        return false;
      }
      memory.delete(id);
      await writeToFile(next);
      return true;
    },
  };
}
