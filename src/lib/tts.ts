const locales = {
  ms: "ms-MY",
  zh: "zh-CN",
  yue: "zh-HK",
  ta: "ta-IN",
} as const;

export type TtsLanguage = keyof typeof locales;

const chineseTag = /^(zh|cmn|yue)(-|$)/;
const cantoneseTag = /^(yue|zh-(?:hant-)?(?:hk|mo|yue))(-|$)/;

const sameLanguageVoice = {
  ms: (tag: string) => /^(ms|msa|zsm)(-|$)/.test(tag),
  zh: (tag: string) => chineseTag.test(tag) && !cantoneseTag.test(tag),
  yue: (tag: string) => cantoneseTag.test(tag),
  ta: (tag: string) => /^ta(-|$)/.test(tag),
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

  const exactVoice = voices.find(({ tag }) => tag === locale.toLowerCase());
  const sameLanguage = exactVoice ?? voices.find(({ tag }) => sameLanguageVoice[language](tag));
  const relatedVoice = sameLanguage ?? (
    language === "zh" || language === "yue"
      ? voices.find(({ tag }) => chineseTag.test(tag))
      : undefined
  );
  const selected = relatedVoice ?? voices.find(({ voice }) => voice.default) ?? voices[0];

  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.lang = selected?.voice.lang.replaceAll("_", "-") || locale;
  utterance.rate = 0.82;
  if (selected) {
    utterance.voice = selected.voice;
  }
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
