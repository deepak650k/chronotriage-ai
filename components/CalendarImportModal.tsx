// components/CalendarImportModal.tsx – Import Google / Apple / Outlook / College .ics calendars

"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  CalendarPlus,
  CheckSquare,
  ExternalLink,
  HelpCircle,
  Link2,
  Loader2,
  Mail,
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
    // Ignore storage quota errors cleanly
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

  const [mode, setMode] = useState<"gmail" | "url" | "file">("gmail");
  const [gmailInput, setGmailInput] = useState("");
  const [gmailDirty, setGmailDirty] = useState(false);
  const [privateGmailPrompt, setPrivateGmailPrompt] = useState<string | null>(null);
  const [secretIcsInput, setSecretIcsInput] = useState("");
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [connectedGmail, setConnectedGmail] = useState<string | null>(null);
  const [feedUrl, setFeedUrl] = useState("");
  const [rawIcs, setRawIcs] = useState("");
  const [calendarName, setCalendarName] = useState("");
  const [rows, setRows] = useState<EditableCalendarRow[]>([]);
  const [upcomingOnly, setUpcomingOnly] = useState(true);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [savedFeeds, setSavedFeeds] = useState<SavedCalendarFeed[]>(() =>
    loadSavedFeeds()
  );

  const effectiveGmail = gmailDirty ? gmailInput : gmailInput || user?.email || "";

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
          setLoadingUrl(true);
          const evRes = await fetch("/api/calendar/google/events");
          const evJson = (await evRes.json()) as {
            error?: string;
            calendarName?: string;
            events?: ImportedCalendarEvent[];
          };
          if (cancelled) return;
          setLoadingUrl(false);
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
        // Ignore offline check error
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

  const hydrateParsedEvents = (
    name: string,
    events: ImportedCalendarEvent[],
    truncated = false
  ) => {
    const mapped: EditableCalendarRow[] = events.map((ev, idx) => {
      const duplicate = existingKeys.has(
        `${ev.title.trim().toLowerCase()}::${ev.dueDate}`
      );
      const isUpcoming = ev.dueDate >= todayIso;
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
    if (mapped.length === 0) {
      setErrorMsg("No calendar events with valid dates were found in this calendar.");
    } else if (truncated) {
      showToast("Showing the first 150 events from your calendar.");
    }
  };

  const handleLoadIcsText = (text: string) => {
    setRawIcs(text);
    setErrorMsg("");
    if (!text.trim()) {
      setRows([]);
      setCalendarName("");
      return;
    }
    if (!/BEGIN:VCALENDAR/i.test(text)) {
      setRows([]);
      setErrorMsg("This doesn't look like a valid .ics calendar file (missing VCALENDAR).");
      return;
    }
    const parsed = parseIcsCalendar(text);
    hydrateParsedEvents(parsed.calendarName, parsed.events, parsed.truncated);
  };

  const handleConnectGmailId = async (targetEmail = effectiveGmail) => {
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setErrorMsg("Enter a valid Gmail ID (e.g. name@gmail.com).");
      return;
    }
    setLoadingUrl(true);
    setErrorMsg("");
    setPrivateGmailPrompt(null);
    try {
      const res = await fetch("/api/calendar/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-chronotriage-client": "1",
        },
        body: JSON.stringify({ gmail: cleanEmail }),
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
        setPrivateGmailPrompt(json.gmail ?? cleanEmail);
        setRows([]);
        return;
      }
      if (!res.ok || !json.events) {
        setErrorMsg(json.error ?? "Unable to load events for that Gmail ID.");
        setRows([]);
        return;
      }
      const finalName = json.calendarName || cleanEmail;
      hydrateParsedEvents(finalName, json.events, json.truncated);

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
      setErrorMsg("Network error connecting Gmail calendar.");
    } finally {
      setLoadingUrl(false);
    }
  };

  const handleLoadConnectedGoogleOAuth = async () => {
    setLoadingUrl(true);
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
      setPrivateGmailPrompt(null);
      hydrateParsedEvents(json.calendarName || connectedGmail || "Google Calendar", json.events);
    } catch {
      setErrorMsg("Failed to fetch Google Calendar events.");
    } finally {
      setLoadingUrl(false);
    }
  };

  const handleFetchFeedUrl = async (targetUrl = feedUrl) => {
    const clean = targetUrl.trim();
    if (!clean) {
      setErrorMsg("Paste your Google Calendar, Apple iCloud, or .ics feed link first.");
      return;
    }
    setFeedUrl(clean);
    setLoadingUrl(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/calendar/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-chronotriage-client": "1",
        },
        body: JSON.stringify({ url: clean }),
      });
      const json = (await res.json()) as {
        error?: string;
        calendarName?: string;
        events?: ImportedCalendarEvent[];
        truncated?: boolean;
        normalizedUrl?: string;
      };
      if (!res.ok || !json.events) {
        setErrorMsg(json.error ?? "Unable to import from this calendar URL.");
        setRows([]);
        return;
      }

      setPrivateGmailPrompt(null);
      const finalName = json.calendarName || "Connected Calendar";
      hydrateParsedEvents(finalName, json.events, json.truncated);

      const finalUrl = json.normalizedUrl || clean;
      const updatedFeeds = [
        {
          url: finalUrl,
          name: finalName,
          lastSyncedIso: todayIso,
          eventCount: json.events.length,
        },
        ...savedFeeds.filter((f) => f.url !== finalUrl),
      ].slice(0, 6);
      setSavedFeeds(updatedFeeds);
      saveSavedFeeds(updatedFeeds);
    } catch {
      setErrorMsg("Network error while fetching calendar. Try downloading the .ics file instead.");
    } finally {
      setLoadingUrl(false);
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
              Connect a Google, Apple iCloud, Outlook, or College calendar link — or upload any <code className="text-[11px]">.ics</code> file.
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

        {/* Mode switch */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-[var(--border)] p-0.5 bg-[var(--bg)]">
            <button
              type="button"
              onClick={() => {
                setMode("gmail");
                setErrorMsg("");
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                mode === "gmail"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              <Mail size={13} aria-hidden="true" />
              By Gmail ID
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("url");
                setErrorMsg("");
                setPrivateGmailPrompt(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                mode === "url"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              <Link2 size={13} aria-hidden="true" />
              Calendar URL
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("file");
                setErrorMsg("");
                setPrivateGmailPrompt(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                mode === "file"
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              <Upload size={13} aria-hidden="true" />
              Upload .ics / Paste
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className="inline-flex items-center gap-1 text-xs text-[var(--primary)] hover:underline"
          >
            <HelpCircle size={13} aria-hidden="true" />
            {showHelp ? "Hide guide" : "How to get your link?"}
          </button>
        </div>

        {showHelp && (
          <div className="rounded-lg border border-[var(--primary)]/20 bg-[var(--primary)]/5 p-3 text-xs text-[var(--muted)] space-y-1.5">
            <p className="font-semibold text-[var(--text)]">Where to find your calendar link:</p>
            <p>
              <strong className="text-[var(--text)]">Google Calendar:</strong> Settings → click your calendar → <em>Integrate calendar</em> → copy <strong>Secret address in iCal format</strong> (or toggle <em>Make available to public</em> to use your Gmail ID directly).
            </p>
            <p>
              <strong className="text-[var(--text)]">Apple / iCloud Calendar:</strong> Click the share icon next to a calendar → turn on <em>Public Calendar</em> → copy the <code>webcal://</code> link.
            </p>
            <p>
              <strong className="text-[var(--text)]">Canvas / Moodle / Outlook:</strong> Open Calendar Feed / Publish Calendar → copy the <code>.ics</code> feed URL.
            </p>
          </div>
        )}

        {mode === "gmail" ? (
          <div className="space-y-3">
            {oauthConfigured && (
              <div className="rounded-lg border border-[var(--primary)]/25 bg-[var(--primary)]/5 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <p className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-[var(--primary)]" aria-hidden="true" />
                    {connectedGmail
                      ? `Connected as ${connectedGmail}`
                      : "One-click Google Sign-In (private calendars)"}
                  </p>
                  <p className="text-[var(--muted)]">
                    Read-only calendar permission — imports upcoming deadlines safely.
                  </p>
                </div>
                {connectedGmail ? (
                  <button
                    type="button"
                    disabled={loadingUrl}
                    onClick={() => void handleLoadConnectedGoogleOAuth()}
                    className="btn-primary text-xs px-3 py-1.5 gap-1.5"
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    Sync {connectedGmail}
                  </button>
                ) : (
                  <a
                    href={`/api/calendar/google/auth${
                      effectiveGmail.includes("@")
                        ? `?gmail=${encodeURIComponent(effectiveGmail)}`
                        : ""
                    }`}
                    className="btn-primary text-xs px-3 py-1.5 gap-1.5"
                  >
                    <Mail size={13} aria-hidden="true" />
                    Connect with Google
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={effectiveGmail}
                onChange={(e) => {
                  setGmailDirty(true);
                  setGmailInput(e.target.value);
                  setPrivateGmailPrompt(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleConnectGmailId();
                  }
                }}
                placeholder="yourname@gmail.com"
                aria-label="Gmail address"
                className="input flex-1 text-xs"
              />
              <button
                type="button"
                disabled={loadingUrl}
                onClick={() => void handleConnectGmailId()}
                className="btn-primary text-xs px-4 gap-1.5 shrink-0 disabled:opacity-50"
              >
                {loadingUrl ? (
                  <>
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    Checking...
                  </>
                ) : (
                  <>
                    <Mail size={14} aria-hidden="true" />
                    Add by Gmail ID
                  </>
                )}
              </button>
            </div>

            {privateGmailPrompt && (
              <div className="rounded-lg border border-[var(--later)]/40 bg-[var(--later-bg)]/50 p-3.5 space-y-2.5 text-xs">
                <p className="font-semibold text-[var(--text)]">
                  {privateGmailPrompt}&apos;s Google Calendar is currently private
                </p>
                <p className="text-[var(--muted)]">
                  Google blocks unauthenticated access to private Gmail calendars. Unlock it in 5 seconds:
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="https://calendar.google.com/calendar/r/settings"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary !py-1.5 !px-3 text-xs gap-1.5"
                  >
                    <ExternalLink size={12} aria-hidden="true" />
                    Open Google Calendar Settings
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleConnectGmailId(privateGmailPrompt)}
                    className="btn-secondary !py-1.5 !px-3 text-xs gap-1.5"
                  >
                    <RefreshCw size={12} aria-hidden="true" />
                    Retry {privateGmailPrompt} (after turning Public on)
                  </button>
                </div>
                <div className="pt-1 space-y-1.5">
                  <p className="text-[11px] font-medium text-[var(--text)]">
                    Keep your calendar private — copy your <em>Secret address in iCal format</em>:
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">
                    In Settings: left sidebar → <strong>Settings for my calendars</strong> → click your name → scroll to <strong>Integrate calendar</strong> → copy <strong>Secret address in iCal format</strong> (ends in <code>basic.ics</code>).
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={secretIcsInput}
                      onChange={(e) => {
                        setSecretIcsInput(e.target.value);
                        setErrorMsg("");
                      }}
                      placeholder="https://calendar.google.com/calendar/ical/.../private-.../basic.ics"
                      aria-label="Secret Google iCal URL"
                      className="input flex-1 text-xs"
                    />
                    <button
                      type="button"
                      disabled={loadingUrl || !secretIcsInput.trim()}
                      onClick={() => void handleFetchFeedUrl(secretIcsInput)}
                      className="btn-primary !py-1.5 !px-3 text-xs shrink-0 disabled:opacity-40"
                    >
                      Import private link
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : mode === "url" ? (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={feedUrl}
                onChange={(e) => setFeedUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleFetchFeedUrl();
                  }
                }}
                placeholder="https://calendar.google.com/calendar/ical/.../basic.ics or webcal://..."
                aria-label="External calendar URL"
                className="input flex-1 text-xs"
              />
              <button
                type="button"
                disabled={loadingUrl}
                onClick={() => void handleFetchFeedUrl()}
                className="btn-primary text-xs px-4 gap-1.5 shrink-0 disabled:opacity-50"
              >
                {loadingUrl ? (
                  <>
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    Loading...
                  </>
                ) : (
                  <>
                    <CalendarPlus size={14} aria-hidden="true" />
                    Fetch events
                  </>
                )}
              </button>
            </div>

            {/* Saved feeds for 1-click refresh */}
            {savedFeeds.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Saved calendars (1-click refresh)
                </p>
                <div className="flex flex-wrap gap-2">
                  {savedFeeds.map((feed) => (
                    <div
                      key={feed.url}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        disabled={loadingUrl}
                        onClick={() => void handleFetchFeedUrl(feed.url)}
                        className="inline-flex items-center gap-1.5 font-medium text-[var(--text)] hover:text-[var(--primary)]"
                        title={`Refresh ${feed.name}`}
                      >
                        <RefreshCw size={12} aria-hidden="true" />
                        <span>{feed.name}</span>
                        <span className="text-[11px] text-[var(--muted)]">
                          ({feed.eventCount})
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = savedFeeds.filter((f) => f.url !== feed.url);
                          setSavedFeeds(next);
                          saveSavedFeeds(next);
                        }}
                        className="text-[var(--muted)] hover:text-[var(--must)] p-0.5"
                        aria-label={`Remove saved feed ${feed.name}`}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <label className="btn-secondary text-xs min-h-[34px] px-3 gap-1.5 cursor-pointer">
                  <Upload size={14} aria-hidden="true" />
                  Upload .ics file
                  <input
                    type="file"
                    accept=".ics,text/calendar"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      if (file.size > 1_500_000) {
                        setErrorMsg("Calendar file is too large (max 1.5 MB).");
                        return;
                      }
                      const text = await file.text().catch(() => "");
                      handleLoadIcsText(text);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleLoadIcsText(SAMPLE_CALENDAR_ICS)}
                  className="btn-secondary text-xs min-h-[34px] px-3 gap-1.5"
                >
                  <Sparkles size={14} aria-hidden="true" />
                  Try sample .ics
                </button>
              </div>
              {rawIcs && (
                <button
                  type="button"
                  onClick={() => handleLoadIcsText("")}
                  className="text-xs text-[var(--muted)] hover:text-[var(--text)] px-1.5 py-1"
                >
                  Clear
                </button>
              )}
            </div>

            <textarea
              rows={4}
              value={rawIcs}
              onChange={(e) => handleLoadIcsText(e.target.value)}
              placeholder={"Paste raw BEGIN:VCALENDAR ... END:VCALENDAR contents here"}
              aria-label="Paste .ics calendar contents"
              className="input w-full font-mono text-xs min-h-[96px]"
            />
          </div>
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

            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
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
