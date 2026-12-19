import {
  AlertTriangle,
  CheckCircle2,
  Flashlight,
  Link2,
  MessageSquare,
  Phone,
  Share2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { buildLiveLocationShareUrl } from "../services/autoSosApi";
import {
  CALL_STATUS_LABELS,
  DETECTION_TYPE_LABELS,
  type SosAlertEvent,
} from "../types/suraksh";
import { formatTimeClock } from "../utils/safetyActions";

interface ActiveSosBannerProps {
  event: SosAlertEvent;
  targetShortLabel: string;
  onSendSms: () => void;
  onCallTargetAgain: () => void;
  onShareAlert: () => void;
  onCopyLiveLink?: (url: string) => void;
  onResolveSos: () => void;
}

export function ActiveSosBanner({
  event,
  targetShortLabel,
  onSendSms,
  onCallTargetAgain,
  onShareAlert,
  onCopyLiveLink,
  onResolveSos,
}: ActiveSosBannerProps) {
  const detectionLabel =
    DETECTION_TYPE_LABELS[event.detectionType ?? "MANUAL_SOS"];
  const callLabel = CALL_STATUS_LABELS[event.callStatus ?? "NOT_APPLICABLE"];
  const liveUrl = event.liveShareToken
    ? buildLiveLocationShareUrl(event.liveShareToken)
    : "";
  const isAck = event.acknowledgementStatus === "ACKNOWLEDGED";

  return (
    <section
      aria-live="assertive"
      className="rounded-3xl border border-[#C81E1E] bg-[#FDE8E8] dark:bg-[#3A1015] p-5 sm:p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#991B1B] dark:text-[#FCA5A5]">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold tracking-tight">
              {event.isTest
                ? "Test AutoSOS Alert Active"
                : "Emergency SOS Active"}
            </h2>
          </div>
          <p className="text-xs text-[#7F1D1D] dark:text-[#FECACA]">
            {event.id} · {detectionLabel} · Triggered at{" "}
            {formatTimeClock(event.triggeredAtMillis)}
            {event.isTest ? " · Test only (no call)" : " · Active"}
          </p>
        </div>

        <button
          type="button"
          onClick={onResolveSos}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#991B1B]/30 dark:border-[#FCA5A5]/30 bg-white dark:bg-[#220E1C] px-4 py-2 text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426] transition-colors whitespace-nowrap shrink-0"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          I&apos;m Safe · End SOS
        </button>
      </div>

      <div className="mt-4 space-y-1.5 text-sm text-[#450A0A] dark:text-[#FEE2E2]">
        <p>
          <span className="font-semibold">Location:</span> {event.locationLabel}
          {event.latitude !== null && event.longitude !== null && (
            <span className="ml-2 font-mono-tabular text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              ({event.latitude.toFixed(5)}, {event.longitude.toFixed(5)})
            </span>
          )}
          {event.locationUpdatedAtMillis ? (
            <span className="ml-2 text-xs text-[#7F1D1D] dark:text-[#FECACA]">
              · Updated {formatTimeClock(event.locationUpdatedAtMillis)}
            </span>
          ) : null}
        </p>
        <p className="text-xs text-[#7F1D1D] dark:text-[#FECACA]">
          Call status: <span className="font-semibold">{callLabel}</span>
          {event.answeredByName ? ` · Answered by ${event.answeredByName}` : ""}
          {" · "}
          {isAck
            ? `Acknowledged by ${event.acknowledgedByName || "contact"}`
            : "Awaiting acknowledgement"}
        </p>
        {event.providerSummary && (
          <p className="text-xs text-[#7F1D1D] dark:text-[#FECACA]">
            {event.providerSummary}
          </p>
        )}
        <p className="text-xs text-[#7F1D1D] dark:text-[#FECACA]">
          {event.notifiedContactsSummary}
        </p>
      </div>

      <div
        className={`mt-5 grid grid-cols-1 gap-3 ${
          liveUrl && onCopyLiveLink ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"
        }`}
      >
        <button
          type="button"
          onClick={onSendSms}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C81E1E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#991B1B] transition-colors whitespace-nowrap"
        >
          <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
          Send Emergency SMS
        </button>
        <button
          type="button"
          onClick={onCallTargetAgain}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#280A20] hover:opacity-95 transition-opacity whitespace-nowrap"
        >
          <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
          Call {targetShortLabel}
        </button>
        <button
          type="button"
          onClick={onShareAlert}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#991B1B]/30 dark:border-[#FCA5A5]/30 bg-white dark:bg-[#220E1C] px-4 py-2.5 text-sm font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426] transition-colors whitespace-nowrap"
        >
          <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          Share GPS Pin
        </button>
        {liveUrl && onCopyLiveLink && (
          <button
            type="button"
            onClick={() => onCopyLiveLink(liveUrl)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#991B1B]/30 dark:border-[#FCA5A5]/30 bg-white dark:bg-[#220E1C] px-4 py-2.5 text-sm font-semibold text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426] transition-colors whitespace-nowrap"
          >
            <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Copy Live Link
          </button>
        )}
      </div>
    </section>
  );
}

interface PulsingSosButtonProps {
  isAlertActive: boolean;
  targetShortLabel: string;
  onClick: () => void;
}

export function PulsingSosButton({
  isAlertActive,
  targetShortLabel,
  onClick,
}: PulsingSosButtonProps) {
  return (
    <div className="relative flex items-center justify-center py-3">
      <div
        aria-hidden="true"
        className={`absolute h-44 w-44 rounded-full border transition-transform duration-300 ${
          isAlertActive
            ? "border-[#C81E1E]/45 scale-105 bg-[#C81E1E]/10"
            : "border-[#C81E1E]/25 bg-[#C81E1E]/5"
        }`}
      />
      <button
        type="button"
        onClick={onClick}
        aria-label={`Trigger 1-tap emergency SOS call to ${targetShortLabel}`}
        className="relative flex h-36 w-36 flex-col items-center justify-center rounded-full bg-gradient-to-br from-[#C81E1E] to-[#991B1B] text-white shadow-lg transition-transform duration-150 hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C81E1E]"
      >
        <span className="font-display text-3xl font-bold tracking-wider">
          SOS
        </span>
        <span className="mt-1 max-w-[110px] truncate text-xs font-semibold text-white/90">
          {isAlertActive ? `Calling ${targetShortLabel}` : `Call ${targetShortLabel}`}
        </span>
      </button>
    </div>
  );
}

interface LoudSirenCardProps {
  isSirenActive: boolean;
  onToggleSiren: () => void;
}

export function LoudSirenCard({
  isSirenActive,
  onToggleSiren,
}: LoudSirenCardProps) {
  return (
    <div
      className={`rounded-3xl border p-6 transition-colors ${
        isSirenActive
          ? "border-[#C81E1E] bg-[#FDE8E8] dark:bg-[#3A1015]"
          : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C]"
      }`}
    >
      <div className="flex items-start gap-4">
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
            isSirenActive
              ? "bg-[#C81E1E] text-white"
              : "bg-[#F4EDE2] dark:bg-[#2E1426] text-[#3A112F] dark:text-[#E8C68E]"
          }`}
        >
          {isSirenActive ? (
            <Flashlight className="h-6 w-6" aria-hidden="true" />
          ) : (
            <Volume2 className="h-6 w-6" aria-hidden="true" />
          )}
        </div>
        <div className="space-y-1">
          <h3
            className={`font-display text-lg font-semibold ${
              isSirenActive
                ? "text-[#991B1B] dark:text-[#FCA5A5]"
                : "text-[#21121B] dark:text-[#FAF3EB]"
            }`}
          >
            {isSirenActive
              ? "Siren & Strobe Active"
              : "Public Harassment Deterrent"}
          </h3>
          <p
            className={`text-sm leading-relaxed ${
              isSirenActive
                ? "text-[#7F1D1D] dark:text-[#FECACA]"
                : "text-[#6B5663] dark:text-[#CDB9C4]"
            }`}
          >
            {isSirenActive
              ? "Sweeping alarm siren and visual strobe are active to attract immediate public attention."
              : "1-tap sweeping alarm siren and visual strobe to attract nearby people in buses or crowded spaces."}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleSiren}
        className={`mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold text-white transition-colors ${
          isSirenActive
            ? "bg-[#991B1B] hover:bg-[#7F1D1D]"
            : "bg-[#3A112F] dark:bg-[#E8C68E] dark:text-[#280A20] hover:opacity-95"
        }`}
      >
        {isSirenActive ? (
          <>
            <VolumeX className="h-5 w-5 shrink-0" aria-hidden="true" />
            Stop Siren &amp; Strobe
          </>
        ) : (
          <>
            <Volume2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            Sound Loud Siren &amp; Strobe
          </>
        )}
      </button>
    </div>
  );
}
