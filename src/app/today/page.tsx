"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "../../components/icons";
import { MedicineCard } from "../../components/medicine-card";
import { MedicineSheet } from "../../components/medicine-sheet";
import type { AlarmSettings } from "../../lib/alarm-types";
import { api, ApiError, type ScheduleResponse } from "../../lib/client-api";
import { emit, formatClock, formatLongDate, SCHEDULE_CHANGED_EVENT, slotMeta, slotOrder } from "../../lib/dose-format";
import { prepareReferencePhoto } from "../../lib/scan-image";
import type { ScheduleSlot, ScheduledMedicine } from "../../lib/schedule-types";
import { useDoses } from "../../lib/use-doses";
import { useUiLanguage } from "../../lib/ui-i18n";

export default function TodayPage() {
  const { t } = useUiLanguage();
  const [schedule, setSchedule] = useState<ScheduleResponse | null>(null);
  const [alarms, setAlarms] = useState<AlarmSettings | null>(null);
  const [loadError, setLoadError] = useState("");
  const [sheet, setSheet] = useState<{ open: boolean; medicine: ScheduledMedicine | null }>({ open: false, medicine: null });
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [today, setToday] = useState("");
  const [collapsed, setCollapsed] = useState<Partial<Record<ScheduleSlot, boolean>>>({});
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

  async function loadSampleSchedule() {
    if (loadingDemo) return;
    setLoadingDemo(true);
    setLoadError("");
    try {
      let samplePhoto: string | undefined;
      try {
        const res = await fetch("/sample-clinic-bag.jpg");
        if (res.ok) {
          const blob = await res.blob();
          samplePhoto = await prepareReferencePhoto(
            new File([blob], "sample-clinic-bag.jpg", { type: "image/jpeg" }),
          );
        }
      } catch {
        // Proceed without photo if sample asset cannot be compressed.
      }

      await api.schedule.create({
        medicineName: "Meloxicam 7.5 mg",
        dosageAmount: "1 biji",
        timingSlots: ["morning", "night"],
        mealRelation: "after_meal",
        ...(samplePhoto ? { photoDataUrl: samplePhoto } : {}),
      });
      await api.schedule.create({
        medicineName: "Amoxicillin 500 mg",
        dosageAmount: "1 kapsul",
        timingSlots: ["morning", "afternoon", "night"],
        mealRelation: "after_meal",
      });
      await api.schedule.create({
        medicineName: "Omeprazole 20 mg",
        dosageAmount: "1 kapsul",
        timingSlots: ["morning"],
        mealRelation: "before_meal",
      });
      emit(SCHEDULE_CHANGED_EVENT);
    } catch (cause) {
      setLoadError(cause instanceof ApiError ? cause.message : "Could not load sample schedule.");
    } finally {
      setLoadingDemo(false);
    }
  }

  useEffect(() => {
    setToday(formatLongDate(new Date(), t.locale));
    void load();
    const onChange = () => { void load(); void refreshDoses(); };
    window.addEventListener(SCHEDULE_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SCHEDULE_CHANGED_EVENT, onChange);
  }, [load, refreshDoses, t.locale]);

  const counts = doses.summary?.summary;
  const total = counts?.totalScheduledDoses ?? 0;
  const taken = counts?.takenCount ?? 0;
  const percent = total > 0 ? Math.round((taken / total) * 100) : 0;
  const hasMedicines = (schedule?.medicines.length ?? 0) > 0;
  const activeAlarmsCount = alarms
    ? Object.values(alarms.slots).filter((slot) => slot.enabled).length
    : null;

  return (
    <main className="page" aria-labelledby="today-heading" lang={t.locale}>
      <header className="page-head">
        <p className="eyebrow" suppressHydrationWarning>{today || "\u00a0"}</p>
        <h1 id="today-heading" className="display">{t.today.titlePrefix} <em>{t.today.titleAccent}</em></h1>
      </header>

      <Link href="/reminders" className="card alarm-shortcut" data-tour="alarm-shortcut">
        <span className="slot-icon"><Icon name="bell" /></span>
        <div className="alarm-shortcut-copy">
          <strong>{t.today.alarmsTitle}</strong>
          <span>
            {t.today.alarmsSub}{activeAlarmsCount !== null ? ` · ${activeAlarmsCount}/3 ${t.today.activeSuffix}` : ""}
          </span>
        </div>
        <Icon name="chevron" />
      </Link>

      {hasMedicines && counts && (
        <section className="progress" aria-label={t.today.dosesTaken}>
          <div className="progress-row">
            <p className="progress-count" role="status">
              {taken}<span> / {total}</span>
            </p>
            <p className="muted">{t.today.dosesTaken}</p>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          {counts.allDone && total > 0 && (
            <p className="all-done">
              <Icon name="check" />
              <span><strong>{t.today.allDone}</strong></span>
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
          <h2>{t.today.emptyTitle}</h2>
          <p>{t.today.emptyBody}</p>
          <div style={{ display: "grid", gap: "0.75rem", width: "100%" }}>
            <button type="button" className="btn btn-primary btn-block" data-tour="add-medicine-btn" onClick={() => setSheet({ open: true, medicine: null })}>
              <Icon name="plus" /> {t.today.addMedicine}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-block"
              data-tour="sample-schedule-btn"
              disabled={loadingDemo}
              onClick={() => void loadSampleSchedule()}
            >
              <Icon name="calendar" />
              <span>{loadingDemo ? t.today.loadingSample : t.today.loadSample}</span>
            </button>
          </div>
        </section>
      )}

      {schedule && hasMedicines && slotOrder.map((slot) => {
        const group = schedule.grouped[slot];
        const meta = slotMeta[slot];
        const alarm = slot === "as_needed" ? null : alarms?.slots[slot];
        if (slot === "as_needed" && group.medicineCount === 0) return null;
        const isCollapsed = Boolean(collapsed[slot]);

        return (
          <section key={slot} className="slot" aria-labelledby={`slot-${slot}`}>
            <button
              type="button"
              className="slot-head"
              aria-expanded={!isCollapsed}
              aria-controls={`slot-panel-${slot}`}
              onClick={() => setCollapsed((prev) => ({ ...prev, [slot]: !isCollapsed }))}
            >
              <span className="slot-icon"><Icon name={meta.icon} /></span>
              <div className="slot-title">
                <h2 id={`slot-${slot}`}>{t.slots[slot]}</h2>
                <span>{group.medicineCount} {t.today.medsCount}</span>
              </div>
              {alarm && (
                <p className="slot-time">
                  <strong>{formatClock(alarm.time, t.locale)}</strong>
                  {alarm.enabled ? t.today.alarmOn : t.today.alarmOff}
                </p>
              )}
              <span className="slot-toggle" aria-hidden="true">
                {isCollapsed ? t.today.showMeds : t.today.hideMeds}
                <Icon name="chevron" style={{ transform: isCollapsed ? "none" : "rotate(90deg)" }} />
              </span>
            </button>

            {isCollapsed ? null : group.medicineCount === 0 ? (
              <p className="slot-empty">{t.today.noMedsInSlot}</p>
            ) : (
              <div className="slot-medicines" id={`slot-panel-${slot}`}>
                {group.medicines.map((medicine) => (
                  <MedicineCard
                    key={medicine.id}
                    medicine={medicine}
                    takenAt={doses.takenAt(medicine.id, slot)}
                    busy={doses.isBusy(medicine.id, slot)}
                    onTake={() => void doses.take(medicine.id, slot)}
                    onUndo={() => void doses.undo(medicine.id, slot)}
                    onEdit={() => setSheet({ open: true, medicine })}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}

      {schedule && hasMedicines && (
        <button type="button" className="btn btn-secondary btn-block" data-tour="add-medicine-btn" onClick={() => setSheet({ open: true, medicine: null })}>
          <Icon name="plus" />
          {t.today.addMedicine}
        </button>
      )}

      <MedicineSheet open={sheet.open} medicine={sheet.medicine} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </main>
  );
}
