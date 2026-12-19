// lib/focus.ts – Pure Focus/Pomodoro timer & Study Streak helpers

import { format, subDays } from "date-fns";

export const FOCUS_PRESETS_MIN = [25, 50] as const;

/** Formats remaining seconds as MM:SS for timer UI and browser title. */
export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** Converts focused seconds into hours (2 decimals), ignoring sessions under 60s. */
export function computeLoggedHoursDelta(focusedSeconds: number): number {
  if (!Number.isFinite(focusedSeconds) || focusedSeconds < 60) return 0;
  return Math.max(0.02, Math.round((focusedSeconds / 3600) * 100) / 100);
}

/** Adds focused hours onto existing logged hours for a day, capped at 24h. */
export function addStudiedHours(currentHours: number, deltaHours: number): number {
  const safeCurrent = Number.isFinite(currentHours) && currentHours > 0 ? currentHours : 0;
  const safeDelta = Number.isFinite(deltaHours) && deltaHours > 0 ? deltaHours : 0;
  return Math.min(24, Math.round((safeCurrent + safeDelta) * 100) / 100);
}

export interface StudyStreakInfo {
  days: number;
  studiedToday: boolean;
}

/**
 * Counts consecutive calendar days with logged study hours > 0 ending today,
 * or ending yesterday when today's hours are still 0 so students see their active streak.
 */
export function computeStudyStreak(
  dailyLoggedHours: Record<string, number> | undefined,
  today: Date
): StudyStreakInfo {
  if (!dailyLoggedHours) return { days: 0, studiedToday: false };

  const todayKey = format(today, "yyyy-MM-dd");
  const todayHours = dailyLoggedHours[todayKey] ?? 0;
  const studiedToday = Number.isFinite(todayHours) && todayHours > 0;

  let offset = studiedToday ? 0 : 1;
  let days = 0;

  // Guard max 3650 days (~10 years) so loop always stays bounded
  while (offset < 3650) {
    const key = format(subDays(today, offset), "yyyy-MM-dd");
    const hrs = dailyLoggedHours[key] ?? 0;
    if (!Number.isFinite(hrs) || hrs <= 0) break;
    days++;
    offset++;
  }

  return { days, studiedToday };
}

/** Plays a soft two-tone completion chime using Web Audio API ($0, no audio assets). */
export function playFocusChime(): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25]; // C5 -> E5 gentle interval

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.6);
    });

    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1000);
  } catch {
    // Audio playback may be blocked if user interacted in another context
  }
}
