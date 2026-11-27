import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Building2,
  Compass,
  Hospital,
  LocateFixed,
  MapPin,
  Navigation,
  Pill,
  Plus,
  Share2,
  Shield,
  ShieldAlert,
  Sun,
  TrainFront,
  Trash2,
  X,
} from "lucide-react";
import {
  SAFETY_PLACE_CATEGORY_LABELS,
  type DeviceLocation,
  type SafetyPlace,
  type SafetyPlaceCategory,
} from "../types/suraksh";
import {
  buildGoogleMapsPinUrl,
  buildGoogleMapsSearchUrl,
} from "../utils/safetyActions";

interface MapScreenProps {
  places: SafetyPlace[];
  selectedCategory: SafetyPlaceCategory;
  deviceLocation: DeviceLocation | null;
  isFetchingLocation: boolean;
  isLocationSharingActive: boolean;
  onRefreshGps: () => void;
  onToggleLocationSharing: () => void;
  onShareCurrentLocation: () => void;
  onSelectCategory: (category: SafetyPlaceCategory) => void;
  onSavePlace: (
    name: string,
    category: SafetyPlaceCategory,
    addressNote: string,
    useGps: boolean
  ) => void;
  onDeletePlace: (placeId: string) => void;
  onSetJourneyDestination: (place: SafetyPlace) => void;
}

const FILTER_CATEGORIES: SafetyPlaceCategory[] = [
  "ALL",
  "POLICE",
  "SAFE_ZONE",
  "METRO",
  "WELL_LIT",
  "CAUTION",
];

const PLACE_CATEGORIES: SafetyPlaceCategory[] = [
  "POLICE",
  "SAFE_ZONE",
  "METRO",
  "WELL_LIT",
  "CAUTION",
];

const NEARBY_ESSENTIALS = [
  {
    label: "Police Station",
    query: "Police Station",
    icon: ShieldAlert,
  },
  {
    label: "Hospital & ER",
    query: "24 hour Hospital",
    icon: Hospital,
  },
  {
    label: "24x7 Pharmacy",
    query: "24 hour Pharmacy",
    icon: Pill,
  },
  {
    label: "Metro / Transit",
    query: "Metro Station",
    icon: TrainFront,
  },
];

function CategoryIcon({
  category,
  className = "h-4 w-4",
}: {
  category: SafetyPlaceCategory;
  className?: string;
}) {
  switch (category) {
    case "POLICE":
      return <ShieldAlert className={className} aria-hidden="true" />;
    case "SAFE_ZONE":
      return <Shield className={className} aria-hidden="true" />;
    case "METRO":
      return <TrainFront className={className} aria-hidden="true" />;
    case "WELL_LIT":
      return <Sun className={className} aria-hidden="true" />;
    case "CAUTION":
      return <AlertTriangle className={className} aria-hidden="true" />;
    default:
      return <Building2 className={className} aria-hidden="true" />;
  }
}

export function MapScreen({
  places,
  selectedCategory,
  deviceLocation,
  isFetchingLocation,
  isLocationSharingActive,
  onRefreshGps,
  onToggleLocationSharing,
  onShareCurrentLocation,
  onSelectCategory,
  onSavePlace,
  onDeletePlace,
  onSetJourneyDestination,
}: MapScreenProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [placeName, setPlaceName] = useState("");
  const [placeCategory, setPlaceCategory] =
    useState<SafetyPlaceCategory>("SAFE_ZONE");
  const [addressNote, setAddressNote] = useState("");
  const [useGps, setUseGps] = useState(Boolean(deviceLocation));

  const filteredPlaces =
    selectedCategory === "ALL"
      ? places
      : places.filter((p) => p.category === selectedCategory);

  const openAddDialog = () => {
    setPlaceName("");
    setPlaceCategory("SAFE_ZONE");
    setAddressNote(deviceLocation?.addressLabel ?? "");
    setUseGps(Boolean(deviceLocation));
    setModalOpen(true);
  };

  const handleSavePlace = (e: FormEvent) => {
    e.preventDefault();
    if (!placeName.trim()) return;
    onSavePlace(placeName, placeCategory, addressNote, useGps);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
            Safety Map &amp; GPS
          </h1>
          <p className="mt-1 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
            Live GPS coordinates, nearby emergency search, and your saved safe
            places.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleLocationSharing}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              isLocationSharingActive
                ? "border-[#166534] bg-[#166534] text-white"
                : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] text-[#21121B] dark:text-[#FAF3EB]"
            }`}
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            {isLocationSharingActive ? "Live Sharing On" : "Sharing Paused"}
          </button>

          <button
            type="button"
            onClick={openAddDialog}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-xs font-semibold text-white dark:text-[#280A20] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Save Place
          </button>
        </div>
      </div>

      {/* Top Grid: Live Device GPS & Nearby Emergency Search */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Live GPS Card */}
        <section className="lg:col-span-7 flex flex-col justify-between rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6">
          <div>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <MapPin
                  className="h-5 w-5 text-[#3A112F] dark:text-[#E8C68E]"
                  aria-hidden="true"
                />
                <h2 className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
                  Current Device GPS
                </h2>
              </div>
              <button
                type="button"
                onClick={onRefreshGps}
                disabled={isFetchingLocation}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#F4EDE2] dark:bg-[#2E1426] px-3.5 py-2 text-xs font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
              >
                <LocateFixed className="h-4 w-4" aria-hidden="true" />
                {isFetchingLocation
                  ? "Locating..."
                  : deviceLocation
                  ? "Refresh GPS"
                  : "Enable GPS"}
              </button>
            </div>

            {deviceLocation ? (
              <div className="mt-4 space-y-2">
                <p className="text-base font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                  {deviceLocation.addressLabel}
                </p>
                <p className="font-mono-tabular text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                  Coordinates: {deviceLocation.latitude.toFixed(5)},{" "}
                  {deviceLocation.longitude.toFixed(5)}
                </p>
              </div>
            ) : (
              <div className="mt-4 rounded-2xl bg-[#FAF6F0] dark:bg-[#160812] p-4">
                <p className="text-sm text-[#6B5663] dark:text-[#CDB9C4]">
                  Enable browser location access to read your live GPS coordinates
                  and attach them to SOS alerts or saved safe zones.
                </p>
              </div>
            )}
          </div>

          {deviceLocation && (
            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href={buildGoogleMapsPinUrl(
                  deviceLocation.latitude,
                  deviceLocation.longitude
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] px-4 py-2 text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] whitespace-nowrap"
              >
                <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
                Open in Google Maps
              </a>
              <button
                type="button"
                onClick={onShareCurrentLocation}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-sm font-semibold text-white dark:text-[#280A20] whitespace-nowrap"
              >
                <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Share Live Pin
              </button>
            </div>
          )}
        </section>

        {/* Nearby Emergency Search */}
        <section className="lg:col-span-5 rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6">
          <h2 className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
            Nearby Emergency Search
          </h2>
          <p className="mt-1 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
            Find verified safe shelters and emergency services around your
            current GPS coordinates.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            {NEARBY_ESSENTIALS.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.query}
                  href={buildGoogleMapsSearchUrl(item.query, deviceLocation)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] p-3.5 text-left hover:border-[#3A112F] dark:hover:border-[#E8C68E] transition-colors"
                >
                  <Icon
                    className="h-5 w-5 shrink-0 text-[#3A112F] dark:text-[#E8C68E]"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                    {item.label}
                  </span>
                </a>
              );
            })}
          </div>
        </section>
      </div>

      {/* Saved Safety Places Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
            Saved Safety Places
          </h2>

          {/* Segmented Filter Tabs */}
          <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[#F4EDE2] dark:bg-[#2E1426] p-1">
            {FILTER_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
                  className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#FFFFFF] dark:bg-[#220E1C] text-[#3A112F] dark:text-[#E8C68E] shadow-sm"
                      : "text-[#6B5663] dark:text-[#CDB9C4] hover:text-[#21121B] dark:hover:text-[#FAF3EB]"
                  }`}
                >
                  {SAFETY_PLACE_CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>
        </div>

        {filteredPlaces.length === 0 ? (
          <div className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-10 text-center">
            <p className="font-display text-base font-semibold text-[#21121B] dark:text-[#FAF3EB]">
              No saved places in this category
            </p>
            <p className="mt-1 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
              Save frequently visited metro gates, police posts, well-lit streets,
              or caution zones.
            </p>
            <button
              type="button"
              onClick={openAddDialog}
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-5 py-2 text-sm font-semibold text-white dark:text-[#280A20]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Save Safety Place
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredPlaces.map((place) => {
              const mapUrl =
                place.latitude !== null && place.longitude !== null
                  ? buildGoogleMapsPinUrl(place.latitude, place.longitude)
                  : buildGoogleMapsSearchUrl(
                      `${place.name} ${place.addressNote}`,
                      deviceLocation
                    );

              return (
                <article
                  key={place.id}
                  className={`flex flex-col justify-between rounded-3xl border p-5 ${
                    place.isCaution
                      ? "border-[#B45309] bg-[#FFFFFF] dark:bg-[#220E1C]"
                      : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          place.isCaution
                            ? "text-[#B45309] dark:text-[#FCD34D]"
                            : "text-[#166534] dark:text-[#86EFAC]"
                        }`}
                      >
                        <CategoryIcon category={place.category} />
                        <span>
                          {SAFETY_PLACE_CATEGORY_LABELS[place.category]}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onDeletePlace(place.id)}
                        aria-label={`Delete ${place.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#FDE8E8] dark:hover:bg-[#3A1015] hover:text-[#991B1B]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <h3 className="mt-2 font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
                      {place.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#6B5663] dark:text-[#CDB9C4]">
                      {place.addressNote}
                    </p>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-2.5">
                    <a
                      href={mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] px-3 py-2 text-xs font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] whitespace-nowrap"
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      View Map
                    </a>
                    <button
                      type="button"
                      onClick={() => onSetJourneyDestination(place)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-3 py-2 text-xs font-semibold text-white dark:text-[#280A20] whitespace-nowrap"
                    >
                      <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                      Trip Here
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Safety Place Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="place-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 shadow-xl">
            <div className="flex items-center justify-between gap-4">
              <h2
                id="place-modal-title"
                className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]"
              >
                Save Safety Place
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSavePlace} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="place-name"
                  className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                >
                  Place Name
                </label>
                <input
                  id="place-name"
                  type="text"
                  required
                  value={placeName}
                  onChange={(e) => setPlaceName(e.target.value)}
                  placeholder="e.g. Metro Exit Gate 2, Home Block"
                  className="mt-1.5 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]">
                  Category
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {PLACE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPlaceCategory(cat)}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        placeCategory === cat
                          ? "border-[#3A112F] dark:border-[#E8C68E] bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                          : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB]"
                      }`}
                    >
                      <CategoryIcon category={cat} className="h-3.5 w-3.5" />
                      {SAFETY_PLACE_CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="place-note"
                  className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                >
                  Landmark / Note
                </label>
                <input
                  id="place-note"
                  type="text"
                  value={addressNote}
                  onChange={(e) => setAddressNote(e.target.value)}
                  placeholder="Street, landmark, or safety note"
                  className="mt-1.5 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                />
              </div>

              {deviceLocation && (
                <label className="flex min-h-[40px] cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={useGps}
                    onChange={(e) => setUseGps(e.target.checked)}
                    className="h-4 w-4 accent-[#3A112F] dark:accent-[#E8C68E]"
                  />
                  <span className="text-xs text-[#21121B] dark:text-[#FAF3EB]">
                    Attach current GPS coordinates
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!placeName.trim()}
                  className="min-h-[44px] rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-5 py-2 text-sm font-semibold text-white dark:text-[#280A20] disabled:opacity-45"
                >
                  Save Place
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
