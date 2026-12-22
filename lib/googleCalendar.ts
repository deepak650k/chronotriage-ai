// lib/googleCalendar.ts – Gmail ID calendar URL helpers, OAuth cookie sealing, and event mapping

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { differenceInMinutes } from "date-fns";
import {
  inferMetadataFromSummary,
  type ImportedCalendarEvent,
} from "./icsImport";
import { sanitizeNotes, sanitizeText, sanitizeTitle } from "./sanitize";

let devEphemeralOAuthSecret: string | null = null;

function getCookieCipherKey(): Buffer | null {
  const raw =
    process.env.GOOGLE_OAUTH_COOKIE_SECRET?.trim() ||
    process.env.EMAIL_VERIFY_SECRET?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (raw) {
    return createHash("sha256").update(raw).digest();
  }
  if (process.env.NODE_ENV !== "production") {
    devEphemeralOAuthSecret ??= randomBytes(32).toString("hex");
    return createHash("sha256").update(devEphemeralOAuthSecret).digest();
  }
  return null;
}

/** Validates and normalizes a Gmail / Google Workspace email address. */
export function parseAndValidateGmailAddress(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  if (!normalized || normalized.length > 254) return null;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(normalized)) {
    return null;
  }
  return normalized;
}

/** Builds Google Calendar's public iCal feed URL for a Gmail / Google Workspace email. */
export function buildGooglePublicIcsUrl(email: string): string {
  return `https://calendar.google.com/calendar/ical/${encodeURIComponent(email)}/public/basic.ics`;
}

/**
 * Converts Google Calendar web/embed/shareable URLs (`?src=...` or `?cid=...`)
 * into their public `.ics` feed URL, or flags Google Calendar UI/settings links.
 */
export function inspectGoogleCalendarUrl(url: URL): {
  rewrittenUrl?: string;
  inferredEmail?: string;
  isGoogleWebUiUrl: boolean;
} {
  if (url.hostname.toLowerCase() !== "calendar.google.com") {
    return { isGoogleWebUiUrl: false };
  }
  if (url.pathname.includes("/calendar/ical/") && url.pathname.endsWith(".ics")) {
    return { isGoogleWebUiUrl: false };
  }

  const srcParam = url.searchParams.get("src");
  if (srcParam) {
    const email = parseAndValidateGmailAddress(srcParam);
    if (email) {
      return {
        rewrittenUrl: buildGooglePublicIcsUrl(email),
        inferredEmail: email,
        isGoogleWebUiUrl: false,
      };
    }
  }

  const cidParam = url.searchParams.get("cid");
  if (cidParam) {
    const direct = parseAndValidateGmailAddress(cidParam);
    if (direct) {
      return {
        rewrittenUrl: buildGooglePublicIcsUrl(direct),
        inferredEmail: direct,
        isGoogleWebUiUrl: false,
      };
    }
    try {
      const decoded = Buffer.from(cidParam, "base64").toString("utf8");
      const decodedEmail = parseAndValidateGmailAddress(decoded);
      if (decodedEmail) {
        return {
          rewrittenUrl: buildGooglePublicIcsUrl(decodedEmail),
          inferredEmail: decodedEmail,
          isGoogleWebUiUrl: false,
        };
      }
    } catch {
      // ignore invalid base64
    }
  }

  return { isGoogleWebUiUrl: true };
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      getCookieCipherKey()
  );
}

/** Encrypts and authenticates an OAuth payload into a compact cookie string (AES-256-GCM). */
export function sealOAuthPayload<T extends object>(payload: T): string | null {
  const key = getCookieCipherKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/** Verifies and decrypts an AES-256-GCM OAuth cookie payload. */
export function openOAuthPayload<T extends object>(token: string): T | null {
  const key = getCookieCipherKey();
  if (!key || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const ciphertext = Buffer.from(parts[2], "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export interface GoogleApiEventItem {
  id?: string;
  status?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
}

/** Converts a Google Calendar REST API v3 event item into ChronoTriage's ImportedCalendarEvent. */
export function googleEventToImportedEvent(
  item: GoogleApiEventItem
): ImportedCalendarEvent | null {
  if (item.status === "cancelled") return null;
  const title = sanitizeTitle(item.summary ?? "");
  if (!title) return null;

  const startDate = item.start?.date;
  const startDateTime = item.start?.dateTime;
  const rawDate = startDate || (startDateTime ? startDateTime.slice(0, 10) : "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return null;

  const { importance, defaultHours } = inferMetadataFromSummary(title);
  let estimatedHours = defaultHours;

  if (!startDate && startDateTime && item.end?.dateTime) {
    const s = new Date(startDateTime);
    const e = new Date(item.end.dateTime);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
      const mins = differenceInMinutes(e, s);
      if (mins > 0 && mins <= 16 * 60) {
        estimatedHours = Math.min(40, Math.max(0.5, Math.round((mins / 60) * 2) / 2));
      }
    }
  }

  const noteParts = [
    item.location ? `Location: ${item.location}` : "",
    item.description ?? "",
  ].filter(Boolean);

  return {
    uid: sanitizeText(item.id || `${title}-${rawDate}`, 120),
    title,
    course: "",
    dueDate: rawDate,
    estimatedHours,
    importance,
    notes: sanitizeNotes(noteParts.join("\n")),
    allDay: Boolean(startDate),
  };
}
