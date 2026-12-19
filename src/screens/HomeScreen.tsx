import type { User } from "firebase/auth";
import {
  Activity,
  ArrowRight,
  Cloud,
  Compass,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Share2,
  Users,
} from "lucide-react";
import { useLanguage } from "../i18n";
import {
  INDIA_HELPLINES,
  type DeviceLocation,
  type ResolvedSosTarget,
  type SafeHerDestination,
  type SensorMonitorStatus,
  type SmartJourney,
  type SosAlertEvent,
  type UserProfile,
} from "../types/suraksh";
import { formatDurationSeconds } from "../utils/safetyActions";
import { PWAInstallBanner } from "../components/PWAInstallPrompt";
import {
  ActiveSosBanner,
  LoudSirenCard,
  PulsingSosButton,
} from "../components/SafetyComponents";

interface HomeScreenProps {
  authUser: User | null;
  isSigningIn: boolean;
  onSignInWithGoogle: () => void;
  userProfile: UserProfile;
  deviceLocation: DeviceLocation | null;
  isFetchingLocation: boolean;
  isLocationSharingActive: boolean;
  contactsCount: number;
  activeSosEvent: SosAlertEvent | null;
  activeJourney: SmartJourney | null;
  isSirenActive: boolean;
  resolvedSosTarget: ResolvedSosTarget;
  autoSosEnabled: boolean;
  autoSosTestMode: boolean;
  autoSosImmediate: boolean;
  sensorStatus: SensorMonitorStatus;
  onSosClick: () => void;
  onToggleSiren: () => void;
  onSendSosSms: () => void;
  onShareSosLocation: () => void;
  onCopyLiveLink: (url: string) => void;
  onCallSosTargetAgain: () => void;
  onResolveSos: () => void;
  onRefreshGps: () => void;
  onToggleLocationSharing: () => void;
  onNavigate: (tab: SafeHerDestination) => void;
  onDialHelpline: (number: string) => void;
}

export function HomeScreen({
  authUser,
  isSigningIn,
  onSignInWithGoogle,
  userProfile,
  deviceLocation,
  isFetchingLocation,
  isLocationSharingActive,
  contactsCount,
  activeSosEvent,
  activeJourney,
  isSirenActive,
  resolvedSosTarget,
  autoSosEnabled,
  autoSosTestMode,
  autoSosImmediate,
  sensorStatus,
  onSosClick,
  onToggleSiren,
  onSendSosSms,
  onShareSosLocation,
  onCopyLiveLink,
  onCallSosTargetAgain,
  onResolveSos,
  onRefreshGps,
  onToggleLocationSharing,
  onNavigate,
  onDialHelpline,
}: HomeScreenProps) {
  const { t } = useLanguage();
  const firstName = userProfile.name.trim().split(/\s+/)[0] || "";
  const isProfileConfigured =
    userProfile.name.trim().length > 0 || userProfile.phone.trim().length > 0;
  const greeting = firstName
    ? t.home.greetingNamed(firstName)
    : t.home.greetingDefault;
  const subtitle = isProfileConfigured
    ? t.home.subtitleReady
    : t.home.subtitleSetup;

  const profileLoc = [userProfile.neighborhood, userProfile.city]
    .filter((s) => s.trim().length > 0)
    .join(", ");
  const locationLine =
    deviceLocation?.addressLabel || profileLoc || t.home.locationFallback;

  return (
    <div className="space-y-6">
      <PWAInstallBanner />

      {/* Cloud Sync Banner when in Local Mode (not signed in) */}
      {!authUser && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Cloud
              className="h-5 w-5 shrink-0 text-[#3A112F] dark:text-[#E8C68E]"
              aria-hidden="true"
            />
            <p className="text-xs sm:text-sm text-[#21121B] dark:text-[#FAF3EB]">
              {t.home.localModeBanner}
            </p>
          </div>
          <button
            type="button"
            disabled={isSigningIn}
            onClick={onSignInWithGoogle}
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-xs font-semibold text-white dark:text-[#280A20] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isSigningIn ? t.common.signingIn : t.common.signInWithGoogle}
          </button>
        </div>
      )}

      {/* Quiet single-line AutoSOS status strip when enabled */}
      {autoSosEnabled && !activeSosEvent && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-[#21121B] dark:text-[#FAF3EB]">
            <Activity
              className={`h-4 w-4 shrink-0 ${
                sensorStatus === "ACTIVE"
                  ? "text-[#166534] dark:text-[#86EFAC]"
                  : "text-[#B45309] dark:text-[#FCD34D]"
              }`}
              aria-hidden="true"
            />
            <span className="truncate">
              <span className="font-semibold">{t.home.autoSosBadge}</span> ·{" "}
              {t.enums.sensorStatus[sensorStatus]} ·{" "}
              {autoSosTestMode
                ? t.home.modeTest
                : autoSosImmediate
                ? t.home.modeImmediate
                : t.home.modeCountdown}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("profile")}
            className="font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:underline whitespace-nowrap shrink-0"
          >
            {t.common.settings}
          </button>
        </div>
      )}

      {/* Active SOS Alert Banner (when triggered) */}
      {activeSosEvent && (
        <ActiveSosBanner
          event={activeSosEvent}
          targetShortLabel={resolvedSosTarget.shortLabel}
          onSendSms={onSendSosSms}
          onCallTargetAgain={onCallSosTargetAgain}
          onShareAlert={onShareSosLocation}
          onCopyLiveLink={onCopyLiveLink}
          onResolveSos={onResolveSos}
        />
      )}

      {/* Active Smart Journey Strip */}
      {activeJourney && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#166534]/30 bg-[#DCFCE7] dark:bg-[#132A1C] px-5 py-4">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[#166534] dark:text-[#86EFAC]">
              {t.home.smartJourneyActive(
                activeJourney.origin,
                activeJourney.destination
              )}
            </p>
            <p className="text-sm font-medium text-[#14532D] dark:text-[#DCFCE7]">
              {t.home.etaCountdown}{" "}
              <span className="font-mono-tabular font-bold">
                {formatDurationSeconds(activeJourney.remainingSeconds)}
              </span>
              {activeJourney.vehicleNumber && (
                <span>
                  {" "}
                  · {t.home.vehicleLabel(activeJourney.vehicleNumber)}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("journey")}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#166534] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14532D] transition-colors whitespace-nowrap shrink-0"
          >
            {t.home.monitorTrip}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Primary Hero Split — 2 Columns on Desktop (1440px presence) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Personal Shield Overview + Live GPS */}
        <section className="lg:col-span-7 flex flex-col justify-between rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-gradient-to-br from-[#3A112F] to-[#5E1B47] p-6 sm:p-8 text-white">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[#F3E7D0]">
              {t.home.heroEyebrow}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-balance">
              {greeting}
            </h1>
            <p className="max-w-xl text-sm sm:text-base leading-relaxed text-white/85">
              {subtitle}
            </p>
          </div>

          <div className="mt-8 space-y-4">
            {/* Live GPS Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3 backdrop-blur-sm">
              <div className="flex items-center gap-3 min-w-0">
                <MapPin
                  className="h-5 w-5 shrink-0 text-[#E8C68E]"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {locationLine}
                  </p>
                  {deviceLocation && (
                    <p className="font-mono-tabular text-xs text-white/75">
                      {deviceLocation.latitude.toFixed(5)},{" "}
                      {deviceLocation.longitude.toFixed(5)}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onRefreshGps}
                disabled={isFetchingLocation}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <LocateFixed className="h-4 w-4" aria-hidden="true" />
                {isFetchingLocation
                  ? t.common.locating
                  : deviceLocation
                  ? t.common.refreshGps
                  : t.common.enableGps}
              </button>
            </div>

            {/* Quick Navigation Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onNavigate("contacts")}
                className="flex min-h-[56px] items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-left hover:bg-white/15 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Users
                    className="h-5 w-5 text-[#E8C68E] shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {t.home.trustedContacts}
                    </p>
                    <p className="text-xs text-white/75">
                      {contactsCount === 0
                        ? t.home.addEmergencyContacts
                        : t.home.savedCount(contactsCount)}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-white/80 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate("journey")}
                className="flex min-h-[56px] items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-left hover:bg-white/15 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Compass
                    className="h-5 w-5 text-[#E8C68E] shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {t.home.smartJourney}
                    </p>
                    <p className="text-xs text-white/75">
                      {activeJourney
                        ? t.home.tripTrackerRunning
                        : t.home.timerAndPlateScan}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-white/80 shrink-0" />
              </button>
            </div>
          </div>
        </section>

        {/* Right: One-Tap Emergency SOS Anchor */}
        <section className="lg:col-span-5 flex flex-col items-center justify-between rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 sm:p-8 text-center">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
              {t.home.oneTapSosTitle}
            </h2>
            <p className="text-sm text-[#6B5663] dark:text-[#CDB9C4] max-w-xs mx-auto">
              {t.home.oneTapSosDesc(resolvedSosTarget.fullLabel)}
            </p>
          </div>

          <PulsingSosButton
            isAlertActive={Boolean(activeSosEvent)}
            targetShortLabel={resolvedSosTarget.shortLabel}
            onClick={onSosClick}
          />

          <button
            type="button"
            onClick={() => onNavigate("profile")}
            className="min-h-[40px] px-3 py-2 text-xs font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:underline whitespace-nowrap"
          >
            {t.home.changeSosTarget}
          </button>
        </section>
      </div>

      {/* Second Row: Loud Siren Deterrent & Live Location Sharing */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <LoudSirenCard
          isSirenActive={isSirenActive}
          onToggleSiren={onToggleSiren}
        />

        {/* Location Sharing Control Card */}
        <div
          className={`flex flex-col justify-between rounded-3xl border p-6 transition-colors ${
            isLocationSharingActive
              ? "border-[#166534] bg-[#FFFFFF] dark:bg-[#220E1C]"
              : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C]"
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                  isLocationSharingActive
                    ? "bg-[#DCFCE7] text-[#166534]"
                    : "bg-[#F4EDE2] dark:bg-[#2E1426] text-[#3A112F] dark:text-[#E8C68E]"
                }`}
              >
                <Share2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                  {t.home.locationSharing}
                </h3>
                <p
                  className={`text-sm ${
                    isLocationSharingActive
                      ? "text-[#166534] dark:text-[#86EFAC] font-medium"
                      : "text-[#6B5663] dark:text-[#CDB9C4]"
                  }`}
                >
                  {isLocationSharingActive && contactsCount > 0
                    ? t.home.sharingActiveCount(contactsCount)
                    : isLocationSharingActive
                    ? t.home.sharingActiveNoContacts
                    : deviceLocation
                    ? t.home.sharingGpsReady
                    : t.home.sharingEnableHint}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isLocationSharingActive}
              aria-label={t.home.toggleLocationSharingAria}
              onClick={onToggleLocationSharing}
              className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
                isLocationSharingActive
                  ? "bg-[#166534]"
                  : "bg-[#E3D6C5] dark:bg-[#5B3650]"
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                  isLocationSharingActive ? "translate-x-6" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("map")}
            className="mt-5 inline-flex min-h-[48px] w-full items-center justify-between rounded-2xl bg-[#F4EDE2] dark:bg-[#2E1426] px-4 py-3 text-sm font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:opacity-90 transition-opacity"
          >
            <span className="flex items-center gap-2">
              <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t.home.openSafetyMapCta}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Third Row: Official India Helplines */}
      <section className="space-y-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
            {t.home.helplinesTitle}
          </h2>
          <p className="text-sm text-[#6B5663] dark:text-[#CDB9C4]">
            {t.home.helplinesSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {INDIA_HELPLINES.map((helpline) => {
            const localized = t.helplines[helpline.number];
            return (
              <button
                key={helpline.number}
                type="button"
                onClick={() => onDialHelpline(helpline.number)}
                className="flex min-h-[84px] items-center justify-between gap-4 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-5 text-left hover:border-[#3A112F] dark:hover:border-[#E8C68E] transition-colors"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="font-mono-tabular text-2xl font-bold text-[#3A112F] dark:text-[#E8C68E]">
                    {helpline.number}
                  </p>
                  <p className="truncate text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                    {localized?.title ?? helpline.title}
                  </p>
                  <p className="truncate text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                    {localized?.subtitle ?? helpline.subtitle}
                  </p>
                </div>
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F4EDE2] dark:bg-[#2E1426] text-[#3A112F] dark:text-[#E8C68E]">
                  <Phone className="h-5 w-5" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
