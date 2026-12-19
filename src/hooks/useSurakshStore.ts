import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth, googleProvider } from "../firebase";
import {
  fetchVoiceProviderStatus,
  pollAutoSosSessionStatus,
  pushAutoSosLocation,
  resolveAutoSosBackend,
  triggerAutoSosBackend,
  type ServerSessionSnapshotDto,
} from "../services/autoSosApi";
import {
  checkInJourneyRemote,
  clearAllUserDataRemote,
  completeJourneyRemote,
  deleteContactRemote,
  deletePlateCaptureRemote,
  deleteSafetyPlaceRemote,
  ensureUserRootAndDefaults,
  recordSosEventRemote,
  resolveSosEventsRemote,
  sanitizeFirestoreId,
  saveAutoSosSettingsRemote,
  savePlateCaptureRemote,
  savePreferencesRemote,
  saveProfileRemote,
  saveSafetyPlaceRemote,
  setPrimaryContactRemote,
  startJourneyRemote,
  subscribeUserSafetyData,
  syncSosEventDispatchRemote,
  toggleContactAutoShareRemote,
  updatePlateNumberRemote,
  updateSosEventLocationRemote,
  upsertContactRemote,
  upsertSosCallAttemptsRemote,
} from "../services/firestoreSync";
import {
  DEFAULT_AUTOSOS_SETTINGS,
  type AutoSosCallStatus,
  type AutoSosDetectionType,
  type AutoSosSettings,
  type CallAttemptStatus,
  type DeviceLocation,
  type EmergencyContact,
  type FallDetectionResult,
  type PastJourney,
  type PlateCapture,
  type ResolvedSosTarget,
  type SafetyPlace,
  type SafetyPlaceCategory,
  type SafetyPreferences,
  type SensorMonitorStatus,
  type SmartJourney,
  type SosAlertEvent,
  type SosCallAttempt,
  type SosCallTarget,
  type TransportMode,
  type UserProfile,
  type VoiceProviderStatusResponse,
  resolveSosTarget,
} from "../types/suraksh";
import {
  FallImpactDetector,
  requestMotionSensorPermission,
  runSyntheticFallWaveformTest,
} from "../utils/fallDetector";
import {
  formatTimeClock,
  resizeImageFileToDataUrl,
} from "../utils/safetyActions";
import { sirenEngine, triggerHapticCue } from "../utils/sirenStrobe";

const STORAGE_KEY = "suraksh_web_state_v1";
const LIVE_GPS_PUSH_INTERVAL_MS = 15_000;
const SESSION_POLL_INTERVAL_MS = 4_000;

export interface PendingAutoSosDetection {
  result: FallDetectionResult;
  isTest: boolean;
  remainingSeconds: number;
}

interface PersistedSurakshData {
  userProfile: UserProfile;
  preferences: SafetyPreferences;
  autoSos: AutoSosSettings;
  contacts: EmergencyContact[];
  isLocationSharingActive: boolean;
  activeJourney: SmartJourney | null;
  pastJourneys: PastJourney[];
  savedPlaces: SafetyPlace[];
  sosEvents: SosAlertEvent[];
  sosCallAttempts: SosCallAttempt[];
  plateCaptures: PlateCapture[];
}

const DEFAULT_PROFILE: UserProfile = {
  name: "",
  phone: "",
  city: "",
  neighborhood: "",
  bloodGroup: "",
  medicalNote: "",
};

const DEFAULT_PREFERENCES: SafetyPreferences = {
  hapticFeedbackEnabled: true,
  silentSosMode: false,
  autoShareOnJourney: true,
  nightCheckInReminder: false,
  darkMode: false,
  sosCallTarget: "PRIMARY_CONTACT",
  sosTargetContactId: null,
};

const DEFAULT_PERSISTED_DATA: PersistedSurakshData = {
  userProfile: DEFAULT_PROFILE,
  preferences: DEFAULT_PREFERENCES,
  autoSos: DEFAULT_AUTOSOS_SETTINGS,
  contacts: [],
  isLocationSharingActive: false,
  activeJourney: null,
  pastJourneys: [],
  savedPlaces: [],
  sosEvents: [],
  sosCallAttempts: [],
  plateCaptures: [],
};

function loadInitialData(): PersistedSurakshData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PERSISTED_DATA;
    const parsed = JSON.parse(raw) as Partial<PersistedSurakshData>;
    const rawAutoSos: Partial<AutoSosSettings> = parsed.autoSos ?? {};
    return {
      userProfile: { ...DEFAULT_PROFILE, ...(parsed.userProfile ?? {}) },
      preferences: { ...DEFAULT_PREFERENCES, ...(parsed.preferences ?? {}) },
      autoSos: {
        ...DEFAULT_AUTOSOS_SETTINGS,
        ...rawAutoSos,
        contactPriorityOrder: Array.isArray(rawAutoSos.contactPriorityOrder)
          ? rawAutoSos.contactPriorityOrder.filter(
              (id): id is string => typeof id === "string"
            )
          : [],
      },
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      isLocationSharingActive: Boolean(parsed.isLocationSharingActive),
      activeJourney: parsed.activeJourney ?? null,
      pastJourneys: Array.isArray(parsed.pastJourneys) ? parsed.pastJourneys : [],
      savedPlaces: Array.isArray(parsed.savedPlaces) ? parsed.savedPlaces : [],
      sosEvents: Array.isArray(parsed.sosEvents) ? parsed.sosEvents : [],
      sosCallAttempts: Array.isArray(parsed.sosCallAttempts)
        ? parsed.sosCallAttempts
        : [],
      plateCaptures: Array.isArray(parsed.plateCaptures) ? parsed.plateCaptures : [],
    };
  } catch {
    return DEFAULT_PERSISTED_DATA;
  }
}

function generateId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function mapServerAttempts(snapshot: ServerSessionSnapshotDto): SosCallAttempt[] {
  return (snapshot.attempts ?? []).map((a) => ({
    attemptId: a.attemptId,
    eventDocId: snapshot.eventDocId,
    contactId: a.contactId,
    contactName: a.contactName,
    contactPhone: a.contactPhone,
    priorityRank: a.priorityRank,
    provider: a.provider,
    providerCallSid: a.providerCallSid,
    status: a.status,
    smsSent: a.smsSent,
    answeredAtMillis: a.answeredAtMillis,
    endedAtMillis: a.endedAtMillis,
    durationSeconds: a.durationSeconds,
    acknowledged: a.acknowledged,
    acknowledgementNote: a.acknowledgementNote,
    errorMessage: a.errorMessage,
    isTest: a.isTest,
    createdAtMillis: a.createdAtMillis,
  }));
}

export function useSurakshStore() {
  const [persisted, setPersisted] = useState<PersistedSurakshData>(loadInitialData);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isCloudReady, setIsCloudReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [, setFatalError] = useState<never | null>(null);

  const [deviceLocation, setDeviceLocation] = useState<DeviceLocation | null>(null);
  const [isFetchingLocation, setIsFetchingLocation] = useState(false);
  const [selectedMapCategory, setSelectedMapCategory] =
    useState<SafetyPlaceCategory>("ALL");
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [isSirenActive, setIsSirenActive] = useState(false);
  const [isScanningPlate, setIsScanningPlate] = useState(false);
  const [latestScannedPlateNumber, setLatestScannedPlateNumber] = useState<string | null>(null);
  const [prefilledJourneyDestination, setPrefilledJourneyDestination] = useState<string | null>(null);
  const [statusBannerMessage, setStatusBannerMessage] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [sensorStatus, setSensorStatus] = useState<SensorMonitorStatus>("DISABLED");
  const [providerStatus, setProviderStatus] =
    useState<VoiceProviderStatusResponse | null>(null);
  const [pendingDetection, setPendingDetection] =
    useState<PendingAutoSosDetection | null>(null);
  const [isDispatchingAutoSos, setIsDispatchingAutoSos] = useState(false);

  const knownAttemptStatusesRef = useRef<Map<string, CallAttemptStatus>>(new Map());
  const lastSyncedSessionUpdatedAtRef = useRef<Map<string, number>>(new Map());
  const detectorRef = useRef<FallImpactDetector | null>(null);
  const dispatchInFlightRef = useRef(false);
  const lastLocationPushMsRef = useRef(0);
  const handleFallDetectedRef = useRef<(result: FallDetectionResult) => void>(() => {});
  const activateAutoSosRef = useRef<
    (result: FallDetectionResult | null, isTest: boolean) => Promise<void>
  >(async () => {});
  const applySessionSnapshotRef = useRef<
    (snapshot: ServerSessionSnapshotDto, uid: string | null, cloudReady: boolean) => void
  >(() => {});

  const showBanner = useCallback((message: string) => {
    setStatusBannerMessage(message);
  }, []);

  const clearStatusBanner = useCallback(() => {
    setStatusBannerMessage(null);
  }, []);

  const surfaceAsyncError = useCallback((err: unknown) => {
    setFatalError(() => {
      throw err instanceof Error ? err : new Error(String(err));
    });
  }, []);

  const refreshProviderStatus = useCallback(async () => {
    const status = await fetchVoiceProviderStatus();
    if (status) {
      setProviderStatus(status);
    }
  }, []);

  useEffect(() => {
    void refreshProviderStatus();
  }, [refreshProviderStatus]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setIsCloudReady(false);
        knownAttemptStatusesRef.current.clear();
        lastSyncedSessionUpdatedAtRef.current.clear();
      }
    });
    return () => unsub();
  }, []);

  // Bootstrap Firestore root + subscribe to live snapshots when authenticated
  useEffect(() => {
    if (!authReady || !authUser) return;

    let cancelled = false;
    let unsubscribeSnapshot: (() => void) | null = null;

    const uid = authUser.uid;
    const displayName = authUser.displayName ?? "";

    void (async () => {
      try {
        const localSeed = loadInitialData();
        await ensureUserRootAndDefaults(
          uid,
          displayName,
          localSeed.userProfile,
          localSeed.preferences,
          localSeed.isLocationSharingActive,
          localSeed.autoSos
        );
        if (cancelled) return;

        setIsCloudReady(true);
        unsubscribeSnapshot = subscribeUserSafetyData(uid, {
          onProfile: (profile) =>
            setPersisted((prev) => ({ ...prev, userProfile: profile })),
          onPreferences: (preferences, isLocationSharingActive) =>
            setPersisted((prev) => ({
              ...prev,
              preferences,
              isLocationSharingActive,
            })),
          onAutoSosSettings: (autoSos) =>
            setPersisted((prev) => ({ ...prev, autoSos })),
          onContacts: (contacts) =>
            setPersisted((prev) => ({ ...prev, contacts })),
          onJourneys: (activeJourney, pastJourneys) =>
            setPersisted((prev) => ({ ...prev, activeJourney, pastJourneys })),
          onPlaces: (savedPlaces) =>
            setPersisted((prev) => ({ ...prev, savedPlaces })),
          onSosEvents: (sosEvents) =>
            setPersisted((prev) => ({ ...prev, sosEvents })),
          onSosCallAttempts: (sosCallAttempts) => {
            const nextMap = new Map<string, CallAttemptStatus>();
            for (const att of sosCallAttempts) {
              nextMap.set(sanitizeFirestoreId(att.attemptId), att.status);
            }
            knownAttemptStatusesRef.current = nextMap;
            setPersisted((prev) => ({ ...prev, sosCallAttempts }));
          },
          onPlateCaptures: (plateCaptures) =>
            setPersisted((prev) => ({ ...prev, plateCaptures })),
        });
      } catch (err) {
        if (!cancelled) {
          surfaceAsyncError(err);
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubscribeSnapshot?.();
    };
  }, [authReady, authUser, surfaceAsyncError]);

  // Persist locally when signed out (and keep local cache in sync)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Ignore quota errors
    }
  }, [persisted]);

  // Sync dark mode class on <html> and mobile status-bar theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (persisted.preferences.darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        "content",
        persisted.preferences.darkMode ? "#160812" : "#3A112F"
      );
    }
  }, [persisted.preferences.darkMode]);

  // Live 1-second timer for active Smart Journey countdown
  useEffect(() => {
    if (!persisted.activeJourney) return;
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [persisted.activeJourney]);

  // Cleanup siren audio/torch and sensor detector on unmount
  useEffect(() => {
    return () => {
      sirenEngine.stop();
      detectorRef.current?.stop();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setIsSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      showBanner(
        `Signed in as ${cred.user.displayName || cred.user.email || "Google user"}. Cloud sync active.`
      );
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (code === "auth/popup-closed-by-user") {
        showBanner("Google sign-in cancelled.");
      } else if (code === "auth/popup-blocked") {
        showBanner(
          "Sign-in popup was blocked. Allow popups for this site or open the preview in a new tab."
        );
      } else if (code === "auth/unauthorized-domain") {
        showBanner(
          "This preview domain is not authorized in Firebase Auth yet. Open the main app URL or add this host in Firebase Console."
        );
      } else {
        showBanner(
          code
            ? `Unable to sign in with Google (${code}).`
            : "Unable to sign in with Google right now."
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  }, [showBanner]);

  const signOutUser = useCallback(async () => {
    try {
      await signOut(auth);
      setIsCloudReady(false);
      showBanner("Signed out. Switched to local browser storage.");
    } catch {
      showBanner("Unable to sign out right now.");
    }
  }, [showBanner]);

  const computedActiveJourney = useMemo<SmartJourney | null>(() => {
    const journey = persisted.activeJourney;
    if (!journey) return null;
    const endMillis = journey.startTimeMillis + journey.durationMinutes * 60_000;
    const remaining = Math.max(0, Math.floor((endMillis - nowTick) / 1000));
    return {
      ...journey,
      remainingSeconds: remaining,
    };
  }, [persisted.activeJourney, nowTick]);

  const activeSosEvent = useMemo(
    () => persisted.sosEvents.find((e) => e.isActive) ?? null,
    [persisted.sosEvents]
  );

  const orderedContacts = useMemo<EmergencyContact[]>(() => {
    const order = persisted.autoSos.contactPriorityOrder;
    const byId = new Map(persisted.contacts.map((c) => [c.id, c]));
    const placed = new Set<string>();
    const result: EmergencyContact[] = [];
    for (const id of order) {
      const contact = byId.get(id);
      if (contact && !placed.has(id)) {
        result.push(contact);
        placed.add(id);
      }
    }
    const remaining = persisted.contacts
      .filter((c) => !placed.has(c.id))
      .sort((a, b) => {
        if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
        return a.createdAt - b.createdAt;
      });
    return [...result, ...remaining];
  }, [persisted.contacts, persisted.autoSos.contactPriorityOrder]);

  const resolvedSosTarget = useMemo<ResolvedSosTarget>(
    () => resolveSosTarget(persisted.preferences, persisted.contacts),
    [persisted.preferences, persisted.contacts]
  );

  const applySessionSnapshot = useCallback(
    (snapshot: ServerSessionSnapshotDto, uid: string | null, cloudReady: boolean) => {
      const mappedAttempts = mapServerAttempts(snapshot);
      const isResolved = snapshot.status === "RESOLVED";

      setPersisted((prev) => ({
        ...prev,
        sosEvents: prev.sosEvents.map((ev) => {
          const evDocId = ev.docId || ev.id;
          if (evDocId !== snapshot.eventDocId) return ev;
          return {
            ...ev,
            isActive: isResolved ? false : ev.isActive,
            liveShareToken: snapshot.liveShareToken || ev.liveShareToken || "",
            callStatus: snapshot.callStatus,
            answeredByName: snapshot.answeredByName,
            answeredByPhone: snapshot.answeredByPhone,
            acknowledgementStatus: snapshot.acknowledgementStatus,
            acknowledgedByName: snapshot.acknowledgedByName,
            acknowledgedAtMillis: snapshot.acknowledgedAtMillis,
            acknowledgementNote: snapshot.acknowledgementNote,
            providerSummary: snapshot.providerSummary,
            locationSharingStatus: snapshot.locationSharingStatus,
            locationUpdatedAtMillis:
              snapshot.locationUpdatedAtMillis || ev.locationUpdatedAtMillis,
            locationLabel: snapshot.locationLabel || ev.locationLabel,
            latitude:
              snapshot.latitude !== null ? snapshot.latitude : ev.latitude,
            longitude:
              snapshot.longitude !== null ? snapshot.longitude : ev.longitude,
            resolvedAtMillis:
              snapshot.resolvedAtMillis || ev.resolvedAtMillis || 0,
          };
        }),
        sosCallAttempts: [
          ...prev.sosCallAttempts.filter(
            (a) => a.eventDocId !== snapshot.eventDocId
          ),
          ...mappedAttempts,
        ],
      }));

      if (uid && cloudReady) {
        const prevUpdated = lastSyncedSessionUpdatedAtRef.current.get(
          snapshot.eventDocId
        );
        if (prevUpdated !== snapshot.updatedAtMillis) {
          lastSyncedSessionUpdatedAtRef.current.set(
            snapshot.eventDocId,
            snapshot.updatedAtMillis
          );
          void syncSosEventDispatchRemote(uid, snapshot.eventDocId, {
            liveShareToken: snapshot.liveShareToken || "",
            callStatus: snapshot.callStatus,
            answeredByName: snapshot.answeredByName || "",
            answeredByPhone: snapshot.answeredByPhone || "",
            acknowledgementStatus: snapshot.acknowledgementStatus,
            acknowledgedByName: snapshot.acknowledgedByName || "",
            acknowledgedAtMillis: snapshot.acknowledgedAtMillis || 0,
            acknowledgementNote: snapshot.acknowledgementNote || "",
            providerSummary: snapshot.providerSummary || "",
            locationSharingStatus: snapshot.locationSharingStatus,
          });
          if (mappedAttempts.length > 0) {
            void upsertSosCallAttemptsRemote(
              uid,
              mappedAttempts,
              knownAttemptStatusesRef.current
            );
          }
        }
      }
    },
    []
  );

  applySessionSnapshotRef.current = applySessionSnapshot;

  const refreshDeviceLocation = useCallback(
    (silent = false) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        if (!silent) {
          showBanner("Browser GPS geolocation is unavailable in this environment.");
        }
        return;
      }

      setIsFetchingLocation(true);
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          let addressLabel = `GPS ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
          try {
            const resp = await fetch(
              `/api/reverse-geocode?lat=${latitude}&lng=${longitude}`
            );
            if (resp.ok) {
              const data = (await resp.json()) as { addressLabel?: string };
              if (data.addressLabel) {
                addressLabel = data.addressLabel;
              }
            }
          } catch {
            // Keep clean coordinate fallback
          }

          setDeviceLocation({
            latitude,
            longitude,
            addressLabel,
            updatedAtMillis: Date.now(),
          });
          setIsFetchingLocation(false);
          if (!silent) {
            showBanner(`GPS updated: ${addressLabel}`);
          }
        },
        (error) => {
          setIsFetchingLocation(false);
          if (!silent) {
            const msg =
              error.code === error.PERMISSION_DENIED
                ? "Location permission denied. Allow browser location access for live GPS coordinates."
                : "Unable to read GPS signal right now.";
            showBanner(msg);
          }
        },
        { enableHighAccuracy: true, timeout: 9000, maximumAge: 30_000 }
      );
    },
    [showBanner]
  );

  const toggleLocationSharing = useCallback(() => {
    const next = !persisted.isLocationSharingActive;
    triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
    setPersisted((prev) => ({ ...prev, isLocationSharingActive: next }));
    showBanner(
      next
        ? "Live location sharing armed for your trusted contacts."
        : "Live location sharing paused."
    );
    if (authUser && isCloudReady) {
      void savePreferencesRemote(
        authUser.uid,
        persisted.preferences,
        next
      ).catch(surfaceAsyncError);
    }
  }, [
    authUser,
    isCloudReady,
    persisted.isLocationSharingActive,
    persisted.preferences,
    showBanner,
    surfaceAsyncError,
  ]);

  // AutoSOS Settings & Priority
  const updateAutoSosSettings = useCallback(
    (updater: (prev: AutoSosSettings) => AutoSosSettings) => {
      const updated = updater(persisted.autoSos);
      setPersisted((prev) => ({ ...prev, autoSos: updated }));
      if (authUser && isCloudReady) {
        void saveAutoSosSettingsRemote(authUser.uid, updated).catch(
          surfaceAsyncError
        );
      }
    },
    [authUser, isCloudReady, persisted.autoSos, surfaceAsyncError]
  );

  const toggleAutoSosEnabled = useCallback(
    async (next: boolean) => {
      if (!next) {
        updateAutoSosSettings((prev) => ({ ...prev, enabled: false }));
        setPendingDetection(null);
        showBanner("Automatic fall/impact detection disabled.");
        return;
      }

      const permission = await requestMotionSensorPermission();
      if (permission === "denied") {
        setSensorStatus("PERMISSION_DENIED");
        showBanner(
          "Motion sensor permission was denied. Allow motion and orientation access in browser settings to enable AutoSOS."
        );
        return;
      }

      updateAutoSosSettings((prev) => ({ ...prev, enabled: true }));
      if (permission === "unsupported") {
        setSensorStatus("UNSUPPORTED");
        showBanner(
          "AutoSOS saved as enabled. This browser does not expose motion sensors; use a phone browser or the Android companion service."
        );
      } else {
        showBanner(
          "AutoSOS monitoring active while Suraksh stays open on screen."
        );
      }
    },
    [updateAutoSosSettings, showBanner]
  );

  const moveContactPriority = useCallback(
    (contactId: string, direction: "up" | "down") => {
      const ids = orderedContacts.map((c) => c.id);
      const idx = ids.indexOf(contactId);
      if (idx === -1) return;
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= ids.length) return;
      const nextIds = [...ids];
      const temp = nextIds[idx];
      nextIds[idx] = nextIds[swapIdx];
      nextIds[swapIdx] = temp;
      triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
      updateAutoSosSettings((prev) => ({
        ...prev,
        contactPriorityOrder: nextIds.slice(0, 20),
      }));
    },
    [
      orderedContacts,
      persisted.preferences.hapticFeedbackEnabled,
      updateAutoSosSettings,
    ]
  );

  const activateAutoSosEmergency = useCallback(
    async (result: FallDetectionResult | null, isTest: boolean) => {
      if (dispatchInFlightRef.current) return;
      dispatchInFlightRef.current = true;
      setIsDispatchingAutoSos(true);

      try {
        if (!persisted.preferences.silentSosMode) {
          triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "sos");
        }

        const now = Date.now();
        const fallbackLoc = [
          persisted.userProfile.neighborhood,
          persisted.userProfile.city,
        ]
          .filter((s) => s.trim().length > 0)
          .join(", ");
        const locationLabel =
          deviceLocation?.addressLabel || fallbackLoc || "GPS unavailable";

        const detectionType: AutoSosDetectionType = isTest
          ? "TEST_AUTOSOS"
          : result?.detectionType ?? "POSSIBLE_FALL_IMPACT";

        const shouldCall = !isTest && persisted.autoSos.aiCallingEnabled;
        const shouldSms = !isTest && persisted.autoSos.sendSmsLink;
        const initialCallStatus: AutoSosCallStatus = isTest
          ? "TEST_ONLY"
          : shouldCall
          ? "PENDING"
          : "NOT_APPLICABLE";

        const randomCode = Math.floor(1000 + Math.random() * 9000);
        const docId = sanitizeFirestoreId(generateId());
        const alertCode = isTest ? `TEST-${randomCode}` : `SOS-${randomCode}`;

        const contactNames = orderedContacts
          .slice(0, 5)
          .map((c) => `${c.name} (${c.relation})`)
          .join(", ");
        const summary = isTest
          ? `Test AutoSOS · No phone call or SMS placed${
              contactNames ? ` · Queue: ${contactNames}` : ""
            }`
          : orderedContacts.length === 0
          ? "AutoSOS · No emergency contacts saved"
          : `AutoSOS · Priority contacts: ${contactNames}`;

        const event: SosAlertEvent = {
          id: alertCode,
          docId,
          triggeredAtMillis: now,
          locationLabel,
          latitude: deviceLocation?.latitude ?? null,
          longitude: deviceLocation?.longitude ?? null,
          notifiedContactsSummary: summary,
          isActive: true,
          detectionType,
          isTest,
          confidenceScore: result?.confidenceScore ?? 0,
          callStatus: initialCallStatus,
          answeredByName: "",
          answeredByPhone: "",
          acknowledgementStatus: "NONE",
          acknowledgedByName: "",
          acknowledgedAtMillis: 0,
          acknowledgementNote: "",
          locationSharingStatus: authUser ? "ACTIVE" : "UNAVAILABLE",
          locationUpdatedAtMillis: now,
          liveShareToken: "",
          resolvedAtMillis: 0,
          providerSummary: isTest
            ? "Test mode — no outbound phone call or SMS placed."
            : shouldCall
            ? "Contacting Suraksh backend..."
            : "Automatic AI calling is disabled.",
        };

        const previousActive = persisted.sosEvents.filter((e) => e.isActive);
        lastLocationPushMsRef.current = 0;

        setPersisted((prev) => ({
          ...prev,
          isLocationSharingActive: true,
          sosEvents: [
            event,
            ...prev.sosEvents.map((e) =>
              e.isActive
                ? {
                    ...e,
                    isActive: false,
                    locationSharingStatus: "STOPPED" as const,
                    resolvedAtMillis: now,
                  }
                : e
            ),
          ],
        }));

        refreshDeviceLocation(true);

        if (authUser && isCloudReady) {
          await recordSosEventRemote(authUser.uid, event, docId, previousActive);
          void savePreferencesRemote(
            authUser.uid,
            persisted.preferences,
            true
          ).catch(surfaceAsyncError);
        }

        if (authUser && previousActive.length > 0) {
          for (const prev of previousActive) {
            void resolveAutoSosBackend(prev.docId || prev.id);
          }
        }

        const resp = await triggerAutoSosBackend({
          eventDocId: docId,
          alertCode,
          detectionType,
          isTest,
          confidenceScore: result?.confidenceScore ?? 0,
          aiCallingEnabled: shouldCall,
          sendSmsLink: shouldSms,
          userProfile: persisted.userProfile,
          location: {
            latitude: deviceLocation?.latitude ?? null,
            longitude: deviceLocation?.longitude ?? null,
            addressLabel: locationLabel,
          },
          contacts: orderedContacts,
        });

        if (resp.ok) {
          applySessionSnapshot(resp.data, authUser?.uid ?? null, isCloudReady);
          if (resp.data.callStatus === "TEST_ONLY") {
            showBanner(
              "Test AutoSOS logged. No phone call or SMS was placed. Live-location link ready to inspect."
            );
          } else if (resp.data.callStatus === "UNCONFIGURED") {
            showBanner(
              "AutoSOS alert activated, but the voice provider is not configured. No phone call was placed."
            );
          } else if (
            resp.data.callStatus === "INITIATING" ||
            resp.data.callStatus === "RINGING" ||
            resp.data.callStatus === "PENDING"
          ) {
            showBanner(
              resp.data.providerSummary ||
                "AutoSOS activated — initiating AI voice call to your priority contact."
            );
          } else if (resp.data.callStatus === "FAILED") {
            showBanner(
              resp.data.providerSummary ||
                "AutoSOS activated, but outbound calling failed. Please dial your contact directly."
            );
          } else if (resp.data.callStatus === "NOT_APPLICABLE") {
            showBanner(
              "AutoSOS alert activated with live-location sharing. Automatic AI calling is off."
            );
          } else {
            showBanner(resp.data.providerSummary || "AutoSOS alert activated.");
          }
        } else {
          const fallbackStatus: AutoSosCallStatus = isTest
            ? "TEST_ONLY"
            : shouldCall
            ? authUser
              ? "FAILED"
              : "UNCONFIGURED"
            : "NOT_APPLICABLE";
          setPersisted((prev) => ({
            ...prev,
            sosEvents: prev.sosEvents.map((e) =>
              (e.docId || e.id) === docId
                ? {
                    ...e,
                    callStatus: fallbackStatus,
                    locationSharingStatus: "UNAVAILABLE",
                    providerSummary: resp.error,
                  }
                : e
            ),
          }));
          if (authUser && isCloudReady) {
            void syncSosEventDispatchRemote(authUser.uid, docId, {
              liveShareToken: "",
              callStatus: fallbackStatus,
              answeredByName: "",
              answeredByPhone: "",
              acknowledgementStatus: "NONE",
              acknowledgedByName: "",
              acknowledgedAtMillis: 0,
              acknowledgementNote: "",
              providerSummary: resp.error,
              locationSharingStatus: "UNAVAILABLE",
            });
          }
          showBanner(resp.error);
        }
      } catch (err) {
        surfaceAsyncError(err);
      } finally {
        dispatchInFlightRef.current = false;
        setIsDispatchingAutoSos(false);
      }
    },
    [
      applySessionSnapshot,
      authUser,
      deviceLocation,
      isCloudReady,
      orderedContacts,
      persisted.autoSos.aiCallingEnabled,
      persisted.autoSos.sendSmsLink,
      persisted.preferences,
      persisted.sosEvents,
      persisted.userProfile,
      refreshDeviceLocation,
      showBanner,
      surfaceAsyncError,
    ]
  );

  activateAutoSosRef.current = activateAutoSosEmergency;

  const handleFallDetected = useCallback(
    (result: FallDetectionResult) => {
      if (activeSosEvent || pendingDetection || dispatchInFlightRef.current) {
        return;
      }
      const isTest = result.isSyntheticTest || persisted.autoSos.testMode;
      if (persisted.autoSos.immediateCallingMode) {
        void activateAutoSosEmergency(result, isTest);
        return;
      }
      if (!persisted.preferences.silentSosMode) {
        triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "sos");
      }
      setPendingDetection({
        result,
        isTest,
        remainingSeconds: Math.max(5, persisted.autoSos.cancellationSeconds),
      });
    },
    [
      activateAutoSosEmergency,
      activeSosEvent,
      pendingDetection,
      persisted.autoSos.cancellationSeconds,
      persisted.autoSos.immediateCallingMode,
      persisted.autoSos.testMode,
      persisted.preferences.hapticFeedbackEnabled,
      persisted.preferences.silentSosMode,
    ]
  );

  handleFallDetectedRef.current = handleFallDetected;

  // Manage FallImpactDetector lifecycle
  useEffect(() => {
    if (!persisted.autoSos.enabled) {
      if (detectorRef.current) {
        detectorRef.current.stop();
        detectorRef.current = null;
      } else {
        setSensorStatus((prev) =>
          prev === "PERMISSION_DENIED" ? prev : "DISABLED"
        );
      }
      return;
    }

    const detector = new FallImpactDetector(
      {
        onDetected: (result) => handleFallDetectedRef.current(result),
        onStatusChange: (status) => setSensorStatus(status),
      },
      persisted.autoSos.sensitivity
    );
    detectorRef.current = detector;
    void detector.setKeepScreenAwake(persisted.autoSos.keepScreenAwake);
    detector.start();

    return () => {
      detector.stop();
      if (detectorRef.current === detector) {
        detectorRef.current = null;
      }
    };
    // Sensitivity and wakeLock are updated live via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persisted.autoSos.enabled]);

  useEffect(() => {
    detectorRef.current?.setSensitivity(persisted.autoSos.sensitivity);
  }, [persisted.autoSos.sensitivity]);

  useEffect(() => {
    void detectorRef.current?.setKeepScreenAwake(persisted.autoSos.keepScreenAwake);
  }, [persisted.autoSos.keepScreenAwake]);

  // Countdown timer when optional cancellation window is active
  useEffect(() => {
    if (!pendingDetection) return;
    const timer = window.setTimeout(() => {
      if (pendingDetection.remainingSeconds <= 1) {
        const snapshot = pendingDetection;
        setPendingDetection(null);
        void activateAutoSosRef.current(snapshot.result, snapshot.isTest);
      } else {
        setPendingDetection((prev) =>
          prev
            ? { ...prev, remainingSeconds: prev.remainingSeconds - 1 }
            : null
        );
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [pendingDetection]);

  const cancelPendingAutoSos = useCallback(() => {
    setPendingDetection(null);
    triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
    showBanner("AutoSOS alert cancelled.");
  }, [persisted.preferences.hapticFeedbackEnabled, showBanner]);

  const confirmPendingAutoSosNow = useCallback(() => {
    if (!pendingDetection) return;
    const snapshot = pendingDetection;
    setPendingDetection(null);
    void activateAutoSosEmergency(snapshot.result, snapshot.isTest);
  }, [activateAutoSosEmergency, pendingDetection]);

  const runAutoSosTest = useCallback(() => {
    if (activeSosEvent) {
      showBanner("Resolve the currently active SOS alert before running a test.");
      return;
    }
    const result = runSyntheticFallWaveformTest(persisted.autoSos.sensitivity);
    if (!result) {
      showBanner(
        "Synthetic drop waveform did not cross the selected sensitivity threshold."
      );
      return;
    }
    handleFallDetected(result);
  }, [
    activeSosEvent,
    handleFallDetected,
    persisted.autoSos.sensitivity,
    showBanner,
  ]);

  const triggerOneTapSos = useCallback((): ResolvedSosTarget => {
    const target = resolveSosTarget(persisted.preferences, persisted.contacts);
    triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "sos");

    const now = Date.now();
    const fallbackLoc = [
      persisted.userProfile.neighborhood,
      persisted.userProfile.city,
    ]
      .filter((s) => s.trim().length > 0)
      .join(", ");

    const locationLabel =
      deviceLocation?.addressLabel || fallbackLoc || "GPS unavailable";

    const prioritizedContacts = persisted.contacts.filter(
      (c) => c.isPrimary || c.autoShareLocation
    );
    const notifyList =
      prioritizedContacts.length > 0 ? prioritizedContacts : persisted.contacts;

    const summary =
      notifyList.length === 0
        ? `Calling ${target.fullLabel}`
        : `Calling ${target.shortLabel} · Contacts: ${notifyList
            .map((c) => `${c.name} (${c.relation})`)
            .join(", ")}`;

    const randomCode = Math.floor(1000 + Math.random() * 9000);
    const docId = sanitizeFirestoreId(generateId());
    const alertCode = `SOS-${randomCode}`;
    const event: SosAlertEvent = {
      id: alertCode,
      docId,
      triggeredAtMillis: now,
      locationLabel,
      latitude: deviceLocation?.latitude ?? null,
      longitude: deviceLocation?.longitude ?? null,
      notifiedContactsSummary: summary,
      isActive: true,
      detectionType: "MANUAL_SOS",
      isTest: false,
      confidenceScore: 0,
      callStatus: "NOT_APPLICABLE",
      answeredByName: "",
      answeredByPhone: "",
      acknowledgementStatus: "NONE",
      acknowledgedByName: "",
      acknowledgedAtMillis: 0,
      acknowledgementNote: "",
      locationSharingStatus: authUser ? "ACTIVE" : "UNAVAILABLE",
      locationUpdatedAtMillis: now,
      liveShareToken: "",
      resolvedAtMillis: 0,
      providerSummary: "Manual 1-tap SOS.",
    };

    const previousActive = persisted.sosEvents.filter((e) => e.isActive);
    lastLocationPushMsRef.current = 0;
    setPendingDetection(null);

    setPersisted((prev) => ({
      ...prev,
      isLocationSharingActive: true,
      sosEvents: [
        event,
        ...prev.sosEvents.map((e) =>
          e.isActive
            ? {
                ...e,
                isActive: false,
                locationSharingStatus: "STOPPED" as const,
                resolvedAtMillis: now,
              }
            : e
        ),
      ],
    }));

    if (authUser && isCloudReady) {
      const uid = authUser.uid;
      void (async () => {
        try {
          await recordSosEventRemote(uid, event, docId, previousActive);
          void savePreferencesRemote(uid, persisted.preferences, true).catch(
            surfaceAsyncError
          );
          for (const prev of previousActive) {
            void resolveAutoSosBackend(prev.docId || prev.id);
          }
          const resp = await triggerAutoSosBackend({
            eventDocId: docId,
            alertCode,
            detectionType: "MANUAL_SOS",
            isTest: false,
            confidenceScore: 0,
            aiCallingEnabled: false,
            sendSmsLink: false,
            userProfile: persisted.userProfile,
            location: {
              latitude: deviceLocation?.latitude ?? null,
              longitude: deviceLocation?.longitude ?? null,
              addressLabel: locationLabel,
            },
            contacts: orderedContacts,
          });
          if (resp.ok) {
            applySessionSnapshotRef.current(resp.data, uid, true);
          }
        } catch (err) {
          surfaceAsyncError(err);
        }
      })();
    }

    showBanner(`SOS triggered — calling ${target.fullLabel}`);
    return target;
  }, [
    authUser,
    isCloudReady,
    persisted.preferences,
    persisted.contacts,
    persisted.userProfile,
    persisted.sosEvents,
    orderedContacts,
    deviceLocation,
    showBanner,
    surfaceAsyncError,
  ]);

  const resolveActiveSos = useCallback(() => {
    triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
    const activeOnes = persisted.sosEvents.filter((e) => e.isActive);
    const now = Date.now();
    setPendingDetection(null);
    setPersisted((prev) => ({
      ...prev,
      isLocationSharingActive: false,
      sosEvents: prev.sosEvents.map((e) =>
        e.isActive
          ? {
              ...e,
              isActive: false,
              locationSharingStatus: "STOPPED",
              resolvedAtMillis: now,
            }
          : e
      ),
    }));
    if (authUser && isCloudReady) {
      if (activeOnes.length > 0) {
        void resolveSosEventsRemote(authUser.uid, activeOnes).catch(
          surfaceAsyncError
        );
      }
      void savePreferencesRemote(authUser.uid, persisted.preferences, false).catch(
        surfaceAsyncError
      );
    }
    if (authUser) {
      for (const ev of activeOnes) {
        void resolveAutoSosBackend(ev.docId || ev.id);
      }
    }
    showBanner("SOS alert marked resolved. Live location sharing stopped.");
  }, [
    authUser,
    isCloudReady,
    persisted.preferences,
    persisted.sosEvents,
    showBanner,
    surfaceAsyncError,
  ]);

  // Periodic live GPS watch & push while an SOS is active
  const activeEventDocId = activeSosEvent?.docId || activeSosEvent?.id || null;
  const activeLocationSharing =
    activeSosEvent?.isActive && activeSosEvent.locationSharingStatus === "ACTIVE";

  useEffect(() => {
    if (!activeEventDocId || !activeLocationSharing) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) return;

    let cancelled = false;
    const uid = authUser?.uid ?? null;
    const cloud = isCloudReady;

    const watchId = navigator.geolocation.watchPosition(
      async (position) => {
        const now = Date.now();
        if (now - lastLocationPushMsRef.current < LIVE_GPS_PUSH_INTERVAL_MS) {
          return;
        }
        lastLocationPushMsRef.current = now;

        const { latitude, longitude, accuracy } = position.coords;
        let addressLabel = `GPS ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        try {
          const resp = await fetch(
            `/api/reverse-geocode?lat=${latitude}&lng=${longitude}`
          );
          if (resp.ok) {
            const data = (await resp.json()) as { addressLabel?: string };
            if (data.addressLabel) {
              addressLabel = data.addressLabel;
            }
          }
        } catch {
          // Keep coordinate fallback
        }
        if (cancelled) return;

        setDeviceLocation({
          latitude,
          longitude,
          addressLabel,
          updatedAtMillis: now,
        });
        setPersisted((prev) => ({
          ...prev,
          sosEvents: prev.sosEvents.map((ev) =>
            (ev.docId || ev.id) === activeEventDocId
              ? {
                  ...ev,
                  locationLabel: addressLabel,
                  latitude,
                  longitude,
                  locationUpdatedAtMillis: now,
                }
              : ev
          ),
        }));

        if (uid) {
          void pushAutoSosLocation(activeEventDocId, {
            latitude,
            longitude,
            addressLabel,
            accuracyMeters: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
          });
        }
        if (uid && cloud) {
          void updateSosEventLocationRemote(uid, activeEventDocId, {
            locationLabel: addressLabel,
            latitude,
            longitude,
            locationUpdatedAtMillis: now,
            locationSharingStatus: "ACTIVE",
          });
        }
      },
      () => {
        // Ignore transient watchPosition errors during active SOS
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 10_000 }
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [activeEventDocId, activeLocationSharing, authUser, isCloudReady]);

  // Poll backend AutoSOS session status (call progress & acknowledgements)
  useEffect(() => {
    if (!activeEventDocId || !activeSosEvent?.isActive || !authUser) return;
    let cancelled = false;
    const uid = authUser.uid;
    const cloud = isCloudReady;

    const poll = async () => {
      const snapshot = await pollAutoSosSessionStatus(activeEventDocId);
      if (!cancelled && snapshot) {
        applySessionSnapshotRef.current(snapshot, uid, cloud);
      }
    };

    const intervalId = window.setInterval(() => {
      void poll();
    }, SESSION_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [activeEventDocId, activeSosEvent?.isActive, authUser, isCloudReady]);

  const toggleSiren = useCallback(() => {
    setIsSirenActive((prev) => {
      const next = !prev;
      if (next) {
        triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "sos");
        sirenEngine.start();
        showBanner("Loud deterrent siren & strobe active.");
      } else {
        sirenEngine.stop();
        triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
        showBanner("Siren & strobe stopped.");
      }
      return next;
    });
  }, [persisted.preferences.hapticFeedbackEnabled, showBanner]);

  const stopSiren = useCallback(
    (withBanner = true) => {
      sirenEngine.stop();
      setIsSirenActive(false);
      if (withBanner) {
        triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
        showBanner("Siren & strobe stopped.");
      }
    },
    [persisted.preferences.hapticFeedbackEnabled, showBanner]
  );

  // Contacts CRUD
  const addOrUpdateContact = useCallback(
    (
      existingId: string | null,
      name: string,
      relation: string,
      phone: string,
      isPrimary: boolean
    ) => {
      const cleanName = name.trim();
      const cleanPhone = phone.trim();
      if (!cleanName || !cleanPhone) return;

      triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
      const shouldMakePrimary = isPrimary || persisted.contacts.length === 0;
      const targetId = sanitizeFirestoreId(existingId ?? generateId());
      const existing = persisted.contacts.find((c) => c.id === targetId);
      const newContact: EmergencyContact = {
        id: targetId,
        name: cleanName,
        relation: relation.trim() || "Trusted Contact",
        phone: cleanPhone,
        isPrimary: shouldMakePrimary,
        autoShareLocation: existing?.autoShareLocation ?? true,
        createdAt: existing?.createdAt ?? Date.now(),
      };

      const prevContacts = persisted.contacts;
      setPersisted((prev) => {
        let nextContacts = existingId
          ? prev.contacts.map((c) => (c.id === targetId ? newContact : c))
          : [...prev.contacts, newContact];

        if (shouldMakePrimary) {
          nextContacts = nextContacts.map((c) => ({
            ...c,
            isPrimary: c.id === targetId,
          }));
        }

        nextContacts.sort((a, b) => {
          if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
          return a.createdAt - b.createdAt;
        });

        return { ...prev, contacts: nextContacts };
      });

      if (authUser && isCloudReady) {
        void upsertContactRemote(
          authUser.uid,
          newContact,
          !existingId,
          prevContacts
        ).catch(surfaceAsyncError);
      }

      showBanner(
        existingId ? "Contact updated." : `${cleanName} added to trusted contacts.`
      );
    },
    [
      authUser,
      isCloudReady,
      persisted.contacts,
      persisted.preferences.hapticFeedbackEnabled,
      showBanner,
      surfaceAsyncError,
    ]
  );

  const removeContact = useCallback(
    (contactId: string) => {
      const nextPrefs =
        persisted.preferences.sosTargetContactId === contactId
          ? {
              ...persisted.preferences,
              sosCallTarget: "PRIMARY_CONTACT" as SosCallTarget,
              sosTargetContactId: null,
            }
          : persisted.preferences;

      const orderChanged = persisted.autoSos.contactPriorityOrder.includes(contactId);
      const nextAutoSos = orderChanged
        ? {
            ...persisted.autoSos,
            contactPriorityOrder: persisted.autoSos.contactPriorityOrder.filter(
              (id) => id !== contactId
            ),
          }
        : persisted.autoSos;

      setPersisted((prev) => ({
        ...prev,
        contacts: prev.contacts.filter((c) => c.id !== contactId),
        preferences: nextPrefs,
        autoSos: nextAutoSos,
      }));

      if (authUser && isCloudReady) {
        void deleteContactRemote(authUser.uid, contactId).catch(
          surfaceAsyncError
        );
        if (persisted.preferences.sosTargetContactId === contactId) {
          void savePreferencesRemote(
            authUser.uid,
            nextPrefs,
            persisted.isLocationSharingActive
          ).catch(surfaceAsyncError);
        }
        if (orderChanged) {
          void saveAutoSosSettingsRemote(authUser.uid, nextAutoSos).catch(
            surfaceAsyncError
          );
        }
      }
      showBanner("Contact removed.");
    },
    [
      authUser,
      isCloudReady,
      persisted.autoSos,
      persisted.isLocationSharingActive,
      persisted.preferences,
      showBanner,
      surfaceAsyncError,
    ]
  );

  const toggleContactAutoShare = useCallback(
    (contactId: string) => {
      const current = persisted.contacts.find((c) => c.id === contactId);
      if (!current) return;
      const nextVal = !current.autoShareLocation;
      setPersisted((prev) => ({
        ...prev,
        contacts: prev.contacts.map((c) =>
          c.id === contactId ? { ...c, autoShareLocation: nextVal } : c
        ),
      }));
      if (authUser && isCloudReady) {
        void toggleContactAutoShareRemote(
          authUser.uid,
          contactId,
          nextVal
        ).catch(surfaceAsyncError);
      }
    },
    [authUser, isCloudReady, persisted.contacts, surfaceAsyncError]
  );

  const setPrimaryContact = useCallback(
    (contactId: string) => {
      triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
      const prevContacts = persisted.contacts;
      setPersisted((prev) => {
        const nextContacts = prev.contacts
          .map((c) => ({ ...c, isPrimary: c.id === contactId }))
          .sort((a, b) => {
            if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
            return a.createdAt - b.createdAt;
          });
        return { ...prev, contacts: nextContacts };
      });
      if (authUser && isCloudReady) {
        void setPrimaryContactRemote(
          authUser.uid,
          contactId,
          prevContacts
        ).catch(surfaceAsyncError);
      }
      showBanner("Primary SOS contact updated.");
    },
    [
      authUser,
      isCloudReady,
      persisted.contacts,
      persisted.preferences.hapticFeedbackEnabled,
      showBanner,
      surfaceAsyncError,
    ]
  );

  const setSosTargetPreference = useCallback(
    (target: SosCallTarget, contactId: string | null = null) => {
      triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
      const updatedPrefs: SafetyPreferences = {
        ...persisted.preferences,
        sosCallTarget: target,
        sosTargetContactId:
          target === "SPECIFIC_CONTACT"
            ? contactId ??
              persisted.preferences.sosTargetContactId ??
              persisted.contacts[0]?.id ??
              null
            : null,
      };
      const resolved = resolveSosTarget(updatedPrefs, persisted.contacts);
      setPersisted((prev) => ({ ...prev, preferences: updatedPrefs }));

      if (authUser && isCloudReady) {
        void savePreferencesRemote(
          authUser.uid,
          updatedPrefs,
          persisted.isLocationSharingActive
        ).catch(surfaceAsyncError);
      }
      showBanner(`1-tap SOS target set to ${resolved.fullLabel}.`);
    },
    [
      authUser,
      isCloudReady,
      persisted.contacts,
      persisted.isLocationSharingActive,
      persisted.preferences,
      showBanner,
      surfaceAsyncError,
    ]
  );

  // Smart Journey
  const startSmartJourney = useCallback(
    (
      origin: string,
      destination: string,
      transportMode: TransportMode,
      vehicleNumber: string,
      durationMinutes: number,
      checkInIntervalMinutes: number
    ) => {
      const cleanOrigin = origin.trim();
      const cleanDest = destination.trim();
      if (!cleanOrigin || !cleanDest) {
        showBanner("Please enter both starting point and destination.");
        return;
      }
      const now = Date.now();
      const journey: SmartJourney = {
        id: sanitizeFirestoreId(generateId()),
        origin: cleanOrigin,
        destination: cleanDest,
        transportMode,
        vehicleNumber: vehicleNumber.trim().toUpperCase(),
        durationMinutes,
        startTimeMillis: now,
        remainingSeconds: durationMinutes * 60,
        checkInIntervalMinutes,
        lastCheckInMillis: now,
        isActive: true,
      };
      triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
      setNowTick(now);
      setPrefilledJourneyDestination(null);

      const nextSharing = persisted.preferences.autoShareOnJourney
        ? true
        : persisted.isLocationSharingActive;

      setPersisted((prev) => ({
        ...prev,
        activeJourney: journey,
        isLocationSharingActive: nextSharing,
      }));

      if (authUser && isCloudReady) {
        void startJourneyRemote(authUser.uid, journey).catch(surfaceAsyncError);
        if (persisted.preferences.autoShareOnJourney) {
          void savePreferencesRemote(
            authUser.uid,
            persisted.preferences,
            true
          ).catch(surfaceAsyncError);
        }
      }
      showBanner(`Smart Journey active: ${cleanOrigin} → ${cleanDest}`);
    },
    [
      authUser,
      isCloudReady,
      persisted.isLocationSharingActive,
      persisted.preferences,
      showBanner,
      surfaceAsyncError,
    ]
  );

  const checkInJourneySafe = useCallback(() => {
    const active = persisted.activeJourney;
    if (!active) return;
    const now = Date.now();
    triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
    setPersisted((prev) => {
      if (!prev.activeJourney) return prev;
      return {
        ...prev,
        activeJourney: {
          ...prev.activeJourney,
          lastCheckInMillis: now,
        },
      };
    });
    if (authUser && isCloudReady) {
      void checkInJourneyRemote(authUser.uid, active.id, now).catch(
        surfaceAsyncError
      );
    }
    showBanner(`Checked in safely at ${formatTimeClock(now)}.`);
  }, [
    authUser,
    isCloudReady,
    persisted.activeJourney,
    persisted.preferences.hapticFeedbackEnabled,
    showBanner,
    surfaceAsyncError,
  ]);

  const completeSmartJourney = useCallback(() => {
    const active = persisted.activeJourney;
    if (!active) return;
    const completedAt = Date.now();
    triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
    const past: PastJourney = {
      id: active.id,
      origin: active.origin,
      destination: active.destination,
      mode: active.transportMode,
      vehicleNumber: active.vehicleNumber,
      durationMinutes: active.durationMinutes,
      completedAtMillis: completedAt,
    };
    setPersisted((prev) => ({
      ...prev,
      activeJourney: null,
      pastJourneys: [past, ...prev.pastJourneys],
    }));
    if (authUser && isCloudReady) {
      void completeJourneyRemote(authUser.uid, active.id, completedAt).catch(
        surfaceAsyncError
      );
    }
    showBanner("Journey completed and saved to your trip history.");
  }, [
    authUser,
    isCloudReady,
    persisted.activeJourney,
    persisted.preferences.hapticFeedbackEnabled,
    showBanner,
    surfaceAsyncError,
  ]);

  // Vehicle Plate Scanner
  const scanPlateFromFile = useCallback(
    async (file: File, routeSummary = "") => {
      setIsScanningPlate(true);
      try {
        const { dataUrl, mimeType } = await resizeImageFileToDataUrl(file);
        let plateNumber = "";
        let rawText = "";
        let serverNotice = "";

        try {
          const resp = await fetch("/api/scan-plate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageBase64: dataUrl, mimeType }),
          });
          const payload = (await resp.json()) as {
            plateNumber?: string;
            rawText?: string;
            error?: string;
          };
          if (resp.ok) {
            plateNumber = (payload.plateNumber ?? "").trim().toUpperCase();
            rawText = (payload.rawText ?? "").trim();
          } else {
            serverNotice = payload.error || "";
          }
        } catch {
          serverNotice =
            "Offline or scanner unavailable — you can enter the plate manually.";
        }

        const capture: PlateCapture = {
          id: sanitizeFirestoreId(generateId()),
          plateNumber,
          rawText,
          imageDataUrl: dataUrl,
          capturedAtMillis: Date.now(),
          journeySummary: routeSummary,
        };

        setPersisted((prev) => ({
          ...prev,
          plateCaptures: [capture, ...prev.plateCaptures].slice(0, 12),
        }));
        if (authUser && isCloudReady) {
          void savePlateCaptureRemote(authUser.uid, capture).catch(
            surfaceAsyncError
          );
        }
        triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
        setLatestScannedPlateNumber(plateNumber || null);
        if (plateNumber) {
          showBanner(
            `Detected plate ${plateNumber}. Ready to share or attach to trip.`
          );
        } else {
          showBanner(
            serverNotice ||
              "Photo saved! No plate auto-detected — type the plate number below to share."
          );
        }
      } catch {
        showBanner("Could not load selected image. Please try another photo.");
      } finally {
        setIsScanningPlate(false);
      }
    },
    [
      authUser,
      isCloudReady,
      persisted.preferences.hapticFeedbackEnabled,
      showBanner,
      surfaceAsyncError,
    ]
  );

  const updatePlateCaptureNumber = useCallback(
    (captureId: string, plateNumber: string) => {
      const cleaned = plateNumber.trim().toUpperCase();
      setPersisted((prev) => ({
        ...prev,
        plateCaptures: prev.plateCaptures.map((c) =>
          c.id === captureId ? { ...c, plateNumber: cleaned } : c
        ),
      }));
      if (authUser && isCloudReady) {
        void updatePlateNumberRemote(authUser.uid, captureId, cleaned).catch(
          surfaceAsyncError
        );
      }
    },
    [authUser, isCloudReady, surfaceAsyncError]
  );

  const deletePlateCapture = useCallback(
    (captureId: string) => {
      setPersisted((prev) => ({
        ...prev,
        plateCaptures: prev.plateCaptures.filter((c) => c.id !== captureId),
      }));
      if (authUser && isCloudReady) {
        void deletePlateCaptureRemote(authUser.uid, captureId).catch(
          surfaceAsyncError
        );
      }
      showBanner("Vehicle capture deleted.");
    },
    [authUser, isCloudReady, showBanner, surfaceAsyncError]
  );

  // Safety Map Places
  const saveSafetyPlace = useCallback(
    (
      name: string,
      category: SafetyPlaceCategory,
      addressNote: string,
      useCurrentGps: boolean
    ) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const gps = useCurrentGps ? deviceLocation : null;
      const resolvedCategory = category === "ALL" ? "SAFE_ZONE" : category;
      const note =
        addressNote.trim() ||
        gps?.addressLabel ||
        "Saved personal safety marker";

      const place: SafetyPlace = {
        id: sanitizeFirestoreId(generateId()),
        name: cleanName,
        category: resolvedCategory,
        latitude: gps?.latitude ?? null,
        longitude: gps?.longitude ?? null,
        addressNote: note,
        isCaution: resolvedCategory === "CAUTION",
        createdAt: Date.now(),
      };

      triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
      setPersisted((prev) => ({
        ...prev,
        savedPlaces: [place, ...prev.savedPlaces],
      }));
      if (authUser && isCloudReady) {
        void saveSafetyPlaceRemote(authUser.uid, place).catch(
          surfaceAsyncError
        );
      }
      setSelectedPlaceId(place.id);
      showBanner(`Saved '${cleanName}' to your Safety Map.`);
    },
    [
      authUser,
      isCloudReady,
      deviceLocation,
      persisted.preferences.hapticFeedbackEnabled,
      showBanner,
      surfaceAsyncError,
    ]
  );

  const deleteSafetyPlace = useCallback(
    (placeId: string) => {
      setPersisted((prev) => ({
        ...prev,
        savedPlaces: prev.savedPlaces.filter((p) => p.id !== placeId),
      }));
      if (authUser && isCloudReady) {
        void deleteSafetyPlaceRemote(authUser.uid, placeId).catch(
          surfaceAsyncError
        );
      }
      showBanner("Removed saved safety place.");
    },
    [authUser, isCloudReady, showBanner, surfaceAsyncError]
  );

  const prepareJourneyToPlace = useCallback(
    (place: SafetyPlace) => {
      setPrefilledJourneyDestination(place.name);
      showBanner(`Destination set to ${place.name}.`);
    },
    [showBanner]
  );

  // Profile & Preferences
  const updateProfile = useCallback(
    (profile: UserProfile) => {
      triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
      const cleaned: UserProfile = {
        name: profile.name.trim(),
        phone: profile.phone.trim(),
        city: profile.city.trim(),
        neighborhood: profile.neighborhood.trim(),
        bloodGroup: profile.bloodGroup.trim(),
        medicalNote: profile.medicalNote.trim(),
      };
      setPersisted((prev) => ({ ...prev, userProfile: cleaned }));
      if (authUser && isCloudReady) {
        void saveProfileRemote(authUser.uid, cleaned).catch(surfaceAsyncError);
      }
      showBanner(
        authUser && isCloudReady
          ? "Profile saved to Firestore."
          : "Profile saved locally."
      );
    },
    [
      authUser,
      isCloudReady,
      persisted.preferences.hapticFeedbackEnabled,
      showBanner,
      surfaceAsyncError,
    ]
  );

  const updatePreferences = useCallback(
    (updater: (prev: SafetyPreferences) => SafetyPreferences) => {
      const updated = updater(persisted.preferences);
      setPersisted((prev) => ({ ...prev, preferences: updated }));
      if (authUser && isCloudReady) {
        void savePreferencesRemote(
          authUser.uid,
          updated,
          persisted.isLocationSharingActive
        ).catch(surfaceAsyncError);
      }
    },
    [
      authUser,
      isCloudReady,
      persisted.isLocationSharingActive,
      persisted.preferences,
      surfaceAsyncError,
    ]
  );

  const clearAllAppData = useCallback(() => {
    stopSiren(false);
    localStorage.removeItem(STORAGE_KEY);
    setPersisted(DEFAULT_PERSISTED_DATA);
    setPendingDetection(null);
    knownAttemptStatusesRef.current.clear();
    lastSyncedSessionUpdatedAtRef.current.clear();
    setSelectedMapCategory("ALL");
    setSelectedPlaceId(null);
    setLatestScannedPlateNumber(null);
    setPrefilledJourneyDestination(null);
    if (authUser && isCloudReady) {
      void clearAllUserDataRemote(
        authUser.uid,
        DEFAULT_PROFILE,
        DEFAULT_PREFERENCES
      ).catch(surfaceAsyncError);
    }
    showBanner("All saved app data cleared.");
  }, [authUser, isCloudReady, stopSiren, showBanner, surfaceAsyncError]);

  return {
    authUser,
    authReady,
    isCloudReady,
    isSigningIn,
    signInWithGoogle,
    signOutUser,

    userProfile: persisted.userProfile,
    preferences: persisted.preferences,
    autoSos: persisted.autoSos,
    contacts: persisted.contacts,
    orderedContacts,
    isLocationSharingActive: persisted.isLocationSharingActive,
    deviceLocation,
    isFetchingLocation,
    activeJourney: computedActiveJourney,
    pastJourneys: persisted.pastJourneys,
    savedPlaces: persisted.savedPlaces,
    selectedMapCategory,
    selectedPlaceId,
    sosEvents: persisted.sosEvents,
    sosCallAttempts: persisted.sosCallAttempts,
    activeSosEvent,
    plateCaptures: persisted.plateCaptures,
    isSirenActive,
    isScanningPlate,
    latestScannedPlateNumber,
    prefilledJourneyDestination,
    statusBannerMessage,
    resolvedSosTarget,
    sensorStatus,
    providerStatus,
    pendingDetection,
    isDispatchingAutoSos,

    refreshDeviceLocation,
    refreshProviderStatus,
    toggleLocationSharing,
    triggerOneTapSos,
    resolveActiveSos,
    updateAutoSosSettings,
    toggleAutoSosEnabled,
    moveContactPriority,
    cancelPendingAutoSos,
    confirmPendingAutoSosNow,
    runAutoSosTest,
    toggleSiren,
    stopSiren,
    addOrUpdateContact,
    removeContact,
    toggleContactAutoShare,
    setPrimaryContact,
    setSosTargetPreference,
    startSmartJourney,
    checkInJourneySafe,
    completeSmartJourney,
    scanPlateFromFile,
    updatePlateCaptureNumber,
    deletePlateCapture,
    setSelectedMapCategory,
    setSelectedPlaceId,
    saveSafetyPlace,
    deleteSafetyPlace,
    prepareJourneyToPlace,
    clearPrefilledDestination: () => setPrefilledJourneyDestination(null),
    clearLatestScannedPlate: () => setLatestScannedPlateNumber(null),
    updateProfile,
    updatePreferences,
    clearAllAppData,
    showBanner,
    clearStatusBanner,
  };
}
