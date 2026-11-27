import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { TopNav } from "./components/TopNav";
import { useSurakshStore } from "./hooks/useSurakshStore";
import { ContactsScreen } from "./screens/ContactsScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { JourneyScreen } from "./screens/JourneyScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { MapScreen } from "./screens/MapScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import {
  TRANSPORT_MODE_LABELS,
  type EmergencyContact,
  type PlateCapture,
  type SafeHerDestination,
  type SafetyPlace,
  type SmartJourney,
} from "./types/suraksh";
import {
  buildCheckInText,
  buildGoogleMapsPinUrl,
  buildSosMessageText,
  dialPhoneNumber,
  getSmsTargets,
  launchSmsComposer,
  shareImageDataUrlAndText,
  shareTextOrCopy,
} from "./utils/safetyActions";

const LOCAL_MODE_KEY = "suraksh_local_mode_skipped";

export default function App() {
  const [activeTab, setActiveTab] = useState<SafeHerDestination>("home");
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
    const msg = buildSosMessageText(
      store.userProfile.name,
      store.deviceLocation,
      fallbackPlace
    );
    const recipients = getSmsTargets(store.contacts);
    launchSmsComposer(recipients, msg);
  };

  const handleShareLocationPin = async () => {
    const loc = store.deviceLocation;
    const sender = store.userProfile.name.trim() || "Me";
    const text = loc
      ? `Live location shared by ${sender} via Suraksh: ${
          loc.addressLabel
        } (${buildGoogleMapsPinUrl(loc.latitude, loc.longitude)})`
      : `Safety update from ${sender} via Suraksh.`;
    const result = await shareTextOrCopy("Suraksh Live Location", text);
    if (result === "copied") {
      store.showBanner("Location pin copied to clipboard.");
    } else if (result === "failed") {
      store.showBanner("Unable to share location on this browser.");
    }
  };

  const handleSendCheckIn = (contact: EmergencyContact) => {
    const tripSummary = store.activeJourney
      ? `${store.activeJourney.origin} → ${store.activeJourney.destination}`
      : undefined;
    const msg = buildCheckInText(
      store.userProfile.name,
      store.deviceLocation,
      tripSummary
    );
    launchSmsComposer([contact.phone], msg);
  };

  const handleShareActiveTrip = async (journey: SmartJourney) => {
    const sender = store.userProfile.name.trim() || "Me";
    const lines = [
      `Suraksh Smart Journey Update from ${sender}`,
      `Route: ${journey.origin} → ${journey.destination}`,
      `Mode: ${TRANSPORT_MODE_LABELS[journey.transportMode]}`,
    ];
    if (journey.vehicleNumber) {
      lines.push(`Vehicle Plate: ${journey.vehicleNumber}`);
    }
    if (store.deviceLocation) {
      lines.push(
        `Current GPS: ${buildGoogleMapsPinUrl(
          store.deviceLocation.latitude,
          store.deviceLocation.longitude
        )}`
      );
    }
    const result = await shareTextOrCopy(
      "Suraksh Active Trip",
      lines.join("\n")
    );
    if (result === "copied") {
      store.showBanner("Active trip details copied to clipboard.");
    }
  };

  const handleSharePlateCapture = async (capture: PlateCapture) => {
    const sender = store.userProfile.name.trim() || "Me";
    const lines = [
      `Suraksh Vehicle Safety Capture (${sender})`,
      `Vehicle Plate: ${capture.plateNumber || "See attached photo"}`,
    ];
    if (capture.journeySummary) {
      lines.push(`Trip: ${capture.journeySummary}`);
    }
    if (store.deviceLocation) {
      lines.push(
        `GPS Pin: ${buildGoogleMapsPinUrl(
          store.deviceLocation.latitude,
          store.deviceLocation.longitude
        )}`
      );
    }
    const result = await shareImageDataUrlAndText(
      capture.imageDataUrl,
      "Suraksh Vehicle Plate Capture",
      lines.join("\n")
    );
    if (result === "copied") {
      store.showBanner("Vehicle plate details copied to clipboard.");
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
          <span>Loading Suraksh...</span>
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
        <div className="fixed bottom-20 left-4 right-4 z-50 mx-auto max-w-lg md:bottom-6">
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#21121B] dark:bg-[#FAF3EB] px-4 py-3 text-sm font-medium text-[#FAF6F0] dark:text-[#21121B] shadow-lg"
          >
            <span>{store.statusBannerMessage}</span>
            <button
              type="button"
              onClick={store.clearStatusBanner}
              aria-label="Dismiss message"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-white/10 dark:hover:bg-black/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-24 sm:px-6 md:pb-12 lg:px-8">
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
            onSosClick={handleOneTapSos}
            onToggleSiren={store.toggleSiren}
            onSendSosSms={handleSendSosSms}
            onShareSosLocation={handleShareLocationPin}
            onCallSosTargetAgain={() =>
              dialPhoneNumber(store.resolvedSosTarget.phone)
            }
            onResolveSos={store.resolveActiveSos}
            onRefreshGps={() => store.refreshDeviceLocation(false)}
            onToggleLocationSharing={store.toggleLocationSharing}
            onNavigate={setActiveTab}
            onDialHelpline={(num) => {
              store.showBanner(`Dialing helpline ${num}...`);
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
            contacts={store.contacts}
            resolvedSosTarget={store.resolvedSosTarget}
            sosEvents={store.sosEvents}
            onSaveProfile={store.updateProfile}
            onUpdatePreferences={store.updatePreferences}
            onSelectSosTarget={store.setSosTargetPreference}
            onClearAllData={store.clearAllAppData}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-[#E3D6C5] dark:border-[#5B3650] py-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 text-xs text-[#6B5663] dark:text-[#CDB9C4] sm:px-6 lg:px-8">
          <span>Suraksh · Personal Safety &amp; Emergency Assistance</span>
          <span>
            Emergency Helplines: 112 National · 1091 Women · 181 Sakhi
          </span>
        </div>
      </footer>
    </div>
  );
}
