"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { HighlightedText } from "../components/highlighted-text";
import { Icon } from "../components/icons";
import { api, ApiError } from "../lib/client-api";
import {
  emit,
  formatDosageForLanguage,
  SCHEDULE_CHANGED_EVENT,
  toBulletPoints,
  voiceLanguages,
} from "../lib/dose-format";
import { prepareReferencePhoto, prepareScanImage } from "../lib/scan-image";
import {
  isObject,
  isScanResult,
  type CourseCompletion,
  type ScanResult,
  type VerificationStatus,
} from "../lib/scan-result";
import { speakInstruction, stopSpeaking, type TtsLanguage } from "../lib/tts";
import { useUiLanguage } from "../lib/ui-i18n";

const mealLabels = {
  after_meal: {
    en: "After meal",
    ms: "Selepas makan",
    zh: "饭后",
    yue: "食飯後",
    ta: "உணவுக்குப் பின்",
  },
  before_meal: {
    en: "Before meal",
    ms: "Sebelum makan",
    zh: "饭前",
    yue: "食飯前",
    ta: "உணவுக்கு முன்",
  },
  anytime: {
    en: "No meal rule stated",
    ms: "Tiada waktu makan dinyatakan",
    zh: "未注明与用餐的关系",
    yue: "冇寫明同食飯時間嘅關係",
    ta: "உணவு நேரம் குறிப்பிடப்படவில்லை",
  },
} satisfies Record<ScanResult["mealRelation"], Record<TtsLanguage, string>>;

const courseCopy: Record<
  CourseCompletion,
  Record<TtsLanguage, { badge: string; detail: string }>
> = {
  must_finish: {
    en: {
      badge: "Must finish full course",
      detail: "Finish all the medicine even if you feel better. Do not stop early.",
    },
    ms: {
      badge: "Wajib dihabiskan",
      detail: "Habiskan semua ubat walaupun sudah rasa sihat. Jangan berhenti awal.",
    },
    zh: {
      badge: "必须服完整个疗程",
      detail: "即使感觉好转也要把药吃完，请勿提前停药。",
    },
    yue: {
      badge: "一定要食晒成個療程",
      detail: "就算覺得好返啲都要食晒全部藥，千祈唔好提早停藥。",
    },
    ta: {
      badge: "முழுமையாக முடிக்க வேண்டும்",
      detail: "நலம் பெற்றதாக உணர்ந்தாலும் மருந்தை முழுமையாக எடுத்து முடிக்கவும்.",
    },
  },
  as_needed: {
    en: {
      badge: "No need to finish — take when needed",
      detail: "Take only when needed. You may stop once your symptoms improve.",
    },
    ms: {
      badge: "Tidak perlu dihabiskan",
      detail: "Ambil bila perlu sahaja. Boleh berhenti apabila gejala hilang.",
    },
    zh: {
      badge: "无需服完（按需服用）",
      detail: "仅在有症状时服用，症状缓解后即可停止。",
    },
    yue: {
      badge: "唔使食晒（有需要先食）",
      detail: "唔舒服先至食，好返就可以停。",
    },
    ta: {
      badge: "முழுமையாக முடிக்க தேவையில்லை",
      detail: "தேவைப்படும்போது மட்டும் எடுத்துக் கொள்ளவும். அறிகுறிகள் குறைந்தால் நிறுத்தலாம்.",
    },
  },
  follow_doctor: {
    en: {
      badge: "Follow doctor's schedule",
      detail: "Keep taking as scheduled. Do not stop without your doctor's advice.",
    },
    ms: {
      badge: "Ikut arahan doktor",
      detail: "Teruskan makan mengikut jadual. Jangan berhenti tanpa nasihat doktor.",
    },
    zh: {
      badge: "按医生指示持续服用",
      detail: "请按医生安排定时服药，勿自行停药。",
    },
    yue: {
      badge: "跟醫生指示繼續食",
      detail: "請跟足醫生安排定時食藥，唔好自己隨便停藥。",
    },
    ta: {
      badge: "மருத்துவர் அறிவுரைப்படி தொடரவும்",
      detail: "மருத்துவர் கூறியபடி தொடர்ந்து எடுத்துக் கொள்ளவும்.",
    },
  },
};

function resolveCourseCompletion(scan: ScanResult): CourseCompletion {
  if (scan.drugClass && scan.drugClass !== "antibiotic" && scan.courseCompletion === "must_finish") {
    return scan.frequencyPerDay === 0 || scan.timingSlots.includes("as_needed")
      ? "as_needed"
      : "follow_doctor";
  }
  if (scan.courseCompletion) return scan.courseCompletion;
  if (scan.drugClass && scan.drugClass !== "antibiotic") {
    return scan.frequencyPerDay === 0 || scan.timingSlots.includes("as_needed")
      ? "as_needed"
      : "follow_doctor";
  }
  const combined = `${scan.medicineName} ${scan.warnings}`;
  if (/(?:habiskan|lengkapkan|complete.*course|finish.*course|antibiotik|antibiotic|完成.*疗程|抗生素)/i.test(combined)) {
    return "must_finish";
  }
  if (scan.frequencyPerDay === 0 || scan.timingSlots.includes("as_needed")) {
    return "as_needed";
  }
  return "follow_doctor";
}

const panelLabels: Record<
  TtsLanguage,
  { purpose: string; howToTake: string; warnings: string }
> = {
  en: { purpose: "Core Function", howToTake: "How to take", warnings: "Warnings" },
  ms: { purpose: "Kegunaan Utama", howToTake: "Cara Makan", warnings: "Amaran" },
  zh: { purpose: "主要功效", howToTake: "服用方法", warnings: "注意事项" },
  yue: { purpose: "主要功效", howToTake: "食藥方法", warnings: "注意事項" },
  ta: { purpose: "முக்கிய பயன்", howToTake: "எடுத்துக்கொள்ளும் முறை", warnings: "எச்சரிக்கைகள்" },
};

function buildEnglishFallbackInstruction(scan: ScanResult): string {
  const dose = formatDosageForLanguage(scan.dosageAmount, "en") || scan.dosageAmount.trim();
  const parts: string[] = [];
  if (dose) {
    parts.push(`Take ${dose}${scan.medicineName ? ` of ${scan.medicineName}` : ""}.`);
  } else if (scan.medicineName) {
    parts.push(`Take ${scan.medicineName} as directed on the label.`);
  }
  if (scan.frequencyPerDay > 0) {
    parts.push(
      scan.frequencyPerDay === 1
        ? "Once a day."
        : `${scan.frequencyPerDay} times a day.`,
    );
  } else if (scan.timingSlots.includes("as_needed")) {
    parts.push("Take when needed.");
  }
  if (scan.mealRelation === "after_meal") {
    parts.push("Take after meals.");
  } else if (scan.mealRelation === "before_meal") {
    parts.push("Take before meals.");
  }
  return parts.join(" ");
}

const savedScanKey = "suaraubat:reviewed-scan:v1";
const connectionError = "The scan service could not be reached. Check your connection and try again.";
const unreadableLabelError = "We could not read this label. Please try another photo.";
type EditedText = Partial<Record<TtsLanguage, string>>;
type ScanStage = "extracting" | "verifying";

async function readScanStreamOrJson(
  response: Response,
  onServerStage: (stage: ScanStage) => void,
): Promise<ScanResult> {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";

  if (response.ok && contentType.includes("application/x-ndjson") && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalResult: ScanResult | null = null;

    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (!isObject(parsed)) return;

      if (
        parsed.type === "stage" &&
        (parsed.stage === "extracting" || parsed.stage === "verifying")
      ) {
        onServerStage(parsed.stage);
        return;
      }

      if (parsed.type === "error") {
        const message = typeof parsed.error === "string" ? parsed.error : "";
        throw new Error(message || unreadableLabelError);
      }

      if (parsed.type === "result" && isScanResult(parsed.data)) {
        finalResult = parsed.data;
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIdx = buffer.indexOf("\n");
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        handleLine(line);
        newlineIdx = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      handleLine(buffer);
    }

    if (finalResult) {
      return finalResult;
    }
    throw new Error(unreadableLabelError);
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !isScanResult(data)) {
    const message = isObject(data) && typeof data.error === "string" ? data.error : "";
    throw new Error(message || unreadableLabelError);
  }
  return data;
}

export default function Home() {
  const { lang: uiLang, t } = useUiLanguage();
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const lightboxRef = useRef<HTMLDialogElement>(null);
  const sourceSheetRef = useRef<HTMLDialogElement>(null);
  const scanInProgress = useRef(false);
  const focusResult = useRef(false);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [scanStage, setScanStage] = useState<ScanStage>("extracting");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<TtsLanguage>("ms");
  const [drafts, setDrafts] = useState<EditedText>({});
  const [savedText, setSavedText] = useState<EditedText>({});
  const [editingReview, setEditingReview] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [scheduling, setScheduling] = useState(false);
  const [scheduled, setScheduled] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [scannedPhotoDataUrl, setScannedPhotoDataUrl] = useState<string | null>(null);
  const [scannedPreviewUrl, setScannedPreviewUrl] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ src: string; title: string; isSample: boolean } | null>(null);
  const [sourceSheetOpen, setSourceSheetOpen] = useState(false);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(savedScanKey) ?? "null");
      if (!isObject(saved) || !isScanResult(saved.result) || !isObject(saved.edits)) return;

      const edits: EditedText = {};
      for (const { key } of voiceLanguages) {
        const text = saved.edits[key];
        if (typeof text === "string" && text.trim()) edits[key] = text;
      }
      const firstEdited = voiceLanguages.find(({ key }) => edits[key]);
      if (firstEdited) {
        setResult(saved.result);
        setSavedText(edits);
        setSelectedLanguage(firstEdited.key);
      }
    } catch {
      // The scanner remains available when local storage is blocked or unreadable.
    }
  }, []);

  useEffect(() => {
    const node = lightboxRef.current;
    if (!node) return;
    if (lightboxPhoto && !node.open) node.showModal();
    if (!lightboxPhoto && node.open) node.close();
  }, [lightboxPhoto]);

  useEffect(() => {
    const node = sourceSheetRef.current;
    if (!node) return;
    if (sourceSheetOpen && !node.open) node.showModal();
    if (!sourceSheetOpen && node.open) node.close();
  }, [sourceSheetOpen]);

  useEffect(() => {
    if (uiLang === "en" || uiLang === "ms" || uiLang === "zh" || uiLang === "ta") {
      setSelectedLanguage(uiLang);
    }
  }, [uiLang]);

  useEffect(() => {
    if (result && focusResult.current) {
      focusResult.current = false;
      resultHeading.current?.focus();
    }
  }, [result]);

  const activeLanguage = voiceLanguages.find(({ key }) => key === selectedLanguage) ?? voiceLanguages[0];
  const verificationStatus: VerificationStatus | null = result
    ? (result.needsReview ? "needs_review" : (result.verificationStatus ?? "verified"))
    : null;
  const requiresSafetyReview = Boolean(
    result && (result.needsReview || verificationStatus === "needs_review"),
  );
  const confirmedText = savedText[selectedLanguage];
  const rawTranslation = result?.translations[selectedLanguage]?.trim();
  const instruction =
    confirmedText ??
    (rawTranslation || (result && selectedLanguage === "en" ? buildEnglishFallbackInstruction(result) : ""));
  const draft = drafts[selectedLanguage] ?? instruction;
  const reviewPending = Boolean(requiresSafetyReview && draft.trim() !== confirmedText);
  const showReviewEditor = Boolean(requiresSafetyReview && (reviewPending || editingReview));
  const instructionPoints = toBulletPoints(instruction, { splitClauses: true });
  const activeWarnings = result
    ? result.warningTranslations?.[selectedLanguage]?.trim() || result.warnings
    : "";
  const warningPoints = toBulletPoints(activeWarnings);
  const purposeText = result?.medicineFunction?.[selectedLanguage]?.trim() ?? "";
  const courseStatus = result ? resolveCourseCompletion(result) : null;
  const courseInfo = courseStatus ? courseCopy[courseStatus] : null;
  const labels = panelLabels[selectedLanguage];
  const canPlay = Boolean(instruction.trim()) && !reviewPending;
  const canSchedule = Boolean(
    result &&
    result.medicineName.trim() &&
    result.dosageAmount.trim() &&
    !reviewPending &&
    !scheduled &&
    !scheduling,
  );

  async function scanFile(file: File, previewSrc?: string) {
    if (scanInProgress.current) return;

    scanInProgress.current = true;
    stopSpeaking();
    setBusy(true);
    setScanStage("extracting");
    setError("");
    setFeedback("");
    setScheduleError("");
    setScheduled(false);
    setScannedPhotoDataUrl(null);
    setScannedPreviewUrl(previewSrc ?? null);
    setEditingReview(false);
    setResult(null);
    setDrafts({});
    setSavedText({});

    let sawStreamStage = false;
    const fallbackStageTimer = window.setTimeout(() => {
      if (!sawStreamStage) {
        setScanStage("verifying");
      }
    }, 2000);

    try {
      const [image, refThumb] = await Promise.all([
        prepareScanImage(file).catch(() => {
          throw new Error("This photo could not be opened. Take another photo or choose a JPEG or PNG.");
        }),
        prepareReferencePhoto(file).catch(() => null),
      ]);
      setScannedPhotoDataUrl(refThumb);
      if (!previewSrc && refThumb) setScannedPreviewUrl(refThumb);
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson, application/json",
        },
        body: JSON.stringify(image),
      }).catch(() => {
        throw new Error(connectionError);
      });

      const data = await readScanStreamOrJson(response, (stage) => {
        sawStreamStage = true;
        window.clearTimeout(fallbackStageTimer);
        setScanStage(stage);
      });

      stopSpeaking();
      focusResult.current = true;
      setResult(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : connectionError);
    } finally {
      window.clearTimeout(fallbackStageTimer);
      scanInProgress.current = false;
      setBusy(false);
    }
  }

  function scanPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    void scanFile(file);
  }

  async function scanSampleBag() {
    if (scanInProgress.current) return;
    setError("");
    try {
      const response = await fetch("/sample-clinic-bag.jpg");
      if (!response.ok) throw new Error("Sample photo unavailable.");
      const blob = await response.blob();
      const file = new File([blob], "sample-clinic-bag.jpg", { type: "image/jpeg" });
      await scanFile(file, "/sample-clinic-bag.jpg");
    } catch {
      setFeedback(t.review.sampleLoadError);
    }
  }

  function chooseLanguage(language: TtsLanguage) {
    stopSpeaking();
    setSelectedLanguage(language);
    setFeedback("");
  }

  function navigateLanguages(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex = index;
    switch (event.key) {
      case "ArrowLeft":
        nextIndex = (index - 1 + voiceLanguages.length) % voiceLanguages.length;
        break;
      case "ArrowRight":
        nextIndex = (index + 1) % voiceLanguages.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = voiceLanguages.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextLanguage = voiceLanguages[nextIndex].key;
    chooseLanguage(nextLanguage);
    document.getElementById(`language-${nextLanguage}`)?.focus();
  }

  function saveReview() {
    if (!requiresSafetyReview || !result || !draft.trim()) return;

    const edits: EditedText = { ...savedText, [selectedLanguage]: draft.trim() };
    setSavedText(edits);
    setEditingReview(false);
    try {
      window.localStorage.setItem(savedScanKey, JSON.stringify({ result, edits }));
      setFeedback(t.review.dosageSavedLocal);
    } catch {
      setFeedback(t.review.dosageSavedSession);
    }
  }

  function confirmReviewBanner() {
    if (!requiresSafetyReview || !result) return;

    const edits: EditedText = { ...savedText };
    for (const { key } of voiceLanguages) {
      const candidate = (drafts[key] ?? savedText[key] ?? result.translations[key] ?? "").trim();
      if (candidate) {
        edits[key] = candidate;
      }
    }
    setSavedText(edits);
    setEditingReview(false);
    try {
      window.localStorage.setItem(savedScanKey, JSON.stringify({ result, edits }));
    } catch {
      // Session confirmation still unlocks playback even if storage is unavailable.
    }
    setFeedback(t.review.confirmedFeedback);
  }

  function triggerRescan() {
    stopSpeaking();
    setSourceSheetOpen(true);
  }

  function choosePhotoSource(source: "camera" | "gallery") {
    if (busy) return;
    const input = source === "camera" ? cameraInput.current : galleryInput.current;
    input?.click();
    setSourceSheetOpen(false);
  }

  function playInstruction() {
    if (!canPlay) return;

    setFeedback("");
    const started = speakInstruction(instruction, selectedLanguage, () => {
      setFeedback("Voice playback failed. Try again or choose another language.");
    });
    if (!started) setFeedback("Voice playback is unavailable in this browser.");
  }

  async function addToSchedule() {
    if (!result || !canSchedule) return;
    setScheduling(true);
    setScheduleError("");
    try {
      await api.schedule.create({
        medicineName: result.medicineName.trim(),
        dosageAmount: result.dosageAmount.trim(),
        timingSlots: result.timingSlots.length > 0 ? result.timingSlots : ["as_needed"],
        mealRelation: result.mealRelation,
        ...(scannedPhotoDataUrl ? { photoDataUrl: scannedPhotoDataUrl } : {}),
      });
      emit(SCHEDULE_CHANGED_EVENT);
      setScheduled(true);
    } catch (cause) {
      setScheduleError(cause instanceof ApiError ? cause.message : "Could not add to schedule.");
    } finally {
      setScheduling(false);
    }
  }

  const busyMalayLabel =
    scanStage === "verifying"
      ? "Menyemak ketepatan & keselamatan ubat..."
      : "Membaca label ubat...";
  const busyEnglishLabel =
    scanStage === "verifying"
      ? "Fact-checking & verifying medicine safety..."
      : "Reading medicine label...";

  return (
    <main className="page" aria-labelledby="scan-heading" lang={t.locale}>
      <section className="page-head hero">
        <h1 id="scan-heading" className="display">
          {t.scan.titleLine1}<br /><em>{t.scan.titleAccent}</em>
        </h1>
        <p>{t.scan.subtitle}</p>
      </section>

      <div className="photo-guide">
        <Image
          alt="Example of a medicine bag with its label facing the camera"
          src="/medicine-bag.webp"
          fill
          sizes="(max-width: 512px) calc(100vw - 48px), 464px"
          loading="eager"
          className="sample-photo"
        />
        <div className="photo-guide-copy">
          <span className="slot-icon"><Icon name="frame" /></span>
          <p>{t.scan.guideLine1}<br />{t.scan.guideLine2}</p>
        </div>
      </div>

      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        disabled={busy}
        onChange={scanPhoto}
      />
      <input
        ref={galleryInput}
        type="file"
        accept="image/*"
        hidden
        disabled={busy}
        onChange={scanPhoto}
      />

      <div style={{ display: "grid", gap: "0.75rem" }}>
        <button
          className="btn btn-primary btn-block btn-hero"
          type="button"
          data-tour="scan-btn"
          disabled={busy}
          onClick={() => setSourceSheetOpen(true)}
        >
          <span className="btn-badge"><Icon name={busy && scanStage === "verifying" ? "shield" : "camera"} /></span>
          <span className="btn-stack">
            <strong>{busy ? (scanStage === "verifying" ? t.scan.verifyingLabel : t.scan.readingLabel) : t.scan.scanBtn}</strong>
            <span>{busy ? busyEnglishLabel : t.scan.scanBtnSub}</span>
          </span>
        </button>

        {!busy && (
          <div className="card sample-demo-card" data-tour="sample-card">
            <button
              type="button"
              className="med-thumb"
              onClick={() =>
                setLightboxPhoto({
                  src: "/sample-clinic-bag.jpg",
                  title: t.scan.sampleBagTitle,
                  isSample: true,
                })
              }
              aria-label={t.scan.viewPhoto}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/sample-clinic-bag.jpg" alt={t.scan.sampleBagTitle} />
            </button>
            <div className="sample-demo-copy">
              <strong>{t.scan.sampleTitle}</strong>
              <span>{t.scan.sampleSub}</span>
              <div className="sample-demo-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void scanSampleBag()}
                >
                  <Icon name="scan" />
                  <span>{t.scan.tryScan}</span>
                </button>
                <button
                  type="button"
                  className="link-button"
                  onClick={() =>
                    setLightboxPhoto({
                      src: "/sample-clinic-bag.jpg",
                      title: t.scan.sampleBagTitle,
                      isSample: true,
                    })
                  }
                >
                  <span>{t.scan.viewPhoto}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {busy && (
          <div className="scan-stages" role="status" aria-live="polite">
            <div
              className="scan-stage-row"
              data-state={scanStage === "extracting" ? "active" : "done"}
            >
              <span className="scan-stage-dot" aria-hidden="true">
                {scanStage === "verifying" ? <Icon name="check" /> : "1"}
              </span>
              <div className="scan-stage-copy">
                <strong>{t.scan.stage1Title}</strong>
                <span>{t.scan.stage1Sub}</span>
              </div>
            </div>
            <div
              className="scan-stage-row"
              data-state={scanStage === "verifying" ? "active" : "pending"}
            >
              <span className="scan-stage-dot" aria-hidden="true">2</span>
              <div className="scan-stage-copy">
                <strong>{t.scan.stage2Title}</strong>
                <span>{t.scan.stage2Sub}</span>
              </div>
            </div>
          </div>
        )}

        <p className="tip">
          <Icon name="info" />
          <span>{t.scan.tip}</span>
        </p>
      </div>

      <div className="sr-only" role="status">
        {busy ? `${busyMalayLabel} ${busyEnglishLabel}` : ""}
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
        </p>
      )}

      {result && (
        <section className="card result" aria-labelledby="result-heading">
          <div className="result-head result-head-row">
            <h2 id="result-heading" className="display" tabIndex={-1} ref={resultHeading}>
              {result.medicineName || "Medicine instructions"}
            </h2>
            {scannedPreviewUrl && (
              <button
                type="button"
                className="med-thumb"
                onClick={() =>
                  setLightboxPhoto({
                    src: scannedPreviewUrl,
                    title: result.medicineName || t.review.scannedPhotoAlt,
                    isSample: false,
                  })
                }
                aria-label={t.review.viewScannedPhoto}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={scannedPreviewUrl} alt={t.review.scannedPhotoAlt} />
              </button>
            )}
          </div>

          {requiresSafetyReview && (
            <div className="review-banner" role="alert">
              <div className="review-banner-head">
                <Icon name="alert" />
                <div>
                  <strong className="review-banner-title" lang={t.locale}>
                    {t.review.bannerTitle}
                  </strong>
                  <p className="review-banner-sub" lang={t.locale}>
                    {t.review.bannerSub}
                    {reviewPending ? ` ${t.review.bannerSubPaused}` : ""}
                  </p>
                  {result.reviewReason && (
                    <p className="review-banner-reason">{result.reviewReason}</p>
                  )}
                </div>
              </div>

              {reviewPending ? (
                <div className="review-banner-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={confirmReviewBanner}
                  >
                    <Icon name="check" />
                    <span>{t.review.confirm}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={triggerRescan}
                  >
                    <Icon name="camera" />
                    <span>{t.review.rescan}</span>
                  </button>
                </div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                  <span className="review-confirmed-note">
                    <Icon name="check" />
                    <span>{t.review.confirmedNote}</span>
                  </span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={triggerRescan}
                  >
                    <Icon name="camera" />
                    <span>{t.review.rescan}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="lang-tabs" role="tablist" aria-label="Instruction language">
            {voiceLanguages.map(({ key, locale, label }, index) => (
              <button
                key={key}
                id={`language-${key}`}
                type="button"
                role="tab"
                lang={locale}
                aria-controls="dosage-panel"
                aria-selected={selectedLanguage === key}
                tabIndex={selectedLanguage === key ? 0 : -1}
                onClick={() => chooseLanguage(key)}
                onKeyDown={(event) => navigateLanguages(event, index)}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            id="dosage-panel"
            className="dosage-panel"
            role="tabpanel"
            aria-labelledby={`language-${selectedLanguage}`}
            tabIndex={0}
          >
            {purposeText && (
              <div className="purpose-card">
                <span className="purpose-icon" aria-hidden="true"><Icon name="pill" /></span>
                <div className="purpose-copy">
                  <p className="eyebrow" lang={activeLanguage.locale}>
                    {selectedLanguage === "en" ? labels.purpose : `${labels.purpose} · Core Function`}
                  </p>
                  <p className="purpose-text" lang={activeLanguage.locale}>{purposeText}</p>
                </div>
              </div>
            )}

            {courseStatus && courseInfo && (
              <div className={`course-banner course-${courseStatus}`} role="note">
                <div className="course-head">
                  <Icon name={courseStatus === "must_finish" ? "alert" : courseStatus === "as_needed" ? "check" : "info"} />
                  <div>
                    <strong className="course-badge" lang={activeLanguage.locale}>
                      {courseInfo[selectedLanguage].badge}
                    </strong>
                    {selectedLanguage !== "en" && (
                      <span className="course-en">{courseInfo.en.badge}</span>
                    )}
                  </div>
                </div>
                <p className="course-detail" lang={activeLanguage.locale}>
                  {courseInfo[selectedLanguage].detail}
                </p>
              </div>
            )}

            <dl className="facts" data-review={requiresSafetyReview}>
              <div>
                <dt>{t.scan.dosageLabel}</dt>
                <dd className="fact-dose" lang={activeLanguage.locale}>
                  {formatDosageForLanguage(result.dosageAmount, selectedLanguage) || "Unclear"}
                </dd>
              </div>
              <div>
                <dt>{t.scan.mealRuleLabel}</dt>
                <dd className="fact-meal" lang={activeLanguage.locale}>
                  {mealLabels[result.mealRelation][selectedLanguage]}
                </dd>
              </div>
            </dl>

            {showReviewEditor ? (
              <form
                className="field"
                onSubmit={(event) => {
                  event.preventDefault();
                  saveReview();
                }}
              >
                <label className="field-label" htmlFor="dosage-text">Dosage text</label>
                <p id="check-dosage" className="field-hint">
                  Check this text against the printed label before saving, playing aloud, or scheduling.
                </p>
                <textarea
                  id="dosage-text"
                  className="input"
                  lang={activeLanguage.locale}
                  aria-describedby="check-dosage"
                  value={draft}
                  rows={4}
                  onChange={(event) => {
                    stopSpeaking();
                    const text = event.currentTarget.value;
                    setDrafts((previous) => ({ ...previous, [selectedLanguage]: text }));
                    setFeedback("");
                  }}
                />
                <button
                  className="btn btn-secondary btn-block"
                  type="submit"
                  disabled={!draft.trim() || draft.trim() === confirmedText}
                >
                  <Icon name="check" />
                  Save dosage text
                </button>
              </form>
            ) : (
              <div className="instruction-block">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
                  <p className="eyebrow" lang={activeLanguage.locale}>
                    {selectedLanguage === "en" ? labels.howToTake : `${labels.howToTake} · How to take`}
                  </p>
                  {requiresSafetyReview && (
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => setEditingReview(true)}
                    >
                      <Icon name="pencil" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>
                {instructionPoints.length > 0 ? (
                  <ul className="point-list instruction-points" lang={activeLanguage.locale}>
                    {instructionPoints.map((point, index) => (
                      <li key={index}>
                        <HighlightedText text={point} variant="instruction" />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="instruction">No translated instructions were found.</p>
                )}
              </div>
            )}

            {warningPoints.length > 0 && (
              <div
                className="warning-box"
                role="note"
                aria-label={selectedLanguage === "en" ? labels.warnings : `${labels.warnings} · Warnings`}
              >
                <div className="warning-head">
                  <Icon name="alert" />
                  <strong lang={activeLanguage.locale}>
                    {selectedLanguage === "en" ? labels.warnings : `${labels.warnings} · Warnings`}
                  </strong>
                </div>
                <ul className="point-list warning-points" lang={activeLanguage.locale}>
                  {warningPoints.map((point, index) => (
                    <li key={index}>
                      <HighlightedText text={point} variant="warning" />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              className="btn btn-primary btn-block btn-hero"
              type="button"
              disabled={!canPlay}
              onClick={playInstruction}
            >
              <span className="btn-badge"><Icon name="speaker" /></span>
              <span className="btn-stack">
                <strong>{reviewPending ? t.review.playVoicePaused : t.scan.playVoice}</strong>
                <span>
                  {reviewPending
                    ? t.review.playVoicePausedSub
                    : t.scan.playVoiceSub}
                </span>
              </span>
            </button>

            {scheduled ? (
              <div className="notice notice-ok" role="status">
                <Icon name="check" />
                <div>
                  <strong>{t.scan.savedToSchedule}</strong>
                  <Link href="/today" className="btn btn-primary btn-block notice-cta">
                    <Icon name="chevron" />
                    <span>{t.scan.viewMyMeds}</span>
                  </Link>
                </div>
              </div>
            ) : (
              <button
                className="btn btn-primary btn-block"
                type="button"
                disabled={!canSchedule}
                onClick={() => void addToSchedule()}
              >
                <Icon name="calendar" />
                <span>{scheduling ? t.scan.addingToSchedule : t.scan.addToSchedule}</span>
              </button>
            )}

            {scheduleError && (
              <p className="notice notice-error" role="alert">
                <Icon name="alert" />
                <span>{scheduleError}</span>
              </p>
            )}

            <p className="feedback" role="status">{feedback}</p>
          </div>
        </section>
      )}

      <dialog
        ref={sourceSheetRef}
        className="sheet"
        aria-labelledby="scan-source-title"
        onCancel={(event) => {
          event.preventDefault();
          setSourceSheetOpen(false);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSourceSheetOpen(false);
        }}
      >
        {sourceSheetOpen && (
          <div className="sheet-inner">
            <span className="sheet-grip" aria-hidden="true" />
            <div className="sheet-head">
              <h2 id="scan-source-title" className="display" lang={t.locale}>
                {t.scan.sourceSheetTitle}
              </h2>
              <button
                type="button"
                className="icon-button"
                onClick={() => setSourceSheetOpen(false)}
                aria-label={t.scan.close}
              >
                <Icon name="x" />
              </button>
            </div>
            <div className="sheet-actions">
              <button
                type="button"
                className="btn btn-primary btn-block btn-hero"
                disabled={busy}
                onClick={() => choosePhotoSource("camera")}
              >
                <span className="btn-badge"><Icon name="camera" /></span>
                <span className="btn-stack">
                  <strong>{t.scan.takePhoto}</strong>
                  <span>{t.scan.takePhotoSub}</span>
                </span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-block btn-hero"
                disabled={busy}
                onClick={() => choosePhotoSource("gallery")}
              >
                <span className="btn-badge"><Icon name="image" /></span>
                <span className="btn-stack">
                  <strong>{t.scan.choosePhoto}</strong>
                  <span>{t.scan.choosePhotoSub}</span>
                </span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                onClick={() => setSourceSheetOpen(false)}
              >
                {t.scan.close}
              </button>
            </div>
          </div>
        )}
      </dialog>

      <dialog
        ref={lightboxRef}
        className="photo-lightbox"
        aria-labelledby="scan-lightbox-title"
        onCancel={(event) => {
          event.preventDefault();
          setLightboxPhoto(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setLightboxPhoto(null);
        }}
      >
        {lightboxPhoto && (
          <div className="photo-lightbox-inner">
            <div className="sheet-head">
              <div>
                <p className="eyebrow">{t.scan.labelPhoto}</p>
                <h3 id="scan-lightbox-title" className="display" style={{ fontSize: "1.5rem" }}>
                  {lightboxPhoto.title}
                </h3>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setLightboxPhoto(null)}
                aria-label={t.scan.close}
              >
                <Icon name="x" />
              </button>
            </div>
            <div className="photo-lightbox-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={lightboxPhoto.src} alt={lightboxPhoto.title} />
            </div>
            <div style={{ display: "grid", gap: "0.625rem" }}>
              {lightboxPhoto.isSample && !busy && (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => {
                    setLightboxPhoto(null);
                    void scanSampleBag();
                  }}
                >
                  <Icon name="scan" />
                  <span>{t.scan.scanThisSample}</span>
                </button>
              )}
              <button
                type="button"
                className={`btn btn-block ${lightboxPhoto.isSample ? "btn-secondary" : "btn-primary"}`}
                onClick={() => setLightboxPhoto(null)}
              >
                <Icon name="check" />
                <span>{t.scan.close}</span>
              </button>
            </div>
          </div>
        )}
      </dialog>
    </main>
  );
}
