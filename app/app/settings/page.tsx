// app/app/settings/page.tsx – Capacity, study hours, reminder email, voice, theme, data management

"use client";

import { useState, useEffect, useRef } from "react";
import { addDays, format, parseISO } from "date-fns";
import {
  Download,
  Upload,
  RotateCcw,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
  CalendarRange,
  CalendarDays,
  CalendarArrowDown,
  Smartphone,
  Bell,
  X,
} from "lucide-react";
import type { Settings, WeekCapacityOverride, WeekdayKey } from "@/lib/types";
import { useApp } from "@/lib/context";
import { useToast } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";
import { PwaInstallButton, usePwaInstall } from "@/components/PwaSupport";
import { buildIcsCalendar, downloadIcsFile } from "@/lib/icsExport";
import { isReminderEmailVerified, parseBackupImport, stripSecretSettings } from "@/lib/storage";
import {
  WEEKDAY_KEYS,
  getDailyStudyHours,
  getWeekCapacity,
  weekKeyFromDate,
  weekKeyOf,
} from "@/lib/triage";
import { postVerifyOtp } from "@/lib/verifyClient";

export default function SettingsPage() {
  const {
    state,
    triageResults,
    updateSettings,
    importBackup,
    loadDemo,
    reset,
    isLoaded,
    today,
    user,
    cloudEnabled,
  } = useApp();
  const { showToast } = useToast();
  const [formKey, setFormKey] = useState(0);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const { canInstall, isStandalone, isIosSafari } = usePwaInstall();

  const handleBrowserNotify = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("Browser notifications are not supported on this device.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      new Notification("ChronoTriage AI", {
        body: "Focus & deadline notifications are active on this device.",
        icon: "/icon-192.png",
      });
      showToast("Test notification sent!");
    } else {
      showToast("Notifications are blocked — allow them in browser settings.");
    }
  };

  if (!isLoaded || !today) {
    return (
      <div className="max-w-[720px] mx-auto px-4 md:px-6 lg:px-8 py-8 space-y-4">
        <div className="h-8 w-36 rounded bg-[var(--border)] animate-pulse" />
        <div className="h-64 rounded-xl bg-[var(--border)] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-[720px] mx-auto px-4 md:px-6 lg:px-8 py-6 md:py-8 space-y-6 pb-24 sm:pb-10">
      <div>
        <h1 className="text-[28px] leading-[34px] font-bold text-[var(--text)]">
          Settings
        </h1>
        <p className="text-sm text-[var(--muted)]">
          Adjust your realistic capacity and preferences. Changes apply immediately.
        </p>
      </div>

      <SettingsFields
        key={`${user?.id ?? "guest"}-${formKey}`}
        settings={state.settings}
        updateSettings={updateSettings}
        today={today}
      />

      {/* Preferences */}
      <section className="card p-5 space-y-5" aria-labelledby="prefs-heading">
        <h2 id="prefs-heading" className="text-lg font-semibold text-[var(--text)]">
          Preferences
        </h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <label htmlFor="voice-toggle" className="label">
              Voice briefing
            </label>
            <p className="text-xs text-[var(--muted)]">
              Show the spoken daily briefing player on the dashboard.
            </p>
          </div>
          <input
            id="voice-toggle"
            type="checkbox"
            checked={state.settings.voiceEnabled}
            onChange={(e) => updateSettings({ voiceEnabled: e.target.checked })}
            className="w-6 h-6 accent-[var(--primary)] cursor-pointer"
          />
        </div>

        <div className="space-y-2">
          <span className="label">Theme</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Theme selection">
            {(["light", "dark", "system"] as const).map((theme) => (
              <button
                key={theme}
                onClick={() => updateSettings({ theme })}
                aria-pressed={state.settings.theme === theme}
                className={`min-h-[44px] px-4 rounded-lg text-sm capitalize font-medium focus-ring ${
                  state.settings.theme === theme
                    ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                    : "btn-secondary"
                }`}
              >
                {theme}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Install App & Daily Alerts */}
      <section className="card p-5 space-y-4" aria-labelledby="pwa-digest-heading">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 id="pwa-digest-heading" className="text-lg font-semibold text-[var(--text)] flex items-center gap-2">
              <Smartphone size={18} className="text-[var(--primary)]" aria-hidden="true" />
              App Install &amp; Daily Digest
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Use ChronoTriage like a native app on your phone/desktop and receive morning focus plans.
            </p>
          </div>
          <PwaInstallButton className="btn-primary text-xs min-h-[38px] px-3 gap-1.5" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] space-y-1">
            <p className="font-semibold text-[var(--text)]">Home Screen App (PWA)</p>
            <p className="text-[var(--muted)]">
              {isStandalone
                ? "Installed and running in standalone app mode."
                : canInstall
                ? "Click \"Install app\" above to add ChronoTriage to your home screen or dock."
                : isIosSafari
                ? "On iPhone/iPad Safari, tap Share → \"Add to Home Screen\"."
                : "Available via your browser menu (Install app / Add to Home Screen)."}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] space-y-1.5">
            <p className="font-semibold text-[var(--text)]">Morning Digest &amp; Device Alerts</p>
            <p className="text-[var(--muted)]">
              {state.settings.reminderEmail
                ? `Saved reminder email (${state.settings.reminderEmail}) is opted in for 8:00 AM IST digest.`
                : "Add and verify a reminder email above to receive daily morning focus emails."}
            </p>
            <button
              type="button"
              onClick={() => void handleBrowserNotify()}
              className="btn-secondary text-xs min-h-[34px] px-2.5 gap-1.5 mt-1"
            >
              <Bell size={13} aria-hidden="true" />
              Enable browser notifications
            </button>
          </div>
        </div>
      </section>

      {/* Data */}
      <section className="card p-5 space-y-4" aria-labelledby="data-heading">
        <h2 id="data-heading" className="text-lg font-semibold text-[var(--text)]">
          Data
        </h2>
        <p className="text-xs text-[var(--muted)]">
          {cloudEnabled && user
            ? "Your tasks and settings sync automatically to your Supabase cloud account and stay cached in this browser."
            : "Your tasks and settings are stored only in this browser."}
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            onClick={() => {
              const added = loadDemo();
              showToast(
                added > 0
                  ? `Loaded ${added} sample tasks.`
                  : "Demo tasks are already loaded."
              );
            }}
            className="btn-secondary gap-1.5 text-sm"
          >
            <Sparkles size={16} aria-hidden="true" />
            Load demo data
          </button>
          <button
            onClick={() => {
              const safePayload = {
                ...state,
                settings: stripSecretSettings(state.settings),
              };
              const blob = new Blob([JSON.stringify(safePayload, null, 2)], {
                type: "application/json",
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "chronotriage-backup.json";
              a.click();
              URL.revokeObjectURL(url);
              showToast("Downloaded chronotriage-backup.json.");
            }}
            className="btn-secondary gap-1.5 text-sm"
          >
            <Download size={16} aria-hidden="true" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => {
              const ics = buildIcsCalendar({
                tasks: state.tasks,
                results: triageResults,
                now: today,
              });
              downloadIcsFile(ics);
              showToast("Downloaded chronotriage-deadlines.ics.");
            }}
            className="btn-secondary gap-1.5 text-sm"
          >
            <CalendarArrowDown size={16} aria-hidden="true" />
            Export .ics Calendar
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="Import backup JSON file"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (file.size > 1_000_000) {
                showToast("Backup file is too large (max 1 MB).");
                return;
              }
              const text = await file.text().catch(() => "");
              const parsed = parseBackupImport(text);
              if (!parsed.ok) {
                showToast(parsed.error);
                return;
              }
              importBackup(parsed.state);
              setFormKey((k) => k + 1);
              showToast(
                `Restored ${parsed.importedTasks} task${parsed.importedTasks === 1 ? "" : "s"} and settings.`
              );
            }}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="btn-secondary gap-1.5 text-sm"
          >
            <Upload size={16} aria-hidden="true" />
            Import JSON
          </button>
          <button
            onClick={() => setResetConfirmOpen(true)}
            className="btn-danger gap-1.5 text-sm"
          >
            <RotateCcw size={16} aria-hidden="true" />
            Reset all data
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={resetConfirmOpen}
        title="Reset all data?"
        body="Reset all data? Your tasks and settings will be removed from this browser."
        confirmLabel="Reset everything"
        danger
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          reset();
          setFormKey((k) => k + 1);
          setResetConfirmOpen(false);
          showToast("All tasks and settings have been reset.");
        }}
      />
    </div>
  );
}

// ── OTP verification states ─────────────────────────────────────────────────
type OtpState =
  | { phase: "idle" }
  | { phase: "sending" }
  | { phase: "code"; challengeToken: string; countdown: number }
  | { phase: "confirming"; challengeToken: string; countdown: number }
  | { phase: "verified" }
  | { phase: "error"; message: string };

function EmailVerifyWidget({
  email,
  settings,
  updateSettings,
}: {
  email: string;
  settings: Settings;
  updateSettings: (s: Partial<Settings>) => void;
}) {
  const [otpState, setOtpState] = useState<OtpState>({ phase: "idle" });
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { showToast } = useToast();

  const isVerified = isReminderEmailVerified(settings);
  // If email changed since last verification, it's no longer valid
  const verifiedForThisEmail =
    isVerified &&
    settings.verifiedReminderEmail?.trim().toLowerCase() === email.trim().toLowerCase();

  // Tick countdown
  useEffect(() => {
    if (
      (otpState.phase === "code" || otpState.phase === "confirming") &&
      otpState.countdown > 0
    ) {
      countdownRef.current = setInterval(() => {
        setOtpState((prev) => {
          if (prev.phase !== "code" && prev.phase !== "confirming") return prev;
          if (prev.countdown <= 1) {
            clearInterval(countdownRef.current!);
            return { phase: "error", message: "Code expired. Request a new one." };
          }
          return { ...prev, countdown: prev.countdown - 1 };
        });
      }, 1000);
    }
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otpState.phase]);

  const sendCode = async () => {
    setOtpState({ phase: "sending" });
    setCode("");
    setCodeError(null);
    try {
      const { res, data } = await postVerifyOtp<{
        challengeToken?: string;
        expiresInSeconds?: number;
        error?: string;
      }>({ action: "send", email: email.trim() });
      if (!res.ok || !data.challengeToken) {
        setOtpState({ phase: "error", message: data.error ?? "Could not send code. Try again." });
        return;
      }
      setOtpState({
        phase: "code",
        challengeToken: data.challengeToken,
        countdown: data.expiresInSeconds ?? 600,
      });
    } catch {
      setOtpState({ phase: "error", message: "Network error. Please try again." });
    }
  };

  const confirmCode = async () => {
    if (otpState.phase !== "code" && otpState.phase !== "confirming") return;
    const { challengeToken } = otpState;
    const prevCountdown =
      otpState.phase === "code" || otpState.phase === "confirming"
        ? otpState.countdown
        : 600;
    setCodeError(null);
    setOtpState({ phase: "confirming", challengeToken, countdown: prevCountdown });
    try {
      const { res, data } = await postVerifyOtp<{ verifiedToken?: string; error?: string }>({
        action: "confirm",
        email: email.trim(),
        code: code.trim(),
        challengeToken,
      });
      if (!res.ok || !data.verifiedToken) {
        const msg = data.error ?? `Verification failed (${res.status}). Please try again.`;
        setOtpState({ phase: "code", challengeToken, countdown: prevCountdown });
        setCodeError(msg);
        showToast(msg);
        return;
      }
      const normalized = email.trim().toLowerCase();
      updateSettings({
        reminderEmail: normalized,
        verifiedReminderEmail: normalized,
        verifiedEmailToken: data.verifiedToken,
      });
      setOtpState({ phase: "verified" });
      showToast("Email verified! Reminders are now enabled.");
    } catch {
      const msg = "Could not reach verification server. Please try again.";
      setOtpState({ phase: "code", challengeToken, countdown: prevCountdown });
      setCodeError(msg);
      showToast(msg);
    }
  };

  const reset = () => {
    setOtpState({ phase: "idle" });
    setCode("");
    setCodeError(null);
    if (countdownRef.current) clearInterval(countdownRef.current);
  };

  // ── Verified badge ────────────────────────────────────────────────────────
  if (
    (verifiedForThisEmail || otpState.phase === "verified") &&
    otpState.phase !== "code" &&
    otpState.phase !== "confirming" &&
    otpState.phase !== "sending"
  ) {
    return (
      <div className="flex items-center gap-3 mt-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400">
          <ShieldCheck size={16} aria-hidden="true" />
          Email verified
        </span>
        <button
          type="button"
          onClick={sendCode}
          className="text-xs text-[var(--muted)] underline underline-offset-2 hover:text-[var(--text)] transition-colors"
          aria-label="Re-verify email"
        >
          Re-verify
        </button>
      </div>
    );
  }

  // ── Send code button (idle / error) ───────────────────────────────────────
  if (otpState.phase === "idle" || otpState.phase === "error") {
    return (
      <div className="mt-2 space-y-1.5">
        {otpState.phase === "error" && (
          <p role="alert" className="text-xs text-[var(--must)] flex items-center gap-1">
            <AlertCircle size={13} aria-hidden="true" />
            {otpState.message}
          </p>
        )}
        <button
          onClick={sendCode}
          className="btn-secondary text-sm gap-1.5"
          aria-label="Send verification code to this email"
        >
          <ShieldCheck size={15} aria-hidden="true" />
          Send verification code
        </button>
        <p className="text-xs text-[var(--muted)]">
          We&apos;ll email a 6-digit code to confirm you own this address.
        </p>
      </div>
    );
  }

  // ── Sending spinner ───────────────────────────────────────────────────────
  if (otpState.phase === "sending") {
    return (
      <div className="mt-2 flex items-center gap-2 text-sm text-[var(--muted)]">
        <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
        Sending code…
      </div>
    );
  }

  // ── Code entry / confirming ───────────────────────────────────────────────
  if (otpState.phase !== "code" && otpState.phase !== "confirming") return null;
  const { countdown } = otpState;
  const mins = Math.floor(countdown / 60);
  const secs = String(countdown % 60).padStart(2, "0");
  const countdownLabel = countdown > 0 ? `${mins}:${secs}` : "Expired";
  const isExpired = countdown <= 0;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6 && otpState.phase !== "confirming" && !isExpired) {
          void confirmCode();
        }
      }}
      className="mt-2 space-y-2"
    >
      <p className="text-xs text-[var(--muted)]">
        Enter the 6-digit code sent to <strong>{email}</strong>.{" "}
        {!isExpired && (
          <span className="tabular-nums text-[var(--text)]">Expires in {countdownLabel}</span>
        )}
      </p>
      <div className="flex items-center gap-2 flex-wrap">
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          value={code}
          onChange={(e) => {
            setCodeError(null);
            setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
          }}
          placeholder="123456"
          aria-label="6-digit verification code"
          className="input w-32 text-center tracking-widest font-mono"
          autoComplete="one-time-code"
          autoFocus
          disabled={otpState.phase === "confirming" || isExpired}
        />
        <button
          type="submit"
          disabled={code.length !== 6 || otpState.phase === "confirming" || isExpired}
          className="btn-primary text-sm gap-1.5"
          aria-label="Confirm verification code"
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          {otpState.phase === "confirming" ? "Verifying…" : "Confirm"}
        </button>
        {isExpired ? (
          <button
            type="button"
            onClick={sendCode}
            className="text-xs underline underline-offset-2 text-[var(--primary)] hover:opacity-80"
          >
            Request new code
          </button>
        ) : (
          <button
            type="button"
            onClick={reset}
            className="text-xs underline underline-offset-2 text-[var(--muted)] hover:text-[var(--text)]"
          >
            Cancel
          </button>
        )}
      </div>
      {codeError && (
        <p role="alert" className="text-xs text-[var(--must)] flex items-center gap-1">
          <AlertCircle size={13} aria-hidden="true" />
          {codeError}
        </p>
      )}
      {!isExpired && otpState.phase !== "confirming" && (
        <button
          type="button"
          onClick={sendCode}
          className="text-xs text-[var(--muted)] underline underline-offset-2 hover:text-[var(--text)] transition-colors"
        >
          Resend code
        </button>
      )}
    </form>
  );
}

function validateBoundedNumber(
  raw: string,
  min: number,
  max: number,
  label: string
): { valid: true; value: number } | { valid: false; error: string } {
  const num = Number(raw);
  if (!raw.trim() || Number.isNaN(num) || num < min || num > max) {
    return { valid: false, error: `Enter ${label} between ${min} and ${max}.` };
  }
  return { valid: true, value: num };
}

function formatWeekRange(weekStartIso: string): string {
  try {
    const start = parseISO(weekStartIso);
    const end = addDays(start, 6);
    const sameYear = start.getFullYear() === end.getFullYear();
    return sameYear
      ? `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`
      : `${format(start, "d MMM yyyy")} – ${format(end, "d MMM yyyy")}`;
  } catch {
    return weekStartIso;
  }
}

function WeekOverridesSection({
  settings,
  today,
  onUpdate,
}: {
  settings: Settings;
  today: Date;
  onUpdate: (patch: Partial<Settings>) => void;
}) {
  const thisWeekKey = weekKeyFromDate(today);
  const quickWeeks = Array.from({ length: 4 }, (_, idx) => {
    const startDate = addDays(parseISO(thisWeekKey), idx * 7);
    const key = weekKeyFromDate(startDate);
    const shortLabel =
      idx === 0 ? "This week" : idx === 1 ? "Next week" : `Week +${idx}`;
    return {
      key,
      shortLabel,
      dateSpan: `${format(startDate, "d MMM")} – ${format(addDays(startDate, 6), "d MMM")}`,
    };
  });

  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(thisWeekKey);
  const [datePickerValue, setDatePickerValue] = useState<string>(thisWeekKey);
  const overrides = settings.weeklyOverrides ?? {};
  const activeOverride = overrides[selectedWeekKey];
  const isCustomWeek = Boolean(
    activeOverride &&
      (activeOverride.weeklyCapacityHours !== undefined ||
        activeOverride.dailyStudyHours !== undefined)
  );

  const effectiveWeekly = getWeekCapacity(settings, selectedWeekKey);
  const effectiveDaily = activeOverride?.dailyStudyHours ?? settings.dailyStudyHours;

  const [draftWeekly, setDraftWeekly] = useState<string | null>(null);
  const [draftDaily, setDraftDaily] = useState<string | null>(null);
  const [weekErrors, setWeekErrors] = useState<{ weekly?: string; daily?: string }>({});

  const selectWeek = (weekStartKey: string, pickerDate?: string) => {
    setSelectedWeekKey(weekStartKey);
    setDatePickerValue(pickerDate ?? weekStartKey);
    setWeekErrors({});
    setDraftWeekly(null);
    setDraftDaily(null);
  };

  const saveWeekField = (
    field: keyof WeekCapacityOverride,
    value: number
  ) => {
    const nextOverrides: Record<string, WeekCapacityOverride> = {
      ...overrides,
      [selectedWeekKey]: {
        ...overrides[selectedWeekKey],
        [field]: value,
      },
    };
    onUpdate({ weeklyOverrides: nextOverrides });
  };

  const clearWeekOverride = (weekKey: string) => {
    const nextOverrides = { ...overrides };
    delete nextOverrides[weekKey];
    onUpdate({ weeklyOverrides: nextOverrides });
    if (weekKey === selectedWeekKey) {
      setWeekErrors({});
      setDraftWeekly(null);
      setDraftDaily(null);
    }
  };

  const handleWeekWeeklyChange = (val: string) => {
    setDraftWeekly(val);
    const res = validateBoundedNumber(val, 1, 80, "weekly hours");
    if (!res.valid) {
      setWeekErrors((e) => ({ ...e, weekly: res.error }));
      return;
    }
    setWeekErrors((e) => ({ ...e, weekly: undefined }));
    saveWeekField("weeklyCapacityHours", res.value);
  };

  const handleWeekDailyChange = (val: string) => {
    setDraftDaily(val);
    const res = validateBoundedNumber(val, 0.5, 16, "daily hours");
    if (!res.valid) {
      setWeekErrors((e) => ({ ...e, daily: res.error }));
      return;
    }
    setWeekErrors((e) => ({ ...e, daily: undefined }));
    saveWeekField("dailyStudyHours", res.value);
  };

  const savedOverrideEntries = Object.entries(overrides)
    .filter(
      ([, v]) =>
        v.weeklyCapacityHours !== undefined || v.dailyStudyHours !== undefined
    )
    .sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="pt-4 border-t border-[var(--border)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text)] flex items-center gap-1.5">
            <CalendarRange size={16} className="text-[var(--primary)]" aria-hidden="true" />
            Custom limits for separate weeks
          </h3>
          <p className="text-xs text-[var(--muted)]">
            Set different weekly capacity or daily study hours for exam weeks, trips, or lighter breaks.
          </p>
        </div>
      </div>

      {/* Quick 4-week selector + arbitrary week date picker */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Select upcoming week">
          {quickWeeks.map((w) => {
            const selected = selectedWeekKey === w.key;
            const hasCustom = Boolean(
              overrides[w.key] &&
                (overrides[w.key].weeklyCapacityHours !== undefined ||
                  overrides[w.key].dailyStudyHours !== undefined)
            );
            return (
              <button
                key={w.key}
                type="button"
                onClick={() => selectWeek(w.key)}
                className={`text-left px-3 py-2 rounded-xl border transition-colors focus-ring ${
                  selected
                    ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--text)]"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--primary)]/60"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold">{w.shortLabel}</span>
                  {hasCustom && (
                    <span
                      className="w-2 h-2 rounded-full bg-[var(--primary)] shrink-0"
                      title="Custom capacity set"
                    />
                  )}
                </div>
                <span className="block text-[11px] text-[var(--muted)] mt-0.5">
                  {w.dateSpan}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
          <label htmlFor="custom-week-picker" className="font-medium text-[var(--text)]">
            Or pick any week:
          </label>
          <input
            id="custom-week-picker"
            type="date"
            value={datePickerValue}
            onChange={(e) => {
              const raw = e.target.value;
              if (!raw) return;
              try {
                const wk = weekKeyOf(raw);
                selectWeek(wk, raw);
              } catch {
                // ignore partial input
              }
            }}
            className="input w-auto min-h-[38px] text-xs py-1 px-2.5"
          />
        </div>
      </div>

      {/* Editor card for selected week */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-[var(--text)]">
              Week of {formatWeekRange(selectedWeekKey)}
            </p>
            <p className="text-xs text-[var(--muted)]">
              {isCustomWeek
                ? "Custom limits active for this week across Dashboard, Calendar, and Forecast."
                : `Currently using defaults (${settings.weeklyCapacityHours}h/wk, ${settings.dailyStudyHours}h/day).`}
            </p>
          </div>
          {isCustomWeek ? (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--primary)]/15 text-[var(--primary)]">
                Custom
              </span>
              <button
                type="button"
                onClick={() => clearWeekOverride(selectedWeekKey)}
                className="text-xs text-[var(--muted)] hover:text-[var(--text)] underline underline-offset-2"
              >
                Use default
              </button>
            </div>
          ) : (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--border)]/60 text-[var(--muted)]">
              Default
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor="week-override-weekly" className="label text-xs">
              Weekly capacity hours (this week)
            </label>
            <input
              id="week-override-weekly"
              type="number"
              min={1}
              max={80}
              step={1}
              value={draftWeekly ?? String(effectiveWeekly)}
              onChange={(e) => handleWeekWeeklyChange(e.target.value)}
              onBlur={() => {
                if (!weekErrors.weekly) setDraftWeekly(null);
              }}
              className="input"
            />
            {weekErrors.weekly && (
              <p role="alert" className="text-xs text-[var(--must)] flex items-center gap-1">
                <AlertCircle size={13} aria-hidden="true" />
                {weekErrors.weekly}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="week-override-daily" className="label text-xs">
              Daily study hours (this week)
            </label>
            <input
              id="week-override-daily"
              type="number"
              min={0.5}
              max={16}
              step={0.5}
              value={draftDaily ?? String(effectiveDaily)}
              onChange={(e) => handleWeekDailyChange(e.target.value)}
              onBlur={() => {
                if (!weekErrors.daily) setDraftDaily(null);
              }}
              className="input"
            />
            {weekErrors.daily && (
              <p role="alert" className="text-xs text-[var(--must)] flex items-center gap-1">
                <AlertCircle size={13} aria-hidden="true" />
                {weekErrors.daily}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Saved custom weeks list */}
      {savedOverrideEntries.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--muted)]">
            Customized weeks ({savedOverrideEntries.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {savedOverrideEntries.map(([wk, ov]) => {
              const parts: string[] = [];
              if (ov.weeklyCapacityHours !== undefined) parts.push(`${ov.weeklyCapacityHours}h/wk`);
              if (ov.dailyStudyHours !== undefined) parts.push(`${ov.dailyStudyHours}h/day`);
              return (
                <div
                  key={wk}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => selectWeek(wk)}
                    className="hover:text-[var(--primary)] font-medium text-[var(--text)]"
                  >
                    {formatWeekRange(wk)} · {parts.join(", ")}
                  </button>
                  <button
                    type="button"
                    onClick={() => clearWeekOverride(wk)}
                    aria-label={`Remove custom settings for week of ${wk}`}
                    className="text-[var(--muted)] hover:text-[var(--must)] p-0.5 rounded"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

function DailyScheduleSection({
  settings,
  today,
  onUpdate,
}: {
  settings: Settings;
  today: Date;
  onUpdate: (patch: Partial<Settings>) => void;
}) {
  const todayIso = format(today, "yyyy-MM-dd");
  const weekdayMap = settings.weekdayStudyHours ?? {};
  const dayMap = settings.dailyOverrides ?? {};

  const [draftWeekdays, setDraftWeekdays] = useState<Partial<Record<WeekdayKey, string>>>({});
  const [weekdayError, setWeekdayError] = useState<string | null>(null);

  const [selectedDay, setSelectedDay] = useState<string>(todayIso);
  const [draftDayHours, setDraftDayHours] = useState<string | null>(null);
  const [dayError, setDayError] = useState<string | null>(null);

  const hasCustomWeekdays = WEEKDAY_KEYS.some((k) => weekdayMap[k] !== undefined);
  const isCustomDay = dayMap[selectedDay] !== undefined;
  const effectiveDayHours = getDailyStudyHours(settings, selectedDay);

  const handleWeekdayChange = (day: WeekdayKey, raw: string) => {
    setDraftWeekdays((prev) => ({ ...prev, [day]: raw }));
    if (raw.trim() === "") {
      setWeekdayError(null);
      const next = { ...weekdayMap };
      delete next[day];
      onUpdate({ weekdayStudyHours: next });
      return;
    }
    const res = validateBoundedNumber(raw, 0.5, 16, `${WEEKDAY_LABELS[day]} study hours`);
    if (!res.valid) {
      setWeekdayError(res.error);
      return;
    }
    setWeekdayError(null);
    onUpdate({ weekdayStudyHours: { ...weekdayMap, [day]: res.value } });
  };

  const resetWeekdays = () => {
    setDraftWeekdays({});
    setWeekdayError(null);
    onUpdate({ weekdayStudyHours: {} });
  };

  const handleDayHoursChange = (raw: string) => {
    setDraftDayHours(raw);
    if (raw.trim() === "") {
      setDayError(null);
      const next = { ...dayMap };
      delete next[selectedDay];
      onUpdate({ dailyOverrides: next });
      return;
    }
    const res = validateBoundedNumber(raw, 0.5, 16, "daily study hours");
    if (!res.valid) {
      setDayError(res.error);
      return;
    }
    setDayError(null);
    onUpdate({ dailyOverrides: { ...dayMap, [selectedDay]: res.value } });
  };

  const clearDayOverride = (iso: string) => {
    const next = { ...dayMap };
    delete next[iso];
    onUpdate({ dailyOverrides: next });
    if (iso === selectedDay) {
      setDraftDayHours(null);
      setDayError(null);
    }
  };

  const savedDayEntries = Object.entries(dayMap)
    .filter(([, hrs]) => typeof hrs === "number" && hrs > 0)
    .sort(([a], [b]) => a.localeCompare(b));

  const formatDayLabel = (iso: string) => {
    try {
      return format(parseISO(iso), "d MMM yyyy");
    } catch {
      return iso;
    }
  };

  return (
    <div id="daily-schedule" className="pt-4 border-t border-[var(--border)] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text)] flex items-center gap-1.5">
            <CalendarDays size={16} className="text-[var(--primary)]" aria-hidden="true" />
            Custom daily study hours (Mon–Sun &amp; specific dates)
          </h3>
          <p className="text-xs text-[var(--muted)]">
            Set different study hours for each weekday or pick an exact date (overrides weekday &amp; week limits).
          </p>
        </div>
        {hasCustomWeekdays && (
          <button
            type="button"
            onClick={resetWeekdays}
            className="text-xs text-[var(--muted)] hover:text-[var(--text)] underline underline-offset-2"
          >
            Reset Mon–Sun
          </button>
        )}
      </div>

      {/* Recurring Mon–Sun grid */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
          {WEEKDAY_KEYS.map((day) => {
            const val =
              draftWeekdays[day] !== undefined
                ? draftWeekdays[day]!
                : weekdayMap[day] !== undefined
                ? String(weekdayMap[day])
                : "";
            return (
              <div key={day} className="space-y-1">
                <label
                  htmlFor={`weekday-hours-${day}`}
                  className="block text-xs font-medium text-[var(--muted)] text-center"
                >
                  {WEEKDAY_LABELS[day]}
                </label>
                <input
                  id={`weekday-hours-${day}`}
                  type="number"
                  min={0.5}
                  max={16}
                  step={0.5}
                  value={val}
                  placeholder={String(settings.dailyStudyHours)}
                  onChange={(e) => handleWeekdayChange(day, e.target.value)}
                  onBlur={() => {
                    if (!weekdayError) {
                      setDraftWeekdays((prev) => {
                        const copy = { ...prev };
                        delete copy[day];
                        return copy;
                      });
                    }
                  }}
                  aria-label={`${WEEKDAY_LABELS[day]} daily study hours`}
                  className="input text-center text-sm px-2 py-1.5 min-h-[38px]"
                />
              </div>
            );
          })}
        </div>
        {weekdayError && (
          <p role="alert" className="text-xs text-[var(--must)] flex items-center gap-1">
            <AlertCircle size={13} aria-hidden="true" />
            {weekdayError}
          </p>
        )}
      </div>

      {/* Specific date override */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-[var(--text)]">
              Specific date limit ({formatDayLabel(selectedDay)})
            </p>
            <p className="text-xs text-[var(--muted)]">
              {isCustomDay
                ? `Custom limit of ${effectiveDayHours}h set for this exact date.`
                : `Currently inheriting ${effectiveDayHours}h/day from week/weekday/default.`}
            </p>
          </div>
          {isCustomDay ? (
            <button
              type="button"
              onClick={() => clearDayOverride(selectedDay)}
              className="text-xs text-[var(--muted)] hover:text-[var(--text)] underline underline-offset-2"
            >
              Use default
            </button>
          ) : (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--border)]/60 text-[var(--muted)]">
              Inherited
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label htmlFor="custom-day-picker" className="label text-xs">
              Pick date
            </label>
            <input
              id="custom-day-picker"
              type="date"
              value={selectedDay}
              onChange={(e) => {
                if (!e.target.value) return;
                setSelectedDay(e.target.value);
                setDraftDayHours(null);
                setDayError(null);
              }}
              className="input w-auto min-h-[38px] text-xs py-1 px-2.5"
            />
          </div>

          <div className="space-y-1 flex-1 min-w-[160px] max-w-[220px]">
            <label htmlFor="custom-day-hours" className="label text-xs">
              Study hours on this day
            </label>
            <input
              id="custom-day-hours"
              type="number"
              min={0.5}
              max={16}
              step={0.5}
              value={draftDayHours ?? String(effectiveDayHours)}
              onChange={(e) => handleDayHoursChange(e.target.value)}
              onBlur={() => {
                if (!dayError) setDraftDayHours(null);
              }}
              className="input min-h-[38px]"
            />
          </div>
        </div>

        {dayError && (
          <p role="alert" className="text-xs text-[var(--must)] flex items-center gap-1">
            <AlertCircle size={13} aria-hidden="true" />
            {dayError}
          </p>
        )}

        {savedDayEntries.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {savedDayEntries.map(([iso, hrs]) => (
              <div
                key={iso}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDay(iso);
                    setDraftDayHours(null);
                    setDayError(null);
                  }}
                  className="hover:text-[var(--primary)] font-medium text-[var(--text)]"
                >
                  {formatDayLabel(iso)} · {hrs}h
                </button>
                <button
                  type="button"
                  onClick={() => clearDayOverride(iso)}
                  aria-label={`Remove custom study hours for ${iso}`}
                  className="text-[var(--muted)] hover:text-[var(--must)] p-0.5 rounded"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SettingsFields({
  settings,
  updateSettings,
  today,
}: {
  settings: Settings;
  updateSettings: (s: Partial<Settings>) => void;
  today: Date;
}) {
  const [weeklyCap, setWeeklyCap] = useState(
    String(settings.weeklyCapacityHours)
  );
  const [dailyHours, setDailyHours] = useState(
    String(settings.dailyStudyHours)
  );
  const [email, setEmail] = useState(settings.reminderEmail);
  const [errors, setErrors] = useState<{
    weeklyCap?: string;
    dailyHours?: string;
    email?: string;
  }>({});

  const handleUpdateSettings = (patch: Partial<Settings>) => {
    updateSettings(patch);
  };

  const handleWeeklyChange = (val: string) => {
    setWeeklyCap(val);
    const res = validateBoundedNumber(val, 1, 80, "weekly hours");
    if (!res.valid) {
      setErrors((e) => ({ ...e, weeklyCap: res.error }));
      return;
    }
    setErrors((e) => ({ ...e, weeklyCap: undefined }));
    handleUpdateSettings({ weeklyCapacityHours: res.value });
  };

  const handleDailyChange = (val: string) => {
    setDailyHours(val);
    const res = validateBoundedNumber(val, 0.5, 16, "daily hours");
    if (!res.valid) {
      setErrors((e) => ({ ...e, dailyHours: res.error }));
      return;
    }
    setErrors((e) => ({ ...e, dailyHours: undefined }));
    handleUpdateSettings({ dailyStudyHours: res.value });
  };

  const handleEmailChange = (val: string) => {
    setEmail(val);
    const trimmed = val.trim();
    if (trimmed !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrors((e) => ({
        ...e,
        email: "Enter a valid email address or leave blank.",
      }));
      return;
    }
    setErrors((e) => ({ ...e, email: undefined }));
    // If the email changed from the verified one, clear verification
    if (
      trimmed.toLowerCase() !== settings.verifiedReminderEmail?.trim().toLowerCase()
    ) {
      handleUpdateSettings({
        reminderEmail: trimmed,
        verifiedReminderEmail: "",
        verifiedEmailToken: "",
      });
    } else {
      handleUpdateSettings({ reminderEmail: trimmed });
    }
  };

  const emailTrimmed = email.trim();
  const emailValid =
    emailTrimmed !== "" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed);

  return (
    <section className="card p-5 space-y-5" aria-labelledby="planning-heading">
      <h2 id="planning-heading" className="text-lg font-semibold text-[var(--text)]">
        Planning &amp; reminders
      </h2>

      <div className="space-y-1">
        <label htmlFor="weekly-capacity" className="label">
          Default weekly capacity hours
        </label>
        <input
          id="weekly-capacity"
          type="number"
          min={1}
          max={80}
          step={1}
          value={weeklyCap}
          onChange={(e) => handleWeeklyChange(e.target.value)}
          aria-describedby={errors.weeklyCap ? "weekly-err" : "weekly-help"}
          className="input max-w-xs"
        />
        {errors.weeklyCap ? (
          <p
            id="weekly-err"
            role="alert"
            className="text-xs text-[var(--must)] flex items-center gap-1"
          >
            <AlertCircle size={14} aria-hidden="true" />
            {errors.weeklyCap}
          </p>
        ) : (
          <p id="weekly-help" className="text-xs text-[var(--muted)]">
            1 to 80 hours per week (default 20). Applies to all weeks without a custom override below.
          </p>
        )}
      </div>

      <div className="space-y-1">
        <label htmlFor="daily-hours" className="label">
          Default daily study hours
        </label>
        <input
          id="daily-hours"
          type="number"
          min={0.5}
          max={16}
          step={0.5}
          value={dailyHours}
          onChange={(e) => handleDailyChange(e.target.value)}
          aria-describedby={errors.dailyHours ? "daily-err" : "daily-help"}
          className="input max-w-xs"
        />
        {errors.dailyHours ? (
          <p
            id="daily-err"
            role="alert"
            className="text-xs text-[var(--must)] flex items-center gap-1"
          >
            <AlertCircle size={14} aria-hidden="true" />
            {errors.dailyHours}
          </p>
        ) : (
          <p id="daily-help" className="text-xs text-[var(--muted)]">
            0.5 to 16 hours per day (default 3). Used for calendar day tints and start-early suggestions unless overridden per week.
          </p>
        )}
      </div>

      <WeekOverridesSection
        settings={settings}
        today={today}
        onUpdate={handleUpdateSettings}
      />

      <DailyScheduleSection
        settings={settings}
        today={today}
        onUpdate={handleUpdateSettings}
      />

      <div className="space-y-1">
        <label htmlFor="reminder-email" className="label">
          Reminder email
        </label>
        <input
          id="reminder-email"
          type="email"
          value={email}
          onChange={(e) => handleEmailChange(e.target.value)}
          placeholder="you@university.edu"
          aria-describedby={errors.email ? "email-err" : "email-help"}
          className="input max-w-md"
        />
        {errors.email ? (
          <p
            id="email-err"
            role="alert"
            className="text-xs text-[var(--must)] flex items-center gap-1"
          >
            <AlertCircle size={14} aria-hidden="true" />
            {errors.email}
          </p>
        ) : (
          <p id="email-help" className="text-xs text-[var(--muted)]">
            Optional. Verify once to send on-demand plans with the &ldquo;Email me today&apos;s plan&rdquo; button on your Dashboard (check Spam/Updates on first email).
          </p>
        )}

        {/* OTP verification widget — keyed by email so editing email resets any stale challenge */}
        {emailValid && !errors.email && (
          <EmailVerifyWidget
            key={emailTrimmed.toLowerCase()}
            email={emailTrimmed}
            settings={settings}
            updateSettings={handleUpdateSettings}
          />
        )}
      </div>
    </section>
  );
}
