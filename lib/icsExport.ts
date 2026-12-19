// lib/icsExport.ts – RFC 5545 (.ics) calendar exporter for open deadlines

import { addDays, format, parseISO } from "date-fns";
import type { Category, Task, TriageResult } from "./types";

const CATEGORY_LABELS: Record<Category, string> = {
  must: "Must Do",
  later: "Schedule Later",
  skip: "Safe to Skip",
};

/** Escapes special characters per RFC 5545 TEXT rules. */
export function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

/** Folds lines longer than 75 chars using CRLF + single-space continuation. */
export function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [line.slice(0, 75)];
  let pos = 75;
  while (pos < line.length) {
    parts.push(" " + line.slice(pos, pos + 74));
    pos += 74;
  }
  return parts.join("\r\n");
}

function toIcsUtcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function toIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, "");
}

function nextIsoDay(isoDate: string): string {
  const parsed = parseISO(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return format(addDays(parsed, 1), "yyyy-MM-dd");
}

export interface BuildIcsOptions {
  tasks: Task[];
  results?: Map<string, TriageResult>;
  now?: Date;
  calendarName?: string;
}

/**
 * Generates an RFC 5545 compliant .ics file containing all open tasks
 * (all-day due-date events + 24h reminder alarm).
 */
export function buildIcsCalendar({
  tasks,
  results,
  now = new Date(),
  calendarName = "ChronoTriage Deadlines",
}: BuildIcsOptions): string {
  const dtStamp = toIcsUtcStamp(now);
  const openTasks = tasks.filter(
    (t) =>
      (t.status === "todo" || t.status === "in_progress") &&
      /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate)
  );

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ChronoTriage AI//Student Deadline Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    foldIcsLine(`X-WR-CALNAME:${escapeIcsText(calendarName)}`),
  ];

  for (const task of openTasks) {
    const res = results?.get(task.id);
    const catLabel = res ? CATEGORY_LABELS[res.category] : "Deadline";
    const startDate = toIcsDate(task.dueDate);
    const endDate = toIcsDate(nextIsoDay(task.dueDate));
    const summary = `[${catLabel}] ${task.title} (${task.estimatedHours}h)`;

    const descParts = [
      `Priority: ${catLabel}${res ? ` (Score ${res.score.toFixed(1)})` : ""}`,
      `Estimated effort: ${task.estimatedHours}h · Importance: ${task.importance}/10`,
      task.course ? `Course: ${task.course}` : "",
      res?.reason ? `Why: ${res.reason}` : "",
      task.notes ? `Notes: ${task.notes}` : "",
    ].filter(Boolean);

    const categories = [task.course, catLabel].filter(Boolean).map(escapeIcsText).join(",");

    lines.push("BEGIN:VEVENT");
    lines.push(foldIcsLine(`UID:${escapeIcsText(task.id)}@chronotriage.ai`));
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${startDate}`);
    lines.push(`DTEND;VALUE=DATE:${endDate}`);
    lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(summary)}`));
    if (categories) {
      lines.push(foldIcsLine(`CATEGORIES:${categories}`));
    }
    lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`));
    lines.push("BEGIN:VALARM");
    lines.push("ACTION:DISPLAY");
    lines.push("TRIGGER:-P1D");
    lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(`Due tomorrow: ${task.title}`)}`));
    lines.push("END:VALARM");
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/** Triggers a browser file download for an .ics calendar string. */
export function downloadIcsFile(content: string, filename = "chronotriage-deadlines.ics"): void {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
