// FOGSPLIT — Procedural Web Audio Engine (Zero external audio assets, -1dBFS limiter, iOS gesture unlock)

const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export function createAudioEngine({ onCaption } = {}) {
  let ctx = null;
  let limiter = null;
  let muted = false;
  let lastPingAt = 0;

  function emitCaption(text) {
    if (typeof onCaption === 'function') onCaption(text);
  }

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      limiter.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone({ freq, endFreq = null, type = 'sine', duration = 0.18, gain = 0.14, delay = 0 }) {
    const ac = ensureContext();
    if (!ac || !limiter) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(limiter);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    unlock() {
      ensureContext();
    },
    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      emitCaption(muted ? 'Audio muted · captions on' : 'Audio live');
    },
    isMuted() {
      return muted;
    },
    playSlice() {
      emitCaption('Sliced · Mint lasers locked');
      tone({ freq: 523.25, endFreq: 783.99, type: 'triangle', duration: 0.11, gain: 0.18 });
      tone({ freq: 783.99, type: 'sine', duration: 0.16, gain: 0.12, delay: 0.055 });
    },
    playMerge() {
      emitCaption('Merged quiet blocks');
      tone({ freq: 196.0, endFreq: 146.83, type: 'sine', duration: 0.28, gain: 0.2 });
      tone({ freq: 293.66, type: 'triangle', duration: 0.22, gain: 0.1, delay: 0.04 });
    },
    playLaserMatch(combo = 1) {
      const now = performance.now();
      if (now - lastPingAt < 140) return; // Cap voice rate cleanly at ~6/sec
      lastPingAt = now;
      const idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, combo - 1));
      const f = PENTATONIC_HZ[idx];
      tone({ freq: f, type: 'sine', duration: 0.15, gain: 0.11 });
      tone({ freq: f * 2, type: 'triangle', duration: 0.09, gain: 0.035 });
    },
    playBatchStart() {
      emitCaption('Holding 2s Batch Sweep...');
      tone({ freq: 329.63, endFreq: 392.0, type: 'sine', duration: 0.2, gain: 0.11 });
    },
    playBatchTick(beat = 1) {
      const freqs = [392.0, 440.0, 523.25];
      tone({ freq: freqs[Math.min(2, Math.max(0, beat - 1))], type: 'triangle', duration: 0.09, gain: 0.1 });
    },
    playBatchChord(count = 2) {
      emitCaption(`Golden Batch x${count} locked!`);
      // Lush Cmaj9 marimba bloom
      const chord = [261.63, 329.63, 392.0, 493.88, 587.33];
      chord.forEach((f, i) => {
        tone({ freq: f, type: i < 2 ? 'sine' : 'triangle', duration: 0.42, gain: 0.1, delay: i * 0.03 });
      });
    },
    playWalkaway() {
      emitCaption('Rider walked away');
      tone({ freq: 293.66, endFreq: 196.0, type: 'sine', duration: 0.24, gain: 0.1 });
    },
    playShiftComplete() {
      emitCaption('Shift Complete!');
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone({ freq: f, type: 'triangle', duration: 0.35, gain: 0.14, delay: i * 0.08 });
      });
    },
    playOddity(kind = 'quirk') {
      if (kind === 'police-chase') {
        tone({ freq: 620, endFreq: 860, type: 'triangle', duration: 0.13, gain: 0.11 });
        tone({ freq: 860, endFreq: 600, type: 'triangle', duration: 0.15, gain: 0.09, delay: 0.12 });
      } else if (kind === 'cat-rub') {
        tone({ freq: 440, endFreq: 590, type: 'sine', duration: 0.18, gain: 0.11 });
        tone({ freq: 220, endFreq: 260, type: 'sine', duration: 0.24, gain: 0.07, delay: 0.06 });
      } else {
        tone({ freq: 587.33, type: 'sine', duration: 0.14, gain: 0.11 });
        tone({ freq: 880.0, type: 'triangle', duration: 0.18, gain: 0.09, delay: 0.08 });
      }
    },
    playInteriorEnter() {
      [293.66, 369.99, 440.0, 587.33].forEach((f, i) => {
        tone({ freq: f, type: i < 2 ? 'sine' : 'triangle', duration: 0.42, gain: 0.09, delay: i * 0.055 });
      });
    },
    playInteriorChime() {
      tone({ freq: 659.25, type: 'sine', duration: 0.18, gain: 0.1 });
      tone({ freq: 987.77, type: 'triangle', duration: 0.22, gain: 0.06, delay: 0.06 });
    }
  };
}
