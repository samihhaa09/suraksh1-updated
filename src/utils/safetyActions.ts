import type { DeviceLocation, EmergencyContact } from "../types/suraksh";

export function cleanPhoneForDial(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

export function dialPhoneNumber(phone: string): void {
  const clean = cleanPhoneForDial(phone);
  if (!clean) return;
  window.location.href = `tel:${clean}`;
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildGoogleMapsSearchUrl(
  query: string,
  loc: DeviceLocation | null
): string {
  const q = loc
    ? `${query} near ${loc.latitude.toFixed(5)},${loc.longitude.toFixed(5)}`
    : query;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export function buildSosMessageText(
  userName: string,
  loc: DeviceLocation | null,
  fallbackPlace: string
): string {
  const sender = userName.trim() || "Me";
  const placeText = loc?.addressLabel || fallbackPlace || "Current location";
  const pinLine = loc
    ? `\nLive GPS Pin: ${buildGoogleMapsPinUrl(loc.latitude, loc.longitude)}`
    : "";
  return `EMERGENCY SOS from ${sender} via Suraksh!\nLocation: ${placeText}${pinLine}\nPlease call or reach out immediately.`;
}

export function buildCheckInText(
  userName: string,
  loc: DeviceLocation | null,
  tripSummary?: string
): string {
  const sender = userName.trim() || "Me";
  const parts = [`Suraksh Safety Check-In from ${sender}.`];
  if (tripSummary) parts.push(`Trip: ${tripSummary}`);
  if (loc) {
    parts.push(
      `Location: ${loc.addressLabel} (${buildGoogleMapsPinUrl(
        loc.latitude,
        loc.longitude
      )})`
    );
  }
  return parts.join("\n");
}

export function launchSmsComposer(
  phones: string[],
  body: string
): void {
  const recipients = phones
    .map(cleanPhoneForDial)
    .filter(Boolean)
    .join(",");
  const separator = /iPhone|iPad|iPod/i.test(navigator.userAgent) ? "&" : "?";
  window.location.href = `sms:${recipients}${separator}body=${encodeURIComponent(
    body
  )}`;
}

export async function shareTextOrCopy(
  title: string,
  text: string,
  url?: string
): Promise<"shared" | "copied" | "failed"> {
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return "shared";
    }
  } catch {
    // Fall back to clipboard if user cancels or Web Share fails
  }

  try {
    const fullText = url ? `${text}\n${url}` : text;
    await navigator.clipboard.writeText(fullText);
    return "copied";
  } catch {
    return "failed";
  }
}

export async function shareImageDataUrlAndText(
  imageDataUrl: string,
  title: string,
  text: string
): Promise<"shared" | "copied" | "failed"> {
  try {
    if (navigator.share && navigator.canShare) {
      const res = await fetch(imageDataUrl);
      const blob = await res.blob();
      const file = new File([blob], "suraksh-vehicle-plate.jpg", {
        type: blob.type || "image/jpeg",
      });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title,
          text,
          files: [file],
        });
        return "shared";
      }
    }
  } catch {
    // Fallback below
  }
  return shareTextOrCopy(title, text);
}

export function resizeImageFileToDataUrl(
  file: File,
  maxDimension = 800
): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const scale = Math.min(
          1,
          maxDimension / Math.max(img.width, img.height)
        );
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        resolve({ dataUrl, mimeType: "image/jpeg" });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function getSmsTargets(contacts: EmergencyContact[]): string[] {
  const prioritized = contacts.filter(
    (c) => c.isPrimary || c.autoShareLocation
  );
  return (prioritized.length > 0 ? prioritized : contacts).map((c) => c.phone);
}

export function formatTimeClock(millis: number, locale = "en-IN"): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(millis));
}

export function formatDateTimeShort(millis: number, locale = "en-IN"): string {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(millis));
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
