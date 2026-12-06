import type { AlarmSettings, AlarmSlot, DueReminderPayload } from "./alarm-types";
import type { DailyDoseSummary, DoseLog } from "./dose-types";
import type { GroupedSchedule, MealRelation, ScheduledMedicine, ScheduleSlot } from "./schedule-types";
import { LocalStore, localStore, StoreError } from "./local-store";
import { schedulePushSync } from "./push-client";

export class ApiError extends Error {}

// Scan (/api/scan, called directly from page.tsx) and TTS (/api/tts, called
// from tts.ts) stay server calls — they need the ILMU vision model and the
// Google TTS proxy, which cannot run in the browser. Everything the `api`
// object below serves is backed by the localStorage store, so data survives
// on serverless deployments where the filesystem is read-only and ephemeral.

/** Unwraps a StoreError result into a thrown ApiError, so UI consumers keep
 *  their existing try/catch ApiError handling unchanged. */
function unwrap<T>(result: T | StoreError): T {
  if (result instanceof StoreError) {
    throw new ApiError(result.message || `Request failed (${result.status}).`);
  }
  return result;
}

export type ScheduleResponse = { medicines: ScheduledMedicine[]; grouped: GroupedSchedule };

export type MedicineInput = {
  medicineName: string;
  dosageAmount: string;
  timingSlots: string[];
  mealRelation: MealRelation;
  photoDataUrl?: string;
};

export type MedicinePatch = {
  dosageAmount?: string;
  slots?: ScheduleSlot[];
  mealRelation?: MealRelation;
  photoDataUrl?: string | null;
};

export const api = {
  schedule: {
    list: () => localStore.listMedicines(),
    create: (input: MedicineInput) =>
      localStore.addMedicine(input).then((result) => {
        const unwrapped = unwrap(result);
        schedulePushSync();
        return unwrapped;
      }),
    update: (id: string, patch: MedicinePatch) =>
      localStore.updateMedicine(id, patch).then((result) => {
        const unwrapped = unwrap(result);
        schedulePushSync();
        return unwrapped;
      }),
    remove: (id: string) =>
      localStore.removeMedicine(id).then((result) => {
        const unwrapped = unwrap(result);
        schedulePushSync();
        return unwrapped;
      }),
  },
  alarms: {
    get: () => localStore.getAlarms(),
    patch: (slots: Partial<Record<AlarmSlot, { time?: string; enabled?: boolean }>>) =>
      localStore.patchAlarms(slots).then((result) => {
        const unwrapped = unwrap(result);
        schedulePushSync();
        return unwrapped;
      }),
    due: (simulateSlot?: AlarmSlot) => localStore.getDueReminders({ simulateSlot }),
  },
  doses: {
    get: (date?: string) => localStore.getDailySummary(date),
    markTaken: (medicineId: string, slot: ScheduleSlot, date?: string) =>
      localStore.markDoseTaken(medicineId, slot, date).then((result) => {
        const unwrapped = unwrap(result);
        schedulePushSync();
        return unwrapped;
      }),
    undo: (medicineId: string, slot: ScheduleSlot, date?: string) =>
      localStore.undoDoseTaken(medicineId, slot, date).then((result) => {
        const unwrapped = unwrap(result);
        schedulePushSync();
        return unwrapped;
      }),
  },
};

export { LocalStore };
export type { StoreError };
