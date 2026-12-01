// app/api/account/deleted/route.ts – Sends account-deleted confirmation email + data backup attachment via Zapier

import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientIp, isRateLimited, isCsrfBlocked } from "@/lib/rateLimit";
import { verifyEmailToken } from "@/lib/emailVerify";
import { sanitizeName } from "@/lib/sanitize";

const Body = z.object({
  email: z.string().email().max(254),
  verifiedToken: z.string().min(10).max(512),
  accountName: z.string().max(60).optional().default(""),
  deletedAt: z.string().trim().min(1).max(40),
  taskCount: z.number().int().min(0).max(500),
  backupJson: z.string().min(2).max(200_000),
});

export const preferredRegion = "bom1";

export async function POST(req: Request) {
  if (isCsrfBlocked(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ip = getClientIp(req);
  if (isRateLimited(`account-delete:${ip}`, Date.now(), 5, 10 * 60_000)) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a few minutes." },
      { status: 429 }
    );
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const check = verifyEmailToken(email, parsed.data.verifiedToken);
  if (!check.valid) {
    return NextResponse.json({ error: check.reason }, { status: 403 });
  }

  // Validate backupJson is valid JSON before forwarding
  try {
    JSON.parse(parsed.data.backupJson);
  } catch {
    return NextResponse.json({ error: "Invalid backup payload" }, { status: 400 });
  }

  const url = process.env.ZAPIER_DELETE_WEBHOOK_URL?.trim();
  if (!url) {
    return NextResponse.json(
      { error: "Deletion email service is not configured." },
      { status: 503 }
    );
  }

  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        accountName: sanitizeName(parsed.data.accountName) || "Student",
        deletedAt: parsed.data.deletedAt,
        taskCount: parsed.data.taskCount,
        backupJson: parsed.data.backupJson,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!r.ok) {
      return NextResponse.json(
        { error: "Could not send account deletion email." },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Could not send account deletion email." },
      { status: 502 }
    );
  }
}
