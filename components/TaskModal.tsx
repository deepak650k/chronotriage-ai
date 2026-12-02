// components/TaskModal.tsx – Streamlined add/edit/delete task modal with 1-tap presets, live preview, and Save & add another

"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  X,
  AlertCircle,
  Trash2,
  ChevronDown,
  ChevronUp,
  Flame,
  Clock,
  Leaf,
  Plus,
  Mic,
  MicOff,
} from "lucide-react";
import { addDays, format } from "date-fns";
import type { Category, Task } from "@/lib/types";
import { useApp } from "@/lib/context";
import { useToast } from "@/components/Toast";
import { sanitizeTitle, sanitizeNotes, sanitizeText } from "@/lib/sanitize";
import { isSpeechInputSupported, startVoiceRecognition } from "@/lib/speech";
import { triage } from "@/lib/triage";
import { cn, importanceLabel, COURSE_TAGS } from "@/lib/utils";
import ConfirmDialog from "./ConfirmDialog";

const STUDY_PRESETS = [
  { id: "assignment", label: "Assignment", hours: "3", importance: 7, course: "" },
  { id: "exam", label: "Exam / Quiz", hours: "5", importance: 9, course: "" },
  { id: "lab", label: "Lab Report", hours: "4", importance: 7, course: "Physics" },
  { id: "reading", label: "Reading", hours: "1", importance: 4, course: "" },
  { id: "club", label: "Club / Extra", hours: "2", importance: 2, course: "" },
] as const;

const QUICK_HOURS = [
  { label: "30m", value: "0.5" },
  { label: "1h", value: "1" },
  { label: "2h", value: "2" },
  { label: "4h", value: "4" },
  { label: "6h", value: "6" },
];
const IMPORTANCE_TIERS = [
  { label: "Low", value: 2, hint: "Optional / extra" },
  { label: "Medium", value: 5, hint: "Regular coursework" },
  { label: "High", value: 7, hint: "Graded / important" },
  { label: "Critical", value: 9, hint: "Exam / major project" },
] as const;

interface Props {
  open: boolean;
  task?: Task;
  defaultDate?: string;
  onClose: () => void;
}

interface FormData {
  title: string;
  course: string;
  dueDate: string;
  estimatedHours: string;
  importance: number;
  dependsOn: string[];
  notes: string;
  userOverride: Category | "";
}

type FormErrors = Partial<Record<keyof FormData, string>>;

const CATEGORY_META: Record<
  Category,
  { label: string; badgeClass: string; Icon: typeof Flame }
> = {
  must: {
    label: "Must Do",
    badgeClass: "bg-[var(--must-bg)] text-[var(--must)] border-[var(--must)]/30",
    Icon: Flame,
  },
  later: {
    label: "Schedule Later",
    badgeClass: "bg-[var(--later-bg)] text-[var(--later)] border-[var(--later)]/30",
    Icon: Clock,
  },
  skip: {
    label: "Safe to Skip",
    badgeClass: "bg-[var(--skip-bg)] text-[var(--skip)] border-[var(--skip)]/30",
    Icon: Leaf,
  },
};

function validate(data: FormData): FormErrors {
  const errors: FormErrors = {};
  const cleanTitle = sanitizeTitle(data.title);
  if (!cleanTitle) errors.title = "Title is required.";
  else if (data.title.trim().length > 80)
    errors.title = "Title must be 80 characters or fewer.";
  if (!data.dueDate) errors.dueDate = "Due date is required.";
  const h = parseFloat(data.estimatedHours);
  if (Number.isNaN(h) || h < 0.5 || h > 40) {
    errors.estimatedHours = "Enter hours between 0.5 and 40.";
  }
  return errors;
}

function buildInitialForm(task?: Task, defaultDate?: string): FormData {
  if (task) {
    return {
      title: task.title,
      course: task.course,
      dueDate: task.dueDate,
      estimatedHours: String(task.estimatedHours),
      importance: task.importance,
      dependsOn: task.dependsOn,
      notes: task.notes,
      userOverride: task.userOverride ?? "",
    };
  }
  return {
    title: "",
    course: "",
    dueDate: defaultDate ?? format(new Date(), "yyyy-MM-dd"),
    estimatedHours: "2",
    importance: 5,
    dependsOn: [],
    notes: "",
    userOverride: "",
  };
}

export default function TaskModal({ open, task, defaultDate, onClose }: Props) {
  if (!open) return null;
  const modalKey = `${task?.id ?? "new"}-${defaultDate ?? ""}`;
  return (
    <TaskModalInner
      key={modalKey}
      task={task}
      defaultDate={defaultDate}
      onClose={onClose}
    />
  );
}

function TaskModalInner({
  task,
  defaultDate,
  onClose,
}: Omit<Props, "open">) {
  const { state, addTask, updateTask, deleteTask, today } = useApp();
  const { showToast } = useToast();
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstFocusRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const stopRecRef = useRef<(() => void) | null>(null);
  const [listeningTitle, setListeningTitle] = useState(false);

  const toggleTitleVoice = () => {
    if (listeningTitle) {
      stopRecRef.current?.();
      stopRecRef.current = null;
      setListeningTitle(false);
      return;
    }
    const stop = startVoiceRecognition({
      onTranscript: (spoken) => {
        setForm((prev) => ({
          ...prev,
          title: spoken.slice(0, 80),
        }));
      },
      onError: (msg) => {
        showToast(msg);
        setListeningTitle(false);
      },
      onEnd: () => {
        setListeningTitle(false);
        stopRecRef.current = null;
      },
    });
    if (!stop) {
      showToast("Voice input isn't supported in this browser.");
      return;
    }
    stopRecRef.current = stop;
    setListeningTitle(true);
  };

  const [form, setForm] = useState<FormData>(() =>
    buildInitialForm(task, defaultDate)
  );
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [showMore, setShowMore] = useState<boolean>(() =>
    Boolean(task && (task.notes || task.userOverride))
  );
  const [showExactScore, setShowExactScore] = useState<boolean>(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);

  const liveErrors = useMemo(() => validate(form), [form]);
  const isValid = Object.keys(liveErrors).length === 0;

  // Real-time priority preview so students see the bucket BEFORE hitting Save
  const preview = useMemo(() => {
    if (!form.dueDate) return null;
    const h = parseFloat(form.estimatedHours);
    const hours = Number.isNaN(h) ? 2 : Math.min(Math.max(h, 0.5), 40);
    const previewId = task?.id ?? "__preview__";
    const candidate: Task = {
      id: previewId,
      title: sanitizeTitle(form.title) || "New task",
      course: sanitizeText(form.course, 40),
      dueDate: form.dueDate,
      estimatedHours: Math.round(hours * 2) / 2,
      importance: form.importance,
      status: task?.status ?? "todo",
      dependsOn: form.dependsOn,
      notes: "",
      userOverride: form.userOverride === "" ? null : (form.userOverride as Category),
      createdAt: task?.createdAt ?? "2026-01-01T00:00:00.000Z",
    };
    const simulated = task
      ? state.tasks.map((t) => (t.id === candidate.id ? candidate : t))
      : [...state.tasks, candidate];
    const res = triage(simulated, state.settings, today ?? undefined).get(previewId);
    return res ?? null;
  }, [form, state.tasks, state.settings, task, today]);

  useEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => firstFocusRef.current?.focus(), 50);
    return () => {
      clearTimeout(t);
      stopRecRef.current?.();
      openerRef.current?.focus();
    };
  }, []);

  useEffect(() => {
    if (confirmDelete) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [confirmDelete, onClose]);

  const handleBlur = useCallback(
    (field: string) => {
      setTouched((prev) => new Set([...prev, field]));
      setErrors(validate(form));
    },
    [form]
  );

  const saveTaskForm = (keepOpen = false) => {
    const allTouched = new Set(Object.keys(form));
    setTouched(allTouched);
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const payload = {
      title: sanitizeTitle(form.title),
      course: sanitizeText(form.course, 40),
      dueDate: form.dueDate,
      estimatedHours: Math.round(parseFloat(form.estimatedHours) * 2) / 2,
      importance: form.importance,
      status: task?.status ?? ("todo" as const),
      dependsOn: form.dependsOn,
      notes: sanitizeNotes(form.notes),
      userOverride: form.userOverride === "" ? null : (form.userOverride as Category),
    };

    if (task) {
      const updated = { ...task, ...payload };
      updateTask(updated);
      const label = triage(
        state.tasks.map((t) => (t.id === updated.id ? updated : t)),
        state.settings,
        today ?? undefined
      ).get(updated.id)?.category;
      showToast(
        label
          ? `Saved as ${CATEGORY_META[label].label}.`
          : `Saved "${updated.title}".`
      );
      onClose();
      return;
    }

    const created = addTask(payload);
    const label =
      triage([...state.tasks, created], state.settings, today ?? undefined).get(
        created.id
      )?.category ?? "later";
    showToast(`Added "${created.title}" → ${CATEGORY_META[label].label}.`);

    if (keepOpen) {
      setForm({
        ...buildInitialForm(undefined, defaultDate),
        dueDate: form.dueDate,
        course: form.course,
      });
      setActivePreset(null);
      setTouched(new Set());
      setErrors({});
      setTimeout(() => firstFocusRef.current?.focus(), 30);
    } else {
      onClose();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveTaskForm(false);
  };

  const dueChips = [
    { label: "Today", offset: 0 },
    { label: "Tomorrow", offset: 1 },
    { label: "+3 days", offset: 3 },
    { label: "Next week", offset: 7 },
  ].map((d) => ({
    label: d.label,
    val: format(addDays(today ?? new Date(), d.offset), "yyyy-MM-dd"),
  }));

  const previewMeta = preview ? CATEGORY_META[preview.category] : null;
  const PreviewIcon = previewMeta?.Icon ?? Clock;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 bg-black/50"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
          className="bg-[var(--surface)] w-full h-full sm:h-auto sm:max-w-[540px] sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4 overflow-y-auto sm:max-h-[92vh]"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="modal-title" className="text-xl font-bold text-[var(--text)]">
                {task ? "Edit task" : "Add task"}
              </h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                {task
                  ? "Update details and priority updates automatically."
                  : "Pick a quick template or type a task — takes 5 seconds."}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="text-[var(--muted)] hover:text-[var(--text)] focus-ring rounded-lg min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          {/* Quick templates */}
          {!task && (
            <div className="flex flex-wrap gap-1.5" aria-label="Quick study presets">
              {STUDY_PRESETS.map((preset) => {
                const selected = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setActivePreset(preset.id);
                      setForm((prev) => ({
                        ...prev,
                        estimatedHours: preset.hours,
                        importance: preset.importance,
                        course: prev.course || preset.course,
                      }));
                    }}
                    className={cn(
                      "text-xs px-3 py-1.5 rounded-full border transition-colors focus-ring font-medium",
                      selected
                        ? "border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--primary)]/60"
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {/* Title */}
            <Field
              id="title"
              label="What needs doing? *"
              error={touched.has("title") ? errors.title : undefined}
            >
              <div className="flex items-center gap-2">
                <input
                  ref={firstFocusRef}
                  id="title"
                  type="text"
                  maxLength={80}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  onBlur={() => handleBlur("title")}
                  className={cn(
                    "input flex-1",
                    touched.has("title") && errors.title && "border-[var(--must)]"
                  )}
                  aria-invalid={Boolean(touched.has("title") && errors.title)}
                  aria-describedby={touched.has("title") && errors.title ? "title-error" : undefined}
                  placeholder={listeningTitle ? "Listening… speak your task title" : "e.g. Physics lab report, Mathematics assignment 4"}
                />
                {isSpeechInputSupported() && (
                  <button
                    type="button"
                    onClick={toggleTitleVoice}
                    aria-label={listeningTitle ? "Stop voice dictation" : "Dictate task title"}
                    title={listeningTitle ? "Stop listening" : "Speak task title"}
                    className={cn(
                      "min-h-[44px] px-3 rounded-lg border shrink-0 focus-ring flex items-center justify-center",
                      listeningTitle
                        ? "border-[var(--must)] bg-[var(--must-bg)] text-[var(--must)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]"
                    )}
                  >
                    {listeningTitle ? (
                      <MicOff size={17} aria-hidden="true" />
                    ) : (
                      <Mic size={17} aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
            </Field>

            {/* Due date + Estimated hours side-by-side */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Field
                id="dueDate"
                label="Due date *"
                error={touched.has("dueDate") ? errors.dueDate : undefined}
              >
                <input
                  id="dueDate"
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  onBlur={() => handleBlur("dueDate")}
                  className={cn(
                    "input",
                    touched.has("dueDate") && errors.dueDate && "border-[var(--must)]"
                  )}
                  aria-invalid={Boolean(touched.has("dueDate") && errors.dueDate)}
                  aria-describedby={
                    touched.has("dueDate") && errors.dueDate ? "dueDate-error" : undefined
                  }
                />
                <div className="flex flex-wrap gap-1 pt-1">
                  {dueChips.map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      onClick={() => setForm({ ...form, dueDate: d.val })}
                      className={cn(
                        "text-[11px] px-2 py-0.5 rounded-md border transition-colors focus-ring",
                        form.dueDate === d.val
                          ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] font-medium"
                          : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </Field>

              <Field
                id="estimatedHours"
                label="Time needed (hrs) *"
                error={touched.has("estimatedHours") ? errors.estimatedHours : undefined}
              >
                <input
                  id="estimatedHours"
                  type="number"
                  min={0.5}
                  max={40}
                  step={0.5}
                  value={form.estimatedHours}
                  onChange={(e) => setForm({ ...form, estimatedHours: e.target.value })}
                  onBlur={() => handleBlur("estimatedHours")}
                  className={cn(
                    "input",
                    touched.has("estimatedHours") &&
                      errors.estimatedHours &&
                      "border-[var(--must)]"
                  )}
                  aria-invalid={Boolean(touched.has("estimatedHours") && errors.estimatedHours)}
                  aria-describedby={
                    touched.has("estimatedHours") && errors.estimatedHours
                      ? "estimatedHours-error"
                      : undefined
                  }
                />
                <div className="flex flex-wrap gap-1 pt-1">
                  {QUICK_HOURS.map((h) => (
                    <button
                      key={h.value}
                      type="button"
                      onClick={() => setForm({ ...form, estimatedHours: h.value })}
                      className={cn(
                        "text-[11px] px-2 py-0.5 rounded-md border transition-colors focus-ring",
                        form.estimatedHours === h.value
                          ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] font-medium"
                          : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                      )}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </Field>
            </div>

            {/* Course / tag */}
            <Field id="course" label="Course / tag (optional)">
              <div className="space-y-2">
                <input
                  id="course"
                  type="text"
                  maxLength={40}
                  value={form.course}
                  onChange={(e) => setForm({ ...form, course: e.target.value })}
                  className="input"
                  placeholder="Pick a course below or type your own"
                />
                <div className="flex flex-wrap gap-1.5">
                  {COURSE_TAGS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        setForm({ ...form, course: form.course === c ? "" : c })
                      }
                      className={cn(
                        "text-[11px] px-2.5 py-1 rounded-md border transition-colors focus-ring",
                        form.course === c
                          ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] font-medium"
                          : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                      )}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </Field>

            {/* Simple 1-tap Priority selector + optional fine-tune */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="label">
                  Priority — {form.importance}/10 ({importanceLabel(form.importance)})
                </span>
                <button
                  type="button"
                  onClick={() => setShowExactScore((v) => !v)}
                  className="text-xs text-[var(--primary)] hover:underline"
                >
                  {showExactScore ? "Hide slider" : "Fine-tune (1–10)"}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Importance level">
                {IMPORTANCE_TIERS.map((tier) => {
                  const active =
                    (tier.label === "Low" && form.importance <= 3) ||
                    (tier.label === "Medium" && form.importance >= 4 && form.importance <= 6) ||
                    (tier.label === "High" && form.importance >= 7 && form.importance <= 8) ||
                    (tier.label === "Critical" && form.importance >= 9);
                  return (
                    <button
                      key={tier.label}
                      type="button"
                      onClick={() => setForm({ ...form, importance: tier.value })}
                      className={cn(
                        "px-2.5 py-2 rounded-xl border text-left transition-colors focus-ring",
                        active
                          ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--text)]"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--primary)]/60"
                      )}
                    >
                      <span className="block text-xs font-semibold">{tier.label}</span>
                      <span className="block text-[10px] text-[var(--muted)] truncate">
                        {tier.hint}
                      </span>
                    </button>
                  );
                })}
              </div>

              {showExactScore && (
                <div className="pt-1 space-y-1">
                  <input
                    id="importance"
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={form.importance}
                    aria-label="Importance score from 1 to 10"
                    onChange={(e) =>
                      setForm({ ...form, importance: parseInt(e.target.value, 10) })
                    }
                    className="w-full accent-[var(--primary)] min-h-[36px] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-[var(--muted)]">
                    <span>1 (optional)</span>
                    <span>10 (critical)</span>
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible More options */}
            <div className="border-t border-[var(--border)] pt-3 space-y-3">
              <button
                type="button"
                onClick={() => setShowMore((v) => !v)}
                aria-expanded={showMore}
                className="flex items-center justify-between w-full text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] py-1 focus-ring rounded"
              >
                <span>
                  More options (notes{task ? ", label override" : ""})
                </span>
                {showMore ? (
                  <ChevronUp size={15} aria-hidden="true" />
                ) : (
                  <ChevronDown size={15} aria-hidden="true" />
                )}
              </button>

              {showMore && (
                <div className="space-y-3 pt-1">
                  <Field id="notes" label="Notes">
                    <textarea
                      id="notes"
                      rows={2}
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      className="input resize-none py-2"
                      placeholder="Links, chapter pages, or submission checklist..."
                    />
                  </Field>

                  {task && (
                    <div className="space-y-1.5">
                      <span className="label text-xs">Bucket override</span>
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { val: "" as const, label: "Auto" },
                          { val: "must" as const, label: "Must Do" },
                          { val: "later" as const, label: "Schedule Later" },
                          { val: "skip" as const, label: "Safe to Skip" },
                        ]).map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => setForm({ ...form, userOverride: opt.val })}
                            className={cn(
                              "text-xs px-2.5 py-1 rounded-lg border transition-colors focus-ring",
                              form.userOverride === opt.val
                                ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] font-medium"
                                : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Live triage preview strip */}
            {preview && previewMeta && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/80 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--muted)]">Suggested bucket:</span>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold",
                      previewMeta.badgeClass
                    )}
                  >
                    <PreviewIcon size={12} aria-hidden="true" />
                    {previewMeta.label}
                  </span>
                  <span className="text-[var(--muted)] tabular-nums">
                    Score {preview.score}
                  </span>
                </div>
              </div>
            )}

            {/* Sticky Footer Actions */}
            <div className="sticky bottom-0 z-10 bg-[var(--surface)] border-t border-[var(--border)] -mx-5 sm:-mx-6 px-5 sm:px-6 pt-3 pb-1 flex flex-wrap items-center justify-between gap-2">
              {task ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="btn-danger gap-1.5 text-sm"
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!isValid}
                  onClick={() => saveTaskForm(true)}
                  className="btn-secondary gap-1 text-xs sm:text-sm"
                >
                  <Plus size={15} aria-hidden="true" />
                  Save &amp; add another
                </button>
              )}

              <div className="flex gap-2 ml-auto">
                <button type="button" onClick={onClose} className="btn-secondary text-sm">
                  Cancel
                </button>
                <button type="submit" disabled={!isValid} className="btn-primary text-sm">
                  {task ? "Save changes" : "Save task"}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {task && (
        <ConfirmDialog
          open={confirmDelete}
          title="Delete this task?"
          body="Delete this task? This cannot be undone."
          confirmLabel="Delete task"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            deleteTask(task.id);
            setConfirmDelete(false);
            showToast(`Deleted "${task.title}".`);
            onClose();
          }}
        />
      )}
    </>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="label text-xs sm:text-sm">
        {label}
      </label>
      {children}
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-xs text-[var(--must)] flex items-center gap-1"
        >
          <AlertCircle size={14} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}
