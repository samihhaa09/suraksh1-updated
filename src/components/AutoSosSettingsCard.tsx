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
import { useLanguage } from "../i18n";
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

const SENSITIVITY_VALUES: AutoSosSensitivity[] = ["LOW", "MEDIUM", "HIGH"];
const COUNTDOWN_OPTIONS = [5, 10, 15, 20];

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
  const { t } = useLanguage();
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
            {t.autoSos.title}
          </h2>
          <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            {t.autoSos.subtitle}
          </p>
        </div>
      </div>

      {/* Primary Switches */}
      <div className="divide-y divide-[#EDE3D4] dark:divide-[#3E2036] border-t border-b border-[#EDE3D4] dark:border-[#3E2036]">
        <SettingSwitchRow
          title={t.autoSos.enableTitle}
          subtitle={
            <>
              <span className={`font-medium ${sensorTone}`}>
                {t.enums.sensorStatus[sensorStatus]}
              </span>
              {" · "}
              {t.autoSos.dropDisclaimer}
            </>
          }
          checked={settings.enabled}
          onToggle={onToggleEnabled}
        />

        <SettingSwitchRow
          title={t.autoSos.aiCallingTitle}
          subtitle={
            !isSignedIn
              ? t.autoSos.aiCallingSignInHint
              : activeProvider
              ? activeProvider.configured
                ? t.autoSos.aiCallingReady(activeProvider.displayName)
                : t.autoSos.aiCallingMissing(
                    activeProvider.displayName,
                    activeProvider.missingEnvVars.join(", ")
                  )
              : t.autoSos.aiCallingChecking
          }
          checked={settings.aiCallingEnabled}
          onToggle={(val) =>
            onUpdateSettings((prev) => ({ ...prev, aiCallingEnabled: val }))
          }
        />

        <SettingSwitchRow
          title={t.autoSos.immediateModeTitle}
          subtitle={
            settings.immediateCallingMode
              ? t.autoSos.immediateModeOn
              : t.autoSos.immediateModeOff(settings.cancellationSeconds)
          }
          checked={settings.immediateCallingMode}
          onToggle={(val) =>
            onUpdateSettings((prev) => ({ ...prev, immediateCallingMode: val }))
          }
        />

        <SettingSwitchRow
          title={t.autoSos.sendSmsTitle}
          subtitle={
            activeProvider && !activeProvider.smsConfigured
              ? t.autoSos.sendSmsDltHint
              : t.autoSos.sendSmsReadyHint
          }
          checked={settings.sendSmsLink}
          onToggle={(val) =>
            onUpdateSettings((prev) => ({ ...prev, sendSmsLink: val }))
          }
        />

        {supportsWakeLock && (
          <SettingSwitchRow
            title={t.autoSos.keepAwakeTitle}
            subtitle={t.autoSos.keepAwakeSubtitle}
            checked={settings.keepScreenAwake}
            onToggle={(val) =>
              onUpdateSettings((prev) => ({ ...prev, keepScreenAwake: val }))
            }
          />
        )}

        <SettingSwitchRow
          title={t.autoSos.testModeTitle}
          subtitle={t.autoSos.testModeSubtitle}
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
            {t.autoSos.sensitivityLabel}
          </p>
          <div className="flex gap-1.5">
            {SENSITIVITY_VALUES.map((val) => {
              const active = settings.sensitivity === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() =>
                    onUpdateSettings((prev) => ({
                      ...prev,
                      sensitivity: val,
                    }))
                  }
                  className={`flex-1 min-h-[38px] rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "border-[#3A112F] dark:border-[#E8C68E] bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                      : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB]"
                  }`}
                >
                  {t.enums.sensitivity[val]}
                </button>
              );
            })}
          </div>
        </div>

        {!settings.immediateCallingMode && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
              {t.autoSos.countdownLabel}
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
            {t.autoSos.priorityLabel}
          </p>
          <span className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            {t.autoSos.escalateHint}
          </span>
        </div>

        {orderedContacts.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            <span>{t.autoSos.noContactsYet}</span>
            <button
              type="button"
              onClick={onGoToContacts}
              className="font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:underline whitespace-nowrap"
            >
              {t.autoSos.addInContacts}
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
                    aria-label={`${contact.name} ↑`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3D6C5] dark:border-[#5B3650] text-[#21121B] dark:text-[#FAF3EB] disabled:opacity-35 hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={index === orderedContacts.length - 1}
                    onClick={() => onMoveContactPriority(contact.id, "down")}
                    aria-label={`${contact.name} ↓`}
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
            {t.autoSos.testFlowBtn}
          </button>
          <button
            type="button"
            onClick={onOpenAssistantPreview}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] px-4 py-2 text-xs font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426] whitespace-nowrap"
          >
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
            {t.autoSos.previewAssistantBtn}
          </button>
        </div>
        <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
          {t.autoSos.noCallDisclaimer}
        </p>
      </div>

      {/* Platform Limitation & India Calling Disclosure */}
      <div className="space-y-2 border-t border-[#EDE3D4] dark:border-[#3E2036] pt-3 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
        <p className="flex items-start gap-2 leading-relaxed">
          <ShieldAlert
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B38034]"
            aria-hidden="true"
          />
          <span>{t.autoSos.webSensorLimitation}</span>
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
              {t.autoSos.indiaProviderNotes(activeProvider.displayName)}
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
