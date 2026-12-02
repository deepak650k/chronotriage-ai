// components/BriefingPlayer.tsx – Spoken daily briefing player (Safari-safe browser voice + selector + optional ElevenLabs)

"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { Volume2, Square, Pause, Play, Loader2 } from "lucide-react";
import type { Settings, Task, TriageResult } from "@/lib/types";
import { currentWeekHours, getWeekCapacity } from "@/lib/triage";
import { buildBriefingScript, type BriefingPayload } from "@/lib/briefingScript";
import { greeting } from "@/lib/utils";
import {
  getEnglishVoices,
  getSavedVoiceUri,
  isSpeechOutputSupported,
  pauseSpeechOutput,
  resumeSpeechOutput,
  setSavedVoiceUri,
  speakText,
  stopSpeechOutput,
} from "@/lib/speech";

interface Props {
  settings: Settings;
  tasks: Task[];
  results: Map<string, TriageResult>;
  today?: Date;
  firstName?: string;
}

const SPEED_OPTIONS = [0.9, 1, 1.15, 1.3] as const;

export default function BriefingPlayer({
  settings,
  tasks,
  results,
  today,
  firstName,
}: Props) {
  const [provider, setProvider] = useState<"browser" | "elevenlabs">("browser");
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [completedOnce, setCompletedOnce] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [voiceUri, setVoiceUri] = useState<string>("auto");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceMode, setVoiceMode] = useState<"audio" | "browser" | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);

  const cacheRef = useRef<{ key: string; url: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/briefing", { method: "GET" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { provider?: string } | null) => {
        if (active && data?.provider === "elevenlabs") {
          setProvider("elevenlabs");
        }
      })
      .catch(() => {
        // stay cleanly on free browser voice
      });

    if (isSpeechOutputSupported()) {
      const synth = window.speechSynthesis;
      const syncVoices = () => {
        if (!active) return;
        setVoices(getEnglishVoices());
        setVoiceUri(getSavedVoiceUri());
      };
      // Read asynchronously after mount frame to load voices cleanly without effect-sync lint warning
      const initTimer = setTimeout(syncVoices, 0);
      synth.addEventListener?.("voiceschanged", syncVoices);
      return () => {
        active = false;
        clearTimeout(initTimer);
        synth.removeEventListener?.("voiceschanged", syncVoices);
        if (cacheRef.current?.url) {
          URL.revokeObjectURL(cacheRef.current.url);
        }
        stopSpeechOutput();
      };
    }

    return () => {
      active = false;
      if (cacheRef.current?.url) {
        URL.revokeObjectURL(cacheRef.current.url);
      }
      stopSpeechOutput();
    };
  }, []);

  const payload: BriefingPayload = useMemo(() => {
    const mustDoTitles = tasks
      .filter((t) => results.get(t.id)?.category === "must")
      .slice(0, 5)
      .map((t) => t.title);
    const skipTask = tasks.find((t) => results.get(t.id)?.category === "skip");
    const refDate = today ?? new Date();
    const weekHours = currentWeekHours(tasks, refDate);
    const weekCapacity = getWeekCapacity(settings, refDate);
    const loadRatio =
      weekCapacity > 0
        ? Math.min(weekHours / weekCapacity, 10)
        : 0;
    return {
      mustDoTitles,
      loadRatio,
      skipTitle: skipTask?.title,
      firstName,
      greetingWord: greeting(refDate),
    };
  }, [tasks, results, settings, today, firstName]);

  const stateKey = useMemo(() => JSON.stringify(payload), [payload]);
  const transcript = useMemo(() => buildBriefingScript(payload), [payload]);

  const stopSpeaking = () => {
    stopSpeechOutput();
    setSpeaking(false);
    setPaused(false);
  };

  const startBrowserSpeech = (rate = speed, selectedUri = voiceUri): boolean => {
    // Refresh voice list right on user gesture if Safari hadn't populated earlier
    const latestVoices = getEnglishVoices();
    if (latestVoices.length > 0 && voices.length === 0) {
      setVoices(latestVoices);
    }

    setVoiceMode("browser");
    setStatusMsg(null);
    setPaused(false);
    setCompletedOnce(false);
    setSpeaking(true);

    const started = speakText(transcript, {
      rate,
      voiceURI: selectedUri,
      onStart: () => {
        setSpeaking(true);
        setPaused(false);
        setStatusMsg(null);
      },
      onEnd: () => {
        setSpeaking(false);
        setPaused(false);
        setCompletedOnce(true);
      },
      onError: () => {
        setSpeaking(false);
        setPaused(false);
        setCompletedOnce(false);
        setStatusMsg(
          "Your browser blocked speech audio — try picking another voice below (e.g. Samantha) or check Mac System Settings → Accessibility → Spoken Content."
        );
      },
    });
    if (!started) {
      setSpeaking(false);
      setCompletedOnce(false);
      setStatusMsg("Voice playback isn't supported in this browser — read your briefing below.");
    }
    return started;
  };

  const handlePlay = async () => {
    if (speaking) {
      stopSpeaking();
      return;
    }

    setShowTranscript(true);
    setStatusMsg(null);

    if (provider === "browser") {
      startBrowserSpeech(speed, voiceUri);
      return;
    }

    if (cacheRef.current && cacheRef.current.key === stateKey) {
      setVoiceMode("audio");
      setAudioUrl(cacheRef.current.url);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/briefing", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-chronotriage-client": "1" },
        body: stateKey,
      });

      if (!res.ok) {
        startBrowserSpeech(speed, voiceUri);
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (cacheRef.current?.url) {
        URL.revokeObjectURL(cacheRef.current.url);
      }
      cacheRef.current = { key: stateKey, url };
      setVoiceMode("audio");
      setAudioUrl(url);
    } catch {
      startBrowserSpeech(speed, voiceUri);
    } finally {
      setLoading(false);
    }
  };

  const togglePause = () => {
    if (!speaking) return;
    if (paused) {
      if (resumeSpeechOutput()) setPaused(false);
    } else if (pauseSpeechOutput()) {
      setPaused(true);
    }
  };

  const changeSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (speaking && voiceMode === "browser") {
      startBrowserSpeech(nextSpeed, voiceUri);
    }
  };

  const handleVoiceChange = (nextUri: string) => {
    setVoiceUri(nextUri);
    setSavedVoiceUri(nextUri);
    if (voiceMode === "browser") {
      startBrowserSpeech(speed, nextUri);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handlePlay}
        disabled={!settings.voiceEnabled || loading}
        className="btn-secondary gap-2 text-sm min-w-[190px]"
        aria-label={speaking ? "Stop voice briefing" : "Play today's briefing"}
      >
        {loading ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : speaking ? (
          <Square size={14} aria-hidden="true" className="text-[var(--primary)]" />
        ) : (
          <Volume2 size={16} aria-hidden="true" />
        )}
        {loading
          ? "Preparing briefing…"
          : speaking
          ? "Stop briefing"
          : "Play today's briefing"}
      </button>

      {showTranscript && (
        <div className="card p-3 space-y-2.5 max-w-xl">
          {voiceMode === "browser" && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-[var(--primary)]">
                {speaking
                  ? paused
                    ? "Paused (browser voice)"
                    : "Speaking…"
                  : completedOnce
                  ? "Finished · click Play to hear again"
                  : statusMsg
                  ? "Voice unavailable"
                  : "Ready"}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {speaking && (
                  <button
                    type="button"
                    onClick={togglePause}
                    className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border border-[var(--border)] hover:bg-[var(--bg)] text-[var(--text)]"
                  >
                    {paused ? <Play size={11} aria-hidden="true" /> : <Pause size={11} aria-hidden="true" />}
                    {paused ? "Resume" : "Pause"}
                  </button>
                )}
                {voices.length > 0 && (
                  <select
                    aria-label="Choose voice"
                    value={voiceUri}
                    onChange={(e) => handleVoiceChange(e.target.value)}
                    className="text-[11px] px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] max-w-[155px]"
                  >
                    <option value="auto">Auto (Best / System)</option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                )}
                <div className="inline-flex items-center gap-0.5 border border-[var(--border)] rounded px-1 py-0.5">
                  {SPEED_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => changeSpeed(opt)}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                        speed === opt
                          ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                          : "text-[var(--muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {opt}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {statusMsg && (
            <p className="text-xs font-medium text-[var(--later)]" role="status">
              {statusMsg}
            </p>
          )}
          {audioUrl && voiceMode === "audio" && (
            <audio controls autoPlay src={audioUrl} className="w-full h-10">
              Your browser does not support the audio element.
            </audio>
          )}
          <p className="text-xs text-[var(--muted)]">
            <strong className="text-[var(--text)]">Transcript:</strong> {transcript}
          </p>
        </div>
      )}
    </div>
  );
}
