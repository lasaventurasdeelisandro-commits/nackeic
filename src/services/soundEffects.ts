/**
 * NAKEIC Acoustic Feedback & Signature Call Sound Engine
 * Synthesizes custom, studio-grade harmonic tones via Web Audio API
 * (filtered spatial delay + detuned crystal partials) with zero external audio files.
 */

const SOUND_PREF_KEY = 'nakeic_sounds_enabled';

class SoundEffectsService {
  private ctx: AudioContext | null = null;
  private callLoopTimer: ReturnType<typeof setInterval> | null = null;
  private activeCallMode: 'outgoing' | 'incoming' | null = null;
  private callMasterGain: GainNode | null = null;
  private callEchoInput: GainNode | null = null;
  private previewStopTimer: ReturnType<typeof setTimeout> | null = null;

  public isEnabled(): boolean {
    if (typeof window === 'undefined') return true;
    try {
      return localStorage.getItem(SOUND_PREF_KEY) !== 'false';
    } catch {
      return true;
    }
  }

  public setEnabled(enabled: boolean) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
    } catch {
      // ignore storage restrictions
    }
    if (!enabled) {
      this.stopCallSounds();
    }
  }

  private getContext(ignorePreference = false): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!ignorePreference && !this.isEnabled()) return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Call synchronously inside a click/tap handler to unlock Web Audio on iOS & Android */
  public unlock() {
    this.getContext(true);
  }

  private ensureCallBus(ctx: AudioContext): { master: GainNode; echo: GainNode } | null {
    try {
      if (this.callMasterGain && this.callEchoInput) {
        const now = ctx.currentTime;
        this.callMasterGain.gain.cancelScheduledValues(now);
        this.callMasterGain.gain.setValueAtTime(0.85, now);
        return { master: this.callMasterGain, echo: this.callEchoInput };
      }

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.005, ctx.currentTime);
      compressor.release.setValueAtTime(0.2, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.85, ctx.currentTime);

      // Warm spatial echo/reverb tail for the invented NAKEIC signature chime
      const echoInput = ctx.createGain();
      echoInput.gain.setValueAtTime(0.32, ctx.currentTime);

      const delay = ctx.createDelay(1.0);
      delay.delayTime.setValueAtTime(0.165, ctx.currentTime);

      const echoFilter = ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.setValueAtTime(2200, ctx.currentTime);

      const feedback = ctx.createGain();
      feedback.gain.setValueAtTime(0.34, ctx.currentTime);

      echoInput.connect(delay);
      delay.connect(echoFilter);
      echoFilter.connect(feedback);
      feedback.connect(delay);
      echoFilter.connect(master);

      master.connect(compressor);
      compressor.connect(ctx.destination);

      this.callMasterGain = master;
      this.callEchoInput = echoInput;
      return { master, echo: echoInput };
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    startDelay: number,
    duration: number,
    type: OscillatorType = 'sine',
    peakGain = 0.08
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + startDelay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore Web Audio gesture restriction silently
    }
  }

  /**
   * Rich dual-detuned crystal harmonic bell note routed through lowpass filter + spatial delay.
   */
  private playPremiumHarmonicNote(
    ctx: AudioContext,
    bus: { master: GainNode; echo: GainNode },
    freq: number,
    startDelay: number,
    duration: number,
    peakGain: number,
    shimmerRatio = 2.0
  ) {
    try {
      const now = ctx.currentTime + startDelay;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.2, now);
      filter.frequency.setValueAtTime(Math.min(4800, freq * 5.2), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(900, freq * 2.1), now + duration);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peakGain, now + 0.018);
      env.gain.exponentialRampToValueAtTime(peakGain * 0.35, now + duration * 0.45);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      // Primary warm sine
      const oscMain = ctx.createOscillator();
      oscMain.type = 'sine';
      oscMain.frequency.setValueAtTime(freq, now);

      // Subtle chorus-detuned crystal triangle voice (+4.5 cents)
      const oscDetune = ctx.createOscillator();
      oscDetune.type = 'triangle';
      oscDetune.frequency.setValueAtTime(freq, now);
      oscDetune.detune.setValueAtTime(4.5, now);
      const detuneGain = ctx.createGain();
      detuneGain.gain.setValueAtTime(0.28, now);

      // Delicate harmonic overtone shimmer (octave/overtone)
      const oscOver = ctx.createOscillator();
      oscOver.type = 'sine';
      oscOver.frequency.setValueAtTime(freq * shimmerRatio, now);
      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(0.14, now);

      oscMain.connect(filter);
      oscDetune.connect(detuneGain);
      detuneGain.connect(filter);
      oscOver.connect(overGain);
      overGain.connect(filter);

      filter.connect(env);
      env.connect(bus.master);
      env.connect(bus.echo);

      oscMain.start(now);
      oscDetune.start(now);
      oscOver.start(now);

      const stopAt = now + duration + 0.04;
      oscMain.stop(stopAt);
      oscDetune.stop(stopAt);
      oscOver.stop(stopAt);
    } catch {
      // Ignore audio errors safely
    }
  }

  /**
   * NAKEIC "Pulso Álvarez" — Invented premium outgoing ringback sound
   * Warm D Lydian / F#m9 crystalline motif that plays when calling another person.
   */
  private playOutgoingPulse(ignorePreference = false) {
    const ctx = this.getContext(ignorePreference);
    if (!ctx) return;
    const bus = this.ensureCallBus(ctx);
    if (!bus) return;

    // Warm grounding pad D4 + A4 -> rising crystal resolution E5 -> F#5 -> A5/C#6 shimmer
    this.playPremiumHarmonicNote(ctx, bus, 293.66, 0.0, 0.95, 0.055, 2.0);   // D4 warm body
    this.playPremiumHarmonicNote(ctx, bus, 440.0, 0.02, 0.65, 0.065, 2.0);   // A4 fifth
    this.playPremiumHarmonicNote(ctx, bus, 659.25, 0.14, 0.62, 0.075, 2.0);  // E5
    this.playPremiumHarmonicNote(ctx, bus, 739.99, 0.28, 0.78, 0.085, 2.0);  // F#5
    this.playPremiumHarmonicNote(ctx, bus, 880.0, 0.54, 0.95, 0.072, 1.5);   // A5 (+ fifth shimmer)
    this.playPremiumHarmonicNote(ctx, bus, 1108.73, 0.66, 1.05, 0.042, 2.0); // C#6 airy glow
  }

  /**
   * NAKEIC "Aurora Halo" — Invented premium incoming call ringtone
   */
  private playIncomingPulse(ignorePreference = false) {
    const ctx = this.getContext(ignorePreference);
    if (!ctx) return;
    const bus = this.ensureCallBus(ctx);
    if (!bus) return;

    this.playPremiumHarmonicNote(ctx, bus, 293.66, 0.0, 1.15, 0.05, 2.0);    // D4 pad
    this.playPremiumHarmonicNote(ctx, bus, 739.99, 0.0, 0.48, 0.085, 2.0);   // F#5
    this.playPremiumHarmonicNote(ctx, bus, 880.0, 0.11, 0.52, 0.09, 2.0);    // A5
    this.playPremiumHarmonicNote(ctx, bus, 1108.73, 0.22, 0.6, 0.085, 2.0);  // C#6
    this.playPremiumHarmonicNote(ctx, bus, 1318.51, 0.34, 0.95, 0.075, 1.5); // E6

    // Second gentle answer-me cadence
    this.playPremiumHarmonicNote(ctx, bus, 880.0, 0.78, 0.55, 0.07, 2.0);    // A5
    this.playPremiumHarmonicNote(ctx, bus, 1174.66, 0.9, 0.85, 0.075, 2.0);  // D6

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([160, 80, 200]);
      }
    } catch {
      // ignore vibration block
    }
  }

  public startOutgoingCallSound() {
    if (!this.isEnabled()) return;
    if (this.activeCallMode === 'outgoing' && this.callLoopTimer) return;
    this.stopCallSounds();
    this.activeCallMode = 'outgoing';
    this.playOutgoingPulse();
    this.callLoopTimer = setInterval(() => {
      if (this.activeCallMode !== 'outgoing' || !this.isEnabled()) {
        this.stopCallSounds();
        return;
      }
      this.playOutgoingPulse();
    }, 2850);
  }

  public startIncomingCallSound() {
    if (!this.isEnabled()) return;
    if (this.activeCallMode === 'incoming' && this.callLoopTimer) return;
    this.stopCallSounds();
    this.activeCallMode = 'incoming';
    this.playIncomingPulse();
    this.callLoopTimer = setInterval(() => {
      if (this.activeCallMode !== 'incoming' || !this.isEnabled()) {
        this.stopCallSounds();
        return;
      }
      this.playIncomingPulse();
    }, 2350);
  }

  public stopCallSounds() {
    this.activeCallMode = null;
    if (this.callLoopTimer) {
      clearInterval(this.callLoopTimer);
      this.callLoopTimer = null;
    }
    if (this.previewStopTimer) {
      clearTimeout(this.previewStopTimer);
      this.previewStopTimer = null;
    }
    if (this.ctx && this.callMasterGain) {
      try {
        const now = this.ctx.currentTime;
        this.callMasterGain.gain.cancelScheduledValues(now);
        this.callMasterGain.gain.setValueAtTime(this.callMasterGain.gain.value, now);
        this.callMasterGain.gain.linearRampToValueAtTime(0.0001, now + 0.08);
      } catch {
        // ignore
      }
    }
  }

  public previewPremiumCallSound() {
    this.stopCallSounds();
    this.unlock();
    this.playOutgoingPulse(true);
    this.previewStopTimer = setTimeout(() => {
      this.previewStopTimer = null;
    }, 1800);
  }

  public playCallConnected() {
    this.stopCallSounds();
    const ctx = this.getContext();
    if (!ctx) return;
    const bus = this.ensureCallBus(ctx);
    if (!bus) return;
    this.playPremiumHarmonicNote(ctx, bus, 880.0, 0.0, 0.28, 0.075, 2.0);
    this.playPremiumHarmonicNote(ctx, bus, 1318.51, 0.09, 0.45, 0.085, 1.5);
  }

  public playCallEnded() {
    this.stopCallSounds();
    const ctx = this.getContext();
    if (!ctx) return;
    const bus = this.ensureCallBus(ctx);
    if (!bus) return;
    this.playPremiumHarmonicNote(ctx, bus, 659.25, 0.0, 0.24, 0.065, 1.5);
    this.playPremiumHarmonicNote(ctx, bus, 440.0, 0.1, 0.38, 0.055, 1.5);
  }

  public playCheckInSuccess() {
    this.playTone(523.25, 0, 0.14, 'triangle', 0.09); // C5
    this.playTone(659.25, 0.08, 0.16, 'triangle', 0.09); // E5
    this.playTone(783.99, 0.16, 0.24, 'triangle', 0.11); // G5
    this.playTone(1046.5, 0.25, 0.34, 'sine', 0.09); // C6
  }

  public playChestWin() {
    this.playTone(587.33, 0, 0.12, 'sine', 0.1);
    this.playTone(783.99, 0.07, 0.14, 'sine', 0.1);
    this.playTone(987.77, 0.14, 0.16, 'sine', 0.1);
    this.playTone(1174.66, 0.21, 0.28, 'triangle', 0.11);
  }

  public playGiftCombo(comboCount = 1) {
    const base = Math.min(980, 440 + (comboCount - 1) * 55);
    this.playTone(base, 0, 0.12, 'triangle', 0.07);
    this.playTone(base * 1.25, 0.06, 0.18, 'sine', 0.08);
  }

  public playMessagePop() {
    this.playTone(680, 0, 0.07, 'sine', 0.04);
  }
}

export const soundEffects = new SoundEffectsService();
