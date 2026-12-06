const locales = {
  en: "en-MY",
  ms: "ms-MY",
  zh: "zh-CN",
  yue: "zh-HK",
  ta: "ta-IN",
} as const;

export type TtsLanguage = keyof typeof locales;

const englishTag = /^en(-|$)/;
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
  en: [
    (tag) => tag === "en-my" || tag === "en-sg",
    (tag) => tag === "en-gb",
    (tag) => tag === "en-us",
    tagMatches(englishTag),
  ],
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

// A pending voice-load request. At most one exists at a time: a new
// playback request or stopSpeaking() clears it first, so a stale listener
// or timeout can never speak a superseded instruction.
type PendingRequest = {
  // Silent cleanup: removes the voiceschanged listener and clears the
  // timeout without speaking or reporting an error.
  dispose: () => void;
};

let pending: PendingRequest | undefined;
let activeAudio: HTMLAudioElement | undefined;
let activeAudioUrl: string | undefined;
let activeAbort: AbortController | undefined;
let audioRequestId = 0;

function clearPending(): void {
  const request = pending;
  pending = undefined;
  request?.dispose();
}

function stopServerAudio(): void {
  audioRequestId += 1;
  activeAbort?.abort();
  activeAbort = undefined;
  if (activeAudio) {
    activeAudio.onended = null;
    activeAudio.onerror = null;
    activeAudio.pause();
    activeAudio.removeAttribute("src");
    activeAudio = undefined;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = undefined;
  }
}

function canUseServerAudio(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.Audio === "function" &&
    typeof fetch === "function"
  );
}

const SILENT_WAV =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

function playServerAudio(text: string, language: TtsLanguage, onError?: () => void): boolean {
  if (!canUseServerAudio()) {
    return false;
  }

  stopServerAudio();
  const requestId = audioRequestId;
  const controller = new AbortController();
  activeAbort = controller;

  // Create and prime the Audio element synchronously inside the tap gesture so
  // iOS Safari and strict Android Chrome preserve autoplay permission after the
  // async /api/tts fetch resolves.
  const audio = new window.Audio();
  activeAudio = audio;
  audio.preload = "auto";
  audio.muted = true;
  audio.src = SILENT_WAV;
  try {
    const prime = audio.play();
    if (prime && typeof prime.catch === "function") {
      void prime.catch(() => {});
    }
  } catch {
    // Ignore synchronous play rejection when triggered outside a gesture (e.g. auto-alarm).
  }

  void fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: sanitizeTextForSpeech(text), language }),
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(`TTS HTTP ${response.status}`);
      return response.blob();
    })
    .then((blob) => {
      if (requestId !== audioRequestId || activeAudio !== audio) return;
      const objectUrl = URL.createObjectURL(blob);
      activeAudioUrl = objectUrl;
      audio.pause();
      audio.muted = false;
      audio.src = objectUrl;
      audio.playbackRate = 0.92;
      const cleanup = () => {
        if (activeAudio === audio) stopServerAudio();
      };
      audio.onended = cleanup;
      audio.onerror = () => {
        cleanup();
        onError?.();
      };
      return audio.play();
    })
    .catch((error: unknown) => {
      if (requestId !== audioRequestId) return;
      if (error instanceof DOMException && error.name === "AbortError") return;
      stopServerAudio();
      onError?.();
    });

  return true;
}

export function stopSpeaking(): void {
  // Clear the pending wait first: the browser's cancel() only stops speech
  // already submitted, and the pending listener/timeout would otherwise
  // speak the canceled instruction once voices load.
  clearPending();
  stopServerAudio();
  if (typeof window === "undefined") {
    return;
  }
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

  if (!selected) {
    // When no matching OS/browser voice is installed (common for Tamil and
    // Cantonese on Windows Chrome), fall back to our server-side /api/tts audio
    // in real browsers so playback works reliably without OS voice packs.
    if (canUseServerAudio()) {
      return playServerAudio(text, language, onError);
    }
    if (language === "yue") {
      // The voice list has loaded (or the wait timed out) and no Cantonese
      // voice exists: playing through a Mandarin/default voice would speak the
      // wrong language, so report failure without submitting an utterance.
      onError?.();
      return false;
    }
  }

  const utterance = new window.SpeechSynthesisUtterance(sanitizeTextForSpeech(text));
  if (selected) {
    utterance.voice = selected.voice;
    utterance.lang = selected.voice.lang.replaceAll("_", "-");
  } else {
    utterance.lang = locale;
  }
  utterance.rate = 0.85;
  utterance.onerror = ({ error }) => {
    if (error !== "canceled" && error !== "interrupted") {
      if (!playServerAudio(text, language, onError)) onError?.();
    }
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
  if (typeof window === "undefined" || !text.trim()) {
    return false;
  }

  if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== "function") {
    stopSpeaking();
    return playServerAudio(text, language, onError);
  }

  // Always cancel pending waits and ongoing speech so switching languages
  // or tapping Play twice never queues or blocks the new utterance. The
  // latest request replaces the previous one, silently.
  stopSpeaking();

  const synthesis = window.speechSynthesis;
  if (synthesis.getVoices().length > 0) {
    return speakNow(text, language, onError);
  }

  // Chrome, Edge, and Android return [] until their voice list finishes
  // loading. Wait for voiceschanged (with a 300ms timeout fallback) before
  // speaking. The listener and timeout share one completion path that
  // checks the request is still current, so only the first of them to fire
  // speaks, and a cleared (superseded or canceled) request stays silent.
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finish = (): void => {
    if (pending !== request || settled) {
      return;
    }
    settled = true;
    pending = undefined;
    synthesis.removeEventListener("voiceschanged", finish);
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    speakNow(text, language, onError);
  };
  const request: PendingRequest = {
    dispose: (): void => {
      settled = true;
      synthesis.removeEventListener("voiceschanged", finish);
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    },
  };
  pending = request;
  timer = setTimeout(finish, 300);
  synthesis.addEventListener("voiceschanged", finish, { once: true });
  return true;
}

export { speakMedicationInstructions as speakInstruction };
