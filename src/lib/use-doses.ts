"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./client-api";
import { buildDoseKey, type DailyDoseSummary } from "./dose-types";
import { DOSES_CHANGED_EVENT, emit, malaysiaToday } from "./dose-format";
import type { ScheduleSlot } from "./schedule-types";

/** Shared dose state for a day: taken lookup + guarded take/undo actions. */
export function useDoses() {
  const [summary, setSummary] = useState<DailyDoseSummary | null>(null);
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState("");
  const inFlight = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    try {
      setSummary(await api.doses.get());
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load doses.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener(DOSES_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(DOSES_CHANGED_EVENT, onChange);
  }, [refresh]);

  const date = summary?.date ?? malaysiaToday();

  const takenAt = useCallback(
    (medicineId: string, slot: ScheduleSlot): string | undefined => {
      const key = buildDoseKey(date, medicineId, slot);
      return summary?.logs.find((log) => log.key === key)?.takenAt;
    },
    [summary, date],
  );

  const run = useCallback(
    async (medicineId: string, slot: ScheduleSlot, action: "take" | "undo") => {
      const key = buildDoseKey(date, medicineId, slot);
      // Guard against double taps: one request per dose at a time.
      if (inFlight.current.has(key)) return;
      inFlight.current.add(key);
      setBusyKeys(new Set(inFlight.current));
      setError("");
      try {
        const result =
          action === "take"
            ? await api.doses.markTaken(medicineId, slot, date)
            : await api.doses.undo(medicineId, slot, date);
        setSummary(result.summary);
        emit(DOSES_CHANGED_EVENT);
      } catch (cause) {
        setError(cause instanceof ApiError ? cause.message : "Could not update. Please try again.");
      } finally {
        inFlight.current.delete(key);
        setBusyKeys(new Set(inFlight.current));
      }
    },
    [date],
  );

  return {
    summary,
    error,
    refresh,
    takenAt,
    isBusy: (medicineId: string, slot: ScheduleSlot) => busyKeys.has(buildDoseKey(date, medicineId, slot)),
    take: (medicineId: string, slot: ScheduleSlot) => run(medicineId, slot, "take"),
    undo: (medicineId: string, slot: ScheduleSlot) => run(medicineId, slot, "undo"),
  };
}
