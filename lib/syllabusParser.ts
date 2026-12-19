// lib/syllabusParser.ts – Deterministic bulk syllabus & CSV deadline parser ($0)

import { addDays, differenceInCalendarDays, format } from "date-fns";

export interface ParsedSyllabusItem {
  title: string;
  dueDate: string; // YYYY-MM-DD
  estimatedHours: number; // 0.5–40
  importance: number; // 1–10
  course: string;
  inferredDate: boolean;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function toIso(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function resolveYearForMonthDay(month: number, day: number, referenceDate: Date): string | null {
  const curYear = referenceDate.getFullYear();
  const candidate = toIso(curYear, month, day);
  if (!candidate) return null;
  // If user pastes "Jan 5" while in late December, assume next year
  const diff = differenceInCalendarDays(new Date(`${candidate}T12:00:00`), referenceDate);
  if (diff < -60) {
    return toIso(curYear + 1, month, day);
  }
  return candidate;
}

function extractDate(
  segment: string,
  referenceDate: Date
): { dueDate: string; matched: string } | null {
  // 1. ISO YYYY-MM-DD
  const isoMatch = segment.match(/\b(20\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const iso = toIso(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    if (iso) return { dueDate: iso, matched: isoMatch[0] };
  }

  // 2. Numeric DD/MM/YYYY or DD-MM-YYYY (with fallback if MM/DD/YYYY)
  const slashMatch = segment.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);
    const iso = b <= 12 ? toIso(y, b, a) : a <= 12 ? toIso(y, a, b) : null;
    if (iso) return { dueDate: iso, matched: slashMatch[0] };
  }

  // 3. "Dec 24", "Dec 24, 2026", "December 24 2026"
  const monthFirst = segment.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/i
  );
  if (monthFirst) {
    const m = MONTHS[monthFirst[1].toLowerCase()];
    const day = Number(monthFirst[2]);
    const yr = monthFirst[3] ? Number(monthFirst[3]) : null;
    const iso = yr ? toIso(yr, m, day) : resolveYearForMonthDay(m, day, referenceDate);
    if (iso) return { dueDate: iso, matched: monthFirst[0] };
  }

  // 4. "24 Dec", "24 December 2026"
  const dayFirst = segment.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?(?:,?\s+(20\d{2}))?\b/i
  );
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const m = MONTHS[dayFirst[2].toLowerCase()];
    const yr = dayFirst[3] ? Number(dayFirst[3]) : null;
    const iso = yr ? toIso(yr, m, day) : resolveYearForMonthDay(m, day, referenceDate);
    if (iso) return { dueDate: iso, matched: dayFirst[0] };
  }

  // 5. Relative words
  if (/\btoday\b/i.test(segment)) {
    return {
      dueDate: format(referenceDate, "yyyy-MM-dd"),
      matched: segment.match(/\btoday\b/i)![0],
    };
  }
  if (/\btomorrow\b/i.test(segment)) {
    return {
      dueDate: format(addDays(referenceDate, 1), "yyyy-MM-dd"),
      matched: segment.match(/\btomorrow\b/i)![0],
    };
  }
  if (/\bnext week\b/i.test(segment)) {
    return {
      dueDate: format(addDays(referenceDate, 7), "yyyy-MM-dd"),
      matched: segment.match(/\bnext week\b/i)![0],
    };
  }

  return null;
}

function clampHours(val: number): number {
  const clamped = Math.min(40, Math.max(0.5, val));
  return Math.round(clamped * 2) / 2;
}

function extractHours(segment: string): { hours: number; matched: string } | null {
  const hrMatch = segment.match(/\b(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i);
  if (hrMatch) {
    return { hours: clampHours(Number(hrMatch[1])), matched: hrMatch[0] };
  }
  const minMatch = segment.match(/\b(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (minMatch) {
    return { hours: clampHours(Number(minMatch[1]) / 60), matched: minMatch[0] };
  }
  return null;
}

function extractImportance(segment: string): { importance: number; matched: string } | null {
  const slashMatch = segment.match(/\b([1-9]|10)\s*\/\s*10\b/);
  if (slashMatch) {
    return { importance: Number(slashMatch[1]), matched: slashMatch[0] };
  }
  const wordMatch = segment.match(
    /\b(?:priority\s*:?\s*)?(critical|urgent|high|medium|med|low)\b/i
  );
  if (wordMatch) {
    const key = wordMatch[1].toLowerCase();
    const score =
      key === "critical" || key === "urgent"
        ? 10
        : key === "high"
        ? 8
        : key === "low"
        ? 2
        : 5;
    return { importance: score, matched: wordMatch[0] };
  }
  return null;
}

function inferDefaultImportance(title: string): number {
  if (/\b(exam|midterm|final|viva|thesis)\b/i.test(title)) return 9;
  if (/\b(quiz|lab|assignment|project|submission)\b/i.test(title)) return 7;
  if (/\b(club|poster|optional|reading)\b/i.test(title)) return 3;
  return 5;
}

function isCsvHeaderRow(cells: string[]): boolean {
  const joined = cells.join(" ").toLowerCase();
  return (
    cells.length >= 2 &&
    /\b(title|task|assignment|name)\b/.test(joined) &&
    /\b(due|date|deadline|hours|course|priority)\b/.test(joined)
  );
}

/** Parses pasted syllabus lines, bullets, pipe lists, or CSV rows into task drafts. */
export function parseSyllabusText(
  rawText: string,
  referenceDate: Date = new Date()
): ParsedSyllabusItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("//"))
    .slice(0, 100);

  const items: ParsedSyllabusItem[] = [];
  const defaultDue = format(addDays(referenceDate, 3), "yyyy-MM-dd");

  for (const rawLine of lines) {
    const cleanLine = rawLine
      .replace(/^[-*•]+\s*(?:\[[ xX]\]\s*)?/, "")
      .replace(/^\d+[.)]\s+/, "")
      .trim();
    if (!cleanLine) continue;

    // Structured delimiter mode: pipe "|", tab "\t", or comma CSV (at least 2 cells)
    const delimiter = cleanLine.includes("|")
      ? "|"
      : cleanLine.includes("\t")
      ? "\t"
      : cleanLine.includes(",") && cleanLine.split(",").length >= 2
      ? ","
      : null;

    if (delimiter) {
      const cells = cleanLine.split(delimiter).map((c) => c.trim()).filter(Boolean);
      if (isCsvHeaderRow(cells)) continue;

      let title = "";
      let dueDate = defaultDue;
      let inferredDate = true;
      let estimatedHours: number | null = null;
      let importance: number | null = null;
      let course = "";

      for (const cell of cells) {
        const d = extractDate(cell, referenceDate);
        if (d && inferredDate) {
          dueDate = d.dueDate;
          inferredDate = false;
          continue;
        }
        const hrs = extractHours(cell);
        if (hrs && estimatedHours === null) {
          estimatedHours = hrs.hours;
          continue;
        }
        if (/^\d+(?:\.\d+)?$/.test(cell)) {
          const num = Number(cell);
          if (estimatedHours === null && num >= 0.5 && num <= 40) {
            estimatedHours = clampHours(num);
            continue;
          }
          if (importance === null && num >= 1 && num <= 10) {
            importance = Math.round(num);
            continue;
          }
        }
        const imp = extractImportance(cell);
        if (imp && importance === null) {
          importance = imp.importance;
          continue;
        }
        if (!title) {
          title = cell;
        } else if (!course) {
          course = cell.slice(0, 40);
        }
      }

      const finalTitle = (title || cleanLine).slice(0, 80);
      if (finalTitle) {
        items.push({
          title: finalTitle,
          dueDate,
          estimatedHours: estimatedHours ?? 2,
          importance: importance ?? inferDefaultImportance(finalTitle),
          course,
          inferredDate,
        });
      }
      continue;
    }

    // Free-form line parsing
    let working = cleanLine;
    const foundDate = extractDate(working, referenceDate);
    if (foundDate) working = working.replace(foundDate.matched, " ");

    const foundHours = extractHours(working);
    if (foundHours) working = working.replace(foundHours.matched, " ");

    const foundImp = extractImportance(working);
    if (foundImp) working = working.replace(foundImp.matched, " ");

    const cleanedTitle = working
      .replace(/\b(?:due|on|by)\b\s*$/i, "")
      .replace(/\b(?:due|on|by)\s+(?=\s|$)/gi, " ")
      .replace(/[()[\]]/g, " ")
      .replace(/\s*[-–—·]+\s*$/, "")
      .replace(/^\s*[-–—·]+\s*/, "")
      .replace(/\s{2,}/g, " ")
      .trim()
      .slice(0, 80);

    if (!cleanedTitle) continue;

    items.push({
      title: cleanedTitle,
      dueDate: foundDate?.dueDate ?? defaultDue,
      estimatedHours: foundHours?.hours ?? 2,
      importance: foundImp?.importance ?? inferDefaultImportance(cleanedTitle),
      course: "",
      inferredDate: !foundDate,
    });
  }

  return items;
}

export const SAMPLE_SYLLABUS_TEXT = `Mathematics assignment 4 | 2026-12-23 | 4h | Mathematics | high
Physics lab report | Dec 26 | 6h | Physics | 8/10
DBMS mini project | 2026-12-29 | 8h | DBMS | critical
CPLT quiz prep - tomorrow - 1.5h - low`;
