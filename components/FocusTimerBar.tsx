// components/FocusTimerBar.tsx – Persistent floating Focus / Pomodoro widget

"use client";

import { Play, Pause, Check, X, Timer, Plus } from "lucide-react";
import { useFocusTimer } from "@/lib/focusContext";
import { formatTimerClock } from "@/lib/focus";

export default function FocusTimerBar() {
  const {
    activeTaskTitle,
    status,
    remainingSeconds,
    totalSeconds,
    elapsedSeconds,
    pauseFocus,
    resumeFocus,
    extendFocus,
    finishAndLog,
    cancelFocus,
  } = useFocusTimer();

  if (status === "idle" || !activeTaskTitle) return null;

  const progressPct =
    totalSeconds > 0
      ? Math.min(100, Math.round((elapsedSeconds / totalSeconds) * 100))
      : 0;
  const canLogEarly = elapsedSeconds >= 60;

  return (
    <aside
      aria-label="Active focus timer"
      className="fixed bottom-20 left-4 right-4 sm:bottom-4 sm:right-auto sm:w-[330px] z-40 rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden"
    >
      {/* Top thin progress track */}
      <div className="h-1 bg-[var(--border)]">
        <div
          className="h-full bg-[var(--primary)] transition-all duration-500"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--primary)]">
              <Timer size={13} aria-hidden="true" />
              <span>{status === "paused" ? "Focus paused" : "Focus active"}</span>
            </div>
            <p className="text-sm font-semibold text-[var(--text)] truncate" title={activeTaskTitle}>
              {activeTaskTitle}
            </p>
          </div>

          <span
            className="text-xl font-heading font-bold tabular-nums text-[var(--text)] shrink-0"
            aria-live="off"
          >
            {formatTimerClock(remainingSeconds)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            {status === "running" ? (
              <button
                type="button"
                onClick={pauseFocus}
                className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs font-medium text-[var(--text)] hover:opacity-90 inline-flex items-center gap-1 focus-ring"
              >
                <Pause size={13} aria-hidden="true" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={resumeFocus}
                className="min-h-[34px] px-2.5 rounded-lg bg-[var(--primary)] text-[var(--primary-fg)] text-xs font-medium hover:opacity-95 inline-flex items-center gap-1 focus-ring"
              >
                <Play size={13} aria-hidden="true" />
                Resume
              </button>
            )}

            <button
              type="button"
              onClick={() => extendFocus(5)}
              className="min-h-[34px] px-2 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:bg-[var(--bg)] inline-flex items-center gap-0.5 focus-ring"
              aria-label="Add 5 minutes to focus session"
            >
              <Plus size={12} aria-hidden="true" />
              5m
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={finishAndLog}
              disabled={!canLogEarly}
              title={
                canLogEarly
                  ? "Stop now and log focused time to today's study hours"
                  : "Focus for at least 1 minute before logging"
              }
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--skip)]/40 bg-[var(--skip-bg)] text-xs font-semibold text-[var(--skip)] hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1 focus-ring"
            >
              <Check size={13} aria-hidden="true" />
              Log &amp; Done
            </button>

            <button
              type="button"
              onClick={cancelFocus}
              className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--must)] hover:border-[var(--must)]/40 inline-flex items-center justify-center focus-ring"
              aria-label="Cancel focus timer"
              title="Cancel without logging"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
