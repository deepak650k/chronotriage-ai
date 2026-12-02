// components/BriefingPlayer.tsx – Spoken daily briefing player (synchronous free browser voice + optional ElevenLabs audio)

"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { Volume2, Square, Pause, Play, Loader2 } from "lucide-react";
import type { Settings, Task, TriageResult } from "@/lib/types";
import { currentWeekHours, getWeekCapacity } from "@/lib/triage";
import { buildBriefingScript, type BriefingPayload } from "@/lib/briefingScript";
import { greeting } from "@/lib/utils";
import {
  isSpeechOutputSupported,
  pauseSpeechOutput,
  resumeSpeechOutput,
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
  const [speed, setSpeed] = useState<number>(1);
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

    // Warm voice list early on Chromium/Safari
    if (isSpeechOutputSupported()) {
      window.speechSynthesis.getVoices?.();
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

  const startBrowserSpeech = (rate = speed): boolean => {
    setVoiceMode("browser");
    setPaused(false);
    setSpeaking(true);
    const started = speakText(transcript, {
      rate,
      onStart: () => {
        setSpeaking(true);
        setPaused(false);
      },
      onEnd: () => {
        setSpeaking(false);
        setPaused(false);
      },
      onError: () => {
        setSpeaking(false);
        setPaused(false);
      },
    });
    if (!started) {
      setSpeaking(false);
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

    // Run free browser speech SYNCHRONOUSLY inside click so Safari preserves user activation
    if (provider === "browser") {
      startBrowserSpeech(speed);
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
        startBrowserSpeech(speed);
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
      startBrowserSpeech(speed);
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
      startBrowserSpeech(nextSpeed);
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
        <div className="card p-3 space-y-2 max-w-xl">
          {voiceMode === "browser" && !statusMsg && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-[var(--primary)]">
                {speaking
                  ? paused
                    ? "Paused (browser voice)"
                    : "Speaking using free browser voice…"
                  : "Finished · click Play to hear again"}
              </p>
              <div className="flex items-center gap-1.5">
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
