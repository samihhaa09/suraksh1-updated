import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Bus,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Footprints,
  Loader2,
  Share2,
  ShieldCheck,
  TrainFront,
  Trash2,
  Upload,
} from "lucide-react";
import {
  TRANSPORT_MODE_LABELS,
  type DeviceLocation,
  type PastJourney,
  type PlateCapture,
  type SmartJourney,
  type TransportMode,
} from "../types/suraksh";
import {
  formatDateTimeShort,
  formatDurationSeconds,
  formatTimeClock,
} from "../utils/safetyActions";

interface JourneyScreenProps {
  activeJourney: SmartJourney | null;
  pastJourneys: PastJourney[];
  deviceLocation: DeviceLocation | null;
  prefilledDestination: string | null;
  plateCaptures: PlateCapture[];
  isScanningPlate: boolean;
  latestScannedPlateNumber: string | null;
  onClearPrefilledDestination: () => void;
  onClearLatestScannedPlate: () => void;
  onStartJourney: (
    origin: string,
    destination: string,
    mode: TransportMode,
    vehicleNumber: string,
    durationMinutes: number,
    checkInIntervalMinutes: number
  ) => void;
  onCheckInSafe: () => void;
  onCompleteJourney: () => void;
  onShareActiveTrip: (journey: SmartJourney) => void;
  onScanPlateFile: (file: File, routeSummary: string) => void;
  onUpdatePlateNumber: (captureId: string, plateNumber: string) => void;
  onSharePlateCapture: (capture: PlateCapture) => void;
  onDeletePlateCapture: (captureId: string) => void;
}

const DURATION_OPTIONS = [15, 30, 45, 60, 90];
const INTERVAL_OPTIONS = [5, 10, 15, 30];
const TRANSPORT_MODES: TransportMode[] = ["CAB", "METRO", "WALK", "BUS"];

function TransportIcon({
  mode,
  className = "h-4 w-4",
}: {
  mode: TransportMode;
  className?: string;
}) {
  switch (mode) {
    case "CAB":
      return <Car className={className} aria-hidden="true" />;
    case "METRO":
      return <TrainFront className={className} aria-hidden="true" />;
    case "WALK":
      return <Footprints className={className} aria-hidden="true" />;
    case "BUS":
      return <Bus className={className} aria-hidden="true" />;
  }
}

export function JourneyScreen({
  activeJourney,
  pastJourneys,
  deviceLocation,
  prefilledDestination,
  plateCaptures,
  isScanningPlate,
  latestScannedPlateNumber,
  onClearPrefilledDestination,
  onClearLatestScannedPlate,
  onStartJourney,
  onCheckInSafe,
  onCompleteJourney,
  onShareActiveTrip,
  onScanPlateFile,
  onUpdatePlateNumber,
  onSharePlateCapture,
  onDeletePlateCapture,
}: JourneyScreenProps) {
  const [origin, setOrigin] = useState(deviceLocation?.addressLabel ?? "");
  const [destination, setDestination] = useState("");
  const [mode, setMode] = useState<TransportMode>("CAB");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [checkInInterval, setCheckInInterval] = useState(10);

  const fileUploadRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const latestCapture = plateCaptures[0] ?? null;
  const olderCaptures = plateCaptures.slice(1);
  const [plateDraft, setPlateDraft] = useState(latestCapture?.plateNumber ?? "");

  useEffect(() => {
    setPlateDraft(latestCapture?.plateNumber ?? "");
  }, [latestCapture?.id, latestCapture?.plateNumber]);

  useEffect(() => {
    if (prefilledDestination) {
      setDestination(prefilledDestination);
      onClearPrefilledDestination();
    }
  }, [prefilledDestination, onClearPrefilledDestination]);

  useEffect(() => {
    if (latestScannedPlateNumber) {
      setVehicleNumber(latestScannedPlateNumber);
      onClearLatestScannedPlate();
    }
  }, [latestScannedPlateNumber, onClearLatestScannedPlate]);

  useEffect(() => {
    if (!origin.trim() && deviceLocation?.addressLabel) {
      setOrigin(deviceLocation.addressLabel);
    }
  }, [deviceLocation?.addressLabel, origin]);

  const handleStartSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!origin.trim() || !destination.trim()) return;
    onStartJourney(
      origin,
      destination,
      mode,
      vehicleNumber,
      durationMinutes,
      checkInInterval
    );
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const summary = activeJourney
      ? `${activeJourney.origin} → ${activeJourney.destination}`
      : origin.trim() && destination.trim()
      ? `${origin.trim()} → ${destination.trim()}`
      : "";
    onScanPlateFile(file, summary);
  };

  const totalSeconds = activeJourney ? activeJourney.durationMinutes * 60 : 1;
  const elapsedPct = activeJourney
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((totalSeconds - activeJourney.remainingSeconds) / totalSeconds) * 100
          )
        )
      )
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
          Smart Journey Tracker
        </h1>
        <p className="mt-1 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
          Track your commute with timed check-ins and scan cab or auto license
          plates to share with trusted contacts.
        </p>
      </div>

      {/* Main 2-Column Layout on Desktop */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Active Monitor OR Start Trip Form */}
        <div className="lg:col-span-6 space-y-6">
          {activeJourney ? (
            <section className="rounded-3xl border border-[#166534] bg-[#FFFFFF] dark:bg-[#220E1C] p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#166534] dark:text-[#86EFAC]">
                    Active Journey · {TRANSPORT_MODE_LABELS[activeJourney.transportMode]}
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
                    {activeJourney.origin} → {activeJourney.destination}
                  </h2>
                </div>
                <div className="text-right">
                  <p className="font-mono-tabular text-3xl font-bold text-[#166534] dark:text-[#86EFAC]">
                    {formatDurationSeconds(activeJourney.remainingSeconds)}
                  </p>
                  <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                    remaining
                  </p>
                </div>
              </div>

              {/* Progress bar */}
              <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-[#F4EDE2] dark:bg-[#2E1426]">
                <div
                  className="h-full bg-[#166534] transition-all duration-500"
                  style={{ width: `${elapsedPct}%` }}
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                <span>
                  Started {formatTimeClock(activeJourney.startTimeMillis)}
                </span>
                <span>·</span>
                <span>
                  Last check-in {formatTimeClock(activeJourney.lastCheckInMillis)}
                </span>
                <span>·</span>
                <span>Every {activeJourney.checkInIntervalMinutes} min</span>
                {activeJourney.vehicleNumber && (
                  <>
                    <span>·</span>
                    <span className="font-mono-tabular font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                      Plate {activeJourney.vehicleNumber}
                    </span>
                  </>
                )}
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={onCheckInSafe}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#166534] px-4 py-2 text-sm font-semibold text-white hover:bg-[#14532D] transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  I&apos;m Safe
                </button>
                <button
                  type="button"
                  onClick={() => onShareActiveTrip(activeJourney)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] px-4 py-2 text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] transition-colors whitespace-nowrap"
                >
                  <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Share Trip
                </button>
                <button
                  type="button"
                  onClick={onCompleteJourney}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-sm font-semibold text-white dark:text-[#280A20] hover:opacity-95 transition-opacity whitespace-nowrap"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  End Trip
                </button>
              </div>
            </section>
          ) : (
            <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6">
              <h2 className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
                Start Safe Commute
              </h2>
              <p className="mt-1 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                Set your route, estimated travel time, and check-in interval.
              </p>

              <form onSubmit={handleStartSubmit} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="journey-origin"
                      className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                    >
                      Starting Point
                    </label>
                    <input
                      id="journey-origin"
                      type="text"
                      required
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      placeholder="Current area or station"
                      className="mt-1.5 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="journey-destination"
                      className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                    >
                      Destination
                    </label>
                    <input
                      id="journey-destination"
                      type="text"
                      required
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="Home, office, hostel"
                      className="mt-1.5 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
                    Transport Mode
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {TRANSPORT_MODES.map((m) => {
                      const active = mode === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMode(m)}
                          className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? "border-[#3A112F] dark:border-[#E8C68E] bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                              : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB]"
                          }`}
                        >
                          <TransportIcon mode={m} className="h-3.5 w-3.5 shrink-0" />
                          {TRANSPORT_MODE_LABELS[m]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="journey-vehicle"
                    className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                  >
                    Vehicle Number (Optional)
                  </label>
                  <input
                    id="journey-vehicle"
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. MH 12 AB 1234"
                    className="mt-1.5 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm font-mono-tabular uppercase text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <span className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
                      Trip Duration
                    </span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {DURATION_OPTIONS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setDurationMinutes(mins)}
                          className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold font-mono-tabular transition-colors ${
                            durationMinutes === mins
                              ? "bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                              : "bg-[#F4EDE2] dark:bg-[#2E1426] text-[#21121B] dark:text-[#FAF3EB]"
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
                      Check-In Reminder
                    </span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {INTERVAL_OPTIONS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setCheckInInterval(mins)}
                          className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold font-mono-tabular transition-colors ${
                            checkInInterval === mins
                              ? "bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                              : "bg-[#F4EDE2] dark:bg-[#2E1426] text-[#21121B] dark:text-[#FAF3EB]"
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!origin.trim() || !destination.trim()}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#3A112F] dark:bg-[#E8C68E] px-5 py-3 text-sm font-semibold text-white dark:text-[#280A20] disabled:opacity-45 hover:opacity-95 transition-opacity"
                >
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Start Smart Journey
                </button>
              </form>
            </section>
          )}

          {/* Past Journeys History */}
          <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6">
            <h2 className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
              Completed Trips
            </h2>
            {pastJourneys.length === 0 ? (
              <p className="mt-2 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
                Completed commutes will appear here for your safety records.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#EDE3D4] dark:divide-[#3E2036]">
                {pastJourneys.map((trip) => (
                  <li key={trip.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                          {trip.origin} → {trip.destination}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                          {TRANSPORT_MODE_LABELS[trip.mode]} · {trip.durationMinutes} min
                          {trip.vehicleNumber ? ` · ${trip.vehicleNumber}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                        {formatDateTimeShort(trip.completedAtMillis)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right Column: Vehicle Number Plate Scanner & Photo Share */}
        <section className="lg:col-span-6 rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 space-y-5">
          <div>
            <h2 className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
              Vehicle Plate Scanner &amp; Photo Log
            </h2>
            <p className="mt-1 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
              Capture or upload an auto/cab number plate photo. Suraksh extracts
              the registration number so you can attach it to your trip or share
              it immediately.
            </p>
          </div>

          <input
            ref={fileUploadRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={isScanningPlate}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#280A20] disabled:opacity-60"
            >
              {isScanningPlate ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="h-4 w-4" aria-hidden="true" />
              )}
              Take Plate Photo
            </button>
            <button
              type="button"
              disabled={isScanningPlate}
              onClick={() => fileUploadRef.current?.click()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] px-4 py-2.5 text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] disabled:opacity-60"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload Vehicle Photo
            </button>
          </div>

          {latestCapture && (
            <div className="rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] p-4 space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <img
                  src={latestCapture.imageDataUrl}
                  alt="Captured vehicle license plate"
                  referrerPolicy="no-referrer"
                  className="h-32 w-full sm:w-44 rounded-xl object-cover bg-[#F4EDE2] dark:bg-[#2E1426]"
                />
                <div className="flex-1 space-y-2">
                  <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                    Captured {formatDateTimeShort(latestCapture.capturedAtMillis)}
                  </p>
                  <label
                    htmlFor="latest-plate-input"
                    className="block text-xs font-semibold text-[#21121B] dark:text-[#FAF3EB]"
                  >
                    Detected / Editable Plate Number
                  </label>
                  <input
                    id="latest-plate-input"
                    type="text"
                    value={plateDraft}
                    onChange={(e) => setPlateDraft(e.target.value.toUpperCase())}
                    placeholder="e.g. KA 01 AB 4321"
                    className="w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-white dark:bg-[#220E1C] px-3 py-2 text-sm font-mono-tabular uppercase text-[#21121B] dark:text-[#FAF3EB]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const cleaned = plateDraft.trim().toUpperCase();
                    if (cleaned !== latestCapture.plateNumber) {
                      onUpdatePlateNumber(latestCapture.id, cleaned);
                    }
                    onSharePlateCapture({
                      ...latestCapture,
                      plateNumber: cleaned,
                    });
                  }}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-sm font-semibold text-white dark:text-[#280A20] whitespace-nowrap"
                >
                  <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Share Photo &amp; Plate
                </button>
                {!activeJourney && plateDraft.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      setVehicleNumber(plateDraft.trim().toUpperCase())
                    }
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] px-4 py-2 text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] whitespace-nowrap"
                  >
                    Use in Trip
                  </button>
                )}
              </div>
            </div>
          )}

          {olderCaptures.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
                Recent Vehicle Captures
              </h3>
              <div className="space-y-2">
                {olderCaptures.map((capture) => (
                  <div
                    key={capture.id}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-[#F4EDE2] dark:bg-[#2E1426] p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={capture.imageDataUrl}
                        alt="Saved vehicle thumbnail"
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-mono-tabular text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                          {capture.plateNumber || "Plate not set"}
                        </p>
                        <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                          {formatDateTimeShort(capture.capturedAtMillis)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSharePlateCapture(capture)}
                        aria-label="Share vehicle capture"
                        className="flex h-10 w-10 items-center justify-center rounded-xl text-[#3A112F] dark:text-[#E8C68E] hover:bg-white/60 dark:hover:bg-[#220E1C]"
                      >
                        <Share2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePlateCapture(capture.id)}
                        aria-label="Delete vehicle capture"
                        className="flex h-10 w-10 items-center justify-center rounded-xl text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FDE8E8] dark:hover:bg-[#3A1015]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
