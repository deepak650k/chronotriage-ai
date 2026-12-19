// lib/syllabusParser.test.ts – Unit tests for bulk syllabus & CSV parser

import { describe, expect, it } from "vitest";
import { parseSyllabusText } from "./syllabusParser";

describe("parseSyllabusText", () => {
  const refDate = new Date("2026-12-20T10:00:00");

  it("parses CSV with header row, pipe-delimited lines, and relative dates", () => {
    const input = [
      "Title, Due Date, Hours, Course, Priority",
      "Maths assignment 4, 2026-12-22, 4, Mathematics, 9",
      "Physics lab report | Dec 25 | 6h | Physics | high",
      "CPLT quiz prep - tomorrow - 1.5h - low",
    ].join("\n");

    const parsed = parseSyllabusText(input, refDate);
    expect(parsed).toHaveLength(3);

    expect(parsed[0]).toEqual({
      title: "Maths assignment 4",
      dueDate: "2026-12-22",
      estimatedHours: 4,
      importance: 9,
      course: "Mathematics",
      inferredDate: false,
    });

    expect(parsed[1]).toEqual({
      title: "Physics lab report",
      dueDate: "2026-12-25",
      estimatedHours: 6,
      importance: 8,
      course: "Physics",
      inferredDate: false,
    });

    expect(parsed[2].title).toContain("CPLT quiz prep");
    expect(parsed[2].dueDate).toBe("2026-12-21");
    expect(parsed[2].estimatedHours).toBe(1.5);
    expect(parsed[2].importance).toBe(2);
    expect(parsed[2].inferredDate).toBe(false);
  });

  it("rolls early January month names to next year when pasted in December", () => {
    const parsed = parseSyllabusText("DBMS final exam on Jan 5 (8h)", refDate);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].dueDate).toBe("2027-01-05");
    expect(parsed[0].estimatedHours).toBe(8);
    expect(parsed[0].importance).toBe(9);
  });

  it("parses DD/MM/YYYY format and infers fallback date when omitted", () => {
    const parsed = parseSyllabusText(
      "Lab submission 28/12/2026 3hrs\nRead chapter 5 30m",
      refDate
    );
    expect(parsed).toHaveLength(2);
    expect(parsed[0].dueDate).toBe("2026-12-28");
    expect(parsed[0].estimatedHours).toBe(3);
    expect(parsed[0].inferredDate).toBe(false);

    expect(parsed[1].dueDate).toBe("2026-12-23"); // +3 days fallback
    expect(parsed[1].estimatedHours).toBe(0.5);
    expect(parsed[1].inferredDate).toBe(true);
  });
});
