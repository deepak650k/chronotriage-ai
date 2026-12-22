// lib/calendarFeedUrl.ts – Server-side SSRF-safe calendar feed URL & IP validator

import { isIP } from "node:net";

/** Checks whether an IPv4/IPv6 address belongs to a private, loopback, or metadata range. */
export function isPrivateIpAddress(ipRaw: string): boolean {
  const ip = ipRaw.trim().replace(/^\[|\]$/g, "").toLowerCase();
  const ver = isIP(ip);
  if (ver === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (ver === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) {
      return true;
    }
    if (ip.startsWith("::ffff:")) {
      return isPrivateIpAddress(ip.slice("::ffff:".length));
    }
    return false;
  }
  return true;
}

/**
 * Validates and normalizes an external calendar feed URL (`https://`, `http://`, or `webcal://`).
 * Blocks localhost, private/metadata IPs, and embedded credentials to prevent SSRF.
 */
export function validateCalendarFeedUrl(rawUrl: string): {
  ok: true;
  url: URL;
} | {
  ok: false;
  reason: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, reason: "Please enter a valid calendar URL." };
  }

  const normalized = trimmed.replace(/^webcals?:\/\//i, "https://");
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return { ok: false, reason: "Calendar link is not a valid URL." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      ok: false,
      reason: "Only https:// or webcal:// calendar URLs are supported.",
    };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "URLs with embedded credentials are not allowed." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return { ok: false, reason: "Local or internal calendar hosts are not allowed." };
  }

  if (isIP(host) !== 0 && isPrivateIpAddress(host)) {
    return { ok: false, reason: "Private IP addresses are not allowed." };
  }

  return { ok: true, url: parsed };
}
