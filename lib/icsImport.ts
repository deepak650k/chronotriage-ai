// lib/icsImport.ts – Browser & server-safe RFC 5545 (.ics) calendar parser

import { differenceInMinutes, format, isValid, parseISO } from "date-fns";
import { sanitizeNotes, sanitizeText, sanitizeTitle } from "./sanitize";

export interface ImportedCalendarEvent {
  uid: string;
  title: string;
  course: string;
  dueDate: string; // "YYYY-MM-DD"
  estimatedHours: number;
  importance: number;
  notes: string;
  allDay: boolean;
}

export interface ParsedIcsResult {
  calendarName: string;
  events: ImportedCalendarEvent[];
  truncated: boolean;
}

const MAX_EVENTS = 150;

/** Joins RFC 5545 folded lines (CRLF/LF followed by single space or tab). */
export function unfoldIcsLines(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const unfolded = normalized.replace(/\n[ \t]/g, "");
  return unfolded.split("\n").map((l) => l.trimEnd());
}

/** Unescapes RFC 5545 TEXT escape sequences. */
export function unescapeIcsText(raw: string): string {
  return raw
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

interface ParsedIcsDate {
  isoDate: string;
  allDay: boolean;
  dateObj: Date | null;
}

/** Parses `YYYYMMDD`, `YYYYMMDDTHHMMSS`, or `YYYYMMDDTHHMMSSZ`. */
export function parseIcsDateValue(rawValue: string): ParsedIcsDate | null {
  const cleaned = rawValue.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(cleaned);
  if (dateOnly) {
    const isoDate = `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
    const parsed = parseISO(isoDate);
    if (!isValid(parsed) || format(parsed, "yyyy-MM-dd") !== isoDate) return null;
    return { isoDate, allDay: true, dateObj: parsed };
  }

  const dateTime =
    /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i.exec(cleaned);
  if (!dateTime) return null;

  const [, y, m, d, hh, mm, ss, z] = dateTime;
  const isoDate = `${y}-${m}-${d}`;
  const baseDate = parseISO(isoDate);
  if (!isValid(baseDate) || format(baseDate, "yyyy-MM-dd") !== isoDate) return null;

  const isoStamp = `${y}-${m}-${d}T${hh}:${mm}:${ss}${z ? "Z" : ""}`;
  const parsed = new Date(isoStamp);
  if (!isValid(parsed)) {
    return { isoDate, allDay: false, dateObj: baseDate };
  }

  // When UTC ("Z"), preserve calendar date in UTC if clean midnight; otherwise format UTC date cleanly.
  const resolvedIso = z
    ? parsed.toISOString().slice(0, 10)
    : isoDate;
  return { isoDate: resolvedIso, allDay: false, dateObj: parsed };
}

/** Heuristic importance & study hours inference shared across calendar importers. */
export function inferMetadataFromSummary(summary: string): {
  importance: number;
  defaultHours: number;
} {
  const lower = summary.toLowerCase();
  if (/\b(final|midterm|exam|test|viva|defense|thesis)\b/.test(lower)) {
    return { importance: 9, defaultHours: 4 };
  }
  if (/\b(project|capstone|presentation|milestone|report)\b/.test(lower)) {
    return { importance: 8, defaultHours: 4 };
  }
  if (/\b(assignment|homework|hw|lab|quiz|worksheet|submission)\b/.test(lower)) {
    return { importance: 7, defaultHours: 2.5 };
  }
  if (/\b(club|poster|social|party|optional|coffee|hangout)\b/.test(lower)) {
    return { importance: 3, defaultHours: 1.5 };
  }
  if (/\b(class|lecture|tutorial|seminar|meeting|office hours)\b/.test(lower)) {
    return { importance: 5, defaultHours: 1.5 };
  }
  return { importance: 6, defaultHours: 2 };
}

function computeEstimatedHours(
  start: ParsedIcsDate,
  end: ParsedIcsDate | null,
  summary: string
): number {
  const { defaultHours } = inferMetadataFromSummary(summary);
  if (start.allDay || !end || end.allDay || !start.dateObj || !end.dateObj) {
    return defaultHours;
  }
  const mins = differenceInMinutes(end.dateObj, start.dateObj);
  if (mins <= 0 || mins > 16 * 60) {
    return defaultHours;
  }
  const roundedHalf = Math.round((mins / 60) * 2) / 2;
  return Math.min(40, Math.max(0.5, roundedHalf));
}

function splitPropertyLine(line: string): { name: string; value: string } | null {
  const colonIdx = line.indexOf(":");
  if (colonIdx <= 0) return null;
  const rawProp = line.slice(0, colonIdx).toUpperCase();
  const value = line.slice(colonIdx + 1);
  const name = rawProp.split(";")[0];
  return { name, value };
}

/**
 * Parses an RFC 5545 `.ics` string into sanitized ChronoTriage candidate events.
 */
export function parseIcsCalendar(rawIcs: string): ParsedIcsResult {
  const lines = unfoldIcsLines(rawIcs);
  let calendarName = "";
  const events: ImportedCalendarEvent[] = [];
  let truncated = false;

  let inEvent = false;
  let alarmDepth = 0;
  let uid = "";
  let summary = "";
  let categories = "";
  let location = "";
  let description = "";
  let dtStartRaw = "";
  let dtEndRaw = "";

  const resetEvent = () => {
    uid = "";
    summary = "";
    categories = "";
    location = "";
    description = "";
    dtStartRaw = "";
    dtEndRaw = "";
    alarmDepth = 0;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const upper = trimmed.toUpperCase();

    if (upper === "BEGIN:VEVENT") {
      inEvent = true;
      resetEvent();
      continue;
    }
    if (upper === "END:VEVENT") {
      if (inEvent) {
        inEvent = false;
        const parsedStart = dtStartRaw ? parseIcsDateValue(dtStartRaw) : null;
        const cleanTitle = sanitizeTitle(unescapeIcsText(summary));
        if (parsedStart && cleanTitle) {
          if (events.length >= MAX_EVENTS) {
            truncated = true;
          } else {
            const parsedEnd = dtEndRaw ? parseIcsDateValue(dtEndRaw) : null;
            const { importance } = inferMetadataFromSummary(cleanTitle);
            const firstCategory = unescapeIcsText(categories)
              .split(",")[0]
              ?.trim() ?? "";
            const cleanCourse = sanitizeText(firstCategory, 40);
            const noteParts = [
              location ? `Location: ${unescapeIcsText(location)}` : "",
              description ? unescapeIcsText(description) : "",
            ].filter(Boolean);

            events.push({
              uid: sanitizeText(uid || `${cleanTitle}-${parsedStart.isoDate}`, 120),
              title: cleanTitle,
              course: cleanCourse,
              dueDate: parsedStart.isoDate,
              estimatedHours: computeEstimatedHours(parsedStart, parsedEnd, cleanTitle),
              importance,
              notes: sanitizeNotes(noteParts.join("\n")),
              allDay: parsedStart.allDay,
            });
          }
        }
      }
      continue;
    }

    if (inEvent) {
      if (upper === "BEGIN:VALARM") {
        alarmDepth += 1;
        continue;
      }
      if (upper === "END:VALARM") {
        alarmDepth = Math.max(0, alarmDepth - 1);
        continue;
      }
      if (alarmDepth > 0) continue;
    }

    const prop = splitPropertyLine(line);
    if (!prop) continue;

    if (!inEvent) {
      if (prop.name === "X-WR-CALNAME" && !calendarName) {
        calendarName = sanitizeText(unescapeIcsText(prop.value), 80);
      }
      continue;
    }

    switch (prop.name) {
      case "UID":
        uid = prop.value;
        break;
      case "SUMMARY":
        summary = prop.value;
        break;
      case "CATEGORIES":
        categories = prop.value;
        break;
      case "LOCATION":
        location = prop.value;
        break;
      case "DESCRIPTION":
        description = prop.value;
        break;
      case "DTSTART":
        dtStartRaw = prop.value;
        break;
      case "DTEND":
        dtEndRaw = prop.value;
        break;
    }
  }

  events.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return {
    calendarName: calendarName || "Imported Calendar",
    events,
    truncated,
  };
}

export const SAMPLE_CALENDAR_ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Sample University Calendar//EN",
  "X-WR-CALNAME:Fall Semester Deadlines",
  "BEGIN:VEVENT",
  "UID:sample-os-midterm@university.edu",
  "DTSTART:20261224T093000",
  "DTEND:20261224T113000",
  "SUMMARY:Operating Systems Midterm Exam",
  "CATEGORIES:CS 310",
  "LOCATION:Hall B-204",
  "DESCRIPTION:Chapters 1 to 6 closed book",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:sample-db-lab@university.edu",
  "DTSTART;VALUE=DATE:20261227",
  "DTEND;VALUE=DATE:20261228",
  "SUMMARY:DBMS SQL Indexing Assignment",
  "CATEGORIES:CS 304",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:sample-club-meetup@university.edu",
  "DTSTART:20261229T170000",
  "DTEND:20261229T180000",
  "SUMMARY:Robotics Club Poster & Social Meetup",
  "CATEGORIES:Club",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");
