// lib/speech.ts – Zero-cost Safari/Chrome Web Speech synthesis & recognition helpers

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

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService?: boolean;
}

const VOICE_PREF_KEY = "chronotriage:voice-uri:v1";

// Novelty / robotic macOS & legacy voices that sound unnatural or fail on WebKit
const EXCLUDED_VOICE_NAMES = [
  "albert",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "eddy",
  "flo",
  "fred",
  "good news",
  "grandma",
  "grandpa",
  "jester",
  "junior",
  "kathy",
  "organ",
  "ralph",
  "reed",
  "rocko",
  "sandy",
  "shelley",
  "superstar",
  "trinoids",
  "whisper",
  "wobble",
  "zarvox",
];

// Strong reference prevents Safari/Chromium GC from dropping active utterances mid-sentence
const activeUtterances = new Set<SpeechSynthesisUtterance>();
let activeRunToken = 0;
let pendingCancelTimer: ReturnType<typeof setTimeout> | null = null;
let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

function clearTimers(): void {
  if (pendingCancelTimer) {
    clearTimeout(pendingCancelTimer);
    pendingCancelTimer = null;
  }
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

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

export function isNoveltyVoice(name: string): boolean {
  const lower = name.toLowerCase();
  return EXCLUDED_VOICE_NAMES.some((bad) => lower.includes(bad));
}

/** Cleans markdown, arrows, abbreviations, and newlines so speech reads naturally. */
export function prepareTextForSpeech(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/[*_`#>~]+/g, "")
    .replace(/\s*→\s*/g, ", then ")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/(\d+(?:\.\d+)?)\s*h\b/gi, (_, num: string) =>
      num === "1" ? "1 hour" : `${num} hours`
    )
    .replace(/\b(\d+(?:\.\d+)?)\s*\/\s*10\b/g, "$1 out of 10")
    .replace(/%/g, " percent")
    .replace(/\n+/g, ". ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Splits long passages into sentence-sized chunks so Safari/Chromium never cut off mid-reply. */
export function splitSpeechChunks(text: string, maxLen = 170): string[] {
  const cleaned = prepareTextForSpeech(text);
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (const s of sentences) {
    if (s.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      const subParts = s.split(/(?<=[,;:])\s+/).filter(Boolean);
      for (const p of subParts) {
        if (!current) current = p;
        else if (current.length + 1 + p.length <= maxLen) current += ` ${p}`;
        else {
          chunks.push(current);
          current = p;
        }
      }
      continue;
    }

    if (!current) current = s;
    else if (current.length + 1 + s.length <= maxLen) current += ` ${s}`;
    else {
      chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Filters available voices down to crisp non-novelty English voices, sorted by natural quality. */
export function rankEnglishVoices<T extends VoiceOption>(voices: ReadonlyArray<T>): T[] {
  const seen = new Set<string>();
  const scored: Array<{ voice: T; score: number }> = [];

  for (const v of voices) {
    const lang = v.lang.toLowerCase();
    const name = v.name.toLowerCase();
    if (!lang.startsWith("en") || isNoveltyVoice(name)) continue;

    // Deduplicate identical macOS entries (e.g. duplicate Rishi stubs)
    const dedupeKey = `${name}|${lang}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    let score = 10;
    if (
      name.includes("natural") ||
      name.includes("neural") ||
      name.includes("online") ||
      name.includes("enhanced") ||
      name.includes("premium") ||
      name.includes("siri")
    ) {
      score += 60;
    }
    if (name.includes("google")) score += 45;
    if (
      name.includes("samantha") ||
      name.includes("daniel") ||
      name.includes("karen") ||
      name.includes("serena") ||
      name.includes("moira") ||
      name.includes("ava") ||
      name.includes("allison") ||
      name.includes("tara")
    ) {
      score += 32;
    }
    if (lang.startsWith("en-in")) score += 10;
    else if (lang.startsWith("en-us") || lang.startsWith("en-gb")) score += 8;
    if (!v.localService && name.includes("google")) score += 6;

    scored.push({ voice: v, score });
  }

  return scored.sort((a, b) => b.score - a.score).map((s) => s.voice);
}

/** Picks the best natural voice index in the original voices array, or -1 if system default is safest. */
export function pickNaturalVoice(voices: ReadonlyArray<VoiceOption>): number {
  const ranked = rankEnglishVoices(voices);
  if (ranked.length === 0) return -1;
  const top = ranked[0];
  return voices.findIndex((v) => v.voiceURI === top.voiceURI && v.name === top.name);
}

export function getSavedVoiceUri(): string {
  try {
    return localStorage.getItem(VOICE_PREF_KEY) ?? "auto";
  } catch {
    return "auto";
  }
}

export function setSavedVoiceUri(uri: string): void {
  try {
    localStorage.setItem(VOICE_PREF_KEY, uri || "auto");
  } catch {
    // ignore storage errors
  }
}

export function getEnglishVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechOutputSupported()) return [];
  const raw = window.speechSynthesis.getVoices?.() ?? [];
  return rankEnglishVoices(raw);
}

export function stopSpeechOutput(): void {
  activeRunToken++;
  clearTimers();
  activeUtterances.clear();
  if (!isSpeechOutputSupported()) return;
  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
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

function resolveSelectedVoice(voiceUri?: string): SpeechSynthesisVoice | null {
  if (!isSpeechOutputSupported()) return null;
  const voices = window.speechSynthesis.getVoices?.() ?? [];
  if (voices.length === 0) return null;

  const pref = voiceUri ?? getSavedVoiceUri();
  if (pref && pref !== "auto") {
    const match = voices.find((v) => v.voiceURI === pref);
    if (match) return match;
  }

  // For "auto", only force an explicit voice when a neural/online/studio voice is present;
  // otherwise let macOS/iOS Safari use its verified System Voice cleanly.
  const ranked = rankEnglishVoices(voices);
  const top = ranked[0];
  if (!top) return null;
  const lower = top.name.toLowerCase();
  const isStudioVoice =
    lower.includes("google") ||
    lower.includes("natural") ||
    lower.includes("neural") ||
    lower.includes("online") ||
    lower.includes("enhanced") ||
    lower.includes("premium");

  return isStudioVoice ? top : null;
}

/**
 * Speaks prepared chunks via Web Speech cleanly.
 * Avoids calling cancel() right before speak() when idle so Safari macOS WebKit
 * never drops the new utterance, and retries once with system default voice on synthesis error.
 */
export function speakText(
  text: string,
  opts: {
    rate?: number;
    voiceURI?: string;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (reason?: string) => void;
  } = {}
): boolean {
  if (!isSpeechOutputSupported()) return false;
  const chunks = splitSpeechChunks(text);
  if (chunks.length === 0) return false;

  const synth = window.speechSynthesis;
  const runId = ++activeRunToken;
  clearTimers();
  activeUtterances.clear();

  const beginQueue = (useExplicitVoice: boolean) => {
    if (runId !== activeRunToken) return;
    if (synth.paused) {
      try {
        synth.resume();
      } catch {
        // ignore
      }
    }

    const chosenVoice = useExplicitVoice ? resolveSelectedVoice(opts.voiceURI) : null;
    let started = false;
    let chunkIdx = 0;

    // Chrome bug workaround: long utterances pause after ~15s without resume tick
    keepAliveTimer = setInterval(() => {
      if (runId !== activeRunToken || (!synth.speaking && !synth.pending)) {
        if (keepAliveTimer) {
          clearInterval(keepAliveTimer);
          keepAliveTimer = null;
        }
        return;
      }
      if (!synth.paused) {
        try {
          synth.resume();
        } catch {
          // ignore
        }
      }
    }, 10_000);

    const speakNext = () => {
      if (runId !== activeRunToken) return;
      if (chunkIdx >= chunks.length) {
        clearTimers();
        opts.onEnd?.();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[chunkIdx]);
      activeUtterances.add(utterance);
      if (chosenVoice) {
        utterance.voice = chosenVoice;
        utterance.lang = chosenVoice.lang;
      } else {
        utterance.lang = "en-US";
      }
      utterance.rate = opts.rate ?? 1;
      utterance.pitch = 1.02;

      utterance.onstart = () => {
        if (runId !== activeRunToken) return;
        if (!started) {
          started = true;
          opts.onStart?.();
        }
      };

      utterance.onend = () => {
        activeUtterances.delete(utterance);
        if (runId !== activeRunToken) return;
        chunkIdx++;
        speakNext();
      };

      utterance.onerror = (ev) => {
        activeUtterances.delete(utterance);
        if (runId !== activeRunToken) return;
        const errCode = (ev as { error?: string } | undefined)?.error ?? "";
        if (errCode === "canceled" || errCode === "interrupted") {
          clearTimers();
          return;
        }
        // If custom/auto-picked macOS voice failed, immediately retry with browser system default voice
        if (useExplicitVoice && chosenVoice && !started) {
          beginQueue(false);
          return;
        }
        clearTimers();
        opts.onError?.(errCode || "Voice synthesis failed in this browser.");
      };

      synth.speak(utterance);
    };

    speakNext();
  };

  try {
    // Only cancel when genuinely active; cancelling when idle triggers a Safari drop bug
    if (synth.speaking || synth.pending) {
      synth.cancel();
      pendingCancelTimer = setTimeout(() => {
        pendingCancelTimer = null;
        beginQueue(true);
      }, 90);
    } else {
      beginQueue(true);
    }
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
      if (code === "aborted") return;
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
