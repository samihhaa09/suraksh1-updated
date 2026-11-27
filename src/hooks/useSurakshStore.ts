import { useCallback, useEffect, useMemo, useState } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth, googleProvider } from "../firebase";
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
  savePlateCaptureRemote,
  savePreferencesRemote,
  saveProfileRemote,
  saveSafetyPlaceRemote,
  setPrimaryContactRemote,
  startJourneyRemote,
  subscribeUserSafetyData,
  toggleContactAutoShareRemote,
  updatePlateNumberRemote,
  upsertContactRemote,
} from "../services/firestoreSync";
import {
  type DeviceLocation,
  type EmergencyContact,
  type PastJourney,
  type PlateCapture,
  type ResolvedSosTarget,
  type SafetyPlace,
  type SafetyPlaceCategory,
  type SafetyPreferences,
  type SmartJourney,
  type SosAlertEvent,
  type SosCallTarget,
  type TransportMode,
  type UserProfile,
  resolveSosTarget,
} from "../types/suraksh";
import {
  formatTimeClock,
  resizeImageFileToDataUrl,
} from "../utils/safetyActions";
import { sirenEngine, triggerHapticCue } from "../utils/sirenStrobe";

const STORAGE_KEY = "suraksh_web_state_v1";

interface PersistedSurakshData {
  userProfile: UserProfile;
  preferences: SafetyPreferences;
  contacts: EmergencyContact[];
  isLocationSharingActive: boolean;
  activeJourney: SmartJourney | null;
  pastJourneys: PastJourney[];
  savedPlaces: SafetyPlace[];
  sosEvents: SosAlertEvent[];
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
  contacts: [],
  isLocationSharingActive: false,
  activeJourney: null,
  pastJourneys: [],
  savedPlaces: [],
  sosEvents: [],
  plateCaptures: [],
};

function loadInitialData(): PersistedSurakshData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PERSISTED_DATA;
    const parsed = JSON.parse(raw) as Partial<PersistedSurakshData>;
    return {
      userProfile: { ...DEFAULT_PROFILE, ...(parsed.userProfile ?? {}) },
      preferences: { ...DEFAULT_PREFERENCES, ...(parsed.preferences ?? {}) },
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
      isLocationSharingActive: Boolean(parsed.isLocationSharingActive),
      activeJourney: parsed.activeJourney ?? null,
      pastJourneys: Array.isArray(parsed.pastJourneys) ? parsed.pastJourneys : [],
      savedPlaces: Array.isArray(parsed.savedPlaces) ? parsed.savedPlaces : [],
      sosEvents: Array.isArray(parsed.sosEvents) ? parsed.sosEvents : [],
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

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setIsCloudReady(false);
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
          localSeed.isLocationSharingActive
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
          onContacts: (contacts) =>
            setPersisted((prev) => ({ ...prev, contacts })),
          onJourneys: (activeJourney, pastJourneys) =>
            setPersisted((prev) => ({ ...prev, activeJourney, pastJourneys })),
          onPlaces: (savedPlaces) =>
            setPersisted((prev) => ({ ...prev, savedPlaces })),
          onSosEvents: (sosEvents) =>
            setPersisted((prev) => ({ ...prev, sosEvents })),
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

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (persisted.preferences.darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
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

  // Cleanup siren audio/torch on unmount
  useEffect(() => {
    return () => {
      sirenEngine.stop();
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

  const resolvedSosTarget = useMemo<ResolvedSosTarget>(
    () => resolveSosTarget(persisted.preferences, persisted.contacts),
    [persisted.preferences, persisted.contacts]
  );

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

  const triggerOneTapSos = useCallback((): ResolvedSosTarget => {
    const target = resolveSosTarget(persisted.preferences, persisted.contacts);
    triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "sos");

    const fallbackLoc = [persisted.userProfile.neighborhood, persisted.userProfile.city]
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
    const event: SosAlertEvent = {
      id: `SOS-${randomCode}`,
      docId,
      triggeredAtMillis: Date.now(),
      locationLabel,
      latitude: deviceLocation?.latitude ?? null,
      longitude: deviceLocation?.longitude ?? null,
      notifiedContactsSummary: summary,
      isActive: true,
    };

    const previousActive = persisted.sosEvents.filter((e) => e.isActive);

    setPersisted((prev) => ({
      ...prev,
      isLocationSharingActive: true,
      sosEvents: [
        event,
        ...prev.sosEvents.map((e) => ({ ...e, isActive: false })),
      ],
    }));

    if (authUser && isCloudReady) {
      void recordSosEventRemote(
        authUser.uid,
        event,
        docId,
        previousActive
      ).catch(surfaceAsyncError);
      void savePreferencesRemote(
        authUser.uid,
        persisted.preferences,
        true
      ).catch(surfaceAsyncError);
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
    deviceLocation,
    showBanner,
    surfaceAsyncError,
  ]);

  const resolveActiveSos = useCallback(() => {
    triggerHapticCue(persisted.preferences.hapticFeedbackEnabled, "soft");
    const activeOnes = persisted.sosEvents.filter((e) => e.isActive);
    setPersisted((prev) => ({
      ...prev,
      sosEvents: prev.sosEvents.map((e) => ({ ...e, isActive: false })),
    }));
    if (authUser && isCloudReady && activeOnes.length > 0) {
      void resolveSosEventsRemote(authUser.uid, activeOnes).catch(
        surfaceAsyncError
      );
    }
    showBanner("SOS alert marked resolved.");
  }, [
    authUser,
    isCloudReady,
    persisted.preferences.hapticFeedbackEnabled,
    persisted.sosEvents,
    showBanner,
    surfaceAsyncError,
  ]);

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

      setPersisted((prev) => ({
        ...prev,
        contacts: prev.contacts.filter((c) => c.id !== contactId),
        preferences: nextPrefs,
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
      }
      showBanner("Contact removed.");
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
    contacts: persisted.contacts,
    isLocationSharingActive: persisted.isLocationSharingActive,
    deviceLocation,
    isFetchingLocation,
    activeJourney: computedActiveJourney,
    pastJourneys: persisted.pastJourneys,
    savedPlaces: persisted.savedPlaces,
    selectedMapCategory,
    selectedPlaceId,
    sosEvents: persisted.sosEvents,
    activeSosEvent,
    plateCaptures: persisted.plateCaptures,
    isSirenActive,
    isScanningPlate,
    latestScannedPlateNumber,
    prefilledJourneyDestination,
    statusBannerMessage,
    resolvedSosTarget,

    refreshDeviceLocation,
    toggleLocationSharing,
    triggerOneTapSos,
    resolveActiveSos,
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
