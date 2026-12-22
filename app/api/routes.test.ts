// app/api/routes.test.ts – API route handler verification ($0/month fallbacks, CSRF, and OTP/email tokens)

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { POST as postVerify } from "./reminders/verify/route";
import { POST as postReminders } from "./reminders/route";
import { POST as postDeleted } from "./account/deleted/route";
import { POST as postBriefing, GET as getBriefing } from "./briefing/route";
import { POST as postChat } from "./chat/route";
import { POST as postExplain } from "./explain/route";
import { GET as getMorningDigest } from "./cron/morning-digest/route";
import { POST as postCalendarImport } from "./calendar/import/route";
import { GET as getGoogleAuth } from "./calendar/google/auth/route";
import { createOtpChallenge, confirmOtpChallenge } from "@/lib/emailVerify";

function issueVerifiedToken(email: string): string {
  const challenge = createOtpChallenge(email)!;
  const confirmed = confirmOtpChallenge({
    email,
    code: challenge.code,
    challengeToken: challenge.challengeToken,
  });
  if (!confirmed.ok) throw new Error(confirmed.error);
  return confirmed.verifiedToken;
}

function jsonReq(
  path: string,
  body: unknown,
  opts: { origin?: string | null; ip?: string; clientHeader?: boolean } = {}
): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (opts.origin !== null) {
    headers.set("Origin", opts.origin ?? "https://chronotriage-ai.vercel.app");
  }
  if (opts.clientHeader) {
    headers.set("x-chronotriage-client", "1");
  }
  if (opts.ip) {
    headers.set("x-forwarded-for", opts.ip);
  }
  return new Request(`https://chronotriage-ai.vercel.app${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("API routes", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.EMAIL_VERIFY_SECRET = "test-secret-key-for-api-routes";
    process.env.ZAPIER_VERIFY_WEBHOOK_URL = "https://example.invalid/verify";
    process.env.ZAPIER_WEBHOOK_URL = "https://example.invalid/reminder";
    process.env.ZAPIER_DELETE_WEBHOOK_URL = "https://example.invalid/deleted";
    delete process.env.ELEVENLABS_API_KEY;
    delete process.env.ELEVENLABS_VOICE_ID;
    delete process.env.LLM_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  it("blocks cross-origin POST requests via CSRF guard", async () => {
    const res = await postReminders(
      jsonReq("/api/reminders", {}, { origin: "https://evil.example", ip: "10.0.0.1" })
    );
    expect(res.status).toBe(403);
  });

  it("handles OTP send -> confirm roundtrip and rejects wrong codes", async () => {
    let sentCode = "";
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? "{}")) as { code?: string };
      sentCode = payload.code ?? "";
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const sendRes = await postVerify(
      jsonReq(
        "/api/reminders/verify",
        { action: "send", email: "student@college.edu" },
        { ip: "10.0.1.1" }
      )
    );
    expect(sendRes.status).toBe(200);
    const sendJson = (await sendRes.json()) as { challengeToken: string };
    expect(sendJson.challengeToken).toBeTruthy();
    expect(sentCode).toMatch(/^\d{6}$/);

    const badConfirm = await postVerify(
      jsonReq(
        "/api/reminders/verify",
        {
          action: "confirm",
          email: "student@college.edu",
          code: "000000" === sentCode ? "111111" : "000000",
          challengeToken: sendJson.challengeToken,
        },
        { ip: "10.0.1.1" }
      )
    );
    expect(badConfirm.status).toBe(400);

    const goodConfirm = await postVerify(
      jsonReq(
        "/api/reminders/verify",
        {
          action: "confirm",
          email: "student@college.edu",
          code: sentCode,
          challengeToken: sendJson.challengeToken,
        },
        { ip: "10.0.1.1" }
      )
    );
    expect(goodConfirm.status).toBe(200);
    const confirmJson = (await goodConfirm.json()) as { ok: boolean; verifiedToken: string };
    expect(confirmJson.ok).toBe(true);
    expect(confirmJson.verifiedToken.length).toBeGreaterThan(10);
  });

  it("validates token and forwards reminder payload to Zapier webhook", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const badToken = await postReminders(
      jsonReq(
        "/api/reminders",
        {
          email: "student@college.edu",
          verifiedToken: "bad-token-1234567890",
          date: "2026-12-02",
          mustDo: [],
          skipSuggestions: [],
          loadRatio: 0.4,
        },
        { ip: "10.0.2.1" }
      )
    );
    expect(badToken.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();

    const token = issueVerifiedToken("student@college.edu");
    const okRes = await postReminders(
      jsonReq(
        "/api/reminders",
        {
          email: "student@college.edu",
          verifiedToken: token,
          date: "2026-12-02",
          mustDo: [{ title: "CPLT Lab", dueDate: "2026-12-02", reason: "Due today." }],
          skipSuggestions: [],
          loadRatio: 0.5,
        },
        { ip: "10.0.2.2" }
      )
    );
    expect(okRes.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("validates account-deleted token, JSON backup payload, and webhook config", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const token = issueVerifiedToken("student@college.edu");

    const badJson = await postDeleted(
      jsonReq(
        "/api/account/deleted",
        {
          email: "student@college.edu",
          verifiedToken: token,
          accountName: "Aarav",
          deletedAt: "2026-12-02T12:00:00.000Z",
          taskCount: 1,
          backupJson: "{not-valid-json",
        },
        { ip: "10.0.3.1" }
      )
    );
    expect(badJson.status).toBe(400);

    const okRes = await postDeleted(
      jsonReq(
        "/api/account/deleted",
        {
          email: "student@college.edu",
          verifiedToken: token,
          accountName: "Aarav",
          deletedAt: "2026-12-02T12:00:00.000Z",
          taskCount: 1,
          backupJson: JSON.stringify({ tasks: [] }),
        },
        { ip: "10.0.3.2" }
      )
    );
    expect(okRes.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("provides clean $0 fallbacks when optional ElevenLabs / LLM keys are unset", async () => {
    const capRes = await getBriefing();
    expect(capRes.status).toBe(200);
    const capJson = (await capRes.json()) as { provider: string };
    expect(capJson.provider).toBe("browser");

    const briefingRes = await postBriefing(
      jsonReq(
        "/api/briefing",
        { mustDoTitles: ["Physics Lab"], loadRatio: 0.4 },
        { ip: "10.0.4.1" }
      )
    );
    expect(briefingRes.status).toBe(503);

    const chatRes = await postChat(
      jsonReq(
        "/api/chat",
        { message: "How does Safe to Skip work?" },
        { ip: "10.0.4.2" }
      )
    );
    expect(chatRes.status).toBe(200);
    const chatJson = (await chatRes.json()) as { reply: string };
    expect(chatJson.reply.length).toBeGreaterThan(10);

    const explainRes = await postExplain(
      jsonReq(
        "/api/explain",
        {
          title: "CPLT Essay",
          estimatedHours: 2,
          importance: 6,
          category: "must",
          score: 48,
          days: 1,
          fallbackReason: "Due tomorrow and worth 6/10.",
        },
        { ip: "10.0.4.3" }
      )
    );
    expect(explainRes.status).toBe(200);
    const explainJson = (await explainRes.json()) as { reason: string };
    expect(explainJson.reason).toBe("Due tomorrow and worth 6/10.");
  });

  it("blocks unauthorized requests to /api/cron/morning-digest and fails safely when unconfigured", async () => {
    const unauth = await getMorningDigest(
      new Request("https://chronotriage-ai.vercel.app/api/cron/morning-digest")
    );
    expect(unauth.status).toBe(401);

    vi.stubEnv("CRON_SECRET", "test-cron-secret-123");
    const wrongBearer = await getMorningDigest(
      new Request("https://chronotriage-ai.vercel.app/api/cron/morning-digest", {
        headers: { authorization: "Bearer wrong-secret" },
      })
    );
    expect(wrongBearer.status).toBe(401);

    const okAuthMissingKeys = await getMorningDigest(
      new Request("https://chronotriage-ai.vercel.app/api/cron/morning-digest", {
        headers: { authorization: "Bearer test-cron-secret-123" },
      })
    );
    expect(okAuthMissingKeys.status).toBe(503);
  });

  it("rejects unsafe SSRF URLs and invalid payloads on /api/calendar/import", async () => {
    const csrfBlocked = await postCalendarImport(
      jsonReq(
        "/api/calendar/import",
        { url: "https://calendar.google.com/calendar/ical/demo/basic.ics" },
        { origin: "https://evil.example", ip: "10.0.5.1" }
      )
    );
    expect(csrfBlocked.status).toBe(403);

    for (const badUrl of [
      "http://localhost:8080/cal.ics",
      "http://127.0.0.1/cal.ics",
      "http://169.254.169.254/latest/meta-data",
      "https://192.168.0.5/cal.ics",
      "file:///etc/passwd",
    ]) {
      const res = await postCalendarImport(
        jsonReq(
          "/api/calendar/import",
          { url: badUrl },
          { ip: `10.0.5.${badUrl.length}` }
        )
      );
      expect(res.status).toBe(400);
    }

    const badGmail = await postCalendarImport(
      jsonReq(
        "/api/calendar/import",
        { gmail: "invalid-gmail" },
        { ip: "10.0.5.90" }
      )
    );
    expect(badGmail.status).toBe(400);

    const unconfiguredOAuth = await getGoogleAuth(
      new Request("https://chronotriage-ai.vercel.app/api/calendar/google/auth")
    );
    expect(unconfiguredOAuth.status).toBe(503);
  });
});
