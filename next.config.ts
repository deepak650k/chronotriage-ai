import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

function extractHttpsOrigin(raw?: string): string | null {
  if (!raw?.trim()) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

const botpressOrigins = Array.from(
  new Set(
    [
      extractHttpsOrigin(process.env.NEXT_PUBLIC_BOTPRESS_INJECT_URL),
      extractHttpsOrigin(process.env.NEXT_PUBLIC_BOTPRESS_CONFIG_URL),
    ].filter((v): v is string => Boolean(v))
  )
);
const supabaseOrigin = extractHttpsOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL);
const supabaseConnectSrc = ` https://*.supabase.co wss://*.supabase.co${supabaseOrigin ? ` ${supabaseOrigin}` : ""}`;
const extraScriptSrc = botpressOrigins.length ? ` ${botpressOrigins.join(" ")}` : "";
const extraConnectSrc =
  supabaseConnectSrc +
  (botpressOrigins.length
    ? ` ${botpressOrigins.join(" ")} https://messaging.botpress.cloud https://webchat.botpress.cloud`
    : "");

// ── Security headers applied to every response ────────────────────────────────
// Follows Next.js App Router static-rendering CSP guidance (without nonces)
// so static prerendering & RSC hydration work while blocking XSS/clickjacking.
const cspDirectives = [
  "default-src 'self'",
  // 'unsafe-inline' allows Next.js RSC payload inline scripts; 'unsafe-eval' only in dev
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${extraScriptSrc}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob:",
  // Audio briefing uses object URLs (blob:)
  "media-src 'self' blob:",
  // All third-party API calls (Zapier, Gemini, ElevenLabs) run server-side via /api/*
  `connect-src 'self'${extraConnectSrc}`,
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
];

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-XSS-Protection", value: "0" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  ...(!isDev
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  {
    key: "Content-Security-Policy",
    value: cspDirectives.join("; "),
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        // Allow external social previewers (WhatsApp, LinkedIn, X, opengraph.xyz) to load the OG image
        source: "/og-image.png",
        headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
      },
    ];
  },
};

export default nextConfig;
