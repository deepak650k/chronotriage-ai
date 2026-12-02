// lib/speech.ts – Zero-cost browser Web Speech synthesis & recognition helpers

interface SpeechRecEventLike {
  results: ArrayLike<ArrayLike<{ transcript?: string }>>;
}

interface SpeechRecErrorEventLike {
  error?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: SpeechRecEventLike) => void) | null;
  onerror: ((ev: SpeechRecErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechOutputSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function isSpeechInputSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

/** Selects the clearest available English voice from system speechSynthesis voices. */
export function pickNaturalVoice(
  voices: ReadonlyArray<{ lang: string; name: string; localService?: boolean }>
): number {
  if (voices.length === 0) return -1;
  const ranked = voices
    .map((v, idx) => {
      const lang = v.lang.toLowerCase();
      const name = v.name.toLowerCase();
      let score = 0;
      if (lang.startsWith("en-in")) score += 40;
      else if (lang.startsWith("en-us") || lang.startsWith("en-gb")) score += 35;
      else if (lang.startsWith("en")) score += 25;
      if (name.includes("natural") || name.includes("enhanced") || name.includes("premium")) score += 20;
      if (name.includes("samantha") || name.includes("rishi") || name.includes("daniel") || name.includes("google")) {
        score += 12;
      }
      if (v.localService) score += 5;
      return { idx, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return ranked[0]?.idx ?? -1;
}

export function stopSpeechOutput(): void {
  if (!isSpeechOutputSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore browser speech teardown issues
  }
}

export function pauseSpeechOutput(): boolean {
  if (!isSpeechOutputSupported()) return false;
  try {
    window.speechSynthesis.pause();
    return true;
  } catch {
    return false;
  }
}

export function resumeSpeechOutput(): boolean {
  if (!isSpeechOutputSupported()) return false;
  try {
    window.speechSynthesis.resume();
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts browser speech synchronously inside a click handler so Safari/iOS WebKit
 * preserves the user-activation gesture.
 */
export function speakText(
  text: string,
  opts: {
    rate?: number;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  } = {}
): boolean {
  if (!isSpeechOutputSupported() || !text.trim()) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const voiceIdx = pickNaturalVoice(voices);
    if (voiceIdx >= 0 && voices[voiceIdx]) {
      utterance.voice = voices[voiceIdx];
      utterance.lang = voices[voiceIdx].lang;
    } else {
      utterance.lang = "en-US";
    }
    utterance.rate = opts.rate ?? 1;
    utterance.pitch = 1;
    utterance.onstart = () => opts.onStart?.();
    utterance.onend = () => opts.onEnd?.();
    utterance.onerror = () => opts.onError?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/** Starts single-utterance microphone speech-to-text in supported browsers. */
export function startVoiceRecognition(handlers: {
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;

  try {
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    rec.onresult = (event) => {
      const firstResult = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
      if (firstResult) {
        handlers.onTranscript(firstResult);
      }
    };

    rec.onerror = (event) => {
      const code = event.error ?? "";
      const msg =
        code === "not-allowed" || code === "service-not-allowed"
          ? "Microphone permission was denied. Enable mic access in browser settings."
          : code === "no-speech"
          ? "Didn't hear anything — try speaking closer to the mic."
          : "Voice input could not listen right now.";
      handlers.onError?.(msg);
    };

    rec.onend = () => {
      handlers.onEnd?.();
    };

    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // ignore stop errors when already ended
      }
    };
  } catch {
    return null;
  }
}
