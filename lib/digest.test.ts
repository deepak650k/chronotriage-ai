// lib/digest.test.ts – Unit tests for daily focus digest payload builder

import { describe, expect, it } from "vitest";
import { buildDailyDigestPayload } from "./digest";
import { triage } from "./triage";
import { defaultSettings } from "./storage";
import type { Task } from "./types";

describe("buildDailyDigestPayload", () => {
  it("extracts mustDo, skipSuggestions, and week loadRatio from open tasks", () => {
    const today = new Date("2026-12-16T08:00:00");
    const settings = { ...defaultSettings(), weeklyCapacityHours: 10 };
    const tasks: Task[] = [
      {
        id: "t1",
        title: "Maths assignment",
        course: "Maths",
        dueDate: "2026-12-17",
        estimatedHours: 6,
        importance: 9,
        status: "todo",
        dependsOn: [],
        notes: "",
        userOverride: null,
        createdAt: "2026-12-16T00:00:00Z",
      },
      {
        id: "t2",
        title: "Optional club poster",
        course: "Club",
        dueDate: "2026-12-18",
        estimatedHours: 6,
        importance: 1,
        status: "todo",
        dependsOn: [],
        notes: "",
        userOverride: null,
        createdAt: "2026-12-16T00:00:00Z",
      },
      {
        id: "t3",
        title: "Completed task",
        course: "CPLT",
        dueDate: "2026-12-17",
        estimatedHours: 2,
        importance: 8,
        status: "done",
        dependsOn: [],
        notes: "",
        userOverride: null,
        createdAt: "2026-12-16T00:00:00Z",
      },
    ];

    const results = triage(tasks, settings, today);
    const payload = buildDailyDigestPayload({ tasks, settings, results, today });

    expect(payload.date).toBe("2026-12-16");
    expect(payload.openCount).toBe(2);
    expect(payload.mustDo.map((i) => i.title)).toContain("Maths assignment");
    expect(payload.skipSuggestions.map((i) => i.title)).toContain("Optional club poster");
    expect(payload.loadRatio).toBeCloseTo(1.2, 2);
  });
});
