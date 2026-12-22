// app/api/calendar/google/auth/route.ts – Initiates optional Google Calendar OAuth 2.0 read-only flow

import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import {
  isGoogleOAuthConfigured,
  parseAndValidateGmailAddress,
  sealOAuthPayload,
} from "@/lib/googleCalendar";

export const preferredRegion = "bom1";

function resolvePublicOrigin(req: Request): string {
  const url = new URL(req.url);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
    return url.origin;
  }
  return `https://${url.host}`;
}

export async function GET(req: Request) {
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      { error: "Google OAuth is not configured on this deployment." },
      { status: 503 }
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const origin = resolvePublicOrigin(req);
  const redirectUri = `${origin}/api/calendar/google/callback`;

  const reqUrl = new URL(req.url);
  const loginHintRaw = reqUrl.searchParams.get("gmail") ?? "";
  const loginHint = parseAndValidateGmailAddress(loginHintRaw);

  const csrfToken = randomBytes(24).toString("hex");
  const sealedState = sealOAuthPayload({
    csrf: csrfToken,
    exp: Date.now() + 10 * 60 * 1000,
  });

  if (!sealedState) {
    return NextResponse.json(
      { error: "OAuth state encryption unavailable." },
      { status: 503 }
    );
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/userinfo.email",
    access_type: "online",
    prompt: "select_account consent",
    state: csrfToken,
  });
  if (loginHint) {
    params.set("login_hint", loginHint);
  }

  const res = NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
  res.cookies.set("ct_gcal_state", sealedState, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
