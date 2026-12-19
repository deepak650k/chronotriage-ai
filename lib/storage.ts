// lib/storage.ts – localStorage wrapper with per-user data isolation.
// Each signed-in user's data lives at "chronotriage:user:<userId>:v1".
// Unauthenticated / guest data stays at the legacy "chronotriage:v1" key.
// All public functions accept an optional userId so the caller decides the slot.

import type {
  AppState,
  Category,
  Settings,
  Status,
  Task,
  WeekCapacityOverride,
  WeekdayKey,
} from "./types";
import type { UserProfile } from "./auth";

/** The guest / anonymous data key (unchanged for backward compatibility). */
const GUEST_KEY = "chronotriage:v1";

/** Returns the localStorage key for a signed-in user's data. */
export function userKey(userId: string): string {
  return `chronotriage:user:${userId}:v1`;
}

/** Returns the active storage key: per-user when userId is provided, guest otherwise. */
function activeKey(userId?: string): string {
  return userId ? userKey(userId) : GUEST_KEY;
}

export function defaultSettings(): Settings {
  return {
    weeklyCapacityHours: 20,
    dailyStudyHours: 3,
    weeklyOverrides: {},
    weekdayStudyHours: {},
    dailyOverrides: {},
    dailyLoggedHours: {},
    reminderEmail: "",
    verifiedReminderEmail: "",
    verifiedEmailToken: "",
    voiceEnabled: true,
    theme: "system",
  };
}

export function defaultState(): AppState {
  return { version: 1, tasks: [], settings: defaultSettings() };
}

/** Returns true only when reminderEmail is non-empty and matches the verified address + token. */
export function isReminderEmailVerified(settings: Settings): boolean {
  const email = settings.reminderEmail.trim().toLowerCase();
  if (!email) return false;
  return Boolean(
    settings.verifiedEmailToken &&
      settings.verifiedReminderEmail?.trim().toLowerCase() === email
  );
}

/** Loads app state for the given user (or guest if no userId). */
export function loadState(userId?: string): AppState {
  try {
    const raw = localStorage.getItem(activeKey(userId));
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as AppState;
    return parsed && parsed.version === 1 ? parsed : defaultState();
  } catch {
    return defaultState();
  }
}

/** Persists app state for the given user (or guest if no userId). */
export function saveState(s: AppState, userId?: string): void {
  try {
    localStorage.setItem(activeKey(userId), JSON.stringify(s));
  } catch {
    // quota exceeded or private mode – silently ignore
  }
}

/** Clears app state for the given user (or guest if no userId). */
export function resetState(userId?: string): void {
  try {
    localStorage.removeItem(activeKey(userId));
  } catch {
    // ignore
  }
}

/**
 * Migrates guest tasks into a newly-registered user's slot if the user has no
 * data yet, then clears the guest slot. Safe to call multiple times.
 */
export function migrateGuestToUser(userId: string): void {
  try {
    const userSlot = localStorage.getItem(userKey(userId));
    if (userSlot) return; // User already has saved data – do not overwrite.

    const guestRaw = localStorage.getItem(GUEST_KEY);
    if (!guestRaw) return; // Nothing to migrate.

    const guest = JSON.parse(guestRaw) as AppState;
    if (!guest || guest.version !== 1 || guest.tasks.length === 0) return;

    // Copy guest tasks into user's slot, preserve settings defaults.
    const userState: AppState = {
      ...guest,
      settings: { ...defaultSettings(), theme: guest.settings?.theme ?? "system" },
    };
    localStorage.setItem(userKey(userId), JSON.stringify(userState));
    localStorage.removeItem(GUEST_KEY); // Guest slot cleaned up after migration.
  } catch {
    // Migration is best-effort; never block registration on errors.
  }
}

const VALID_STATUSES = new Set<Status>(["todo", "in_progress", "done", "skipped"]);
const VALID_CATEGORIES = new Set<Category>(["must", "later", "skip"]);
const VALID_THEMES = new Set<Settings["theme"]>(["light", "dark", "system"]);
const VALID_WEEKDAYS = new Set<WeekdayKey>(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeNumberMap(
  raw: unknown,
  keyPattern: RegExp,
  min: number,
  max: number
): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!keyPattern.test(k)) continue;
    if (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max) {
      out[k] = v;
    }
  }
  return out;
}

/** Strips verified email proof tokens before serializing settings for export or import. */
export function stripSecretSettings(settings: Settings): Omit<Settings, "verifiedEmailToken" | "verifiedReminderEmail"> {
  const { verifiedEmailToken: _token, verifiedReminderEmail: _vEmail, ...safeSettings } = settings;
  void _token;
  void _vEmail;
  return safeSettings;
}

/** Sanitizes an untrusted task payload, returning null if required fields are invalid. */
export function sanitizeTask(raw: unknown): Task | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const t = raw as Record<string, unknown>;
  const title = typeof t.title === "string" ? t.title.trim().slice(0, 80) : "";
  const dueDate = typeof t.dueDate === "string" ? t.dueDate.trim() : "";
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;

  const status =
    typeof t.status === "string" && VALID_STATUSES.has(t.status as Status)
      ? (t.status as Status)
      : "todo";
  const userOverride =
    typeof t.userOverride === "string" && VALID_CATEGORIES.has(t.userOverride as Category)
      ? (t.userOverride as Category)
      : null;

  return {
    id: typeof t.id === "string" && t.id.trim() ? t.id.trim() : crypto.randomUUID(),
    title,
    course: typeof t.course === "string" ? t.course.trim().slice(0, 40) : "",
    dueDate,
    estimatedHours: clampNumber(t.estimatedHours, 0.5, 40, 1),
    importance: Math.round(clampNumber(t.importance, 1, 10, 5)),
    status,
    dependsOn: Array.isArray(t.dependsOn)
      ? t.dependsOn.filter((d): d is string => typeof d === "string").slice(0, 20)
      : [],
    notes: typeof t.notes === "string" ? t.notes.slice(0, 500) : "",
    userOverride,
    createdAt:
      typeof t.createdAt === "string" && t.createdAt.trim()
        ? t.createdAt
        : new Date().toISOString(),
  };
}

/** Sanitizes an untrusted settings object into a valid Settings structure. */
export function sanitizeSettings(raw: unknown): Settings {
  const defaults = defaultSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaults;
  const rawSettings = raw as Record<string, unknown>;

  const weeklyOverrides: Record<string, WeekCapacityOverride> = {};
  if (rawSettings.weeklyOverrides && typeof rawSettings.weeklyOverrides === "object") {
    for (const [wk, val] of Object.entries(rawSettings.weeklyOverrides)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(wk) || !val || typeof val !== "object") continue;
      const ov = val as Record<string, unknown>;
      const nextOv: WeekCapacityOverride = {};
      if (typeof ov.weeklyCapacityHours === "number" && ov.weeklyCapacityHours >= 1 && ov.weeklyCapacityHours <= 80) {
        nextOv.weeklyCapacityHours = ov.weeklyCapacityHours;
      }
      if (typeof ov.dailyStudyHours === "number" && ov.dailyStudyHours >= 0.5 && ov.dailyStudyHours <= 16) {
        nextOv.dailyStudyHours = ov.dailyStudyHours;
      }
      if (nextOv.weeklyCapacityHours !== undefined || nextOv.dailyStudyHours !== undefined) {
        weeklyOverrides[wk] = nextOv;
      }
    }
  }

  const weekdayStudyHours: Partial<Record<WeekdayKey, number>> = {};
  if (rawSettings.weekdayStudyHours && typeof rawSettings.weekdayStudyHours === "object") {
    for (const [wd, hrs] of Object.entries(rawSettings.weekdayStudyHours)) {
      if (!VALID_WEEKDAYS.has(wd as WeekdayKey)) continue;
      if (typeof hrs === "number" && Number.isFinite(hrs) && hrs >= 0.5 && hrs <= 16) {
        weekdayStudyHours[wd as WeekdayKey] = hrs;
      }
    }
  }

  return {
    weeklyCapacityHours: clampNumber(
      rawSettings.weeklyCapacityHours,
      1,
      80,
      defaults.weeklyCapacityHours
    ),
    dailyStudyHours: clampNumber(
      rawSettings.dailyStudyHours,
      0.5,
      16,
      defaults.dailyStudyHours
    ),
    weeklyOverrides,
    weekdayStudyHours,
    dailyOverrides: sanitizeNumberMap(rawSettings.dailyOverrides, /^\d{4}-\d{2}-\d{2}$/, 0.5, 16),
    dailyLoggedHours: sanitizeNumberMap(rawSettings.dailyLoggedHours, /^\d{4}-\d{2}-\d{2}$/, 0, 24),
    reminderEmail:
      typeof rawSettings.reminderEmail === "string"
        ? rawSettings.reminderEmail.trim().slice(0, 254)
        : "",
    verifiedReminderEmail: "",
    verifiedEmailToken: "",
    voiceEnabled:
      typeof rawSettings.voiceEnabled === "boolean"
        ? rawSettings.voiceEnabled
        : defaults.voiceEnabled,
    theme:
      typeof rawSettings.theme === "string" && VALID_THEMES.has(rawSettings.theme as Settings["theme"])
        ? (rawSettings.theme as Settings["theme"])
        : defaults.theme,
  };
}

/** Validates and normalizes an exported ChronoTriage JSON backup (`chronotriage-backup.json` or `chronotriage-account-data.json`). */
export function parseBackupImport(
  rawJson: string
): { ok: true; state: AppState; importedTasks: number } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "File is not valid JSON." };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Backup file format is invalid." };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.tasks) || !obj.settings || typeof obj.settings !== "object") {
    return { ok: false, error: "Backup file must include tasks and settings." };
  }

  const sanitizedTasks: Task[] = [];
  for (const item of obj.tasks.slice(0, 500)) {
    const task = sanitizeTask(item);
    if (task) sanitizedTasks.push(task);
  }

  const settings = sanitizeSettings(obj.settings);

  return {
    ok: true,
    state: { version: 1, tasks: sanitizedTasks, settings },
    importedTasks: sanitizedTasks.length,
  };
}

/**
 * Serializes a student's complete non-secret profile, settings, and tasks
 * for email attachment / downloadable backup upon account deletion.
 */
export function buildAccountExportJson(params: {
  user: UserProfile;
  tasks: Task[];
  settings: Settings;
  deletedAt?: string;
}): string {
  const safeSettings = stripSecretSettings(params.settings);

  return JSON.stringify(
    {
      app: "ChronoTriage AI",
      exportedAt: params.deletedAt ?? new Date().toISOString(),
      account: {
        id: params.user.id,
        name: params.user.name,
        email: params.user.email,
        ...(params.user.dob ? { dob: params.user.dob } : {}),
        ...(params.user.gender ? { gender: params.user.gender } : {}),
        createdAt: params.user.createdAt,
      },
      settings: safeSettings,
      tasks: params.tasks,
    },
    null,
    2
  );
}
