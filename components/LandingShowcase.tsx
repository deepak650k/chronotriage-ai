// components/LandingShowcase.tsx – Interactive Hero Triage Simulator & Product Feature Tour.
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Cloud,
  Download,
  Flame,
  ListChecks,
  Mail,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Timer,
  Volume2,
} from "lucide-react";
import CategoryBadge from "./CategoryBadge";
import LoadMeter from "./LoadMeter";
import { LANDING_PRESETS, runLandingSimulation } from "@/lib/landingDemo";
import type { Category } from "@/lib/types";
import { cn } from "@/lib/utils";

const BORDER_BY_CATEGORY: Record<Category, string> = {
  must: "border-l-[var(--must)]",
  later: "border-l-[var(--later)]",
  skip: "border-l-[var(--skip)]",
};

export function HeroTriageSimulator() {
  const [capacity, setCapacity] = useState<number>(14);
  const [extraUrgentLab, setExtraUrgentLab] = useState<boolean>(false);

  const sim = useMemo(
    () => runLandingSimulation(capacity, extraUrgentLab),
    [capacity, extraUrgentLab]
  );

  const activePreset = LANDING_PRESETS.find((p) => p.capacityHours === capacity);

  return (
    <div
      className="card p-5 space-y-4 bg-[var(--surface)] shadow-sm"
      aria-label="Interactive triage simulator"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[var(--primary)]/10 text-[var(--primary)]">
            <SlidersHorizontal size={11} aria-hidden="true" />
            Live Triage Simulator
          </span>
          <span className="text-xs text-[var(--muted)]">
            Drag slider or pick a week
          </span>
        </div>

        <button
          type="button"
          onClick={() => setExtraUrgentLab((v) => !v)}
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors",
            extraUrgentLab
              ? "bg-[var(--must-bg)] text-[var(--must)] border-[var(--must)]/40"
              : "bg-[var(--surface)] text-[var(--text)] border-[var(--border)] hover:border-[var(--primary)]"
          )}
        >
          {extraUrgentLab ? (
            <>
              <RotateCcw size={11} aria-hidden="true" /> Remove surprise lab
            </>
          ) : (
            <>
              <Plus size={11} aria-hidden="true" /> +4h urgent lab
            </>
          )}
        </button>
      </div>

      {/* Interactive capacity slider & quick week presets */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)]/60 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <label
            htmlFor="hero-capacity-slider"
            className="font-medium text-[var(--text)]"
          >
            Your weekly study capacity
          </label>
          <span className="font-bold text-sm text-[var(--primary)] tabular-nums">
            {capacity} h / week
          </span>
        </div>

        <input
          id="hero-capacity-slider"
          type="range"
          min={8}
          max={26}
          step={1}
          value={capacity}
          onChange={(e) => setCapacity(Number(e.target.value))}
          className="w-full accent-[var(--primary)] cursor-pointer"
        />

        <div className="flex flex-wrap gap-1.5">
          {LANDING_PRESETS.map((preset) => {
            const active = preset.capacityHours === capacity;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setCapacity(preset.capacityHours)}
                className={cn(
                  "px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors",
                  active
                    ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                    : "bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--text)]"
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {activePreset && (
          <p className="text-[11px] text-[var(--muted)]">{activePreset.note}</p>
        )}
      </div>

      <LoadMeter hours={sim.totalHours} capacity={sim.capacityHours} />

      {/* Triage counts summary */}
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-lg border border-[var(--border)] py-1.5 px-2 bg-[var(--must-bg)]/40">
          <span className="font-bold text-[var(--must)] tabular-nums">
            {sim.mustCount}
          </span>{" "}
          <span className="text-[var(--muted)]">Must Do</span>
        </div>
        <div className="rounded-lg border border-[var(--border)] py-1.5 px-2 bg-[var(--later-bg)]/40">
          <span className="font-bold text-[var(--later)] tabular-nums">
            {sim.laterCount}
          </span>{" "}
          <span className="text-[var(--muted)]">Later</span>
        </div>
        <div className="rounded-lg border border-[var(--border)] py-1.5 px-2 bg-[var(--skip-bg)]/40">
          <span className="font-bold text-[var(--skip)] tabular-nums">
            {sim.skipCount}
          </span>{" "}
          <span className="text-[var(--muted)]">Safe to Skip</span>
        </div>
      </div>

      {/* Live task triage output cards */}
      <div className="space-y-2.5">
        {sim.items.map(({ task, result }) => (
          <div
            key={task.id}
            className={cn(
              "card border-l-4 p-3 space-y-1 transition-all duration-200",
              BORDER_BY_CATEGORY[result.category]
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <CategoryBadge category={result.category} size="sm" />
              <span className="text-[11px] text-[var(--muted)] tabular-nums">
                Score {result.score.toFixed(1)} · {task.estimatedHours} h
              </span>
            </div>
            <p className="font-semibold text-sm text-[var(--text)]">
              {task.title}{" "}
              <span className="font-normal text-xs text-[var(--muted)]">
                ({task.course})
              </span>
            </p>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              {result.reason}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

type FeatureTabId = "voice" | "focus" | "forecast" | "sync";

interface FeatureTabMeta {
  id: FeatureTabId;
  label: string;
  Icon: typeof Mic;
  badge: string;
  title: string;
  description: string;
}

const FEATURE_TABS: readonly FeatureTabMeta[] = [
  {
    id: "voice",
    label: "ChronoBot & Voice",
    Icon: Mic,
    badge: "Voice Assistant",
    title: "Ask ChronoBot or listen to a 20-second morning briefing",
    description:
      "Hands-free voice assistant reads your top Must Do deadlines aloud and explains why tasks ranked where they did — works directly in the browser for $0.",
  },
  {
    id: "focus",
    label: "Focus & Streak",
    Icon: Timer,
    badge: "Daily Retention",
    title: "One-click 25m / 50m Focus Timer that logs study hours automatically",
    description:
      "Start a Pomodoro session straight from any Must Do task card. Completed sessions update today's study meter and build your daily study streak.",
  },
  {
    id: "forecast",
    label: "Forecast & Import",
    Icon: CalendarDays,
    badge: "4-Week Radar",
    title: "Spot crunch weeks early, paste syllabi in bulk, export to .ics",
    description:
      "Visualise four weeks of upcoming workload at a glance, paste an entire semester schedule in one go, or sync all deadlines to Google & Apple Calendar.",
  },
  {
    id: "sync",
    label: "Cloud, PWA & Digest",
    Icon: Cloud,
    badge: "Anywhere Access",
    title: "Install like an app, sync across devices, wake up to your 8 AM plan",
    description:
      "Add ChronoTriage to your phone or desktop home screen, sync tasks securely via Supabase Postgres with Row Level Security, and get daily morning email digests.",
  },
];

const VOICE_PROMPTS = [
  {
    q: "What should I tackle first today?",
    a: "Start with Maths assignment 4 (score 36.0, due in 2 days, 4 hours). Your week is 16 of 14 hours, so I recommend keeping Club poster design in Safe to Skip.",
  },
  {
    q: "Do I have time for Physics lab later?",
    a: "Yes — Physics lab report (6 hours) is due in 5 days. Split it into two 3-hour blocks later this week after Maths and Database quiz prep.",
  },
] as const;

const SAMPLE_FORECAST_WEEKS = [
  { label: "This week", hours: 16, capacity: 20, status: "comfortable" },
  { label: "Next week", hours: 19, capacity: 20, status: "busy" },
  { label: "Finals wk", hours: 26, capacity: 20, status: "crunch" },
  { label: "Post-exam", hours: 9, capacity: 20, status: "comfortable" },
] as const;

export function InteractiveFeatureTour() {
  const [activeTab, setActiveTab] = useState<FeatureTabId>("voice");
  const [selectedPromptIdx, setSelectedPromptIdx] = useState<number>(0);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [focusPreset, setFocusPreset] = useState<25 | 50>(25);
  const [loggedPreviewHours, setLoggedPreviewHours] = useState<number>(1.5);
  const [streakDays, setStreakDays] = useState<number>(5);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const currentTab = FEATURE_TABS.find((t) => t.id === activeTab) ?? FEATURE_TABS[0];
  const currentVoicePrompt = VOICE_PROMPTS[selectedPromptIdx];

  const handleToggleVoicePreview = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setIsSpeaking((prev) => !prev);
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(currentVoicePrompt.a);
    utterance.rate = 1.02;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleLogFocusPreview = () => {
    const increment = focusPreset === 25 ? 0.5 : 1.0;
    setLoggedPreviewHours((prev) => Math.min(6, Math.round((prev + increment) * 10) / 10));
    setStreakDays((prev) => (prev === 5 ? 6 : prev));
  };

  return (
    <section className="space-y-6" aria-label="Interactive product tour">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
            <Sparkles size={13} aria-hidden="true" /> Everything included · Free forever
          </span>
          <h2 className="text-2xl font-bold text-[var(--text)]">
            Explore what happens inside your planner
          </h2>
        </div>
        <Link href="/app" className="text-sm font-medium text-[var(--primary)] hover:underline inline-flex items-center gap-1">
          Open full workspace <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {/* Tab selector pills */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2" role="tablist" aria-label="Planner feature tabs">
        {FEATURE_TABS.map(({ id, label, Icon }) => {
          const active = id === activeTab;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={cn(
                "flex items-center justify-center sm:justify-start gap-2 rounded-xl border px-3.5 py-3 text-sm font-medium transition-all text-left",
                active
                  ? "bg-[var(--primary)] text-white border-[var(--primary)] shadow-sm"
                  : "bg-[var(--surface)] text-[var(--text)] border-[var(--border)] hover:border-[var(--primary)]/50"
              )}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Active tab stage */}
      <div className="card p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center bg-[var(--surface)]">
        <div className="lg:col-span-5 space-y-4">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--primary)]/10 text-[var(--primary)]">
            <currentTab.Icon size={12} aria-hidden="true" />
            {currentTab.badge}
          </span>
          <h3 className="text-xl font-bold text-[var(--text)] leading-snug">
            {currentTab.title}
          </h3>
          <p className="text-sm text-[var(--muted)] leading-relaxed">
            {currentTab.description}
          </p>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 md:p-5">
          {activeTab === "voice" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {VOICE_PROMPTS.map((item, idx) => (
                  <button
                    key={item.q}
                    type="button"
                    onClick={() => {
                      setSelectedPromptIdx(idx);
                      if (typeof window !== "undefined" && "speechSynthesis" in window) {
                        window.speechSynthesis.cancel();
                      }
                      setIsSpeaking(false);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                      selectedPromptIdx === idx
                        ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                        : "bg-[var(--surface)] text-[var(--text)] border-[var(--border)] hover:border-[var(--primary)]"
                    )}
                  >
                    &ldquo;{item.q}&rdquo;
                  </button>
                ))}
              </div>

              <div className="card p-4 space-y-3 bg-[var(--surface)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)]">
                    <Volume2 size={14} aria-hidden="true" />
                    ChronoBot Voice Briefing
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleVoicePreview}
                    className="btn-secondary !py-1.5 !px-3 text-xs gap-1.5"
                  >
                    {isSpeaking ? (
                      <>
                        <Pause size={13} aria-hidden="true" /> Stop preview
                      </>
                    ) : (
                      <>
                        <Play size={13} aria-hidden="true" /> Hear sample reply
                      </>
                    )}
                  </button>
                </div>
                <p className="text-sm text-[var(--text)] leading-relaxed">
                  &ldquo;{currentVoicePrompt.a}&rdquo;
                </p>
              </div>
            </div>
          )}

          {activeTab === "focus" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFocusPreset(25)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
                      focusPreset === 25
                        ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                        : "bg-[var(--surface)] text-[var(--text)] border-[var(--border)]"
                    )}
                  >
                    25m Pomodoro
                  </button>
                  <button
                    type="button"
                    onClick={() => setFocusPreset(50)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
                      focusPreset === 50
                        ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                        : "bg-[var(--surface)] text-[var(--text)] border-[var(--border)]"
                    )}
                  >
                    50m Deep Work
                  </button>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold bg-[var(--must-bg)] text-[var(--must)]">
                  <Flame size={12} aria-hidden="true" /> {streakDays}-day streak
                </span>
              </div>

              <div className="card p-4 space-y-3 bg-[var(--surface)]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text)]">
                    Today&apos;s study progress
                  </span>
                  <span className="text-[var(--muted)] tabular-nums">
                    {loggedPreviewHours} / 3.0 h target
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--border)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((loggedPreviewHours / 3) * 100))}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-[var(--muted)]">
                    Active task: <strong className="text-[var(--text)]">Maths assignment 4</strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleLogFocusPreview}
                    className="btn-primary !py-1.5 !px-3 text-xs gap-1.5"
                  >
                    <CheckCircle2 size={13} aria-hidden="true" />
                    Simulate +{focusPreset === 25 ? "0.5h" : "1.0h"} session
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "forecast" && (
            <div className="space-y-4">
              <div className="card p-4 space-y-3 bg-[var(--surface)]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text)]">
                    4-Week Workload Radar
                  </span>
                  <span className="text-[var(--must)] font-medium">
                    1 crunch week detected
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-3 items-end h-28 pt-2">
                  {SAMPLE_FORECAST_WEEKS.map((wk) => {
                    const heightPct = Math.min(100, Math.round((wk.hours / 28) * 100));
                    const barColor =
                      wk.status === "crunch"
                        ? "bg-[var(--must)]"
                        : wk.status === "busy"
                        ? "bg-[var(--later)]"
                        : "bg-[var(--skip)]";
                    return (
                      <div key={wk.label} className="flex flex-col items-center gap-1.5 h-full justify-end">
                        <span className="text-[11px] font-semibold text-[var(--text)] tabular-nums">
                          {wk.hours}h
                        </span>
                        <div className="w-full max-w-[44px] h-16 rounded-md bg-[var(--border)]/50 flex items-end overflow-hidden">
                          <div
                            className={`w-full rounded-t-md ${barColor}`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-[var(--muted)]">{wk.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="card p-3 flex items-center gap-2.5 bg-[var(--surface)]">
                  <Download size={16} className="text-[var(--primary)] shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-[var(--text)]">One-click .ics Export</p>
                    <p className="text-[var(--muted)]">Sync to Google &amp; Apple Calendar</p>
                  </div>
                </div>
                <div className="card p-3 flex items-center gap-2.5 bg-[var(--surface)]">
                  <ListChecks size={16} className="text-[var(--primary)] shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold text-[var(--text)]">Bulk Syllabus Paste</p>
                    <p className="text-[var(--muted)]">Turn course dates into tasks in seconds</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "sync" && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="card p-3.5 space-y-2 bg-[var(--surface)]">
                <Cloud size={18} className="text-[var(--primary)]" aria-hidden="true" />
                <p className="font-semibold text-[var(--text)]">Supabase Cloud Sync</p>
                <p className="text-[var(--muted)] leading-relaxed">
                  Sign in to sync tasks &amp; study hours across phone and laptop with strict Row Level Security.
                </p>
              </div>
              <div className="card p-3.5 space-y-2 bg-[var(--surface)]">
                <Smartphone size={18} className="text-[var(--primary)]" aria-hidden="true" />
                <p className="font-semibold text-[var(--text)]">Installable PWA</p>
                <p className="text-[var(--muted)] leading-relaxed">
                  Add to your phone or desktop home screen with offline shell caching and instant launch.
                </p>
              </div>
              <div className="card p-3.5 space-y-2 bg-[var(--surface)]">
                <Mail size={18} className="text-[var(--primary)]" aria-hidden="true" />
                <p className="font-semibold text-[var(--text)]">Daily Morning Digest</p>
                <p className="text-[var(--muted)] leading-relaxed">
                  Opt in once to receive your Must Do priorities and workload score every morning at 8 AM IST.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
