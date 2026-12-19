import crypto from "crypto";
import {
  INDIA_VOICE_COMPLIANCE_NOTES,
  isSafePublicHttpsUrl,
  type OutboundCallRequest,
  type OutboundCallResult,
  type OutboundSmsRequest,
  type OutboundSmsResult,
  type ProviderConfigStatus,
  type VoiceProvider,
} from "./types.ts";

function getExotelEnv() {
  const rawSubdomain = (process.env.EXOTEL_SUBDOMAIN ?? "api.exotel.com").trim();
  const safeSubdomain =
    rawSubdomain === "api.in.exotel.com" || rawSubdomain === "api.exotel.com"
      ? rawSubdomain
      : "api.exotel.com";

  return {
    accountSid: (process.env.EXOTEL_ACCOUNT_SID ?? "").trim(),
    apiKey: (process.env.EXOTEL_API_KEY ?? "").trim(),
    apiToken: (process.env.EXOTEL_API_TOKEN ?? "").trim(),
    subdomain: safeSubdomain,
    callerId: (process.env.EXOTEL_CALLER_ID ?? "").trim(),
    appId: (process.env.EXOTEL_APP_ID ?? "").trim(),
    smsSenderId: (process.env.EXOTEL_SMS_SENDER_ID ?? "").trim(),
    dltEntityId: (process.env.EXOTEL_DLT_ENTITY_ID ?? "").trim(),
    dltTemplateId: (process.env.EXOTEL_DLT_TEMPLATE_ID ?? "").trim(),
    webhookToken: (process.env.EXOTEL_WEBHOOK_TOKEN ?? "").trim(),
  };
}

export function verifyExotelWebhookToken(provided: string | undefined): boolean {
  const expected = getExotelEnv().webhookToken;
  if (!expected) return false;
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Exotel v1 Connect-to-Flow adapter (licensed India VNO option for domestic
 * media anchoring, ExoPhone/160-series caller IDs, and DLT compliance).
 * Connects the recipient to a configured Exotel AppBuilder flow (which can host
 * Exotel Voicebot / Streamlet / IVR applet pointing back to Suraksh).
 */
export class ExotelVoiceProvider implements VoiceProvider {
  readonly id = "exotel" as const;
  readonly displayName = "Exotel (India Cloud Telephony)";

  getConfigStatus(): ProviderConfigStatus {
    const env = getExotelEnv();
    const missingEnvVars: string[] = [];
    if (!env.accountSid) missingEnvVars.push("EXOTEL_ACCOUNT_SID");
    if (!env.apiKey) missingEnvVars.push("EXOTEL_API_KEY");
    if (!env.apiToken) missingEnvVars.push("EXOTEL_API_TOKEN");
    if (!env.callerId) missingEnvVars.push("EXOTEL_CALLER_ID");
    if (!env.appId) missingEnvVars.push("EXOTEL_APP_ID");

    const smsConfigured =
      Boolean(env.accountSid && env.apiKey && env.apiToken) &&
      Boolean(env.smsSenderId && env.dltEntityId && env.dltTemplateId);

    return {
      provider: this.id,
      displayName: this.displayName,
      configured: missingEnvVars.length === 0,
      smsConfigured,
      conversationRelayEnabled: false,
      missingEnvVars,
      optionalSmsEnvVars: [
        "EXOTEL_SMS_SENDER_ID",
        "EXOTEL_DLT_ENTITY_ID",
        "EXOTEL_DLT_TEMPLATE_ID",
        "EXOTEL_WEBHOOK_TOKEN",
      ],
      webhookValidationEnabled: Boolean(env.webhookToken),
      indiaComplianceNotes: INDIA_VOICE_COMPLIANCE_NOTES,
    };
  }

  async initiateOutboundCall(
    req: OutboundCallRequest
  ): Promise<OutboundCallResult> {
    const env = getExotelEnv();
    const status = this.getConfigStatus();
    if (!status.configured) {
      return {
        ok: false,
        initialStatus: "UNCONFIGURED",
        errorMessage: `Exotel is not configured. Missing environment variables: ${status.missingEnvVars.join(
          ", "
        )}.`,
      };
    }

    if (!isSafePublicHttpsUrl(req.publicBaseUrl)) {
      return {
        ok: false,
        initialStatus: "FAILED",
        errorMessage:
          "Exotel requires a publicly reachable HTTPS APP_URL for status callbacks.",
      };
    }

    const tokenParam = env.webhookToken
      ? `&token=${encodeURIComponent(env.webhookToken)}`
      : "";
    const statusCallbackUrl = `${req.publicBaseUrl}/api/voice/exotel/status?sessionId=${encodeURIComponent(
      req.sessionId
    )}&attemptId=${encodeURIComponent(req.attemptId)}${tokenParam}`;

    const flowUrl = `http://my.exotel.com/${encodeURIComponent(
      env.accountSid
    )}/exoml/start_voice/${encodeURIComponent(env.appId)}`;

    const form = new URLSearchParams();
    form.set("From", req.toPhone);
    form.set("CallerId", env.callerId);
    form.set("Url", flowUrl);
    form.set("CallType", "trans");
    form.set("StatusCallback", statusCallbackUrl);
    form.append("StatusCallbackEvents[0]", "terminal");
    form.append("StatusCallbackEvents[1]", "answered");
    form.set("StatusCallbackContentType", "application/json");
    form.set(
      "CustomField",
      JSON.stringify({
        sessionId: req.sessionId,
        attemptId: req.attemptId,
        isTest: req.isTest,
      })
    );

    const apiUrl = `https://${env.subdomain}/v1/Accounts/${encodeURIComponent(
      env.accountSid
    )}/Calls/connect.json`;
    const authHeader =
      "Basic " +
      Buffer.from(`${env.apiKey}:${env.apiToken}`, "utf8").toString("base64");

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
        Call?: { Sid?: string };
        RestException?: { Message?: string };
      };

      const sid = payload.Call?.Sid;
      if (!response.ok || !sid) {
        return {
          ok: false,
          initialStatus: "FAILED",
          errorMessage:
            payload.RestException?.Message || `Exotel HTTP ${response.status}`,
        };
      }

      return {
        ok: true,
        providerCallSid: sid,
        initialStatus: "INITIATING",
      };
    } catch (err) {
      return {
        ok: false,
        initialStatus: "FAILED",
        errorMessage:
          err instanceof Error
            ? `Exotel request failed: ${err.message}`
            : "Exotel request failed.",
      };
    }
  }

  async sendSms(req: OutboundSmsRequest): Promise<OutboundSmsResult> {
    const env = getExotelEnv();
    if (
      !env.accountSid ||
      !env.apiKey ||
      !env.apiToken ||
      !env.smsSenderId ||
      !env.dltEntityId ||
      !env.dltTemplateId
    ) {
      return {
        ok: false,
        errorMessage: "Exotel DLT SMS credentials are not configured.",
      };
    }

    const form = new URLSearchParams();
    form.set("From", env.smsSenderId);
    form.set("To", req.toPhone);
    form.set("Body", req.body.slice(0, 1000));
    form.set("DltEntityId", env.dltEntityId);
    form.set("DltTemplateId", env.dltTemplateId);
    form.set("SmsType", "transactional");

    const apiUrl = `https://${env.subdomain}/v1/Accounts/${encodeURIComponent(
      env.accountSid
    )}/Sms/send.json`;
    const authHeader =
      "Basic " +
      Buffer.from(`${env.apiKey}:${env.apiToken}`, "utf8").toString("base64");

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
        SMSMessage?: { Sid?: string };
        RestException?: { Message?: string };
      };
      if (!response.ok || !payload.SMSMessage?.Sid) {
        return {
          ok: false,
          errorMessage:
            payload.RestException?.Message || `Exotel SMS HTTP ${response.status}`,
        };
      }
      return { ok: true, providerMessageSid: payload.SMSMessage.Sid };
    } catch (err) {
      return {
        ok: false,
        errorMessage:
          err instanceof Error ? err.message : "Exotel SMS request failed.",
      };
    }
  }
}
