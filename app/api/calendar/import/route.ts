// app/api/calendar/import/route.ts – SSRF-safe server proxy to fetch & parse external .ics feeds

import { lookup } from "node:dns/promises";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp, isCsrfBlocked, isRateLimited } from "@/lib/rateLimit";
import { parseIcsCalendar } from "@/lib/icsImport";
import {
  isPrivateIpAddress,
  validateCalendarFeedUrl,
} from "@/lib/calendarFeedUrl";
import {
  buildGooglePublicIcsUrl,
  inspectGoogleCalendarUrl,
  parseAndValidateGmailAddress,
} from "@/lib/googleCalendar";

export const preferredRegion = "bom1";

const Body = z
  .object({
    url: z.string().trim().min(8).max(2048).optional(),
    gmail: z.string().trim().min(5).max(254).optional(),
  })
  .refine((d) => Boolean(d.url || d.gmail), {
    message: "Provide either url or gmail.",
  });

const MAX_ICS_BYTES = 1_500_000;
const MAX_REDIRECTS = 2;

async function assertPublicHostResolution(hostname: string): Promise<void> {
  const cleanHost = hostname.replace(/^\[|\]$/g, "");
  if (isPrivateIpAddress(cleanHost) && /^[\da-fA-F.:]+$/.test(cleanHost)) {
    throw new Error("Blocked private IP address.");
  }
  const records = await lookup(cleanHost, { all: true });
  if (records.length === 0) {
    throw new Error("Could not resolve calendar host.");
  }
  for (const rec of records) {
    if (isPrivateIpAddress(rec.address)) {
      throw new Error("Blocked private or internal calendar host.");
    }
  }
}

async function readResponseWithLimit(res: Response, maxBytes: number): Promise<string> {
  const lenHeader = Number(res.headers.get("content-length") ?? "0");
  if (lenHeader > maxBytes) {
    throw new Error("Calendar file is too large (max 1.5 MB).");
  }
  const reader = res.body?.getReader();
  if (!reader) return res.text();

  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error("Calendar file is too large (max 1.5 MB).");
      }
      chunks.push(value);
    }
  }

  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(combined);
}

export async function POST(req: Request) {
  if (isCsrfBlocked(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (isRateLimited(`cal-import:${getClientIp(req)}`, Date.now(), 15, 60_000)) {
    return NextResponse.json(
      { error: "Too many calendar import requests. Please wait a minute." },
      { status: 429 }
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsedBody = Body.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Please provide a valid calendar URL or Gmail ID." },
      { status: 400 }
    );
  }

  let requestedGmail: string | null = null;
  let targetFeedUrl = parsedBody.data.url ?? "";

  if (parsedBody.data.gmail) {
    requestedGmail = parseAndValidateGmailAddress(parsedBody.data.gmail);
    if (!requestedGmail) {
      return NextResponse.json(
        { error: "Please enter a valid Gmail or Google email address." },
        { status: 400 }
      );
    }
    targetFeedUrl = buildGooglePublicIcsUrl(requestedGmail);
  }

  const initialValidation = validateCalendarFeedUrl(targetFeedUrl);
  if (!initialValidation.ok) {
    return NextResponse.json({ error: initialValidation.reason }, { status: 400 });
  }

  let currentUrl = initialValidation.url;
  const gcalCheck = inspectGoogleCalendarUrl(currentUrl);
  if (gcalCheck.isGoogleWebUiUrl) {
    return NextResponse.json(
      {
        error:
          "That looks like a Google Calendar web page URL, not an .ics feed link. In Google Calendar Settings, click your name in the left sidebar → 'Integrate calendar' → copy 'Secret address in iCal format' (ends in basic.ics).",
      },
      { status: 400 }
    );
  }
  if (gcalCheck.rewrittenUrl) {
    currentUrl = new URL(gcalCheck.rewrittenUrl);
    requestedGmail = requestedGmail ?? gcalCheck.inferredEmail ?? null;
  }

  try {
    let response: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await assertPublicHostResolution(currentUrl.hostname);

      const res = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: "text/calendar, text/plain, */*",
          "User-Agent": "ChronoTriage-CalendarImport/1.0",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc || hop === MAX_REDIRECTS) {
          return NextResponse.json(
            { error: "Calendar link redirected too many times." },
            { status: 400 }
          );
        }
        const resolvedRedirect = new URL(loc, currentUrl).toString();
        const redirectCheck = validateCalendarFeedUrl(resolvedRedirect);
        if (!redirectCheck.ok) {
          return NextResponse.json({ error: redirectCheck.reason }, { status: 400 });
        }
        currentUrl = redirectCheck.url;
        continue;
      }

      response = res;
      break;
    }

    if (!response || !response.ok) {
      if (requestedGmail && (response?.status === 404 || response?.status === 403)) {
        return NextResponse.json(
          {
            errorCode: "GMAIL_CALENDAR_PRIVATE",
            gmail: requestedGmail,
            error: `${requestedGmail}'s Google Calendar is currently private. Use your Secret iCal link or Sign in with Google to import private events.`,
          },
          { status: 404 }
        );
      }
      return NextResponse.json(
        {
          error:
            response?.status === 404
              ? "Calendar feed was not found at that link (404). Make sure it is a public or secret iCal URL."
              : "Could not download the calendar feed. Check that the link is accessible without login.",
        },
        { status: 422 }
      );
    }

    const icsText = await readResponseWithLimit(response, MAX_ICS_BYTES);
    if (!/BEGIN:VCALENDAR/i.test(icsText)) {
      return NextResponse.json(
        {
          error:
            "That URL did not return a valid .ics calendar file (missing VCALENDAR data).",
        },
        { status: 422 }
      );
    }

    const result = parseIcsCalendar(icsText);
    return NextResponse.json({
      calendarName: result.calendarName,
      events: result.events,
      truncated: result.truncated,
      normalizedUrl: currentUrl.toString(),
    });
  } catch (err) {
    const message =
      err instanceof Error && /private|internal|large/i.test(err.message)
        ? err.message
        : "Failed to fetch calendar feed. Try downloading the .ics file and uploading it directly.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
