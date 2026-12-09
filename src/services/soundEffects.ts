/**
 * NAKEIC Acoustic Feedback Engine
 * Lightweight Web Audio synthesizer for pleasant check-in chimes, gift combos,
 * and coin chest celebrations without external media files.
 */

const SOUND_PREF_KEY = 'nakeic_sounds_enabled';

class SoundEffectsService {
  private ctx: AudioContext | null = null;

  public isEnabled(): boolean {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(SOUND_PREF_KEY) !== 'false';
  }

  public setEnabled(enabled: boolean) {
    if (typeof window === 'undefined') return;
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined' || !this.isEnabled()) return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  private playTone(freq: number, startDelay: number, duration: number, type: OscillatorType = 'sine', peakGain = 0.08) {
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

  public playCheckInSuccess() {
    this.playTone(523.25, 0, 0.14, 'triangle', 0.09);     // C5
    this.playTone(659.25, 0.08, 0.16, 'triangle', 0.09);  // E5
    this.playTone(783.99, 0.16, 0.24, 'triangle', 0.11);  // G5
    this.playTone(1046.5, 0.25, 0.34, 'sine', 0.09);      // C6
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
