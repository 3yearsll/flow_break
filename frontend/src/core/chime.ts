export type ChimeKind = "focus-start" | "focus-complete" | "break-complete";

interface Tone {
  frequency: number;
  startsAt: number;
  duration: number;
  gain: number;
}

const CHIME_TONES: Record<ChimeKind, Tone[]> = {
  "focus-start": [
    { frequency: 523.25, startsAt: 0, duration: 0.46, gain: 0.045 },
    { frequency: 659.25, startsAt: 0.12, duration: 0.54, gain: 0.046 },
    { frequency: 783.99, startsAt: 0.28, duration: 0.62, gain: 0.038 },
  ],
  "focus-complete": [
    { frequency: 659.25, startsAt: 0, duration: 0.72, gain: 0.06 },
    { frequency: 830.61, startsAt: 0.16, duration: 0.86, gain: 0.052 },
    { frequency: 987.77, startsAt: 0.34, duration: 0.96, gain: 0.044 },
  ],
  "break-complete": [
    { frequency: 987.77, startsAt: 0, duration: 0.58, gain: 0.052 },
    { frequency: 783.99, startsAt: 0.16, duration: 0.72, gain: 0.048 },
    { frequency: 659.25, startsAt: 0.36, duration: 0.9, gain: 0.042 },
  ],
};

export function playTransitionChime(kind: ChimeKind, dedupeKey?: string | number | null): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    if (dedupeKey && didPlayChime(kind, dedupeKey)) {
      return;
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return;
    }

    const context = new AudioContextClass();
    const output = context.createGain();
    const startsAt = context.currentTime + 0.02;
    const tones = CHIME_TONES[kind];
    const totalDuration = Math.max(...tones.map((tone) => tone.startsAt + tone.duration)) + 0.16;

    output.gain.setValueAtTime(0.0001, startsAt);
    output.gain.exponentialRampToValueAtTime(1, startsAt + 0.04);
    output.gain.exponentialRampToValueAtTime(0.0001, startsAt + totalDuration);
    output.connect(context.destination);

    for (const tone of tones) {
      scheduleTone(context, output, startsAt, tone);
      scheduleTone(context, output, startsAt, {
        ...tone,
        frequency: tone.frequency * 2.01,
        gain: tone.gain * 0.24,
        duration: tone.duration * 0.72,
      });
    }

    if (context.state === "suspended") {
      void context.resume().catch(() => undefined);
    }

    window.setTimeout(() => {
      output.disconnect();
      void context.close().catch(() => undefined);
    }, (totalDuration + 0.2) * 1_000);
  } catch {
    // Audio reminders should never interrupt timer state transitions.
  }
}

function didPlayChime(kind: ChimeKind, dedupeKey: string | number): boolean {
  const key = "flowbreak.lastChime";
  const value = `${kind}:${dedupeKey}`;

  try {
    if (window.localStorage.getItem(key) === value) {
      return true;
    }

    window.localStorage.setItem(key, value);
  } catch {
    return false;
  }

  return false;
}

function scheduleTone(context: AudioContext, output: GainNode, baseTime: number, tone: Tone): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const startsAt = baseTime + tone.startsAt;
  const endsAt = startsAt + tone.duration;

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(tone.frequency, startsAt);
  oscillator.frequency.exponentialRampToValueAtTime(tone.frequency * 0.994, endsAt);

  gain.gain.setValueAtTime(0.0001, startsAt);
  gain.gain.exponentialRampToValueAtTime(tone.gain, startsAt + 0.026);
  gain.gain.exponentialRampToValueAtTime(0.0001, endsAt);

  oscillator.connect(gain);
  gain.connect(output);
  oscillator.start(startsAt);
  oscillator.stop(endsAt + 0.04);
}
