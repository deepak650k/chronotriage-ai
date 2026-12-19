// lib/icsExport.test.ts – Unit tests for RFC 5545 .ics calendar export

import { describe, expect, it } from "vitest";
import { buildIcsCalendar, escapeIcsText, foldIcsLine } from "./icsExport";
import { triage } from "./triage";
import { defaultSettings } from "./storage";
import type { Task } from "./types";

describe("RFC 5545 .ics helpers", () => {
  it("escapes commas, semicolons, backslashes, and newlines", () => {
    expect(escapeIcsText("Read ch 1, 2; review\\notes\nLine 2")).toBe(
      "Read ch 1\\, 2\\; review\\\\notes\\nLine 2"
    );
  });

  it("folds lines longer than 75 chars cleanly", () => {
    const longLine = "SUMMARY:" + "A".repeat(100);
    const folded = foldIcsLine(longLine);
    expect(folded).toContain("\r\n ");
    expect(folded.replace(/\r\n /g, "")).toBe(longLine);
  });
});

describe("buildIcsCalendar", () => {
  it("exports only open tasks with CRLF line endings, all-day dates, and 1-day alarms", () => {
    const today = new Date("2026-12-20T09:00:00Z");
    const tasks: Task[] = [
      {
        id: "task-open",
        title: "Maths assignment 4",
        course: "Mathematics",
        dueDate: "2026-12-22",
        estimatedHours: 4,
        importance: 9,
        status: "todo",
        dependsOn: [],
        notes: "Chapters 1-3",
        userOverride: null,
        createdAt: "2026-12-20T00:00:00Z",
      },
      {
        id: "task-done",
        title: "Finished reading",
        course: "CPLT",
        dueDate: "2026-12-21",
        estimatedHours: 1,
        importance: 4,
        status: "done",
        dependsOn: [],
        notes: "",
        userOverride: null,
        createdAt: "2026-12-20T00:00:00Z",
      },
    ];

    const results = triage(tasks, defaultSettings(), today);
    const ics = buildIcsCalendar({ tasks, results, now: today });

    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("END:VCALENDAR\r\n");
    expect(ics).toContain("UID:task-open@chronotriage.ai");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261222");
    expect(ics).toContain("DTEND;VALUE=DATE:20261223");
    expect(ics).toContain("SUMMARY:[Must Do] Maths assignment 4 (4h)");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).not.toContain("task-done@chronotriage.ai");
  });
});
