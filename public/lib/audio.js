/**
 * Synthesized Web Audio API alerts + Web Speech API voice announcements.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq, startOffset, duration, volume, type = 'sine') {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    const safeVol = Math.max(0.001, Math.min(1, volume)) * 0.24;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(safeVol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSubGain(volume = 0.7, delta = 1) {
    if (volume <= 0) return;
    if (delta >= 10) {
      this.playTone(587.33, 0, 0.16, volume, 'triangle');
      this.playTone(880, 0.08, 0.24, volume, 'sine');
    } else {
      this.playTone(659.25, 0, 0.14, volume * 0.85, 'sine');
      this.playTone(987.77, 0.06, 0.2, volume * 0.85, 'sine');
    }
  }

  playSubLoss(volume = 0.4) {
    if (volume <= 0) return;
    this.playTone(330, 0, 0.14, volume * 0.5, 'sine');
    this.playTone(261.63, 0.08, 0.18, volume * 0.45, 'sine');
  }

  playMilestoneFanfare(volume = 0.8) {
    if (volume <= 0) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, idx * 0.09, 0.35, volume, 'triangle');
    });
  }

  speakAnnouncement(text, volume = 0.85) {
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.volume = Math.max(0, Math.min(1, volume));
      utter.rate = 1.02;
      utter.pitch = 1.04;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore if browser blocks autoplay speech prior to user interaction
    }
  }
}

export const soundEngine = new SoundEngine();
