import { promises as fs } from "node:fs";
import path from "node:path";
import { isObject } from "./scan-result";
import type { ScheduledMedicine } from "./schedule-types";
import {
  ALARM_SLOTS,
  createDefaultAlarmSettings,
  isAlarmSettings,
  type AlarmSettings,
  type AlarmSlot,
  type DueMedicineItem,
  type DueReminderPayload,
  type ReminderScripts,
} from "./alarm-types";

const ALARM_SLOT_LABELS: Record<AlarmSlot, { ms: string; zh: string; yue: string; ta: string }> = {
  morning: { ms: "pagi", zh: "早上", yue: "朝早", ta: "காலை" },
  afternoon: { ms: "tengah hari", zh: "中午", yue: "晏昼", ta: "மதியம்" },
  night: { ms: "malam", zh: "晚上", yue: "夜晚", ta: "இரவு" },
};

// F-02's schedule store owns a Symbol.for-keyed registry on globalThis; the
// alarms fallback must never collide with it, so use a dedicated plain key.
type GlobalWithAlarmFallback = typeof globalThis & {
  __suaraubatAlarmsFallback?: AlarmSettings;
};
const globalWithAlarmFallback = globalThis as GlobalWithAlarmFallback;

export interface AlarmRepository {
  getSettings(): Promise<AlarmSettings>;
  saveSettings(settings: AlarmSettings): Promise<AlarmSettings>;
}

const alarmFilePath = path.join(process.cwd(), ".data", "alarms.json");

export class JsonAlarmRepository implements AlarmRepository {
  async getSettings(): Promise<AlarmSettings> {
    if (globalWithAlarmFallback.__suaraubatAlarmsFallback) {
      return globalWithAlarmFallback.__suaraubatAlarmsFallback;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(await fs.readFile(alarmFilePath, "utf8"));
    } catch {
      return createDefaultAlarmSettings();
    }

    return isAlarmSettings(parsed) ? parsed : createDefaultAlarmSettings();
  }

  async saveSettings(settings: AlarmSettings): Promise<AlarmSettings> {
    globalWithAlarmFallback.__suaraubatAlarmsFallback = settings;
    const payload = JSON.stringify(settings, null, 2);

    try {
      await fs.mkdir(path.dirname(alarmFilePath), { recursive: true });
    } catch {
      // Read-only filesystem (e.g. serverless): the globalThis fallback above
      // already holds the settings, so the save is complete for this process.
      return settings;
    }

    // Atomic write: readers never see a half-written settings file.
    const tempPath = `${alarmFilePath}.${process.pid}.tmp`;
    try {
      await fs.writeFile(tempPath, payload);
      await fs.rename(tempPath, alarmFilePath);
    } catch (error) {
      // Windows/OneDrive commonly EPERM/EBUSY the rename while a sync client
      // holds the destination open; fall back to a direct non-atomic write.
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code !== "EPERM" && code !== "EBUSY") {
        await fs.rm(tempPath, { force: true }).catch(() => undefined);
        return settings;
      }
      try {
        await fs.writeFile(alarmFilePath, payload);
      } catch {
        // Disk write failed; the in-memory fallback keeps this process consistent.
      } finally {
        await fs.rm(tempPath, { force: true }).catch(() => undefined);
      }
    }

    return settings;
  }
}

export const alarmRepository: AlarmRepository = new JsonAlarmRepository();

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

function sanitizeForTts(text: string): string {
  return text.replaceAll("/", " ").replace(/\s+/g, " ").trim();
}

export function buildReminderScripts(
  slot: AlarmSlot,
  medicines: DueMedicineItem[],
): ReminderScripts {
  const labels = ALARM_SLOT_LABELS[slot];

  const list = {
    ms: medicines
      .map((medicine) => `${sanitizeForTts(medicine.medicineName)} sebanyak ${sanitizeForTts(medicine.dosageAmount)}`)
      .join(", "),
    zh: medicines
      .map((medicine) => `${sanitizeForTts(medicine.medicineName)} ${sanitizeForTts(medicine.dosageAmount)}`)
      .join("、"),
    yue: medicines
      .map((medicine) => `${sanitizeForTts(medicine.medicineName)} ${sanitizeForTts(medicine.dosageAmount)}`)
      .join("、"),
    ta: medicines
      .map((medicine) => `${sanitizeForTts(medicine.medicineName)} ${sanitizeForTts(medicine.dosageAmount)}`)
      .join(", "),
  };

  return {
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
  /** Dose keys already marked taken today; those medicines stop firing reminders. */
  takenDoseKeys?: ReadonlySet<string>;
};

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

  const dueReminders: DueReminderPayload[] = [];

  for (const slot of ALARM_SLOTS) {
    let slotMedicines: DueMedicineItem[] = medicines
      .filter((medicine) => medicine.slots.includes(slot))
      .map((medicine) => ({
        id: medicine.id,
        medicineName: medicine.medicineName,
        dosageAmount: medicine.dosageAmount,
        mealRelation: medicine.mealRelation,
      }));
    if (options?.takenDoseKeys) {
      slotMedicines = slotMedicines.filter(
        (medicine) => !options.takenDoseKeys?.has(`${todayDate}_${medicine.id}_${slot}`),
      );
    }
    if (slotMedicines.length === 0) {
      // Never return an empty reminder: skip slots with no (untaken) medicines.
      continue;
    }

    const config = settings.slots[slot];

    if (options?.simulateSlot) {
      // Simulation bypasses both the time window and the enabled check.
      if (slot !== options.simulateSlot) {
        continue;
      }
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

// Re-exported so route files have a single import surface for isObject checks.
export { isObject };
