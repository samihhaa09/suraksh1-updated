import crypto from "crypto";
import type { Response } from "express";
import type { ConversationTurn } from "./voiceAssistant.ts";

export type CallAttemptStatus =
  | "QUEUED"
  | "INITIATING"
  | "RINGING"
  | "IN_PROGRESS"
  | "ANSWERED"
  | "COMPLETED"
  | "ACKNOWLEDGED"
  | "NO_ANSWER"
  | "BUSY"
  | "FAILED"
  | "CANCELED"
  | "UNCONFIGURED"
  | "SKIPPED_BLOCKED";

export type SessionCallSummaryStatus =
  | "NOT_APPLICABLE"
  | "PENDING"
  | "INITIATING"
  | "RINGING"
  | "IN_PROGRESS"
  | "ANSWERED"
  | "ACKNOWLEDGED"
  | "NO_ANSWER"
  | "BUSY"
  | "FAILED"
  | "UNCONFIGURED"
  | "TEST_ONLY";

export interface CallAttemptState {
  attemptId: string;
  contactId: string;
  contactName: string;
  contactRelation: string;
  contactPhone: string;
  normalizedPhone: string;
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
  wsTokenHash: string;
  transcript: ConversationTurn[];
  createdAtMillis: number;
  updatedAtMillis: number;
}

export interface EmergencySessionState {
  sessionId: string;
  eventDocId: string;
  alertCode: string;
  ownerUid: string;
  userName: string;
  userPhone: string;
  bloodGroup: string;
  medicalNote: string;
  detectionType: string;
  detectionTypeLabel: string;
  confidenceScore: number;
  isTest: boolean;
  triggeredAtMillis: number;
  resolvedAtMillis: number;
  status: "ACTIVE" | "RESOLVED";
  locationSharingStatus: "ACTIVE" | "STOPPED" | "UNAVAILABLE";
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationUpdatedAtMillis: number;
  shareToken: string;
  shareTokenHash: string;
  publicBaseUrl: string;
  aiCallingEnabled: boolean;
  sendSmsLink: boolean;
  callStatus: SessionCallSummaryStatus;
  answeredByName: string;
  answeredByPhone: string;
  acknowledgementStatus: "NONE" | "ACKNOWLEDGED" | "DECLINED";
  acknowledgedByName: string;
  acknowledgedAtMillis: number;
  acknowledgementNote: string;
  providerSummary: string;
  nextContactIndex: number;
  attempts: CallAttemptState[];
  updatedAtMillis: number;
}

export interface PublicLiveLocationPayload {
  eventCode: string;
  userName: string;
  userPhone: string;
  bloodGroup: string;
  medicalNote: string;
  detectionType: string;
  detectionTypeLabel: string;
  isTest: boolean;
  status: "ACTIVE" | "RESOLVED";
  locationSharingStatus: "ACTIVE" | "STOPPED" | "UNAVAILABLE";
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationUpdatedAtMillis: number;
  triggeredAtMillis: number;
  resolvedAtMillis: number;
  acknowledgementStatus: "NONE" | "ACKNOWLEDGED" | "DECLINED";
  acknowledgedByName: string;
  acknowledgedAtMillis: number;
  acknowledgementNote: string;
  emergencyServicesContacted: boolean;
}

const MAX_SESSIONS = 500;
const RESOLVED_TTL_MS = 24 * 60 * 60 * 1000;
const ACTIVE_TTL_MS = 48 * 60 * 60 * 1000;

const sessionsById = new Map<string, EmergencySessionState>();
const sessionIdByEventDoc = new Map<string, string>();
const sessionIdByTokenHash = new Map<string, string>();
const liveSubscribers = new Map<string, Set<Response>>();

export function hashSecretToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function safeTokenEqualsHash(token: string, expectedHash: string): boolean {
  if (!token || !expectedHash) return false;
  const computed = Buffer.from(hashSecretToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function ownerEventKey(uid: string, eventDocId: string): string {
  return `${uid}::${eventDocId}`;
}

export function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [id, session] of sessionsById.entries()) {
    const ttl = session.status === "RESOLVED" ? RESOLVED_TTL_MS : ACTIVE_TTL_MS;
    if (now - session.updatedAtMillis > ttl) {
      deleteSession(id);
    }
  }
  if (sessionsById.size > MAX_SESSIONS) {
    const ordered = [...sessionsById.values()].sort(
      (a, b) => a.updatedAtMillis - b.updatedAtMillis
    );
    const excess = sessionsById.size - MAX_SESSIONS;
    for (let i = 0; i < excess; i++) {
      deleteSession(ordered[i].sessionId);
    }
  }
}

function deleteSession(sessionId: string): void {
  const session = sessionsById.get(sessionId);
  if (!session) return;
  sessionsById.delete(sessionId);
  sessionIdByEventDoc.delete(ownerEventKey(session.ownerUid, session.eventDocId));
  sessionIdByTokenHash.delete(session.shareTokenHash);
  const subs = liveSubscribers.get(sessionId);
  if (subs) {
    for (const res of subs) {
      try {
        res.end();
      } catch {
        // Ignore closed stream
      }
    }
    liveSubscribers.delete(sessionId);
  }
}

export function saveEmergencySession(session: EmergencySessionState): void {
  pruneExpiredSessions();
  sessionsById.set(session.sessionId, session);
  sessionIdByEventDoc.set(
    ownerEventKey(session.ownerUid, session.eventDocId),
    session.sessionId
  );
  sessionIdByTokenHash.set(session.shareTokenHash, session.sessionId);
}

export function getSessionById(sessionId: string): EmergencySessionState | null {
  pruneExpiredSessions();
  return sessionsById.get(sessionId) ?? null;
}

export function getSessionByOwnerEvent(
  uid: string,
  eventDocId: string
): EmergencySessionState | null {
  pruneExpiredSessions();
  const id = sessionIdByEventDoc.get(ownerEventKey(uid, eventDocId));
  if (!id) return null;
  const session = sessionsById.get(id) ?? null;
  if (!session || session.ownerUid !== uid) return null;
  return session;
}

export function getSessionByShareToken(
  token: string
): EmergencySessionState | null {
  pruneExpiredSessions();
  if (!token || token.length < 24 || token.length > 160) return null;
  const hash = hashSecretToken(token);
  const id = sessionIdByTokenHash.get(hash);
  if (!id) return null;
  const session = sessionsById.get(id) ?? null;
  if (!session) return null;
  if (!safeTokenEqualsHash(token, session.shareTokenHash)) return null;
  return session;
}

export function toPublicLiveLocation(
  session: EmergencySessionState
): PublicLiveLocationPayload {
  const isResolved =
    session.status === "RESOLVED" || session.locationSharingStatus !== "ACTIVE";

  return {
    eventCode: session.alertCode,
    userName: session.userName || "Suraksh User",
    userPhone: isResolved ? "" : session.userPhone,
    bloodGroup: isResolved ? "" : session.bloodGroup,
    medicalNote: isResolved ? "" : session.medicalNote,
    detectionType: session.detectionType,
    detectionTypeLabel: session.detectionTypeLabel,
    isTest: session.isTest,
    status: session.status,
    locationSharingStatus: session.locationSharingStatus,
    locationLabel: isResolved
      ? "Live location sharing has stopped."
      : session.locationLabel,
    latitude: isResolved ? null : session.latitude,
    longitude: isResolved ? null : session.longitude,
    accuracyMeters: isResolved ? null : session.accuracyMeters,
    locationUpdatedAtMillis: session.locationUpdatedAtMillis,
    triggeredAtMillis: session.triggeredAtMillis,
    resolvedAtMillis: session.resolvedAtMillis,
    acknowledgementStatus: session.acknowledgementStatus,
    acknowledgedByName: session.acknowledgedByName,
    acknowledgedAtMillis: session.acknowledgedAtMillis,
    acknowledgementNote: session.acknowledgementNote,
    emergencyServicesContacted: false,
  };
}

export function toOwnerSessionSnapshot(session: EmergencySessionState) {
  return {
    sessionId: session.sessionId,
    eventDocId: session.eventDocId,
    alertCode: session.alertCode,
    status: session.status,
    isTest: session.isTest,
    detectionType: session.detectionType,
    detectionTypeLabel: session.detectionTypeLabel,
    confidenceScore: session.confidenceScore,
    locationSharingStatus: session.locationSharingStatus,
    locationLabel: session.locationLabel,
    latitude: session.latitude,
    longitude: session.longitude,
    locationUpdatedAtMillis: session.locationUpdatedAtMillis,
    liveShareToken: session.shareToken,
    callStatus: session.callStatus,
    answeredByName: session.answeredByName,
    answeredByPhone: session.answeredByPhone,
    acknowledgementStatus: session.acknowledgementStatus,
    acknowledgedByName: session.acknowledgedByName,
    acknowledgedAtMillis: session.acknowledgedAtMillis,
    acknowledgementNote: session.acknowledgementNote,
    providerSummary: session.providerSummary,
    resolvedAtMillis: session.resolvedAtMillis,
    attempts: session.attempts.map((a) => ({
      attemptId: a.attemptId,
      contactId: a.contactId,
      contactName: a.contactName,
      contactRelation: a.contactRelation,
      contactPhone: a.contactPhone,
      priorityRank: a.priorityRank,
      provider: a.provider,
      providerCallSid: a.providerCallSid,
      status: a.status,
      smsSent: a.smsSent,
      smsError: a.smsError,
      answeredAtMillis: a.answeredAtMillis,
      endedAtMillis: a.endedAtMillis,
      durationSeconds: a.durationSeconds,
      acknowledged: a.acknowledged,
      acknowledgementNote: a.acknowledgementNote,
      errorMessage: a.errorMessage,
      isTest: a.isTest,
      createdAtMillis: a.createdAtMillis,
      updatedAtMillis: a.updatedAtMillis,
    })),
    updatedAtMillis: session.updatedAtMillis,
  };
}

export function subscribeLiveLocation(sessionId: string, res: Response): () => void {
  let set = liveSubscribers.get(sessionId);
  if (!set) {
    set = new Set<Response>();
    liveSubscribers.set(sessionId, set);
  }
  set.add(res);
  return () => {
    const current = liveSubscribers.get(sessionId);
    if (!current) return;
    current.delete(res);
    if (current.size === 0) {
      liveSubscribers.delete(sessionId);
    }
  };
}

export function broadcastLiveLocation(session: EmergencySessionState): void {
  const subs = liveSubscribers.get(session.sessionId);
  if (!subs || subs.size === 0) return;
  const payload = JSON.stringify(toPublicLiveLocation(session));
  for (const res of subs) {
    try {
      res.write(`event: update\ndata: ${payload}\n\n`);
    } catch {
      subs.delete(res);
    }
  }
}

export function recomputeSessionCallStatus(
  session: EmergencySessionState
): SessionCallSummaryStatus {
  if (!session.aiCallingEnabled) {
    return session.isTest ? "TEST_ONLY" : "NOT_APPLICABLE";
  }
  if (session.acknowledgementStatus === "ACKNOWLEDGED") {
    return "ACKNOWLEDGED";
  }
  if (session.attempts.length === 0) {
    return session.isTest ? "TEST_ONLY" : "PENDING";
  }

  const statuses = session.attempts.map((a) => a.status);
  if (statuses.includes("ACKNOWLEDGED")) return "ACKNOWLEDGED";
  if (statuses.includes("IN_PROGRESS")) return "IN_PROGRESS";
  if (statuses.includes("RINGING")) return "RINGING";
  if (statuses.includes("INITIATING")) return "INITIATING";
  if (statuses.includes("ANSWERED") || statuses.includes("COMPLETED")) return "ANSWERED";
  if (statuses.includes("QUEUED")) return "PENDING";
  if (statuses.every((s) => s === "UNCONFIGURED")) return "UNCONFIGURED";
  if (statuses.includes("NO_ANSWER") && !statuses.includes("FAILED")) return "NO_ANSWER";
  if (statuses.includes("BUSY") && !statuses.includes("FAILED")) return "BUSY";
  return "FAILED";
}
