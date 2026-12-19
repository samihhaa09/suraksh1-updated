import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Send, Volume2, VolumeX, X } from "lucide-react";
import { useLanguage } from "../i18n";
import {
  callAssistantPreview,
  type AssistantPreviewTurn,
} from "../services/autoSosApi";
import type {
  DeviceLocation,
  EmergencyContact,
  UserProfile,
} from "../types/suraksh";

interface AiAssistantPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  deviceLocation: DeviceLocation | null;
  primaryContact: EmergencyContact | null;
}

export function AiAssistantPreviewModal({
  isOpen,
  onClose,
  userProfile,
  deviceLocation,
  primaryContact,
}: AiAssistantPreviewModalProps) {
  const { t, meta } = useLanguage();
  const [turns, setTurns] = useState<AssistantPreviewTurn[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [ackSummary, setAckSummary] = useState("");
  const [speakReplies, setSpeakReplies] = useState(false);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  const supportsSpeech =
    typeof window !== "undefined" && "speechSynthesis" in window;

  const snapshot = useMemo(() => {
    const fallbackPlace = [userProfile.neighborhood, userProfile.city]
      .filter((s) => s.trim().length > 0)
      .join(", ");
    return {
      userName: userProfile.name.trim() || "Suraksh User",
      userPhone: userProfile.phone.trim(),
      locationLabel:
        deviceLocation?.addressLabel || fallbackPlace || "GPS unavailable",
      latitude: deviceLocation?.latitude ?? null,
      longitude: deviceLocation?.longitude ?? null,
      bloodGroup: userProfile.bloodGroup.trim(),
      medicalNote: userProfile.medicalNote.trim(),
      contactName: primaryContact?.name || "Emergency Contact",
    };
  }, [deviceLocation, primaryContact, userProfile]);

  const speakText = useCallback(
    (text: string) => {
      if (!supportsSpeech || !speakReplies) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = meta.locale;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore speech synthesis errors
      }
    },
    [meta.locale, speakReplies, supportsSpeech]
  );

  useEffect(() => {
    if (!isOpen) {
      if (supportsSpeech) {
        window.speechSynthesis.cancel();
      }
      return;
    }

    let cancelled = false;
    setTurns([]);
    setInput("");
    setError(null);
    setAcknowledged(false);
    setAckSummary("");
    setIsLoading(true);

    void (async () => {
      const resp = await callAssistantPreview({
        init: true,
        history: [],
        snapshot,
      });
      if (cancelled) return;
      setIsLoading(false);
      if (resp.ok) {
        setTurns([{ speaker: "assistant", text: resp.data.spokenReply }]);
      } else {
        setError(resp.error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, snapshot, supportsSpeech]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, isLoading]);

  if (!isOpen) return null;

  const sendMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || isLoading) return;
    const displayText = clean === "1" ? "[Pressed 1 — Acknowledge]" : clean;
    const nextHistory: AssistantPreviewTurn[] = [
      ...turns,
      { speaker: "contact", text: displayText },
    ];
    setTurns(nextHistory);
    setInput("");
    setError(null);
    setIsLoading(true);

    const resp = await callAssistantPreview({
      message: clean,
      history: turns,
      snapshot,
    });
    setIsLoading(false);

    if (resp.ok) {
      setTurns((prev) => [
        ...prev,
        { speaker: "assistant", text: resp.data.spokenReply },
      ]);
      if (resp.data.acknowledged) {
        setAcknowledged(true);
        setAckSummary(
          resp.data.acknowledgementSummary || "Contact acknowledged the alert."
        );
      }
      speakText(resp.data.spokenReply);
    } else {
      setError(resp.error);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#EDE3D4] dark:border-[#3E2036] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="ai-preview-title"
              className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]"
            >
              {t.aiPreview.title}
            </h2>
            <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
              {t.aiPreview.subtitle}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {supportsSpeech && (
              <button
                type="button"
                onClick={() => {
                  if (speakReplies) window.speechSynthesis.cancel();
                  setSpeakReplies((v) => !v);
                }}
                aria-label={
                  speakReplies
                    ? "Mute spoken preview replies"
                    : "Read preview replies aloud"
                }
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426]"
              >
                {speakReplies ? (
                  <Volume2 className="h-4 w-4 text-[#3A112F] dark:text-[#E8C68E]" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.close}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#FAF6F0] dark:hover:bg-[#2E1426]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {acknowledged && (
            <div className="flex items-center gap-2 rounded-2xl bg-[#DCFCE7] dark:bg-[#132A1C] px-3.5 py-2.5 text-xs font-medium text-[#166534] dark:text-[#86EFAC]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.aiPreview.acknowledgedPrefix} {ackSummary}</span>
            </div>
          )}

          {turns.map((turn, idx) => (
            <div
              key={`${turn.speaker}-${idx}`}
              className={`flex flex-col ${
                turn.speaker === "contact" ? "items-end" : "items-start"
              }`}
            >
              <span className="mb-1 text-[11px] font-medium text-[#6B5663] dark:text-[#CDB9C4]">
                {turn.speaker === "assistant"
                  ? t.aiPreview.assistantSpeaker
                  : snapshot.contactName}
              </span>
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  turn.speaker === "assistant"
                    ? "bg-[#FAF6F0] dark:bg-[#2E1426] text-[#21121B] dark:text-[#FAF3EB]"
                    : "bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                }`}
              >
                {turn.text}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{t.aiPreview.generating}</span>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-[#FDE8E8] dark:bg-[#3A1015] px-3.5 py-2.5 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              {error}
            </p>
          )}
          <div ref={listEndRef} />
        </div>

        <div className="border-t border-[#EDE3D4] dark:border-[#3E2036] px-5 py-3.5 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: t.aiPreview.quickPrompts.whatHappened, text: "What happened?" },
              { label: t.aiPreview.quickPrompts.whereAreThey, text: "Where are they?" },
              { label: t.aiPreview.quickPrompts.areTheyInjured, text: "Are they injured?" },
              { label: t.aiPreview.quickPrompts.press1, text: "1" },
            ].map((q) => (
              <button
                key={q.text}
                type="button"
                disabled={isLoading}
                onClick={() => void sendMessage(q.text)}
                className="rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-2.5 py-1.5 text-xs font-medium text-[#21121B] dark:text-[#FAF3EB] hover:border-[#3A112F] dark:hover:border-[#E8C68E] disabled:opacity-50 whitespace-nowrap"
              >
                {q.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.aiPreview.inputPlaceholder}
              className="min-h-[42px] flex-1 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2 text-sm text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              aria-label="Send message"
              className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20] disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
