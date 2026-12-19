// lib/supabase/cloudSync.ts – Cloud persistence for tasks and settings via Supabase Postgres

import type { AppState, Settings, Task } from "@/lib/types";
import { defaultSettings, sanitizeSettings, sanitizeTask } from "@/lib/storage";
import { getSupabaseClient } from "./client";

interface TaskRow {
  user_id: string;
  id: string;
  title: string;
  course: string;
  due_date: string;
  estimated_hours: number;
  importance: number;
  status: string;
  depends_on: string[];
  notes: string;
  user_override: string | null;
  created_at: string;
}

interface SettingsRow {
  user_id: string;
  weekly_capacity_hours: number;
  daily_study_hours: number;
  weekly_overrides: unknown;
  weekday_study_hours: unknown;
  daily_overrides: unknown;
  daily_logged_hours: unknown;
  reminder_email: string;
  voice_enabled: boolean;
  theme: string;
}

export function taskToRow(userId: string, task: Task): TaskRow {
  return {
    user_id: userId,
    id: task.id,
    title: task.title,
    course: task.course,
    due_date: task.dueDate,
    estimated_hours: task.estimatedHours,
    importance: task.importance,
    status: task.status,
    depends_on: task.dependsOn,
    notes: task.notes,
    user_override: task.userOverride,
    created_at: task.createdAt,
  };
}

export function rowToTask(row: Partial<TaskRow>): Task | null {
  return sanitizeTask({
    id: row.id,
    title: row.title,
    course: row.course,
    dueDate: row.due_date,
    estimatedHours: Number(row.estimated_hours),
    importance: Number(row.importance),
    status: row.status,
    dependsOn: row.depends_on,
    notes: row.notes,
    userOverride: row.user_override,
    createdAt: row.created_at,
  });
}

export function settingsToRow(userId: string, settings: Settings): SettingsRow {
  return {
    user_id: userId,
    weekly_capacity_hours: settings.weeklyCapacityHours,
    daily_study_hours: settings.dailyStudyHours,
    weekly_overrides: settings.weeklyOverrides ?? {},
    weekday_study_hours: settings.weekdayStudyHours ?? {},
    daily_overrides: settings.dailyOverrides ?? {},
    daily_logged_hours: settings.dailyLoggedHours ?? {},
    reminder_email: settings.reminderEmail ?? "",
    voice_enabled: settings.voiceEnabled,
    theme: settings.theme,
  };
}

export function rowToSettings(row: Partial<SettingsRow>): Settings {
  return sanitizeSettings({
    weeklyCapacityHours: Number(row.weekly_capacity_hours),
    dailyStudyHours: Number(row.daily_study_hours),
    weeklyOverrides: row.weekly_overrides,
    weekdayStudyHours: row.weekday_study_hours,
    dailyOverrides: row.daily_overrides,
    dailyLoggedHours: row.daily_logged_hours,
    reminderEmail: row.reminder_email,
    voiceEnabled: row.voice_enabled,
    theme: row.theme,
  });
}

/** Fetches tasks and settings from Supabase for the given signed-in user. */
export async function fetchCloudWorkspace(userId: string): Promise<
  | { ok: true; tasks: Task[]; settings: Settings | null }
  | { ok: false; error: string }
> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const [tasksRes, settingsRes] = await Promise.all([
    client
      .from("tasks")
      .select("user_id,id,title,course,due_date,estimated_hours,importance,status,depends_on,notes,user_override,created_at")
      .eq("user_id", userId)
      .order("due_date", { ascending: true }),
    client
      .from("user_settings")
      .select("user_id,weekly_capacity_hours,daily_study_hours,weekly_overrides,weekday_study_hours,daily_overrides,daily_logged_hours,reminder_email,voice_enabled,theme")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (tasksRes.error) return { ok: false, error: tasksRes.error.message };
  if (settingsRes.error) return { ok: false, error: settingsRes.error.message };

  const tasks: Task[] = [];
  for (const row of (tasksRes.data ?? []) as TaskRow[]) {
    const clean = rowToTask(row);
    if (clean) tasks.push(clean);
  }

  const settings = settingsRes.data
    ? rowToSettings(settingsRes.data as SettingsRow)
    : null;

  return { ok: true, tasks, settings };
}

/** Upserts one or more tasks for the signed-in user. */
export async function upsertCloudTasks(userId: string, tasks: Task[]): Promise<boolean> {
  if (tasks.length === 0) return true;
  const client = getSupabaseClient();
  if (!client) return false;

  const rows = tasks.map((t) => taskToRow(userId, t));
  const { error } = await client
    .from("tasks")
    .upsert(rows, { onConflict: "user_id,id" });
  return !error;
}

/** Deletes a single task row from Supabase. */
export async function deleteCloudTask(userId: string, taskId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const { error } = await client
    .from("tasks")
    .delete()
    .eq("user_id", userId)
    .eq("id", taskId);
  return !error;
}

/** Replaces the signed-in user's cloud tasks to match an imported backup or full reset. */
export async function replaceCloudTasks(userId: string, tasks: Task[]): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const { data: existing, error: listErr } = await client
    .from("tasks")
    .select("id")
    .eq("user_id", userId);
  if (listErr) return false;

  const nextIds = new Set(tasks.map((t) => t.id));
  const staleIds = ((existing ?? []) as Array<{ id: string }>)
    .map((r) => r.id)
    .filter((id) => !nextIds.has(id));

  if (staleIds.length > 0) {
    const { error: delErr } = await client
      .from("tasks")
      .delete()
      .eq("user_id", userId)
      .in("id", staleIds);
    if (delErr) return false;
  }

  return upsertCloudTasks(userId, tasks);
}

/** Upserts user settings (excluding ephemeral OTP proof tokens) into Supabase. */
export async function upsertCloudSettings(userId: string, settings: Settings): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const { error } = await client
    .from("user_settings")
    .upsert(settingsToRow(userId, settings), { onConflict: "user_id" });
  return !error;
}

/** Clears all tasks and resets settings for the signed-in user in Supabase. */
export async function clearCloudWorkspace(userId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;

  const { error: delErr } = await client
    .from("tasks")
    .delete()
    .eq("user_id", userId);
  if (delErr) return false;

  return upsertCloudSettings(userId, defaultSettings());
}

/** Merges/hydrates cloud workspace with local state on login/hydration. */
export async function syncOnConnect(
  userId: string,
  localState: AppState
): Promise<AppState | null> {
  const cloud = await fetchCloudWorkspace(userId);
  if (!cloud.ok) return null;

  const hasCloudTasks = cloud.tasks.length > 0;
  const hasCloudSettings = cloud.settings !== null;

  // First-time cloud user with local tasks: push local tasks/settings up so nothing is lost.
  if (!hasCloudTasks && !hasCloudSettings && localState.tasks.length > 0) {
    await Promise.all([
      upsertCloudTasks(userId, localState.tasks),
      upsertCloudSettings(userId, localState.settings),
    ]);
    return localState;
  }

  if (!hasCloudTasks && !hasCloudSettings) {
    await upsertCloudSettings(userId, localState.settings);
    return localState;
  }

  // Merge verified OTP reminder proof kept locally if reminder email matches
  const baseSettings = cloud.settings ?? localState.settings;
  const sameReminderEmail =
    baseSettings.reminderEmail.trim().toLowerCase() ===
    (localState.settings.verifiedReminderEmail ?? "").trim().toLowerCase();

  const mergedSettings: Settings = {
    ...baseSettings,
    ...(sameReminderEmail && localState.settings.verifiedEmailToken
      ? {
          verifiedReminderEmail: localState.settings.verifiedReminderEmail,
          verifiedEmailToken: localState.settings.verifiedEmailToken,
        }
      : {}),
  };

  if (!hasCloudTasks && localState.tasks.length > 0) {
    await upsertCloudTasks(userId, localState.tasks);
    return { version: 1, tasks: localState.tasks, settings: mergedSettings };
  }

  return {
    version: 1,
    tasks: cloud.tasks,
    settings: mergedSettings,
  };
}
