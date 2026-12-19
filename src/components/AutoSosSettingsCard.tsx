import { useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  MessageSquareText,
  PhoneCall,
  Play,
  ShieldAlert,
} from "lucide-react";
import type {
  AutoSosSensitivity,
  AutoSosSettings,
  EmergencyContact,
  SensorMonitorStatus,
  VoiceProviderStatusResponse,
} from "../types/suraksh";

interface AutoSosSettingsCardProps {
  settings: AutoSosSettings;
  sensorStatus: SensorMonitorStatus;
  providerStatus: VoiceProviderStatusResponse | null;
  orderedContacts: EmergencyContact[];
  isSignedIn: boolean;
  isDispatching: boolean;
  onToggleEnabled: (next: boolean) => void;
  onUpdateSettings: (updater: (prev: AutoSosSettings) => AutoSosSettings) => void;
  onMoveContactPriority: (contactId: string, direction: "up" | "down") => void;
  onRunTest: () => void;
  onOpenAssistantPreview: () => void;
  onGoToContacts: () => void;
}

const SENSITIVITY_OPTIONS: { value: AutoSosSensitivity; label: string }[] = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Balanced" },
  { value: "HIGH", label: "High" },
];

const COUNTDOWN_OPTIONS = [5, 10, 15, 20];

export function getSensorStatusLabel(status: SensorMonitorStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Monitoring motion sensors (screen must stay open)";
    case "WAITING_FOR_SAMPLES":
      return "Starting motion sensors...";
    case "PAUSED_BACKGROUND":
      return "Paused while browser is in background or locked";
    case "NO_SENSOR_DATA":
      return "No motion sensor readings detected on this device";
    case "PERMISSION_DENIED":
      return "Motion sensor permission denied";
    case "PERMISSION_REQUIRED":
      return "Motion sensor permission required";
    case "UNSUPPORTED":
      return "Browser does not support motion sensors";
    case "DISABLED":
    default:
      return "Off";
  }
}

export function AutoSosSettingsCard({
  settings,
  sensorStatus,
  providerStatus,
  orderedContacts,
  isSignedIn,
  isDispatching,
  onToggleEnabled,
  onUpdateSettings,
  onMoveContactPriority,
  onRunTest,
  onOpenAssistantPreview,
  onGoToContacts,
}: AutoSosSettingsCardProps) {
  const [complianceOpen, setComplianceOpen] = useState(false);
  const supportsWakeLock =
    typeof navigator !== "undefined" && "wakeLock" in navigator;

  const activeProvider = providerStatus?.active ?? null;
  const sensorTone =
    sensorStatus === "ACTIVE"
      ? "text-[#166534] dark:text-[#86EFAC]"
      : sensorStatus === "PERMISSION_DENIED" ||
        sensorStatus === "UNSUPPORTED" ||
        sensorStatus === "NO_SENSOR_DATA" ||
        sensorStatus === "PAUSED_BACKGROUND"
      ? "text-[#B45309] dark:text-[#FCD34D]"
      : "text-[#6B5663] dark:text-[#CDB9C4]";

  return (
    <section
      id="autosos-settings"
      className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 space-y-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F4EDE2] dark:bg-[#2E1426] text-[#3A112F] dark:text-[#E8C68E]">
          <Activity className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
            AutoSOS · Fall &amp; Impact Detection
          </h2>
          <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            Detects sudden phone drops or impacts using multiple sensor readings
            and activates emergency response.
          </p>
        </div>
      </div>

      {/* Primary Switches */}
      <div className="divide-y divide-[#EDE3D4] dark:divide-[#3E2036] border-t border-b border-[#EDE3D4] dark:border-[#3E2036]">
        <SettingSwitchRow
          title="Automatic Fall & Impact Detection"
          subtitle={
            <>
              <span className={`font-medium ${sensorTone}`}>
                {getSensorStatusLabel(sensorStatus)}
              </span>
              {" · "}
              Reports a possible phone drop or impact (cannot confirm injury).
            </>
          }
          checked={settings.enabled}
          onToggle={onToggleEnabled}
        />

        <SettingSwitchRow
          title="Automatic AI Voice Calling"
          subtitle={
            !isSignedIn
              ? "Sign in with Google above to allow outbound backend calling."
              : activeProvider
              ? activeProvider.configured
                ? `Provider ready: ${activeProvider.displayName}. Calls contacts in priority order.`
                : `${activeProvider.displayName} is not configured yet. Missing server secrets: ${activeProvider.missingEnvVars.join(
                    ", "
                  )}.`
              : "Checking voice provider configuration..."
          }
          checked={settings.aiCallingEnabled}
          onToggle={(val) =>
            onUpdateSettings((prev) => ({ ...prev, aiCallingEnabled: val }))
          }
        />

        <SettingSwitchRow
          title="Immediate Calling Mode"
          subtitle={
            settings.immediateCallingMode
              ? "Triggers AutoSOS and outbound calls immediately without a countdown."
              : `Shows a ${settings.cancellationSeconds}-second cancel countdown before activating.`
          }
          checked={settings.immediateCallingMode}
          onToggle={(val) =>
            onUpdateSettings((prev) => ({ ...prev, immediateCallingMode: val }))
          }
        />

        <SettingSwitchRow
          title="Send Live-Location Link via SMS"
          subtitle={
            activeProvider && !activeProvider.smsConfigured
              ? "Provider SMS requires DLT-approved India sender credentials on the server."
              : "Sends a secure live-location link alongside the AI voice call."
          }
          checked={settings.sendSmsLink}
          onToggle={(val) =>
            onUpdateSettings((prev) => ({ ...prev, sendSmsLink: val }))
          }
        />

        {supportsWakeLock && (
          <SettingSwitchRow
            title="Keep Screen Awake While Monitoring"
            subtitle="Helps keep web sensors active while walking. Uses extra battery."
            checked={settings.keepScreenAwake}
            onToggle={(val) =>
              onUpdateSettings((prev) => ({ ...prev, keepScreenAwake: val }))
            }
          />
        )}

        <SettingSwitchRow
          title="Test Mode"
          subtitle="Logs alerts and live-location links without placing real phone calls or SMS."
          checked={settings.testMode}
          onToggle={(val) =>
            onUpdateSettings((prev) => ({ ...prev, testMode: val }))
          }
        />
      </div>

      {/* Countdown Duration & Sensitivity */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
            Detection Sensitivity
          </p>
          <div className="flex gap-1.5">
            {SENSITIVITY_OPTIONS.map((opt) => {
              const active = settings.sensitivity === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      sensitivity: opt.value,
                    }))
                  }
                  className={`flex-1 min-h-[38px] rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "border-[#3A112F] dark:border-[#E8C68E] bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                      : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {!settings.immediateCallingMode && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
              Cancel Countdown
            </p>
            <div className="flex gap-1.5">
              {COUNTDOWN_OPTIONS.map((secs) => {
                const active = settings.cancellationSeconds === secs;
                return (
                  <button
                    key={secs}
                    type="button"
                    onClick={() =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        cancellationSeconds: secs,
                      }))
                    }
                    className={`flex-1 min-h-[38px] rounded-xl border px-2 py-1.5 font-mono-tabular text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? "border-[#3A112F] dark:border-[#E8C68E] bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                        : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB]"
                    }`}
                  >
                    {secs}s
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Emergency Contact Priority */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
            Emergency Contact Call Priority
          </p>
          <span className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            Calls escalate if unanswered
          </span>
        </div>

        {orderedContacts.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            <span>No saved emergency contacts yet.</span>
            <button
              type="button"
              onClick={onGoToContacts}
              className="font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:underline whitespace-nowrap"
            >
              Add in Contacts
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[#EDE3D4] dark:divide-[#3E2036]">
            {orderedContacts.map((contact, index) => (
              <li
                key={contact.id}
                className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular text-xs font-bold text-[#3A112F] dark:text-[#E8C68E] w-6 shrink-0">
                    #{index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#21121B] dark:text-[#FAF3EB]">
                      {contact.name}
                    </p>
                    <p className="truncate text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                      {contact.relation} · {contact.phone}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => onMoveContactPriority(contact.id, "up")}
                    aria-label={`Move ${contact.name} higher in priority`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3D6C5] dark:border-[#5B3650] text-[#21121B] dark:text-[#FAF3EB] disabled:opacity-35 hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={index === orderedContacts.length - 1}
                    onClick={() => onMoveContactPriority(contact.id, "down")}
                    aria-label={`Move ${contact.name} lower in priority`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3D6C5] dark:border-[#5B3650] text-[#21121B] dark:text-[#FAF3EB] disabled:opacity-35 hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Test Actions */}
      <div className="space-y-2 pt-1">
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={isDispatching}
            onClick={onRunTest}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#F4EDE2] dark:bg-[#2E1426] px-4 py-2 text-xs font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Test AutoSOS Flow
          </button>
          <button
            type="button"
            onClick={onOpenAssistantPreview}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] px-4 py-2 text-xs font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426] whitespace-nowrap"
          >
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
            Preview AI Assistant
          </button>
        </div>
        <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
          Neither test action places a phone call or sends an SMS.
        </p>
      </div>

      {/* Platform Limitation & India Calling Disclosure */}
      <div className="space-y-2 border-t border-[#EDE3D4] dark:border-[#3E2036] pt-3 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
        <p className="flex items-start gap-2 leading-relaxed">
          <ShieldAlert
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B38034]"
            aria-hidden="true"
          />
          <span>
            Web browsers pause motion sensors when the screen is locked or
            switched away. For continuous background monitoring on Android,
            install the native Kotlin foreground service included in the project.
          </span>
        </p>

        {activeProvider && activeProvider.indiaComplianceNotes.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setComplianceOpen((v) => !v)}
              aria-expanded={complianceOpen}
              className="inline-flex items-center gap-1.5 font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:underline"
            >
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              India calling &amp; provider notes ({activeProvider.displayName})
              {complianceOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            {complianceOpen && (
              <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
                {activeProvider.indiaComplianceNotes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function SettingSwitchRow({
  title,
  subtitle,
  checked,
  onToggle,
}: {
  title: string;
  subtitle: React.ReactNode;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB]">
          {title}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#6B5663] dark:text-[#CDB9C4]">
          {subtitle}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onToggle(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
          checked
            ? "bg-[#3A112F] dark:bg-[#E8C68E]"
            : "bg-[#E3D6C5] dark:bg-[#5B3650]"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white dark:bg-[#160812] shadow transition-transform ${
            checked ? "translate-x-5" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}
