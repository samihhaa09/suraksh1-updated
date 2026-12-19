import {
  Compass,
  Home,
  MapPin,
  ShieldAlert,
  User,
  Users,
  VolumeX,
} from "lucide-react";
import type { SafeHerDestination } from "../types/suraksh";

interface TopNavProps {
  activeTab: SafeHerDestination;
  onSelectTab: (tab: SafeHerDestination) => void;
  isSirenActive: boolean;
  onStopSiren: () => void;
  onQuickSos: () => void;
}

const NAV_ITEMS: { id: SafeHerDestination; label: string; shortLabel: string }[] = [
  { id: "home", label: "Home", shortLabel: "Home" },
  { id: "contacts", label: "Contacts", shortLabel: "Contacts" },
  { id: "journey", label: "Journey", shortLabel: "Journey" },
  { id: "map", label: "Safety Map", shortLabel: "Map" },
  { id: "profile", label: "Profile", shortLabel: "Profile" },
];

export function TopNav({
  activeTab,
  onSelectTab,
  isSirenActive,
  onStopSiren,
  onQuickSos,
}: TopNavProps) {
  return (
    <>
      {/* Desktop & Tablet Header — Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 pt-safe border-b border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0]/95 dark:bg-[#160812]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 md:h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab("home")}
            className="font-display text-xl font-bold tracking-tight text-[#3A112F] dark:text-[#E8C68E] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3A112F] dark:focus-visible:outline-[#E8C68E]"
          >
            Suraksh
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3A112F] dark:focus-visible:outline-[#E8C68E] ${
                    isActive
                      ? "text-[#3A112F] dark:text-[#E8C68E] font-semibold"
                      : "text-[#6B5663] dark:text-[#CDB9C4] hover:text-[#21121B] dark:hover:text-[#FAF3EB]"
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[1px] h-0.5 bg-[#3A112F] dark:bg-[#E8C68E]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            {isSirenActive ? (
              <button
                type="button"
                onClick={onStopSiren}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#991B1B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#7F1D1D] whitespace-nowrap shrink-0"
              >
                <VolumeX className="h-4 w-4" aria-hidden="true" />
                Stop Siren
              </button>
            ) : (
              <button
                type="button"
                onClick={onQuickSos}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#C81E1E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#991B1B] whitespace-nowrap shrink-0"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Trigger SOS
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar — Ergonomic Thumb Zone (<= 15% mobile sticky cap) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 pb-safe border-t border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF]/95 dark:bg-[#220E1C]/95 backdrop-blur-md md:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-center">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const Icon =
              item.id === "home"
                ? Home
                : item.id === "contacts"
                ? Users
                : item.id === "journey"
                ? Compass
                : item.id === "map"
                ? MapPin
                : User;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-1 px-1 transition-colors ${
                  isActive
                    ? "text-[#3A112F] dark:text-[#E8C68E] font-semibold"
                    : "text-[#6B5663] dark:text-[#CDB9C4]"
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 1.8} />
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
