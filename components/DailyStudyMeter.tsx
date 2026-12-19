// components/DailyStudyMeter.tsx – Daily study goal & quick log bar for Today

"use client";

import Link from "next/link";
import { Flame } from "lucide-react";
import type { StudyStreakInfo } from "@/lib/focus";

interface Props {
  studiedHours: number;
  plannedTodayHours: number;
  dailyGoal: number;
  streak?: StudyStreakInfo;
  onAdjustStudied: (nextHours: number) => void;
}

export default function DailyStudyMeter({
  studiedHours,
  plannedTodayHours,
  dailyGoal,
  streak,
  onAdjustStudied,
}: Props) {
  const roundedStudied = Math.round(studiedHours * 10) / 10;
  const roundedPlanned = Math.round(plannedTodayHours * 10) / 10;
  const rawPct = dailyGoal > 0 ? Math.round((roundedStudied / dailyGoal) * 100) : 0;
  const barWidth = Math.min(rawPct, 100);
  const goalMet = dailyGoal > 0 && roundedStudied >= dailyGoal;
  const overDailyDue = dailyGoal > 0 && roundedPlanned > dailyGoal;
  const excessDue = Math.round((roundedPlanned - dailyGoal) * 10) / 10;

  const fillColor = goalMet
    ? "bg-[var(--skip)]"
    : roundedStudied > 0
    ? "bg-[var(--primary)]"
    : "bg-[var(--border)]";

  const statusWord = goalMet
    ? "Goal reached"
    : overDailyDue
    ? `+${excessDue}h over limit`
    : roundedStudied > 0
    ? "In progress"
    : "Ready to start";

  const stepStudied = (delta: number) => {
    const next = Math.max(0, Math.min(24, Math.round((roundedStudied + delta) * 10) / 10));
    onAdjustStudied(next);
  };

  return (
    <div className="card p-4 space-y-2.5 flex flex-col justify-between">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-sm text-[var(--muted)]">
          <div className="flex items-center gap-2 flex-wrap">
            <span>Today&apos;s study hours</span>
            {streak && streak.days > 0 && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  streak.studiedToday
                    ? "bg-[var(--must-bg)] text-[var(--must)]"
                    : "bg-[var(--later-bg)] text-[var(--later)]"
                }`}
                title={
                  streak.studiedToday
                    ? `Active ${streak.days}-day study streak`
                    : `${streak.days}-day streak — study today to keep it alive`
                }
              >
                <Flame size={11} aria-hidden="true" />
                {streak.days}d streak
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`font-semibold ${
                goalMet
                  ? "text-[var(--skip)]"
                  : overDailyDue
                  ? "text-[var(--later)]"
                  : "text-[var(--text)]"
              }`}
            >
              {statusWord}
            </span>
            <Link
              href="/app/settings#daily-schedule"
              className="text-xs text-[var(--primary)] hover:underline focus-ring rounded"
            >
              Adjust
            </Link>
          </div>
        </div>

        <div
          role="progressbar"
          aria-valuenow={rawPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Today's study hours: ${roundedStudied} of ${dailyGoal} hours (${rawPct}%)`}
          className="h-3 rounded-full bg-[var(--border)] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${fillColor}`}
            style={{ width: `${barWidth}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <p className="text-xs sm:text-sm text-[var(--muted)]">
          <strong className="text-[var(--text)] font-medium">{roundedStudied}</strong> of{" "}
          {dailyGoal} h studied · {roundedPlanned} h due today
        </p>

        <div className="flex items-center gap-1.5" role="group" aria-label="Log today's study hours">
          <button
            type="button"
            onClick={() => stepStudied(-0.5)}
            disabled={roundedStudied <= 0}
            className="min-h-[30px] px-2 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:bg-[var(--bg)] disabled:opacity-40 focus-ring"
            aria-label="Subtract 0.5 study hours today"
          >
            -0.5h
          </button>
          <button
            type="button"
            onClick={() => stepStudied(0.5)}
            disabled={roundedStudied >= 24}
            className="min-h-[30px] px-2 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--text)] hover:bg-[var(--bg)] disabled:opacity-40 focus-ring"
            aria-label="Add 0.5 study hours today"
          >
            +0.5h
          </button>
          <button
            type="button"
            onClick={() => stepStudied(1)}
            disabled={roundedStudied >= 24}
            className="min-h-[30px] px-2 rounded-lg border border-[var(--primary)]/40 bg-[var(--primary)]/10 text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)]/15 disabled:opacity-40 focus-ring"
            aria-label="Add 1 study hour today"
          >
            +1h
          </button>
        </div>
      </div>
    </div>
  );
}
