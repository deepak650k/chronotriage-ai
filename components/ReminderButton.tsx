// components/ReminderButton.tsx – Send email reminder via /api/reminders

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, ShieldAlert } from "lucide-react";
import type { Task, TriageResult, Settings } from "@/lib/types";
import { useApp } from "@/lib/context";
import { useToast } from "@/components/Toast";
import { currentWeekHours, getWeekCapacity } from "@/lib/triage";
import { isReminderEmailVerified } from "@/lib/storage";
import { format } from "date-fns";

interface Props {
  settings: Settings;
  tasks: Task[];
  results: Map<string, TriageResult>;
  today?: Date;
}

export default function ReminderButton({ settings, tasks, results, today }: Props) {
  const router = useRouter();
  const { updateSettings } = useApp();
  const { showToast } = useToast();
  const [sending, setSending] = useState(false);

  const noEmail = !settings.reminderEmail.trim();
  const verified = isReminderEmailVerified(settings);

  const mustDo = tasks
    .filter((t) => results.get(t.id)?.category === "must")
    .slice(0, 20)
    .map((t) => ({
      title: t.title,
      dueDate: t.dueDate,
      reason: results.get(t.id)?.reason ?? "",
    }));

  const skipSuggestions = tasks
    .filter((t) => results.get(t.id)?.category === "skip")
    .slice(0, 20)
    .map((t) => ({
      title: t.title,
      dueDate: t.dueDate,
      reason: results.get(t.id)?.reason ?? "",
    }));

  const refDate = today ?? new Date();
  const weekHours = currentWeekHours(tasks, refDate);
  const weekCapacity = getWeekCapacity(settings, refDate);
  const loadRatio =
    weekCapacity > 0
      ? Math.min(weekHours / weekCapacity, 10)
      : 0;

  // Button state derivation
  const isDisabled = noEmail || !verified || sending;

  let title: string;
  let label: string;
  if (noEmail) {
    title = "Add your email in Settings first";
    label = "Email me today's plan";
  } else if (!verified) {
    title = "Verify your email in Settings before sending";
    label = "Verify email first";
  } else if (sending) {
    title = "Sending…";
    label = "Sending…";
  } else {
    title = "Email me today's plan";
    label = "Email me today's plan";
  }

  const send = async () => {
    if (isDisabled) return;
    setSending(true);
    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-chronotriage-client": "1" },
        body: JSON.stringify({
          email: settings.reminderEmail.trim(),
          verifiedToken: settings.verifiedEmailToken ?? "",
          date: format(new Date(), "yyyy-MM-dd"),
          mustDo,
          skipSuggestions,
          loadRatio,
        }),
      });
      if (res.status === 429) {
        showToast("Slow down a little and try again.");
        return;
      }
      if (res.status === 403 || res.status === 400) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        updateSettings({ verifiedReminderEmail: "", verifiedEmailToken: "" });
        showToast(
          errData.error
            ? `${errData.error} Please verify once in Settings.`
            : "Email verification expired or changed. Please verify once in Settings.",
          {
            label: "Verify now",
            onClick: () => router.push("/app/settings#reminder-email"),
          }
        );
        return;
      }
      if (!res.ok) {
        showToast("Could not send the reminder. Try again in a minute.");
        return;
      }
      showToast("Reminder sent! Check your inbox.");
    } catch {
      showToast("Could not send the reminder. Try again in a minute.");
    } finally {
      setSending(false);
    }
  };

  if (!noEmail && !verified) {
    return (
      <Link
        href="/app/settings#reminder-email"
        title="Click to verify your email in Settings"
        className="btn-secondary gap-2 text-sm"
        aria-label="Verify email first in Settings"
      >
        <ShieldAlert size={16} aria-hidden="true" className="text-amber-500" />
        Verify email first
      </Link>
    );
  }

  return (
    <button
      onClick={send}
      disabled={isDisabled}
      title={title}
      className="btn-secondary gap-2 text-sm"
      aria-label={label}
    >
      <Mail size={16} aria-hidden="true" />
      {label}
    </button>
  );
}
