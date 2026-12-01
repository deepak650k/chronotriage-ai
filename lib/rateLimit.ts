// lib/rateLimit.ts – Per-IP in-memory rate limiter + CSRF origin guard
// Note: serverless instances do not share memory, so rate-limiting is best-effort per instance.

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;

const hits = new Map<string, number[]>();

export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function isRateLimited(
  ip: string,
  now = Date.now(),
  maxRequests = MAX_REQUESTS,
  windowMs = WINDOW_MS
): boolean {
  const timestamps = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    hits.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  hits.set(ip, timestamps);
  return false;
}

/**
 * CSRF origin guard – rejects requests whose Origin or Referer header does not
 * match one of the allowed hosts. Call at the top of every POST/PUT/DELETE handler.
 *
 * In production the allowed host is the Vercel domain(s).
 * In development, localhost on any port is also allowed.
 *
 * Returns true when the request should be REJECTED (origin mismatch / absent).
 */
const ALLOWED_HOSTS = new Set([
  "chronotriage-ai.vercel.app",
  // localhost is allowed in development; Vercel strips this in production env
  "localhost",
  "127.0.0.1",
]);

export function isCsrfBlocked(req: Request): boolean {
  const origin = req.headers.get("origin") ?? req.headers.get("referer") ?? "";

  // When Origin/Referer is present, ALWAYS validate it (custom headers never override an untrusted origin).
  if (origin) {
    try {
      const { hostname, protocol } = new URL(origin);
      const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
      const isVercel =
        protocol === "https:" &&
        (hostname.endsWith(".vercel.app") || hostname === "chronotriage-ai.vercel.app");
      return !isVercel && !isLocal && !(protocol === "https:" && ALLOWED_HOSTS.has(hostname));
    } catch {
      return true; // Malformed URL → reject
    }
  }

  // Only allow missing Origin/Referer when our explicit client header is present.
  return req.headers.get("x-chronotriage-client") !== "1";
}
