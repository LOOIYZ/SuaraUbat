"use client";

import type { MealRelation } from "../lib/schedule-types";
import { formatTakenAt, mealMeta, splitDose } from "../lib/dose-format";
import { Icon } from "./icons";

export type CardMedicine = {
  id: string;
  medicineName: string;
  dosageAmount: string;
  mealRelation: MealRelation;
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
  const { count, unit } = splitDose(medicine.dosageAmount);
  const meal = mealMeta[medicine.mealRelation];
  const taken = Boolean(takenAt);
  const Heading = headingLevel;

  return (
    <article className="card med" data-taken={taken}>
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

      <div className="med-meta">
        <span className="chip">
          <Icon name="utensils" />
          <span lang="ms">{meal.ms}</span>
          <span className="muted">· {meal.en}</span>
        </span>
      </div>

      {taken ? (
        <div className="taken-state" role="status">
          <span className="check"><Icon name="check" /></span>
          <p>
            <strong lang="ms">Sudah diambil</strong>
            <span>Taken at {formatTakenAt(takenAt!)}</span>
          </p>
          <button type="button" className="link-button" onClick={onUndo} disabled={busy}>
            <Icon name="undo" />
            <span>Undo</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-block taken-btn"
          onClick={onTake}
          disabled={busy}
          aria-label={`Sudah makan ${medicine.medicineName} · Mark as taken`}
        >
          <Icon name="check" strokeWidth={2.25} />
          <span lang="ms">{busy ? "Menyimpan…" : "Sudah Makan"}</span>
          <span style={{ fontWeight: 400, opacity: .85 }}>· Taken</span>
        </button>
      )}
    </article>
  );
}
