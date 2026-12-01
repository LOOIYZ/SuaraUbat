"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { prepareScanImage } from "../lib/scan-image";
import { isObject, isScanResult, type ScanResult } from "../lib/scan-result";
import { speakInstruction, type TtsLanguage } from "../lib/tts";

const languages = [
  { key: "ms", label: "Bahasa Melayu", locale: "ms-MY" },
  { key: "zh", label: "华语", locale: "zh-CN" },
  { key: "yue", label: "粤语", locale: "yue-HK" },
  { key: "ta", label: "தமிழ்", locale: "ta-IN" },
] as const;

const mealLabels = {
  after_meal: { ms: "Selepas makan", zh: "饭后", yue: "食飯後", ta: "உணவுக்குப் பின்" },
  before_meal: { ms: "Sebelum makan", zh: "饭前", yue: "食飯前", ta: "உணவுக்கு முன்" },
  anytime: {
    ms: "Tiada waktu makan dinyatakan",
    zh: "未注明与用餐的关系",
    yue: "冇寫明同食飯時間嘅關係",
    ta: "உணவு நேரம் குறிப்பிடப்படவில்லை",
  },
} satisfies Record<ScanResult["mealRelation"], Record<TtsLanguage, string>>;

const savedScanKey = "suaraubat:reviewed-scan:v1";
const connectionError = "The scan service could not be reached. Check your connection and try again.";
type EditedText = Partial<Record<TtsLanguage, string>>;

function Icon({ name }: { name: "cross" | "camera" | "frame" | "alert" | "info" }) {
  const paths = {
    cross: <path d="M12 5v14M5 12h14" />,
    camera: <><path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" /><circle cx="12" cy="13.5" r="3.5" /></>,
    frame: <><path d="M9 3H5a2 2 0 0 0-2 2v4m12-6h4a2 2 0 0 1 2 2v4M3 15v4a2 2 0 0 0 2 2h4m12-6v4a2 2 0 0 1-2 2h-4M8 12h8" /></>,
    alert: <path d="M10.3 4.4 2.7 18a1.8 1.8 0 0 0 1.6 2.7h15.4a1.8 1.8 0 0 0 1.6-2.7L13.7 4.4a2 2 0 0 0-3.4 0ZM12 9v4m0 3.5v.1" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8v.1" /></>,
  };

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

export default function Home() {
  const photoInput = useRef<HTMLInputElement>(null);
  const scanInProgress = useRef(false);
  const focusResult = useRef(false);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<TtsLanguage>("ms");
  const [drafts, setDrafts] = useState<EditedText>({});
  const [savedText, setSavedText] = useState<EditedText>({});
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(savedScanKey) ?? "null");
      if (!isObject(saved) || !isScanResult(saved.result) || !isObject(saved.edits)) return;

      const edits: EditedText = {};
      for (const { key } of languages) {
        const text = saved.edits[key];
        if (typeof text === "string" && text.trim()) edits[key] = text;
      }
      const firstEdited = languages.find(({ key }) => edits[key]);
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
    if (result && focusResult.current) {
      focusResult.current = false;
      resultHeading.current?.focus();
    }
  }, [result]);

  const activeLanguage = languages.find(({ key }) => key === selectedLanguage) ?? languages[0];
  const confirmedText = savedText[selectedLanguage];
  const instruction = confirmedText ?? result?.translations[selectedLanguage] ?? "";
  const draft = drafts[selectedLanguage] ?? instruction;
  const canPlay = Boolean(instruction.trim()) && (!result?.needsReview || draft.trim() === confirmedText);

  async function scanPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || scanInProgress.current) return;

    scanInProgress.current = true;
    window.speechSynthesis?.cancel();
    setBusy(true);
    setError("");
    setFeedback("");
    setResult(null);
    setDrafts({});
    setSavedText({});

    try {
      const image = await prepareScanImage(file).catch(() => {
        throw new Error("This photo could not be opened. Take another photo or choose a JPEG or PNG.");
      });
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(image),
      }).catch(() => {
        throw new Error(connectionError);
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok || !isScanResult(data)) {
        const message = isObject(data) && typeof data.error === "string" ? data.error : "";
        throw new Error(message || "We could not read this label. Please try another photo.");
      }

      focusResult.current = true;
      setResult(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : connectionError);
    } finally {
      scanInProgress.current = false;
      setBusy(false);
    }
  }

  function chooseLanguage(language: TtsLanguage) {
    window.speechSynthesis?.cancel();
    setSelectedLanguage(language);
    setFeedback("");
  }

  function navigateLanguages(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex = index;
    switch (event.key) {
      case "ArrowLeft":
        nextIndex = (index - 1 + languages.length) % languages.length;
        break;
      case "ArrowRight":
        nextIndex = (index + 1) % languages.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = languages.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextLanguage = languages[nextIndex].key;
    chooseLanguage(nextLanguage);
    document.getElementById(`language-${nextLanguage}`)?.focus();
  }

  function saveReview() {
    if (!result?.needsReview || !draft.trim()) return;

    const edits = { ...savedText, [selectedLanguage]: draft.trim() };
    try {
      window.localStorage.setItem(savedScanKey, JSON.stringify({ result, edits }));
      setSavedText(edits);
      setFeedback("Dosage text saved on this device.");
    } catch {
      setFeedback("The dosage text could not be saved on this device.");
    }
  }

  function playInstruction() {
    if (!canPlay) return;

    setFeedback("");
    window.speechSynthesis?.cancel();
    const started = speakInstruction(instruction, selectedLanguage, () => {
      setFeedback("Voice playback failed. Try again or choose another language.");
    });
    if (!started) setFeedback("Voice playback is unavailable in this browser.");
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="brand-mark"><Icon name="cross" /></span>
        <span className="wordmark">Suara<span>Ubat</span></span>
      </header>

      <main className="workspace">
        <section className="scan-area" aria-labelledby="scan-heading">
          <h1 id="scan-heading">Read your<br /><span>medicine label.</span></h1>
          <p className="intro">Take a photo of your medicine bag to read or hear the instructions.</p>

          <div className="photo-guide">
            <Image
              alt="Example of a medicine bag with its label facing the camera"
              src="/medicine-bag.webp"
              fill
              sizes="(max-width: 480px) calc(100vw - 44px), 404px"
              loading="eager"
              className="sample-photo"
            />
            <div className="photo-guide-copy">
              <span className="photo-guide-icon"><Icon name="frame" /></span>
              <p>Keep the whole<br />label in view.</p>
            </div>
          </div>

          <input ref={photoInput} type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={scanPhoto} />
          <button className="primary-button scan-button" type="button" disabled={busy} onClick={() => photoInput.current?.click()}>
            <span className="button-icon"><Icon name="camera" /></span>
            <span className="button-label">
              <strong lang="ms">{busy ? "Sedang membaca label…" : "Imbas Ubat"}</strong>
              <span>{busy ? "Reading your label…" : "Scan Medicine"}</span>
            </span>
          </button>
          <p className="photo-tip">
            <Icon name="info" />
            <span>Use good lighting and avoid glare.</span>
          </p>
          <div className="sr-only" role="status">{busy ? "Reading your medicine label." : ""}</div>
          {error && <p className="scan-error" role="alert">{error}</p>}
        </section>

        {result && (
          <section className="result-card" aria-labelledby="result-heading">
            <h2 id="result-heading" tabIndex={-1} ref={resultHeading}>{result.medicineName || "Medicine instructions"}</h2>

            {result.needsReview && (
              <div className="review-banner" role="alert">
                <Icon name="alert" />
                <div>
                  <strong>Check the label</strong>
                  <p>{result.reviewReason}</p>
                </div>
              </div>
            )}

            <div className="language-tabs" role="tablist" aria-label="Instruction language">
              {languages.map(({ key, locale, label }, index) => (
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

            <div id="dosage-panel" className="dosage-panel" role="tabpanel" aria-labelledby={`language-${selectedLanguage}`} tabIndex={0}>
              <div className={`scan-details${result.needsReview ? " scan-details-review" : ""}`}>
                {result.needsReview && <p className="scan-details-status">Unverified scan details</p>}
                <dl>
                  <div>
                    <dt>Dosage</dt>
                    <dd>{result.dosageAmount.trim() || "Unclear"}</dd>
                  </div>
                  <div>
                    <dt>Meal rule</dt>
                    <dd lang={activeLanguage.locale}>{mealLabels[result.mealRelation][selectedLanguage]}</dd>
                  </div>
                </dl>
              </div>
              {result.needsReview ? (
                <form onSubmit={(event) => { event.preventDefault(); saveReview(); }}>
                  <label className="dosage-label" htmlFor="dosage-text">Dosage text</label>
                  <p id="check-dosage" className="review-help">Check this text against the printed label before saving or playing it aloud.</p>
                  <textarea
                    id="dosage-text"
                    lang={activeLanguage.locale}
                    aria-describedby="check-dosage"
                    value={draft}
                    rows={4}
                    onChange={(event) => {
                      window.speechSynthesis?.cancel();
                      const text = event.currentTarget.value;
                      setDrafts((previous) => ({ ...previous, [selectedLanguage]: text }));
                      setFeedback("");
                    }}
                  />
                  <button className="save-button" type="submit" disabled={!draft.trim() || draft.trim() === confirmedText}>
                    Save dosage text
                  </button>
                </form>
              ) : (
                <p className="instruction" lang={instruction.trim() ? activeLanguage.locale : undefined}>
                  {instruction.trim() || "No translated instructions were found."}
                </p>
              )}

              {result.warnings.trim() && <p className="label-warning">{result.warnings}</p>}
              <button className="primary-button play-button" type="button" disabled={!canPlay} onClick={playInstruction}>
                <span className="button-icon voice-icon" aria-hidden="true">🔊</span>
                <span className="button-label">
                  <strong lang="ms">Dengar Suara</strong>
                  <span>Play Voice</span>
                </span>
              </button>
              <p className="feedback" role="status">{feedback}</p>
            </div>
          </section>
        )}
      </main>

      <footer className="app-footer">
        <p lang="ms">Untuk terjemahan &amp; peringatan sahaja. Ikut arahan doktor.</p>
      </footer>
    </div>
  );
}
