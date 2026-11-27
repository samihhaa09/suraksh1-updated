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
import type {
  EmergencyContact,
  PastJourney,
  PlateCapture,
  SafetyPlace,
  SafetyPlaceCategory,
  SafetyPreferences,
  SmartJourney,
  SosAlertEvent,
  SosCallTarget,
  TransportMode,
  UserProfile,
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
  seedSharing: boolean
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
}

export interface FirestoreUserListenersCallbacks {
  onProfile: (profile: UserProfile) => void;
  onPreferences: (prefs: SafetyPreferences, isLocationSharingActive: boolean) => void;
  onContacts: (contacts: EmergencyContact[]) => void;
  onJourneys: (active: SmartJourney | null, past: PastJourney[]) => void;
  onPlaces: (places: SafetyPlace[]) => void;
  onSosEvents: (events: SosAlertEvent[]) => void;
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
          return {
            id: String(d.alertCode ?? docSnap.id),
            docId: docSnap.id,
            triggeredAtMillis: Number(d.triggeredAtMillis ?? 0),
            locationLabel: String(d.locationLabel ?? ""),
            latitude: hasCoords ? Number(d.latitude ?? 0) : null,
            longitude: hasCoords ? Number(d.longitude ?? 0) : null,
            notifiedContactsSummary: String(d.notifiedContactsSummary ?? ""),
            isActive: String(d.status ?? "RESOLVED") === "ACTIVE",
          };
        });
        list.sort((a, b) => b.triggeredAtMillis - a.triggeredAtMillis);
        callbacks.onSosEvents(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, sosPath)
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
    for (const prev of activeEventsToResolve) {
      const prevDocId = sanitizeFirestoreId(prev.docId || prev.id);
      batch.update(doc(db, "users", uid, "sosEvents", prevDocId), {
        status: "RESOLVED",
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function resolveSosEventsRemote(
  uid: string,
  activeEvents: SosAlertEvent[]
) {
  const path = `users/${uid}/sosEvents`;
  try {
    const batch = writeBatch(db);
    for (const ev of activeEvents) {
      const docId = sanitizeFirestoreId(ev.docId || ev.id);
      batch.update(doc(db, "users", uid, "sosEvents", docId), {
        status: "RESOLVED",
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
}
