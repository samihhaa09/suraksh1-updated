import { ExotelVoiceProvider } from "./exotelProvider.ts";
import { TwilioVoiceProvider } from "./twilioProvider.ts";
import type { ProviderConfigStatus, VoiceProvider } from "./types.ts";

const twilioProvider = new TwilioVoiceProvider();
const exotelProvider = new ExotelVoiceProvider();

export function getActiveVoiceProvider(): VoiceProvider {
  const selected = (process.env.VOICE_PROVIDER ?? "twilio").trim().toLowerCase();
  if (selected === "exotel") {
    return exotelProvider;
  }
  return twilioProvider;
}

export function getAllProviderStatuses(): {
  active: ProviderConfigStatus;
  available: { id: string; displayName: string; configured: boolean }[];
} {
  const active = getActiveVoiceProvider().getConfigStatus();
  return {
    active,
    available: [
      {
        id: twilioProvider.id,
        displayName: twilioProvider.displayName,
        configured: twilioProvider.getConfigStatus().configured,
      },
      {
        id: exotelProvider.id,
        displayName: exotelProvider.displayName,
        configured: exotelProvider.getConfigStatus().configured,
      },
    ],
  };
}
