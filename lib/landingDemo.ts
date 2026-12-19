// lib/landingDemo.ts – Deterministic sandbox scenario for the interactive landing hero.
// Uses a fixed reference Monday so Next.js prerender/hydration stays 100% deterministic.

import { parseISO } from "date-fns";
import { triage } from "./triage";
import type { Settings, Task, TriageResult } from "./types";

export const LANDING_REFERENCE_ISO = "2026-12-21"; // Monday

export interface LandingPreset {
  id: string;
  label: string;
  capacityHours: number;
  dailyHours: number;
  note: string;
}

export const LANDING_PRESETS: readonly LandingPreset[] = [
  {
    id: "calm",
    label: "Normal week (20h)",
    capacityHours: 20,
    dailyHours: 3.5,
    note: "Comfortable buffer — even low-impact tasks stay scheduled.",
  },
  {
    id: "tight",
    label: "Midterm crunch (14h)",
    capacityHours: 14,
    dailyHours: 2.5,
    note: "Week exceeds capacity — low-impact club work flips to Safe to Skip.",
  },
  {
    id: "intense",
    label: "Heavy finals (10h)",
    capacityHours: 10,
    dailyHours: 2,
    note: "Protect focus hours for Must Do deadlines without guessing.",
  },
];

export const LANDING_DEMO_TASKS: readonly Task[] = [
  {
    id: "landing-math",
    title: "Maths assignment 4",
    course: "MATH 201",
    dueDate: "2026-12-23", // +2 days -> urgency 8, imp 9, 4h -> score 36.0 (Must Do)
    estimatedHours: 4,
    importance: 9,
    status: "todo",
    dependsOn: [],
    notes: "Problem set chapters 4–5.",
    userOverride: null,
    createdAt: "2026-12-19T10:00:00.000Z",
  },
  {
    id: "landing-db",
    title: "Database systems quiz prep",
    course: "CS 304",
    dueDate: "2026-12-25", // +4 days -> urgency 6, imp 8, 3h -> score 27.4 (Must Do)
    estimatedHours: 3,
    importance: 8,
    status: "in_progress",
    dependsOn: [],
    notes: "Normalization and indexing revision.",
    userOverride: null,
    createdAt: "2026-12-19T10:00:00.000Z",
  },
  {
    id: "landing-physics",
    title: "Physics lab report",
    course: "PHYS 102",
    dueDate: "2026-12-26", // +5 days -> urgency 6, imp 7, 6h -> score 16.8 (Schedule Later)
    estimatedHours: 6,
    importance: 7,
    status: "todo",
    dependsOn: [],
    notes: "Draft data plots and error analysis.",
    userOverride: null,
    createdAt: "2026-12-19T10:00:00.000Z",
  },
  {
    id: "landing-club",
    title: "Club poster design",
    course: "Robotics Club",
    dueDate: "2026-12-26", // +5 days -> urgency 6, imp 2, 3h -> score 6.9 (Later or Safe to Skip)
    estimatedHours: 3,
    importance: 2,
    status: "todo",
    dependsOn: [],
    notes: "Optional orientation flyer.",
    userOverride: null,
    createdAt: "2026-12-19T10:00:00.000Z",
  },
];

export interface LandingSimulation {
  totalHours: number;
  capacityHours: number;
  mustCount: number;
  laterCount: number;
  skipCount: number;
  overloaded: boolean;
  items: Array<{ task: Task; result: TriageResult }>;
}

/** Runs the real deterministic triage engine against landing demo tasks. */
export function runLandingSimulation(
  capacityHours: number,
  extraUrgentLab = false
): LandingSimulation {
  const tasks: Task[] = extraUrgentLab
    ? [
        ...LANDING_DEMO_TASKS,
        {
          id: "landing-surprise",
          title: "OS lab submission",
          course: "CS 310",
          dueDate: "2026-12-22", // +1 day -> urgency 10, imp 8, 4h -> Must Do
          estimatedHours: 4,
          importance: 8,
          status: "todo",
          dependsOn: [],
          notes: "Added sudden lab deadline.",
          userOverride: null,
          createdAt: "2026-12-20T10:00:00.000Z",
        },
      ]
    : [...LANDING_DEMO_TASKS];

  const clampedCapacity = Math.min(28, Math.max(8, capacityHours));
  const settings: Settings = {
    weeklyCapacityHours: clampedCapacity,
    dailyStudyHours: 3,
    reminderEmail: "",
    voiceEnabled: true,
    theme: "system",
  };

  const today = parseISO(LANDING_REFERENCE_ISO);
  const map = triage(tasks, settings, today);
  const totalHours = tasks.reduce((sum, t) => sum + t.estimatedHours, 0);

  let mustCount = 0;
  let laterCount = 0;
  let skipCount = 0;
  const items: Array<{ task: Task; result: TriageResult }> = [];

  for (const task of tasks) {
    const result = map.get(task.id);
    if (!result) continue;
    if (result.category === "must") mustCount += 1;
    else if (result.category === "later") laterCount += 1;
    else skipCount += 1;
    items.push({ task, result });
  }

  return {
    totalHours,
    capacityHours: clampedCapacity,
    mustCount,
    laterCount,
    skipCount,
    overloaded: totalHours > clampedCapacity,
    items,
  };
}
