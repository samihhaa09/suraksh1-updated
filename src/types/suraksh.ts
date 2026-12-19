export type SafeHerDestination =
  | "home"
  | "contacts"
  | "journey"
  | "map"
  | "profile";

export type TransportMode = "CAB" | "METRO" | "WALK" | "BUS";

export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  CAB: "Cab / Auto",
  METRO: "Metro",
  WALK: "Walking",
  BUS: "Bus",
};

export type SafetyPlaceCategory =
  | "ALL"
  | "POLICE"
  | "SAFE_ZONE"
  | "METRO"
  | "WELL_LIT"
  | "CAUTION";

export const SAFETY_PLACE_CATEGORY_LABELS: Record<SafetyPlaceCategory, string> = {
  ALL: "All",
  POLICE: "Police",
  SAFE_ZONE: "Safe Zone",
  METRO: "Transit",
  WELL_LIT: "Well-Lit",
  CAUTION: "Caution",
};

export type SosCallTarget =
  | "PRIMARY_CONTACT"
  | "HELPLINE_112"
  | "HELPLINE_1091"
  | "HELPLINE_181"
  | "SPECIFIC_CONTACT";

export const SOS_CALL_TARGET_LABELS: Record<SosCallTarget, string> = {
  PRIMARY_CONTACT: "Primary Contact",
  HELPLINE_112: "112 Emergency",
  HELPLINE_1091: "1091 Women",
  HELPLINE_181: "181 Sakhi",
  SPECIFIC_CONTACT: "Chosen Contact",
};

export interface EmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  isPrimary: boolean;
  autoShareLocation: boolean;
  createdAt: number;
}

export interface SmartJourney {
  id: string;
  origin: string;
  destination: string;
  transportMode: TransportMode;
  vehicleNumber: string;
  durationMinutes: number;
  startTimeMillis: number;
  remainingSeconds: number;
  checkInIntervalMinutes: number;
  lastCheckInMillis: number;
  isActive: boolean;
}

export interface PastJourney {
  id: string;
  origin: string;
  destination: string;
  mode: TransportMode;
  vehicleNumber: string;
  durationMinutes: number;
  completedAtMillis: number;
}

export interface SafetyPlace {
  id: string;
  name: string;
  category: SafetyPlaceCategory;
  latitude: number | null;
  longitude: number | null;
  addressNote: string;
  isCaution: boolean;
  createdAt: number;
}

export interface DeviceLocation {
  latitude: number;
  longitude: number;
  addressLabel: string;
  updatedAtMillis: number;
}

export type AutoSosSensitivity = "LOW" | "MEDIUM" | "HIGH";

export type AutoSosDetectionType =
  | "MANUAL_SOS"
  | "POSSIBLE_FALL_IMPACT"
  | "POSSIBLE_HARD_IMPACT"
  | "TEST_AUTOSOS";

export const DETECTION_TYPE_LABELS: Record<AutoSosDetectionType, string> = {
  MANUAL_SOS: "Manual SOS",
  POSSIBLE_FALL_IMPACT: "Possible phone fall & impact",
  POSSIBLE_HARD_IMPACT: "Possible sudden impact",
  TEST_AUTOSOS: "Test AutoSOS",
};

export type AutoSosCallStatus =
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

export const CALL_STATUS_LABELS: Record<AutoSosCallStatus, string> = {
  NOT_APPLICABLE: "Not enabled",
  PENDING: "Queued",
  INITIATING: "Dialing",
  RINGING: "Ringing",
  IN_PROGRESS: "AI assistant speaking",
  ANSWERED: "Answered",
  ACKNOWLEDGED: "Acknowledged",
  NO_ANSWER: "No answer",
  BUSY: "Busy",
  FAILED: "Failed",
  UNCONFIGURED: "Provider not configured",
  TEST_ONLY: "Test only (no call)",
};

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

export const TERMINAL_CALL_ATTEMPT_STATUSES: ReadonlySet<CallAttemptStatus> = new Set([
  "COMPLETED",
  "ACKNOWLEDGED",
  "NO_ANSWER",
  "BUSY",
  "FAILED",
  "CANCELED",
  "UNCONFIGURED",
  "SKIPPED_BLOCKED",
]);

export type AutoSosAcknowledgementStatus = "NONE" | "ACKNOWLEDGED" | "DECLINED";

export type LocationSharingStatus = "ACTIVE" | "STOPPED" | "UNAVAILABLE";

export interface SosAlertEvent {
  id: string;
  docId?: string;
  triggeredAtMillis: number;
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  notifiedContactsSummary: string;
  isActive: boolean;
  detectionType?: AutoSosDetectionType;
  isTest?: boolean;
  confidenceScore?: number;
  callStatus?: AutoSosCallStatus;
  answeredByName?: string;
  answeredByPhone?: string;
  acknowledgementStatus?: AutoSosAcknowledgementStatus;
  acknowledgedByName?: string;
  acknowledgedAtMillis?: number;
  acknowledgementNote?: string;
  locationSharingStatus?: LocationSharingStatus;
  locationUpdatedAtMillis?: number;
  liveShareToken?: string;
  resolvedAtMillis?: number;
  providerSummary?: string;
}

export interface AutoSosSettings {
  enabled: boolean;
  aiCallingEnabled: boolean;
  immediateCallingMode: boolean;
  cancellationSeconds: number;
  sensitivity: AutoSosSensitivity;
  testMode: boolean;
  sendSmsLink: boolean;
  keepScreenAwake: boolean;
  contactPriorityOrder: string[];
}

export const DEFAULT_AUTOSOS_SETTINGS: AutoSosSettings = {
  enabled: false,
  aiCallingEnabled: false,
  immediateCallingMode: false,
  cancellationSeconds: 10,
  sensitivity: "MEDIUM",
  testMode: false,
  sendSmsLink: true,
  keepScreenAwake: false,
  contactPriorityOrder: [],
};

export interface SosCallAttempt {
  attemptId: string;
  eventDocId: string;
  contactId: string;
  contactName: string;
  contactPhone: string;
  priorityRank: number;
  provider: string;
  providerCallSid: string;
  status: CallAttemptStatus;
  smsSent: boolean;
  answeredAtMillis: number;
  endedAtMillis: number;
  durationSeconds: number;
  acknowledged: boolean;
  acknowledgementNote: string;
  errorMessage: string;
  isTest: boolean;
  createdAtMillis: number;
}

export interface FallDetectionResult {
  detectionType: "POSSIBLE_FALL_IMPACT" | "POSSIBLE_HARD_IMPACT";
  confidenceScore: number;
  freeFallDurationMs: number;
  peakImpactG: number;
  peakGyroDegPerSec: number;
  orientationDeltaDeg: number;
  postImpactStdDevG: number;
  detectedAtMillis: number;
  isSyntheticTest: boolean;
}

export type SensorMonitorStatus =
  | "DISABLED"
  | "UNSUPPORTED"
  | "PERMISSION_REQUIRED"
  | "PERMISSION_DENIED"
  | "WAITING_FOR_SAMPLES"
  | "ACTIVE"
  | "NO_SENSOR_DATA"
  | "PAUSED_BACKGROUND";

export interface VoiceProviderStatusResponse {
  active: {
    provider: "twilio" | "exotel";
    displayName: string;
    configured: boolean;
    smsConfigured: boolean;
    conversationRelayEnabled: boolean;
    missingEnvVars: string[];
    optionalSmsEnvVars: string[];
    webhookValidationEnabled: boolean;
    indiaComplianceNotes: string[];
  };
  available: { id: string; displayName: string; configured: boolean }[];
  geminiConfigured: boolean;
}

export interface UserProfile {
  name: string;
  phone: string;
  city: string;
  neighborhood: string;
  bloodGroup: string;
  medicalNote: string;
}

export interface SafetyPreferences {
  hapticFeedbackEnabled: boolean;
  silentSosMode: boolean;
  autoShareOnJourney: boolean;
  nightCheckInReminder: boolean;
  darkMode: boolean;
  sosCallTarget: SosCallTarget;
  sosTargetContactId: string | null;
}

export interface HelplineInfo {
  number: string;
  title: string;
  subtitle: string;
}

export interface PlateCapture {
  id: string;
  plateNumber: string;
  rawText: string;
  imageDataUrl: string;
  capturedAtMillis: number;
  journeySummary: string;
}

export interface ResolvedSosTarget {
  phone: string;
  shortLabel: string;
  fullLabel: string;
}

export const INDIA_HELPLINES: HelplineInfo[] = [
  {
    number: "112",
    title: "National Emergency",
    subtitle: "Police, Fire & Ambulance",
  },
  {
    number: "1091",
    title: "Women Helpline",
    subtitle: "24x7 Police Assistance",
  },
  {
    number: "181",
    title: "Sakhi Helpline",
    subtitle: "Women Support Centre",
  },
];

export function resolveSosTarget(
  prefs: SafetyPreferences,
  contacts: EmergencyContact[]
): ResolvedSosTarget {
  switch (prefs.sosCallTarget) {
    case "PRIMARY_CONTACT": {
      const contact = contacts.find((c) => c.isPrimary) ?? contacts[0];
      if (contact) {
        const firstWord = contact.name.trim().split(/\s+/)[0] || contact.name;
        return {
          phone: contact.phone,
          shortLabel: firstWord,
          fullLabel: `${contact.name} (${contact.phone})`,
        };
      }
      return {
        phone: "112",
        shortLabel: "112",
        fullLabel: "112 Emergency (fallback — add a contact for Primary)",
      };
    }
    case "HELPLINE_112":
      return {
        phone: "112",
        shortLabel: "112",
        fullLabel: "112 National Emergency",
      };
    case "HELPLINE_1091":
      return {
        phone: "1091",
        shortLabel: "1091",
        fullLabel: "1091 Women Helpline",
      };
    case "HELPLINE_181":
      return {
        phone: "181",
        shortLabel: "181",
        fullLabel: "181 Sakhi Helpline",
      };
    case "SPECIFIC_CONTACT": {
      const contact =
        contacts.find((c) => c.id === prefs.sosTargetContactId) ??
        contacts.find((c) => c.isPrimary) ??
        contacts[0];
      if (contact) {
        const firstWord = contact.name.trim().split(/\s+/)[0] || contact.name;
        return {
          phone: contact.phone,
          shortLabel: firstWord,
          fullLabel: `${contact.name} (${contact.phone})`,
        };
      }
      return {
        phone: "112",
        shortLabel: "112",
        fullLabel: "112 Emergency (fallback — select a contact)",
      };
    }
  }
}
