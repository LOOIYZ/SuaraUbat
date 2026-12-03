import { isObject } from "./scan-result";
import type { AlarmSettings, AlarmSlot, DueReminderPayload } from "./alarm-types";
import type { DailyDoseSummary, DoseLog } from "./dose-types";
import type { GroupedSchedule, MealRelation, ScheduledMedicine, ScheduleSlot } from "./schedule-types";

export class ApiError extends Error {}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ApiError("Tiada sambungan. Semak internet anda. · No connection.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = isObject(data) && typeof data.error === "string" ? data.error : "";
    throw new ApiError(message || `Request failed (${response.status}).`);
  }
  return data as T;
}

export type ScheduleResponse = { medicines: ScheduledMedicine[]; grouped: GroupedSchedule };

export type MedicineInput = {
  medicineName: string;
  dosageAmount: string;
  timingSlots: string[];
  mealRelation: MealRelation;
};

export type MedicinePatch = {
  dosageAmount?: string;
  slots?: ScheduleSlot[];
  mealRelation?: MealRelation;
};

export const api = {
  schedule: {
    list: () => request<ScheduleResponse>("/api/schedule"),
    create: (input: MedicineInput) =>
      request<{ medicine: ScheduledMedicine; grouped: GroupedSchedule }>("/api/schedule", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, patch: MedicinePatch) =>
      request<{ medicine: ScheduledMedicine; grouped: GroupedSchedule }>(
        `/api/schedule/${encodeURIComponent(id)}`,
        { method: "PATCH", body: JSON.stringify(patch) },
      ),
    remove: (id: string) =>
      request<{ ok: true }>(`/api/schedule/${encodeURIComponent(id)}`, { method: "DELETE" }),
  },
  alarms: {
    get: () => request<{ alarms: AlarmSettings }>("/api/alarms"),
    patch: (slots: Partial<Record<AlarmSlot, { time?: string; enabled?: boolean }>>) =>
      request<{ alarms: AlarmSettings }>("/api/alarms", {
        method: "PATCH",
        body: JSON.stringify({ slots }),
      }),
    due: (simulateSlot?: AlarmSlot) =>
      request<{ nowMYT: string; dueReminders: DueReminderPayload[] }>(
        `/api/alarms/due${simulateSlot ? `?simulateSlot=${simulateSlot}` : ""}`,
      ),
  },
  doses: {
    get: (date?: string) =>
      request<DailyDoseSummary>(`/api/doses${date ? `?date=${date}` : ""}`),
    markTaken: (medicineId: string, slot: ScheduleSlot, date?: string) =>
      request<{ log: DoseLog; alreadyTaken: boolean; summary: DailyDoseSummary }>("/api/doses", {
        method: "POST",
        body: JSON.stringify({ medicineId, slot, date }),
      }),
    undo: (medicineId: string, slot: ScheduleSlot, date?: string) => {
      const params = new URLSearchParams({ medicineId, slot });
      if (date) params.set("date", date);
      return request<{ undone: true; summary: DailyDoseSummary }>(`/api/doses?${params}`, {
        method: "DELETE",
      });
    },
  },
};
