// lib/focusContext.tsx – Global Focus / Pomodoro timer synced with dailyLoggedHours

"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { format } from "date-fns";
import { useApp } from "./context";
import { useToast } from "@/components/Toast";
import {
  addStudiedHours,
  computeLoggedHoursDelta,
  formatTimerClock,
  playFocusChime,
} from "./focus";
import type { Task } from "./types";

const FOCUS_STORAGE_KEY = "chronotriage:focus-timer:v1";

export type TimerStatus = "idle" | "running" | "paused";

interface FocusSession {
  taskId: string;
  taskTitle: string;
  totalSeconds: number;
  endAtMs: number | null; // wall-clock timestamp when status === "running"
  pausedRemainingSeconds: number;
  status: TimerStatus;
}

interface FocusContextValue {
  activeTaskId: string | null;
  activeTaskTitle: string | null;
  status: TimerStatus;
  remainingSeconds: number;
  totalSeconds: number;
  elapsedSeconds: number;
  startFocus: (task: Pick<Task, "id" | "title" | "status">, minutes: number) => void;
  pauseFocus: () => void;
  resumeFocus: () => void;
  extendFocus: (extraMinutes: number) => void;
  finishAndLog: () => void;
  cancelFocus: () => void;
}

const IDLE_SESSION: FocusSession = {
  taskId: "",
  taskTitle: "",
  totalSeconds: 0,
  endAtMs: null,
  pausedRemainingSeconds: 0,
  status: "idle",
};

const FocusContext = createContext<FocusContextValue | null>(null);

function loadStoredSession(): FocusSession {
  try {
    const raw = localStorage.getItem(FOCUS_STORAGE_KEY);
    if (!raw) return IDLE_SESSION;
    const parsed = JSON.parse(raw) as Partial<FocusSession>;
    if (!parsed.taskId || !parsed.totalSeconds || parsed.status === "idle") {
      return IDLE_SESSION;
    }
    return {
      taskId: parsed.taskId,
      taskTitle: parsed.taskTitle ?? "Study session",
      totalSeconds: parsed.totalSeconds,
      endAtMs: typeof parsed.endAtMs === "number" ? parsed.endAtMs : null,
      pausedRemainingSeconds:
        typeof parsed.pausedRemainingSeconds === "number"
          ? parsed.pausedRemainingSeconds
          : parsed.totalSeconds,
      status: parsed.status === "running" ? "running" : "paused",
    };
  } catch {
    return IDLE_SESSION;
  }
}

function saveStoredSession(session: FocusSession): void {
  try {
    if (session.status === "idle") {
      localStorage.removeItem(FOCUS_STORAGE_KEY);
    } else {
      localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export function FocusProvider({ children }: { children: React.ReactNode }) {
  const { state, dispatch, updateSettings } = useApp();
  const { showToast } = useToast();

  const [session, setSession] = useState<FocusSession>(IDLE_SESSION);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const completingRef = useRef(false);
  const baseTitleRef = useRef<string | null>(null);

  // Hydrate any in-progress focus session on mount (async so SSR HTML matches cleanly)
  useEffect(() => {
    const id = setTimeout(() => {
      const stored = loadStoredSession();
      if (stored.status !== "idle") {
        setSession(stored);
        setNowMs(Date.now());
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // Persist changes
  useEffect(() => {
    saveStoredSession(session);
  }, [session]);

  // Tick once per second while running
  useEffect(() => {
    if (session.status !== "running") return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [session.status]);

  const remainingSeconds =
    session.status === "idle"
      ? 0
      : session.status === "running" && session.endAtMs !== null
      ? Math.max(0, Math.ceil((session.endAtMs - nowMs) / 1000))
      : Math.max(0, session.pausedRemainingSeconds);

  const elapsedSeconds =
    session.status === "idle"
      ? 0
      : Math.max(0, session.totalSeconds - remainingSeconds);

  // Show live countdown in browser tab title while active
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (baseTitleRef.current === null) {
      baseTitleRef.current = document.title;
    }

    if (session.status === "idle") {
      if (baseTitleRef.current) {
        document.title = baseTitleRef.current;
      }
      return;
    }

    document.title = `${formatTimerClock(remainingSeconds)} · ${session.taskTitle} · ChronoTriage`;
  }, [session.status, session.taskTitle, remainingSeconds]);

  const commitFocusedHours = useCallback(
    (focusedSecs: number, taskTitle: string) => {
      const deltaHours = computeLoggedHoursDelta(focusedSecs);
      if (deltaHours <= 0) {
        showToast("Focus session ended (under 1 min — nothing logged).");
        return;
      }
      const todayKey = format(new Date(), "yyyy-MM-dd");
      const currentLogged = state.settings.dailyLoggedHours?.[todayKey] ?? 0;
      const nextLogged = addStudiedHours(currentLogged, deltaHours);

      updateSettings({
        dailyLoggedHours: {
          ...(state.settings.dailyLoggedHours ?? {}),
          [todayKey]: nextLogged,
        },
      });

      const mins = Math.round(focusedSecs / 60);
      showToast(
        `Logged +${mins} min (+${deltaHours} h) on "${taskTitle}" to today's study hours.`
      );
    },
    [state.settings.dailyLoggedHours, updateSettings, showToast]
  );

  // Auto-complete & log when countdown reaches 0
  useEffect(() => {
    if (session.status !== "running" || remainingSeconds > 0 || completingRef.current) {
      return;
    }
    completingRef.current = true;
    const completed = session;
    const id = setTimeout(() => {
      setSession(IDLE_SESSION);
      playFocusChime();
      commitFocusedHours(completed.totalSeconds, completed.taskTitle);
      completingRef.current = false;
    }, 0);
    return () => clearTimeout(id);
  }, [session, remainingSeconds, commitFocusedHours]);

  const startFocus = useCallback(
    (task: Pick<Task, "id" | "title" | "status">, minutes: number) => {
      const totalSeconds = Math.max(60, Math.round(minutes * 60));
      const now = Date.now();
      completingRef.current = false;

      if (task.status === "todo") {
        dispatch({ type: "SET_STATUS", id: task.id, status: "in_progress" });
      }

      setNowMs(now);
      setSession({
        taskId: task.id,
        taskTitle: task.title,
        totalSeconds,
        endAtMs: now + totalSeconds * 1000,
        pausedRemainingSeconds: totalSeconds,
        status: "running",
      });
      showToast(`Started ${minutes}m focus session on "${task.title}".`);
    },
    [dispatch, showToast]
  );

  const pauseFocus = useCallback(() => {
    setSession((prev) => {
      if (prev.status !== "running" || prev.endAtMs === null) return prev;
      const rem = Math.max(0, Math.ceil((prev.endAtMs - Date.now()) / 1000));
      return {
        ...prev,
        status: "paused",
        endAtMs: null,
        pausedRemainingSeconds: rem,
      };
    });
  }, []);

  const resumeFocus = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setSession((prev) => {
      if (prev.status !== "paused") return prev;
      const rem = Math.max(1, prev.pausedRemainingSeconds);
      return {
        ...prev,
        status: "running",
        endAtMs: now + rem * 1000,
      };
    });
  }, []);

  const extendFocus = useCallback((extraMinutes: number) => {
    const extraSecs = Math.round(extraMinutes * 60);
    setSession((prev) => {
      if (prev.status === "idle") return prev;
      return {
        ...prev,
        totalSeconds: prev.totalSeconds + extraSecs,
        pausedRemainingSeconds: prev.pausedRemainingSeconds + extraSecs,
        endAtMs: prev.endAtMs !== null ? prev.endAtMs + extraSecs * 1000 : null,
      };
    });
  }, []);

  const finishAndLog = useCallback(() => {
    if (session.status === "idle") return;
    const focused = Math.max(0, session.totalSeconds - remainingSeconds);
    const title = session.taskTitle;
    setSession(IDLE_SESSION);
    if (focused >= 60) playFocusChime();
    commitFocusedHours(focused, title);
  }, [session, remainingSeconds, commitFocusedHours]);

  const cancelFocus = useCallback(() => {
    setSession(IDLE_SESSION);
    showToast("Focus timer cancelled.");
  }, [showToast]);

  return (
    <FocusContext.Provider
      value={{
        activeTaskId: session.status === "idle" ? null : session.taskId,
        activeTaskTitle: session.status === "idle" ? null : session.taskTitle,
        status: session.status,
        remainingSeconds,
        totalSeconds: session.totalSeconds,
        elapsedSeconds,
        startFocus,
        pauseFocus,
        resumeFocus,
        extendFocus,
        finishAndLog,
        cancelFocus,
      }}
    >
      {children}
    </FocusContext.Provider>
  );
}

export function useFocusTimer(): FocusContextValue {
  const ctx = useContext(FocusContext);
  if (!ctx) throw new Error("useFocusTimer must be used inside FocusProvider");
  return ctx;
}
