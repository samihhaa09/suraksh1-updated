import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HeartPulse,
  Loader2,
  MapPin,
  Phone,
  Shield,
} from "lucide-react";
import { LanguageSwitcher, useLanguage } from "../i18n";
import { INDIA_HELPLINES } from "../types/suraksh";
import {
  buildGoogleMapsPinUrl,
  cleanPhoneForDial,
  formatDateTimeShort,
  formatTimeClock,
} from "../utils/safetyActions";

interface PublicLiveLocationPayload {
  eventCode: string;
  userName: string;
  userPhone: string;
  bloodGroup: string;
  medicalNote: string;
  detectionType: string;
  detectionTypeLabel: string;
  isTest: boolean;
  status: "ACTIVE" | "RESOLVED";
  locationSharingStatus: "ACTIVE" | "STOPPED" | "UNAVAILABLE";
  locationLabel: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationUpdatedAtMillis: number;
  triggeredAtMillis: number;
  resolvedAtMillis: number;
  acknowledgementStatus: "NONE" | "ACKNOWLEDGED" | "DECLINED";
  acknowledgedByName: string;
  acknowledgedAtMillis: number;
  acknowledgementNote: string;
  emergencyServicesContacted: boolean;
}

interface LiveLocationViewProps {
  token: string;
}

export function LiveLocationView({ token }: LiveLocationViewProps) {
  const { t, meta } = useLanguage();
  const [data, setData] = useState<PublicLiveLocationPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contactName, setContactName] = useState("");
  const [note, setNote] = useState("");
  const [isSubmittingAck, setIsSubmittingAck] = useState(false);
  const [ackError, setAckError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let source: EventSource | null = null;
    const encoded = encodeURIComponent(token);

    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const resp = await fetch(`/api/live-location/${encoded}`, {
          headers: { Accept: "application/json" },
        });
        const json = (await resp.json().catch(() => ({}))) as
          | PublicLiveLocationPayload
          | { error?: string };
        if (cancelled) return;
        if (!resp.ok) {
          setError(
            ("error" in json && json.error) ||
              t.liveLocation.linkInvalidFallback
          );
          setLoading(false);
          return;
        }
        setData(json as PublicLiveLocationPayload);
        setLoading(false);

        if (typeof EventSource !== "undefined") {
          source = new EventSource(`/api/live-location/${encoded}/stream`);
          source.addEventListener("update", (ev) => {
            try {
              const next = JSON.parse(
                (ev as MessageEvent<string>).data
              ) as PublicLiveLocationPayload;
              setData(next);
            } catch {
              // Ignore malformed SSE payload
            }
          });
        }
      } catch {
        if (!cancelled) {
          setError(t.liveLocation.linkInvalidFallback);
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [token, t.liveLocation.linkInvalidFallback]);

  const handleAcknowledge = async (e: FormEvent) => {
    e.preventDefault();
    if (!data || isSubmittingAck) return;
    setIsSubmittingAck(true);
    setAckError(null);
    try {
      const resp = await fetch(
        `/api/live-location/${encodeURIComponent(token)}/acknowledge`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contactName: contactName.trim() || "Emergency Contact",
            note:
              note.trim() || "Confirmed receipt via secure live-location link.",
          }),
        }
      );
      const json = (await resp.json().catch(() => ({}))) as
        | PublicLiveLocationPayload
        | { error?: string };
      if (!resp.ok) {
        setAckError(
          ("error" in json && json.error) || "Could not record acknowledgement."
        );
      } else {
        setData(json as PublicLiveLocationPayload);
      }
    } catch {
      setAckError("Network error while recording acknowledgement.");
    } finally {
      setIsSubmittingAck(false);
    }
  };

  const isActive =
    data?.status === "ACTIVE" && data.locationSharingStatus === "ACTIVE";
  const hasCoords = data?.latitude !== null && data?.longitude !== null;
  const dialHref =
    data && isActive && cleanPhoneForDial(data.userPhone)
      ? `tel:${cleanPhoneForDial(data.userPhone)}`
      : null;

  return (
    <div className="min-h-screen pt-safe pb-safe bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-xl space-y-5">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3A112F] text-[#E8C68E]">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-base font-bold leading-tight">
                {t.common.brand}
              </p>
              <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                {t.liveLocation.subtitle}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {data && (
              <span className="hidden sm:inline font-mono-tabular text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
                {data.eventCode}
              </span>
            )}
            <LanguageSwitcher variant="header" />
          </div>
        </header>

        {loading && (
          <div className="flex items-center justify-center gap-2.5 rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-10 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
            <Loader2 className="h-5 w-5 animate-spin text-[#3A112F] dark:text-[#E8C68E]" />
            <span>{t.liveLocation.loading}</span>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 space-y-2">
            <h1 className="font-display text-lg font-bold">
              {t.liveLocation.linkUnavailable}
            </h1>
            <p className="text-sm text-[#6B5663] dark:text-[#CDB9C4]">{error}</p>
            <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
              {t.liveLocation.dialDirectAdvice}
            </p>
          </div>
        )}

        {!loading && data && (
          <>
            {data.isTest && (
              <div className="rounded-2xl border border-[#B38034]/40 bg-[#F4EDE2] dark:bg-[#2E1426] px-4 py-3 text-xs font-semibold text-[#3A112F] dark:text-[#E8C68E]">
                {t.liveLocation.testAlertBanner}
              </div>
            )}

            <section
              className={`rounded-3xl border p-6 space-y-4 ${
                isActive
                  ? "border-[#C81E1E] bg-[#FDE8E8] dark:bg-[#3A1015]"
                  : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C]"
              }`}
            >
              <div className="flex items-start gap-3">
                {isActive ? (
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#C81E1E] dark:text-[#FCA5A5]"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#166534] dark:text-[#86EFAC]"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-1 min-w-0">
                  <h1 className="font-display text-xl font-bold tracking-tight">
                    {isActive
                      ? t.liveLocation.alertActive(data.userName)
                      : t.liveLocation.alertResolved(data.userName)}
                  </h1>
                  <p className="text-xs text-[#6B5663] dark:text-[#FECACA]">
                    {data.detectionTypeLabel} · {t.liveLocation.triggeredPrefix}{" "}
                    {formatDateTimeShort(data.triggeredAtMillis, meta.locale)}
                    {!isActive && data.resolvedAtMillis > 0
                      ? ` · ${t.liveLocation.resolvedPrefix} ${formatTimeClock(
                          data.resolvedAtMillis,
                          meta.locale
                        )}`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="space-y-2 border-t border-black/10 dark:border-white/10 pt-4 text-sm">
                <div className="flex items-start gap-2.5">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#991B1B] dark:text-[#FCA5A5]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold">{data.locationLabel}</p>
                    {isActive &&
                      hasCoords &&
                      data.latitude !== null &&
                      data.longitude !== null && (
                        <p className="font-mono-tabular text-xs text-[#6B5663] dark:text-[#FECACA]">
                          {data.latitude.toFixed(5)}, {data.longitude.toFixed(5)}
                          {data.accuracyMeters !== null
                            ? ` · ±${data.accuracyMeters}m`
                            : ""}
                        </p>
                      )}
                    {data.locationUpdatedAtMillis > 0 && (
                      <p className="text-xs text-[#6B5663] dark:text-[#FECACA]">
                        {t.liveLocation.lastUpdatedPrefix}{" "}
                        {formatDateTimeShort(
                          data.locationUpdatedAtMillis,
                          meta.locale
                        )}
                        {isActive ? ` · ${t.liveLocation.autoUpdates}` : ""}
                      </p>
                    )}
                  </div>
                </div>

                {isActive && (data.bloodGroup || data.medicalNote) && (
                  <div className="flex items-start gap-2.5 pt-1 text-xs">
                    <HeartPulse
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#C81E1E]"
                      aria-hidden="true"
                    />
                    <p>
                      {data.bloodGroup
                        ? `${t.profile.bloodGroupLabel} ${data.bloodGroup}`
                        : ""}
                      {data.bloodGroup && data.medicalNote ? " · " : ""}
                      {data.medicalNote
                        ? `${t.profile.medicalNoteLabel} ${data.medicalNote}`
                        : ""}
                    </p>
                  </div>
                )}
              </div>

              {isActive && (hasCoords || dialHref) && (
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {hasCoords &&
                    data.latitude !== null &&
                    data.longitude !== null && (
                      <a
                        href={buildGoogleMapsPinUrl(
                          data.latitude,
                          data.longitude
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#280A20] whitespace-nowrap"
                      >
                        <ExternalLink
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        {t.liveLocation.openInMaps}
                      </a>
                    )}
                  {dialHref && (
                    <a
                      href={dialHref}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#C81E1E] px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap"
                    >
                      <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {t.liveLocation.callUser(
                        data.userName.split(/\s+/)[0] || "User"
                      )}
                    </a>
                  )}
                </div>
              )}
            </section>

            {/* Contact Acknowledgement */}
            <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 space-y-3">
              <h2 className="font-display text-base font-bold">
                {t.liveLocation.ackTitle}
              </h2>
              {data.acknowledgementStatus === "ACKNOWLEDGED" ? (
                <div className="flex items-start gap-2.5 text-sm text-[#166534] dark:text-[#86EFAC]">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      {t.liveLocation.ackConfirmedBy(
                        data.acknowledgedByName || "Emergency Contact"
                      )}
                    </p>
                    <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                      {data.acknowledgedAtMillis > 0
                        ? `${formatDateTimeShort(
                            data.acknowledgedAtMillis,
                            meta.locale
                          )} · `
                        : ""}
                      {data.acknowledgementNote}
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAcknowledge} className="space-y-3">
                  <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                    {t.liveLocation.ackHint}
                  </p>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder={t.liveLocation.ackNamePlaceholder}
                    className="w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={t.liveLocation.ackNotePlaceholder}
                    className="w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                  />
                  {ackError && (
                    <p className="text-xs text-[#C81E1E]">{ackError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={isSubmittingAck}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#166534] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#14532D] disabled:opacity-60 whitespace-nowrap"
                  >
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    {isSubmittingAck
                      ? t.liveLocation.confirming
                      : t.liveLocation.confirmBtn}
                  </button>
                </form>
              )}
            </section>

            {/* Direct Emergency Services */}
            <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 space-y-3">
              <p className="text-xs leading-relaxed text-[#6B5663] dark:text-[#CDB9C4]">
                {t.liveLocation.emergencyDisclaimer(data.userName)}
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {INDIA_HELPLINES.map((h) => {
                  const localized = t.helplines[h.number];
                  return (
                    <a
                      key={h.number}
                      href={`tel:${h.number}`}
                      className="flex flex-col items-center justify-center rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-2 py-3 text-center hover:border-[#3A112F] dark:hover:border-[#E8C68E]"
                    >
                      <span className="font-mono-tabular text-lg font-bold text-[#3A112F] dark:text-[#E8C68E]">
                        {h.number}
                      </span>
                      <span className="text-[11px] text-[#6B5663] dark:text-[#CDB9C4]">
                        {localized?.title ?? h.title}
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
