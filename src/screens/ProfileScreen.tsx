import { useState, type FormEvent } from "react";
import {
  BellOff,
  CheckCircle2,
  Cloud,
  ExternalLink,
  HeartPulse,
  Link2,
  LogIn,
  LogOut,
  Moon,
  Pencil,
  Phone,
  Share2,
  Shield,
  Trash2,
  Vibrate,
  X,
} from "lucide-react";
import type { User } from "firebase/auth";
import { AutoSosSettingsCard } from "../components/AutoSosSettingsCard";
import { PWAInstallCard } from "../components/PWAInstallPrompt";
import { buildLiveLocationShareUrl } from "../services/autoSosApi";
import {
  CALL_STATUS_LABELS,
  DETECTION_TYPE_LABELS,
  SOS_CALL_TARGET_LABELS,
  type AutoSosSettings,
  type CallAttemptStatus,
  type EmergencyContact,
  type ResolvedSosTarget,
  type SafetyPreferences,
  type SensorMonitorStatus,
  type SosAlertEvent,
  type SosCallAttempt,
  type SosCallTarget,
  type UserProfile,
  type VoiceProviderStatusResponse,
} from "../types/suraksh";
import { formatDateTimeShort, formatTimeClock } from "../utils/safetyActions";

interface ProfileScreenProps {
  authUser: User | null;
  isCloudReady: boolean;
  isSigningIn: boolean;
  onSignInWithGoogle: () => void;
  onSignOut: () => void;
  profile: UserProfile;
  preferences: SafetyPreferences;
  autoSos: AutoSosSettings;
  sensorStatus: SensorMonitorStatus;
  providerStatus: VoiceProviderStatusResponse | null;
  isDispatchingAutoSos: boolean;
  contacts: EmergencyContact[];
  orderedContacts: EmergencyContact[];
  resolvedSosTarget: ResolvedSosTarget;
  sosEvents: SosAlertEvent[];
  sosCallAttempts: SosCallAttempt[];
  onSaveProfile: (profile: UserProfile) => void;
  onUpdatePreferences: (
    updater: (prev: SafetyPreferences) => SafetyPreferences
  ) => void;
  onToggleAutoSosEnabled: (next: boolean) => void;
  onUpdateAutoSosSettings: (
    updater: (prev: AutoSosSettings) => AutoSosSettings
  ) => void;
  onMoveContactPriority: (contactId: string, direction: "up" | "down") => void;
  onRunAutoSosTest: () => void;
  onOpenAssistantPreview: () => void;
  onGoToContacts: () => void;
  onCopyLiveLink: (url: string) => void;
  onSelectSosTarget: (target: SosCallTarget, contactId: string | null) => void;
  onClearAllData: () => void;
}

const SOS_TARGETS: SosCallTarget[] = [
  "PRIMARY_CONTACT",
  "HELPLINE_112",
  "HELPLINE_1091",
  "HELPLINE_181",
  "SPECIFIC_CONTACT",
];

export function ProfileScreen({
  authUser,
  isCloudReady,
  isSigningIn,
  onSignInWithGoogle,
  onSignOut,
  profile,
  preferences,
  autoSos,
  sensorStatus,
  providerStatus,
  isDispatchingAutoSos,
  contacts,
  orderedContacts,
  resolvedSosTarget,
  sosEvents,
  sosCallAttempts,
  onSaveProfile,
  onUpdatePreferences,
  onToggleAutoSosEnabled,
  onUpdateAutoSosSettings,
  onMoveContactPriority,
  onRunAutoSosTest,
  onOpenAssistantPreview,
  onGoToContacts,
  onCopyLiveLink,
  onSelectSosTarget,
  onClearAllData,
}: ProfileScreenProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [neighborhood, setNeighborhood] = useState(profile.neighborhood);
  const [city, setCity] = useState(profile.city);
  const [bloodGroup, setBloodGroup] = useState(profile.bloodGroup);
  const [medicalNote, setMedicalNote] = useState(profile.medicalNote);

  const openEditModal = () => {
    setName(profile.name);
    setPhone(profile.phone);
    setNeighborhood(profile.neighborhood);
    setCity(profile.city);
    setBloodGroup(profile.bloodGroup);
    setMedicalNote(profile.medicalNote);
    setEditOpen(true);
  };

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      name,
      phone,
      neighborhood,
      city,
      bloodGroup,
      medicalNote,
    });
    setEditOpen(false);
  };

  const isConfigured =
    profile.name.trim().length > 0 || profile.phone.trim().length > 0;
  const locationText = [profile.neighborhood, profile.city]
    .filter((s) => s.trim().length > 0)
    .join(", ");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
          Profile &amp; Safety Settings
        </h1>
        <p className="mt-1 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
          Configure your cloud backup, medical identity, 1-tap SOS call target,
          and alert preferences.
        </p>
      </div>

      {/* Cloud Sync Account Card */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-5 sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              authUser && isCloudReady
                ? "bg-[#DCFCE7] text-[#166534]"
                : "bg-[#F4EDE2] dark:bg-[#2E1426] text-[#3A112F] dark:text-[#E8C68E]"
            }`}
          >
            <Cloud className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#21121B] dark:text-[#FAF3EB]">
              {authUser
                ? `Cloud Sync Active · ${authUser.email || authUser.displayName || "Google Account"}`
                : "Firebase Firestore Cloud Backup"}
            </h2>
            <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
              {authUser
                ? isCloudReady
                  ? "Contacts, journeys, safety places, SOS logs, and profile sync across devices."
                  : "Connecting to your private Firestore vault..."
                : "Sign in with Google to save and sync your safety records across devices."}
            </p>
          </div>
        </div>

        {authUser ? (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] px-4 py-2 text-xs font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </button>
        ) : (
          <button
            type="button"
            disabled={isSigningIn}
            onClick={onSignInWithGoogle}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-xs font-semibold text-white dark:text-[#280A20] disabled:opacity-60 whitespace-nowrap"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {isSigningIn ? "Signing in..." : "Sign in with Google"}
          </button>
        )}
      </section>

      <PWAInstallCard />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Identity Card + 1-Tap SOS Target */}
        <div className="lg:col-span-6 space-y-6">
          {/* Identity Card */}
          <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <img
                  src="/assets/user-avatar.jpg"
                  alt="Suraksh user profile avatar"
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 shrink-0 rounded-2xl object-cover border border-[#E3D6C5] dark:border-[#5B3650]"
                />
                <div className="min-w-0 space-y-1">
                  <h2 className="truncate font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
                    {isConfigured ? profile.name || "Your Profile" : "Set Up Your Profile"}
                  </h2>
                  <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                    {profile.phone || "Add phone number"}
                    {locationText ? ` · ${locationText}` : ""}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={openEditModal}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F4EDE2] dark:bg-[#2E1426] px-3.5 py-2 text-xs font-semibold text-[#3A112F] dark:text-[#E8C68E] whitespace-nowrap"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Profile
              </button>
            </div>

            {(profile.bloodGroup || profile.medicalNote) && (
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-[#EDE3D4] dark:border-[#3E2036] pt-4">
                {profile.bloodGroup && (
                  <div className="flex items-center gap-2.5 text-sm">
                    <HeartPulse
                      className="h-4 w-4 text-[#C81E1E] shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-[#6B5663] dark:text-[#CDB9C4]">
                      Blood Group:
                    </span>
                    <span className="font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                      {profile.bloodGroup}
                    </span>
                  </div>
                )}
                {profile.medicalNote && (
                  <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                    Medical Note:{" "}
                    <span className="text-[#21121B] dark:text-[#FAF3EB]">
                      {profile.medicalNote}
                    </span>
                  </p>
                )}
              </div>
            )}
          </section>

          {/* 1-Tap SOS Target Configuration */}
          <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDE8E8] dark:bg-[#3A1015] text-[#C81E1E]">
                <Phone className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
                  1-Tap SOS Call Target
                </h2>
                <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                  Currently set to{" "}
                  <span className="font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                    {resolvedSosTarget.fullLabel}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {SOS_TARGETS.map((target) => {
                const active = preferences.sosCallTarget === target;
                return (
                  <button
                    key={target}
                    type="button"
                    onClick={() =>
                      onSelectSosTarget(
                        target,
                        target === "SPECIFIC_CONTACT"
                          ? preferences.sosTargetContactId ??
                              contacts[0]?.id ??
                              null
                          : null
                      )
                    }
                    className={`min-h-[40px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? "border-[#3A112F] dark:border-[#E8C68E] bg-[#3A112F] dark:bg-[#E8C68E] text-white dark:text-[#280A20]"
                        : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB]"
                    }`}
                  >
                    {SOS_CALL_TARGET_LABELS[target]}
                  </button>
                );
              })}
            </div>

            {preferences.sosCallTarget === "SPECIFIC_CONTACT" && (
              <div className="space-y-2 pt-1">
                <label
                  htmlFor="specific-sos-contact"
                  className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                >
                  Choose Contact for 1-Tap SOS
                </label>
                {contacts.length === 0 ? (
                  <p className="text-xs text-[#B45309] dark:text-[#FCD34D]">
                    Add a trusted contact first to select them here.
                  </p>
                ) : (
                  <select
                    id="specific-sos-contact"
                    value={preferences.sosTargetContactId ?? contacts[0]?.id ?? ""}
                    onChange={(e) =>
                      onSelectSosTarget("SPECIFIC_CONTACT", e.target.value)
                    }
                    className="w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm text-[#21121B] dark:text-[#FAF3EB]"
                  >
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.relation}) · {c.phone}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </section>

          <AutoSosSettingsCard
            settings={autoSos}
            sensorStatus={sensorStatus}
            providerStatus={providerStatus}
            orderedContacts={orderedContacts}
            isSignedIn={Boolean(authUser)}
            isDispatching={isDispatchingAutoSos}
            onToggleEnabled={onToggleAutoSosEnabled}
            onUpdateSettings={onUpdateAutoSosSettings}
            onMoveContactPriority={onMoveContactPriority}
            onRunTest={onRunAutoSosTest}
            onOpenAssistantPreview={onOpenAssistantPreview}
            onGoToContacts={onGoToContacts}
          />
        </div>

        {/* Right Column: Safety Preferences + SOS History + Data Reset */}
        <div className="lg:col-span-6 space-y-6">
          {/* Preferences */}
          <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] divide-y divide-[#EDE3D4] dark:divide-[#3E2036]">
            <PreferenceRow
              title="Rich Velvet Night Theme (Dark Mode)"
              subtitle="Switch between Warm Cream daylight and Velvet Night surfaces."
              icon={<Moon className="h-5 w-5" />}
              checked={preferences.darkMode}
              onToggle={(val) =>
                onUpdatePreferences((prev) => ({ ...prev, darkMode: val }))
              }
            />
            <PreferenceRow
              title="Haptic Feedback"
              subtitle="Vibration cue when confirming SOS, siren, or safe check-in."
              icon={<Vibrate className="h-5 w-5" />}
              checked={preferences.hapticFeedbackEnabled}
              onToggle={(val) =>
                onUpdatePreferences((prev) => ({
                  ...prev,
                  hapticFeedbackEnabled: val,
                }))
              }
            />
            <PreferenceRow
              title="Silent SOS Mode"
              subtitle="Trigger SOS discreetly without audible confirmation cues."
              icon={<BellOff className="h-5 w-5" />}
              checked={preferences.silentSosMode}
              onToggle={(val) =>
                onUpdatePreferences((prev) => ({ ...prev, silentSosMode: val }))
              }
            />
            <PreferenceRow
              title="Auto-Share Location on Journey"
              subtitle="Automatically arm live location sharing when a commute begins."
              icon={<Share2 className="h-5 w-5" />}
              checked={preferences.autoShareOnJourney}
              onToggle={(val) =>
                onUpdatePreferences((prev) => ({
                  ...prev,
                  autoShareOnJourney: val,
                }))
              }
            />
            <PreferenceRow
              title="Night Check-In Reminder"
              subtitle="Highlight check-in prompts for late-evening commutes."
              icon={<Shield className="h-5 w-5" />}
              checked={preferences.nightCheckInReminder}
              onToggle={(val) =>
                onUpdatePreferences((prev) => ({
                  ...prev,
                  nightCheckInReminder: val,
                }))
              }
            />
          </section>

          {/* Emergency Event History */}
          <section className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6">
            <h2 className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
              Emergency Event History
            </h2>
            {sosEvents.length === 0 ? (
              <p className="mt-2 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
                No emergency events recorded yet.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#EDE3D4] dark:divide-[#3E2036]">
                {sosEvents.map((event) => {
                  const eventKey = event.docId || event.id;
                  const detectionLabel =
                    DETECTION_TYPE_LABELS[event.detectionType ?? "MANUAL_SOS"];
                  const callLabel =
                    CALL_STATUS_LABELS[event.callStatus ?? "NOT_APPLICABLE"];
                  const attempts = sosCallAttempts
                    .filter((a) => a.eventDocId === eventKey)
                    .sort((a, b) => a.priorityRank - b.priorityRank);
                  const liveUrl =
                    event.isActive && event.liveShareToken
                      ? buildLiveLocationShareUrl(event.liveShareToken)
                      : "";
                  const sharingText =
                    event.locationSharingStatus === "ACTIVE"
                      ? "Active"
                      : event.locationSharingStatus === "UNAVAILABLE"
                      ? "Unavailable"
                      : "Stopped";

                  return (
                    <li
                      key={eventKey}
                      className="py-3.5 first:pt-0 last:pb-0 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                            event.isActive
                              ? "text-[#C81E1E]"
                              : "text-[#166534] dark:text-[#86EFAC]"
                          }`}
                        >
                          {!event.isActive && (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          {event.id} ·{" "}
                          {event.isActive
                            ? "Active"
                            : `Resolved${
                                event.resolvedAtMillis
                                  ? ` (${formatTimeClock(event.resolvedAtMillis)})`
                                  : ""
                              }`}
                        </span>
                        <span className="font-mono-tabular text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                          {formatDateTimeShort(event.triggeredAtMillis)}
                        </span>
                      </div>

                      <p className="text-xs font-medium text-[#21121B] dark:text-[#FAF3EB]">
                        {detectionLabel}
                        {event.isTest ? " · Test" : ""}
                        {event.confidenceScore && event.confidenceScore > 0
                          ? ` · ${event.confidenceScore}% confidence`
                          : ""}
                      </p>

                      <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                        Call: {callLabel} · Answered:{" "}
                        {event.answeredByName || "None"} · Acknowledgement:{" "}
                        {event.acknowledgementStatus === "ACKNOWLEDGED"
                          ? `Confirmed by ${event.acknowledgedByName || "contact"}`
                          : "None"}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                        <span>
                          Location sharing: {sharingText}
                          {event.locationUpdatedAtMillis
                            ? ` (updated ${formatTimeClock(
                                event.locationUpdatedAtMillis
                              )})`
                            : ""}
                        </span>
                        {liveUrl && (
                          <>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={() => onCopyLiveLink(liveUrl)}
                              className="inline-flex items-center gap-1 font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:underline"
                            >
                              <Link2 className="h-3 w-3" aria-hidden="true" />
                              Copy link
                            </button>
                            <a
                              href={liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#3A112F] dark:text-[#E8C68E] hover:underline"
                            >
                              <ExternalLink
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              Open
                            </a>
                          </>
                        )}
                      </div>

                      <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                        Location: {event.locationLabel}
                      </p>

                      {event.providerSummary && (
                        <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                          {event.providerSummary}
                        </p>
                      )}

                      {attempts.length > 0 && (
                        <ul className="mt-1.5 space-y-1 border-t border-[#EDE3D4] dark:border-[#3E2036] pt-1.5">
                          {attempts.map((att) => (
                            <li
                              key={att.attemptId}
                              className="text-xs text-[#6B5663] dark:text-[#CDB9C4]"
                            >
                              <span className="font-mono-tabular font-semibold text-[#21121B] dark:text-[#FAF3EB]">
                                #{att.priorityRank}
                              </span>{" "}
                              {att.contactName} · {formatAttemptStatus(att.status)}
                              {att.smsSent ? " · SMS sent" : ""}
                              {att.acknowledged ? " · Acknowledged" : ""}
                              {att.durationSeconds > 0
                                ? ` · ${att.durationSeconds}s`
                                : ""}
                              {att.errorMessage ? ` · ${att.errorMessage}` : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <button
            type="button"
            onClick={() => setClearConfirmOpen(true)}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[#C81E1E]/40 px-4 py-3 text-sm font-semibold text-[#C81E1E] hover:bg-[#FDE8E8] dark:hover:bg-[#3A1015] transition-colors"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Clear All Local App Data
          </button>
        </div>
      </div>

      {/* Edit Profile Modal */}
      {editOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 shadow-xl">
            <div className="flex items-center justify-between gap-4">
              <h2
                id="profile-modal-title"
                className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]"
              >
                Your Profile
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close modal"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6B5663] dark:text-[#CDB9C4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
              <InputField
                id="profile-name"
                label="Full Name"
                value={name}
                onChange={setName}
                placeholder="e.g. Ananya Sharma"
              />
              <InputField
                id="profile-phone"
                label="Mobile Number"
                value={phone}
                onChange={setPhone}
                placeholder="+91 98XXX XXXXX"
              />
              <div className="grid grid-cols-2 gap-3">
                <InputField
                  id="profile-neighborhood"
                  label="Neighborhood"
                  value={neighborhood}
                  onChange={setNeighborhood}
                  placeholder="Indiranagar"
                />
                <InputField
                  id="profile-city"
                  label="City"
                  value={city}
                  onChange={setCity}
                  placeholder="Bengaluru"
                />
              </div>
              <InputField
                id="profile-blood"
                label="Blood Group"
                value={bloodGroup}
                onChange={setBloodGroup}
                placeholder="O+"
              />
              <InputField
                id="profile-medical"
                label="Medical / Allergy Note"
                value={medicalNote}
                onChange={setMedicalNote}
                placeholder="Allergies or emergency notes"
              />

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-5 py-2 text-sm font-semibold text-white dark:text-[#280A20]"
                >
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clear All Data Confirmation Modal */}
      {clearConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 shadow-xl">
            <h2
              id="clear-modal-title"
              className="font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]"
            >
              Clear All Local Data?
            </h2>
            <p className="mt-2 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
              This permanently deletes your saved contacts, trips, saved safety
              places, SOS history, and profile from this browser.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAllData();
                  setClearConfirmOpen(false);
                }}
                className="min-h-[44px] rounded-xl bg-[#C81E1E] px-5 py-2 text-sm font-semibold text-white"
              >
                Clear Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function formatAttemptStatus(status: CallAttemptStatus): string {
  switch (status) {
    case "QUEUED":
      return "Queued";
    case "INITIATING":
      return "Dialing";
    case "RINGING":
      return "Ringing";
    case "IN_PROGRESS":
      return "In progress";
    case "ANSWERED":
      return "Answered";
    case "COMPLETED":
      return "Completed";
    case "ACKNOWLEDGED":
      return "Acknowledged";
    case "NO_ANSWER":
      return "No answer";
    case "BUSY":
      return "Busy";
    case "FAILED":
      return "Failed";
    case "CANCELED":
      return "Canceled";
    case "UNCONFIGURED":
      return "Not configured";
    case "SKIPPED_BLOCKED":
      return "Skipped";
  }
}

function PreferenceRow({
  title,
  subtitle,
  icon,
  checked,
  onToggle,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-4">
      <div className="flex items-start gap-3 min-w-0">
        <div className="mt-0.5 text-[#3A112F] dark:text-[#E8C68E] shrink-0">
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB]">
            {title}
          </p>
          <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">{subtitle}</p>
        </div>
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

function InputField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2 text-sm text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
      />
    </div>
  );
}
