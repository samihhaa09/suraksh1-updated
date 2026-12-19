import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { AiAssistantPreviewModal } from "./components/AiAssistantPreviewModal";
import { AutoSosCountdownModal } from "./components/AutoSosCountdownModal";
import { OfflineIndicator } from "./components/PWAInstallPrompt";
import { TopNav } from "./components/TopNav";
import { useSurakshStore } from "./hooks/useSurakshStore";
import { useLanguage } from "./i18n";
import { ContactsScreen } from "./screens/ContactsScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { JourneyScreen } from "./screens/JourneyScreen";
import { LiveLocationView } from "./screens/LiveLocationView";
import { LoginScreen } from "./screens/LoginScreen";
import { MapScreen } from "./screens/MapScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { buildLiveLocationShareUrl } from "./services/autoSosApi";
import type {
  EmergencyContact,
  PlateCapture,
  SafeHerDestination,
  SafetyPlace,
  SmartJourney,
} from "./types/suraksh";
import {
  buildGoogleMapsPinUrl,
  dialPhoneNumber,
  getSmsTargets,
  launchSmsComposer,
  shareImageDataUrlAndText,
  shareTextOrCopy,
} from "./utils/safetyActions";

const LOCAL_MODE_KEY = "suraksh_local_mode_skipped";

function extractLiveLocationToken(): string | null {
  if (typeof window === "undefined") return null;
  const match = window.location.pathname.match(/^\/live\/([^/]+)\/?$/);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export default function App() {
  const liveToken = extractLiveLocationToken();
  if (liveToken) {
    return <LiveLocationView token={liveToken} />;
  }
  return <SurakshMainApp />;
}

function getInitialTabFromUrl(): SafeHerDestination {
  if (typeof window === "undefined") return "home";
  const tab = new URLSearchParams(window.location.search).get("tab");
  if (
    tab === "home" ||
    tab === "contacts" ||
    tab === "journey" ||
    tab === "map" ||
    tab === "profile"
  ) {
    return tab;
  }
  return "home";
}

function SurakshMainApp() {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<SafeHerDestination>(
    getInitialTabFromUrl
  );
  const [assistantPreviewOpen, setAssistantPreviewOpen] = useState(false);
  const [allowLocalMode, setAllowLocalMode] = useState(() => {
    try {
      return sessionStorage.getItem(LOCAL_MODE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const store = useSurakshStore();

  // Auto-dismiss status banner after 4.5 seconds
  useEffect(() => {
    if (!store.statusBannerMessage) return;
    const timer = window.setTimeout(() => {
      store.clearStatusBanner();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [store.statusBannerMessage, store.clearStatusBanner]);

  const handleOneTapSos = () => {
    const target = store.triggerOneTapSos();
    dialPhoneNumber(target.phone);
  };

  const handleSendSosSms = () => {
    const fallbackPlace = [
      store.userProfile.neighborhood,
      store.userProfile.city,
    ]
      .filter(Boolean)
      .join(", ");
    const sender = store.userProfile.name.trim() || "Me";
    const placeText =
      store.deviceLocation?.addressLabel || fallbackPlace || "Current location";
    const pinUrl = store.deviceLocation
      ? buildGoogleMapsPinUrl(
          store.deviceLocation.latitude,
          store.deviceLocation.longitude
        )
      : null;
    const baseMsg = t.messages.sosSmsBody(sender, placeText, pinUrl);
    const liveToken = store.activeSosEvent?.liveShareToken;
    const msg = liveToken
      ? `${baseMsg}\n${buildLiveLocationShareUrl(liveToken)}`
      : baseMsg;
    const recipients = getSmsTargets(store.contacts);
    launchSmsComposer(recipients, msg);
  };

  const handleShareLocationPin = async () => {
    const loc = store.deviceLocation;
    const sender = store.userProfile.name.trim() || "Me";
    const liveToken = store.activeSosEvent?.liveShareToken;
    const liveUrl = liveToken ? buildLiveLocationShareUrl(liveToken) : "";
    const parts: string[] = [
      loc
        ? `${t.common.brand} — ${sender}: ${
            loc.addressLabel
          } (${buildGoogleMapsPinUrl(loc.latitude, loc.longitude)})`
        : `${t.common.brand} — ${sender}`,
    ];
    if (liveUrl) {
      parts.push(liveUrl);
    }
    const result = await shareTextOrCopy(t.common.brand, parts.join("\n"));
    if (result === "copied") {
      store.showBanner(t.messages.locationCopied);
    } else if (result === "failed") {
      store.showBanner(t.messages.locationShareFailed);
    }
  };

  const handleCopyLiveLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      store.showBanner(t.messages.liveLinkCopied);
      return;
    } catch {
      // Fallback to shareTextOrCopy
    }
    const result = await shareTextOrCopy(t.common.brand, url);
    if (result === "copied") {
      store.showBanner(t.messages.liveLinkCopied);
    } else if (result === "failed") {
      store.showBanner(t.messages.liveLinkCopyFailed);
    }
  };

  const handleSendCheckIn = (contact: EmergencyContact) => {
    const sender = store.userProfile.name.trim() || "Me";
    const tripSummary = store.activeJourney
      ? `${store.activeJourney.origin} → ${store.activeJourney.destination}`
      : undefined;
    const pinUrl = store.deviceLocation
      ? buildGoogleMapsPinUrl(
          store.deviceLocation.latitude,
          store.deviceLocation.longitude
        )
      : null;
    const msg = t.messages.checkInSmsBody(
      sender,
      tripSummary,
      store.deviceLocation?.addressLabel,
      pinUrl
    );
    launchSmsComposer([contact.phone], msg);
  };

  const handleShareActiveTrip = async (journey: SmartJourney) => {
    const sender = store.userProfile.name.trim() || "Me";
    const lines = [
      `${t.common.brand} — ${t.home.smartJourney} (${sender})`,
      `${journey.origin} → ${journey.destination}`,
      t.enums.transport[journey.transportMode],
    ];
    if (journey.vehicleNumber) {
      lines.push(t.journey.platePrefix(journey.vehicleNumber));
    }
    if (store.deviceLocation) {
      lines.push(
        buildGoogleMapsPinUrl(
          store.deviceLocation.latitude,
          store.deviceLocation.longitude
        )
      );
    }
    const result = await shareTextOrCopy(t.home.smartJourney, lines.join("\n"));
    if (result === "copied") {
      store.showBanner(t.messages.tripCopied);
    }
  };

  const handleSharePlateCapture = async (capture: PlateCapture) => {
    const sender = store.userProfile.name.trim() || "Me";
    const lines = [
      `${t.common.brand} (${sender})`,
      t.journey.platePrefix(capture.plateNumber || t.journey.plateNotSet),
    ];
    if (capture.journeySummary) {
      lines.push(capture.journeySummary);
    }
    if (store.deviceLocation) {
      lines.push(
        buildGoogleMapsPinUrl(
          store.deviceLocation.latitude,
          store.deviceLocation.longitude
        )
      );
    }
    const result = await shareImageDataUrlAndText(
      capture.imageDataUrl,
      t.journey.scannerTitle,
      lines.join("\n")
    );
    if (result === "copied") {
      store.showBanner(t.messages.plateCopied);
    }
  };

  const handleSetJourneyDestination = (place: SafetyPlace) => {
    store.prepareJourneyToPlace(place);
    setActiveTab("journey");
  };

  const handleContinueLocal = () => {
    try {
      sessionStorage.setItem(LOCAL_MODE_KEY, "1");
    } catch {
      // Ignore storage failures
    }
    setAllowLocalMode(true);
  };

  const handleSignOut = async () => {
    try {
      sessionStorage.removeItem(LOCAL_MODE_KEY);
    } catch {
      // Ignore storage failures
    }
    setAllowLocalMode(false);
    await store.signOutUser();
  };

  if (!store.authReady) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm font-medium text-[#6B5663] dark:text-[#CDB9C4]">
          <Loader2 className="h-5 w-5 animate-spin text-[#3A112F] dark:text-[#E8C68E]" />
          <span>{t.common.loading}</span>
        </div>
      </div>
    );
  }

  if (!store.authUser && !allowLocalMode) {
    return (
      <LoginScreen
        isSigningIn={store.isSigningIn}
        statusMessage={store.statusBannerMessage}
        onSignInWithGoogle={store.signInWithGoogle}
        onContinueLocal={handleContinueLocal}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB] flex flex-col">
      {/* Deterrent Visual Strobe Overlay when Loud Siren is active */}
      {store.isSirenActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20 animate-strobe-overlay"
        />
      )}

      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isSirenActive={store.isSirenActive}
        onStopSiren={() => store.stopSiren(true)}
        onQuickSos={handleOneTapSos}
      />

      {/* Non-blocking status notification */}
      {store.statusBannerMessage && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-4 right-4 z-50 mx-auto max-w-lg md:bottom-6">
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#21121B] dark:bg-[#FAF3EB] px-4 py-3 text-sm font-medium text-[#FAF6F0] dark:text-[#21121B] shadow-lg"
          >
            <span>{store.statusBannerMessage}</span>
            <button
              type="button"
              onClick={store.clearStatusBanner}
              aria-label={t.common.dismissMessage}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-white/10 dark:hover:bg-black/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <OfflineIndicator />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:px-6 md:pb-12 lg:px-8">
        {activeTab === "home" && (
          <HomeScreen
            authUser={store.authUser}
            isSigningIn={store.isSigningIn}
            onSignInWithGoogle={store.signInWithGoogle}
            userProfile={store.userProfile}
            deviceLocation={store.deviceLocation}
            isFetchingLocation={store.isFetchingLocation}
            isLocationSharingActive={store.isLocationSharingActive}
            contactsCount={store.contacts.length}
            activeSosEvent={store.activeSosEvent}
            activeJourney={store.activeJourney}
            isSirenActive={store.isSirenActive}
            resolvedSosTarget={store.resolvedSosTarget}
            autoSosEnabled={store.autoSos.enabled}
            autoSosTestMode={store.autoSos.testMode}
            autoSosImmediate={store.autoSos.immediateCallingMode}
            sensorStatus={store.sensorStatus}
            onSosClick={handleOneTapSos}
            onToggleSiren={store.toggleSiren}
            onSendSosSms={handleSendSosSms}
            onShareSosLocation={handleShareLocationPin}
            onCopyLiveLink={(url) => void handleCopyLiveLink(url)}
            onCallSosTargetAgain={() =>
              dialPhoneNumber(store.resolvedSosTarget.phone)
            }
            onResolveSos={store.resolveActiveSos}
            onRefreshGps={() => store.refreshDeviceLocation(false)}
            onToggleLocationSharing={store.toggleLocationSharing}
            onNavigate={setActiveTab}
            onDialHelpline={(num) => {
              store.showBanner(t.messages.dialingHelpline(num));
              dialPhoneNumber(num);
            }}
          />
        )}

        {activeTab === "contacts" && (
          <ContactsScreen
            contacts={store.contacts}
            onAddOrUpdateContact={store.addOrUpdateContact}
            onRemoveContact={store.removeContact}
            onToggleAutoShare={store.toggleContactAutoShare}
            onSetPrimary={store.setPrimaryContact}
            onCallContact={(c) => dialPhoneNumber(c.phone)}
            onSendCheckIn={handleSendCheckIn}
          />
        )}

        {activeTab === "journey" && (
          <JourneyScreen
            activeJourney={store.activeJourney}
            pastJourneys={store.pastJourneys}
            deviceLocation={store.deviceLocation}
            prefilledDestination={store.prefilledJourneyDestination}
            plateCaptures={store.plateCaptures}
            isScanningPlate={store.isScanningPlate}
            latestScannedPlateNumber={store.latestScannedPlateNumber}
            onClearPrefilledDestination={store.clearPrefilledDestination}
            onClearLatestScannedPlate={store.clearLatestScannedPlate}
            onStartJourney={store.startSmartJourney}
            onCheckInSafe={store.checkInJourneySafe}
            onCompleteJourney={store.completeSmartJourney}
            onShareActiveTrip={handleShareActiveTrip}
            onScanPlateFile={store.scanPlateFromFile}
            onUpdatePlateNumber={store.updatePlateCaptureNumber}
            onSharePlateCapture={handleSharePlateCapture}
            onDeletePlateCapture={store.deletePlateCapture}
          />
        )}

        {activeTab === "map" && (
          <MapScreen
            places={store.savedPlaces}
            selectedCategory={store.selectedMapCategory}
            deviceLocation={store.deviceLocation}
            isFetchingLocation={store.isFetchingLocation}
            isLocationSharingActive={store.isLocationSharingActive}
            onRefreshGps={() => store.refreshDeviceLocation(false)}
            onToggleLocationSharing={store.toggleLocationSharing}
            onShareCurrentLocation={handleShareLocationPin}
            onSelectCategory={store.setSelectedMapCategory}
            onSavePlace={store.saveSafetyPlace}
            onDeletePlace={store.deleteSafetyPlace}
            onSetJourneyDestination={handleSetJourneyDestination}
          />
        )}

        {activeTab === "profile" && (
          <ProfileScreen
            authUser={store.authUser}
            isCloudReady={store.isCloudReady}
            isSigningIn={store.isSigningIn}
            onSignInWithGoogle={store.signInWithGoogle}
            onSignOut={handleSignOut}
            profile={store.userProfile}
            preferences={store.preferences}
            autoSos={store.autoSos}
            sensorStatus={store.sensorStatus}
            providerStatus={store.providerStatus}
            isDispatchingAutoSos={store.isDispatchingAutoSos}
            contacts={store.contacts}
            orderedContacts={store.orderedContacts}
            resolvedSosTarget={store.resolvedSosTarget}
            sosEvents={store.sosEvents}
            sosCallAttempts={store.sosCallAttempts}
            onSaveProfile={store.updateProfile}
            onUpdatePreferences={store.updatePreferences}
            onToggleAutoSosEnabled={(next) =>
              void store.toggleAutoSosEnabled(next)
            }
            onUpdateAutoSosSettings={store.updateAutoSosSettings}
            onMoveContactPriority={store.moveContactPriority}
            onRunAutoSosTest={store.runAutoSosTest}
            onOpenAssistantPreview={() => setAssistantPreviewOpen(true)}
            onGoToContacts={() => setActiveTab("contacts")}
            onCopyLiveLink={(url) => void handleCopyLiveLink(url)}
            onSelectSosTarget={store.setSosTargetPreference}
            onClearAllData={store.clearAllAppData}
          />
        )}
      </main>

      {store.pendingDetection && (
        <AutoSosCountdownModal
          pending={store.pendingDetection}
          aiCallingEnabled={store.autoSos.aiCallingEnabled}
          onCancel={store.cancelPendingAutoSos}
          onActivateNow={store.confirmPendingAutoSosNow}
        />
      )}

      <AiAssistantPreviewModal
        isOpen={assistantPreviewOpen}
        onClose={() => setAssistantPreviewOpen(false)}
        userProfile={store.userProfile}
        deviceLocation={store.deviceLocation}
        primaryContact={store.orderedContacts[0] ?? null}
      />

      <footer className="hidden md:block border-t border-[#E3D6C5] dark:border-[#5B3650] py-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 text-xs text-[#6B5663] dark:text-[#CDB9C4] sm:px-6 lg:px-8">
          <span>{t.common.footerTagline}</span>
          <span>{t.common.footerHelplines}</span>
        </div>
      </footer>
    </div>
  );
}
