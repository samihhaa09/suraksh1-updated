import { auth } from "../firebase";
import type {
  AutoSosAcknowledgementStatus,
  AutoSosCallStatus,
  AutoSosDetectionType,
  CallAttemptStatus,
  EmergencyContact,
  LocationSharingStatus,
  UserProfile,
  VoiceProviderStatusResponse,
} from "../types/suraksh";

export interface ServerCallAttemptDto {
  attemptId: string;
  contactId: string;
  contactName: string;
  contactRelation: string;
  contactPhone: string;
  priorityRank: number;
  provider: string;
  providerCallSid: string;
  status: CallAttemptStatus;
  smsSent: boolean;
  smsError: string;
  answeredAtMillis: number;
  endedAtMillis: number;
  durationSeconds: number;
  acknowledged: boolean;
  acknowledgementNote: string;
  errorMessage: string;
  isTest: boolean;
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface ServerSessionSnapshotDto {
  sessionId: string;
  eventDocId: string;
  alertCode: string;
  status: "ACTIVE" | "RESOLVED";
  isTest: boolean;
  detectionType: string;
  detectionTypeLabel: string;
  confidenceScore: number;
  locationSharingStatus: LocationSharingStatus;
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  locationUpdatedAtMillis: number;
  liveShareToken: string;
  callStatus: AutoSosCallStatus;
  answeredByName: string;
  answeredByPhone: string;
  acknowledgementStatus: AutoSosAcknowledgementStatus;
  acknowledgedByName: string;
  acknowledgedAtMillis: number;
  acknowledgementNote: string;
  providerSummary: string;
  resolvedAtMillis: number;
  attempts: ServerCallAttemptDto[];
  updatedAtMillis: number;
}

export interface AssistantPreviewTurn {
  speaker: "assistant" | "contact";
  text: string;
}

export interface AssistantPreviewReply {
  spokenReply: string;
  acknowledged: boolean;
  acknowledgementSummary: string;
  shouldEndCall: boolean;
  usedFallback: boolean;
}

async function getBearerHeaders(): Promise<Record<string, string> | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const token = await user.getIdToken();
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchVoiceProviderStatus(): Promise<VoiceProviderStatusResponse | null> {
  try {
    const resp = await fetch("/api/autosos/provider-status", {
      headers: { Accept: "application/json" },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as VoiceProviderStatusResponse;
  } catch {
    return null;
  }
}

export async function triggerAutoSosBackend(payload: {
  eventDocId: string;
  alertCode: string;
  detectionType: AutoSosDetectionType;
  isTest: boolean;
  confidenceScore: number;
  aiCallingEnabled: boolean;
  sendSmsLink: boolean;
  userProfile: UserProfile;
  location: {
    latitude: number | null;
    longitude: number | null;
    addressLabel: string;
    accuracyMeters?: number | null;
  };
  contacts: EmergencyContact[];
}): Promise<{ ok: true; data: ServerSessionSnapshotDto } | { ok: false; error: string }> {
  try {
    const headers = await getBearerHeaders();
    if (!headers) {
      return {
        ok: false,
        error:
          "Sign in with Google to activate backend AI voice calling and live-location links.",
      };
    }

    const resp = await fetch("/api/autosos/trigger", {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...payload,
        contacts: payload.contacts.map((c) => ({
          id: c.id,
          name: c.name,
          relation: c.relation,
          phone: c.phone,
        })),
      }),
    });

    const json = (await resp.json().catch(() => ({}))) as
      | ServerSessionSnapshotDto
      | { error?: string };

    if (!resp.ok) {
      return {
        ok: false,
        error:
          ("error" in json && json.error) ||
          `AutoSOS dispatch failed (HTTP ${resp.status}).`,
      };
    }

    return { ok: true, data: json as ServerSessionSnapshotDto };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Network error contacting Suraksh backend.",
    };
  }
}

export async function pushAutoSosLocation(
  eventDocId: string,
  location: {
    latitude: number;
    longitude: number;
    addressLabel: string;
    accuracyMeters?: number | null;
  }
): Promise<boolean> {
  try {
    const headers = await getBearerHeaders();
    if (!headers) return false;
    const resp = await fetch(
      `/api/autosos/events/${encodeURIComponent(eventDocId)}/location`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(location),
      }
    );
    return resp.ok;
  } catch {
    return false;
  }
}

export async function resolveAutoSosBackend(eventDocId: string): Promise<boolean> {
  try {
    const headers = await getBearerHeaders();
    if (!headers) return false;
    const resp = await fetch(
      `/api/autosos/events/${encodeURIComponent(eventDocId)}/resolve`,
      {
        method: "POST",
        headers,
      }
    );
    return resp.ok;
  } catch {
    return false;
  }
}

export async function pollAutoSosSessionStatus(
  eventDocId: string
): Promise<ServerSessionSnapshotDto | null> {
  try {
    const headers = await getBearerHeaders();
    if (!headers) return null;
    const resp = await fetch(
      `/api/autosos/events/${encodeURIComponent(eventDocId)}/status`,
      {
        method: "GET",
        headers,
      }
    );
    if (!resp.ok) return null;
    return (await resp.json()) as ServerSessionSnapshotDto;
  } catch {
    return null;
  }
}

export async function callAssistantPreview(payload: {
  init?: boolean;
  message?: string;
  history: AssistantPreviewTurn[];
  snapshot: {
    userName: string;
    userPhone: string;
    locationLabel: string;
    latitude: number | null;
    longitude: number | null;
    bloodGroup: string;
    medicalNote: string;
    contactName: string;
  };
}): Promise<{ ok: true; data: AssistantPreviewReply } | { ok: false; error: string }> {
  try {
    const headers = await getBearerHeaders();
    if (!headers) {
      return {
        ok: false,
        error: "Sign in with Google to preview the AI Emergency Assistant.",
      };
    }

    const resp = await fetch("/api/autosos/assistant-preview", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const json = (await resp.json().catch(() => ({}))) as
      | AssistantPreviewReply
      | { error?: string };

    if (!resp.ok) {
      return {
        ok: false,
        error:
          ("error" in json && json.error) ||
          `Assistant preview failed (HTTP ${resp.status}).`,
      };
    }

    return { ok: true, data: json as AssistantPreviewReply };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Network error reaching assistant.",
    };
  }
}

export function buildLiveLocationShareUrl(token: string): string {
  if (!token) return "";
  if (typeof window === "undefined") return `/live/${encodeURIComponent(token)}`;
  return `${window.location.origin}/live/${encodeURIComponent(token)}`;
}
