// app/api/calendar/google/callback/route.ts – Exchanges Google OAuth code & stores sealed short-lived token cookie

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  isGoogleOAuthConfigured,
  openOAuthPayload,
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
  const origin = resolvePublicOrigin(req);
  const url = new URL(req.url);

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(`${origin}/app/calendar?gcal=error`);
  }

  const errorParam = url.searchParams.get("error");
  const code = url.searchParams.get("code") ?? "";
  const stateParam = url.searchParams.get("state") ?? "";

  if (errorParam || !code || !stateParam) {
    return NextResponse.redirect(`${origin}/app/calendar?gcal=denied`);
  }

  const cookieStore = await cookies();
  const sealedStateCookie = cookieStore.get("ct_gcal_state")?.value ?? "";
  const parsedState = openOAuthPayload<{ csrf: string; exp: number }>(sealedStateCookie);

  if (!parsedState || parsedState.csrf !== stateParam || parsedState.exp < Date.now()) {
    return NextResponse.redirect(`${origin}/app/calendar?gcal=error`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET!.trim();
  const redirectUri = `${origin}/api/calendar/google/callback`;

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(`${origin}/app/calendar?gcal=error`);
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!tokenJson.access_token) {
      return NextResponse.redirect(`${origin}/app/calendar?gcal=error`);
    }

    let gmail = "Google Calendar";
    try {
      const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(5000),
      });
      if (userRes.ok) {
        const userJson = (await userRes.json()) as { email?: string };
        if (userJson.email) gmail = userJson.email;
      }
    } catch {
      // Optional userinfo lookup
    }

    const ttlMs = Math.min(30 * 60 * 1000, Math.max(60 * 1000, (tokenJson.expires_in ?? 600) * 1000));
    const sealedSession = sealOAuthPayload({
      token: tokenJson.access_token,
      gmail,
      exp: Date.now() + ttlMs,
    });

    if (!sealedSession) {
      return NextResponse.redirect(`${origin}/app/calendar?gcal=error`);
    }

    const res = NextResponse.redirect(`${origin}/app/calendar?gcal=ready`);
    res.cookies.delete("ct_gcal_state");
    res.cookies.set("ct_gcal_session", sealedSession, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(ttlMs / 1000),
    });
    return res;
  } catch {
    return NextResponse.redirect(`${origin}/app/calendar?gcal=error`);
  }
}
