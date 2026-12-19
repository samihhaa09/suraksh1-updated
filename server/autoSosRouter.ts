import crypto from "crypto";
import express, { type Request, type Response } from "express";
import type { Server as HttpServer } from "http";
import { WebSocketServer, type WebSocket } from "ws";
import { authenticateBearerHeader } from "./firebaseAuth.ts";
import {
  broadcastLiveLocation,
  generateOpaqueToken,
  getSessionById,
  getSessionByOwnerEvent,
  getSessionByShareToken,
  hashSecretToken,
  recomputeSessionCallStatus,
  safeTokenEqualsHash,
  saveEmergencySession,
  subscribeLiveLocation,
  toOwnerSessionSnapshot,
  toPublicLiveLocation,
  type CallAttemptState,
  type CallAttemptStatus,
  type EmergencySessionState,
} from "./emergencyStore.ts";
import {
  buildLocationSummarySentence,
  buildWelcomeGreeting,
  generateEmergencyAssistantReply,
  handleDtmfDigit,
  isGeminiConfigured,
  type ConversationTurn,
  type VerifiedEmergencyFacts,
} from "./voiceAssistant.ts";
import { getActiveVoiceProvider, getAllProviderStatuses } from "./voiceProviders/registry.ts";
import { verifyExotelWebhookToken } from "./voiceProviders/exotelProvider.ts";
import {
  buildTwilioConversationRelayTwiml,
  buildTwilioGatherTwiml,
  verifyTwilioSignature,
} from "./voiceProviders/twilioProvider.ts";
import {
  isBlockedEmergencyNumber,
  isSafePublicHttpsUrl,
  normalizeIndianPhoneE164,
} from "./voiceProviders/types.ts";

const triggerRateLimit = new Map<string, number[]>();
const TRIGGER_WINDOW_MS = 60_000;
const TRIGGER_MAX_PER_WINDOW = 6;

function isRateLimited(uid: string): boolean {
  const now = Date.now();
  const timestamps = (triggerRateLimit.get(uid) ?? []).filter(
    (t) => now - t < TRIGGER_WINDOW_MS
  );
  if (timestamps.length >= TRIGGER_MAX_PER_WINDOW) {
    triggerRateLimit.set(uid, timestamps);
    return true;
  }
  timestamps.push(now);
  triggerRateLimit.set(uid, timestamps);
  return false;
}

function clampString(val: unknown, max: number): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, max);
}

function sanitizeId(val: unknown): string {
  const raw = typeof val === "string" ? val : "";
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120);
  return cleaned || crypto.randomUUID();
}

function resolvePublicBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (envUrl && envUrl !== "MY_APP_URL" && isSafePublicHttpsUrl(envUrl)) {
    return envUrl;
  }
  const forwardedProto = (req.headers["x-forwarded-proto"] as string | undefined)
    ?.split(",")[0]
    ?.trim();
  const forwardedHost = (req.headers["x-forwarded-host"] as string | undefined)
    ?.split(",")[0]
    ?.trim();
  const proto = forwardedProto || req.protocol || "https";
  const host = forwardedHost || req.get("host") || "";
  if (!host) return "";
  return `${proto}://${host}`.replace(/\/+$/, "");
}

function getRequestFullUrl(req: Request): string {
  const base = resolvePublicBaseUrl(req);
  if (base) {
    return `${base}${req.originalUrl}`;
  }
  return `${req.protocol}://${req.get("host") ?? ""}${req.originalUrl}`;
}

function detectionTypeToLabel(detectionType: string): string {
  switch (detectionType) {
    case "POSSIBLE_FALL_IMPACT":
      return "Possible phone fall and impact";
    case "POSSIBLE_HARD_IMPACT":
      return "Possible sudden impact";
    case "TEST_AUTOSOS":
      return "Test AutoSOS phone drop/impact";
    default:
      return "Manual SOS";
  }
}

function buildFactsForAttempt(
  session: EmergencySessionState,
  attempt: CallAttemptState | null
): VerifiedEmergencyFacts {
  const liveLocationUrl = session.publicBaseUrl
    ? `${session.publicBaseUrl}/live/${encodeURIComponent(session.shareToken)}`
    : `/live/${encodeURIComponent(session.shareToken)}`;
  return {
    userName: session.userName,
    userPhone: session.userPhone,
    detectionTypeLabel: session.detectionTypeLabel,
    detectedAtIso: new Date(session.triggeredAtMillis).toISOString(),
    locationLabel: session.locationLabel,
    latitude: session.latitude,
    longitude: session.longitude,
    locationUpdatedAtIso: session.locationUpdatedAtMillis
      ? new Date(session.locationUpdatedAtMillis).toISOString()
      : null,
    liveLocationUrl,
    smsSent: Boolean(attempt?.smsSent),
    bloodGroup: session.bloodGroup,
    medicalNote: session.medicalNote,
    isTest: session.isTest,
    emergencyServicesContacted: false,
    contactName: attempt?.contactName ?? "Trusted contact",
  };
}

function mapTwilioCallStatus(raw: string): CallAttemptStatus {
  switch (raw.toLowerCase()) {
    case "queued":
    case "initiated":
      return "INITIATING";
    case "ringing":
      return "RINGING";
    case "in-progress":
      return "IN_PROGRESS";
    case "completed":
      return "COMPLETED";
    case "busy":
      return "BUSY";
    case "no-answer":
      return "NO_ANSWER";
    case "canceled":
      return "CANCELED";
    case "failed":
    default:
      return "FAILED";
  }
}

function mapExotelCallStatus(raw: string): CallAttemptStatus {
  switch (raw.toLowerCase()) {
    case "in-progress":
    case "answered":
      return "IN_PROGRESS";
    case "completed":
      return "COMPLETED";
    case "busy":
      return "BUSY";
    case "no-answer":
      return "NO_ANSWER";
    case "failed":
    default:
      return "FAILED";
  }
}

async function dispatchNextContactCall(
  session: EmergencySessionState
): Promise<void> {
  if (session.status !== "ACTIVE") return;
  if (session.acknowledgementStatus === "ACKNOWLEDGED") return;
  if (!session.aiCallingEnabled) return;

  const provider = getActiveVoiceProvider();

  while (session.nextContactIndex < session.attempts.length) {
    const attempt = session.attempts[session.nextContactIndex];
    session.nextContactIndex += 1;

    if (attempt.status !== "QUEUED") {
      continue;
    }

    if (!attempt.normalizedPhone) {
      attempt.status = "SKIPPED_BLOCKED";
      attempt.endedAtMillis = Date.now();
      attempt.updatedAtMillis = Date.now();
      continue;
    }

    const facts = buildFactsForAttempt(session, attempt);
    const liveLocationUrl = facts.liveLocationUrl;

    // Optional provider SMS carrying the secure live-location link
    if (session.sendSmsLink && provider.getConfigStatus().smsConfigured) {
      const prefix = session.isTest ? "[TEST ALERT] " : "EMERGENCY ALERT: ";
      const sender = session.userName || "A Suraksh user";
      const smsBody = `${prefix}${sender} triggered Suraksh (${session.detectionTypeLabel}). Location: ${session.locationLabel}. Live link: ${liveLocationUrl}`;
      const smsResult = await provider.sendSms({
        toPhone: attempt.normalizedPhone,
        body: smsBody,
      });
      attempt.smsSent = smsResult.ok;
      attempt.smsError = smsResult.errorMessage ?? "";
      facts.smsSent = smsResult.ok;
    }

    const wsToken = generateOpaqueToken(24);
    attempt.wsTokenHash = hashSecretToken(wsToken);
    const welcomeGreeting = buildWelcomeGreeting(facts);
    attempt.transcript.push({ speaker: "assistant", text: welcomeGreeting });

    const result = await provider.initiateOutboundCall({
      toPhone: attempt.normalizedPhone,
      sessionId: session.sessionId,
      attemptId: attempt.attemptId,
      wsToken,
      publicBaseUrl: session.publicBaseUrl,
      isTest: session.isTest,
      contactName: attempt.contactName,
      userName: session.userName,
      welcomeGreeting,
      liveLocationUrl,
    });

    const now = Date.now();
    attempt.provider = provider.id;
    attempt.providerCallSid = result.providerCallSid ?? "";
    attempt.status = result.initialStatus;
    attempt.errorMessage = result.errorMessage ?? "";
    attempt.updatedAtMillis = now;

    if (result.ok) {
      session.providerSummary = `${provider.displayName}: calling ${attempt.contactName} (priority #${attempt.priorityRank}).`;
      session.callStatus = recomputeSessionCallStatus(session);
      session.updatedAtMillis = now;
      return;
    }

    attempt.endedAtMillis = now;

    if (result.initialStatus === "UNCONFIGURED") {
      // Mark remaining queued attempts unconfigured as well so status is transparent
      for (let i = session.nextContactIndex; i < session.attempts.length; i++) {
        const rest = session.attempts[i];
        if (rest.status === "QUEUED") {
          rest.status = "UNCONFIGURED";
          rest.errorMessage = result.errorMessage ?? "";
          rest.endedAtMillis = now;
          rest.updatedAtMillis = now;
        }
      }
      session.nextContactIndex = session.attempts.length;
      session.providerSummary = result.errorMessage ?? `${provider.displayName} is not configured.`;
      session.callStatus = recomputeSessionCallStatus(session);
      session.updatedAtMillis = now;
      return;
    }

    // Immediate API failure on this contact: loop continues to try next prioritized contact
    session.providerSummary = `${provider.displayName}: call to ${attempt.contactName} failed (${attempt.errorMessage}).`;
  }

  session.callStatus = recomputeSessionCallStatus(session);
  session.updatedAtMillis = Date.now();
}

export function createAutoSosRouter() {
  const router = express.Router();
  const urlEncodedParser = express.urlencoded({ extended: false });

  // Public provider readiness (exposes missing env var names only, never values)
  router.get("/api/autosos/provider-status", (_req: Request, res: Response) => {
    const statuses = getAllProviderStatuses();
    res.json({
      ...statuses,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  // Trigger AutoSOS (or attach live-location + optional AI calls to an active SOS event)
  router.post("/api/autosos/trigger", async (req: Request, res: Response) => {
    let user;
    try {
      user = await authenticateBearerHeader(req.headers.authorization);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : "Unauthorized.",
      });
      return;
    }
    if (!user) {
      res.status(401).json({
        error: "Sign in with Google is required for backend AutoSOS calling and live-location links.",
      });
      return;
    }

    if (isRateLimited(user.uid)) {
      res.status(429).json({
        error: "Too many AutoSOS trigger requests in one minute. Please wait briefly.",
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const eventDocId = sanitizeId(body.eventDocId);
    const alertCode = clampString(body.alertCode, 32) || `SOS-${Math.floor(1000 + Math.random() * 9000)}`;
    const detectionType = clampString(body.detectionType, 40) || "POSSIBLE_FALL_IMPACT";
    const isTest = body.isTest === true || detectionType === "TEST_AUTOSOS";
    const aiCallingEnabled = body.aiCallingEnabled === true;
    const sendSmsLink = body.sendSmsLink !== false;
    const confidenceScore =
      typeof body.confidenceScore === "number" && Number.isFinite(body.confidenceScore)
        ? Math.min(100, Math.max(0, Math.round(body.confidenceScore)))
        : 0;

    // Idempotency: if already triggered for this eventDocId, return current snapshot
    const existing = getSessionByOwnerEvent(user.uid, eventDocId);
    if (existing) {
      res.json(toOwnerSessionSnapshot(existing));
      return;
    }

    const userProfile = (body.userProfile ?? {}) as Record<string, unknown>;
    const location = (body.location ?? {}) as Record<string, unknown>;
    const rawLat = location.latitude;
    const rawLng = location.longitude;
    const hasCoords =
      typeof rawLat === "number" &&
      typeof rawLng === "number" &&
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng) &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      rawLng >= -180 &&
      rawLng <= 180;
    const accuracyMeters =
      typeof location.accuracyMeters === "number" &&
      Number.isFinite(location.accuracyMeters) &&
      location.accuracyMeters >= 0
        ? Math.round(location.accuracyMeters)
        : null;

    const rawContacts = Array.isArray(body.contacts) ? body.contacts.slice(0, 10) : [];
    const now = Date.now();
    const provider = getActiveVoiceProvider();

    const attempts: CallAttemptState[] = [];
    if (aiCallingEnabled) {
      for (let i = 0; i < rawContacts.length; i++) {
        const c = (rawContacts[i] ?? {}) as Record<string, unknown>;
        const contactName = clampString(c.name, 120) || `Contact ${i + 1}`;
        const contactPhone = clampString(c.phone, 32);
        const contactRelation = clampString(c.relation, 60);
        const contactId = sanitizeId(c.id || `c-${i}`);
        const blocked = isBlockedEmergencyNumber(contactPhone);
        const normalized = blocked ? null : normalizeIndianPhoneE164(contactPhone);

        attempts.push({
          attemptId: sanitizeId(`att-${crypto.randomUUID().slice(0, 18)}`),
          contactId,
          contactName,
          contactRelation,
          contactPhone,
          normalizedPhone: normalized ?? "",
          priorityRank: i + 1,
          provider: provider.id,
          providerCallSid: "",
          status: normalized ? "QUEUED" : "SKIPPED_BLOCKED",
          smsSent: false,
          smsError: "",
          answeredAtMillis: 0,
          endedAtMillis: normalized ? 0 : now,
          durationSeconds: 0,
          acknowledged: false,
          acknowledgementNote: "",
          errorMessage: blocked
            ? "Emergency service shortcodes (such as 112/1091/181) cannot be dialed via programmable voice APIs in India. Use the phone dialer button instead."
            : normalized
            ? ""
            : "Phone number could not be formatted as a valid +91 / E.164 number.",
          isTest,
          wsTokenHash: "",
          transcript: [],
          createdAtMillis: now,
          updatedAtMillis: now,
        });
      }
    }

    const shareToken = generateOpaqueToken(32);
    const publicBaseUrl = resolvePublicBaseUrl(req);
    const session: EmergencySessionState = {
      sessionId: sanitizeId(`sess-${crypto.randomUUID()}`),
      eventDocId,
      alertCode,
      ownerUid: user.uid,
      userName: clampString(userProfile.name, 120) || user.name || "Suraksh User",
      userPhone: clampString(userProfile.phone, 32),
      bloodGroup: clampString(userProfile.bloodGroup, 16),
      medicalNote: clampString(userProfile.medicalNote, 300),
      detectionType,
      detectionTypeLabel: detectionTypeToLabel(detectionType),
      confidenceScore,
      isTest,
      triggeredAtMillis: now,
      resolvedAtMillis: 0,
      status: "ACTIVE",
      locationSharingStatus: "ACTIVE",
      locationLabel:
        clampString(location.addressLabel, 240) || "GPS unavailable",
      latitude: hasCoords ? Number(rawLat) : null,
      longitude: hasCoords ? Number(rawLng) : null,
      accuracyMeters,
      locationUpdatedAtMillis: now,
      shareToken,
      shareTokenHash: hashSecretToken(shareToken),
      publicBaseUrl,
      aiCallingEnabled,
      sendSmsLink,
      callStatus: aiCallingEnabled ? "PENDING" : isTest ? "TEST_ONLY" : "NOT_APPLICABLE",
      answeredByName: "",
      answeredByPhone: "",
      acknowledgementStatus: "NONE",
      acknowledgedByName: "",
      acknowledgedAtMillis: 0,
      acknowledgementNote: "",
      providerSummary: aiCallingEnabled
        ? attempts.length === 0
          ? "No emergency contacts saved to call."
          : `${provider.displayName}: preparing outbound call.`
        : "Automatic AI calling is disabled.",
      nextContactIndex: 0,
      attempts,
      updatedAtMillis: now,
    };

    saveEmergencySession(session);

    if (aiCallingEnabled && attempts.length > 0) {
      await dispatchNextContactCall(session);
    }

    res.status(201).json(toOwnerSessionSnapshot(session));
  });

  // Update live GPS location for an active AutoSOS event
  router.post(
    "/api/autosos/events/:eventId/location",
    async (req: Request, res: Response) => {
      let user;
      try {
        user = await authenticateBearerHeader(req.headers.authorization);
      } catch (err) {
        res.status(401).json({
          error: err instanceof Error ? err.message : "Unauthorized.",
        });
        return;
      }
      if (!user) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }

      const eventDocId = sanitizeId(req.params.eventId);
      const session = getSessionByOwnerEvent(user.uid, eventDocId);
      if (!session) {
        res.status(404).json({ error: "Active emergency session not found." });
        return;
      }
      if (session.status !== "ACTIVE") {
        res.status(409).json({ error: "Emergency session is already resolved." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const lat = body.latitude;
      const lng = body.longitude;
      if (
        typeof lat !== "number" ||
        typeof lng !== "number" ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        res.status(400).json({ error: "Valid latitude and longitude are required." });
        return;
      }

      const now = Date.now();
      session.latitude = lat;
      session.longitude = lng;
      session.accuracyMeters =
        typeof body.accuracyMeters === "number" &&
        Number.isFinite(body.accuracyMeters) &&
        body.accuracyMeters >= 0
          ? Math.round(body.accuracyMeters)
          : session.accuracyMeters;
      const label = clampString(body.addressLabel, 240);
      if (label) {
        session.locationLabel = label;
      }
      session.locationSharingStatus = "ACTIVE";
      session.locationUpdatedAtMillis = now;
      session.updatedAtMillis = now;

      broadcastLiveLocation(session);
      res.json({ ok: true, locationUpdatedAtMillis: now });
    }
  );

  // Resolve an active AutoSOS session and stop live location sharing
  router.post(
    "/api/autosos/events/:eventId/resolve",
    async (req: Request, res: Response) => {
      let user;
      try {
        user = await authenticateBearerHeader(req.headers.authorization);
      } catch (err) {
        res.status(401).json({
          error: err instanceof Error ? err.message : "Unauthorized.",
        });
        return;
      }
      if (!user) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }

      const eventDocId = sanitizeId(req.params.eventId);
      const session = getSessionByOwnerEvent(user.uid, eventDocId);
      if (!session) {
        res.json({ ok: true, alreadyCleared: true });
        return;
      }

      const now = Date.now();
      session.status = "RESOLVED";
      session.locationSharingStatus = "STOPPED";
      session.resolvedAtMillis = now;
      session.latitude = null;
      session.longitude = null;
      session.accuracyMeters = null;
      session.updatedAtMillis = now;

      for (const att of session.attempts) {
        if (att.status === "QUEUED") {
          att.status = "CANCELED";
          att.endedAtMillis = now;
          att.updatedAtMillis = now;
        }
      }

      broadcastLiveLocation(session);
      res.json({ ok: true, resolvedAtMillis: now });
    }
  );

  // Poll owner session status (call updates & acknowledgements)
  router.get(
    "/api/autosos/events/:eventId/status",
    async (req: Request, res: Response) => {
      let user;
      try {
        user = await authenticateBearerHeader(req.headers.authorization);
      } catch (err) {
        res.status(401).json({
          error: err instanceof Error ? err.message : "Unauthorized.",
        });
        return;
      }
      if (!user) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }

      const eventDocId = sanitizeId(req.params.eventId);
      const session = getSessionByOwnerEvent(user.uid, eventDocId);
      if (!session) {
        res.status(404).json({ error: "Emergency session not found." });
        return;
      }

      res.json(toOwnerSessionSnapshot(session));
    }
  );

  // AI Emergency Voice Assistant interactive test preview (no outbound call placed)
  router.post(
    "/api/autosos/assistant-preview",
    async (req: Request, res: Response) => {
      let user;
      try {
        user = await authenticateBearerHeader(req.headers.authorization);
      } catch (err) {
        res.status(401).json({
          error: err instanceof Error ? err.message : "Unauthorized.",
        });
        return;
      }
      if (!user) {
        res.status(401).json({
          error: "Sign in with Google to preview the AI Emergency Assistant.",
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const latestUtterance = clampString(body.message, 500);
      const rawHistory = Array.isArray(body.history) ? body.history.slice(-10) : [];
      const history: ConversationTurn[] = rawHistory
        .map((item) => {
          const obj = (item ?? {}) as Record<string, unknown>;
          const speaker: "assistant" | "contact" =
            obj.speaker === "assistant" ? "assistant" : "contact";
          return { speaker, text: clampString(obj.text, 400) };
        })
        .filter((t) => t.text.length > 0);

      const snapshot = (body.snapshot ?? {}) as Record<string, unknown>;
      const lat =
        typeof snapshot.latitude === "number" && Number.isFinite(snapshot.latitude)
          ? snapshot.latitude
          : null;
      const lng =
        typeof snapshot.longitude === "number" && Number.isFinite(snapshot.longitude)
          ? snapshot.longitude
          : null;

      const facts: VerifiedEmergencyFacts = {
        userName: clampString(snapshot.userName, 120) || user.name || "Suraksh User",
        userPhone: clampString(snapshot.userPhone, 32),
        detectionTypeLabel: "Possible phone fall and impact",
        detectedAtIso: new Date().toISOString(),
        locationLabel:
          clampString(snapshot.locationLabel, 240) || "GPS unavailable",
        latitude: lat,
        longitude: lng,
        locationUpdatedAtIso: new Date().toISOString(),
        liveLocationUrl: "",
        smsSent: false,
        bloodGroup: clampString(snapshot.bloodGroup, 16),
        medicalNote: clampString(snapshot.medicalNote, 300),
        isTest: true,
        emergencyServicesContacted: false,
        contactName: clampString(snapshot.contactName, 120) || "Emergency Contact",
      };

      if (body.init === true) {
        res.json({
          spokenReply: buildWelcomeGreeting(facts),
          acknowledged: false,
          acknowledgementSummary: "",
          shouldEndCall: false,
          usedFallback: false,
        });
        return;
      }

      if (!latestUtterance) {
        res.status(400).json({ error: "Enter a message or question to test." });
        return;
      }

      const dtmf =
        latestUtterance === "1" ||
        latestUtterance === "2" ||
        latestUtterance === "9"
          ? handleDtmfDigit(latestUtterance, facts)
          : null;
      if (dtmf) {
        res.json(dtmf);
        return;
      }

      try {
        const reply = await generateEmergencyAssistantReply({
          facts,
          history,
          latestUtterance,
          allowDeterministicFallbackOnLiveCall: false,
        });
        res.json(reply);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to reach Gemini API.";
        res.status(503).json({ error: message });
      }
    }
  );

  // Secure Live-Location Viewer (token-gated, no Google login required for contact)
  router.get("/api/live-location/:token", (req: Request, res: Response) => {
    const token = clampString(req.params.token, 160);
    const session = getSessionByShareToken(token);
    if (!session) {
      res.status(404).json({
        error: "This live-location link is invalid or has expired.",
      });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.json(toPublicLiveLocation(session));
  });

  // Real-time SSE stream for live-location viewer
  router.get(
    "/api/live-location/:token/stream",
    (req: Request, res: Response) => {
      const token = clampString(req.params.token, 160);
      const session = getSessionByShareToken(token);
      if (!session) {
        res.status(404).json({ error: "Invalid or expired live-location link." });
        return;
      }

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      res.write(`event: update\ndata: ${JSON.stringify(toPublicLiveLocation(session))}\n\n`);

      const unsubscribe = subscribeLiveLocation(session.sessionId, res);
      const keepAlive = setInterval(() => {
        try {
          res.write(": ping\n\n");
        } catch {
          clearInterval(keepAlive);
          unsubscribe();
        }
      }, 25_000);

      req.on("close", () => {
        clearInterval(keepAlive);
        unsubscribe();
      });
    }
  );

  // Contact acknowledgement via secure live-location page
  router.post(
    "/api/live-location/:token/acknowledge",
    (req: Request, res: Response) => {
      const token = clampString(req.params.token, 160);
      const session = getSessionByShareToken(token);
      if (!session) {
        res.status(404).json({ error: "Invalid or expired live-location link." });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const contactName = clampString(body.contactName, 120) || "Emergency Contact";
      const note =
        clampString(body.note, 240) || "Confirmed via secure live-location link.";
      const now = Date.now();

      session.acknowledgementStatus = "ACKNOWLEDGED";
      session.acknowledgedByName = contactName;
      session.acknowledgedAtMillis = now;
      session.acknowledgementNote = note;
      session.callStatus = recomputeSessionCallStatus(session);
      session.updatedAtMillis = now;

      for (const att of session.attempts) {
        if (att.status === "QUEUED") {
          att.status = "CANCELED";
          att.endedAtMillis = now;
          att.updatedAtMillis = now;
        }
      }

      broadcastLiveLocation(session);
      res.json(toPublicLiveLocation(session));
    }
  );

  // --- Twilio Webhooks ---
  router.post(
    "/api/voice/twilio/twiml",
    urlEncodedParser,
    (req: Request, res: Response) => {
      const signature = req.headers["x-twilio-signature"] as string | undefined;
      const fullUrl = getRequestFullUrl(req);
      if (!verifyTwilioSignature(signature, fullUrl, (req.body ?? {}) as Record<string, unknown>)) {
        res.status(403).type("text/plain").send("Invalid Twilio signature.");
        return;
      }

      const sessionId = sanitizeId(req.query.sessionId);
      const attemptId = sanitizeId(req.query.attemptId);
      const session = getSessionById(sessionId);
      const attempt = session?.attempts.find((a) => a.attemptId === attemptId);
      if (!session || !attempt) {
        res
          .status(200)
          .type("text/xml")
          .send(
            `<?xml version="1.0" encoding="UTF-8"?><Response><Say>This Suraksh alert session is no longer active. Goodbye.</Say><Hangup /></Response>`
          );
        return;
      }

      const facts = buildFactsForAttempt(session, attempt);
      const welcomeGreeting =
        attempt.transcript[0]?.text || buildWelcomeGreeting(facts);
      const baseUrl = session.publicBaseUrl || resolvePublicBaseUrl(req);
      const useRelay =
        (process.env.TWILIO_USE_CONVERSATION_RELAY ?? "true").toLowerCase() !==
        "false";

      if (useRelay && isSafePublicHttpsUrl(baseUrl)) {
        const wsToken = generateOpaqueToken(24);
        attempt.wsTokenHash = hashSecretToken(wsToken);
        const xml = buildTwilioConversationRelayTwiml({
          publicBaseUrl: baseUrl,
          sessionId: session.sessionId,
          attemptId: attempt.attemptId,
          wsToken,
          welcomeGreeting,
        });
        res.status(200).type("text/xml").send(xml);
        return;
      }

      const xml = buildTwilioGatherTwiml({
        publicBaseUrl: baseUrl,
        sessionId: session.sessionId,
        attemptId: attempt.attemptId,
        spokenText: welcomeGreeting,
        shouldEnd: false,
      });
      res.status(200).type("text/xml").send(xml);
    }
  );

  router.post(
    "/api/voice/twilio/gather",
    urlEncodedParser,
    async (req: Request, res: Response) => {
      const signature = req.headers["x-twilio-signature"] as string | undefined;
      const fullUrl = getRequestFullUrl(req);
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (!verifyTwilioSignature(signature, fullUrl, body)) {
        res.status(403).type("text/plain").send("Invalid Twilio signature.");
        return;
      }

      const sessionId = sanitizeId(req.query.sessionId);
      const attemptId = sanitizeId(req.query.attemptId);
      const session = getSessionById(sessionId);
      const attempt = session?.attempts.find((a) => a.attemptId === attemptId);
      if (!session || !attempt) {
        res
          .status(200)
          .type("text/xml")
          .send(
            `<?xml version="1.0" encoding="UTF-8"?><Response><Say>Goodbye.</Say><Hangup /></Response>`
          );
        return;
      }

      const digits = clampString(body.Digits, 8);
      const speech = clampString(body.SpeechResult, 500);
      const facts = buildFactsForAttempt(session, attempt);
      const baseUrl = session.publicBaseUrl || resolvePublicBaseUrl(req);

      let reply = digits ? handleDtmfDigit(digits, facts) : null;
      if (!reply) {
        const utterance = speech || digits;
        attempt.transcript.push({ speaker: "contact", text: utterance });
        reply = await generateEmergencyAssistantReply({
          facts,
          history: attempt.transcript.slice(0, -1),
          latestUtterance: utterance,
          allowDeterministicFallbackOnLiveCall: true,
        });
      }

      attempt.transcript.push({ speaker: "assistant", text: reply.spokenReply });
      const now = Date.now();
      if (reply.acknowledged) {
        attempt.acknowledged = true;
        attempt.status = "ACKNOWLEDGED";
        attempt.acknowledgementNote =
          reply.acknowledgementSummary || "Acknowledged during phone call.";
        session.acknowledgementStatus = "ACKNOWLEDGED";
        session.acknowledgedByName = attempt.contactName;
        session.acknowledgedAtMillis = now;
        session.acknowledgementNote = attempt.acknowledgementNote;
        broadcastLiveLocation(session);
      }
      attempt.updatedAtMillis = now;
      session.callStatus = recomputeSessionCallStatus(session);
      session.updatedAtMillis = now;

      const xml = buildTwilioGatherTwiml({
        publicBaseUrl: baseUrl,
        sessionId: session.sessionId,
        attemptId: attempt.attemptId,
        spokenText: reply.spokenReply,
        shouldEnd: reply.shouldEndCall,
      });
      res.status(200).type("text/xml").send(xml);
    }
  );

  router.post(
    "/api/voice/twilio/status",
    urlEncodedParser,
    async (req: Request, res: Response) => {
      const signature = req.headers["x-twilio-signature"] as string | undefined;
      const fullUrl = getRequestFullUrl(req);
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (!verifyTwilioSignature(signature, fullUrl, body)) {
        res.status(403).type("text/plain").send("Invalid Twilio signature.");
        return;
      }

      const sessionId = sanitizeId(req.query.sessionId);
      const attemptId = sanitizeId(req.query.attemptId);
      const session = getSessionById(sessionId);
      const attempt = session?.attempts.find((a) => a.attemptId === attemptId);
      if (!session || !attempt) {
        res.status(204).end();
        return;
      }

      const rawStatus = clampString(body.CallStatus, 40);
      const mapped = mapTwilioCallStatus(rawStatus);
      const now = Date.now();

      if (mapped === "IN_PROGRESS" && !attempt.answeredAtMillis) {
        attempt.answeredAtMillis = now;
        if (!session.answeredByName) {
          session.answeredByName = attempt.contactName;
          session.answeredByPhone = attempt.contactPhone;
        }
      }

      const duration = Number(body.CallDuration);
      if (Number.isFinite(duration) && duration >= 0) {
        attempt.durationSeconds = Math.round(duration);
      }

      if (attempt.status !== "ACKNOWLEDGED") {
        attempt.status = mapped;
      }
      if (
        mapped === "COMPLETED" ||
        mapped === "BUSY" ||
        mapped === "NO_ANSWER" ||
        mapped === "FAILED" ||
        mapped === "CANCELED"
      ) {
        attempt.endedAtMillis = now;
      }
      if (mapped === "FAILED") {
        attempt.errorMessage =
          clampString(body.ErrorMessage, 200) ||
          (body.ErrorCode ? `Twilio error ${String(body.ErrorCode)}` : "Call failed.");
      }

      attempt.updatedAtMillis = now;
      session.callStatus = recomputeSessionCallStatus(session);
      session.updatedAtMillis = now;

      const shouldEscalate =
        session.status === "ACTIVE" &&
        session.acknowledgementStatus !== "ACKNOWLEDGED" &&
        (mapped === "BUSY" ||
          mapped === "NO_ANSWER" ||
          mapped === "FAILED" ||
          mapped === "CANCELED" ||
          (mapped === "COMPLETED" && !attempt.acknowledged));

      if (shouldEscalate) {
        await dispatchNextContactCall(session);
      }

      res.status(204).end();
    }
  );

  // --- Exotel Webhook ---
  router.post(
    "/api/voice/exotel/status",
    urlEncodedParser,
    async (req: Request, res: Response) => {
      const providedToken =
        clampString(req.query.token, 128) ||
        clampString(req.headers["x-exotel-webhook-token"], 128);
      if (!verifyExotelWebhookToken(providedToken)) {
        res.status(403).type("text/plain").send("Invalid Exotel webhook token.");
        return;
      }

      const sessionId = sanitizeId(req.query.sessionId);
      const attemptId = sanitizeId(req.query.attemptId);
      const session = getSessionById(sessionId);
      const attempt = session?.attempts.find((a) => a.attemptId === attemptId);
      if (!session || !attempt) {
        res.status(204).end();
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawStatus = clampString(body.Status, 40);
      const mapped = mapExotelCallStatus(rawStatus);
      const now = Date.now();

      if (mapped === "IN_PROGRESS" && !attempt.answeredAtMillis) {
        attempt.answeredAtMillis = now;
        if (!session.answeredByName) {
          session.answeredByName = attempt.contactName;
          session.answeredByPhone = attempt.contactPhone;
        }
      }
      if (attempt.status !== "ACKNOWLEDGED") {
        attempt.status = mapped;
      }
      if (mapped !== "IN_PROGRESS") {
        attempt.endedAtMillis = now;
      }
      attempt.updatedAtMillis = now;
      session.callStatus = recomputeSessionCallStatus(session);
      session.updatedAtMillis = now;

      if (
        session.status === "ACTIVE" &&
        session.acknowledgementStatus !== "ACKNOWLEDGED" &&
        (mapped === "BUSY" || mapped === "NO_ANSWER" || mapped === "FAILED")
      ) {
        await dispatchNextContactCall(session);
      }

      res.status(204).end();
    }
  );

  return router;
}

export function attachConversationRelayWebSocket(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname !== "/api/voice/twilio/conversation-relay") {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", (ws: WebSocket) => {
    let boundSession: EmergencySessionState | null = null;
    let boundAttempt: CallAttemptState | null = null;

    const authTimeout = setTimeout(() => {
      if (!boundSession) {
        ws.close(1008, "Setup authentication timeout");
      }
    }, 10_000);

    ws.on("message", async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString("utf8")) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === "string" ? msg.type : "";

      if (type === "setup") {
        clearTimeout(authTimeout);
        const params = (msg.customParameters ?? {}) as Record<string, unknown>;
        const sessionId = sanitizeId(params.sessionId);
        const attemptId = sanitizeId(params.attemptId);
        const wsToken = clampString(params.wsToken, 160);
        const session = getSessionById(sessionId);
        const attempt = session?.attempts.find((a) => a.attemptId === attemptId);

        if (
          !session ||
          !attempt ||
          !safeTokenEqualsHash(wsToken, attempt.wsTokenHash)
        ) {
          ws.close(1008, "Unauthorized ConversationRelay session");
          return;
        }

        // Single-use token rotation after binding
        attempt.wsTokenHash = "";
        boundSession = session;
        boundAttempt = attempt;
        const now = Date.now();
        if (!attempt.answeredAtMillis) {
          attempt.answeredAtMillis = now;
        }
        attempt.status = "IN_PROGRESS";
        attempt.updatedAtMillis = now;
        if (!session.answeredByName) {
          session.answeredByName = attempt.contactName;
          session.answeredByPhone = attempt.contactPhone;
        }
        session.callStatus = recomputeSessionCallStatus(session);
        session.updatedAtMillis = now;
        return;
      }

      if (!boundSession || !boundAttempt) {
        ws.close(1008, "Session not initialized");
        return;
      }

      const facts = buildFactsForAttempt(boundSession, boundAttempt);

      if (type === "dtmf") {
        const digit = clampString(msg.digit, 4);
        const dtmfReply = handleDtmfDigit(digit, facts);
        if (!dtmfReply) return;
        const now = Date.now();
        boundAttempt.transcript.push({
          speaker: "contact",
          text: `[Pressed ${digit}]`,
        });
        boundAttempt.transcript.push({
          speaker: "assistant",
          text: dtmfReply.spokenReply,
        });
        if (dtmfReply.acknowledged) {
          boundAttempt.acknowledged = true;
          boundAttempt.status = "ACKNOWLEDGED";
          boundAttempt.acknowledgementNote = dtmfReply.acknowledgementSummary;
          boundSession.acknowledgementStatus = "ACKNOWLEDGED";
          boundSession.acknowledgedByName = boundAttempt.contactName;
          boundSession.acknowledgedAtMillis = now;
          boundSession.acknowledgementNote = dtmfReply.acknowledgementSummary;
          broadcastLiveLocation(boundSession);
        }
        boundAttempt.updatedAtMillis = now;
        boundSession.callStatus = recomputeSessionCallStatus(boundSession);
        boundSession.updatedAtMillis = now;

        ws.send(
          JSON.stringify({
            type: "text",
            token: dtmfReply.spokenReply,
            last: true,
          })
        );
        if (dtmfReply.shouldEndCall) {
          setTimeout(() => {
            try {
              ws.send(JSON.stringify({ type: "end" }));
            } catch {
              // Ignore closed socket
            }
          }, 3000);
        }
        return;
      }

      if (type === "prompt") {
        const voicePrompt = clampString(msg.voicePrompt, 600);
        if (!voicePrompt) return;
        const prior = [...boundAttempt.transcript];
        boundAttempt.transcript.push({ speaker: "contact", text: voicePrompt });

        try {
          const reply = await generateEmergencyAssistantReply({
            facts,
            history: prior,
            latestUtterance: voicePrompt,
            allowDeterministicFallbackOnLiveCall: true,
          });
          const now = Date.now();
          boundAttempt.transcript.push({
            speaker: "assistant",
            text: reply.spokenReply,
          });
          if (reply.acknowledged) {
            boundAttempt.acknowledged = true;
            boundAttempt.status = "ACKNOWLEDGED";
            boundAttempt.acknowledgementNote =
              reply.acknowledgementSummary || "Acknowledged verbally during call.";
            boundSession.acknowledgementStatus = "ACKNOWLEDGED";
            boundSession.acknowledgedByName = boundAttempt.contactName;
            boundSession.acknowledgedAtMillis = now;
            boundSession.acknowledgementNote = boundAttempt.acknowledgementNote;
            broadcastLiveLocation(boundSession);
          }
          boundAttempt.updatedAtMillis = now;
          boundSession.callStatus = recomputeSessionCallStatus(boundSession);
          boundSession.updatedAtMillis = now;

          ws.send(
            JSON.stringify({
              type: "text",
              token: reply.spokenReply,
              last: true,
            })
          );
          if (reply.shouldEndCall) {
            setTimeout(() => {
              try {
                ws.send(JSON.stringify({ type: "end" }));
              } catch {
                // Ignore closed socket
              }
            }, 3000);
          }
        } catch {
          ws.send(
            JSON.stringify({
              type: "text",
              token: `${buildLocationSummarySentence(
                facts
              )} Please press 1 to confirm you received this emergency alert.`,
              last: true,
            })
          );
        }
        return;
      }

      if (type === "error") {
        console.error(
          "[Suraksh AutoSOS] ConversationRelay error:",
          clampString(msg.description, 240)
        );
      }
    });

    ws.on("close", () => {
      clearTimeout(authTimeout);
    });
  });
}
