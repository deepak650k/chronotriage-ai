// components/PwaSupport.tsx – Service Worker registration + install prompt hook

"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

/** Registers the PWA service worker once at app root. */
export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPrompt = e as BeforeInstallPromptEvent;
      notifyListeners();
    };

    const onAppInstalled = () => {
      deferredPrompt = null;
      notifyListeners();
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  return null;
}

/** Hook reporting PWA install availability, standalone mode, and iOS hint. */
export function usePwaInstall() {
  const [canInstall, setCanInstall] = useState(() => Boolean(deferredPrompt));
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);

  useEffect(() => {
    const sync = () => {
      setCanInstall(Boolean(deferredPrompt));
    };
    listeners.add(sync);

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const ua = window.navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) && !/CriOS|FxiOS/.test(ua);

    const t = setTimeout(() => {
      setIsStandalone(standalone);
      setIsIosSafari(ios && !standalone);
      sync();
    }, 0);

    return () => {
      clearTimeout(t);
      listeners.delete(sync);
    };
  }, []);

  const promptInstall = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    if (res.outcome === "accepted") {
      deferredPrompt = null;
      notifyListeners();
      return true;
    }
    return false;
  };

  return { canInstall, isStandalone, isIosSafari, promptInstall };
}

/** Compact install button shown only when the browser exposes beforeinstallprompt. */
export function PwaInstallButton({ className = "btn-secondary text-xs min-h-[36px] px-3 gap-1.5" }: { className?: string }) {
  const { canInstall, isStandalone, promptInstall } = usePwaInstall();
  if (!canInstall || isStandalone) return null;

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      className={className}
      aria-label="Install ChronoTriage app"
    >
      <Download size={14} aria-hidden="true" />
      <span>Install app</span>
    </button>
  );
}
