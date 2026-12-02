// components/ChronoBot.tsx – Built-in AI & Voice Assistant for website Q&A and task guidance

"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  MessageCircle,
  X,
  Send,
  Sparkles,
  RotateCcw,
  Volume2,
  VolumeX,
  Square,
  Mic,
  MicOff,
  Play,
} from "lucide-react";
import { useApp } from "@/lib/context";
import { isOpen, currentWeekHours, getWeekCapacity } from "@/lib/triage";
import type { Category } from "@/lib/types";
import {
  getEnglishVoices,
  getSavedVoiceUri,
  isSpeechInputSupported,
  isSpeechOutputSupported,
  setSavedVoiceUri,
  speakText,
  startVoiceRecognition,
  stopSpeechOutput,
} from "@/lib/speech";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const STARTER_PROMPTS = [
  "What should I do first?",
  "What does this website do?",
  "How does scoring work?",
  "How do email reminders work?",
];

const INITIAL_GREETING: ChatMessage = {
  id: "welcome",
  role: "assistant",
  text: "Hi! I'm ChronoBot, your ChronoTriage AI voice and text assistant. Tap Speak or type any question about your tasks, deadlines, or this website!",
};

export default function ChronoBot() {
  const { state, triageResults, isLoaded, today } = useApp();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([INITIAL_GREETING]);

  const [voiceMode, setVoiceMode] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [continuousLoop, setContinuousLoop] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [pendingReplayMsg, setPendingReplayMsg] = useState<ChatMessage | null>(null);
  const [voiceUri, setVoiceUri] = useState<string>("auto");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stopRecRef = useRef<(() => void) | null>(null);
  const sendMessageRef = useRef<(rawText: string) => Promise<void>>(async () => {});
  const continuousRef = useRef(false);
  const voiceModeRef = useRef(false);

  useEffect(() => {
    continuousRef.current = continuousLoop;
  }, [continuousLoop]);

  useEffect(() => {
    voiceModeRef.current = voiceMode;
  }, [voiceMode]);

  useEffect(() => {
    if (!open) {
      stopSpeechOutput();
      stopRecRef.current?.();
      stopRecRef.current = null;
      return;
    }

    const t = setTimeout(() => {
      inputRef.current?.focus();
      if (isSpeechOutputSupported()) {
        setVoices(getEnglishVoices());
        setVoiceUri(getSavedVoiceUri());
      }
    }, 40);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);

    const synth = isSpeechOutputSupported() ? window.speechSynthesis : null;
    const syncVoices = () => {
      setVoices(getEnglishVoices());
      setVoiceUri(getSavedVoiceUri());
    };
    synth?.addEventListener?.("voiceschanged", syncVoices);

    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      synth?.removeEventListener?.("voiceschanged", syncVoices);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      stopSpeechOutput();
      stopRecRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, sending]);

  const chatContext = useMemo(() => {
    if (!isLoaded || !today) return undefined;
    const openTasks = state.tasks.filter(isOpen);
    const counts: Record<Category, number> = { must: 0, later: 0, skip: 0 };
    for (const t of openTasks) {
      const cat = triageResults.get(t.id)?.category ?? "later";
      counts[cat]++;
    }
    const order: Record<Category, number> = { must: 0, later: 1, skip: 2 };
    const topTasks = [...openTasks]
      .sort((a, b) => {
        const ra = triageResults.get(a.id);
        const rb = triageResults.get(b.id);
        const ca = order[ra?.category ?? "later"];
        const cb = order[rb?.category ?? "later"];
        if (ca !== cb) return ca - cb;
        return (rb?.score ?? 0) - (ra?.score ?? 0);
      })
      .slice(0, 12)
      .map((t) => {
        const res = triageResults.get(t.id);
        return {
          title: t.title,
          course: t.course,
          hours: t.estimatedHours,
          days: res?.days ?? 0,
          importance: t.importance,
          score: res ? Math.round(res.score * 10) / 10 : undefined,
          category: res?.category ?? ("later" as Category),
          reason: res?.reason ?? "",
        };
      });

    return {
      weekHours: currentWeekHours(state.tasks, today),
      capacity: getWeekCapacity(state.settings, today),
      counts,
      tasks: topTasks,
    };
  }, [isLoaded, today, state.tasks, state.settings, triageResults]);

  const startListening = useCallback(() => {
    setVoiceError(null);
    setPendingReplayMsg(null);
    stopSpeechOutput();
    setSpeakingMsgId(null);

    const stop = startVoiceRecognition({
      onTranscript: (transcript) => {
        setInput(transcript);
        void sendMessageRef.current(transcript);
      },
      onError: (msg) => {
        setVoiceError(msg);
        setListening(false);
      },
      onEnd: () => {
        setListening(false);
        stopRecRef.current = null;
      },
    });
    if (!stop) {
      setVoiceError("Voice mic input isn't supported in this browser — type or tap Listen below.");
      return;
    }
    stopRecRef.current = stop;
    setListening(true);
  }, []);

  const speakAssistantMsg = useCallback(
    (msg: ChatMessage, selectedUri = voiceUri, allowLoopFollowUp = false) => {
      setVoiceError(null);
      setPendingReplayMsg(null);
      setSpeakingMsgId(msg.id);

      const ok = speakText(msg.text, {
        voiceURI: selectedUri,
        onEnd: () => {
          setSpeakingMsgId((cur) => (cur === msg.id ? null : cur));
          if (
            allowLoopFollowUp &&
            voiceModeRef.current &&
            continuousRef.current &&
            isSpeechInputSupported()
          ) {
            setTimeout(() => {
              if (voiceModeRef.current && continuousRef.current) {
                startListening();
              }
            }, 350);
          }
        },
        onError: () => {
          setSpeakingMsgId((cur) => (cur === msg.id ? null : cur));
          setPendingReplayMsg(msg);
          setVoiceError("Tap 'Hear reply' below to play this answer aloud.");
        },
      });
      if (!ok) {
        setSpeakingMsgId(null);
        setPendingReplayMsg(msg);
      }
    },
    [voiceUri, startListening]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || sending) return;

      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        text: trimmed,
      };
      const nextHistory = [...messages.slice(-6), userMsg].map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setSending(true);
      setPendingReplayMsg(null);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-chronotriage-client": "1" },
          body: JSON.stringify({
            message: trimmed,
            history: nextHistory.slice(0, -1),
            context: chatContext,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
        const replyText =
          data.reply ??
          data.error ??
          "Sorry, I had trouble answering that. Try asking about your Must Do tasks, scoring, or any page on the website.";
        const replyMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          text: replyText,
        };
        setMessages((prev) => [...prev, replyMsg]);
        if (autoSpeak || voiceMode) {
          speakAssistantMsg(replyMsg, voiceUri, true);
        }
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: "Couldn't reach ChronoBot right now — please try again in a moment.",
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [sending, messages, chatContext, autoSpeak, voiceMode, speakAssistantMsg, voiceUri]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const toggleSpeakMessage = (msg: ChatMessage) => {
    if (speakingMsgId === msg.id) {
      stopSpeechOutput();
      setSpeakingMsgId(null);
      return;
    }
    speakAssistantMsg(msg, voiceUri, false);
  };

  const toggleMic = () => {
    if (listening) {
      stopRecRef.current?.();
      stopRecRef.current = null;
      setListening(false);
      return;
    }
    startListening();
  };

  const toggleVoiceAssistantMode = () => {
    const next = !voiceMode;
    setVoiceMode(next);
    setVoiceError(null);
    setPendingReplayMsg(null);
    if (next) {
      setAutoSpeak(true);
      const list = getEnglishVoices();
      if (list.length > 0) setVoices(list);
      const latestAssistant = [...messages].reverse().find((m) => m.role === "assistant");
      if (latestAssistant && messages.length === 1) {
        speakAssistantMsg(latestAssistant, voiceUri, false);
      }
    } else {
      setContinuousLoop(false);
      stopRecRef.current?.();
      stopRecRef.current = null;
      setListening(false);
      stopSpeechOutput();
      setSpeakingMsgId(null);
    }
  };

  const handleVoiceSelect = (nextUri: string) => {
    setVoiceUri(nextUri);
    setSavedVoiceUri(nextUri);
    const sample =
      [...messages].reverse().find((m) => m.role === "assistant") ?? INITIAL_GREETING;
    speakAssistantMsg(sample, nextUri, false);
  };

  const speechOutSupported = open && isSpeechOutputSupported();
  const speechInSupported = open && isSpeechInputSupported();

  return (
    <>
      {/* Floating trigger button (bottom-right, unobstructed by mobile Add button on bottom-left) */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-4 right-4 z-40 btn-primary shadow-lg gap-2 px-3.5 sm:px-4 rounded-full"
          aria-label="Open ChronoBot AI website & voice assistant"
        >
          <MessageCircle size={18} aria-hidden="true" />
          <span className="hidden sm:inline text-sm">Ask ChronoBot</span>
          <span className="sm:hidden text-sm">Chat</span>
        </button>
      )}

      {/* Chat & Voice Assistant drawer */}
      {open && (
        <section
          role="dialog"
          aria-label="ChronoBot AI assistant"
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[400px] max-h-[78vh] card shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)] bg-[var(--surface)] gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-full bg-[var(--primary)]/12 text-[var(--primary)] flex items-center justify-center shrink-0">
                <Sparkles size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[var(--text)] leading-tight truncate">
                  ChronoBot AI
                </h2>
                <p className="text-[11px] text-[var(--muted)] truncate">
                  {voiceMode ? "Voice Assistant active" : "Chat & voice guide"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {(speechOutSupported || speechInSupported) && (
                <button
                  type="button"
                  onClick={toggleVoiceAssistantMode}
                  aria-pressed={voiceMode}
                  aria-label={voiceMode ? "Exit Voice Assistant mode" : "Open Voice Assistant mode"}
                  className={`text-xs font-medium px-2.5 min-h-[32px] rounded-full border inline-flex items-center gap-1 focus-ring ${
                    voiceMode
                      ? "bg-[var(--primary)] text-[var(--primary-fg)] border-[var(--primary)]"
                      : "border-[var(--border)] text-[var(--text)] hover:border-[var(--primary)]"
                  }`}
                >
                  <Mic size={13} aria-hidden="true" />
                  <span>Voice</span>
                </button>
              )}
              {speechOutSupported && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoSpeak;
                    setAutoSpeak(next);
                    if (!next) {
                      stopSpeechOutput();
                      setSpeakingMsgId(null);
                    }
                  }}
                  aria-label={autoSpeak ? "Turn off auto-speak replies" : "Read replies aloud automatically"}
                  title={autoSpeak ? "Auto-speak ON" : "Read replies aloud"}
                  aria-pressed={autoSpeak}
                  className={`focus-ring rounded-lg min-w-[34px] min-h-[34px] flex items-center justify-center ${
                    autoSpeak
                      ? "text-[var(--primary)] bg-[var(--primary)]/12"
                      : "text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {autoSpeak ? (
                    <Volume2 size={15} aria-hidden="true" />
                  ) : (
                    <VolumeX size={15} aria-hidden="true" />
                  )}
                </button>
              )}
              {messages.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    stopSpeechOutput();
                    setSpeakingMsgId(null);
                    setPendingReplayMsg(null);
                    setMessages([INITIAL_GREETING]);
                  }}
                  aria-label="Reset conversation"
                  title="New conversation"
                  className="text-[var(--muted)] hover:text-[var(--text)] focus-ring rounded-lg min-w-[34px] min-h-[34px] flex items-center justify-center"
                >
                  <RotateCcw size={14} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close ChronoBot"
                className="text-[var(--muted)] hover:text-[var(--text)] focus-ring rounded-lg min-w-[34px] min-h-[34px] flex items-center justify-center"
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Interactive Voice Assistant Dock */}
          {voiceMode && (
            <div className="px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--primary)]/6 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      listening
                        ? "bg-[var(--must)] animate-pulse"
                        : speakingMsgId
                        ? "bg-[var(--skip)] animate-pulse"
                        : sending
                        ? "bg-[var(--later)] animate-pulse"
                        : "bg-[var(--primary)]"
                    }`}
                  />
                  <span className="text-xs font-semibold text-[var(--text)] truncate">
                    {listening
                      ? "Listening… speak your question"
                      : sending
                      ? "Thinking…"
                      : speakingMsgId
                      ? "Speaking answer…"
                      : "Voice Assistant ready"}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {speakingMsgId && (
                    <button
                      type="button"
                      onClick={() => {
                        stopSpeechOutput();
                        setSpeakingMsgId(null);
                      }}
                      className="text-xs px-2.5 min-h-[30px] rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] inline-flex items-center gap-1 focus-ring"
                    >
                      <Square size={10} aria-hidden="true" />
                      Stop
                    </button>
                  )}
                  {pendingReplayMsg && !speakingMsgId && (
                    <button
                      type="button"
                      onClick={() => speakAssistantMsg(pendingReplayMsg, voiceUri, false)}
                      className="text-xs px-2.5 min-h-[30px] rounded-full bg-[var(--primary)] text-[var(--primary-fg)] inline-flex items-center gap-1 focus-ring"
                    >
                      <Play size={11} aria-hidden="true" />
                      Hear reply
                    </button>
                  )}
                  {speechInSupported && (
                    <button
                      type="button"
                      onClick={toggleMic}
                      disabled={sending}
                      className={`text-xs font-medium px-3 min-h-[32px] rounded-full inline-flex items-center gap-1.5 focus-ring ${
                        listening
                          ? "bg-[var(--must)] text-white"
                          : "bg-[var(--primary)] text-[var(--primary-fg)]"
                      }`}
                    >
                      {listening ? (
                        <>
                          <MicOff size={13} aria-hidden="true" />
                          Stop mic
                        </>
                      ) : (
                        <>
                          <Mic size={13} aria-hidden="true" />
                          Tap to speak
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
                {voices.length > 0 && (
                  <select
                    aria-label="Assistant voice"
                    value={voiceUri}
                    onChange={(e) => handleVoiceSelect(e.target.value)}
                    className="text-[11px] px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] max-w-[180px]"
                  >
                    <option value="auto">Auto (Best / System)</option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                )}
                {speechInSupported && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={continuousLoop}
                      onChange={(e) => setContinuousLoop(e.target.checked)}
                      className="accent-[var(--primary)]"
                    />
                    <span>Hands-free loop</span>
                  </label>
                )}
              </div>
            </div>
          )}

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[var(--bg)] min-h-[220px]"
          >
            {messages.map((m) => (
              <div
                key={m.id}
                className={
                  m.role === "user" ? "flex justify-end" : "flex flex-col items-start gap-1"
                }
              >
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2 text-sm bg-[var(--primary)] text-[var(--primary-fg)] whitespace-pre-line"
                      : "max-w-[90%] rounded-2xl rounded-bl-sm px-3.5 py-2 text-sm bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] whitespace-pre-line"
                  }
                >
                  {m.text}
                </div>
                {m.role === "assistant" && speechOutSupported && (
                  <button
                    type="button"
                    onClick={() => toggleSpeakMessage(m)}
                    aria-label={speakingMsgId === m.id ? "Stop speaking reply" : "Listen to reply"}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)] hover:text-[var(--primary)] px-1 focus-ring rounded"
                  >
                    {speakingMsgId === m.id ? (
                      <>
                        <Square size={10} aria-hidden="true" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Volume2 size={11} aria-hidden="true" />
                        Listen
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm px-3.5 py-2 text-xs text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)]">
                  Thinking…
                </div>
              </div>
            )}

            {/* Starter prompts on fresh chat */}
            {messages.length === 1 && !sending && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => sendMessage(p)}
                    className="text-xs px-2.5 py-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors text-left focus-ring"
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Input bar */}
          <div className="border-t border-[var(--border)] bg-[var(--surface)]">
            {voiceError && (
              <p role="alert" className="px-3 pt-2 text-[11px] text-[var(--must)]">
                {voiceError}
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="p-2.5 flex items-center gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={listening ? "Listening… speak now" : "Ask or tap Mic to speak…"}
                maxLength={600}
                aria-label="Message ChronoBot"
                className="input flex-1 text-sm min-h-[40px]"
              />
              {speechInSupported && (
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={sending}
                  aria-label={listening ? "Stop voice input" : "Speak your question"}
                  title={listening ? "Stop listening" : "Speak question"}
                  className={`min-h-[40px] px-2.5 rounded-lg border shrink-0 focus-ring flex items-center justify-center ${
                    listening
                      ? "border-[var(--must)] bg-[var(--must-bg)] text-[var(--must)]"
                      : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]"
                  }`}
                >
                  {listening ? (
                    <MicOff size={16} aria-hidden="true" />
                  ) : (
                    <Mic size={16} aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="submit"
                disabled={!input.trim() || sending}
                aria-label="Send message"
                className="btn-primary min-h-[40px] px-3 shrink-0"
              >
                <Send size={16} aria-hidden="true" />
              </button>
            </form>
          </div>
        </section>
      )}
    </>
  );
}
