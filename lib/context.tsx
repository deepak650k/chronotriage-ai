// lib/context.tsx – AppProvider: global state via useReducer + localStorage + Supabase cloud sync

"use client";

import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useState,
} from "react";
import type { AppState, AppAction, Task, Settings, TriageResult } from "./types";
import { defaultState, loadState, saveState, resetState, migrateGuestToUser } from "./storage";
import {
  getSessionUser,
  clearSessionUser,
  loginAccount,
  registerAccount,
  updateAccountProfile,
  changeAccountPassword,
  verifyAccountPassword,
  deleteAccount as deleteStoredAccount,
  type UserProfile,
  type Gender,
} from "./auth";
import { getSupabaseClient, isSupabaseConfigured } from "./supabase/client";
import {
  supabaseChangePassword,
  supabaseDeleteAccount,
  supabaseGetCurrentUser,
  supabaseLogin,
  supabaseLogout,
  supabaseRegister,
  supabaseUpdateProfile,
  supabaseVerifyPassword,
} from "./supabase/auth";
import {
  deleteCloudTask,
  syncOnConnect,
  upsertCloudSettings,
  upsertCloudTasks,
} from "./supabase/cloudSync";
import { triage } from "./triage";
import { createDemoTasks } from "./demoData";

export type SyncStatus = "local" | "syncing" | "synced" | "error";

interface StoreState {
  app: AppState;
  isLoaded: boolean;
  today: Date | null;
  user: UserProfile | null;
}

type StoreAction =
  | (AppAction & { user?: UserProfile | null })
  | { type: "SET_USER"; user: UserProfile | null };

function reducer(store: StoreState, action: StoreAction): StoreState {
  const state = store.app;
  switch (action.type) {
    case "HYDRATE":
      return {
        app: action.state,
        isLoaded: true,
        today: new Date(),
        user: action.user ?? null,
      };
    case "SET_USER":
      return { ...store, user: action.user };
    case "ADD_TASK":
      return { ...store, app: { ...state, tasks: [...state.tasks, action.task] } };
    case "UPDATE_TASK":
      return {
        ...store,
        app: {
          ...state,
          tasks: state.tasks.map((t) => (t.id === action.task.id ? action.task : t)),
        },
      };
    case "DELETE_TASK":
      return {
        ...store,
        app: { ...state, tasks: state.tasks.filter((t) => t.id !== action.id) },
      };
    case "SET_STATUS":
      return {
        ...store,
        app: {
          ...state,
          tasks: state.tasks.map((t) =>
            t.id === action.id ? { ...t, status: action.status } : t
          ),
        },
      };
    case "SET_OVERRIDE":
      return {
        ...store,
        app: {
          ...state,
          tasks: state.tasks.map((t) =>
            t.id === action.id ? { ...t, userOverride: action.category } : t
          ),
        },
      };
    case "UPDATE_SETTINGS":
      return {
        ...store,
        app: { ...state, settings: { ...state.settings, ...action.settings } },
      };
    case "LOAD_DEMO":
      return {
        ...store,
        app: { ...state, tasks: [...state.tasks, ...action.tasks] },
      };
    case "RESET":
      return { ...store, app: defaultState() };
    default:
      return store;
  }
}

interface AppContextValue {
  state: AppState;
  triageResults: Map<string, TriageResult>;
  dispatch: React.Dispatch<AppAction>;
  loadDemo: () => number;
  reset: () => void;
  addTask: (task: Omit<Task, "id" | "createdAt">) => Task;
  updateTask: (task: Task) => void;
  deleteTask: (id: string) => void;
  updateSettings: (settings: Partial<Settings>) => void;
  importBackup: (nextState: AppState) => void;
  user: UserProfile | null;
  cloudEnabled: boolean;
  syncStatus: SyncStatus;
  needsEmailConfirmation: boolean;
  login: (
    email: string,
    password: string,
    useForReminders?: boolean
  ) => Promise<{ ok: true; user: UserProfile } | { ok: false; error: string }>;
  register: (
    name: string,
    email: string,
    password: string,
    useForReminders?: boolean,
    profile?: { dob?: string; gender?: Gender; verifiedEmailToken?: string }
  ) => Promise<{ ok: true; user: UserProfile } | { ok: false; error: string }>;
  updateProfile: (patch: {
    name?: string;
    dob?: string;
    gender?: Gender;
  }) => Promise<{ ok: true; user: UserProfile } | { ok: false; error: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  verifyPassword: (
    password: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  deleteAccount: (
    password: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => void;
  isLoaded: boolean;
  today: Date | null;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [store, dispatch] = useReducer(reducer, null, () => ({
    app: defaultState(),
    isLoaded: false,
    today: null,
    user: null,
  }));
  const { app: state, isLoaded, today, user } = store;

  const cloudEnabled = isSupabaseConfigured();
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("local");
  const [needsEmailConfirmation, setNeedsEmailConfirmation] = useState(false);

  const cloudSessionActiveRef = useRef(false);
  const prevSyncedRef = useRef<{ userId: string; state: AppState } | null>(null);
  const settingsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate immediately from localStorage, then sync with Supabase if signed in
  useEffect(() => {
    let active = true;
    const sessionUser = getSessionUser();
    const loaded = loadState(sessionUser?.id);
    dispatch({ type: "HYDRATE", state: loaded, user: sessionUser });

    if (!cloudEnabled) return () => { active = false; };

    void (async () => {
      const cloudUser = await supabaseGetCurrentUser();
      if (!active || !cloudUser) return;

      cloudSessionActiveRef.current = true;
      setSyncStatus("syncing");
      const localSlot = loadState(cloudUser.id);
      const syncedState = await syncOnConnect(cloudUser.id, localSlot);
      if (!active) return;

      if (syncedState) {
        prevSyncedRef.current = { userId: cloudUser.id, state: syncedState };
        dispatch({ type: "HYDRATE", state: syncedState, user: cloudUser });
        setSyncStatus("synced");
      } else {
        prevSyncedRef.current = { userId: cloudUser.id, state: localSlot };
        dispatch({ type: "HYDRATE", state: localSlot, user: cloudUser });
        setSyncStatus("error");
      }
    })();

    return () => {
      active = false;
    };
  }, [cloudEnabled]);

  // Save to localStorage whenever state changes
  useEffect(() => {
    if (!isLoaded) return;
    saveState(state, user?.id);
  }, [state, isLoaded, user?.id]);

  // Sync mutations incrementally to Supabase when a cloud session is active
  useEffect(() => {
    if (!isLoaded || !user || !cloudEnabled || !cloudSessionActiveRef.current) return;

    const prev = prevSyncedRef.current;
    if (!prev || prev.userId !== user.id) {
      prevSyncedRef.current = { userId: user.id, state };
      return;
    }

    const prevTasksMap = new Map(prev.state.tasks.map((t) => [t.id, t]));
    const currTasksMap = new Map(state.tasks.map((t) => [t.id, t]));

    const changedTasks = state.tasks.filter((t) => prevTasksMap.get(t.id) !== t);
    const removedIds = prev.state.tasks
      .filter((t) => !currTasksMap.has(t.id))
      .map((t) => t.id);
    const settingsChanged = prev.state.settings !== state.settings;

    prevSyncedRef.current = { userId: user.id, state };

    if (changedTasks.length === 0 && removedIds.length === 0 && !settingsChanged) return;

    if (changedTasks.length > 0 || removedIds.length > 0) {
      void (async () => {
        setSyncStatus("syncing");
        const results = await Promise.all([
          changedTasks.length > 0 ? upsertCloudTasks(user.id, changedTasks) : true,
          ...removedIds.map((id) => deleteCloudTask(user.id, id)),
        ]);
        setSyncStatus(results.every(Boolean) ? "synced" : "error");
      })();
    }

    if (settingsChanged) {
      if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
      const snapshotSettings = state.settings;
      const targetUserId = user.id;
      settingsTimerRef.current = setTimeout(() => {
        void (async () => {
          setSyncStatus("syncing");
          const ok = await upsertCloudSettings(targetUserId, snapshotSettings);
          setSyncStatus(ok ? "synced" : "error");
        })();
      }, 350);
    }
  }, [state, isLoaded, user, cloudEnabled]);

  useEffect(() => {
    return () => {
      if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
    };
  }, []);

  // Apply light/dark theme class on <html>
  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    const applyTheme = () => {
      const theme = state.settings.theme;
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const isDark = theme === "dark" || (theme === "system" && prefersDark);
      root.classList.toggle("dark", isDark);
    };
    applyTheme();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", applyTheme);
    return () => mq.removeEventListener("change", applyTheme);
  }, [state.settings.theme]);

  const triageResults = useMemo(
    () => (today ? triage(state.tasks, state.settings, today) : new Map<string, TriageResult>()),
    [state.tasks, state.settings, today]
  );

  const loadDemo = useCallback(() => {
    const demos = createDemoTasks();
    const existingIds = new Set(state.tasks.map((t) => t.id));
    const newTasks = demos.filter((d) => !existingIds.has(d.id));
    if (newTasks.length > 0) {
      dispatch({ type: "LOAD_DEMO", tasks: newTasks });
    }
    return newTasks.length;
  }, [state.tasks]);

  const reset = useCallback(() => {
    resetState(user?.id);
    dispatch({ type: "RESET" });
  }, [user?.id]);

  const addTask = useCallback((taskData: Omit<Task, "id" | "createdAt">) => {
    const task: Task = {
      ...taskData,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: "ADD_TASK", task });
    return task;
  }, []);

  const updateTask = useCallback((task: Task) => {
    dispatch({ type: "UPDATE_TASK", task });
  }, []);

  const deleteTask = useCallback((id: string) => {
    dispatch({ type: "DELETE_TASK", id });
  }, []);

  const updateSettings = useCallback((settings: Partial<Settings>) => {
    dispatch({ type: "UPDATE_SETTINGS", settings });
  }, []);

  const importBackup = useCallback(
    (nextState: AppState) => {
      dispatch({ type: "HYDRATE", state: nextState, user });
    },
    [user]
  );

  const login = useCallback(
    async (email: string, password: string, useForReminders = true) => {
      if (cloudEnabled) {
        const res = await supabaseLogin({ email, password });
        if (!res.ok) return res;

        setNeedsEmailConfirmation(Boolean(res.needsEmailConfirmation));
        const client = getSupabaseClient();
        const sessionCheck = client ? await client.auth.getSession() : null;
        const hasSession = Boolean(sessionCheck?.data.session);
        cloudSessionActiveRef.current = hasSession;

        const localSlot = loadState(res.user.id);
        let nextState = localSlot;
        if (hasSession) {
          setSyncStatus("syncing");
          const synced = await syncOnConnect(res.user.id, localSlot);
          if (synced) {
            nextState = synced;
            setSyncStatus("synced");
          } else {
            setSyncStatus("error");
          }
        } else {
          setSyncStatus("local");
        }

        if (useForReminders && !nextState.settings.reminderEmail) {
          nextState = {
            ...nextState,
            settings: { ...nextState.settings, reminderEmail: res.user.email },
          };
        }

        prevSyncedRef.current = { userId: res.user.id, state: nextState };
        dispatch({ type: "HYDRATE", state: nextState, user: res.user });
        return { ok: true as const, user: res.user };
      }

      const res = await loginAccount({ email, password });
      if (!res.ok) return res;
      const userState = loadState(res.user.id);
      dispatch({ type: "HYDRATE", state: userState, user: res.user });
      if (useForReminders) {
        dispatch({ type: "UPDATE_SETTINGS", settings: { reminderEmail: res.user.email } });
      }
      return res;
    },
    [cloudEnabled]
  );

  const register = useCallback(
    async (
      name: string,
      email: string,
      password: string,
      useForReminders = true,
      profile?: { dob?: string; gender?: Gender; verifiedEmailToken?: string }
    ) => {
      if (cloudEnabled) {
        const res = await supabaseRegister({
          name,
          email,
          password,
          dob: profile?.dob,
          gender: profile?.gender,
        });
        if (!res.ok) return res;

        setNeedsEmailConfirmation(res.needsEmailConfirmation);
        migrateGuestToUser(res.user.id);
        let userState = loadState(res.user.id);

        if (useForReminders || profile?.verifiedEmailToken) {
          userState = {
            ...userState,
            settings: {
              ...userState.settings,
              ...(useForReminders ? { reminderEmail: res.user.email } : {}),
              ...(profile?.verifiedEmailToken
                ? {
                    verifiedReminderEmail: res.user.email,
                    verifiedEmailToken: profile.verifiedEmailToken,
                  }
                : {}),
            },
          };
        }

        if (!res.needsEmailConfirmation) {
          cloudSessionActiveRef.current = true;
          setSyncStatus("syncing");
          const synced = await syncOnConnect(res.user.id, userState);
          if (synced) {
            userState = synced;
            setSyncStatus("synced");
          } else {
            setSyncStatus("error");
          }
        } else {
          cloudSessionActiveRef.current = false;
          setSyncStatus("local");
        }

        prevSyncedRef.current = { userId: res.user.id, state: userState };
        dispatch({ type: "HYDRATE", state: userState, user: res.user });
        return { ok: true as const, user: res.user };
      }

      const res = await registerAccount({
        name,
        email,
        password,
        dob: profile?.dob,
        gender: profile?.gender,
      });
      if (!res.ok) return res;
      migrateGuestToUser(res.user.id);
      const userState = loadState(res.user.id);
      dispatch({ type: "HYDRATE", state: userState, user: res.user });
      if (useForReminders || profile?.verifiedEmailToken) {
        dispatch({
          type: "UPDATE_SETTINGS",
          settings: {
            ...(useForReminders ? { reminderEmail: res.user.email } : {}),
            ...(profile?.verifiedEmailToken
              ? {
                  verifiedReminderEmail: res.user.email,
                  verifiedEmailToken: profile.verifiedEmailToken,
                }
              : {}),
          },
        });
      }
      return res;
    },
    [cloudEnabled]
  );

  const updateProfile = useCallback(
    async (patch: {
      name?: string;
      dob?: string;
      gender?: Gender;
    }): Promise<{ ok: true; user: UserProfile } | { ok: false; error: string }> => {
      if (!user) return { ok: false, error: "Sign in first to edit your profile." };

      if (cloudEnabled && cloudSessionActiveRef.current) {
        const res = await supabaseUpdateProfile({
          userId: user.id,
          email: user.email,
          name: patch.name ?? user.name,
          dob: patch.dob ?? user.dob,
          gender: patch.gender ?? user.gender,
          createdAt: user.createdAt,
        });
        if (res.ok) {
          dispatch({ type: "SET_USER", user: res.user });
        }
        return res;
      }

      const res = updateAccountProfile({ email: user.email, ...patch });
      if (res.ok) {
        dispatch({ type: "SET_USER", user: res.user });
      }
      return res;
    },
    [user, cloudEnabled]
  );

  const changePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!user) return { ok: false, error: "Sign in first to change your password." };
      if (cloudEnabled && cloudSessionActiveRef.current) {
        return supabaseChangePassword({
          email: user.email,
          currentPassword,
          newPassword,
        });
      }
      return changeAccountPassword({
        email: user.email,
        currentPassword,
        newPassword,
      });
    },
    [user, cloudEnabled]
  );

  const verifyPassword = useCallback(
    async (password: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!user) return { ok: false, error: "Sign in first." };
      if (cloudEnabled && cloudSessionActiveRef.current) {
        return supabaseVerifyPassword({ email: user.email, password });
      }
      return verifyAccountPassword({ email: user.email, password });
    },
    [user, cloudEnabled]
  );

  const switchToGuestSession = useCallback(() => {
    cloudSessionActiveRef.current = false;
    prevSyncedRef.current = null;
    setSyncStatus("local");
    setNeedsEmailConfirmation(false);
    clearSessionUser();
    const guestState = loadState(undefined);
    dispatch({ type: "HYDRATE", state: guestState, user: null });
    dispatch({
      type: "UPDATE_SETTINGS",
      settings: { verifiedReminderEmail: "", verifiedEmailToken: "" },
    });
  }, []);

  const logout = useCallback(() => {
    if (cloudEnabled) {
      void supabaseLogout();
    }
    switchToGuestSession();
  }, [cloudEnabled, switchToGuestSession]);

  const deleteAccount = useCallback(
    async (password: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!user) return { ok: false, error: "Sign in first to delete your account." };

      if (cloudEnabled && cloudSessionActiveRef.current) {
        const res = await supabaseDeleteAccount({
          userId: user.id,
          email: user.email,
          password,
        });
        if (!res.ok) return res;
        resetState(user.id);
        switchToGuestSession();
        return { ok: true };
      }

      const res = await deleteStoredAccount({ email: user.email, password });
      if (!res.ok) return res;
      resetState(res.userId);
      switchToGuestSession();
      return { ok: true };
    },
    [user, cloudEnabled, switchToGuestSession]
  );

  return (
    <AppContext.Provider
      value={{
        state,
        triageResults,
        dispatch,
        loadDemo,
        reset,
        addTask,
        updateTask,
        deleteTask,
        updateSettings,
        importBackup,
        user,
        cloudEnabled,
        syncStatus,
        needsEmailConfirmation,
        login,
        register,
        updateProfile,
        changePassword,
        verifyPassword,
        deleteAccount,
        logout,
        isLoaded,
        today,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
