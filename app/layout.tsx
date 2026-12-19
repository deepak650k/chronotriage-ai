import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { AppProvider } from "@/lib/context";
import { ToastProvider } from "@/components/Toast";
import { FocusProvider } from "@/lib/focusContext";
import Navbar from "@/components/Navbar";
import ChronoBot from "@/components/ChronoBot";
import FocusTimerBar from "@/components/FocusTimerBar";
import { PwaRegistrar } from "@/components/PwaSupport";
import { Suspense } from "react";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

const SITE_URL = "https://chronotriage-ai.vercel.app";
const SITE_TITLE = "ChronoTriage AI — Calm deadline & priority calendar for students";
const SITE_DESC =
  "Calm student deadline planner: sorts tasks into Must Do, Schedule Later, or Safe to Skip with clear reasons.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESC,
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "ChronoTriage AI",
    title: SITE_TITLE,
    description: SITE_DESC,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "ChronoTriage AI — Must Do, Schedule Later, or Safe to Skip deadline planner",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESC,
    images: ["/og-image.png"],
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.svg",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ChronoTriage",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF9F6" },
    { media: "(prefers-color-scheme: dark)", color: "#0D111D" },
  ],
};

function isHttpsUrl(raw?: string): raw is string {
  if (!raw) return false;
  try {
    return new URL(raw).protocol === "https:";
  } catch {
    return false;
  }
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const rawInject = process.env.NEXT_PUBLIC_BOTPRESS_INJECT_URL?.trim();
  const rawConfig = process.env.NEXT_PUBLIC_BOTPRESS_CONFIG_URL?.trim();
  const botpressInject = isHttpsUrl(rawInject) ? rawInject : undefined;
  const botpressConfig = isHttpsUrl(rawConfig) ? rawConfig : undefined;

  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-[var(--bg)] text-[var(--text)]">
        <AppProvider>
          <ToastProvider>
            <FocusProvider>
              <Suspense fallback={<div className="h-14 border-b border-[var(--border)] bg-[var(--surface)]" />}>
                <Navbar />
              </Suspense>
              <main className="flex-1">{children}</main>
              <PwaRegistrar />
              <FocusTimerBar />
              {!(botpressInject && botpressConfig) ? <ChronoBot /> : null}
            </FocusProvider>
          </ToastProvider>
        </AppProvider>

        {botpressInject && botpressConfig ? (
          <>
            <Script src={botpressInject} strategy="afterInteractive" crossOrigin="anonymous" />
            <Script src={botpressConfig} strategy="afterInteractive" crossOrigin="anonymous" />
          </>
        ) : null}
      </body>
    </html>
  );
}
