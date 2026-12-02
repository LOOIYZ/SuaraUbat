const locales = {
  ms: "ms-MY",
  zh: "zh-CN",
  yue: "zh-HK",
  ta: "ta-IN",
} as const;

export type TtsLanguage = keyof typeof locales;

const malayTag = /^(ms|msa|zsm)(-|$)/;
const indonesianTag = /^(id|ind)(-|$)/;
const mandarinTag = /^(zh|cmn)(-|$)/;
const cantoneseTag = /^(yue|zh-(?:hant-)?(?:hk|mo|yue))(-|$)/;
const tamilTag = /^ta(-|$)/;

const tagMatches = (pattern: RegExp) => (tag: string) => pattern.test(tag);

// Voice matching priority per language. Never falls back to a default or
// English voice: if nothing matches, selected stays undefined and the
// browser's own locale engine handles the utterance. Exception: Cantonese —
// a generic Chinese fallback would read it through a Mandarin voice, so a
// missing Cantonese voice fails playback instead of mispronouncing.
const voicePriorities: Record<TtsLanguage, Array<(tag: string) => boolean>> = {
  ms: [
    (tag) => tag === "ms-my",
    tagMatches(malayTag),
    // Indonesian is phonetically much closer to Malay than English.
    tagMatches(indonesianTag),
  ],
  zh: [
    (tag) => tag === "zh-cn",
    (tag) => mandarinTag.test(tag) && !cantoneseTag.test(tag),
  ],
  yue: [
    (tag) => tag === "zh-hk",
    tagMatches(cantoneseTag),
  ],
  ta: [
    (tag) => tag === "ta-my" || tag === "ta-sg",
    (tag) => tag === "ta-in",
    tagMatches(tamilTag),
  ],
};

export function stopSpeaking(): void {
  window.speechSynthesis?.cancel();
}

// TTS engines can stumble on list slashes ("1 biji / pagi") and odd spacing.
// Replace those slashes with a space and collapse whitespace — but keep
// numeric fractions ("1/2 biji") intact so half tablets are spoken as a
// fraction, not as "1 2".
function sanitizeTextForSpeech(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    // Compact spaced fractions ("1 / 2") before the slash cleanup below.
    .replace(/(\d)\s*\/\s*(?=\d)/g, "$1/")
    .replace(/(?<!\d)\/|\/(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Speaks the utterance against the currently available voices. Kept as an
// internal helper so the async voiceschanged wait can re-invoke it once the
// browser finishes loading its voice list.
function speakNow(text: string, language: TtsLanguage, onError?: () => void): boolean {
  const synthesis = window.speechSynthesis;
  if (!synthesis || typeof window.SpeechSynthesisUtterance !== "function") {
    return false;
  }

  const locale = locales[language];
  const voices = synthesis.getVoices().map((voice) => ({
    voice,
    tag: voice.lang.toLowerCase().replaceAll("_", "-"),
  }));

  let selected: { voice: SpeechSynthesisVoice; tag: string } | undefined;
  for (const matcher of voicePriorities[language]) {
    selected = voices.find(({ tag }) => matcher(tag));
    if (selected) {
      break;
    }
  }

  if (!selected && language === "yue") {
    // The voice list has loaded (or the wait timed out) and no Cantonese
    // voice exists: playing through a Mandarin/default voice would speak the
    // wrong language, so report failure without submitting an utterance.
    onError?.();
    return false;
  }

  const utterance = new window.SpeechSynthesisUtterance(sanitizeTextForSpeech(text));
  if (selected) {
    utterance.voice = selected.voice;
    utterance.lang = selected.voice.lang.replaceAll("_", "-");
  } else {
    // No language-appropriate voice: leave utterance.voice unset so the
    // browser/OS resolves its own engine from the locale. If the engine
    // cannot handle the locale either, utterance.onerror fires and the
    // caller's onError callback reports the missing voice.
    utterance.lang = locale;
  }
  utterance.rate = 0.85;
  utterance.onerror = ({ error }) => {
    if (error !== "canceled" && error !== "interrupted") onError?.();
  };

  try {
    synthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function speakMedicationInstructions(
  text: string,
  language: TtsLanguage,
  onError?: () => void,
): boolean {
  if (
    typeof window === "undefined" ||
    !window.speechSynthesis ||
    typeof window.SpeechSynthesisUtterance !== "function" ||
    !text.trim()
  ) {
    return false;
  }

  // Always cancel ongoing speech so switching languages or tapping Play
  // twice never queues or blocks the new utterance.
  stopSpeaking();

  const synthesis = window.speechSynthesis;
  if (synthesis.getVoices().length > 0) {
    return speakNow(text, language, onError);
  }

  // Chrome, Edge, and Android return [] until their voice list finishes
  // loading. Wait for voiceschanged (with a 300ms timeout fallback) before
  // speaking; only whichever fires first runs speakNow.
  let done = false;
  const fallback = setTimeout((): void => {
    speakOnce();
  }, 300);
  const speakOnce = (): void => {
    if (done) {
      return;
    }
    done = true;
    synthesis.removeEventListener("voiceschanged", speakOnce);
    clearTimeout(fallback);
    speakNow(text, language, onError);
  };
  synthesis.addEventListener("voiceschanged", speakOnce, { once: true });
  return true;
}

export { speakMedicationInstructions as speakInstruction };
