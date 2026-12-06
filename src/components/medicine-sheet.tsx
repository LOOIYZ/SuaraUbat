"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { api, ApiError } from "../lib/client-api";
import { emit, SCHEDULE_CHANGED_EVENT, slotMeta, slotOrder } from "../lib/dose-format";
import { prepareReferencePhoto } from "../lib/scan-image";
import type { MealRelation, ScheduledMedicine, ScheduleSlot } from "../lib/schedule-types";
import { useUiLanguage } from "../lib/ui-i18n";
import { Icon } from "./icons";

type Props = {
  open: boolean;
  medicine: ScheduledMedicine | null;
  onClose: () => void;
};

const mealOrder: MealRelation[] = ["before_meal", "after_meal", "anytime"];

export function MedicineSheet({ open, medicine, onClose }: Props) {
  const { t } = useUiLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [meal, setMeal] = useState<MealRelation>("after_meal");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoDirty, setPhotoDirty] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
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
      setPhotoDataUrl(medicine?.photoDataUrl ?? null);
      setPhotoDirty(false);
      setPhotoBusy(false);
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

  async function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setPhotoBusy(true);
    setError("");
    try {
      const dataUrl = await prepareReferencePhoto(file);
      setPhotoDataUrl(dataUrl);
      setPhotoDirty(true);
    } catch {
      setError("Foto tidak dapat dibuka. Sila cuba foto lain. · Could not open this photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  function removePhoto() {
    setPhotoDataUrl(null);
    setPhotoDirty(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || photoBusy) return;
    if (!medicine && !name.trim()) return setError("Sila isi nama ubat. · Please enter the medicine name.");
    if (!dosage.trim()) return setError("Sila isi dos. · Please enter the dosage.");
    if (slots.length === 0) return setError("Pilih sekurang-kurangnya satu waktu. · Choose at least one time.");

    setSaving(true);
    setError("");
    try {
      if (medicine) {
        await api.schedule.update(medicine.id, {
          dosageAmount: dosage,
          slots,
          mealRelation: meal,
          ...(photoDirty ? { photoDataUrl } : {}),
        });
      } else {
        await api.schedule.create({
          medicineName: name,
          dosageAmount: dosage,
          timingSlots: slots,
          mealRelation: meal,
          ...(photoDataUrl ? { photoDataUrl } : {}),
        });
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
      <form className="sheet-inner" onSubmit={submit} noValidate lang={t.locale}>
        <span className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id="sheet-title" className="display">
            {medicine ? <>{t.sheet.editPrefix} <em>{t.sheet.accent}</em></> : <>{t.sheet.addPrefix} <em>{t.sheet.accent}</em></>}
          </h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t.scan.close}>
            <Icon name="x" />
          </button>
        </div>

        {medicine ? (
          <div className="field">
            <span className="field-label">{t.sheet.nameLabel}</span>
            <p style={{ fontSize: "1.375rem", fontWeight: 700 }}>{medicine.medicineName}</p>
          </div>
        ) : (
          <label className="field">
            <span className="field-label">{t.sheet.nameLabel}</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Paracetamol 500mg" maxLength={200} autoComplete="off" />
          </label>
        )}

        <label className="field">
          <span className="field-label">{t.sheet.dosageLabel}</span>
          <input className="input" value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="1 biji / 1 tablet" maxLength={100} autoComplete="off" />
          <span className="field-hint">{t.sheet.dosageHint}</span>
        </label>

        <div className="field">
          <span className="field-label">{t.sheet.photoLabel}</span>
          <span className="field-hint">{t.sheet.photoHint}</span>
          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            disabled={photoBusy || saving}
            onChange={(event) => void pickPhoto(event)}
          />
          <input
            ref={galleryInput}
            type="file"
            accept="image/*"
            hidden
            disabled={photoBusy || saving}
            onChange={(event) => void pickPhoto(event)}
          />
          {photoDataUrl ? (
            <div className="photo-picker-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoDataUrl} alt={t.sheet.photoLabel} />
              <div className="photo-picker-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={photoBusy || saving}
                  onClick={() => cameraInput.current?.click()}
                >
                  <Icon name="camera" />
                  <span>{photoBusy ? t.sheet.processingPhoto : t.scan.takePhoto}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={photoBusy || saving}
                  onClick={() => galleryInput.current?.click()}
                >
                  <Icon name="image" />
                  <span>{t.scan.choosePhoto}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ color: "var(--danger)" }}
                  disabled={photoBusy || saving}
                  onClick={removePhoto}
                >
                  <Icon name="trash" />
                  <span>{t.sheet.removePhoto}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="photo-picker-split">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={photoBusy || saving}
                onClick={() => cameraInput.current?.click()}
              >
                <Icon name="camera" />
                <span>{photoBusy ? t.sheet.processingPhoto : t.scan.takePhoto}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={photoBusy || saving}
                onClick={() => galleryInput.current?.click()}
              >
                <Icon name="image" />
                <span>{t.scan.choosePhoto}</span>
              </button>
            </div>
          )}
        </div>

        <fieldset>
          <legend>{t.sheet.whenLabel}</legend>
          <div className="toggle-grid">
            {slotOrder.map((slot) => (
              <label key={slot} className="toggle-chip">
                <input type="checkbox" checked={slots.includes(slot)} onChange={() => toggleSlot(slot)} />
                <Icon name={slotMeta[slot].icon} />
                <span>{t.slots[slot]}</span>
                <span className="tick" aria-hidden="true"><Icon name="check" /></span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>{t.sheet.mealLabel}</legend>
          <div className="segmented">
            {mealOrder.map((relation) => (
              <label key={relation}>
                <input type="radio" name="meal" value={relation} checked={meal === relation} onChange={() => setMeal(relation)} />
                <span>{t.meals[relation]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {error && (
          <p className="notice notice-error" role="alert"><Icon name="alert" /><span>{error}</span></p>
        )}

        <div className="sheet-actions">
          <button type="submit" className="btn btn-primary btn-block" disabled={saving || photoBusy}>
            <Icon name="check" />
            {saving ? t.today.saving : t.sheet.save}
          </button>
          {medicine && (
            <button type="button" className={`btn btn-block ${confirmDelete ? "btn-danger" : "btn-ghost"}`} onClick={remove} disabled={saving} style={confirmDelete ? undefined : { color: "var(--danger)" }}>
              <Icon name="trash" />
              {confirmDelete ? t.sheet.confirmDelete : t.sheet.deleteBtn}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
