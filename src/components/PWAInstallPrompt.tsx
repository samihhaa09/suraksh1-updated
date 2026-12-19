import { useState } from "react";
import {
  CheckCircle2,
  Download,
  Share,
  Smartphone,
  WifiOff,
  X,
} from "lucide-react";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { usePWAInstall } from "../hooks/usePWAInstall";

const DISMISS_KEY = "suraksh_pwa_banner_dismissed";

function IOSInstallGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3
            id="ios-install-title"
            className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]"
          >
            Install Suraksh on iPhone / iPad
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close instructions"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ol className="space-y-2.5 text-sm leading-relaxed text-[#6B5663] dark:text-[#CDB9C4] list-decimal pl-5">
          <li>
            Open Suraksh directly in <strong className="text-[#21121B] dark:text-[#FAF3EB]">Safari</strong>.
          </li>
          <li>
            Tap the <Share className="inline h-4 w-4 text-[#3A112F] dark:text-[#E8C68E] align-text-bottom" aria-hidden="true" />{" "}
            <strong className="text-[#21121B] dark:text-[#FAF3EB]">Share</strong> button in the Safari toolbar.
          </li>
          <li>
            Scroll down and tap{" "}
            <strong className="text-[#21121B] dark:text-[#FAF3EB]">Add to Home Screen</strong>, then tap{" "}
            <strong className="text-[#21121B] dark:text-[#FAF3EB]">Add</strong>.
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] w-full rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#280A20]"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

export function PWAInstallBanner() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  if (isInstalled || dismissed || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    setDismissed(true);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] px-4 py-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <img
            src="/pwa-192x192.png"
            alt="Suraksh app icon"
            className="h-9 w-9 shrink-0 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650]"
          />
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB]">
              Install Suraksh App
            </p>
            <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4] truncate">
              Launch full-screen from your home screen with offline SOS access.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#280A20] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Install App
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#280A20] whitespace-nowrap"
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              Install on iPhone
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {showIOSGuide && (
        <IOSInstallGuideModal onClose={() => setShowIOSGuide(false)} />
      )}
    </>
  );
}

export function PWAInstallCard() {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <>
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-5 sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              isInstalled
                ? "bg-[#DCFCE7] text-[#166534]"
                : "bg-[#F4EDE2] dark:bg-[#2E1426] text-[#3A112F] dark:text-[#E8C68E]"
            }`}
          >
            {isInstalled ? (
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#21121B] dark:text-[#FAF3EB]">
              {isInstalled
                ? "Installed as Mobile App"
                : "Install Suraksh on Your Phone"}
            </h2>
            <p className="text-xs leading-relaxed text-[#6B5663] dark:text-[#CDB9C4]">
              {isInstalled
                ? "Running in standalone app mode with offline support for cached contacts, siren, and direct dialing."
                : isInstallable
                ? "Add Suraksh to your home screen for one-tap full-screen access and offline readiness."
                : isIOS
                ? "In Safari, tap Share and choose Add to Home Screen to install Suraksh."
                : isInIframe
                ? "Open the shared app link directly in Chrome (Android) or Safari (iPhone) to install to your home screen."
                : "In Chrome or Edge, open the browser menu (⋮) and choose Install app or Add to Home screen."}
            </p>
          </div>
        </div>

        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => void install()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-xs font-semibold text-white dark:text-[#280A20] whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Install App
          </button>
        )}

        {!isInstalled && !isInstallable && isIOS && (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-xs font-semibold text-white dark:text-[#280A20] whitespace-nowrap shrink-0"
          >
            <Share className="h-4 w-4" aria-hidden="true" />
            How to Install
          </button>
        )}
      </section>

      {showIOSGuide && (
        <IOSInstallGuideModal onClose={() => setShowIOSGuide(false)} />
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-4 right-4 z-40 mx-auto max-w-md bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-5 md:left-5 md:right-auto"
    >
      <div className="flex items-center gap-2 rounded-xl border border-[#B45309]/40 bg-[#FEF3C7] dark:bg-[#3A2208] px-3.5 py-2 text-xs font-medium text-[#78350F] dark:text-[#FDE68A] shadow-md">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Offline — cached contacts, siren &amp; direct calling still work.
        </span>
      </div>
    </div>
  );
}
