// lib/digest.ts – Shared daily triage digest builder for manual reminders & morning cron

import { format } from "date-fns";
import type { Settings, Task, TriageResult } from "./types";
import { currentWeekHours, getWeekCapacity, isOpen } from "./triage";

export interface DigestTaskItem {
  title: string;
  dueDate: string;
  reason: string;
}

export interface DailyDigestPayload {
  date: string;
  mustDo: DigestTaskItem[];
  skipSuggestions: DigestTaskItem[];
  loadRatio: number;
  openCount: number;
}

/** Builds a clean Zapier-ready daily digest payload from tasks + triage results. */
export function buildDailyDigestPayload(params: {
  tasks: Task[];
  settings: Settings;
  results: Map<string, TriageResult>;
  today?: Date;
}): DailyDigestPayload {
  const refDate = params.today ?? new Date();
  const dateStr = format(refDate, "yyyy-MM-dd");
  const openTasks = params.tasks.filter(isOpen);

  const toItem = (t: Task): DigestTaskItem => ({
    title: t.title.slice(0, 80),
    dueDate: t.dueDate.trim() ? t.dueDate.slice(0, 32) : dateStr,
    reason: (params.results.get(t.id)?.reason ?? "").slice(0, 300),
  });

  const mustDo = openTasks
    .filter((t) => params.results.get(t.id)?.category === "must")
    .slice(0, 20)
    .map(toItem);

  const skipSuggestions = openTasks
    .filter((t) => params.results.get(t.id)?.category === "skip")
    .slice(0, 20)
    .map(toItem);

  const weekHours = currentWeekHours(params.tasks, refDate);
  const weekCapacity = getWeekCapacity(params.settings, refDate);
  const loadRatio =
    weekCapacity > 0 ? Math.min(weekHours / weekCapacity, 10) : 0;

  return {
    date: dateStr,
    mustDo,
    skipSuggestions,
    loadRatio,
    openCount: openTasks.length,
  };
}
