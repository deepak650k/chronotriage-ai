// lib/storage.test.ts – Unit tests for resilient localStorage handling (per-user isolation)

import { describe, it, expect, beforeEach } from "vitest";
import {
  defaultState,
  loadState,
  saveState,
  resetState,
  userKey,
  migrateGuestToUser,
  buildAccountExportJson,
  parseBackupImport,
  stripSecretSettings,
} from "./storage";

function createMockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
  };
}

describe("storage", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMockStorage(),
      writable: true,
      configurable: true,
    });
  });

  it("returns defaultState when storage is empty (guest slot)", () => {
    expect(loadState()).toEqual(defaultState());
  });

  it("returns defaultState when storage contains corrupt JSON", () => {
    localStorage.setItem("chronotriage:v1", "{bad json!!!");
    expect(loadState()).toEqual(defaultState());
  });

  it("returns defaultState when storage has wrong version", () => {
    localStorage.setItem("chronotriage:v1", JSON.stringify({ version: 99, tasks: [] }));
    expect(loadState()).toEqual(defaultState());
  });

  it("saves, loads, and resets valid state (guest slot)", () => {
    const s = defaultState();
    s.settings.weeklyCapacityHours = 15;
    saveState(s);
    expect(loadState().settings.weeklyCapacityHours).toBe(15);
    resetState();
    expect(loadState()).toEqual(defaultState());
  });

  it("user slots are isolated from each other and from guest slot", () => {
    const userA = "user-aaa";
    const userB = "user-bbb";

    const stateA = defaultState();
    stateA.settings.weeklyCapacityHours = 10;
    saveState(stateA, userA);

    const stateB = defaultState();
    stateB.settings.weeklyCapacityHours = 30;
    saveState(stateB, userB);

    const guestState = defaultState();
    guestState.settings.weeklyCapacityHours = 5;
    saveState(guestState);

    expect(loadState(userA).settings.weeklyCapacityHours).toBe(10);
    expect(loadState(userB).settings.weeklyCapacityHours).toBe(30);
    expect(loadState().settings.weeklyCapacityHours).toBe(5);
  });

  it("userKey returns a stable namespaced key", () => {
    expect(userKey("abc123")).toBe("chronotriage:user:abc123:v1");
  });

  it("migrateGuestToUser copies guest tasks into new user slot and clears guest slot", () => {
    const guest = defaultState();
    guest.tasks = [{ id: "t1", title: "Essay", course: "English", dueDate: "2025-12-01", estimatedHours: 3, importance: 7, status: "todo", dependsOn: [], notes: "", userOverride: null, createdAt: new Date().toISOString() }];
    saveState(guest);

    migrateGuestToUser("user-new");

    const migrated = loadState("user-new");
    expect(migrated.tasks).toHaveLength(1);
    expect(migrated.tasks[0].id).toBe("t1");

    // Guest slot should be cleared after migration
    expect(loadState().tasks).toHaveLength(0);
  });

  it("migrateGuestToUser does NOT overwrite existing user data", () => {
    const userState = defaultState();
    userState.settings.weeklyCapacityHours = 42;
    saveState(userState, "existing-user");

    const guest = defaultState();
    guest.tasks = [{ id: "g1", title: "Guest task", course: "Math", dueDate: "2025-12-10", estimatedHours: 2, importance: 5, status: "todo", dependsOn: [], notes: "", userOverride: null, createdAt: new Date().toISOString() }];
    saveState(guest);

    migrateGuestToUser("existing-user");

    // User's data unchanged
    expect(loadState("existing-user").settings.weeklyCapacityHours).toBe(42);
    expect(loadState("existing-user").tasks).toHaveLength(0);
    // Guest slot still there (not cleared since migration was skipped)
    expect(loadState().tasks).toHaveLength(1);
  });

  it("buildAccountExportJson serializes profile, tasks, and omits verifiedEmailToken", () => {
    const s = defaultState();
    s.settings.reminderEmail = "aarav@college.edu";
    s.settings.verifiedReminderEmail = "aarav@college.edu";
    s.settings.verifiedEmailToken = "secret-hmac-token-should-not-export";
    s.tasks = [
      {
        id: "t1",
        title: "Physics lab",
        course: "Physics",
        dueDate: "2026-12-05",
        estimatedHours: 3,
        importance: 8,
        status: "todo",
        dependsOn: [],
        notes: "",
        userOverride: null,
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    ];

    const json = buildAccountExportJson({
      user: {
        id: "u1",
        name: "Aarav",
        email: "aarav@college.edu",
        dob: "2006-03-15",
        gender: "male",
        createdAt: "2026-11-28T00:00:00.000Z",
      },
      tasks: s.tasks,
      settings: s.settings,
      deletedAt: "2026-12-01T18:00:00.000Z",
    });

    const parsed = JSON.parse(json);
    expect(parsed.account.email).toBe("aarav@college.edu");
    expect(parsed.account.dob).toBe("2006-03-15");
    expect(parsed.tasks).toHaveLength(1);
    expect(parsed.settings.verifiedEmailToken).toBeUndefined();
    expect(json).not.toContain("secret-hmac-token-should-not-export");
  });

  it("parseBackupImport restores tasks and per-day settings cleanly and strips tokens", () => {
    const exported = defaultState();
    exported.settings.weeklyCapacityHours = 18;
    exported.settings.weekdayStudyHours = { sat: 6, sun: 5 };
    exported.settings.dailyOverrides = { "2026-12-10": 7 };
    exported.settings.dailyLoggedHours = { "2026-12-02": 1.5 };
    exported.settings.reminderEmail = "student@college.edu";
    exported.settings.verifiedReminderEmail = "student@college.edu";
    exported.settings.verifiedEmailToken = "should-always-be-stripped";
    exported.tasks = [
      {
        id: "task-1",
        title: "Mathematics Problem Set",
        course: "Mathematics",
        dueDate: "2026-12-05",
        estimatedHours: 2.5,
        importance: 7,
        status: "todo",
        dependsOn: [],
        notes: "Chapter 4",
        userOverride: null,
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    ];

    const safeOnly = { ...exported, settings: stripSecretSettings(exported.settings) };
    expect(JSON.stringify(safeOnly)).not.toContain("should-always-be-stripped");

    // Inject verified token inside JSON string to prove parseBackupImport strips it
    const res = parseBackupImport(JSON.stringify(exported));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.importedTasks).toBe(1);
    expect(res.state.tasks[0].title).toBe("Mathematics Problem Set");
    expect(res.state.settings.weeklyCapacityHours).toBe(18);
    expect(res.state.settings.weekdayStudyHours).toEqual({ sat: 6, sun: 5 });
    expect(res.state.settings.dailyOverrides).toEqual({ "2026-12-10": 7 });
    expect(res.state.settings.dailyLoggedHours).toEqual({ "2026-12-02": 1.5 });
    expect(res.state.settings.verifiedEmailToken).toBe("");
    expect(res.state.settings.verifiedReminderEmail).toBe("");

    expect(parseBackupImport("not-json").ok).toBe(false);
    expect(parseBackupImport(JSON.stringify({ hello: "world" })).ok).toBe(false);
  });
});
