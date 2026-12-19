// lib/supabase/cloudSync.test.ts – Unit tests for Supabase config & cloud row mappers

import { afterEach, describe, expect, it } from "vitest";
import { getSupabaseConfig, isSupabaseConfigured } from "./client";
import {
  rowToSettings,
  rowToTask,
  settingsToRow,
  taskToRow,
} from "./cloudSync";
import { defaultSettings } from "@/lib/storage";
import type { Task } from "@/lib/types";

describe("Supabase config helpers", () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevPub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevPub;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
  });

  it("returns null cleanly when env vars are unset", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    expect(getSupabaseConfig()).toBeNull();
    expect(isSupabaseConfigured()).toBe(false);
  });

  it("supports publishable key and legacy anon key alias", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    expect(getSupabaseConfig()).toEqual({
      url: "https://example.supabase.co",
      key: "sb_publishable_test",
    });
    expect(isSupabaseConfigured()).toBe(true);

    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJ_legacy_anon";
    expect(getSupabaseConfig()).toEqual({
      url: "https://example.supabase.co",
      key: "eyJ_legacy_anon",
    });
  });
});

describe("Supabase task & settings row mappers", () => {
  it("round-trips demo and UUID tasks through Postgres rows safely", () => {
    const task: Task = {
      id: "demo-1",
      title: "Mathematics assignment 4",
      course: "Mathematics",
      dueDate: "2026-12-22",
      estimatedHours: 4,
      importance: 9,
      status: "in_progress",
      dependsOn: ["demo-0"],
      notes: "Focus on chapter 4.",
      userOverride: "must",
      createdAt: "2026-12-20T00:00:00.000Z",
    };

    const row = taskToRow("user-123", task);
    expect(row.user_id).toBe("user-123");
    expect(row.due_date).toBe("2026-12-22");
    expect(row.estimated_hours).toBe(4);

    const decoded = rowToTask(row);
    expect(decoded).toEqual(task);
  });

  it("round-trips settings and excludes ephemeral OTP tokens", () => {
    const settings = {
      ...defaultSettings(),
      weeklyCapacityHours: 24,
      dailyStudyHours: 4.5,
      weekdayStudyHours: { mon: 3, sat: 6 },
      dailyOverrides: { "2026-12-21": 5 },
      dailyLoggedHours: { "2026-12-20": 2.5 },
      reminderEmail: "student@example.com",
      verifiedReminderEmail: "student@example.com",
      verifiedEmailToken: "secret-hmac-token",
      voiceEnabled: false,
      theme: "light" as const,
    };

    const row = settingsToRow("user-123", settings);
    expect(JSON.stringify(row)).not.toContain("secret-hmac-token");

    const decoded = rowToSettings(row);
    expect(decoded.weeklyCapacityHours).toBe(24);
    expect(decoded.dailyStudyHours).toBe(4.5);
    expect(decoded.weekdayStudyHours).toEqual({ mon: 3, sat: 6 });
    expect(decoded.dailyOverrides).toEqual({ "2026-12-21": 5 });
    expect(decoded.dailyLoggedHours).toEqual({ "2026-12-20": 2.5 });
    expect(decoded.reminderEmail).toBe("student@example.com");
    expect(decoded.verifiedEmailToken).toBe("");
    expect(decoded.voiceEnabled).toBe(false);
    expect(decoded.theme).toBe("light");
  });
});
