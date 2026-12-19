// app/login/page.tsx – Student Sign In, Create Account, OTP Password Reset & Change Password

"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock,
  Cloud,
  ChevronDown,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  LogOut,
  KeyRound,
  ShieldCheck,
  ListTodo,
  Timer,
  Trash2,
} from "lucide-react";
import { useApp } from "@/lib/context";
import { useToast } from "@/components/Toast";
import {
  isValidEmail,
  validatePasswordStrength,
  validateDob,
  validateGender,
  hasAccount,
  resetAccountPassword,
  GENDER_LABELS,
  type Gender,
} from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase/client";
import { supabaseSendPasswordReset } from "@/lib/supabase/auth";
import { currentWeekHours, getWeekCapacity, isOpen } from "@/lib/triage";
import { buildAccountExportJson } from "@/lib/storage";
import { postVerifyOtp } from "@/lib/verifyClient";
import { cn, formatDate } from "@/lib/utils";

type AuthMode = "signin" | "signup" | "reset";

function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const checks = [
    password.length >= 8,
    /[A-Z]/.test(password),
    /[a-z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ];
  const passed = checks.filter(Boolean).length;
  const labels = ["Weak", "Weak", "Fair", "Good", "Strong", "Very strong"];
  const colors = [
    "bg-red-500",
    "bg-red-400",
    "bg-yellow-400",
    "bg-lime-400",
    "bg-green-500",
    "bg-green-600",
  ];
  return (
    <div className="mt-1.5 space-y-1">
      <div className="flex gap-1">
        {checks.map((ok, i) => (
          <div
            key={i}
            className={cn(
              "h-1 flex-1 rounded-full transition-all",
              ok ? colors[passed] : "bg-[var(--border)]"
            )}
          />
        ))}
      </div>
      <p
        className={cn(
          "text-xs font-medium",
          passed <= 1
            ? "text-red-500"
            : passed <= 2
            ? "text-yellow-500"
            : passed <= 3
            ? "text-lime-600"
            : "text-green-600"
        )}
      >
        {labels[passed]} —{" "}
        {passed < 5
          ? "add " +
            [
              !checks[0] && "8+ chars",
              !checks[1] && "uppercase",
              !checks[2] && "lowercase",
              !checks[3] && "number",
              !checks[4] && "symbol",
            ]
              .filter(Boolean)
              .join(", ")
          : "All requirements met ✓"}
      </p>
    </div>
  );
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const GENDER_OPTIONS: Array<{ value: Exclude<Gender, "">; label: string }> = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

function daysInMonth(yearNum: number, monthNum: number): number {
  if (!monthNum) return 31;
  const safeYear = yearNum || 2004;
  return new Date(safeYear, monthNum, 0).getDate();
}

function DobSelectRow({
  idPrefix,
  value,
  maxYear,
  onChange,
}: {
  idPrefix: string;
  value: string;
  maxYear: number;
  onChange: (nextIso: string) => void;
}) {
  const [draft, setDraft] = useState<{ y: string; m: string; d: string }>({ y: "", m: "", d: "" });

  const [valY = "", valM = "", valD = ""] = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value.split("-")
    : ["", "", ""];

  const y = valY || draft.y;
  const m = valM || draft.m;
  const d = valD || draft.d;

  const maxDays = daysInMonth(Number(y), Number(m));
  const years: number[] = [];
  for (let yr = maxYear; yr >= 1940; yr--) {
    years.push(yr);
  }

  const updatePart = (next: { y: string; m: string; d: string }) => {
    const cap = daysInMonth(Number(next.y), Number(next.m));
    const clampedDay =
      next.d && Number(next.d) > cap ? String(cap).padStart(2, "0") : next.d;
    const normalized = { ...next, d: clampedDay };
    setDraft(normalized);

    if (normalized.y && normalized.m && normalized.d) {
      onChange(`${normalized.y}-${normalized.m}-${normalized.d}`);
    } else if (value) {
      onChange("");
    }
  };

  return (
    <div className="grid grid-cols-3 gap-2">
      <div className="relative">
        <select
          id={`${idPrefix}-day`}
          aria-label="Birth day"
          value={d}
          onChange={(e) => updatePart({ y, m, d: e.target.value })}
          className="input appearance-none pr-8 pl-3 text-sm cursor-pointer"
        >
          <option value="">Day</option>
          {Array.from({ length: maxDays }, (_, idx) => {
            const val = String(idx + 1).padStart(2, "0");
            return (
              <option key={val} value={val}>
                {idx + 1}
              </option>
            );
          })}
        </select>
        <ChevronDown
          size={14}
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          aria-hidden="true"
        />
      </div>

      <div className="relative">
        <select
          id={`${idPrefix}-month`}
          aria-label="Birth month"
          value={m}
          onChange={(e) => updatePart({ y, m: e.target.value, d })}
          className="input appearance-none pr-8 pl-3 text-sm cursor-pointer"
        >
          <option value="">Month</option>
          {MONTH_NAMES.map((label, idx) => {
            const val = String(idx + 1).padStart(2, "0");
            return (
              <option key={val} value={val}>
                {label}
              </option>
            );
          })}
        </select>
        <ChevronDown
          size={14}
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          aria-hidden="true"
        />
      </div>

      <div className="relative">
        <select
          id={`${idPrefix}-year`}
          aria-label="Birth year"
          value={y}
          onChange={(e) => updatePart({ y: e.target.value, m, d })}
          className="input appearance-none pr-8 pl-3 text-sm cursor-pointer"
        >
          <option value="">Year</option>
          {years.map((yr) => (
            <option key={yr} value={String(yr)}>
              {yr}
            </option>
          ))}
        </select>
        <ChevronDown
          size={14}
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

function GenderPillGroup({
  value,
  onChange,
}: {
  value: Gender;
  onChange: (g: Gender) => void;
}) {
  return (
    <div
      className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg)] border border-[var(--border)]"
      role="group"
      aria-label="Gender"
    >
      {GENDER_OPTIONS.map((opt) => {
        const selected = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(opt.value)}
            className={cn(
              "min-h-[38px] px-2 rounded-lg text-xs font-medium transition-all focus-ring whitespace-nowrap text-center",
              selected
                ? "bg-[var(--primary)] text-[var(--primary-fg)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--text)]"
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const {
    user,
    state,
    triageResults,
    today,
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
  } = useApp();
  const { showToast } = useToast();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [recoveryLinkSent, setRecoveryLinkSent] = useState(false);
  const [cloudRecoveryReady, setCloudRecoveryReady] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState<Gender>("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [useForReminders, setUseForReminders] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // OTP verification state (signup + password reset)
  const [signupChallenge, setSignupChallenge] = useState<string | null>(null);
  const [signupOtp, setSignupOtp] = useState("");
  const [resetChallenge, setResetChallenge] = useState<string | null>(null);
  const [resetVerified, setResetVerified] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Signed-in profile edit & change-password state
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDob, setEditDob] = useState("");
  const [editGender, setEditGender] = useState<Gender>("");
  const [editErr, setEditErr] = useState<string | null>(null);

  const [changeOpen, setChangeOpen] = useState(false);
  const [currPw, setCurrPw] = useState("");
  const [nextPw, setNextPw] = useState("");
  const [changeErr, setChangeErr] = useState<string | null>(null);
  const [changingPw, setChangingPw] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePw, setDeletePw] = useState("");
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [deleteChallenge, setDeleteChallenge] = useState<string | null>(null);
  const [deleteOtp, setDeleteOtp] = useState("");
  const [deleting, setDeleting] = useState(false);

  const resetDeleteState = () => {
    setDeletePw("");
    setDeleteErr(null);
    setDeleteChallenge(null);
    setDeleteOtp("");
  };

  const maxDobYear = today ? today.getFullYear() : 2026;

  // Listen for Supabase PASSWORD_RECOVERY email link redirect
  useEffect(() => {
    if (!cloudEnabled) return;
    const client = getSupabaseClient();
    if (!client) return;

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setCloudRecoveryReady(true);
        setMode("reset");
        setResetVerified(true);
        if (session?.user?.email) {
          setEmail(session.user.email);
        }
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [cloudEnabled]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setSignupChallenge(null);
    setSignupOtp("");
    setResetChallenge(null);
    setResetVerified(false);
    setRecoveryLinkSent(false);
    setCloudRecoveryReady(false);
    setOtpCode("");
    setNewPassword("");
    setConfirmNewPassword("");
  };

  const sendSignupOtp = async () => {
    setError(null);
    const normalized = email.trim().toLowerCase();
    if (!firstName.trim()) {
      setError("Please enter your first name.");
      return;
    }
    if (!lastName.trim()) {
      setError("Please enter your last name.");
      return;
    }
    if (!isValidEmail(normalized)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!cloudEnabled && hasAccount(normalized)) {
      setError("An account with this email already exists. Try signing in.");
      return;
    }
    const dobErr = validateDob(dob);
    if (dobErr) {
      setError(dobErr);
      return;
    }
    const genderErr = validateGender(gender);
    if (genderErr) {
      setError(genderErr);
      return;
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      setError(pwErr);
      return;
    }

    setSubmitting(true);
    try {
      const { res, data } = await postVerifyOtp<{
        challengeToken?: string;
        error?: string;
      }>({ action: "send", email: normalized });

      if (!res.ok || !data.challengeToken) {
        setError(data.error ?? "Could not send verification code. Please try again.");
        return;
      }

      setSignupChallenge(data.challengeToken);
      setSignupOtp("");
      showToast(`Verification code sent to ${normalized}.`);
    } catch {
      setError("Could not reach verification server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "signup") {
      await sendSignupOtp();
      return;
    }

    if (!isValidEmail(email)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await login(email, password, useForReminders);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      showToast(
        useForReminders
          ? `Welcome back, ${res.user.name}! Reminder email set to ${res.user.email}.`
          : `Welcome back, ${res.user.name}!`
      );
      router.push("/app");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifySignupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!signupChallenge) return;
    if (!/^\d{6}$/.test(signupOtp.trim())) {
      setError("Please enter the 6-digit code sent to your email.");
      return;
    }

    setSubmitting(true);
    try {
      const normalized = email.trim().toLowerCase();
      const { res, data } = await postVerifyOtp<{
        verifiedToken?: string;
        error?: string;
      }>({
        action: "confirm",
        email: normalized,
        code: signupOtp.trim(),
        challengeToken: signupChallenge,
      });

      if (!res.ok || !data.verifiedToken) {
        setError(data.error ?? "Incorrect verification code. Please try again.");
        return;
      }

      const fullName = [firstName, middleName, lastName]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" ");

      const regRes = await register(fullName, normalized, password, useForReminders, {
        dob,
        gender,
        verifiedEmailToken: data.verifiedToken,
      });
      if (!regRes.ok) {
        setError(regRes.error);
        return;
      }

      showToast(
        useForReminders
          ? `Account verified! Welcome, ${regRes.user.name}. Reminders enabled for ${regRes.user.email}.`
          : `Account verified! Welcome, ${regRes.user.name}.`
      );
      router.push("/app");
    } catch {
      setError("Could not verify your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);

    const normalized = email.trim().toLowerCase();
    if (!isValidEmail(normalized)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (cloudEnabled) {
      setSubmitting(true);
      try {
        const res = await supabaseSendPasswordReset(normalized);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setRecoveryLinkSent(true);
        showToast(`Password recovery link sent to ${normalized}.`);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!hasAccount(normalized)) {
      setError("No account found with this email in this browser.");
      return;
    }

    setSubmitting(true);
    try {
      const { res, data } = await postVerifyOtp<{
        challengeToken?: string;
        error?: string;
      }>({ action: "send", email: normalized });

      if (!res.ok || !data.challengeToken) {
        setError(data.error ?? "Could not send verification code. Please try again.");
        return;
      }
      setResetChallenge(data.challengeToken);
      setResetVerified(false);
      setOtpCode("");
      showToast(`Verification code sent to ${normalized}.`);
    } catch {
      setError("Could not reach verification server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!resetChallenge) return;
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setError("Please enter the 6-digit code sent to your email.");
      return;
    }

    setSubmitting(true);
    try {
      const normalized = email.trim().toLowerCase();
      const { res, data } = await postVerifyOtp<{
        verifiedToken?: string;
        error?: string;
      }>({
        action: "confirm",
        email: normalized,
        code: otpCode.trim(),
        challengeToken: resetChallenge,
      });

      if (!res.ok || !data.verifiedToken) {
        setError(data.error ?? "Incorrect verification code. Please try again.");
        return;
      }

      setResetVerified(true);
      setNewPassword("");
      setConfirmNewPassword("");
      showToast("Code verified! Now create your new password.");
    } catch {
      setError("Could not reach verification server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!resetVerified) return;
    const pwErr = validatePasswordStrength(newPassword);
    if (pwErr) {
      setError(pwErr);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError("Passwords do not match. Please enter the same password twice.");
      return;
    }

    setSubmitting(true);
    try {
      const normalized = email.trim().toLowerCase();
      if (cloudRecoveryReady && cloudEnabled) {
        const client = getSupabaseClient();
        if (!client) {
          setError("Supabase is not configured.");
          return;
        }
        const { error: updErr } = await client.auth.updateUser({ password: newPassword });
        if (updErr) {
          setError(updErr.message);
          return;
        }
        setCloudRecoveryReady(false);
        showToast("Password updated! You are now signed in.");
        router.push("/app");
        return;
      }

      const resetRes = await resetAccountPassword({
        email: normalized,
        newPassword,
      });
      if (!resetRes.ok) {
        setError(resetRes.error);
        return;
      }

      const loginRes = await login(normalized, newPassword, false);
      if (loginRes.ok) {
        showToast("Password updated! You are now signed in.");
        router.push("/app");
      } else {
        showToast("Password updated! Please sign in with your new password.");
        switchMode("signin");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setChangeErr(null);

    setChangingPw(true);
    try {
      const res = await changePassword(currPw, nextPw);
      if (!res.ok) {
        setChangeErr(res.error);
        return;
      }
      setCurrPw("");
      setNextPw("");
      setChangeOpen(false);
      showToast("Password updated successfully.");
    } finally {
      setChangingPw(false);
    }
  };

  if (!isLoaded) {
    return (
      <div className="max-w-[460px] mx-auto px-4 py-12">
        <div className="card p-8 h-96 animate-pulse bg-[var(--surface)]" />
      </div>
    );
  }

  if (user) {
    const openTasks = state.tasks.filter(isOpen);
    const values = Array.from(triageResults.values());
    const mustCount = values.filter((r) => r.category === "must").length;
    const laterCount = values.filter((r) => r.category === "later").length;
    const skipCount = values.filter((r) => r.category === "skip").length;
    const weekHours = today ? currentWeekHours(state.tasks, today) : 0;
    const cap = (today ? getWeekCapacity(state.settings, today) : state.settings.weeklyCapacityHours) || 20;
    const loadPct = Math.min(Math.round((weekHours / cap) * 100), 100);
    const overloaded = weekHours > cap;

    const initial = (user.name.trim()[0] ?? "S").toUpperCase();
    const genderLabel = user.gender ? GENDER_LABELS[user.gender] : "";
    const formattedDob = user.dob ? formatDate(user.dob) : "Not added";
    const memberSince = user.createdAt ? formatDate(user.createdAt.slice(0, 10)) : "Today";

    const handleSaveProfile = async (e: React.FormEvent) => {
      e.preventDefault();
      setEditErr(null);
      const res = await updateProfile({ name: editName, dob: editDob, gender: editGender });
      if (!res.ok) {
        setEditErr(res.error);
        return;
      }
      setEditOpen(false);
      showToast("Profile updated.");
    };

    const sendDeleteOtp = async () => {
      setDeleteErr(null);
      setDeleting(true);
      try {
        const pwCheck = await verifyPassword(deletePw);
        if (!pwCheck.ok) {
          setDeleteErr(pwCheck.error);
          return;
        }

        const { res, data } = await postVerifyOtp<{
          challengeToken?: string;
          error?: string;
        }>({ action: "send", email: user.email });

        if (!res.ok || !data.challengeToken) {
          setDeleteErr(data.error ?? "Could not send verification code. Please try again.");
          return;
        }

        setDeleteChallenge(data.challengeToken);
        setDeleteOtp("");
        showToast(`Verification code sent to ${user.email}.`);
      } catch {
        setDeleteErr("Could not reach verification server. Please try again.");
      } finally {
        setDeleting(false);
      }
    };

    const handleStartDeleteOtp = async (e: React.FormEvent) => {
      e.preventDefault();
      await sendDeleteOtp();
    };

    const handleConfirmDeleteOtp = async (e: React.FormEvent) => {
      e.preventDefault();
      setDeleteErr(null);
      if (!deleteChallenge) return;
      if (!/^\d{6}$/.test(deleteOtp.trim())) {
        setDeleteErr("Please enter the 6-digit code sent to your email.");
        return;
      }

      setDeleting(true);
      try {
        const { res, data } = await postVerifyOtp<{
          verifiedToken?: string;
          error?: string;
        }>({
          action: "confirm",
          email: user.email,
          code: deleteOtp.trim(),
          challengeToken: deleteChallenge,
        });

        if (!res.ok || !data.verifiedToken) {
          setDeleteErr(data.error ?? "Incorrect verification code. Please try again.");
          return;
        }

        // Capture full data backup BEFORE deleting the local account & storage slot
        const deletedAt = new Date().toISOString();
        const accountEmail = user.email;
        const accountName = user.name;
        const taskCount = state.tasks.length;
        const backupJson = buildAccountExportJson({
          user,
          tasks: state.tasks,
          settings: state.settings,
          deletedAt,
        });

        const delRes = await deleteAccount(deletePw);
        if (!delRes.ok) {
          setDeleteErr(delRes.error);
          return;
        }

        let mailSent = false;
        try {
          const mailRes = await fetch("/api/account/deleted", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-chronotriage-client": "1",
            },
            body: JSON.stringify({
              email: accountEmail,
              verifiedToken: data.verifiedToken,
              accountName,
              deletedAt,
              taskCount,
              backupJson,
            }),
          });
          mailSent = mailRes.ok;
        } catch {
          mailSent = false;
        }

        // Fallback: save local JSON backup if email delivery is unavailable
        if (!mailSent) {
          const blob = new Blob([backupJson], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "chronotriage-account-data.json";
          a.click();
          URL.revokeObjectURL(url);
        }

        resetDeleteState();
        setDeleteOpen(false);
        setFirstName("");
        setMiddleName("");
        setLastName("");
        setEmail("");
        setPassword("");
        showToast(
          mailSent
            ? `Account deleted. Confirmation email & data file sent to ${accountEmail}.`
            : "Account deleted & backup file downloaded."
        );
      } catch {
        setDeleteErr("Could not verify deletion code. Please try again.");
      } finally {
        setDeleting(false);
      }
    };

    return (
      <div className="max-w-[960px] mx-auto px-4 md:px-6 lg:px-8 py-8 md:py-10 space-y-6 pb-24 sm:pb-12">
        {/* Top Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-[var(--border)]">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
              Student Account
            </p>
            <h1 className="text-[26px] leading-[32px] font-bold text-[var(--text)]">
              Welcome back, {user.name}
            </h1>
            <p className="text-sm text-[var(--muted)]">
              Manage your profile details, reminder verification, and account security.
            </p>
          </div>
          <Link href="/app" className="btn-primary gap-2 whitespace-nowrap self-start sm:self-auto">
            Open dashboard
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>

        {/* 2-Column Executive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6 items-start">
          {/* Left Column: Identity Card */}
          <aside className="card overflow-hidden">
            <div className="h-1.5 bg-[var(--primary)]" />
            <div className="p-6 space-y-5">
              <div className="flex items-center gap-3.5">
                <span className="w-14 h-14 rounded-2xl bg-[var(--primary)] text-[var(--primary-fg)] font-heading font-bold text-xl flex items-center justify-center shrink-0">
                  {initial}
                </span>
                <div className="min-w-0 space-y-1">
                  <h2 className="text-lg font-bold text-[var(--text)] truncate">{user.name}</h2>
                  <p className="text-xs text-[var(--muted)] truncate">{user.email}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--skip-bg)] text-[var(--skip)]">
                      <CheckCircle2 size={11} aria-hidden="true" />
                      Active session
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--primary)]/10 text-[var(--primary)]">
                      <Cloud size={11} aria-hidden="true" />
                      {cloudEnabled
                        ? needsEmailConfirmation
                          ? "Verify email to sync"
                          : syncStatus === "syncing"
                          ? "Syncing..."
                          : syncStatus === "error"
                          ? "Sync retry pending"
                          : "Cloud synced"
                        : "Local storage"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Metadata rows */}
              <dl className="divide-y divide-[var(--border)] border-y border-[var(--border)] text-sm">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-xs text-[var(--muted)]">Date of birth</dt>
                  <dd className="text-xs font-medium text-[var(--text)]">{formattedDob}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-xs text-[var(--muted)]">Gender</dt>
                  <dd className="text-xs font-medium text-[var(--text)]">
                    {genderLabel || "Not added"}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-xs text-[var(--muted)]">Member since</dt>
                  <dd className="text-xs font-medium text-[var(--text)]">{memberSince}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-xs text-[var(--muted)]">Weekly limit</dt>
                  <dd className="text-xs font-medium text-[var(--text)]">
                    {cap}h / week
                  </dd>
                </div>
              </dl>

              {/* Profile actions */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditOpen((v) => !v);
                    setChangeOpen(false);
                    setDeleteOpen(false);
                    setEditName(user.name);
                    setEditDob(user.dob ?? "");
                    setEditGender(user.gender ?? "");
                    setEditErr(null);
                  }}
                  aria-expanded={editOpen}
                  className={cn(
                    "w-full gap-2 text-sm whitespace-nowrap",
                    editOpen ? "btn-primary" : "btn-secondary"
                  )}
                >
                  <User size={15} aria-hidden="true" />
                  Edit profile
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChangeOpen((v) => !v);
                    setEditOpen(false);
                    setDeleteOpen(false);
                    setChangeErr(null);
                  }}
                  aria-expanded={changeOpen}
                  className={cn(
                    "w-full gap-2 text-sm whitespace-nowrap",
                    changeOpen ? "btn-primary" : "btn-secondary"
                  )}
                >
                  <KeyRound size={15} aria-hidden="true" />
                  Change password
                </button>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    showToast("Signed out.");
                  }}
                  className="btn-secondary w-full gap-2 text-sm whitespace-nowrap hover:text-[var(--must)]"
                >
                  <LogOut size={15} aria-hidden="true" />
                  Sign out
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteOpen((v) => !v);
                    setEditOpen(false);
                    setChangeOpen(false);
                    resetDeleteState();
                  }}
                  aria-expanded={deleteOpen}
                  className={cn(
                    "w-full gap-2 text-sm whitespace-nowrap",
                    deleteOpen
                      ? "btn-danger"
                      : "btn-secondary text-[var(--must)] hover:border-[var(--must)]/50"
                  )}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Delete account
                </button>
              </div>
            </div>
          </aside>

          {/* Right Column: Forms + Workspace & Security Overview */}
          <div className="space-y-5">
            {editOpen && (
              <section className="card p-6 space-y-4" aria-label="Edit profile">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[var(--text)]">Edit profile details</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setEditOpen(false);
                      setEditErr(null);
                    }}
                    className="text-xs text-[var(--muted)] hover:text-[var(--text)]"
                  >
                    Close
                  </button>
                </div>
                <form onSubmit={handleSaveProfile} noValidate className="space-y-4">
                  <div className="space-y-1">
                    <label htmlFor="edit-name" className="label">
                      Display name
                    </label>
                    <input
                      id="edit-name"
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Your name"
                      className="input"
                      required
                    />
                  </div>
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label htmlFor="edit-dob-day" className="label">
                        Date of birth <span className="text-[var(--must)]">*</span>
                      </label>
                      <DobSelectRow
                        idPrefix="edit-dob"
                        value={editDob}
                        maxYear={maxDobYear}
                        onChange={setEditDob}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <span className="label">
                        Gender <span className="text-[var(--must)]">*</span>
                      </span>
                      <GenderPillGroup value={editGender} onChange={setEditGender} />
                    </div>
                  </div>
                  {editErr && (
                    <p
                      role="alert"
                      className="text-xs text-[var(--must)] bg-[var(--must-bg)] border border-[var(--must)]/30 rounded-lg px-3 py-2 flex items-center gap-2"
                    >
                      <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
                      <span>{editErr}</span>
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button type="submit" className="btn-primary text-sm">
                      Save changes
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditOpen(false);
                        setEditErr(null);
                      }}
                      className="btn-secondary text-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </section>
            )}

            {changeOpen && (
              <section className="card p-6 space-y-4" aria-label="Change password">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[var(--text)]">Update password</h2>
                  <button
                    type="button"
                    onClick={() => {
                      setChangeOpen(false);
                      setChangeErr(null);
                    }}
                    className="text-xs text-[var(--muted)] hover:text-[var(--text)]"
                  >
                    Close
                  </button>
                </div>
                <form onSubmit={handleChangePassword} noValidate className="space-y-4">
                  <div className="space-y-1">
                    <label htmlFor="curr-pw" className="label">
                      Current password
                    </label>
                    <input
                      id="curr-pw"
                      type="password"
                      autoComplete="current-password"
                      value={currPw}
                      onChange={(e) => setCurrPw(e.target.value)}
                      placeholder="Enter current password"
                      className="input"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="next-pw" className="label">
                      New password
                    </label>
                    <input
                      id="next-pw"
                      type="password"
                      autoComplete="new-password"
                      value={nextPw}
                      onChange={(e) => setNextPw(e.target.value)}
                      placeholder="Min 8 chars · A-Z · 0-9 · symbol"
                      className="input"
                      required
                    />
                    <PasswordStrengthMeter password={nextPw} />
                  </div>
                  {changeErr && (
                    <p
                      role="alert"
                      className="text-xs text-[var(--must)] bg-[var(--must-bg)] border border-[var(--must)]/30 rounded-lg px-3 py-2 flex items-center gap-2"
                    >
                      <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
                      <span>{changeErr}</span>
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button type="submit" disabled={changingPw} className="btn-primary text-sm">
                      {changingPw ? "Updating…" : "Update password"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChangeOpen(false);
                        setChangeErr(null);
                      }}
                      className="btn-secondary text-sm"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </section>
            )}

            {deleteOpen && (
              <section
                className="card p-6 space-y-4 border border-[var(--must)]/40"
                aria-label="Delete account"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[var(--must)] flex items-center gap-2">
                    <Trash2 size={16} aria-hidden="true" />
                    Delete account permanently
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteOpen(false);
                      resetDeleteState();
                    }}
                    className="text-xs text-[var(--muted)] hover:text-[var(--text)]"
                  >
                    Close
                  </button>
                </div>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  This permanently removes your account (<strong className="text-[var(--text)]">{user.email}</strong>) and all tasks and settings stored for this profile in this browser. This cannot be undone.
                </p>

                {!deleteChallenge ? (
                  <form onSubmit={handleStartDeleteOtp} noValidate className="space-y-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--must)]">
                      Step 1 of 2 · Confirm password &amp; send email OTP
                    </p>
                    <div className="space-y-1">
                      <label htmlFor="delete-pw" className="label">
                        Confirm your password
                      </label>
                      <input
                        id="delete-pw"
                        type="password"
                        autoComplete="current-password"
                        value={deletePw}
                        onChange={(e) => setDeletePw(e.target.value)}
                        placeholder="Enter your password to continue"
                        className="input"
                        required
                      />
                    </div>
                    {deleteErr && (
                      <p
                        role="alert"
                        className="text-xs text-[var(--must)] bg-[var(--must-bg)] border border-[var(--must)]/30 rounded-lg px-3 py-2 flex items-center gap-2"
                      >
                        <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
                        <span>{deleteErr}</span>
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={deleting}
                        className="btn-danger text-sm gap-1.5"
                      >
                        <ShieldCheck size={14} aria-hidden="true" />
                        {deleting ? "Sending OTP…" : "Send verification OTP"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteOpen(false);
                          resetDeleteState();
                        }}
                        className="btn-secondary text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <OtpStepForm
                    stepLabel="Step 2 of 2 · Verify email OTP to delete account"
                    email={user.email}
                    inputId="delete-otp"
                    code={deleteOtp}
                    onCodeChange={setDeleteOtp}
                    error={deleteErr}
                    submitting={deleting}
                    submitLabel="Verify OTP & delete account"
                    submittingLabel="Verifying & deleting…"
                    backLabel="Back"
                    danger
                    onSubmit={handleConfirmDeleteOtp}
                    onResend={sendDeleteOtp}
                    onBack={() => {
                      setDeleteChallenge(null);
                      setDeleteOtp("");
                      setDeleteErr(null);
                    }}
                  />
                )}
              </section>
            )}

            {/* Planner Snapshot Card */}
            <section className="card p-6 space-y-5" aria-labelledby="workspace-summary-heading">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <ListTodo size={18} className="text-[var(--primary)]" aria-hidden="true" />
                  <h2 id="workspace-summary-heading" className="text-base font-bold text-[var(--text)]">
                    Planner Overview
                  </h2>
                </div>
                <span className="text-xs text-[var(--muted)] tabular-nums">
                  {openTasks.length} open task{openTasks.length !== 1 ? "s" : ""}
                </span>
              </div>

              {/* This week's capacity progress bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text)]">This week&apos;s workload</span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      overloaded ? "text-[var(--must)]" : "text-[var(--muted)]"
                    )}
                  >
                    {weekHours}h / {cap}h ({loadPct}%)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[var(--bg)] border border-[var(--border)] overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      overloaded ? "bg-[var(--must)]" : "bg-[var(--primary)]"
                    )}
                    style={{ width: `${loadPct}%` }}
                  />
                </div>
              </div>

              {/* 3 Triage Buckets */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Link
                  href="/app"
                  className="p-3.5 rounded-xl bg-[var(--must-bg)]/50 border border-[var(--must)]/20 hover:border-[var(--must)]/50 transition-colors"
                >
                  <span className="text-xs font-semibold text-[var(--must)]">Must Do</span>
                  <p className="text-2xl font-bold text-[var(--text)] mt-1 tabular-nums">{mustCount}</p>
                  <p className="text-[11px] text-[var(--muted)]">Priority focus</p>
                </Link>

                <Link
                  href="/app/calendar"
                  className="p-3.5 rounded-xl bg-[var(--later-bg)]/50 border border-[var(--later)]/20 hover:border-[var(--later)]/50 transition-colors"
                >
                  <span className="text-xs font-semibold text-[var(--later)]">Schedule Later</span>
                  <p className="text-2xl font-bold text-[var(--text)] mt-1 tabular-nums">{laterCount}</p>
                  <p className="text-[11px] text-[var(--muted)]">Planned ahead</p>
                </Link>

                <Link
                  href="/app/forecast"
                  className="p-3.5 rounded-xl bg-[var(--skip-bg)]/50 border border-[var(--skip)]/20 hover:border-[var(--skip)]/50 transition-colors"
                >
                  <span className="text-xs font-semibold text-[var(--skip)]">Safe to Skip</span>
                  <p className="text-2xl font-bold text-[var(--text)] mt-1 tabular-nums">{skipCount}</p>
                  <p className="text-[11px] text-[var(--muted)]">Protected bandwidth</p>
                </Link>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[940px] mx-auto px-4 md:px-6 lg:px-8 py-6 md:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6 lg:gap-8 items-start">
        {/* Left Editorial Brand Column (Desktop) */}
        <aside className="hidden lg:flex flex-col justify-between card p-7 space-y-6 lg:sticky lg:top-24">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--primary)]/10 text-[var(--primary)] border border-[var(--primary)]/20">
              {cloudEnabled ? <Cloud size={13} aria-hidden="true" /> : <Clock size={13} aria-hidden="true" />}
              {cloudEnabled ? "Cloud-synced workspace" : "Student workspace"}
            </div>
            <h2 className="text-2xl leading-tight font-bold text-[var(--text)]">
              Focus on what matters. Skip the overwhelm.
            </h2>
            <p className="text-sm text-[var(--muted)] leading-relaxed">
              Keep every deadline, study limit, and focus session synced cleanly so you always know what deserves your next hour.
            </p>
          </div>

          <ul className="space-y-4 pt-2 border-t border-[var(--border)] text-sm">
            <li className="flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
                <Cloud size={15} aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-[var(--text)] text-xs uppercase tracking-wide">Multi-device sync</p>
                <p className="text-xs text-[var(--muted)] mt-0.5">Plan on your laptop and check off tasks on your phone seamlessly.</p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg bg-[var(--skip-bg)] text-[var(--skip)] flex items-center justify-center shrink-0 mt-0.5">
                <Timer size={15} aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-[var(--text)] text-xs uppercase tracking-wide">Focus timer &amp; streak</p>
                <p className="text-xs text-[var(--muted)] mt-0.5">25m &amp; 50m study sessions auto-log into today&apos;s study meter.</p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="w-8 h-8 rounded-lg bg-[var(--later-bg)] text-[var(--later)] flex items-center justify-center shrink-0 mt-0.5">
                <ShieldCheck size={15} aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-[var(--text)] text-xs uppercase tracking-wide">Private &amp; isolated</p>
                <p className="text-xs text-[var(--muted)] mt-0.5">Row Level Security &amp; email OTP verification protect your schedule.</p>
              </div>
            </li>
          </ul>

          <p className="text-[11px] text-[var(--muted)] pt-3 border-t border-[var(--border)]">
            Free for students · Export full JSON or .ics calendars anytime.
          </p>
        </aside>

        {/* Right Auth Card */}
        <div className="w-full max-w-[460px] mx-auto lg:max-w-none space-y-4">
          <div className="text-center lg:text-left space-y-1.5">
            <div className="inline-flex lg:hidden items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--primary)]/10 text-[var(--primary)] border border-[var(--primary)]/20">
              {cloudEnabled ? <Cloud size={13} aria-hidden="true" /> : <Clock size={13} aria-hidden="true" />}
              {cloudEnabled ? "Cloud-synced workspace" : "Student workspace"}
            </div>
            <h1 className="text-2xl sm:text-[26px] leading-tight font-bold text-[var(--text)]">
              {mode === "signin"
                ? "Welcome back"
                : mode === "signup"
                ? signupChallenge
                  ? "Verify your email"
                  : "Create your account"
                : "Reset your password"}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--muted)]">
              {mode === "signin"
                ? cloudEnabled
                  ? "Sign in to sync your deadlines, capacity schedule, and focus hours."
                  : "Sign in to open your study planner and enable daily focus plan emails."
                : mode === "signup"
                ? signupChallenge
                  ? "Enter the 6-digit verification code sent to your inbox."
                  : "Quick setup with 6-digit email verification."
                : "Verify your email to choose a new password."}
            </p>
          </div>

          <div className="card p-5 sm:p-6 space-y-4">
        {mode === "signup" && signupChallenge ? (
          <OtpStepForm
            stepLabel="Step 2 of 2 · Verify email to finish account"
            email={email.trim().toLowerCase()}
            inputId="signup-otp"
            code={signupOtp}
            onCodeChange={setSignupOtp}
            error={error}
            submitting={submitting}
            submitLabel="Verify & create account"
            submittingLabel="Verifying & creating account…"
            backLabel="Edit details"
            onSubmit={handleVerifySignupOtp}
            onResend={sendSignupOtp}
            onBack={() => {
              setSignupChallenge(null);
              setSignupOtp("");
              setError(null);
            }}
          />
        ) : mode !== "reset" ? (
          <>
            {/* Mode switcher */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg)] border border-[var(--border)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signin"}
                onClick={() => switchMode("signin")}
                className={cn(
                  "min-h-[40px] rounded-lg text-sm font-medium transition-colors focus-ring",
                  mode === "signin"
                    ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                )}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signup"}
                onClick={() => switchMode("signup")}
                className={cn(
                  "min-h-[40px] rounded-lg text-sm font-medium transition-colors focus-ring",
                  mode === "signup"
                    ? "bg-[var(--primary)] text-[var(--primary-fg)]"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                )}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {mode === "signup" && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <label htmlFor="auth-first-name" className="label text-xs sm:text-[13px]">
                        First name <span className="text-[var(--must)]">*</span>
                      </label>
                      <input
                        id="auth-first-name"
                        type="text"
                        autoComplete="off"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="input px-3 text-sm"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="auth-middle-name" className="label text-xs sm:text-[13px]">
                        Middle name
                      </label>
                      <input
                        id="auth-middle-name"
                        type="text"
                        autoComplete="off"
                        value={middleName}
                        onChange={(e) => setMiddleName(e.target.value)}
                        className="input px-3 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="auth-last-name" className="label text-xs sm:text-[13px]">
                        Last name <span className="text-[var(--must)]">*</span>
                      </label>
                      <input
                        id="auth-last-name"
                        type="text"
                        autoComplete="off"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="input px-3 text-sm"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="auth-dob-day" className="label">
                      Date of birth <span className="text-[var(--must)]">*</span>
                    </label>
                    <DobSelectRow
                      idPrefix="auth-dob"
                      value={dob}
                      maxYear={maxDobYear}
                      onChange={setDob}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="label">
                      Gender <span className="text-[var(--must)]">*</span>
                    </span>
                    <GenderPillGroup value={gender} onChange={setGender} />
                  </div>
                </>
              )}

              <div className="space-y-1">
                <label htmlFor="auth-email" className="label">
                  Email address <span className="text-[var(--must)]">*</span>
                </label>
                <div className="relative">
                  <Mail
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="input pl-9"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="label">
                    Password <span className="text-[var(--must)]">*</span>
                  </label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => switchMode("reset")}
                      className="text-xs font-medium text-[var(--primary)] hover:underline focus-ring rounded px-1 py-0.5"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === "signin" ? "Enter your password" : ""}
                    className="input pl-9 pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)] focus-ring rounded-lg p-2"
                  >
                    {showPassword ? (
                      <EyeOff size={16} aria-hidden="true" />
                    ) : (
                      <Eye size={16} aria-hidden="true" />
                    )}
                  </button>
                </div>
                {mode === "signup" &&
                  (password ? (
                    <PasswordStrengthMeter password={password} />
                  ) : (
                    <p className="text-xs text-[var(--muted)]">
                      Use 8+ characters with uppercase, lowercase, number, and symbol.
                    </p>
                  ))}
              </div>

              {/* Daily email opt-in */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] cursor-pointer hover:border-[var(--primary)]/40 transition-colors">
                <input
                  type="checkbox"
                  checked={useForReminders}
                  onChange={(e) => setUseForReminders(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--primary)] shrink-0"
                />
                <span className="text-xs text-[var(--text)] leading-relaxed">
                  Send my daily focus plan to this email{" "}
                  <span className="text-[var(--muted)]">
                    (enables 1-click &ldquo;Email me today&apos;s plan&rdquo;).
                  </span>
                </span>
              </label>

              {error && (
                <p
                  role="alert"
                  className="text-xs text-[var(--must)] bg-[var(--must-bg)] border border-[var(--must)]/30 rounded-lg px-3 py-2 flex items-center gap-2"
                >
                  <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full gap-2"
              >
                {submitting
                  ? mode === "signup"
                    ? "Sending code…"
                    : "Please wait…"
                  : mode === "signin"
                  ? "Sign in"
                  : "Verify email & create account"}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          </>
        ) : !resetChallenge && !cloudRecoveryReady ? (
          recoveryLinkSent ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[var(--skip-bg)]/60 border border-[var(--skip)]/25 space-y-1.5 text-sm text-[var(--text)]">
                <p className="font-semibold text-[var(--skip)] flex items-center gap-1.5">
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Recovery email sent
                </p>
                <p className="text-xs text-[var(--muted)]">
                  Open the password reset link sent to <strong>{email.trim().toLowerCase()}</strong> to choose a new password.
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="btn-secondary w-full gap-1.5 text-sm"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                Back to sign in
              </button>
            </div>
          ) : (
            <form onSubmit={handleSendResetCode} noValidate className="space-y-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
                {cloudEnabled ? "Password recovery" : "Step 1 of 3 · Verify email address"}
              </p>
              <div className="space-y-1">
                <label htmlFor="reset-email" className="label">
                  Registered email address
                </label>
                <div className="relative">
                  <Mail
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="input pl-9"
                    required
                  />
                </div>
                <p className="text-xs text-[var(--muted)]">
                  {cloudEnabled
                    ? "We'll email a secure password recovery link to reset your account password."
                    : "We'll send a 6-digit verification code to confirm this account belongs to you."}
                </p>
              </div>

              {error && (
                <p
                  role="alert"
                  className="text-xs text-[var(--must)] bg-[var(--must-bg)] border border-[var(--must)]/30 rounded-lg px-3 py-2 flex items-center gap-2"
                >
                  <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full gap-2"
              >
                <ShieldCheck size={16} aria-hidden="true" />
                {submitting
                  ? cloudEnabled
                    ? "Sending recovery link…"
                    : "Sending code…"
                  : cloudEnabled
                  ? "Send recovery link"
                  : "Send reset code"}
              </button>

              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="btn-secondary w-full gap-1.5 text-sm"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                Back to sign in
              </button>
            </form>
          )
        ) : !resetVerified ? (
          <OtpStepForm
            stepLabel="Step 2 of 3 · Verify OTP"
            email={email}
            inputId="reset-otp"
            code={otpCode}
            onCodeChange={setOtpCode}
            error={error}
            submitting={submitting}
            submitLabel="Verify code"
            submittingLabel="Verifying code…"
            backLabel="Back to sign in"
            onSubmit={handleVerifyResetOtp}
            onResend={() => handleSendResetCode()}
            onBack={() => switchMode("signin")}
          />
        ) : (
          <form onSubmit={handleSaveNewPassword} noValidate className="space-y-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
              Step 3 of 3 · Create new password
            </p>
            <div className="p-3 rounded-xl bg-[var(--skip-bg)]/60 border border-[var(--skip)]/25 flex items-center gap-2 text-xs text-[var(--skip)] font-medium">
              <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
              <span>OTP verified for {email.trim().toLowerCase()} — create your new password.</span>
            </div>

            <div className="space-y-1">
              <label htmlFor="reset-new-password" className="label">
                New password
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="reset-new-password"
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars · A-Z · 0-9 · symbol"
                  className="input pl-9 pr-11"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? "Hide password" : "Show password"}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)] focus-ring rounded-lg p-2"
                >
                  {showNewPassword ? (
                    <EyeOff size={16} aria-hidden="true" />
                  ) : (
                    <Eye size={16} aria-hidden="true" />
                  )}
                </button>
              </div>
              <PasswordStrengthMeter password={newPassword} />
            </div>

            <div className="space-y-1">
              <label htmlFor="reset-confirm-password" className="label">
                Confirm new password
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="reset-confirm-password"
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="input pl-9"
                  required
                />
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="text-xs text-[var(--must)] bg-[var(--must-bg)] border border-[var(--must)]/30 rounded-lg px-3 py-2 flex items-center gap-2"
              >
                <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full gap-2"
            >
              <KeyRound size={16} aria-hidden="true" />
              {submitting ? "Updating password…" : "Create new password & sign in"}
            </button>

            <button
              type="button"
              onClick={() => switchMode("signin")}
              className="btn-secondary w-full gap-1.5 text-sm"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              Back to sign in
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--muted)]">Just browsing?</span>
          <Link
            href="/app"
            className="text-[var(--primary)] font-medium hover:underline focus-ring rounded px-1 py-0.5"
          >
            Continue as guest →
          </Link>
        </div>
      </div>

      <p className="text-[11px] text-center lg:text-left text-[var(--muted)] px-1">
        {cloudEnabled
          ? "Secured with Supabase Auth, Postgres Row Level Security, and 6-digit email verification."
          : "Your data is stored privately on this device only (PBKDF2-SHA256 · per-user isolation · 8h session expiry)."}
      </p>
        </div>
      </div>
    </div>
  );
}

function OtpStepForm({
  stepLabel,
  email,
  inputId,
  code,
  onCodeChange,
  error,
  submitting,
  submitLabel,
  submittingLabel,
  backLabel,
  danger = false,
  onSubmit,
  onResend,
  onBack,
}: {
  stepLabel: string;
  email: string;
  inputId: string;
  code: string;
  onCodeChange: (v: string) => void;
  error: string | null;
  submitting: boolean;
  submitLabel: string;
  submittingLabel: string;
  backLabel: string;
  danger?: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onResend: () => void;
  onBack: () => void;
}) {
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-1">
        <p
          className={cn(
            "text-[11px] font-semibold uppercase tracking-wider",
            danger ? "text-[var(--must)]" : "text-[var(--primary)]"
          )}
        >
          {stepLabel}
        </p>
        <p className="text-xs text-[var(--muted)]">
          Enter the 6-digit verification code sent to{" "}
          <strong className="text-[var(--text)]">{email}</strong>.
        </p>
      </div>

      <div className="space-y-1">
        <label htmlFor={inputId} className="label">
          6-digit verification code
        </label>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => onCodeChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="123456"
          className="input text-center tracking-widest font-mono"
          autoFocus
          required
        />
        <p className="text-[11px] text-[var(--muted)]">
          Valid for 10 minutes — check Inbox or Spam from chronotriage.ai@gmail.com.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs text-[var(--must)] bg-[var(--must-bg)] border border-[var(--must)]/30 rounded-lg px-3 py-2 flex items-center gap-2"
        >
          <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={submitting || code.length !== 6}
        className={cn(danger ? "btn-danger" : "btn-primary", "w-full gap-2")}
      >
        <ShieldCheck size={16} aria-hidden="true" />
        {submitting ? submittingLabel : submitLabel}
      </button>

      <div className="flex items-center justify-between text-xs pt-1">
        <button
          type="button"
          onClick={onResend}
          disabled={submitting}
          className="text-[var(--primary)] hover:underline focus-ring rounded px-1 py-0.5"
        >
          Resend code
        </button>
        <button
          type="button"
          onClick={onBack}
          className="text-[var(--muted)] hover:text-[var(--text)] focus-ring rounded px-1 py-0.5"
        >
          {backLabel}
        </button>
      </div>
    </form>
  );
}
