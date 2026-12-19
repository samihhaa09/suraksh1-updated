import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import {
  DEFAULT_AUTOSOS_SETTINGS,
  TERMINAL_CALL_ATTEMPT_STATUSES,
  type AutoSosAcknowledgementStatus,
  type AutoSosCallStatus,
  type AutoSosDetectionType,
  type AutoSosSensitivity,
  type AutoSosSettings,
  type CallAttemptStatus,
  type EmergencyContact,
  type LocationSharingStatus,
  type PastJourney,
  type PlateCapture,
  type SafetyPlace,
  type SafetyPlaceCategory,
  type SafetyPreferences,
  type SmartJourney,
  type SosAlertEvent,
  type SosCallAttempt,
  type SosCallTarget,
  type TransportMode,
  type UserProfile,
} from "../types/suraksh";

function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

export async function ensureUserRootAndDefaults(
  uid: string,
  displayName: string,
  seedProfile: UserProfile,
  seedPrefs: SafetyPreferences,
  seedSharing: boolean,
  seedAutoSos: AutoSosSettings = DEFAULT_AUTOSOS_SETTINGS
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, "users", uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: clampStr(displayName || seedProfile.name || "Suraksh User", 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  const profilePath = `users/${uid}/private/profile`;
  const profileRef = doc(db, "users", uid, "private", "profile");
  try {
    const profSnap = await getDoc(profileRef);
    if (!profSnap.exists()) {
      await setDoc(profileRef, {
        ownerId: uid,
        name: clampStr(seedProfile.name || displayName || "", 120),
        phone: clampStr(seedProfile.phone || "", 32),
        city: clampStr(seedProfile.city || "", 80),
        neighborhood: clampStr(seedProfile.neighborhood || "", 120),
        bloodGroup: clampStr(seedProfile.bloodGroup || "", 16),
        medicalNote: clampStr(seedProfile.medicalNote || "", 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }

  const prefsPath = `users/${uid}/private/preferences`;
  const prefsRef = doc(db, "users", uid, "private", "preferences");
  try {
    const prefsSnap = await getDoc(prefsRef);
    if (!prefsSnap.exists()) {
      await setDoc(prefsRef, {
        ownerId: uid,
        hapticFeedbackEnabled: Boolean(seedPrefs.hapticFeedbackEnabled),
        silentSosMode: Boolean(seedPrefs.silentSosMode),
        autoShareOnJourney: Boolean(seedPrefs.autoShareOnJourney),
        nightCheckInReminder: Boolean(seedPrefs.nightCheckInReminder),
        darkMode: Boolean(seedPrefs.darkMode),
        isLocationSharingActive: Boolean(seedSharing),
        sosCallTarget: seedPrefs.sosCallTarget,
        sosTargetContactId: clampStr(seedPrefs.sosTargetContactId ?? "", 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, prefsPath);
  }

  const autoSosPath = `users/${uid}/private/autoSos`;
  const autoSosRef = doc(db, "users", uid, "private", "autoSos");
  try {
    const autoSnap = await getDoc(autoSosRef);
    if (!autoSnap.exists()) {
      await setDoc(autoSosRef, {
        ownerId: uid,
        enabled: Boolean(seedAutoSos.enabled),
        aiCallingEnabled: Boolean(seedAutoSos.aiCallingEnabled),
        immediateCallingMode: Boolean(seedAutoSos.immediateCallingMode),
        cancellationSeconds: Math.min(
          60,
          Math.max(5, Math.floor(seedAutoSos.cancellationSeconds || 10))
        ),
        sensitivity: seedAutoSos.sensitivity || "MEDIUM",
        testMode: Boolean(seedAutoSos.testMode),
        sendSmsLink: seedAutoSos.sendSmsLink !== false,
        keepScreenAwake: Boolean(seedAutoSos.keepScreenAwake),
        contactPriorityOrder: (seedAutoSos.contactPriorityOrder ?? [])
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          .slice(0, 20)
          .map((id) => clampStr(id, 128)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, autoSosPath);
  }
}

export interface FirestoreUserListenersCallbacks {
  onProfile: (profile: UserProfile) => void;
  onPreferences: (prefs: SafetyPreferences, isLocationSharingActive: boolean) => void;
  onAutoSosSettings: (settings: AutoSosSettings) => void;
  onContacts: (contacts: EmergencyContact[]) => void;
  onJourneys: (active: SmartJourney | null, past: PastJourney[]) => void;
  onPlaces: (places: SafetyPlace[]) => void;
  onSosEvents: (events: SosAlertEvent[]) => void;
  onSosCallAttempts: (attempts: SosCallAttempt[]) => void;
  onPlateCaptures: (captures: PlateCapture[]) => void;
}

export function subscribeUserSafetyData(
  uid: string,
  callbacks: FirestoreUserListenersCallbacks
): () => void {
  const unsubs: Unsubscribe[] = [];

  const profilePath = `users/${uid}/private/profile`;
  unsubs.push(
    onSnapshot(
      doc(db, "users", uid, "private", "profile"),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        callbacks.onProfile({
          name: String(d.name ?? ""),
          phone: String(d.phone ?? ""),
          city: String(d.city ?? ""),
          neighborhood: String(d.neighborhood ?? ""),
          bloodGroup: String(d.bloodGroup ?? ""),
          medicalNote: String(d.medicalNote ?? ""),
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, profilePath)
    )
  );

  const prefsPath = `users/${uid}/private/preferences`;
  unsubs.push(
    onSnapshot(
      doc(db, "users", uid, "private", "preferences"),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const rawTargetId = String(d.sosTargetContactId ?? "");
        callbacks.onPreferences(
          {
            hapticFeedbackEnabled: Boolean(d.hapticFeedbackEnabled ?? true),
            silentSosMode: Boolean(d.silentSosMode ?? false),
            autoShareOnJourney: Boolean(d.autoShareOnJourney ?? true),
            nightCheckInReminder: Boolean(d.nightCheckInReminder ?? false),
            darkMode: Boolean(d.darkMode ?? false),
            sosCallTarget: (d.sosCallTarget as SosCallTarget) ?? "PRIMARY_CONTACT",
            sosTargetContactId: rawTargetId || null,
          },
          Boolean(d.isLocationSharingActive ?? false)
        );
      },
      (err) => handleFirestoreError(err, OperationType.GET, prefsPath)
    )
  );

  const autoSosPath = `users/${uid}/private/autoSos`;
  unsubs.push(
    onSnapshot(
      doc(db, "users", uid, "private", "autoSos"),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        const rawOrder = Array.isArray(d.contactPriorityOrder)
          ? d.contactPriorityOrder
              .filter((id): id is string => typeof id === "string")
              .slice(0, 20)
          : [];
        callbacks.onAutoSosSettings({
          enabled: Boolean(d.enabled ?? false),
          aiCallingEnabled: Boolean(d.aiCallingEnabled ?? false),
          immediateCallingMode: Boolean(d.immediateCallingMode ?? false),
          cancellationSeconds: Math.min(
            60,
            Math.max(5, Number(d.cancellationSeconds ?? 10))
          ),
          sensitivity:
            d.sensitivity === "LOW" ||
            d.sensitivity === "MEDIUM" ||
            d.sensitivity === "HIGH"
              ? (d.sensitivity as AutoSosSensitivity)
              : "MEDIUM",
          testMode: Boolean(d.testMode ?? false),
          sendSmsLink: d.sendSmsLink !== false,
          keepScreenAwake: Boolean(d.keepScreenAwake ?? false),
          contactPriorityOrder: rawOrder,
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, autoSosPath)
    )
  );

  const contactsPath = `users/${uid}/contacts`;
  unsubs.push(
    onSnapshot(
      query(collection(db, "users", uid, "contacts"), where("ownerId", "==", uid)),
      (snap) => {
        const list: EmergencyContact[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            name: String(d.name ?? ""),
            relation: String(d.relation ?? ""),
            phone: String(d.phone ?? ""),
            isPrimary: Boolean(d.isPrimary),
            autoShareLocation: Boolean(d.autoShareLocation),
            createdAt: Number(d.createdAtMs ?? 0),
          };
        });
        list.sort((a, b) => {
          if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
          return a.createdAt - b.createdAt;
        });
        callbacks.onContacts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, contactsPath)
    )
  );

  const journeysPath = `users/${uid}/journeys`;
  unsubs.push(
    onSnapshot(
      query(collection(db, "users", uid, "journeys"), where("ownerId", "==", uid)),
      (snap) => {
        let active: SmartJourney | null = null;
        const past: PastJourney[] = [];
        const now = Date.now();
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          const status = String(d.status ?? "COMPLETED");
          const durationMinutes = Number(d.durationMinutes ?? 30);
          const startTimeMillis = Number(d.startTimeMillis ?? 0);
          if (status === "ACTIVE") {
            const endMillis = startTimeMillis + durationMinutes * 60_000;
            active = {
              id: docSnap.id,
              origin: String(d.origin ?? ""),
              destination: String(d.destination ?? ""),
              transportMode: (d.transportMode as TransportMode) ?? "CAB",
              vehicleNumber: String(d.vehicleNumber ?? ""),
              durationMinutes,
              startTimeMillis,
              remainingSeconds: Math.max(0, Math.floor((endMillis - now) / 1000)),
              checkInIntervalMinutes: Number(d.checkInIntervalMinutes ?? 10),
              lastCheckInMillis: Number(d.lastCheckInMillis ?? startTimeMillis),
              isActive: true,
            };
          } else {
            past.push({
              id: docSnap.id,
              origin: String(d.origin ?? ""),
              destination: String(d.destination ?? ""),
              mode: (d.transportMode as TransportMode) ?? "CAB",
              vehicleNumber: String(d.vehicleNumber ?? ""),
              durationMinutes,
              completedAtMillis: Number(d.completedAtMillis ?? 0),
            });
          }
        }
        past.sort((a, b) => b.completedAtMillis - a.completedAtMillis);
        callbacks.onJourneys(active, past);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, journeysPath)
    )
  );

  const placesPath = `users/${uid}/places`;
  unsubs.push(
    onSnapshot(
      query(collection(db, "users", uid, "places"), where("ownerId", "==", uid)),
      (snap) => {
        const list: SafetyPlace[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const hasCoords = Boolean(d.hasCoordinates);
          return {
            id: docSnap.id,
            name: String(d.name ?? ""),
            category: (d.category as SafetyPlaceCategory) ?? "SAFE_ZONE",
            latitude: hasCoords ? Number(d.latitude ?? 0) : null,
            longitude: hasCoords ? Number(d.longitude ?? 0) : null,
            addressNote: String(d.addressNote ?? ""),
            isCaution: Boolean(d.isCaution),
            createdAt: Number(d.createdAtMs ?? 0),
          };
        });
        list.sort((a, b) => b.createdAt - a.createdAt);
        callbacks.onPlaces(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, placesPath)
    )
  );

  const sosPath = `users/${uid}/sosEvents`;
  unsubs.push(
    onSnapshot(
      query(collection(db, "users", uid, "sosEvents"), where("ownerId", "==", uid)),
      (snap) => {
        const list: SosAlertEvent[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const hasCoords = Boolean(d.hasCoordinates);
          const isActive = String(d.status ?? "RESOLVED") === "ACTIVE";
          return {
            id: String(d.alertCode ?? docSnap.id),
            docId: docSnap.id,
            triggeredAtMillis: Number(d.triggeredAtMillis ?? 0),
            locationLabel: String(d.locationLabel ?? ""),
            latitude: hasCoords ? Number(d.latitude ?? 0) : null,
            longitude: hasCoords ? Number(d.longitude ?? 0) : null,
            notifiedContactsSummary: String(d.notifiedContactsSummary ?? ""),
            isActive,
            detectionType: (d.detectionType as AutoSosDetectionType) ?? "MANUAL_SOS",
            isTest: Boolean(d.isTest ?? false),
            confidenceScore:
              typeof d.confidenceScore === "number" ? d.confidenceScore : undefined,
            callStatus: (d.callStatus as AutoSosCallStatus) ?? "NOT_APPLICABLE",
            answeredByName: typeof d.answeredByName === "string" ? d.answeredByName : "",
            answeredByPhone: typeof d.answeredByPhone === "string" ? d.answeredByPhone : "",
            acknowledgementStatus:
              (d.acknowledgementStatus as AutoSosAcknowledgementStatus) ?? "NONE",
            acknowledgedByName:
              typeof d.acknowledgedByName === "string" ? d.acknowledgedByName : "",
            acknowledgedAtMillis:
              typeof d.acknowledgedAtMillis === "number" ? d.acknowledgedAtMillis : 0,
            acknowledgementNote:
              typeof d.acknowledgementNote === "string" ? d.acknowledgementNote : "",
            locationSharingStatus:
              (d.locationSharingStatus as LocationSharingStatus) ??
              (isActive ? "ACTIVE" : "STOPPED"),
            locationUpdatedAtMillis:
              typeof d.locationUpdatedAtMillis === "number"
                ? d.locationUpdatedAtMillis
                : Number(d.triggeredAtMillis ?? 0),
            liveShareToken: typeof d.liveShareToken === "string" ? d.liveShareToken : "",
            resolvedAtMillis:
              typeof d.resolvedAtMillis === "number" ? d.resolvedAtMillis : 0,
            providerSummary:
              typeof d.providerSummary === "string" ? d.providerSummary : "",
          };
        });
        list.sort((a, b) => b.triggeredAtMillis - a.triggeredAtMillis);
        callbacks.onSosEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, sosPath)
    )
  );

  const attemptsPath = `users/${uid}/sosCallAttempts`;
  unsubs.push(
    onSnapshot(
      query(collection(db, "users", uid, "sosCallAttempts"), where("ownerId", "==", uid)),
      (snap) => {
        const list: SosCallAttempt[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            attemptId: docSnap.id,
            eventDocId: String(d.eventDocId ?? ""),
            contactId: String(d.contactId ?? ""),
            contactName: String(d.contactName ?? ""),
            contactPhone: String(d.contactPhone ?? ""),
            priorityRank: Number(d.priorityRank ?? 1),
            provider: String(d.provider ?? ""),
            providerCallSid: String(d.providerCallSid ?? ""),
            status: (d.status as CallAttemptStatus) ?? "QUEUED",
            smsSent: Boolean(d.smsSent ?? false),
            answeredAtMillis: Number(d.answeredAtMillis ?? 0),
            endedAtMillis: Number(d.endedAtMillis ?? 0),
            durationSeconds: Number(d.durationSeconds ?? 0),
            acknowledged: Boolean(d.acknowledged ?? false),
            acknowledgementNote: String(d.acknowledgementNote ?? ""),
            errorMessage: String(d.errorMessage ?? ""),
            isTest: Boolean(d.isTest ?? false),
            createdAtMillis: Number(d.createdAtMillis ?? 0),
          };
        });
        list.sort((a, b) => a.priorityRank - b.priorityRank);
        callbacks.onSosCallAttempts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, attemptsPath)
    )
  );

  const capturesPath = `users/${uid}/plateCaptures`;
  unsubs.push(
    onSnapshot(
      query(collection(db, "users", uid, "plateCaptures"), where("ownerId", "==", uid)),
      (snap) => {
        const list: PlateCapture[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            plateNumber: String(d.plateNumber ?? ""),
            rawText: String(d.rawText ?? ""),
            imageDataUrl: String(d.imageDataUrl ?? ""),
            capturedAtMillis: Number(d.capturedAtMillis ?? 0),
            journeySummary: String(d.journeySummary ?? ""),
          };
        });
        list.sort((a, b) => b.capturedAtMillis - a.capturedAtMillis);
        callbacks.onPlateCaptures(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, capturesPath)
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

// Mutations
export async function saveProfileRemote(uid: string, profile: UserProfile) {
  const path = `users/${uid}/private/profile`;
  try {
    await updateDoc(doc(db, "users", uid, "private", "profile"), {
      name: clampStr(profile.name, 120),
      phone: clampStr(profile.phone, 32),
      city: clampStr(profile.city, 80),
      neighborhood: clampStr(profile.neighborhood, 120),
      bloodGroup: clampStr(profile.bloodGroup, 16),
      medicalNote: clampStr(profile.medicalNote, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function savePreferencesRemote(
  uid: string,
  prefs: SafetyPreferences,
  isLocationSharingActive: boolean
) {
  const path = `users/${uid}/private/preferences`;
  try {
    await updateDoc(doc(db, "users", uid, "private", "preferences"), {
      hapticFeedbackEnabled: Boolean(prefs.hapticFeedbackEnabled),
      silentSosMode: Boolean(prefs.silentSosMode),
      autoShareOnJourney: Boolean(prefs.autoShareOnJourney),
      nightCheckInReminder: Boolean(prefs.nightCheckInReminder),
      darkMode: Boolean(prefs.darkMode),
      isLocationSharingActive: Boolean(isLocationSharingActive),
      sosCallTarget: prefs.sosCallTarget,
      sosTargetContactId: clampStr(prefs.sosTargetContactId ?? "", 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveAutoSosSettingsRemote(
  uid: string,
  settings: AutoSosSettings
) {
  const path = `users/${uid}/private/autoSos`;
  try {
    await updateDoc(doc(db, "users", uid, "private", "autoSos"), {
      enabled: Boolean(settings.enabled),
      aiCallingEnabled: Boolean(settings.aiCallingEnabled),
      immediateCallingMode: Boolean(settings.immediateCallingMode),
      cancellationSeconds: Math.min(
        60,
        Math.max(5, Math.floor(settings.cancellationSeconds || 10))
      ),
      sensitivity: settings.sensitivity,
      testMode: Boolean(settings.testMode),
      sendSmsLink: Boolean(settings.sendSmsLink),
      keepScreenAwake: Boolean(settings.keepScreenAwake),
      contactPriorityOrder: (settings.contactPriorityOrder ?? [])
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
        .slice(0, 20)
        .map((id) => clampStr(id, 128)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function upsertContactRemote(
  uid: string,
  contact: EmergencyContact,
  isNew: boolean,
  existingContacts: EmergencyContact[]
) {
  const safeId = sanitizeFirestoreId(contact.id);
  const path = `users/${uid}/contacts/${safeId}`;
  try {
    const batch = writeBatch(db);
    if (contact.isPrimary) {
      for (const other of existingContacts) {
        if (other.id !== safeId && other.isPrimary) {
          batch.update(doc(db, "users", uid, "contacts", other.id), {
            isPrimary: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
    const targetRef = doc(db, "users", uid, "contacts", safeId);
    if (isNew) {
      batch.set(targetRef, {
        ownerId: uid,
        name: clampStr(contact.name, 120) || "Contact",
        relation: clampStr(contact.relation, 60),
        phone: clampStr(contact.phone, 32),
        isPrimary: Boolean(contact.isPrimary),
        autoShareLocation: Boolean(contact.autoShareLocation),
        createdAtMs: Math.max(0, Math.floor(contact.createdAt)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(targetRef, {
        name: clampStr(contact.name, 120) || "Contact",
        relation: clampStr(contact.relation, 60),
        phone: clampStr(contact.phone, 32),
        isPrimary: Boolean(contact.isPrimary),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function setPrimaryContactRemote(
  uid: string,
  contactId: string,
  contacts: EmergencyContact[]
) {
  const safeId = sanitizeFirestoreId(contactId);
  const path = `users/${uid}/contacts/${safeId}`;
  try {
    const batch = writeBatch(db);
    for (const c of contacts) {
      if (c.id === safeId && !c.isPrimary) {
        batch.update(doc(db, "users", uid, "contacts", c.id), {
          isPrimary: true,
          updatedAt: serverTimestamp(),
        });
      } else if (c.id !== safeId && c.isPrimary) {
        batch.update(doc(db, "users", uid, "contacts", c.id), {
          isPrimary: false,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleContactAutoShareRemote(
  uid: string,
  contactId: string,
  nextVal: boolean
) {
  const safeId = sanitizeFirestoreId(contactId);
  const path = `users/${uid}/contacts/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "contacts", safeId), {
      autoShareLocation: nextVal,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteContactRemote(uid: string, contactId: string) {
  const safeId = sanitizeFirestoreId(contactId);
  const path = `users/${uid}/contacts/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "contacts", safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function startJourneyRemote(uid: string, journey: SmartJourney) {
  const safeId = sanitizeFirestoreId(journey.id);
  const path = `users/${uid}/journeys/${safeId}`;
  try {
    await setDoc(doc(db, "users", uid, "journeys", safeId), {
      ownerId: uid,
      origin: clampStr(journey.origin, 180) || "Start",
      destination: clampStr(journey.destination, 180) || "Destination",
      transportMode: journey.transportMode,
      vehicleNumber: clampStr(journey.vehicleNumber, 32),
      durationMinutes: Math.min(720, Math.max(1, Math.floor(journey.durationMinutes))),
      startTimeMillis: Math.max(0, Math.floor(journey.startTimeMillis)),
      checkInIntervalMinutes: Math.min(
        180,
        Math.max(1, Math.floor(journey.checkInIntervalMinutes))
      ),
      lastCheckInMillis: Math.max(0, Math.floor(journey.lastCheckInMillis)),
      status: "ACTIVE",
      completedAtMillis: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function checkInJourneyRemote(
  uid: string,
  journeyId: string,
  checkInMillis: number
) {
  const safeId = sanitizeFirestoreId(journeyId);
  const path = `users/${uid}/journeys/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "journeys", safeId), {
      lastCheckInMillis: Math.max(0, Math.floor(checkInMillis)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function completeJourneyRemote(
  uid: string,
  journeyId: string,
  completedAtMillis: number
) {
  const safeId = sanitizeFirestoreId(journeyId);
  const path = `users/${uid}/journeys/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "journeys", safeId), {
      status: "COMPLETED",
      completedAtMillis: Math.max(1, Math.floor(completedAtMillis)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveSafetyPlaceRemote(uid: string, place: SafetyPlace) {
  const safeId = sanitizeFirestoreId(place.id);
  const path = `users/${uid}/places/${safeId}`;
  const hasCoords = place.latitude !== null && place.longitude !== null;
  try {
    await setDoc(doc(db, "users", uid, "places", safeId), {
      ownerId: uid,
      name: clampStr(place.name, 140) || "Saved Place",
      category: place.category === "ALL" ? "SAFE_ZONE" : place.category,
      hasCoordinates: hasCoords,
      latitude: hasCoords ? Number(place.latitude) : 0,
      longitude: hasCoords ? Number(place.longitude) : 0,
      addressNote: clampStr(place.addressNote, 240),
      isCaution: Boolean(place.isCaution),
      createdAtMs: Math.max(0, Math.floor(place.createdAt)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteSafetyPlaceRemote(uid: string, placeId: string) {
  const safeId = sanitizeFirestoreId(placeId);
  const path = `users/${uid}/places/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "places", safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordSosEventRemote(
  uid: string,
  event: SosAlertEvent,
  docId: string,
  activeEventsToResolve: SosAlertEvent[]
) {
  const safeId = sanitizeFirestoreId(docId);
  const path = `users/${uid}/sosEvents/${safeId}`;
  const hasCoords = event.latitude !== null && event.longitude !== null;
  try {
    const batch = writeBatch(db);
    const resolvedNow = Date.now();
    for (const prev of activeEventsToResolve) {
      const prevDocId = sanitizeFirestoreId(prev.docId || prev.id);
      batch.update(doc(db, "users", uid, "sosEvents", prevDocId), {
        status: "RESOLVED",
        locationSharingStatus: "STOPPED",
        resolvedAtMillis: resolvedNow,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, "users", uid, "sosEvents", safeId), {
      ownerId: uid,
      alertCode: clampStr(event.id, 32),
      triggeredAtMillis: Math.max(0, Math.floor(event.triggeredAtMillis)),
      locationLabel: clampStr(event.locationLabel, 240) || "GPS unavailable",
      hasCoordinates: hasCoords,
      latitude: hasCoords ? Number(event.latitude) : 0,
      longitude: hasCoords ? Number(event.longitude) : 0,
      notifiedContactsSummary: clampStr(event.notifiedContactsSummary, 500),
      status: "ACTIVE",
      detectionType: event.detectionType ?? "MANUAL_SOS",
      isTest: Boolean(event.isTest ?? false),
      confidenceScore: Math.min(
        100,
        Math.max(0, Math.floor(event.confidenceScore ?? 0))
      ),
      callStatus: event.callStatus ?? "NOT_APPLICABLE",
      answeredByName: clampStr(event.answeredByName ?? "", 120),
      answeredByPhone: clampStr(event.answeredByPhone ?? "", 32),
      acknowledgementStatus: event.acknowledgementStatus ?? "NONE",
      acknowledgedByName: clampStr(event.acknowledgedByName ?? "", 120),
      acknowledgedAtMillis: Math.max(0, Math.floor(event.acknowledgedAtMillis ?? 0)),
      acknowledgementNote: clampStr(event.acknowledgementNote ?? "", 240),
      locationSharingStatus: event.locationSharingStatus ?? "ACTIVE",
      locationUpdatedAtMillis: Math.max(
        0,
        Math.floor(event.locationUpdatedAtMillis ?? event.triggeredAtMillis)
      ),
      liveShareToken: clampStr(event.liveShareToken ?? "", 160),
      resolvedAtMillis: 0,
      providerSummary: clampStr(event.providerSummary ?? "", 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSosEventLocationRemote(
  uid: string,
  eventDocId: string,
  location: {
    locationLabel: string;
    latitude: number;
    longitude: number;
    locationUpdatedAtMillis: number;
    locationSharingStatus: LocationSharingStatus;
  }
) {
  const safeId = sanitizeFirestoreId(eventDocId);
  try {
    await updateDoc(doc(db, "users", uid, "sosEvents", safeId), {
      locationLabel: clampStr(location.locationLabel, 240) || "GPS unavailable",
      hasCoordinates: true,
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
      locationUpdatedAtMillis: Math.max(0, Math.floor(location.locationUpdatedAtMillis)),
      locationSharingStatus: location.locationSharingStatus,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore benign race if event was just resolved
  }
}

export async function syncSosEventDispatchRemote(
  uid: string,
  eventDocId: string,
  patch: {
    liveShareToken: string;
    callStatus: AutoSosCallStatus;
    answeredByName: string;
    answeredByPhone: string;
    acknowledgementStatus: AutoSosAcknowledgementStatus;
    acknowledgedByName: string;
    acknowledgedAtMillis: number;
    acknowledgementNote: string;
    providerSummary: string;
    locationSharingStatus: LocationSharingStatus;
  }
) {
  const safeId = sanitizeFirestoreId(eventDocId);
  try {
    await updateDoc(doc(db, "users", uid, "sosEvents", safeId), {
      liveShareToken: clampStr(patch.liveShareToken, 160),
      callStatus: patch.callStatus,
      answeredByName: clampStr(patch.answeredByName, 120),
      answeredByPhone: clampStr(patch.answeredByPhone, 32),
      acknowledgementStatus: patch.acknowledgementStatus,
      acknowledgedByName: clampStr(patch.acknowledgedByName, 120),
      acknowledgedAtMillis: Math.max(0, Math.floor(patch.acknowledgedAtMillis)),
      acknowledgementNote: clampStr(patch.acknowledgementNote, 240),
      providerSummary: clampStr(patch.providerSummary, 300),
      locationSharingStatus: patch.locationSharingStatus,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore benign race if event was already resolved
  }
}

export async function upsertSosCallAttemptsRemote(
  uid: string,
  attempts: SosCallAttempt[],
  knownById: Map<string, CallAttemptStatus>
) {
  for (const att of attempts) {
    const safeId = sanitizeFirestoreId(att.attemptId);
    const safeEventId = sanitizeFirestoreId(att.eventDocId);
    const existingStatus = knownById.get(safeId);
    if (existingStatus && TERMINAL_CALL_ATTEMPT_STATUSES.has(existingStatus)) {
      continue;
    }
    const ref = doc(db, "users", uid, "sosCallAttempts", safeId);
    try {
      if (!existingStatus) {
        await setDoc(ref, {
          ownerId: uid,
          eventDocId: safeEventId,
          contactId: clampStr(att.contactId, 128),
          contactName: clampStr(att.contactName, 120) || "Contact",
          contactPhone: clampStr(att.contactPhone, 32),
          priorityRank: Math.min(50, Math.max(1, Math.floor(att.priorityRank || 1))),
          provider: clampStr(att.provider, 32),
          providerCallSid: clampStr(att.providerCallSid, 128),
          status: att.status,
          smsSent: Boolean(att.smsSent),
          answeredAtMillis: Math.max(0, Math.floor(att.answeredAtMillis || 0)),
          endedAtMillis: Math.max(0, Math.floor(att.endedAtMillis || 0)),
          durationSeconds: Math.min(
            86400,
            Math.max(0, Math.floor(att.durationSeconds || 0))
          ),
          acknowledged: Boolean(att.acknowledged),
          acknowledgementNote: clampStr(att.acknowledgementNote, 240),
          errorMessage: clampStr(att.errorMessage, 300),
          isTest: Boolean(att.isTest),
          createdAtMillis: Math.max(0, Math.floor(att.createdAtMillis || Date.now())),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          provider: clampStr(att.provider, 32),
          providerCallSid: clampStr(att.providerCallSid, 128),
          status: att.status,
          smsSent: Boolean(att.smsSent),
          answeredAtMillis: Math.max(0, Math.floor(att.answeredAtMillis || 0)),
          endedAtMillis: Math.max(0, Math.floor(att.endedAtMillis || 0)),
          durationSeconds: Math.min(
            86400,
            Math.max(0, Math.floor(att.durationSeconds || 0))
          ),
          acknowledged: Boolean(att.acknowledged),
          acknowledgementNote: clampStr(att.acknowledgementNote, 240),
          errorMessage: clampStr(att.errorMessage, 300),
          updatedAt: serverTimestamp(),
        });
      }
      knownById.set(safeId, att.status);
    } catch {
      // Ignore benign terminal-state / race errors while syncing
    }
  }
}

export async function resolveSosEventsRemote(
  uid: string,
  activeEvents: SosAlertEvent[]
) {
  const path = `users/${uid}/sosEvents`;
  try {
    const resolvedNow = Date.now();
    const batch = writeBatch(db);
    for (const ev of activeEvents) {
      const docId = sanitizeFirestoreId(ev.docId || ev.id);
      batch.update(doc(db, "users", uid, "sosEvents", docId), {
        status: "RESOLVED",
        locationSharingStatus: "STOPPED",
        resolvedAtMillis: resolvedNow,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function savePlateCaptureRemote(
  uid: string,
  capture: PlateCapture
) {
  const safeId = sanitizeFirestoreId(capture.id);
  const path = `users/${uid}/plateCaptures/${safeId}`;
  try {
    await setDoc(doc(db, "users", uid, "plateCaptures", safeId), {
      ownerId: uid,
      plateNumber: clampStr(capture.plateNumber, 32),
      rawText: clampStr(capture.rawText, 600),
      imageDataUrl: capture.imageDataUrl.slice(0, 495000),
      capturedAtMillis: Math.max(0, Math.floor(capture.capturedAtMillis)),
      journeySummary: clampStr(capture.journeySummary, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updatePlateNumberRemote(
  uid: string,
  captureId: string,
  plateNumber: string
) {
  const safeId = sanitizeFirestoreId(captureId);
  const path = `users/${uid}/plateCaptures/${safeId}`;
  try {
    await updateDoc(doc(db, "users", uid, "plateCaptures", safeId), {
      plateNumber: clampStr(plateNumber.toUpperCase(), 32),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePlateCaptureRemote(
  uid: string,
  captureId: string
) {
  const safeId = sanitizeFirestoreId(captureId);
  const path = `users/${uid}/plateCaptures/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "plateCaptures", safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function clearAllUserDataRemote(
  uid: string,
  defaultProfile: UserProfile,
  defaultPrefs: SafetyPreferences
) {
  const subcollections = [
    "contacts",
    "journeys",
    "places",
    "sosCallAttempts",
    "sosEvents",
    "plateCaptures",
  ] as const;

  for (const sub of subcollections) {
    const colPath = `users/${uid}/${sub}`;
    try {
      const snap = await getDocs(
        query(collection(db, "users", uid, sub), where("ownerId", "==", uid))
      );
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, colPath);
    }
  }

  await saveProfileRemote(uid, defaultProfile);
  await savePreferencesRemote(uid, defaultPrefs, false);
  await saveAutoSosSettingsRemote(uid, DEFAULT_AUTOSOS_SETTINGS);
}
