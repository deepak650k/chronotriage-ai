// lib/supabase/client.ts – Browser Supabase client with graceful fallback when unconfigured

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface SupabaseConfig {
  url: string;
  key: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = "";

/** Reads public Supabase config from Next.js build-time env vars. */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    ""
  ).trim();

  if (!url || !key) return null;
  if (!url.startsWith("https://") && !url.startsWith("http://")) return null;
  return { url, key };
}

/** Returns true when Supabase public URL and key are present. */
export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

/** Returns a singleton browser Supabase client, or null if env vars are not set. */
export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;

  const signature = `${cfg.url}|${cfg.key}`;
  if (!cachedClient || cachedConfigKey !== signature) {
    cachedClient = createBrowserClient(cfg.url, cfg.key);
    cachedConfigKey = signature;
  }
  return cachedClient;
}
