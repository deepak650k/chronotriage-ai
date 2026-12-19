// lib/focus.test.ts – Unit tests for Focus timer math and Study Streak tracking

import { describe, expect, it } from "vitest";
import {
  addStudiedHours,
  computeLoggedHoursDelta,
  computeStudyStreak,
  formatTimerClock,
} from "./focus";

describe("Focus timer formatting and logged hours", () => {
  it("formats MM:SS cleanly including zero-padding", () => {
    expect(formatTimerClock(1500)).toBe("25:00");
    expect(formatTimerClock(65)).toBe("01:05");
    expect(formatTimerClock(0)).toBe("00:00");
    expect(formatTimerClock(-10)).toBe("00:00");
  });

  it("ignores focus sessions shorter than 60 seconds", () => {
    expect(computeLoggedHoursDelta(0)).toBe(0);
    expect(computeLoggedHoursDelta(59)).toBe(0);
    expect(computeLoggedHoursDelta(60)).toBe(0.02);
    expect(computeLoggedHoursDelta(25 * 60)).toBe(0.42);
    expect(computeLoggedHoursDelta(50 * 60)).toBe(0.83);
  });

  it("accumulates daily logged hours and caps at 24h", () => {
    expect(addStudiedHours(1.5, 0.42)).toBe(1.92);
    expect(addStudiedHours(23.8, 0.5)).toBe(24);
  });
});

describe("Study streak calculation", () => {
  const today = new Date("2026-12-20T10:00:00");

  it("counts consecutive days ending today when today is logged", () => {
    const streak = computeStudyStreak(
      {
        "2026-12-20": 0.5,
        "2026-12-19": 2.0,
        "2026-12-18": 1.2,
        "2026-12-16": 3.0, // gap breaks streak before Dec 18
      },
      today
    );
    expect(streak).toEqual({ days: 3, studiedToday: true });
  });

  it("keeps active streak visible from yesterday until student logs today", () => {
    const streak = computeStudyStreak(
      {
        "2026-12-19": 1.5,
        "2026-12-18": 2.0,
      },
      today
    );
    expect(streak).toEqual({ days: 2, studiedToday: false });
  });

  it("returns 0 when neither today nor yesterday has logged hours", () => {
    const streak = computeStudyStreak(
      {
        "2026-12-18": 4.0,
      },
      today
    );
    expect(streak).toEqual({ days: 0, studiedToday: false });
  });
});
