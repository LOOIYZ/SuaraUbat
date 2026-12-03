"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../components/icons";
import { MedicineCard } from "../../components/medicine-card";
import { MedicineSheet } from "../../components/medicine-sheet";
import type { AlarmSettings } from "../../lib/alarm-types";
import { api, ApiError, type ScheduleResponse } from "../../lib/client-api";
import { formatClock, formatLongDate, SCHEDULE_CHANGED_EVENT, slotMeta, slotOrder } from "../../lib/dose-format";
import type { ScheduledMedicine } from "../../lib/schedule-types";
import { useDoses } from "../../lib/use-doses";

export default function TodayPage() {
  const [schedule, setSchedule] = useState<ScheduleResponse | null>(null);
  const [alarms, setAlarms] = useState<AlarmSettings | null>(null);
  const [loadError, setLoadError] = useState("");
  const [sheet, setSheet] = useState<{ open: boolean; medicine: ScheduledMedicine | null }>({ open: false, medicine: null });
  const [today, setToday] = useState("");
  const doses = useDoses();

  const load = useCallback(async () => {
    try {
      const [scheduleData, alarmData] = await Promise.all([api.schedule.list(), api.alarms.get()]);
      setSchedule(scheduleData);
      setAlarms(alarmData.alarms);
      setLoadError("");
    } catch (cause) {
      setLoadError(cause instanceof ApiError ? cause.message : "Could not load your schedule.");
    }
  }, []);

  const refreshDoses = doses.refresh;

  useEffect(() => {
    setToday(formatLongDate());
    void load();
    const onChange = () => { void load(); void refreshDoses(); };
    window.addEventListener(SCHEDULE_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SCHEDULE_CHANGED_EVENT, onChange);
  }, [load, refreshDoses]);

  const counts = doses.summary?.summary;
  const total = counts?.totalScheduledDoses ?? 0;
  const taken = counts?.takenCount ?? 0;
  const percent = total > 0 ? Math.round((taken / total) * 100) : 0;
  const hasMedicines = (schedule?.medicines.length ?? 0) > 0;

  return (
    <main className="page" aria-labelledby="today-heading">
      <header className="page-head">
        <p className="eyebrow" suppressHydrationWarning>{today || "\u00a0"}</p>
        <h1 id="today-heading" className="display">Ubat <em>hari ini</em></h1>
      </header>

      {hasMedicines && counts && (
        <section className="progress" aria-label="Kemajuan hari ini · Today's progress">
          <div className="progress-row">
            <p className="progress-count" role="status">
              {taken}<span> / {total}</span>
            </p>
            <p className="muted" lang="ms">dos diambil · doses taken</p>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          {counts.allDone && total > 0 && (
            <p className="all-done">
              <Icon name="check" />
              <span><strong lang="ms">Semua ubat sudah diambil.</strong> All done for today.</span>
            </p>
          )}
        </section>
      )}

      {(loadError || doses.error) && (
        <p className="notice notice-error" role="alert">
          <Icon name="alert" />
          <span>{loadError || doses.error}</span>
        </p>
      )}

      {!schedule && !loadError && (
        <div aria-busy="true" aria-label="Loading" style={{ display: "grid", gap: "1rem" }}>
          <div className="skeleton" style={{ height: "3rem" }} />
          <div className="skeleton" style={{ height: "14rem" }} />
          <div className="skeleton" style={{ height: "14rem" }} />
        </div>
      )}

      {schedule && !hasMedicines && (
        <section className="card empty-state">
          <span className="slot-icon"><Icon name="pill" /></span>
          <h2>Belum ada ubat</h2>
          <p>Imbas label ubat anda atau tambah secara manual untuk mula. · Scan a label or add one manually.</p>
          <button type="button" className="btn btn-primary" onClick={() => setSheet({ open: true, medicine: null })}>
            <Icon name="plus" /> Tambah ubat
          </button>
        </section>
      )}

      {schedule && hasMedicines && slotOrder.map((slot) => {
        const group = schedule.grouped[slot];
        const meta = slotMeta[slot];
        const alarm = slot === "as_needed" ? null : alarms?.slots[slot];
        if (slot === "as_needed" && group.medicineCount === 0) return null;

        return (
          <section key={slot} className="slot" aria-labelledby={`slot-${slot}`}>
            <div className="slot-head">
              <span className="slot-icon"><Icon name={meta.icon} /></span>
              <div className="slot-title">
                <h2 id={`slot-${slot}`} lang="ms">{meta.ms}</h2>
                <span>{meta.en} · {group.medicineCount} ubat</span>
              </div>
              {alarm && (
                <p className="slot-time">
                  <strong>{formatClock(alarm.time)}</strong>
                  {alarm.enabled ? "Peringatan on" : "Peringatan off"}
                </p>
              )}
            </div>

            {group.medicineCount === 0 ? (
              <p className="slot-empty" lang="ms">Tiada ubat untuk waktu ini.</p>
            ) : (
              group.medicines.map((medicine) => (
                <MedicineCard
                  key={medicine.id}
                  medicine={medicine}
                  takenAt={doses.takenAt(medicine.id, slot)}
                  busy={doses.isBusy(medicine.id, slot)}
                  onTake={() => void doses.take(medicine.id, slot)}
                  onUndo={() => void doses.undo(medicine.id, slot)}
                  onEdit={() => setSheet({ open: true, medicine })}
                />
              ))
            )}
          </section>
        );
      })}

      {schedule && hasMedicines && (
        <button type="button" className="btn btn-secondary btn-block" onClick={() => setSheet({ open: true, medicine: null })}>
          <Icon name="plus" />
          Tambah ubat · Add medicine
        </button>
      )}

      <MedicineSheet open={sheet.open} medicine={sheet.medicine} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </main>
  );
}
