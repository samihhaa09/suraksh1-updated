import crypto from "crypto";
import {
  INDIA_VOICE_COMPLIANCE_NOTES,
  escapeXml,
  isSafePublicHttpsUrl,
  type OutboundCallRequest,
  type OutboundCallResult,
  type OutboundSmsRequest,
  type OutboundSmsResult,
  type ProviderConfigStatus,
  type VoiceProvider,
} from "./types.ts";

function getTwilioEnv() {
  return {
    accountSid: (process.env.TWILIO_ACCOUNT_SID ?? "").trim(),
    authToken: (process.env.TWILIO_AUTH_TOKEN ?? "").trim(),
    fromNumber: (process.env.TWILIO_FROM_NUMBER ?? "").trim(),
    smsFrom: (process.env.TWILIO_SMS_FROM ?? process.env.TWILIO_FROM_NUMBER ?? "").trim(),
    messagingServiceSid: (process.env.TWILIO_MESSAGING_SERVICE_SID ?? "").trim(),
    useConversationRelay:
      (process.env.TWILIO_USE_CONVERSATION_RELAY ?? "true").trim().toLowerCase() !==
      "false",
    voiceLanguage: (process.env.TWILIO_VOICE_LANGUAGE ?? "en-IN").trim() || "en-IN",
    relayVoice:
      (process.env.TWILIO_CONVERSATION_RELAY_VOICE ?? "en-IN-Journey-F").trim() ||
      "en-IN-Journey-F",
  };
}

export function computeTwilioSignature(
  authToken: string,
  fullUrl: string,
  params: Record<string, unknown>
): string {
  const sortedKeys = Object.keys(params).sort();
  let data = fullUrl;
  for (const key of sortedKeys) {
    const val = params[key];
    data += key + (typeof val === "string" ? val : String(val ?? ""));
  }
  return crypto.createHmac("sha1", authToken).update(Buffer.from(data, "utf8")).digest("base64");
}

export function verifyTwilioSignature(
  signatureHeader: string | undefined,
  fullUrl: string,
  params: Record<string, unknown>
): boolean {
  const { authToken } = getTwilioEnv();
  if (!authToken || !signatureHeader) return false;
  const expected = computeTwilioSignature(authToken, fullUrl, params);
  const sigBuf = Buffer.from(signatureHeader, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function buildTwilioConversationRelayTwiml(options: {
  publicBaseUrl: string;
  sessionId: string;
  attemptId: string;
  wsToken: string;
  welcomeGreeting: string;
}): string {
  const { voiceLanguage, relayVoice } = getTwilioEnv();
  const wsBase = options.publicBaseUrl.replace(/^https:\/\//i, "wss://");
  const wsUrl = `${wsBase}/api/voice/twilio/conversation-relay`;

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<Response>`,
    `  <Connect>`,
    `    <ConversationRelay url="${escapeXml(wsUrl)}" welcomeGreeting="${escapeXml(
      options.welcomeGreeting
    )}" language="${escapeXml(voiceLanguage)}" voice="${escapeXml(
      relayVoice
    )}" dtmfDetection="true" interruptible="true">`,
    `      <Parameter name="sessionId" value="${escapeXml(options.sessionId)}" />`,
    `      <Parameter name="attemptId" value="${escapeXml(options.attemptId)}" />`,
    `      <Parameter name="wsToken" value="${escapeXml(options.wsToken)}" />`,
    `    </ConversationRelay>`,
    `  </Connect>`,
    `</Response>`,
  ].join("\n");
}

export function buildTwilioGatherTwiml(options: {
  publicBaseUrl: string;
  sessionId: string;
  attemptId: string;
  spokenText: string;
  shouldEnd: boolean;
}): string {
  const { voiceLanguage } = getTwilioEnv();
  if (options.shouldEnd) {
    return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<Response>`,
      `  <Say language="${escapeXml(voiceLanguage)}">${escapeXml(options.spokenText)}</Say>`,
      `  <Hangup />`,
      `</Response>`,
    ].join("\n");
  }

  const actionUrl = `${options.publicBaseUrl}/api/voice/twilio/gather?sessionId=${encodeURIComponent(
    options.sessionId
  )}&attemptId=${encodeURIComponent(options.attemptId)}`;

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<Response>`,
    `  <Gather input="dtmf speech" numDigits="1" timeout="7" speechTimeout="auto" language="${escapeXml(
      voiceLanguage
    )}" action="${escapeXml(actionUrl)}" method="POST">`,
    `    <Say language="${escapeXml(voiceLanguage)}">${escapeXml(options.spokenText)}</Say>`,
    `  </Gather>`,
    `  <Say language="${escapeXml(
      voiceLanguage
    )}">I did not hear a response. Please check on the user immediately and open the live location link if received. Goodbye.</Say>`,
    `  <Hangup />`,
    `</Response>`,
  ].join("\n");
}

export class TwilioVoiceProvider implements VoiceProvider {
  readonly id = "twilio" as const;
  readonly displayName = "Twilio Programmable Voice";

  getConfigStatus(): ProviderConfigStatus {
    const env = getTwilioEnv();
    const missingEnvVars: string[] = [];
    if (!env.accountSid) missingEnvVars.push("TWILIO_ACCOUNT_SID");
    if (!env.authToken) missingEnvVars.push("TWILIO_AUTH_TOKEN");
    if (!env.fromNumber) missingEnvVars.push("TWILIO_FROM_NUMBER");

    const smsConfigured =
      missingEnvVars.length === 0 &&
      Boolean(env.messagingServiceSid || env.smsFrom);

    return {
      provider: this.id,
      displayName: this.displayName,
      configured: missingEnvVars.length === 0,
      smsConfigured,
      conversationRelayEnabled: env.useConversationRelay,
      missingEnvVars,
      optionalSmsEnvVars: ["TWILIO_SMS_FROM", "TWILIO_MESSAGING_SERVICE_SID"],
      webhookValidationEnabled: Boolean(env.authToken),
      indiaComplianceNotes: INDIA_VOICE_COMPLIANCE_NOTES,
    };
  }

  async initiateOutboundCall(
    req: OutboundCallRequest
  ): Promise<OutboundCallResult> {
    const env = getTwilioEnv();
    const status = this.getConfigStatus();
    if (!status.configured) {
      return {
        ok: false,
        initialStatus: "UNCONFIGURED",
        errorMessage: `Twilio is not configured. Missing environment variables: ${status.missingEnvVars.join(
          ", "
        )}.`,
      };
    }

    if (!isSafePublicHttpsUrl(req.publicBaseUrl)) {
      return {
        ok: false,
        initialStatus: "FAILED",
        errorMessage:
          "Twilio requires a publicly reachable HTTPS APP_URL for voice webhooks and status callbacks.",
      };
    }

    const twimlUrl = `${req.publicBaseUrl}/api/voice/twilio/twiml?sessionId=${encodeURIComponent(
      req.sessionId
    )}&attemptId=${encodeURIComponent(req.attemptId)}`;
    const statusCallbackUrl = `${req.publicBaseUrl}/api/voice/twilio/status?sessionId=${encodeURIComponent(
      req.sessionId
    )}&attemptId=${encodeURIComponent(req.attemptId)}`;

    const form = new URLSearchParams();
    form.set("To", req.toPhone);
    form.set("From", env.fromNumber);
    form.set("Url", twimlUrl);
    form.set("Method", "POST");
    form.set("StatusCallback", statusCallbackUrl);
    form.set("StatusCallbackMethod", "POST");
    form.append("StatusCallbackEvent", "initiated");
    form.append("StatusCallbackEvent", "ringing");
    form.append("StatusCallbackEvent", "answered");
    form.append("StatusCallbackEvent", "completed");
    form.set("Timeout", "28");

    const apiUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
      env.accountSid
    )}/Calls.json`;
    const authHeader =
      "Basic " +
      Buffer.from(`${env.accountSid}:${env.authToken}`, "utf8").toString("base64");

    try {
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: form.toString(),
        signal: AbortSignal.timeout(12000),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        sid?: string;
        message?: string;
        code?: number;
      };

      if (!response.ok || !payload.sid) {
        const detail = payload.message
          ? `${payload.message}${payload.code ? ` (code ${payload.code})` : ""}`
          : `Twilio HTTP ${response.status}`;
        return {
          ok: false,
          initialStatus: "FAILED",
          errorMessage: detail,
        };
      }

      return {
        ok: true,
        providerCallSid: payload.sid,
        initialStatus: "INITIATING",
      };
    } catch (err) {
      return {
        ok: false,
        initialStatus: "FAILED",
        errorMessage:
          err instanceof Error
            ? `Twilio request failed: ${err.message}`
            : "Twilio request failed.",
      };
    }
  }

  async sendSms(req: OutboundSmsRequest): Promise<OutboundSmsResult> {
    const env = getTwilioEnv();
    if (!env.accountSid || !env.authToken || (!env.messagingServiceSid && !env.smsFrom)) {
      return {
        ok: false,
        errorMessage: "Twilio SMS credentials are not configured.",
      };
    }

    const form = new URLSearchParams();
    form.set("To", req.toPhone);
    form.set("Body", req.body.slice(0, 1000));
    if (env.messagingServiceSid) {
      form.set("MessagingServiceSid", env.messagingServiceSid);
    } else {
      form.set("From", env.smsFrom);
    }

    const apiUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
      env.accountSid
    )}/Messages.json`;
    const authHeader =
      "Basic " +
      Buffer.from(`${env.accountSid}:${env.authToken}`, "utf8").toString("base64");

    try {
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: form.toString(),
        signal: AbortSignal.timeout(10000),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        sid?: string;
        message?: string;
      };
      if (!response.ok || !payload.sid) {
        return {
          ok: false,
          errorMessage: payload.message || `Twilio SMS HTTP ${response.status}`,
        };
      }
      return { ok: true, providerMessageSid: payload.sid };
    } catch (err) {
      return {
        ok: false,
        errorMessage:
          err instanceof Error ? err.message : "Twilio SMS request failed.",
      };
    }
  }
}
