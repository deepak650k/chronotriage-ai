// components/BriefingPlayer.tsx – Spoken daily briefing player with ElevenLabs cache + free browser speech fallback

"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { Volume2, Square, Loader2 } from "lucide-react";
import type { Settings, Task, TriageResult } from "@/lib/types";
import { currentWeekHours, getWeekCapacity } from "@/lib/triage";
import { buildBriefingScript, type BriefingPayload } from "@/lib/briefingScript";

interface Props {
  settings: Settings;
  tasks: Task[];
  results: Map<string, TriageResult>;
  today?: Date;
}

export default function BriefingPlayer({ settings, tasks, results, today }: Props) {
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceMode, setVoiceMode] = useState<"audio" | "browser" | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);

  const cacheRef = useRef<{ key: string; url: string } | null>(null);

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
    };
  }, [tasks, results, settings, today]);

  const stateKey = useMemo(() => JSON.stringify(payload), [payload]);
  const transcript = useMemo(() => buildBriefingScript(payload), [payload]);

  useEffect(() => {
    return () => {
      if (cacheRef.current?.url) {
        URL.revokeObjectURL(cacheRef.current.url);
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  const speakWithBrowser = (): boolean => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return false;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(transcript);
      utterance.rate = 1;
      utterance.pitch = 1;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      setVoiceMode("browser");
      setSpeaking(true);
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      setSpeaking(false);
      return false;
    }
  };

  const handlePlay = async () => {
    if (speaking) {
      stopSpeaking();
      return;
    }

    setShowTranscript(true);
    setStatusMsg(null);

    // Return cached audio for identical task state without extra API requests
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
        if (!speakWithBrowser()) {
          setStatusMsg("Voice playback isn't supported in this browser — read your briefing below.");
        }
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
      if (!speakWithBrowser()) {
        setStatusMsg("Voice playback isn't supported in this browser — read your briefing below.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      <button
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
          {voiceMode === "browser" && (
            <p className="text-[11px] font-medium text-[var(--primary)]">
              {speaking ? "Speaking using free browser voice…" : "Played using free browser voice"}
            </p>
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
