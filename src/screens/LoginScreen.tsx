import {
  ArrowRight,
  Compass,
  Loader2,
  MapPin,
  Phone,
  Shield,
  Users,
} from "lucide-react";
import { INDIA_HELPLINES } from "../types/suraksh";
import { dialPhoneNumber } from "../utils/safetyActions";

interface LoginScreenProps {
  isSigningIn: boolean;
  statusMessage: string | null;
  onSignInWithGoogle: () => void;
  onContinueLocal: () => void;
}

export function LoginScreen({
  isSigningIn,
  statusMessage,
  onSignInWithGoogle,
  onContinueLocal,
}: LoginScreenProps) {
  return (
    <div className="min-h-screen bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB] flex flex-col justify-center px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 overflow-hidden rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] shadow-sm lg:grid-cols-12 lg:items-stretch">
        {/* Left Brand & Safety Overview Panel */}
        <section className="lg:col-span-6 flex flex-col justify-between bg-gradient-to-br from-[#3A112F] to-[#5E1B47] p-7 sm:p-10 text-white">
          <div className="space-y-6">
            <div className="flex items-center gap-3.5">
              <img
                src="/assets/suraksh-emblem.jpg"
                alt="Suraksh emblem"
                referrerPolicy="no-referrer"
                className="h-12 w-12 rounded-2xl object-cover border border-white/20 bg-[#280A20]"
              />
              <div>
                <span className="font-display text-2xl font-bold tracking-tight">
                  Suraksh
                </span>
                <p className="text-xs text-[#F3E7D0]">
                  Personal Safety &amp; Emergency Assistance
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-balance">
                Your safety shield, synced across every device.
              </h1>
              <p className="text-sm leading-relaxed text-white/85">
                Keep your trusted emergency contacts, Smart Journeys, vehicle
                plate logs, and safe zones backed up securely in Firebase
                Firestore.
              </p>
            </div>
          </div>

          <ul className="mt-8 space-y-4 border-t border-white/15 pt-6 text-sm">
            <li className="flex items-start gap-3">
              <Users
                className="mt-0.5 h-5 w-5 shrink-0 text-[#E8C68E]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-white">
                  Trusted Contacts &amp; 1-Tap SOS
                </p>
                <p className="text-xs text-white/75">
                  Instant emergency calling, SMS alerts, and SOS history logs.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <Compass
                className="mt-0.5 h-5 w-5 shrink-0 text-[#E8C68E]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-white">
                  Smart Journey &amp; Vehicle Plate Scanner
                </p>
                <p className="text-xs text-white/75">
                  Live ETA check-ins and automatic cab/auto license plate
                  capture.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <MapPin
                className="mt-0.5 h-5 w-5 shrink-0 text-[#E8C68E]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-white">
                  GPS Safety Map &amp; Deterrent Siren
                </p>
                <p className="text-xs text-white/75">
                  Saved safe zones, nearby police search, and 1-tap loud alarm.
                </p>
              </div>
            </li>
          </ul>
        </section>

        {/* Right Sign-In Action Panel */}
        <section className="lg:col-span-6 flex flex-col justify-between p-7 sm:p-10">
          <div className="space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#3A112F] dark:text-[#E8C68E]">
                <Shield className="h-4 w-4" aria-hidden="true" />
                <span>Private Cloud Safety Vault</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
                Sign in to Suraksh
              </h2>
              <p className="text-sm leading-relaxed text-[#6B5663] dark:text-[#CDB9C4]">
                Use your Google account to sync your emergency contacts, medical
                card, journeys, and safety places privately with Firestore.
              </p>
            </div>

            {statusMessage && (
              <div
                role="status"
                className="rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-4 py-3 text-xs font-medium text-[#21121B] dark:text-[#FAF3EB]"
              >
                {statusMessage}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onSignInWithGoogle}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-3 rounded-2xl bg-[#3A112F] dark:bg-[#E8C68E] px-5 py-3 text-sm font-semibold text-white dark:text-[#280A20] hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                {isSigningIn ? (
                  <Loader2
                    className="h-5 w-5 animate-spin shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                )}
                {isSigningIn ? "Signing in with Google..." : "Continue with Google"}
              </button>

              <button
                type="button"
                onClick={onContinueLocal}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[#E3D6C5] dark:border-[#5B3650] bg-transparent px-5 py-2.5 text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] transition-colors"
              >
                <span>Continue without account (Local Mode)</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Emergency Quick Dial Footer — Always Accessible Without Sign-In */}
          <div className="mt-8 border-t border-[#EDE3D4] dark:border-[#3E2036] pt-6">
            <p className="text-xs font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
              Immediate Emergency? Tap to call directly without signing in:
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2.5">
              {INDIA_HELPLINES.map((helpline) => (
                <button
                  key={helpline.number}
                  type="button"
                  onClick={() => dialPhoneNumber(helpline.number)}
                  className="flex min-h-[48px] flex-col items-center justify-center rounded-xl border border-[#C81E1E]/30 bg-[#FDE8E8]/60 dark:bg-[#3A1015]/60 px-2 py-2 text-center hover:border-[#C81E1E] transition-colors"
                >
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-sm font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                    <Phone className="h-3 w-3" aria-hidden="true" />
                    {helpline.number}
                  </span>
                  <span className="mt-0.5 text-[11px] text-[#6B5663] dark:text-[#CDB9C4] truncate max-w-full">
                    {helpline.title.split(" ")[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
