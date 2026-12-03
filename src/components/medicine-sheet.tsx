"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/client-api";
import { emit, mealMeta, SCHEDULE_CHANGED_EVENT, slotMeta, slotOrder } from "../lib/dose-format";
import type { MealRelation, ScheduledMedicine, ScheduleSlot } from "../lib/schedule-types";
import { Icon } from "./icons";

type Props = {
  open: boolean;
  medicine: ScheduledMedicine | null;
  onClose: () => void;
};

const mealOrder: MealRelation[] = ["before_meal", "after_meal", "anytime"];

export function MedicineSheet({ open, medicine, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [meal, setMeal] = useState<MealRelation>("after_meal");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      setName(medicine?.medicineName ?? "");
      setDosage(medicine?.dosageAmount ?? "");
      setSlots(medicine?.slots ?? ["morning"]);
      setMeal(medicine?.mealRelation ?? "after_meal");
      setError("");
      setConfirmDelete(false);
      node.showModal();
    } else if (!open && node.open) {
      node.close();
    }
  }, [open, medicine]);

  function toggleSlot(slot: ScheduleSlot) {
    setSlots((current) =>
      current.includes(slot) ? current.filter((s) => s !== slot) : slotOrder.filter((s) => s === slot || current.includes(s)),
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!medicine && !name.trim()) return setError("Sila isi nama ubat. · Please enter the medicine name.");
    if (!dosage.trim()) return setError("Sila isi dos. · Please enter the dosage.");
    if (slots.length === 0) return setError("Pilih sekurang-kurangnya satu waktu. · Choose at least one time.");

    setSaving(true);
    setError("");
    try {
      if (medicine) {
        await api.schedule.update(medicine.id, { dosageAmount: dosage, slots, mealRelation: meal });
      } else {
        await api.schedule.create({ medicineName: name, dosageAmount: dosage, timingSlots: slots, mealRelation: meal });
      }
      emit(SCHEDULE_CHANGED_EVENT);
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!medicine || saving) return;
    if (!confirmDelete) return setConfirmDelete(true);
    setSaving(true);
    try {
      await api.schedule.remove(medicine.id);
      emit(SCHEDULE_CHANGED_EVENT);
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not remove. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="sheet-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <form className="sheet-inner" onSubmit={submit} noValidate>
        <span className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id="sheet-title" className="display">
            {medicine ? <>Ubah <em>ubat</em></> : <>Tambah <em>ubat</em></>}
          </h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Tutup · Close">
            <Icon name="x" />
          </button>
        </div>

        {medicine ? (
          <div className="field">
            <span className="field-label">Nama ubat · Medicine</span>
            <p style={{ fontSize: "1.25rem", fontWeight: 700 }}>{medicine.medicineName}</p>
          </div>
        ) : (
          <label className="field">
            <span className="field-label">Nama ubat · Medicine name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="cth. Paracetamol 500mg" maxLength={200} autoComplete="off" />
          </label>
        )}

        <label className="field">
          <span className="field-label">Dos · How many</span>
          <input className="input" value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="cth. 2 biji" maxLength={100} autoComplete="off" />
          <span className="field-hint">Mulakan dengan nombor supaya jelas, cth. “1 biji”.</span>
        </label>

        <fieldset>
          <legend>Waktu · When</legend>
          <div className="toggle-grid">
            {slotOrder.map((slot) => (
              <label key={slot} className="toggle-chip">
                <input type="checkbox" checked={slots.includes(slot)} onChange={() => toggleSlot(slot)} />
                <Icon name={slotMeta[slot].icon} />
                <span lang="ms">{slotMeta[slot].ms}</span>
                <span className="tick" aria-hidden="true"><Icon name="check" /></span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Makan · Meal rule</legend>
          <div className="segmented">
            {mealOrder.map((relation) => (
              <label key={relation}>
                <input type="radio" name="meal" value={relation} checked={meal === relation} onChange={() => setMeal(relation)} />
                <span lang="ms">{mealMeta[relation].ms}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {error && (
          <p className="notice notice-error" role="alert"><Icon name="alert" /><span>{error}</span></p>
        )}

        <div className="sheet-actions">
          <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
            <Icon name="check" />
            {saving ? "Menyimpan…" : "Simpan · Save"}
          </button>
          {medicine && (
            <button type="button" className={`btn btn-block ${confirmDelete ? "btn-danger" : "btn-ghost"}`} onClick={remove} disabled={saving} style={confirmDelete ? undefined : { color: "var(--danger)" }}>
              <Icon name="trash" />
              {confirmDelete ? "Tekan sekali lagi untuk padam · Tap again to delete" : "Padam ubat · Delete"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
