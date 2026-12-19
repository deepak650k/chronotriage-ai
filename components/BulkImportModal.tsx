// components/BulkImportModal.tsx – Paste syllabus or upload CSV to import multiple tasks

"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet, Sparkles, Upload, X, CheckSquare } from "lucide-react";
import { useApp } from "@/lib/context";
import { useToast } from "./Toast";
import {
  parseSyllabusText,
  SAMPLE_SYLLABUS_TEXT,
  type ParsedSyllabusItem,
} from "@/lib/syllabusParser";

interface Props {
  open: boolean;
  onClose: () => void;
}

interface EditableRow extends ParsedSyllabusItem {
  selected: boolean;
}

export default function BulkImportModal({ open, onClose }: Props) {
  const { addTask, today } = useApp();
  const { showToast } = useToast();
  const [rawText, setRawText] = useState("");
  const [rows, setRows] = useState<EditableRow[]>([]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const parseAndLoadRows = (text: string) => {
    setRawText(text);
    const parsed = parseSyllabusText(text, today ?? new Date());
    setRows(parsed.map((item) => ({ ...item, selected: true })));
  };

  const updateRow = (idx: number, patch: Partial<EditableRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const selectedRows = rows.filter((r) => r.selected && r.title.trim());

  const handleImport = () => {
    if (selectedRows.length === 0) return;
    for (const item of selectedRows) {
      addTask({
        title: item.title.trim().slice(0, 80),
        course: item.course.trim().slice(0, 40),
        dueDate: item.dueDate,
        estimatedHours: Math.min(40, Math.max(0.5, item.estimatedHours)),
        importance: Math.min(10, Math.max(1, Math.round(item.importance))),
        status: "todo",
        dependsOn: [],
        notes: "",
        userOverride: null,
      });
    }
    showToast(
      `Imported ${selectedRows.length} deadline${selectedRows.length === 1 ? "" : "s"} and updated triage.`
    );
    setRawText("");
    setRows([]);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="bulk-import-title" className="text-lg font-bold text-[var(--text)] flex items-center gap-2">
              <FileSpreadsheet size={18} className="text-[var(--primary)]" aria-hidden="true" />
              Bulk syllabus &amp; CSV paste
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Paste syllabus lines, bullet lists, or CSV rows — dates, hours, courses, and priorities are detected automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] rounded-lg border border-[var(--border)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] focus-ring"
            aria-label="Close bulk import dialog"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Helpers row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => parseAndLoadRows(SAMPLE_SYLLABUS_TEXT)}
              className="btn-secondary text-xs min-h-[34px] px-3 gap-1.5"
            >
              <Sparkles size={14} aria-hidden="true" />
              Fill sample syllabus
            </button>
            <label className="btn-secondary text-xs min-h-[34px] px-3 gap-1.5 cursor-pointer">
              <Upload size={14} aria-hidden="true" />
              Upload .csv / .txt
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  if (file.size > 500_000) {
                    showToast("File is too large (max 500 KB).");
                    return;
                  }
                  const text = await file.text().catch(() => "");
                  parseAndLoadRows(text);
                }}
              />
            </label>
          </div>
          {rawText && (
            <button
              type="button"
              onClick={() => parseAndLoadRows("")}
              className="text-xs text-[var(--muted)] hover:text-[var(--text)] focus-ring rounded px-1.5 py-1"
            >
              Clear text
            </button>
          )}
        </div>

        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => parseAndLoadRows(e.target.value)}
          placeholder={`Paste one deadline per line, e.g.\nMathematics assignment 4 | Dec 24 | 4h | Mathematics | high\nPhysics lab report, 2026-12-28, 6h, Physics, 8\nDBMS quiz tomorrow 2h`}
          aria-label="Paste syllabus lines or CSV"
          className="input w-full font-mono text-xs min-h-[120px]"
        />

        {/* Preview rows */}
        {rows.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--muted)]">
              <span className="font-semibold text-[var(--text)]">
                Preview ({selectedRows.length} of {rows.length} selected)
              </span>
              <span>Edit date, hours, or importance before importing</span>
            </div>

            <div className="max-h-60 overflow-y-auto border border-[var(--border)] rounded-xl divide-y divide-[var(--border)]">
              {rows.map((row, idx) => (
                <div
                  key={`${row.title}-${idx}`}
                  className="p-2.5 flex flex-col sm:flex-row sm:items-center gap-2 bg-[var(--surface)] text-xs"
                >
                  <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      onChange={(e) => updateRow(idx, { selected: e.target.checked })}
                      className="w-4 h-4 accent-[var(--primary)] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-[var(--text)] truncate">{row.title}</p>
                      <p className="text-[11px] text-[var(--muted)]">
                        {row.course || "No course"}
                        {row.inferredDate ? " · Date defaulted (+3d)" : ""}
                      </p>
                    </div>
                  </label>

                  <div className="flex items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                    <input
                      type="date"
                      value={row.dueDate}
                      onChange={(e) =>
                        updateRow(idx, { dueDate: e.target.value, inferredDate: false })
                      }
                      aria-label={`Due date for ${row.title}`}
                      className="input h-8 text-xs px-2 w-[132px]"
                    />
                    <input
                      type="number"
                      min={0.5}
                      max={40}
                      step={0.5}
                      value={row.estimatedHours}
                      onChange={(e) =>
                        updateRow(idx, { estimatedHours: Number(e.target.value) || 1 })
                      }
                      aria-label={`Hours for ${row.title}`}
                      title="Estimated hours"
                      className="input h-8 text-xs px-2 w-14 text-right"
                    />
                    <span className="text-[var(--muted)]">h</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      step={1}
                      value={row.importance}
                      onChange={(e) =>
                        updateRow(idx, { importance: Number(e.target.value) || 5 })
                      }
                      aria-label={`Importance for ${row.title}`}
                      title="Importance (1-10)"
                      className="input h-8 text-xs px-2 w-12 text-right"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedRows.length === 0}
            onClick={handleImport}
            className="btn-primary text-sm gap-1.5 disabled:opacity-40"
          >
            <CheckSquare size={16} aria-hidden="true" />
            Import {selectedRows.length} deadline{selectedRows.length === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </div>
  );
}
