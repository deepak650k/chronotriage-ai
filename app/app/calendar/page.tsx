// app/app/calendar/page.tsx – Calendar view (/app/calendar)

"use client";

import { useEffect, useState } from "react";
import { CalendarArrowDown, CalendarPlus } from "lucide-react";
import type { Task } from "@/lib/types";
import { useApp } from "@/lib/context";
import { useToast } from "@/components/Toast";
import { buildIcsCalendar, downloadIcsFile } from "@/lib/icsExport";
import { isOpen } from "@/lib/triage";
import CalendarGrid from "@/components/CalendarGrid";
import CalendarImportModal from "@/components/CalendarImportModal";
import DayPanel from "@/components/DayPanel";
import TaskModal from "@/components/TaskModal";

export default function CalendarPage() {
  const { state, triageResults, updateSettings, isLoaded, today } = useApp();
  const { showToast } = useToast();
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [modalDate, setModalDate] = useState<string | undefined>();
  const [editingTask, setEditingTask] = useState<Task | undefined>();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const gcal = params.get("gcal");
    if (!gcal) return;
    params.delete("gcal");
    const nextSearch = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`
    );
    queueMicrotask(() => {
      if (gcal === "ready") {
        setGoogleReady(true);
        setImportOpen(true);
      } else if (gcal === "denied") {
        showToast("Google Calendar sign-in was cancelled.");
      } else if (gcal === "error") {
        showToast("Could not connect Google Calendar. Try Secret iCal link or .ics file.");
      }
    });
  }, [showToast]);

  const handleDayClick = (isoDate: string) => {
    const hasOpenOnDay = state.tasks.some(
      (t) =>
        t.dueDate === isoDate &&
        (t.status === "todo" || t.status === "in_progress")
    );
    if (hasOpenOnDay) {
      setSelectedDay(isoDate);
    } else {
      setEditingTask(undefined);
      setModalDate(isoDate);
      setModalOpen(true);
    }
  };

  const handleChipClick = (task: Task) => {
    setSelectedDay(task.dueDate);
  };

  if (!isLoaded) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 md:px-6 lg:px-8 py-8 space-y-4">
        <div className="h-8 w-44 rounded bg-[var(--border)] animate-pulse" />
        <div className="h-96 rounded-xl bg-[var(--border)] animate-pulse" />
      </div>
    );
  }

  const openCount = state.tasks.filter(isOpen).length;

  const handleExportIcs = () => {
    const ics = buildIcsCalendar({
      tasks: state.tasks,
      results: triageResults,
      now: today ?? new Date(),
    });
    downloadIcsFile(ics);
    showToast(
      `Exported ${openCount} deadline${openCount === 1 ? "" : "s"} (.ics) — open in Google or Apple Calendar.`
    );
  };

  return (
    <div className="max-w-[1120px] mx-auto px-4 md:px-6 lg:px-8 py-6 md:py-8 space-y-4 pb-24 sm:pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] leading-[34px] font-bold text-[var(--text)]">
            Calendar
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Click a task chip to inspect or update it. Click an empty day to add a deadline.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="btn-primary gap-1.5 text-sm"
          >
            <CalendarPlus size={16} aria-hidden="true" />
            Add calendar
          </button>
          <button
            type="button"
            onClick={handleExportIcs}
            disabled={openCount === 0}
            className="btn-secondary gap-1.5 text-sm disabled:opacity-40"
          >
            <CalendarArrowDown size={16} aria-hidden="true" />
            Export .ics
          </button>
        </div>
      </div>

      <CalendarGrid
        tasks={state.tasks}
        results={triageResults}
        onDayClick={handleDayClick}
        onChipClick={handleChipClick}
        settings={state.settings}
      />

      <DayPanel
        date={selectedDay}
        tasks={state.tasks}
        results={triageResults}
        settings={state.settings}
        onUpdateDailyLimit={(dateIso, hours) => {
          const next = { ...(state.settings.dailyOverrides ?? {}) };
          if (hours === null) delete next[dateIso];
          else next[dateIso] = hours;
          updateSettings({ dailyOverrides: next });
        }}
        onClose={() => setSelectedDay(null)}
        onAddTask={(date) => {
          setEditingTask(undefined);
          setModalDate(date);
          setModalOpen(true);
        }}
        onEditTask={(task) => {
          setModalDate(undefined);
          setEditingTask(task);
          setModalOpen(true);
        }}
      />

      <CalendarImportModal
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          setGoogleReady(false);
        }}
        initialGoogleReady={googleReady}
        onConsumeGoogleReady={() => setGoogleReady(false)}
      />

      <TaskModal
        open={modalOpen}
        task={editingTask}
        defaultDate={modalDate}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(undefined);
          setModalDate(undefined);
        }}
      />
    </div>
  );
}
