const locales = {
  ms: "ms-MY",
  zh: "zh-CN",
  yue: "zh-HK",
  ta: "ta-IN",
} as const;

export type TtsLanguage = keyof typeof locales;

const malayTag = /^(ms|msa|zsm)(-|$)/;
const indonesianTag = /^(id|ind)(-|$)/;
const chineseTag = /^(zh|cmn|yue)(-|$)/;
const mandarinTag = /^(zh|cmn)(-|$)/;
const cantoneseTag = /^(yue|zh-(?:hant-)?(?:hk|mo|yue))(-|$)/;
const tamilTag = /^ta(-|$)/;

const tagMatches = (pattern: RegExp) => (tag: string) => pattern.test(tag);

// Voice matching priority per language. Never falls back to a default or
// English voice: if nothing matches, selected stays undefined and the
// browser's own locale engine handles the utterance.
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
    tagMatches(chineseTag),
  ],
  ta: [
    (tag) => tag === "ta-my" || tag === "ta-sg",
    (tag) => tag === "ta-in",
    tagMatches(tamilTag),
  ],
};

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

  const synthesis = window.speechSynthesis;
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

  const utterance = new window.SpeechSynthesisUtterance(text);
  if (selected) {
    utterance.voice = selected.voice;
    utterance.lang = selected.voice.lang.replaceAll("_", "-");
  } else {
    // No language-appropriate voice: leave utterance.voice unset so the
    // browser/OS resolves its own engine from the locale.
    utterance.lang = locale;
  }
  utterance.rate = 0.82;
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

export { speakMedicationInstructions as speakInstruction };
