import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import {
  attachConversationRelayWebSocket,
  createAutoSosRouter,
} from "./server/autoSosRouter.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const BHARAT_PLATE_REGEX = /\b(\d{2}\s*BH\s*\d{4}\s*[A-Z]{1,2})\b/;
const INDIA_PLATE_REGEX = /\b([A-Z]{2}\s*\d{1,2}\s*[A-Z]{1,3}\s*\d{1,4})\b/;

function extractBestPlateNumber(rawText: string): string {
  if (!rawText || !rawText.trim()) return "";
  const normalized = rawText
    .toUpperCase()
    .replace(/\bIND\b/g, " ")
    .replace(/\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const bhMatch = normalized.match(BHARAT_PLATE_REGEX);
  if (bhMatch?.[1]) {
    return bhMatch[1].replace(/[\s-]+/g, " ").trim();
  }

  const inMatch = normalized.match(INDIA_PLATE_REGEX);
  if (inMatch?.[1]) {
    return inMatch[1].replace(/[\s-]+/g, " ").trim();
  }

  const lines = rawText
    .toUpperCase()
    .split(/\r?\n/)
    .map((line) => line.replace(/[^A-Z0-9]/g, ""))
    .filter((line) => line.length >= 2 && line !== "IND");

  for (let i = 0; i < lines.length - 1; i++) {
    const combined = `${lines[i]} ${lines[i + 1]}`;
    const pairMatch = combined.match(INDIA_PLATE_REGEX);
    if (pairMatch?.[1]) {
      return pairMatch[1].replace(/[\s-]+/g, " ").trim();
    }
  }

  const fallback = lines.find(
    (line) =>
      line.length >= 5 &&
      line.length <= 12 &&
      /[A-Z]/.test(line) &&
      /[0-9]/.test(line)
  );
  return fallback ?? "";
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "suraksh" });
  });

  app.use(createAutoSosRouter());

  app.post("/api/scan-plate", async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: string;
        mimeType?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== "string") {
        res.status(400).json({ error: "Missing image data for plate scanning." });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, "");
      const safeMime =
        typeof mimeType === "string" && mimeType.startsWith("image/")
          ? mimeType
          : "image/jpeg";

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            "Automatic plate OCR requires a configured GEMINI_API_KEY secret. You can still enter the plate number manually below.",
          manualFallback: true,
        });
        return;
      }

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: cleanBase64,
              },
            },
            {
              text: "Extract the vehicle registration license plate number (especially Indian formats like 'MH 12 AB 1234', 'DL 01 CA 9876', or '22 BH 1234 AB') and any visible text from this image. Return JSON with plateNumber (clean uppercase plate with spaces, or empty string if none visible) and rawText (all legible text on/around the vehicle plate).",
            },
          ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              plateNumber: {
                type: Type.STRING,
                description: "Detected vehicle license plate number or empty string",
              },
              rawText: {
                type: Type.STRING,
                description: "Raw visible text extracted from the vehicle image",
              },
            },
            required: ["plateNumber", "rawText"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        plateNumber?: string;
        rawText?: string;
      };
      const rawText = (parsed.rawText ?? "").trim();
      const extracted =
        extractBestPlateNumber(parsed.plateNumber || "") ||
        extractBestPlateNumber(rawText) ||
        (parsed.plateNumber ?? "").trim().toUpperCase();

      res.json({
        plateNumber: extracted,
        rawText,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to scan vehicle plate.";
      console.error("[Suraksh] /api/scan-plate error:", message);
      res.status(500).json({
        error: "Unable to read vehicle plate from image right now. You can type it manually.",
      });
    }
  });

  app.get("/api/reverse-geocode", async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: "Invalid latitude or longitude." });
      return;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&zoom=16&addressdetails=1`;
      const response = await fetch(url, {
        headers: {
          "User-Agent": "SurakshSafetyWebApp/1.0",
          "Accept-Language": "en",
        },
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) {
        throw new Error(`Reverse geocode HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        display_name?: string;
        address?: Record<string, string>;
      };
      const addr = data.address ?? {};
      const parts = [
        addr.road || addr.neighbourhood || addr.suburb || addr.quarter,
        addr.city_district || addr.city || addr.town || addr.village,
        addr.state,
      ].filter(Boolean);
      const label =
        parts.length > 0
          ? parts.slice(0, 2).join(", ")
          : data.display_name?.split(",").slice(0, 2).join(",").trim() ||
            `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

      res.json({ addressLabel: label });
    } catch {
      res.json({
        addressLabel: `GPS ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      });
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.use((_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  attachConversationRelayWebSocket(httpServer);

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Suraksh server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
