let context: AudioContext | undefined;

function getContext(): AudioContext | undefined {
  if (typeof window === "undefined") return undefined;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return undefined;
  context ??= new Ctor();
  return context;
}

/** Must be called from a user gesture once so later chimes are allowed to play. */
export async function unlockAudio(): Promise<boolean> {
  const ctx = getContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") await ctx.resume();
    return ctx.state === "running";
  } catch {
    return false;
  }
}

export function isAudioUnlocked(): boolean {
  return context?.state === "running";
}

/**
 * Plays a soft, two-note bell (E5 → B5, repeated twice) and resolves when done.
 * Falls back silently when audio is blocked.
 */
export function playChime(): Promise<void> {
  const ctx = getContext();
  if (!ctx || ctx.state !== "running") return Promise.resolve();

  const notes = [659.25, 987.77, 659.25, 987.77];
  const start = ctx.currentTime + 0.05;
  const step = 0.42;

  notes.forEach((frequency, index) => {
    const at = start + index * step;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    overtone.type = "sine";
    osc.frequency.value = frequency;
    overtone.frequency.value = frequency * 2;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.32, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.18;
    osc.connect(gain);
    overtone.connect(overtoneGain).connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    overtone.start(at);
    osc.stop(at + 1.2);
    overtone.stop(at + 1.2);
  });

  const totalMs = (0.05 + step * notes.length + 0.6) * 1000;
  return new Promise((resolve) => setTimeout(resolve, totalMs));
}
