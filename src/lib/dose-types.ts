import { isScheduleSlot, type ScheduleSlot } from "./schedule-types";

export interface DoseLog {
  key: string;
  date: string;
  medicineId: string;
  slot: ScheduleSlot;
  status: "taken";
  takenAt: string;
}

export function buildDoseKey(date: string, medicineId: string, slot: ScheduleSlot): string {
  return `${date}_${medicineId}_${slot}`;
}

export interface DoseCounters {
  totalScheduledDoses: number;
  takenCount: number;
  remainingCount: number;
  allDone: boolean;
}

export interface DailyDoseSummary {
  date: string;
  logs: DoseLog[];
  takenKeys: string[];
  summary: DoseCounters;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
  // Round-trip through a UTC date to reject impossible dates like 2026-02-30.
  const calendar = new Date(Date.UTC(year, month - 1, day));
  return (
    calendar.getUTCFullYear() === year &&
    calendar.getUTCMonth() === month - 1 &&
    calendar.getUTCDate() === day
  );
}

export function isDoseLog(value: unknown): value is DoseLog {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  if (
    Object.keys(candidate).length !== 6 ||
    !isValidDateString(candidate.date) ||
    typeof candidate.medicineId !== "string" ||
    candidate.medicineId.length === 0 ||
    !isScheduleSlot(candidate.slot) ||
    candidate.status !== "taken" ||
    typeof candidate.takenAt !== "string" ||
    candidate.takenAt.length === 0
  ) {
    return false;
  }

  return (
    typeof candidate.key === "string" &&
    candidate.key === buildDoseKey(candidate.date, candidate.medicineId, candidate.slot)
  );
}
