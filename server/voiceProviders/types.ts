export type VoiceProviderId = "twilio" | "exotel";

export interface ProviderConfigStatus {
  provider: VoiceProviderId;
  displayName: string;
  configured: boolean;
  smsConfigured: boolean;
  conversationRelayEnabled: boolean;
  missingEnvVars: string[];
  optionalSmsEnvVars: string[];
  webhookValidationEnabled: boolean;
  indiaComplianceNotes: string[];
}

export interface OutboundCallRequest {
  toPhone: string;
  sessionId: string;
  attemptId: string;
  wsToken: string;
  publicBaseUrl: string;
  isTest: boolean;
  contactName: string;
  userName: string;
  welcomeGreeting: string;
  liveLocationUrl: string;
}

export interface OutboundCallResult {
  ok: boolean;
  providerCallSid?: string;
  initialStatus: "INITIATING" | "FAILED" | "UNCONFIGURED";
  errorMessage?: string;
}

export interface OutboundSmsRequest {
  toPhone: string;
  body: string;
}

export interface OutboundSmsResult {
  ok: boolean;
  providerMessageSid?: string;
  errorMessage?: string;
}

export interface VoiceProvider {
  readonly id: VoiceProviderId;
  readonly displayName: string;
  getConfigStatus(): ProviderConfigStatus;
  initiateOutboundCall(req: OutboundCallRequest): Promise<OutboundCallResult>;
  sendSms(req: OutboundSmsRequest): Promise<OutboundSmsResult>;
}

/**
 * Official emergency service numbers that MUST NOT be dialed via automated
 * programmable voice providers (prohibited in India / no PSAP routing).
 */
const BLOCKED_EMERGENCY_NUMBERS = new Set([
  "100",
  "101",
  "102",
  "108",
  "112",
  "139",
  "181",
  "911",
  "999",
  "000",
  "1090",
  "1091",
  "1098",
  "1930",
]);

export function normalizeIndianPhoneE164(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  if (BLOCKED_EMERGENCY_NUMBERS.has(digits)) {
    return null;
  }

  // Standard 10-digit Indian mobile number
  if (!hasPlus && digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  // Leading 0 + 10-digit Indian mobile number
  if (!hasPlus && digits.length === 11 && /^0[6-9]\d{9}$/.test(digits)) {
    return `+91${digits.slice(1)}`;
  }
  // 91 + 10-digit Indian number without leading +
  if (!hasPlus && digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }
  // Explicit E.164 international format (+ followed by 8..15 digits)
  if (hasPlus && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export function isBlockedEmergencyNumber(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  return BLOCKED_EMERGENCY_NUMBERS.has(digits);
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function isSafePublicHttpsUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const INDIA_VOICE_COMPLIANCE_NOTES: string[] = [
  "Automated AI calls are restricted to saved personal emergency contacts. Direct calls to Indian emergency services (112, 100, 108, 1091, 181) are blocked on programmable voice APIs because Twilio and similar providers do not support India PSAP emergency routing.",
  "Under TRAI TCCCPR rules, automated/AI outbound calls are classified as A2P traffic: you must use a permitted caller ID / approved number series (e.g. 160-series for service/transactional alerts where eligible) and obtain recipient consent from saved contacts before enabling automated calls.",
  "Indian carriers actively filter or block unverified or arbitrary 10-digit mobile caller IDs. For Indian domestic routing with media anchoring and DLT compliance, a licensed Indian VNO provider such as Exotel (configured via VOICE_PROVIDER=exotel) or Twilio with approved India-compliant trunking/number is recommended.",
  "Automated SMS to +91 numbers requires DLT Principal Entity and approved message template registration under TRAI rules.",
];
