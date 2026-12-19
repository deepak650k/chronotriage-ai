// app/api/cron/morning-digest/route.ts – Daily scheduled morning email digest (Vercel Cron)

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { buildDailyDigestPayload } from "@/lib/digest";
import { rowToSettings, rowToTask } from "@/lib/supabase/cloudSync";
import { triage } from "@/lib/triage";
import type { Task } from "@/lib/types";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

function safeTokenMatch(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  const cronSecret = (process.env.CRON_SECRET ?? "").trim();
  const authHeader = (req.headers.get("authorization") ?? "").trim();
  const bearerToken = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : "";

  if (!cronSecret || !bearerToken || !safeTokenMatch(bearerToken, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  const zapierUrl = (process.env.ZAPIER_WEBHOOK_URL ?? "").trim();

  if (!supabaseUrl || !serviceKey || !zapierUrl) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        error: "Morning cron requires NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and ZAPIER_WEBHOOK_URL.",
      },
      { status: 503 }
    );
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: settingsRows, error: settingsErr } = await admin
    .from("user_settings")
    .select(
      "user_id,weekly_capacity_hours,daily_study_hours,weekly_overrides,weekday_study_hours,daily_overrides,daily_logged_hours,reminder_email,voice_enabled,theme"
    )
    .neq("reminder_email", "");

  if (settingsErr) {
    return NextResponse.json({ error: settingsErr.message }, { status: 500 });
  }

  const subscribers = (settingsRows ?? []).filter(
    (r) => typeof r.reminder_email === "string" && r.reminder_email.includes("@")
  );
  if (subscribers.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, skipped: 0 });
  }

  const userIds = subscribers.map((s) => s.user_id as string);
  const { data: taskRows, error: taskErr } = await admin
    .from("tasks")
    .select(
      "user_id,id,title,course,due_date,estimated_hours,importance,status,depends_on,notes,user_override,created_at"
    )
    .in("user_id", userIds)
    .in("status", ["todo", "in_progress"]);

  if (taskErr) {
    return NextResponse.json({ error: taskErr.message }, { status: 500 });
  }

  const tasksByUser = new Map<string, Task[]>();
  for (const row of taskRows ?? []) {
    const clean = rowToTask(row);
    if (!clean) continue;
    const uid = row.user_id as string;
    const list = tasksByUser.get(uid) ?? [];
    list.push(clean);
    tasksByUser.set(uid, list);
  }

  const today = new Date();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const sub of subscribers) {
    const uid = sub.user_id as string;
    const email = (sub.reminder_email as string).trim().toLowerCase();
    const userTasks = tasksByUser.get(uid) ?? [];

    if (userTasks.length === 0) {
      skipped++;
      continue;
    }

    const userSettings = rowToSettings(sub);
    const results = triage(userTasks, userSettings, today);
    const digest = buildDailyDigestPayload({
      tasks: userTasks,
      settings: userSettings,
      results,
      today,
    });

    try {
      const r = await fetch(zapierUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          date: digest.date,
          mustDo: digest.mustDo,
          skipSuggestions: digest.skipSuggestions,
          loadRatio: digest.loadRatio,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (r.ok) sent++;
      else failed++;
    } catch {
      failed++;
    }
  }

  return NextResponse.json({ ok: true, sent, skipped, failed });
}
