"use client";

import { useEffect, useRef, useState } from "react";
import type { MealRelation } from "../lib/schedule-types";
import { formatTakenAt, splitDose } from "../lib/dose-format";
import { useUiLanguage } from "../lib/ui-i18n";
import { Icon } from "./icons";

export type CardMedicine = {
  id: string;
  medicineName: string;
  dosageAmount: string;
  mealRelation: MealRelation;
  photoDataUrl?: string;
};

type Props = {
  medicine: CardMedicine;
  takenAt?: string;
  busy?: boolean;
  onTake: () => void;
  onUndo: () => void;
  onEdit?: () => void;
  headingLevel?: "h3" | "h4";
};

export function MedicineCard({ medicine, takenAt, busy, onTake, onUndo, onEdit, headingLevel = "h3" }: Props) {
  const { t } = useUiLanguage();
  const { count, unit } = splitDose(medicine.dosageAmount);
  const mealLabel = t.meals[medicine.mealRelation];
  const taken = Boolean(takenAt);
  const Heading = headingLevel;
  const [zoomOpen, setZoomOpen] = useState(false);
  const lightboxRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = lightboxRef.current;
    if (!node) return;
    if (zoomOpen && !node.open) node.showModal();
    if (!zoomOpen && node.open) node.close();
  }, [zoomOpen]);

  return (
    <article className="card med" data-taken={taken}>
      <div className="med-top">
        {medicine.photoDataUrl && (
          <button
            type="button"
            className="med-thumb"
            onClick={() => setZoomOpen(true)}
            aria-label={`Lihat foto ${medicine.medicineName} · View pill photo`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={medicine.photoDataUrl} alt={`Foto ${medicine.medicineName}`} />
          </button>
        )}

        <div className="med-main">
          <div className="med-head">
            <Heading className="med-name">{medicine.medicineName}</Heading>
            {onEdit && (
              <button
                type="button"
                className="med-more"
                onClick={onEdit}
                aria-label={`Ubah ${medicine.medicineName} · Edit`}
              >
                <Icon name="pencil" />
              </button>
            )}
          </div>

          <div className="med-dose" aria-label={`Dos: ${medicine.dosageAmount}`}>
            {count ? (
              <>
                <span className="dose-num" aria-hidden="true">{count}</span>
                <span className="dose-unit" aria-hidden="true">{unit || "dos"}</span>
              </>
            ) : (
              <span className="dose-text" aria-hidden="true">{unit || "—"}</span>
            )}
          </div>
        </div>
      </div>

      <div className="med-meta">
        <span className="chip" lang={t.locale}>
          <Icon name="utensils" />
          <span>{mealLabel}</span>
        </span>
      </div>

      {taken ? (
        <div className="taken-state" role="status" lang={t.locale}>
          <span className="check"><Icon name="check" /></span>
          <p>
            <strong>{t.today.takenDone}</strong>
            <span>{t.today.takenAt} {formatTakenAt(takenAt!, t.locale)}</span>
          </p>
          <button type="button" className="link-button" onClick={onUndo} disabled={busy}>
            <Icon name="undo" />
            <span>{t.today.undo}</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-block taken-btn"
          data-tour="taken-btn"
          onClick={onTake}
          disabled={busy}
          aria-label={`${t.today.takenBtn} ${medicine.medicineName}`}
        >
          <Icon name="check" strokeWidth={2.25} />
          <span>{busy ? t.today.saving : t.today.takenBtn}</span>
        </button>
      )}

      {medicine.photoDataUrl && (
        <dialog
          ref={lightboxRef}
          className="photo-lightbox"
          aria-labelledby={`photo-title-${medicine.id}`}
          onCancel={(event) => {
            event.preventDefault();
            setZoomOpen(false);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) setZoomOpen(false);
          }}
        >
          <div className="photo-lightbox-inner">
            <div className="sheet-head">
              <div>
                <p className="eyebrow">{t.today.pillPhotoEyebrow}</p>
                <h3 id={`photo-title-${medicine.id}`} className="display" style={{ fontSize: "1.625rem" }}>
                  {medicine.medicineName}
                </h3>
                <p className="muted" style={{ fontSize: "1.125rem", fontWeight: 700 }}>
                  {medicine.dosageAmount} · {mealLabel}
                </p>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setZoomOpen(false)}
                aria-label={t.scan.close}
              >
                <Icon name="x" />
              </button>
            </div>
            <div className="photo-lightbox-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={medicine.photoDataUrl} alt={medicine.medicineName} />
            </div>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => setZoomOpen(false)}
            >
              <Icon name="check" />
              <span>{t.scan.close}</span>
            </button>
          </div>
        </dialog>
      )}
    </article>
  );
}
