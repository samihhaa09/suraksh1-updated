import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let cachedProjectId: string | null = null;
let certCache: CertCache | null = null;

export function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  const configPath = path.resolve(__dirname, "..", "firebase-applet-config.json");
  const raw = fs.readFileSync(configPath, "utf8");
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (
    !parsed.projectId ||
    typeof parsed.projectId !== "string" ||
    parsed.projectId === "remixed-project-id"
  ) {
    throw new Error("Firebase projectId is not configured.");
  }
  cachedProjectId = parsed.projectId;
  return cachedProjectId;
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64");
}

async function fetchGooglePublicCerts(
  forceRefresh = false
): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }

  const response = await fetch(CERTS_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch Firebase signing certs (${response.status}).`);
  }

  const cacheControl = response.headers.get("cache-control") ?? "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSeconds = maxAgeMatch ? Math.min(21600, Number(maxAgeMatch[1])) : 300;

  const certs = (await response.json()) as Record<string, string>;
  certCache = {
    certs,
    expiresAtMs: now + Math.max(60, maxAgeSeconds) * 1000,
  };
  return certs;
}

/**
 * Verifies a Firebase Auth ID token (RS256) using Google's public x509 certs.
 * Requires no IAM permissions or service account keys and works on Starter Tier projects.
 */
export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseUser> {
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed authentication token.");
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString("utf8"));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
  } catch {
    throw new Error("Invalid authentication token encoding.");
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw new Error("Unsupported authentication token algorithm.");
  }

  const projectId = getFirebaseProjectId();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const clockSkewSec = 60;

  if (payload.aud !== projectId) {
    throw new Error("Authentication token audience mismatch.");
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error("Authentication token issuer mismatch.");
  }
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) {
    throw new Error("Authentication token missing subject.");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec - clockSkewSec) {
    throw new Error("Authentication token has expired.");
  }
  if (typeof payload.iat !== "number" || payload.iat > nowSec + clockSkewSec) {
    throw new Error("Authentication token issued-at time is invalid.");
  }
  if (
    typeof payload.auth_time === "number" &&
    payload.auth_time > nowSec + clockSkewSec
  ) {
    throw new Error("Authentication token auth_time is invalid.");
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error("Authentication token signing key not recognized.");
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
  const signature = base64UrlDecode(signatureB64);
  const isValid = crypto.verify("RSA-SHA256", signingInput, certPem, signature);
  if (!isValid) {
    throw new Error("Authentication token signature verification failed.");
  }

  if (payload.email_verified !== true) {
    throw new Error("Verified Google account email is required.");
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : "",
    emailVerified: true,
    name: typeof payload.name === "string" ? payload.name : "",
  };
}

export async function authenticateBearerHeader(
  authorizationHeader: string | undefined
): Promise<VerifiedFirebaseUser | null> {
  if (!authorizationHeader || !authorizationHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authorizationHeader.slice("Bearer ".length).trim();
  if (!token || token.length > 8192) {
    return null;
  }
  return verifyFirebaseIdToken(token);
}
