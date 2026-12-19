import type {
  AutoSosSensitivity,
  FallDetectionResult,
  SensorMonitorStatus,
} from "../types/suraksh";

const GRAVITY_MS2 = 9.80665;
const COOLDOWN_MS = 30_000;
const BASELINE_WINDOW_MS = 1600;
const IMPACT_SEARCH_WINDOW_MS = 1200;
const POST_IMPACT_WINDOW_MS = 2200;
const POST_IMPACT_QUIET_TAIL_MS = 1200;
const SAMPLE_TIMEOUT_MS = 2500;

export interface MotionSample {
  timestampMs: number;
  axG: number;
  ayG: number;
  azG: number;
  linearMagG: number;
  gyroMagDegPerSec: number;
  betaDeg: number | null;
  gammaDeg: number | null;
}

export interface DetectionThresholds {
  freeFallMaxG: number;
  freeFallMinDurationMs: number;
  freeFallMinSamples: number;
  impactMinG: number;
  directImpactMinG: number;
  elevatedSampleG: number;
  elevatedMinSamples: number;
  gyroMinDegPerSec: number;
  orientationDeltaMinDeg: number;
  stillnessMaxStdDevG: number;
  minConfidence: number;
}

export const SENSITIVITY_THRESHOLDS: Record<
  AutoSosSensitivity,
  DetectionThresholds
> = {
  LOW: {
    freeFallMaxG: 0.38,
    freeFallMinDurationMs: 140,
    freeFallMinSamples: 3,
    impactMinG: 3.1,
    directImpactMinG: 4.2,
    elevatedSampleG: 2.0,
    elevatedMinSamples: 2,
    gyroMinDegPerSec: 180,
    orientationDeltaMinDeg: 48,
    stillnessMaxStdDevG: 0.24,
    minConfidence: 78,
  },
  MEDIUM: {
    freeFallMaxG: 0.48,
    freeFallMinDurationMs: 120,
    freeFallMinSamples: 3,
    impactMinG: 2.5,
    directImpactMinG: 3.4,
    elevatedSampleG: 1.7,
    elevatedMinSamples: 2,
    gyroMinDegPerSec: 140,
    orientationDeltaMinDeg: 38,
    stillnessMaxStdDevG: 0.3,
    minConfidence: 68,
  },
  HIGH: {
    freeFallMaxG: 0.56,
    freeFallMinDurationMs: 100,
    freeFallMinSamples: 2,
    impactMinG: 2.1,
    directImpactMinG: 2.8,
    elevatedSampleG: 1.5,
    elevatedMinSamples: 2,
    gyroMinDegPerSec: 110,
    orientationDeltaMinDeg: 30,
    stillnessMaxStdDevG: 0.36,
    minConfidence: 60,
  },
};

type DetectorPhase =
  | "IDLE"
  | "FREE_FALL"
  | "AWAITING_IMPACT"
  | "POST_IMPACT_CHECK";

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function magnitude(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

function angleBetweenDegrees(a: Vec3, b: Vec3): number {
  const ma = magnitude(a.x, a.y, a.z);
  const mb = magnitude(b.x, b.y, b.z);
  if (ma < 0.05 || mb < 0.05) return 0;
  const dot = Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y + a.z * b.z) / (ma * mb)));
  return (Math.acos(dot) * 180) / Math.PI;
}

function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance);
}

interface DeviceMotionWithPermission extends DeviceMotionEvent {
  requestPermission?: () => Promise<"granted" | "denied">;
}

interface DeviceOrientationWithPermission extends DeviceOrientationEvent {
  requestPermission?: () => Promise<"granted" | "denied">;
}

export function isMotionSensorSupported(): boolean {
  return typeof window !== "undefined" && "DeviceMotionEvent" in window;
}

export function requiresIosMotionPermission(): boolean {
  if (!isMotionSensorSupported()) return false;
  const ctor = window.DeviceMotionEvent as unknown as DeviceMotionWithPermission;
  return typeof ctor.requestPermission === "function";
}

export async function requestMotionSensorPermission(): Promise<
  "granted" | "denied" | "unsupported"
> {
  if (!isMotionSensorSupported()) return "unsupported";
  try {
    const motionCtor =
      window.DeviceMotionEvent as unknown as DeviceMotionWithPermission;
    if (typeof motionCtor.requestPermission === "function") {
      const motionRes = await motionCtor.requestPermission();
      if (motionRes !== "granted") return "denied";
    }
    const orientCtor =
      window.DeviceOrientationEvent as unknown as DeviceOrientationWithPermission;
    if (typeof orientCtor?.requestPermission === "function") {
      await orientCtor.requestPermission().catch(() => "denied");
    }
    return "granted";
  } catch {
    return "denied";
  }
}

export interface FallImpactDetectorCallbacks {
  onDetected: (result: FallDetectionResult) => void;
  onStatusChange: (status: SensorMonitorStatus) => void;
}

/**
 * Multi-stage mobile motion sensor detector (accelerometer + gyroscope + orientation).
 * Requires multiple corroborating readings across free-fall/impact, rotational/tilt shift,
 * and post-impact stillness so single acceleration spikes do not cause false alarms.
 *
 * NOTE: On the web platform, browser JavaScript is suspended when the screen locks or the
 * browser is backgrounded. See /android-autosos/ for the native Kotlin foreground service.
 */
export class FallImpactDetector {
  private callbacks: FallImpactDetectorCallbacks;
  private thresholds: DetectionThresholds;
  private phase: DetectorPhase = "IDLE";
  private isListening = false;
  private hasReceivedSample = false;
  private lastTriggerMs = 0;

  private baselineSamples: MotionSample[] = [];
  private preEventGravity: Vec3 = { x: 0, y: 0, z: 1 };
  private preEventBeta: number | null = null;
  private preEventGamma: number | null = null;

  private freeFallStartMs = 0;
  private freeFallEndMs = 0;
  private freeFallSampleCount = 0;
  private freeFallDurationMs = 0;

  private impactStartMs = 0;
  private peakImpactG = 0;
  private elevatedSampleCount = 0;
  private peakGyroDegPerSec = 0;
  private isDirectImpactCandidate = false;
  private postImpactSamples: MotionSample[] = [];

  private latestBeta: number | null = null;
  private latestGamma: number | null = null;
  private prevMagG = 1;
  private prevSampleMs = 0;

  private sampleTimeoutId: number | null = null;
  private wakeLockSentinel: { release: () => Promise<void> } | null = null;
  private keepScreenAwake = false;

  constructor(
    callbacks: FallImpactDetectorCallbacks,
    sensitivity: AutoSosSensitivity = "MEDIUM"
  ) {
    this.callbacks = callbacks;
    this.thresholds = SENSITIVITY_THRESHOLDS[sensitivity];
  }

  setSensitivity(sensitivity: AutoSosSensitivity): void {
    this.thresholds = SENSITIVITY_THRESHOLDS[sensitivity];
  }

  async setKeepScreenAwake(enabled: boolean): Promise<void> {
    this.keepScreenAwake = enabled;
    if (!enabled) {
      await this.releaseWakeLock();
    } else if (this.isListening) {
      await this.acquireWakeLock();
    }
  }

  start(): void {
    if (this.isListening) return;
    if (!isMotionSensorSupported()) {
      this.callbacks.onStatusChange("UNSUPPORTED");
      return;
    }

    this.resetPipeline();
    this.hasReceivedSample = false;
    this.isListening = true;

    window.addEventListener("devicemotion", this.handleDeviceMotion);
    window.addEventListener("deviceorientation", this.handleDeviceOrientation);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);

    if (document.hidden) {
      this.callbacks.onStatusChange("PAUSED_BACKGROUND");
    } else {
      this.callbacks.onStatusChange("WAITING_FOR_SAMPLES");
    }

    this.sampleTimeoutId = window.setTimeout(() => {
      if (this.isListening && !this.hasReceivedSample && !document.hidden) {
        this.callbacks.onStatusChange("NO_SENSOR_DATA");
      }
    }, SAMPLE_TIMEOUT_MS);

    if (this.keepScreenAwake) {
      void this.acquireWakeLock();
    }
  }

  stop(): void {
    if (this.sampleTimeoutId !== null) {
      window.clearTimeout(this.sampleTimeoutId);
      this.sampleTimeoutId = null;
    }
    window.removeEventListener("devicemotion", this.handleDeviceMotion);
    window.removeEventListener("deviceorientation", this.handleDeviceOrientation);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    this.isListening = false;
    this.hasReceivedSample = false;
    this.resetPipeline();
    void this.releaseWakeLock();
    this.callbacks.onStatusChange("DISABLED");
  }

  private async acquireWakeLock(): Promise<void> {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: {
          request: (type: "screen") => Promise<{ release: () => Promise<void> }>;
        };
      };
      if (!nav.wakeLock || document.hidden || this.wakeLockSentinel) return;
      this.wakeLockSentinel = await nav.wakeLock.request("screen");
    } catch {
      // Ignore Wake Lock refusal (battery saver / unsupported browser)
    }
  }

  private async releaseWakeLock(): Promise<void> {
    if (!this.wakeLockSentinel) return;
    try {
      await this.wakeLockSentinel.release();
    } catch {
      // Ignore
    } finally {
      this.wakeLockSentinel = null;
    }
  }

  private handleVisibilityChange = (): void => {
    if (!this.isListening) return;
    if (document.hidden) {
      this.callbacks.onStatusChange("PAUSED_BACKGROUND");
    } else {
      this.callbacks.onStatusChange(
        this.hasReceivedSample ? "ACTIVE" : "NO_SENSOR_DATA"
      );
      if (this.keepScreenAwake) {
        void this.acquireWakeLock();
      }
    }
  };

  private handleDeviceOrientation = (event: DeviceOrientationEvent): void => {
    if (typeof event.beta === "number" && Number.isFinite(event.beta)) {
      this.latestBeta = event.beta;
    }
    if (typeof event.gamma === "number" && Number.isFinite(event.gamma)) {
      this.latestGamma = event.gamma;
    }
  };

  private handleDeviceMotion = (event: DeviceMotionEvent): void => {
    const acc = event.accelerationIncludingGravity;
    if (!acc) return;
    const ax = acc.x;
    const ay = acc.y;
    const az = acc.z;
    if (
      typeof ax !== "number" ||
      typeof ay !== "number" ||
      typeof az !== "number" ||
      !Number.isFinite(ax) ||
      !Number.isFinite(ay) ||
      !Number.isFinite(az)
    ) {
      return;
    }
    // Some desktop browsers emit (0, 0, 0) continuously without real hardware
    if (ax === 0 && ay === 0 && az === 0) return;

    if (!this.hasReceivedSample) {
      this.hasReceivedSample = true;
      if (this.sampleTimeoutId !== null) {
        window.clearTimeout(this.sampleTimeoutId);
        this.sampleTimeoutId = null;
      }
      if (!document.hidden) {
        this.callbacks.onStatusChange("ACTIVE");
      }
    }

    const lin = event.acceleration;
    const linearMagG =
      lin &&
      typeof lin.x === "number" &&
      typeof lin.y === "number" &&
      typeof lin.z === "number" &&
      Number.isFinite(lin.x) &&
      Number.isFinite(lin.y) &&
      Number.isFinite(lin.z)
        ? magnitude(lin.x, lin.y, lin.z) / GRAVITY_MS2
        : Math.abs(magnitude(ax, ay, az) / GRAVITY_MS2 - 1);

    const rot = event.rotationRate;
    const gyroMagDegPerSec =
      rot &&
      typeof rot.alpha === "number" &&
      typeof rot.beta === "number" &&
      typeof rot.gamma === "number" &&
      Number.isFinite(rot.alpha) &&
      Number.isFinite(rot.beta) &&
      Number.isFinite(rot.gamma)
        ? magnitude(rot.alpha, rot.beta, rot.gamma)
        : 0;

    this.ingestSample(
      {
        timestampMs: Date.now(),
        axG: ax / GRAVITY_MS2,
        ayG: ay / GRAVITY_MS2,
        azG: az / GRAVITY_MS2,
        linearMagG,
        gyroMagDegPerSec,
        betaDeg: this.latestBeta,
        gammaDeg: this.latestGamma,
      },
      false
    );
  };

  /**
   * Public ingestion method also exercised by Test Mode's synthetic waveform
   * so the exact same multi-stage detection pipeline is tested end-to-end.
   */
  ingestSample(sample: MotionSample, isSyntheticTest = false): void {
    const t = this.thresholds;
    const now = sample.timestampMs;
    const magG = magnitude(sample.axG, sample.ayG, sample.azG);
    const dtSec =
      this.prevSampleMs > 0 ? Math.max(0.005, (now - this.prevSampleMs) / 1000) : 0.02;
    const jerkGPerSec = Math.abs(magG - this.prevMagG) / dtSec;
    this.prevMagG = magG;
    this.prevSampleMs = now;

    if (!isSyntheticTest && now - this.lastTriggerMs < COOLDOWN_MS) {
      return;
    }

    if (this.phase === "IDLE") {
      // Keep calm rolling baseline of pre-event gravity orientation
      if (Math.abs(magG - 1) < 0.35) {
        this.baselineSamples.push(sample);
        const cutoff = now - BASELINE_WINDOW_MS;
        while (
          this.baselineSamples.length > 0 &&
          this.baselineSamples[0].timestampMs < cutoff
        ) {
          this.baselineSamples.shift();
        }
      }

      if (magG <= t.freeFallMaxG) {
        this.snapshotPreEventBaseline(sample);
        this.phase = "FREE_FALL";
        this.freeFallStartMs = now;
        this.freeFallEndMs = now;
        this.freeFallSampleCount = 1;
        this.freeFallDurationMs = 0;
        this.peakGyroDegPerSec = sample.gyroMagDegPerSec;
        this.isDirectImpactCandidate = false;
        return;
      }

      // Direct severe impact candidate (e.g. phone knocked downward from short height)
      if (
        magG >= t.directImpactMinG &&
        sample.gyroMagDegPerSec >= t.gyroMinDegPerSec &&
        jerkGPerSec >= 35
      ) {
        this.snapshotPreEventBaseline(sample);
        this.phase = "POST_IMPACT_CHECK";
        this.impactStartMs = now;
        this.peakImpactG = magG;
        this.elevatedSampleCount = 1;
        this.peakGyroDegPerSec = sample.gyroMagDegPerSec;
        this.freeFallDurationMs = 0;
        this.isDirectImpactCandidate = true;
        this.postImpactSamples = [sample];
      }
      return;
    }

    if (this.phase === "FREE_FALL") {
      this.peakGyroDegPerSec = Math.max(
        this.peakGyroDegPerSec,
        sample.gyroMagDegPerSec
      );
      if (magG <= t.freeFallMaxG) {
        this.freeFallEndMs = now;
        this.freeFallSampleCount += 1;
        this.freeFallDurationMs = this.freeFallEndMs - this.freeFallStartMs;
        // Guard against stuck sensor (impossible > 4s phone free fall)
        if (this.freeFallDurationMs > 4000) {
          this.resetPipeline();
        }
        return;
      }

      if (
        this.freeFallDurationMs >= t.freeFallMinDurationMs &&
        this.freeFallSampleCount >= t.freeFallMinSamples
      ) {
        this.phase = "AWAITING_IMPACT";
        this.impactStartMs = 0;
        this.peakImpactG = magG;
        this.elevatedSampleCount = magG >= t.elevatedSampleG ? 1 : 0;
        if (magG >= t.impactMinG) {
          this.impactStartMs = now;
          this.phase = "POST_IMPACT_CHECK";
          this.postImpactSamples = [sample];
        }
      } else {
        this.resetPipeline();
      }
      return;
    }

    if (this.phase === "AWAITING_IMPACT") {
      this.peakGyroDegPerSec = Math.max(
        this.peakGyroDegPerSec,
        sample.gyroMagDegPerSec
      );
      if (magG >= t.elevatedSampleG) {
        this.elevatedSampleCount += 1;
      }
      if (magG > this.peakImpactG) {
        this.peakImpactG = magG;
      }

      if (this.peakImpactG >= t.impactMinG) {
        this.impactStartMs = now;
        this.phase = "POST_IMPACT_CHECK";
        this.postImpactSamples = [sample];
        return;
      }

      if (now - this.freeFallEndMs > IMPACT_SEARCH_WINDOW_MS) {
        this.resetPipeline();
      }
      return;
    }

    if (this.phase === "POST_IMPACT_CHECK") {
      this.postImpactSamples.push(sample);
      const elapsed = now - this.impactStartMs;

      // Capture peak bounces within the first 450ms of impact
      if (elapsed <= 450) {
        if (magG >= t.elevatedSampleG) {
          this.elevatedSampleCount += 1;
        }
        if (magG > this.peakImpactG) {
          this.peakImpactG = magG;
        }
        this.peakGyroDegPerSec = Math.max(
          this.peakGyroDegPerSec,
          sample.gyroMagDegPerSec
        );
      }

      if (elapsed < POST_IMPACT_WINDOW_MS) {
        return;
      }

      // Reject single-sample glitches immediately
      if (this.elevatedSampleCount < t.elevatedMinSamples) {
        this.resetPipeline();
        return;
      }

      const tailCutoff = now - POST_IMPACT_QUIET_TAIL_MS;
      const tailSamples = this.postImpactSamples.filter(
        (s) => s.timestampMs >= tailCutoff
      );
      const tailMags = tailSamples.map((s) => magnitude(s.axG, s.ayG, s.azG));
      const postStdDevG = standardDeviation(tailMags);

      const settledGravity = this.averageGravity(
        tailSamples.length > 0 ? tailSamples : this.postImpactSamples
      );
      const vecDeltaDeg = angleBetweenDegrees(this.preEventGravity, settledGravity);

      let eulerDeltaDeg = 0;
      const lastOrient = tailSamples[tailSamples.length - 1];
      if (
        this.preEventBeta !== null &&
        this.preEventGamma !== null &&
        lastOrient?.betaDeg !== null &&
        lastOrient?.gammaDeg !== null
      ) {
        eulerDeltaDeg = Math.sqrt(
          Math.pow(lastOrient.betaDeg - this.preEventBeta, 2) +
            Math.pow(lastOrient.gammaDeg - this.preEventGamma, 2)
        );
      }
      const orientationDeltaDeg = Math.min(180, Math.max(vecDeltaDeg, eulerDeltaDeg));

      // Compute multi-signal confidence (0..100)
      let confidence = 0;
      if (!this.isDirectImpactCandidate) {
        confidence += Math.min(30, 18 + (this.freeFallDurationMs / 350) * 12);
        confidence += Math.min(
          30,
          16 + ((this.peakImpactG - t.impactMinG) / 2.2) * 14
        );
      } else {
        // Direct impact requires strong corroboration from impact + tilt + stillness
        confidence += Math.min(
          32,
          16 + ((this.peakImpactG - t.directImpactMinG) / 2.0) * 16
        );
      }

      if (orientationDeltaDeg >= t.orientationDeltaMinDeg) {
        confidence += Math.min(20, 10 + (orientationDeltaDeg / 90) * 10);
      }
      if (this.peakGyroDegPerSec >= t.gyroMinDegPerSec) {
        confidence += Math.min(10, 5 + (this.peakGyroDegPerSec / 400) * 5);
      }
      if (postStdDevG <= t.stillnessMaxStdDevG) {
        confidence += 18;
      } else if (postStdDevG <= t.stillnessMaxStdDevG * 1.6) {
        confidence += 6;
      } else {
        // Continuous active motion after impact (likely picked up / walking normally)
        confidence -= 18;
      }

      const finalConfidence = Math.max(0, Math.min(100, Math.round(confidence)));

      if (finalConfidence >= t.minConfidence) {
        if (!isSyntheticTest) {
          this.lastTriggerMs = now;
        }
        const result: FallDetectionResult = {
          detectionType: this.isDirectImpactCandidate
            ? "POSSIBLE_HARD_IMPACT"
            : "POSSIBLE_FALL_IMPACT",
          confidenceScore: finalConfidence,
          freeFallDurationMs: Math.round(this.freeFallDurationMs),
          peakImpactG: Number(this.peakImpactG.toFixed(2)),
          peakGyroDegPerSec: Math.round(this.peakGyroDegPerSec),
          orientationDeltaDeg: Math.round(orientationDeltaDeg),
          postImpactStdDevG: Number(postStdDevG.toFixed(3)),
          detectedAtMillis: now,
          isSyntheticTest,
        };
        this.resetPipeline();
        this.callbacks.onDetected(result);
        return;
      }

      this.resetPipeline();
    }
  }

  private snapshotPreEventBaseline(fallback: MotionSample): void {
    const source =
      this.baselineSamples.length > 0 ? this.baselineSamples : [fallback];
    this.preEventGravity = this.averageGravity(source);
    const withOrient = source.filter(
      (s) => s.betaDeg !== null && s.gammaDeg !== null
    );
    if (withOrient.length > 0) {
      this.preEventBeta =
        withOrient.reduce((sum, s) => sum + (s.betaDeg ?? 0), 0) /
        withOrient.length;
      this.preEventGamma =
        withOrient.reduce((sum, s) => sum + (s.gammaDeg ?? 0), 0) /
        withOrient.length;
    } else {
      this.preEventBeta = fallback.betaDeg;
      this.preEventGamma = fallback.gammaDeg;
    }
  }

  private averageGravity(samples: MotionSample[]): Vec3 {
    if (samples.length === 0) return { x: 0, y: 0, z: 1 };
    let x = 0;
    let y = 0;
    let z = 0;
    for (const s of samples) {
      x += s.axG;
      y += s.ayG;
      z += s.azG;
    }
    return { x: x / samples.length, y: y / samples.length, z: z / samples.length };
  }

  private resetPipeline(): void {
    this.phase = "IDLE";
    this.freeFallStartMs = 0;
    this.freeFallEndMs = 0;
    this.freeFallSampleCount = 0;
    this.freeFallDurationMs = 0;
    this.impactStartMs = 0;
    this.peakImpactG = 0;
    this.elevatedSampleCount = 0;
    this.peakGyroDegPerSec = 0;
    this.isDirectImpactCandidate = false;
    this.postImpactSamples = [];
  }
}

/**
 * Generates and runs a realistic multi-sample phone drop-and-impact waveform
 * through the real FallImpactDetector state machine for Test Mode verification.
 */
export function runSyntheticFallWaveformTest(
  sensitivity: AutoSosSensitivity
): FallDetectionResult | null {
  let detected: FallDetectionResult | null = null;
  const detector = new FallImpactDetector(
    {
      onDetected: (res) => {
        detected = res;
      },
      onStatusChange: () => {},
    },
    sensitivity
  );

  const stepMs = 20; // 50 Hz
  let t = Date.now() - 4000;

  // 1. Calm upright baseline (800 ms, portrait tilt ~75 deg)
  for (let i = 0; i < 40; i++) {
    detector.ingestSample(
      {
        timestampMs: t,
        axG: 0.02,
        ayG: 0.96,
        azG: 0.26,
        linearMagG: 0.03,
        gyroMagDegPerSec: 4,
        betaDeg: 75,
        gammaDeg: 1,
      },
      true
    );
    t += stepMs;
  }

  // 2. Free-fall + tumble (320 ms, ~0.18g, strong rotation)
  for (let i = 0; i < 16; i++) {
    detector.ingestSample(
      {
        timestampMs: t,
        axG: 0.1,
        ayG: 0.12,
        azG: 0.08,
        linearMagG: 0.85,
        gyroMagDegPerSec: 310,
        betaDeg: 75 - i * 4,
        gammaDeg: i * 3,
      },
      true
    );
    t += stepMs;
  }

  // 3. Multi-sample impact spike (120 ms, peaking ~4.1g)
  const impactProfile = [2.4, 4.1, 3.2, 1.9, 1.4, 1.15];
  for (const g of impactProfile) {
    detector.ingestSample(
      {
        timestampMs: t,
        axG: g * 0.25,
        ayG: g * 0.15,
        azG: g * 0.95,
        linearMagG: Math.abs(g - 1),
        gyroMagDegPerSec: 260,
        betaDeg: 6,
        gammaDeg: 4,
      },
      true
    );
    t += stepMs;
  }

  // 4. Post-impact settled stillness flat on ground (2400 ms, ~70 deg orientation shift)
  for (let i = 0; i < 120; i++) {
    const jitter = (i % 2 === 0 ? 1 : -1) * 0.015;
    detector.ingestSample(
      {
        timestampMs: t,
        axG: 0.02 + jitter,
        ayG: 0.03 - jitter,
        azG: 0.99,
        linearMagG: 0.02,
        gyroMagDegPerSec: 2,
        betaDeg: 2,
        gammaDeg: 1,
      },
      true
    );
    t += stepMs;
  }

  return detected;
}
