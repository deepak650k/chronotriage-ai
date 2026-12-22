// components/CalendarImportModal.tsx – Zero-friction calendar import (.ics / Google .zip / Gmail / URL / OAuth)

"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  CalendarPlus,
  CheckSquare,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useApp } from "@/lib/context";
import {
  parseIcsCalendar,
  SAMPLE_CALENDAR_ICS,
  type ImportedCalendarEvent,
} from "@/lib/icsImport";
import { extractIcsFromZip } from "@/lib/zipIcs";
import { useToast } from "./Toast";

interface Props {
  open: boolean;
  onClose: () => void;
  initialGoogleReady?: boolean;
  onConsumeGoogleReady?: () => void;
}

interface EditableCalendarRow extends ImportedCalendarEvent {
  rowKey: number;
  selected: boolean;
  duplicate: boolean;
}

interface SavedCalendarFeed {
  url: string;
  name: string;
  lastSyncedIso: string;
  eventCount: number;
}

const FEEDS_STORAGE_KEY = "chronotriage:calendar-feeds";

function loadSavedFeeds(): SavedCalendarFeed[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FEEDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (f): f is SavedCalendarFeed =>
          Boolean(f) &&
          typeof f === "object" &&
          typeof (f as SavedCalendarFeed).url === "string" &&
          typeof (f as SavedCalendarFeed).name === "string"
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

function saveSavedFeeds(feeds: SavedCalendarFeed[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FEEDS_STORAGE_KEY, JSON.stringify(feeds.slice(0, 6)));
  } catch {
    // Ignore storage quota errors
  }
}

export default function CalendarImportModal({
  open,
  onClose,
  initialGoogleReady = false,
  onConsumeGoogleReady,
}: Props) {
  const { state, user, addTask, today } = useApp();
  const { showToast } = useToast();

  const [smartInput, setSmartInput] = useState("");
  const [inputDirty, setInputDirty] = useState(false);
  const [privateGmailHint, setPrivateGmailHint] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [rawIcs, setRawIcs] = useState("");
  const [dragging, setDragging] = useState(false);

  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [connectedGmail, setConnectedGmail] = useState<string | null>(null);

  const [calendarName, setCalendarName] = useState("");
  const [rows, setRows] = useState<EditableCalendarRow[]>([]);
  const [upcomingOnly, setUpcomingOnly] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [savedFeeds, setSavedFeeds] = useState<SavedCalendarFeed[]>(() =>
    loadSavedFeeds()
  );

  const effectiveInput = inputDirty ? smartInput : smartInput || user?.email || "";

  const todayIso = useMemo(
    () => (today ? format(today, "yyyy-MM-dd") : ""),
    [today]
  );

  const existingKeys = useMemo(() => {
    const set = new Set<string>();
    for (const t of state.tasks) {
      set.add(`${t.title.trim().toLowerCase()}::${t.dueDate}`);
    }
    return set;
  }, [state.tasks]);

  const visibleRows = useMemo(
    () =>
      rows.filter((r) => (upcomingOnly && todayIso ? r.dueDate >= todayIso : true)),
    [rows, upcomingOnly, todayIso]
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch("/api/calendar/google/events?check=1");
        if (!res.ok || cancelled) return;
        const status = (await res.json()) as {
          oauthConfigured?: boolean;
          connectedGmail?: string | null;
        };
        if (cancelled) return;
        setOauthConfigured(Boolean(status.oauthConfigured));
        setConnectedGmail(status.connectedGmail ?? null);

        if (initialGoogleReady && status.connectedGmail) {
          setLoading(true);
          const evRes = await fetch("/api/calendar/google/events");
          const evJson = (await evRes.json()) as {
            error?: string;
            calendarName?: string;
            events?: ImportedCalendarEvent[];
          };
          if (cancelled) return;
          setLoading(false);
          if (evRes.ok && evJson.events) {
            const keys = new Set(
              state.tasks.map((t) => `${t.title.trim().toLowerCase()}::${t.dueDate}`)
            );
            const mapped: EditableCalendarRow[] = evJson.events.map((ev, idx) => {
              const duplicate = keys.has(
                `${ev.title.trim().toLowerCase()}::${ev.dueDate}`
              );
              const isUpcoming = !todayIso || ev.dueDate >= todayIso;
              return {
                ...ev,
                rowKey: idx,
                duplicate,
                selected: !duplicate && (!upcomingOnly || isUpcoming),
              };
            });
            setCalendarName(evJson.calendarName || status.connectedGmail);
            setRows(mapped);
            setErrorMsg("");
            onConsumeGoogleReady?.();
          } else {
            setErrorMsg(evJson.error ?? "Could not fetch Google Calendar events.");
          }
        }
      } catch {
        // Ignore offline check
      }
    })();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
    };
  }, [
    open,
    onClose,
    initialGoogleReady,
    onConsumeGoogleReady,
    state.tasks,
    todayIso,
    upcomingOnly,
  ]);

  if (!open) return null;

  const hydrateEvents = (
    name: string,
    events: ImportedCalendarEvent[],
    truncated = false
  ) => {
    const mapped: EditableCalendarRow[] = events.map((ev, idx) => {
      const duplicate = existingKeys.has(
        `${ev.title.trim().toLowerCase()}::${ev.dueDate}`
      );
      const isUpcoming = !todayIso || ev.dueDate >= todayIso;
      return {
        ...ev,
        rowKey: idx,
        duplicate,
        selected: !duplicate && (!upcomingOnly || isUpcoming),
      };
    });
    setCalendarName(name);
    setRows(mapped);
    setErrorMsg("");
    setPrivateGmailHint(null);
    if (mapped.length === 0) {
      setErrorMsg("No dated events were found in this calendar.");
    } else if (truncated) {
      showToast("Showing the first 150 events from this calendar.");
    }
  };

  const handleIcsText = (text: string, fallbackName = "Imported Calendar") => {
    setRawIcs(text);
    setErrorMsg("");
    setPrivateGmailHint(null);
    if (!text.trim()) {
      setRows([]);
      setCalendarName("");
      return;
    }
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      setRows([]);
      setErrorMsg("Please drop a valid .ics calendar file or Google Calendar .zip export.");
      return;
    }
    const parsed = parseIcsCalendar(text);
    hydrateEvents(
      parsed.calendarName === "Imported Calendar" ? fallbackName : parsed.calendarName,
      parsed.events,
      parsed.truncated
    );
  };

  const handleUploadedFile = async (file: File) => {
    setErrorMsg("");
    setPrivateGmailHint(null);
    if (file.size > 5_000_000) {
      setErrorMsg("File is too large (max 5 MB).");
      return;
    }

    const lower = file.name.toLowerCase();
    if (lower.endsWith(".zip")) {
      setLoading(true);
      try {
        const buffer = await file.arrayBuffer();
        const extracted = await extractIcsFromZip(buffer);
        if (extracted.length === 0) {
          setErrorMsg("No .ics calendar files were found inside this .zip archive.");
          return;
        }
        const mergedEvents: ImportedCalendarEvent[] = [];
        let primaryName = "";
        for (const item of extracted) {
          const parsed = parseIcsCalendar(item.content);
          if (!primaryName && parsed.calendarName !== "Imported Calendar") {
            primaryName = parsed.calendarName;
          }
          for (const ev of parsed.events) {
            if (!ev.course && item.filename.includes(".ics")) {
              const cleanLabel = item.filename
                .split("/")
                .pop()
                ?.replace(/\.ics$/i, "")
                .replace(/@.*$/, "")
                .slice(0, 32);
              mergedEvents.push({
                ...ev,
                course: cleanLabel && cleanLabel.length <= 24 ? cleanLabel : "",
              });
            } else {
              mergedEvents.push(ev);
            }
          }
        }
        mergedEvents.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        const capped = mergedEvents.slice(0, 150);
        hydrateEvents(
          primaryName || `${extracted.length} Google Calendar${extracted.length === 1 ? "" : "s"}`,
          capped,
          mergedEvents.length > 150
        );
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Could not read this .zip calendar export."
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    const text = await file.text().catch(() => "");
    handleIcsText(text, file.name.replace(/\.ics$/i, ""));
  };

  const handleSmartConnect = async (overrideTarget?: string) => {
    const raw = (overrideTarget ?? effectiveInput).trim();
    if (!raw) {
      setErrorMsg("Enter your Gmail ID or paste a calendar link first.");
      return;
    }
    const looksLikeEmail = !raw.includes("://") && raw.includes("@");
    const payload = looksLikeEmail ? { gmail: raw } : { url: raw };

    setLoading(true);
    setErrorMsg("");
    setPrivateGmailHint(null);
    try {
      const res = await fetch("/api/calendar/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-chronotriage-client": "1",
        },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        error?: string;
        errorCode?: string;
        gmail?: string;
        calendarName?: string;
        events?: ImportedCalendarEvent[];
        truncated?: boolean;
        normalizedUrl?: string;
      };

      if (res.status === 404 && json.errorCode === "GMAIL_CALENDAR_PRIVATE") {
        setPrivateGmailHint(json.gmail ?? raw.toLowerCase());
        setRows([]);
        return;
      }

      if (!res.ok || !json.events) {
        setErrorMsg(json.error ?? "Unable to read events from that address or link.");
        setRows([]);
        return;
      }

      const finalName = json.calendarName || (looksLikeEmail ? raw : "Connected Calendar");
      hydrateEvents(finalName, json.events, json.truncated);

      if (json.normalizedUrl) {
        const updatedFeeds = [
          {
            url: json.normalizedUrl,
            name: finalName,
            lastSyncedIso: todayIso,
            eventCount: json.events.length,
          },
          ...savedFeeds.filter((f) => f.url !== json.normalizedUrl),
        ].slice(0, 6);
        setSavedFeeds(updatedFeeds);
        saveSavedFeeds(updatedFeeds);
      }
    } catch {
      setErrorMsg("Network error connecting calendar. Try dropping the .ics / .zip file instead.");
    } finally {
      setLoading(false);
    }
  };

  const handleLoadGoogleOAuth = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/calendar/google/events");
      const json = (await res.json()) as {
        error?: string;
        calendarName?: string;
        events?: ImportedCalendarEvent[];
      };
      if (!res.ok || !json.events) {
        setErrorMsg(json.error ?? "Please reconnect your Google account.");
        return;
      }
      hydrateEvents(json.calendarName || connectedGmail || "Google Calendar", json.events);
    } catch {
      setErrorMsg("Could not read Google Calendar events.");
    } finally {
      setLoading(false);
    }
  };

  const selectedVisible = visibleRows.filter((r) => r.selected && r.title.trim());

  const updateRow = (rowKey: number, patch: Partial<EditableCalendarRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r))
    );
  };

  const toggleAllVisible = (checked: boolean) => {
    const visibleSet = new Set(visibleRows.map((r) => r.rowKey));
    setRows((prev) =>
      prev.map((r) => (visibleSet.has(r.rowKey) ? { ...r, selected: checked } : r))
    );
  };

  const handleConfirmImport = () => {
    if (selectedVisible.length === 0) return;
    for (const item of selectedVisible) {
      addTask({
        title: item.title.trim().slice(0, 80),
        course: item.course.trim().slice(0, 40),
        dueDate: item.dueDate,
        estimatedHours: Math.min(40, Math.max(0.5, item.estimatedHours)),
        importance: Math.min(10, Math.max(1, Math.round(item.importance))),
        status: "todo",
        dependsOn: [],
        notes: item.notes,
        userOverride: null,
      });
    }
    showToast(
      `Added ${selectedVisible.length} event${selectedVisible.length === 1 ? "" : "s"} from ${calendarName || "your calendar"}.`
    );
    setRows([]);
    setRawIcs("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cal-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="cal-import-title"
              className="text-lg font-bold text-[var(--text)] flex items-center gap-2"
            >
              <CalendarPlus size={18} className="text-[var(--primary)]" aria-hidden="true" />
              Add your calendar
            </h2>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Drop a Google / Apple calendar export, or connect via Gmail / calendar link in one step.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] rounded-lg border border-[var(--border)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--text)] focus-ring"
            aria-label="Close add calendar dialog"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* 1-Click Google Sign-In when configured */}
        {oauthConfigured && (
          <div className="rounded-xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-[var(--primary)]" aria-hidden="true" />
                {connectedGmail
                  ? `Connected as ${connectedGmail}`
                  : "1-Click Google Calendar Connect"}
              </p>
              <p className="text-[var(--muted)]">
                Sync private &amp; college deadlines directly from Gmail with zero file exports.
              </p>
            </div>
            {connectedGmail ? (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleLoadGoogleOAuth()}
                className="btn-primary text-xs px-4 gap-1.5"
              >
                <RefreshCw size={13} aria-hidden="true" />
                Sync now
              </button>
            ) : (
              <a
                href={`/api/calendar/google/auth${
                  effectiveInput.includes("@") && !effectiveInput.includes("://")
                    ? `?gmail=${encodeURIComponent(effectiveInput.trim())}`
                    : ""
                }`}
                className="btn-primary text-xs px-4 gap-1.5"
              >
                Continue with Google
              </a>
            )}
          </div>
        )}

        {/* Easiest Option 1: 2-click Google Export & Dropzone (.zip / .ics) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleUploadedFile(file);
          }}
          className={`rounded-xl border-2 border-dashed p-4 text-center space-y-3 transition-colors ${
            dragging
              ? "border-[var(--primary)] bg-[var(--primary)]/5"
              : "border-[var(--border)] bg-[var(--bg)]/60"
          }`}
        >
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--text)]">
              Fastest: Drop your calendar file (<code>.ics</code> or Google <code>.zip</code>)
            </p>
            <p className="text-xs text-[var(--muted)]">
              Works for private Google Calendars, Apple Calendar, Outlook &amp; college timetables.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <label className="btn-primary text-xs px-4 py-2 gap-1.5 cursor-pointer">
              <Upload size={14} aria-hidden="true" />
              Choose .ics or .zip file
              <input
                type="file"
                accept=".ics,.zip,text/calendar,application/zip"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void handleUploadedFile(file);
                }}
              />
            </label>
            <a
              href="https://calendar.google.com/calendar/r/settings/export"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary text-xs px-3 py-2 gap-1.5"
            >
              <Download size={13} aria-hidden="true" />
              1-Click Export from Google
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Option 2: Single Smart Input for Gmail ID OR Calendar URL */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="smart-cal-input" className="font-medium text-[var(--text)]">
              Or enter Gmail ID / Calendar URL
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleIcsText(SAMPLE_CALENDAR_ICS, "Sample Semester")}
                className="text-[var(--primary)] hover:underline inline-flex items-center gap-1"
              >
                <Sparkles size={12} aria-hidden="true" />
                Try sample
              </button>
              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="text-[var(--muted)] hover:text-[var(--text)] inline-flex items-center gap-1"
              >
                <FileText size={12} aria-hidden="true" />
                {showPasteBox ? "Hide paste" : "Paste text"}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="smart-cal-input"
              type="text"
              value={effectiveInput}
              onChange={(e) => {
                setInputDirty(true);
                setSmartInput(e.target.value);
                setErrorMsg("");
                setPrivateGmailHint(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSmartConnect();
                }
              }}
              placeholder="name@gmail.com or https://.../.ics link"
              className="input flex-1 text-xs"
            />
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSmartConnect()}
              className="btn-secondary text-xs px-4 gap-1.5 shrink-0 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  Loading...
                </>
              ) : (
                <>
                  <CalendarPlus size={14} aria-hidden="true" />
                  Connect
                </>
              )}
            </button>
          </div>
        </div>

        {/* Calm guidance when typed Gmail is private */}
        {privateGmailHint && (
          <div className="rounded-lg border border-[var(--later)]/40 bg-[var(--later-bg)]/50 p-3 text-xs space-y-2">
            <p className="font-semibold text-[var(--text)]">
              {privateGmailHint} is private — zero-step workaround:
            </p>
            <p className="text-[var(--muted)]">
              Click <strong>1-Click Export from Google ↗</strong> above, press Google&apos;s blue <strong>Export</strong> button, then drop the downloaded <code>.zip</code> file into the dashed box!
            </p>
          </div>
        )}

        {/* Saved calendars for 1-click refresh */}
        {savedFeeds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--muted)]">Recent:</span>
            {savedFeeds.map((feed) => (
              <div
                key={feed.url}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1"
              >
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleSmartConnect(feed.url)}
                  className="inline-flex items-center gap-1 font-medium text-[var(--text)] hover:text-[var(--primary)]"
                >
                  <RefreshCw size={11} aria-hidden="true" />
                  <span>{feed.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = savedFeeds.filter((f) => f.url !== feed.url);
                    setSavedFeeds(next);
                    saveSavedFeeds(next);
                  }}
                  className="text-[var(--muted)] hover:text-[var(--must)]"
                  aria-label={`Remove saved feed ${feed.name}`}
                >
                  <Trash2 size={11} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {showPasteBox && (
          <textarea
            rows={4}
            value={rawIcs}
            onChange={(e) => handleIcsText(e.target.value)}
            placeholder="Paste raw BEGIN:VCALENDAR ... END:VCALENDAR contents"
            aria-label="Paste .ics calendar contents"
            className="input w-full font-mono text-xs min-h-[90px]"
          />
        )}

        {errorMsg && (
          <div className="rounded-lg border border-[var(--must)]/30 bg-[var(--must-bg)] px-3 py-2 text-xs text-[var(--must)]">
            {errorMsg}
          </div>
        )}

        {/* Preview list */}
        {rows.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-[var(--text)]">
                  {calendarName} · {visibleRows.length} event{visibleRows.length === 1 ? "" : "s"}
                </span>
                <label className="inline-flex items-center gap-1.5 text-[var(--muted)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={upcomingOnly}
                    onChange={(e) => setUpcomingOnly(e.target.checked)}
                    className="rounded accent-[var(--primary)]"
                  />
                  Upcoming only ({todayIso}+)
                </label>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => toggleAllVisible(true)}
                  className="text-[var(--primary)] hover:underline"
                >
                  Select all
                </button>
                <span className="text-[var(--border)]">·</span>
                <button
                  type="button"
                  onClick={() => toggleAllVisible(false)}
                  className="text-[var(--muted)] hover:underline"
                >
                  None
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
              {visibleRows.map((row) => (
                <div
                  key={row.rowKey}
                  className="grid grid-cols-12 gap-2 items-center rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                >
                  <div className="col-span-1 flex justify-center">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      onChange={(e) =>
                        updateRow(row.rowKey, { selected: e.target.checked })
                      }
                      aria-label={`Select ${row.title}`}
                      className="rounded accent-[var(--primary)]"
                    />
                  </div>
                  <div className="col-span-11 sm:col-span-5 space-y-1">
                    <input
                      type="text"
                      value={row.title}
                      maxLength={80}
                      onChange={(e) =>
                        updateRow(row.rowKey, { title: e.target.value })
                      }
                      className="input !py-1 !px-2 text-xs w-full"
                      aria-label="Event title"
                    />
                    <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
                      {row.course && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
                          {row.course}
                        </span>
                      )}
                      {row.duplicate && (
                        <span className="text-[var(--later)] font-medium">
                          Already in planner
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="col-span-5 sm:col-span-3">
                    <input
                      type="date"
                      value={row.dueDate}
                      onChange={(e) =>
                        updateRow(row.rowKey, { dueDate: e.target.value })
                      }
                      className="input !py-1 !px-2 text-xs w-full"
                      aria-label="Due date"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-1">
                    <input
                      type="number"
                      min={0.5}
                      max={40}
                      step={0.5}
                      value={row.estimatedHours}
                      onChange={(e) =>
                        updateRow(row.rowKey, {
                          estimatedHours: Number(e.target.value) || 1,
                        })
                      }
                      className="input !py-1 !px-1.5 text-xs w-full"
                      aria-label="Hours"
                      title="Estimated hours"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <select
                      value={row.importance}
                      onChange={(e) =>
                        updateRow(row.rowKey, {
                          importance: Number(e.target.value),
                        })
                      }
                      className="input-select !py-1 !px-1.5 text-xs w-full"
                      aria-label="Importance"
                      title="Importance (1-10)"
                    >
                      {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          Imp {n}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
              {visibleRows.length === 0 && (
                <p className="text-xs text-[var(--muted)] text-center py-4">
                  No upcoming events match. Uncheck &ldquo;Upcoming only&rdquo; to view past events.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <button type="button" onClick={onClose} className="btn-secondary text-sm">
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedVisible.length === 0}
            onClick={handleConfirmImport}
            className="btn-primary text-sm gap-1.5 disabled:opacity-40"
          >
            <CheckSquare size={16} aria-hidden="true" />
            Add {selectedVisible.length || ""} event
            {selectedVisible.length === 1 ? "" : "s"} to planner
          </button>
        </div>
      </div>
    </div>
  );
}
