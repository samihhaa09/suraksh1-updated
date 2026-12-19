import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { PendingAutoSosDetection } from "../hooks/useSurakshStore";
import { useLanguage } from "../i18n";

interface AutoSosCountdownModalProps {
  pending: PendingAutoSosDetection;
  aiCallingEnabled: boolean;
  onCancel: () => void;
  onActivateNow: () => void;
}

export function AutoSosCountdownModal({
  pending,
  aiCallingEnabled,
  onCancel,
  onActivateNow,
}: AutoSosCountdownModalProps) {
  const { t } = useLanguage();
  const { result, isTest, remainingSeconds } = pending;
  const heading = isTest
    ? t.countdownModal.testHeading
    : t.countdownModal.liveHeading;

  const detailLine = isTest
    ? t.countdownModal.testDetail
    : aiCallingEnabled
    ? t.countdownModal.liveAiDetail
    : t.countdownModal.liveNoAiDetail;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="autosos-countdown-title"
      aria-live="assertive"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#C81E1E] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 sm:p-7 text-center shadow-2xl space-y-5">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDE8E8] dark:bg-[#3A1015] text-[#C81E1E]">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h2
            id="autosos-countdown-title"
            className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]"
          >
            {heading}
          </h2>
          <p className="text-sm leading-relaxed text-[#6B5663] dark:text-[#CDB9C4]">
            {detailLine}
          </p>
        </div>

        <div className="py-1">
          <p className="font-mono-tabular text-6xl font-bold text-[#C81E1E]">
            {remainingSeconds}
          </p>
          <p className="mt-1 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            {t.countdownModal.secondsLeft}
          </p>
          <p className="mt-2 font-mono-tabular text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            {t.countdownModal.metricsLine(
              result.peakImpactG.toFixed(1),
              result.orientationDeltaDeg,
              result.confidenceScore
            )}
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#166534] px-5 py-3 text-sm font-semibold text-white hover:bg-[#14532D] transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t.countdownModal.cancelSafeBtn}
          </button>
          <button
            type="button"
            onClick={onActivateNow}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-[#C81E1E]/40 px-5 py-2.5 text-sm font-semibold text-[#C81E1E] hover:bg-[#FDE8E8] dark:hover:bg-[#3A1015] transition-colors whitespace-nowrap"
          >
            {isTest
              ? t.countdownModal.completeTestBtn
              : t.countdownModal.activateNowBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
