/**
 * Web Audio sweeping deterrent siren (880 Hz <-> 1920 Hz with 3rd harmonic)
 * and optional mobile torch strobe + vibration cues matching Suraksh's SirenStrobeController.
 */
class SirenStrobeEngine {
  private audioCtx: AudioContext | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private lfo: OscillatorNode | null = null;
  private masterGain: GainNode | null = null;
  private torchTimer: number | null = null;
  private torchTrack: MediaStreamTrack | null = null;
  private isRunning = false;

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.startAudioSiren();
    void this.startTorchStrobe();
  }

  stop(): void {
    if (!this.isRunning) return;
    this.isRunning = false;
    this.stopAudioSiren();
    this.stopTorchStrobe();
  }

  private startAudioSiren(): void {
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextCtor) return;

      const ctx = new AudioContextCtor();
      this.audioCtx = ctx;

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.45, ctx.currentTime);
      masterGain.connect(ctx.destination);
      this.masterGain = masterGain;

      // Primary oscillator sweeping around 1400 Hz
      const oscPrimary = ctx.createOscillator();
      oscPrimary.type = "sine";
      oscPrimary.frequency.setValueAtTime(1400, ctx.currentTime);

      // 3rd harmonic for high attention cut-through
      const oscHarmonic = ctx.createOscillator();
      oscHarmonic.type = "triangle";
      oscHarmonic.frequency.setValueAtTime(4200, ctx.currentTime);

      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(0.28, ctx.currentTime);

      // LFO sweeping +/- 520 Hz at ~0.85 Hz (1.2s sweep cycle)
      const lfo = ctx.createOscillator();
      lfo.type = "triangle";
      lfo.frequency.setValueAtTime(0.85, ctx.currentTime);

      const lfoGainPrimary = ctx.createGain();
      lfoGainPrimary.gain.setValueAtTime(520, ctx.currentTime);

      const lfoGainHarmonic = ctx.createGain();
      lfoGainHarmonic.gain.setValueAtTime(1560, ctx.currentTime);

      lfo.connect(lfoGainPrimary);
      lfo.connect(lfoGainHarmonic);
      lfoGainPrimary.connect(oscPrimary.frequency);
      lfoGainHarmonic.connect(oscHarmonic.frequency);

      oscPrimary.connect(masterGain);
      oscHarmonic.connect(harmonicGain);
      harmonicGain.connect(masterGain);

      oscPrimary.start();
      oscHarmonic.start();
      lfo.start();

      this.oscPrimary = oscPrimary;
      this.oscHarmonic = oscHarmonic;
      this.lfo = lfo;
    } catch {
      // Browser audio playback may be restricted without interaction; fail silently.
    }
  }

  private stopAudioSiren(): void {
    try {
      this.oscPrimary?.stop();
      this.oscHarmonic?.stop();
      this.lfo?.stop();
      this.oscPrimary?.disconnect();
      this.oscHarmonic?.disconnect();
      this.lfo?.disconnect();
      this.masterGain?.disconnect();
      if (this.audioCtx && this.audioCtx.state !== "closed") {
        void this.audioCtx.close();
      }
    } catch {
      // Ignore cleanup errors
    } finally {
      this.oscPrimary = null;
      this.oscHarmonic = null;
      this.lfo = null;
      this.masterGain = null;
      this.audioCtx = null;
    }
  }

  private async startTorchStrobe(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      if (!this.isRunning) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const track = stream.getVideoTracks()[0];
      const capabilities = track?.getCapabilities?.() as
        | { torch?: boolean }
        | undefined;
      if (!track || !capabilities?.torch) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.torchTrack = track;
      let torchOn = false;
      this.torchTimer = window.setInterval(() => {
        if (!this.isRunning || !this.torchTrack) return;
        torchOn = !torchOn;
        void this.torchTrack
          .applyConstraints({
            advanced: [{ torch: torchOn } as MediaTrackConstraintSet],
          })
          .catch(() => {});
      }, 150);
    } catch {
      // Camera permission denied or torch not supported on desktop; screen strobe remains active.
    }
  }

  private stopTorchStrobe(): void {
    if (this.torchTimer !== null) {
      window.clearInterval(this.torchTimer);
      this.torchTimer = null;
    }
    if (this.torchTrack) {
      try {
        void this.torchTrack
          .applyConstraints({
            advanced: [{ torch: false } as MediaTrackConstraintSet],
          })
          .catch(() => {});
        this.torchTrack.stop();
      } catch {
        // Ignore
      }
      this.torchTrack = null;
    }
  }
}

export const sirenEngine = new SirenStrobeEngine();

export function triggerHapticCue(
  enabled: boolean,
  pattern: "soft" | "sos"
): void {
  if (!enabled || typeof navigator === "undefined" || !navigator.vibrate) {
    return;
  }
  try {
    if (pattern === "sos") {
      navigator.vibrate([180, 90, 180, 90, 260]);
    } else {
      navigator.vibrate(45);
    }
  } catch {
    // Ignore unsupported platforms
  }
}
