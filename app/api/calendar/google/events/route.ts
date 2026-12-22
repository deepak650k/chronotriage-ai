// app/api/calendar/google/events/route.ts – Checks OAuth availability & fetches private Gmail calendar events

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  googleEventToImportedEvent,
  isGoogleOAuthConfigured,
  openOAuthPayload,
  type GoogleApiEventItem,
} from "@/lib/googleCalendar";
import type { ImportedCalendarEvent } from "@/lib/icsImport";

export const preferredRegion = "bom1";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const checkOnly = url.searchParams.get("check") === "1";
  const oauthConfigured = isGoogleOAuthConfigured();

  const cookieStore = await cookies();
  const sealedSession = cookieStore.get("ct_gcal_session")?.value ?? "";
  const session = sealedSession
    ? openOAuthPayload<{ token: string; gmail: string; exp: number }>(sealedSession)
    : null;
  const activeSession = session && session.exp > Date.now() ? session : null;

  if (checkOnly) {
    return NextResponse.json({
      oauthConfigured,
      connectedGmail: activeSession?.gmail ?? null,
    });
  }

  if (!oauthConfigured || !activeSession) {
    return NextResponse.json(
      { error: "Google Calendar session expired or unavailable. Please connect again." },
      { status: 401 }
    );
  }

  try {
    const timeMin = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const apiParams = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "100",
      timeMin,
    });

    const calRes = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?${apiParams.toString()}`,
      {
        headers: { Authorization: `Bearer ${activeSession.token}` },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!calRes.ok) {
      return NextResponse.json(
        { error: "Could not read events from Google Calendar. Please reconnect." },
        { status: 401 }
      );
    }

    const calJson = (await calRes.json()) as {
      summary?: string;
      items?: GoogleApiEventItem[];
    };

    const events: ImportedCalendarEvent[] = [];
    for (const item of calJson.items ?? []) {
      const converted = googleEventToImportedEvent(item);
      if (converted) events.push(converted);
    }

    return NextResponse.json({
      calendarName: calJson.summary || activeSession.gmail,
      gmail: activeSession.gmail,
      events,
    });
  } catch {
    return NextResponse.json(
      { error: "Network error reading Google Calendar events." },
      { status: 502 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("ct_gcal_session");
  return res;
}
