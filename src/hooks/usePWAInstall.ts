import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();
let listenersAttached = false;

function notifyPromptListeners() {
  for (const listener of promptListeners) {
    listener();
  }
}

function attachGlobalPromptListeners() {
  if (listenersAttached || typeof window === "undefined") return;
  listenersAttached = true;

  window.addEventListener("beforeinstallprompt", (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });

  window.addEventListener("appinstalled", () => {
    sharedDeferredPrompt = null;
    notifyPromptListeners();
  });
}

// Capture beforeinstallprompt immediately (even while LoginScreen is shown)
attachGlobalPromptListeners();

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
      true
  );
}

function detectIOS(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent.toLowerCase();
  return (
    /iphone|ipad|ipod/.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1)
  );
}

function detectInIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() => sharedDeferredPrompt);
  const [isInstalled, setIsInstalled] = useState<boolean>(detectStandalone);
  const [isIOS] = useState<boolean>(detectIOS);
  const [isInIframe] = useState<boolean>(detectInIframe);

  useEffect(() => {
    attachGlobalPromptListeners();
    setDeferredPrompt(sharedDeferredPrompt);

    const syncPrompt = () => setDeferredPrompt(sharedDeferredPrompt);
    promptListeners.add(syncPrompt);

    const media = window.matchMedia("(display-mode: standalone)");
    const handleDisplayChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) {
        sharedDeferredPrompt = null;
        setIsInstalled(true);
        notifyPromptListeners();
      }
    };

    const handleAppInstalled = () => {
      sharedDeferredPrompt = null;
      setIsInstalled(true);
      notifyPromptListeners();
    };

    media.addEventListener("change", handleDisplayChange);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      promptListeners.delete(syncPrompt);
      media.removeEventListener("change", handleDisplayChange);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    const promptEvent = sharedDeferredPrompt ?? deferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === "accepted") {
        setIsInstalled(true);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      // A BeforeInstallPromptEvent can only be prompted once.
      if (sharedDeferredPrompt === promptEvent) {
        sharedDeferredPrompt = null;
      }
      setDeferredPrompt(null);
      notifyPromptListeners();
    }
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isInIframe,
    install,
  };
}
