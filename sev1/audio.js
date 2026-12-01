// Root Cause Wilds · Procedural Web Audio Soundscape & Adaptive Soundtrack Engine
// Pure dependency-free ES module (zero external audio assets; 100% Web Audio API).

const MUTE_STORAGE_KEY = 'nishad_sev1_muted';

const GAIN_LEVELS = {
  master: 0.35,
  music: 0.16,
  ambience: 0.10,
  sfx: 0.28
};

const INDOOR_ZONES = new Set([
  'kafka_pavilion',
  'payments_pavilion',
  'command_terrace'
]);

// Golden Hour: Cmaj9 -> Am9 -> Fmaj7#11 -> G6/9
const GOLDEN_PROGRESSION = [
  {
    name: 'Cmaj9',
    chord: [48, 55, 59, 62, 64],
    arp: [67, 71, 74, 76, 79]
  },
  {
    name: 'Am9',
    chord: [45, 52, 55, 59, 60],
    arp: [64, 67, 71, 72, 76]
  },
  {
    name: 'Fmaj7#11',
    chord: [41, 48, 52, 57, 59],
    arp: [67, 69, 71, 76, 79]
  },
  {
    name: 'G6/9',
    chord: [43, 50, 52, 57, 59],
    arp: [64, 67, 69, 71, 74]
  }
];

// Twilight: Dm9 -> Bbmaj7 -> Gm9 -> A7sus4
const TWILIGHT_PROGRESSION = [
  {
    name: 'Dm9',
    chord: [50, 57, 60, 64, 65],
    arp: [69, 72, 76, 77, 81]
  },
  {
    name: 'Bbmaj7',
    chord: [46, 53, 57, 60, 62],
    arp: [65, 69, 72, 74, 77]
  },
  {
    name: 'Gm9',
    chord: [43, 50, 53, 57, 58],
    arp: [62, 65, 69, 70, 74]
  },
  {
    name: 'A7sus4',
    chord: [45, 52, 55, 62, 64],
    arp: [67, 69, 74, 76, 81]
  }
];

const ARP_PATTERNS = [
  [
    { beatOffset: 1.5, idx: 0, vel: 0.62 },
    { beatOffset: 2.25, idx: 2, vel: 0.74 },
    { beatOffset: 3.0, idx: 3, vel: 0.52 }
  ],
  [
    { beatOffset: 1.75, idx: 1, vel: 0.66 },
    { beatOffset: 2.5, idx: 4, vel: 0.58 }
  ],
  [
    { beatOffset: 1.25, idx: 2, vel: 0.56 },
    { beatOffset: 2.0, idx: 1, vel: 0.68 },
    { beatOffset: 2.75, idx: 3, vel: 0.72 },
    { beatOffset: 3.5, idx: 0, vel: 0.46 }
  ],
  [
    { beatOffset: 2.0, idx: 3, vel: 0.64 },
    { beatOffset: 3.0, idx: 1, vel: 0.54 }
  ]
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    if (desc && desc.value) return desc.value;
  } catch (_) {}
  return null;
}

function readStoredMute() {
  try {
    const store = getStorage();
    if (!store) return false;
    const raw = store.getItem(MUTE_STORAGE_KEY);
    return raw === '1' || raw === 'true';
  } catch (_) {
    return false;
  }
}

function writeStoredMute(muted) {
  try {
    const store = getStorage();
    if (!store) return;
    store.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch (_) {}
}

function resolveAudioContextCtor() {
  if (typeof globalThis === 'undefined') return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

function rampParam(param, ctx, target, durationSec = 0.25) {
  if (!param || !ctx) return;
  const now = ctx.currentTime;
  const current = Number.isFinite(param.value) ? param.value : target;
  param.cancelScheduledValues(now);
  param.setValueAtTime(current, now);
  param.linearRampToValueAtTime(target, now + Math.max(0.015, durationSec));
}

function createSafePanner(ctx, panValue = 0) {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(panValue, -1, 1);
    return panner;
  }
  const passthrough = ctx.createGain();
  passthrough.gain.value = 1;
  return passthrough;
}

/**
 * Generates a seamless looping pink/brown-blended noise buffer using
 * equal-power tail-to-head crossfading so loop boundaries never click.
 */
function createSeamlessNoiseBuffer(ctx, durationSec = 6.0, mode = 'pink') {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.floor(sampleRate * durationSec);
  const fadeLen = Math.floor(sampleRate * 0.5);
  const totalGen = length + fadeLen;
  const raw = new Float32Array(totalGen);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let brown = 0;
  let maxAbs = 0.001;

  for (let i = 0; i < totalGen; i++) {
    const white = Math.random() * 2 - 1;
    let sample;
    if (mode === 'brown') {
      brown = (brown + 0.022 * white) / 1.022;
      sample = brown * 3.2;
    } else {
      // Paul Kellet's refined pink-noise filter
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
      b6 = white * 0.115926;
    }
    raw[i] = sample;
    const abs = Math.abs(sample);
    if (abs > maxAbs) maxAbs = abs;
  }

  const norm = 0.82 / maxAbs;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const out = buffer.getChannelData(0);

  // Seamless wrap: at i = 0, out[0] = raw[length] (contiguous with out[length - 1] = raw[length - 1]);
  // by i = fadeLen - 1, out[fadeLen - 1] blends smoothly into raw[fadeLen - 1] (contiguous with out[fadeLen]).
  for (let i = 0; i < fadeLen; i++) {
    const phase = (i / fadeLen) * Math.PI * 0.5;
    const wTail = Math.cos(phase);
    const wHead = Math.sin(phase);
    out[i] = (raw[length + i] * wTail + raw[i] * wHead) * norm;
  }
  for (let i = fadeLen; i < length; i++) {
    out[i] = raw[i] * norm;
  }

  return buffer;
}

/**
 * Generates a warm, damped stereo acoustic hall impulse response for lush spatial depth.
 */
function createWarmReverbImpulse(ctx, durationSec = 1.95, decay = 2.7) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Soft pre-delay envelope (~14ms) so dry transients stay crisp
      const attack = smoothstep(0, 0.008, t);
      const env = attack * Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      // Progressive high-frequency absorption over tail decay
      const damp = 0.28 - 0.18 * t;
      lp += damp * (white - lp);
      data[i] = lp * env * 0.65;
    }
  }

  return impulse;
}

export function createSoundEngine() {
  let muted = readStoredMute();
  let disposed = false;
  let unlocked = false;

  let ctx = null;
  let masterGain = null;
  let limiter = null;
  let musicBus = null;
  let musicToneFilter = null;
  let ambienceBus = null;
  let sfxBus = null;
  let reverbSend = null;
  let pinkNoiseBuffer = null;
  let brownNoiseBuffer = null;

  // Continuous ambience graph references
  let ambienceNodes = null;
  const activeSourceNodes = new Set();
  const activeIntervals = new Set();
  const activeTimeouts = new Set();

  let chordStep = 0;
  let barCounter = 0;
  let lastFootstepAtMs = 0;

  const zoneState = {
    zoneId: 'courtyard',
    distToFountain: 6,
    mood: 'golden'
  };

  const appliedTargets = {
    fountainGain: -1,
    fountainFreq: -1,
    breezeGain: -1,
    breezeFreq: -1,
    serverHumGain: -1,
    musicCutoff: -1
  };

  function trackTimeout(fn, delayMs) {
    if (disposed) return null;
    const id = setTimeout(() => {
      activeTimeouts.delete(id);
      if (!disposed) fn();
    }, delayMs);
    activeTimeouts.add(id);
    return id;
  }

  function trackInterval(fn, intervalMs) {
    if (disposed) return null;
    const id = setInterval(() => {
      if (!disposed) fn();
    }, intervalMs);
    activeIntervals.add(id);
    return id;
  }

  function registerSource(src) {
    activeSourceNodes.add(src);
    src.onended = () => {
      activeSourceNodes.delete(src);
    };
    return src;
  }

  function canPlaySfx() {
    if (disposed || muted || !ctx) return false;
    return ctx.state === 'running';
  }

  /**
   * Warm Fender Rhodes / felt electric-piano voice:
   * Fundamental sine + rapidly decaying gentle bell-tine FM harmonic,
   * shaped through a warm lowpass envelope so it never sounds synthetic or harsh.
   */
  function triggerRhodesVoice({
    freq,
    startTime,
    duration = 3.9,
    velocity = 0.2,
    pan = 0,
    destination = musicToneFilter,
    reverbAmount = 0.34
  }) {
    if (!ctx || !destination || disposed) return;

    const endTime = startTime + duration;
    const carrier = registerSource(ctx.createOscillator());
    const modulator = registerSource(ctx.createOscillator());
    const subWarmth = registerSource(ctx.createOscillator());

    const modGain = ctx.createGain();
    const subGain = ctx.createGain();
    const voiceFilter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = createSafePanner(ctx, pan);

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, startTime);

    // Gentle 2nd-harmonic Rhodes tine kiss on attack, decaying into warm sine
    modulator.type = 'sine';
    modulator.frequency.setValueAtTime(freq * 2, startTime);
    const modPeak = freq * clamp(velocity * 1.45, 0.08, 0.42);
    modGain.gain.setValueAtTime(0.001, startTime);
    modGain.gain.linearRampToValueAtTime(modPeak, startTime + 0.008);
    modGain.gain.exponentialRampToValueAtTime(Math.max(0.01, freq * 0.025), startTime + 0.24);
    modGain.gain.linearRampToValueAtTime(0, endTime);

    // Subtle triangle body warmth
    subWarmth.type = 'triangle';
    subWarmth.frequency.setValueAtTime(freq, startTime);
    subWarmth.detune.setValueAtTime(pan >= 0 ? 2.4 : -2.4, startTime);
    subGain.gain.setValueAtTime(0.16, startTime);

    voiceFilter.type = 'lowpass';
    voiceFilter.frequency.setValueAtTime(Math.min(2600, freq * 5.2), startTime);
    voiceFilter.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 2.1), startTime + duration * 0.72);
    voiceFilter.Q.value = 0.65;

    const peakGain = clamp(velocity, 0.01, 0.45);
    const sustainGain = Math.max(0.0005, peakGain * 0.42);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.026);
    env.gain.exponentialRampToValueAtTime(sustainGain, startTime + 0.55);
    env.gain.exponentialRampToValueAtTime(0.0004, endTime - 0.04);
    env.gain.linearRampToValueAtTime(0, endTime);

    modulator.connect(modGain);
    modGain.connect(carrier.frequency);

    carrier.connect(voiceFilter);
    subWarmth.connect(subGain);
    subGain.connect(voiceFilter);

    voiceFilter.connect(env);
    env.connect(panner);
    panner.connect(destination);

    if (reverbSend && reverbAmount > 0) {
      const wet = ctx.createGain();
      wet.gain.value = reverbAmount;
      panner.connect(wet);
      wet.connect(reverbSend);
    }

    modulator.start(startTime);
    carrier.start(startTime);
    subWarmth.start(startTime);

    const stopAt = endTime + 0.03;
    modulator.stop(stopAt);
    carrier.stop(stopAt);
    subWarmth.stop(stopAt);
  }

  /**
   * Soft velocity-shaped celesta / damped harp bell pluck for arpeggios & melodic accents.
   */
  function triggerBellPluck({
    freq,
    startTime,
    duration = 1.65,
    velocity = 0.16,
    pan = 0,
    destination = musicToneFilter,
    reverbAmount = 0.48
  }) {
    if (!ctx || !destination || disposed) return;

    const endTime = startTime + duration;
    const fundamental = registerSource(ctx.createOscillator());
    const overtone = registerSource(ctx.createOscillator());
    const overtoneGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = createSafePanner(ctx, pan);

    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freq, startTime);

    // Soft marimba/celesta 3rd-harmonic sparkle that vanishes quickly
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 3, startTime);
    overtoneGain.gain.setValueAtTime(0.14 * clamp(velocity * 3.5, 0.3, 1), startTime);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);
    overtoneGain.gain.linearRampToValueAtTime(0, startTime + 0.18);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4200, freq * 4.5), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 1.45), endTime);
    filter.Q.value = 0.5;

    const peak = clamp(velocity, 0.008, 0.4);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0004, peak * 0.18), startTime + duration * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0002, endTime - 0.03);
    env.gain.linearRampToValueAtTime(0, endTime);

    fundamental.connect(filter);
    overtone.connect(overtoneGain);
    overtoneGain.connect(filter);

    filter.connect(env);
    env.connect(panner);
    panner.connect(destination);

    if (reverbSend && reverbAmount > 0) {
      const wet = ctx.createGain();
      wet.gain.value = reverbAmount;
      panner.connect(wet);
      wet.connect(reverbSend);
    }

    fundamental.start(startTime);
    overtone.start(startTime);
    fundamental.stop(endTime + 0.03);
    overtone.stop(startTime + 0.22);
  }

  function applyZoneAmbienceTargets(rampSec = 0.45, force = false) {
    if (!ctx || !ambienceNodes || disposed) return;

    const isIndoor = INDOOR_ZONES.has(zoneState.zoneId);
    const isTwilight = zoneState.mood === 'twilight';
    const dist = Number.isFinite(zoneState.distToFountain) ? Math.max(0, zoneState.distToFountain) : 14;

    // 1. Water fountain shimmer: rises within dist < 10, attenuated indoors
    const rawProx = dist < 10 ? 1 - dist / 10 : 0;
    const smoothProx = rawProx * rawProx * (3 - 2 * rawProx);
    const indoorFountainAtten = isIndoor ? 0.12 : 1.0;
    const fountainGain = Number((smoothProx * indoorFountainAtten * 0.72).toFixed(4));
    const fountainFreq = Math.round(780 + smoothProx * 560);

    // 2. Coastal SF/Seattle breeze vs warm server-room hum indoors
    const breezeGain = isIndoor ? 0.14 : (isTwilight ? 0.46 : 0.54);
    const breezeFreq = isIndoor ? 250 : (isTwilight ? 640 : 820);
    const serverHumGain = isIndoor
      ? (zoneState.zoneId === 'command_terrace' ? 0.26 : 0.34)
      : 0.0;

    // 3. Subtle warmth shaping on background music bed
    const musicCutoff = isIndoor
      ? (isTwilight ? 1350 : 1650)
      : (isTwilight ? 1750 : 2350);

    if (force || Math.abs(fountainGain - appliedTargets.fountainGain) > 0.008) {
      appliedTargets.fountainGain = fountainGain;
      rampParam(ambienceNodes.fountainGain.gain, ctx, fountainGain, rampSec);
    }
    if (force || Math.abs(fountainFreq - appliedTargets.fountainFreq) > 18) {
      appliedTargets.fountainFreq = fountainFreq;
      rampParam(ambienceNodes.fountainShimmerFilter.frequency, ctx, fountainFreq, rampSec);
    }
    if (force || Math.abs(breezeGain - appliedTargets.breezeGain) > 0.01) {
      appliedTargets.breezeGain = breezeGain;
      rampParam(ambienceNodes.breezeGain.gain, ctx, breezeGain, rampSec);
    }
    if (force || Math.abs(breezeFreq - appliedTargets.breezeFreq) > 20) {
      appliedTargets.breezeFreq = breezeFreq;
      rampParam(ambienceNodes.breezeLowpass.frequency, ctx, breezeFreq, rampSec);
    }
    if (force || Math.abs(serverHumGain - appliedTargets.serverHumGain) > 0.01) {
      appliedTargets.serverHumGain = serverHumGain;
      rampParam(ambienceNodes.serverHumGain.gain, ctx, serverHumGain, rampSec * 1.2);
    }
    if (force || Math.abs(musicCutoff - appliedTargets.musicCutoff) > 40) {
      appliedTargets.musicCutoff = musicCutoff;
      rampParam(musicToneFilter.frequency, ctx, musicCutoff, rampSec * 1.4);
    }
  }

  /**
   * Distant Pacific Northwest / SF park songbird chirp (chickadee / sparrow phrases).
   */
  function playDistantSongbird() {
    if (!ctx || disposed || muted || ctx.state !== 'running') return;

    const isIndoor = INDOOR_ZONES.has(zoneState.zoneId);
    const isTwilight = zoneState.mood === 'twilight';
    // Fewer birds late in twilight, softer/muffled indoors
    if (isTwilight && Math.random() < 0.45) return;

    const now = ctx.currentTime + 0.03;
    const noteCount = 2 + Math.floor(Math.random() * 2);
    const baseFreq = isTwilight
      ? 2150 + Math.random() * 480
      : 2550 + Math.random() * 950;
    const pan = (Math.random() * 1.5 - 0.75);
    const level = isIndoor ? 0.022 : 0.068;

    const birdFilter = ctx.createBiquadFilter();
    birdFilter.type = 'lowpass';
    birdFilter.frequency.value = isIndoor ? 1150 : 4200;

    const panner = createSafePanner(ctx, pan);
    birdFilter.connect(panner);
    panner.connect(ambienceBus);
    if (reverbSend) {
      const wet = ctx.createGain();
      wet.gain.value = 0.65;
      panner.connect(wet);
      wet.connect(reverbSend);
    }

    let cursor = now;
    for (let i = 0; i < noteCount; i++) {
      const dur = 0.065 + Math.random() * 0.055;
      const osc = registerSource(ctx.createOscillator());
      const env = ctx.createGain();

      const fStart = baseFreq * (i === 0 ? 1.0 : (0.86 + Math.random() * 0.28));
      const fEnd = fStart * (i % 2 === 0 ? 1.16 : 0.89);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, cursor);
      osc.frequency.exponentialRampToValueAtTime(fEnd, cursor + dur);

      env.gain.setValueAtTime(0.0001, cursor);
      env.gain.linearRampToValueAtTime(level, cursor + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0003, cursor + dur - 0.008);
      env.gain.linearRampToValueAtTime(0, cursor + dur);

      osc.connect(env);
      env.connect(birdFilter);

      osc.start(cursor);
      osc.stop(cursor + dur + 0.02);

      cursor += dur + 0.045 + Math.random() * 0.05;
    }
  }

  function scheduleNextBird() {
    if (disposed) return;
    const delayMs = 5800 + Math.floor(Math.random() * 6800);
    trackTimeout(() => {
      playDistantSongbird();
      scheduleNextBird();
    }, delayMs);
  }

  /**
   * Subtle organic water-droplet resonant ripple when standing near the courtyard pond fountain.
   */
  function playFountainDropletTick() {
    if (!ctx || disposed || muted || ctx.state !== 'running') return;
    const fGain = appliedTargets.fountainGain;
    if (fGain < 0.14) return;

    const now = ctx.currentTime + 0.02;
    const drops = Math.random() < 0.35 ? 2 : 1;
    for (let i = 0; i < drops; i++) {
      const t = now + i * (0.07 + Math.random() * 0.08);
      const freq = 920 + Math.random() * 1150;
      const osc = registerSource(ctx.createOscillator());
      const env = ctx.createGain();
      const panner = createSafePanner(ctx, Math.random() * 0.7 - 0.35);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.86, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.28, t + 0.042);

      const amp = 0.042 * fGain;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(amp, t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0002, t + 0.05);
      env.gain.linearRampToValueAtTime(0, t + 0.06);

      osc.connect(env);
      env.connect(panner);
      panner.connect(ambienceBus);
      if (reverbSend) {
        const wet = ctx.createGain();
        wet.gain.value = 0.45;
        panner.connect(wet);
        wet.connect(reverbSend);
      }

      osc.start(t);
      osc.stop(t + 0.075);
    }
  }

  function scheduleMusicBar() {
    if (!ctx || disposed || muted) return;
    if (ctx.state !== 'running') return;

    const progression = zoneState.mood === 'twilight' ? TWILIGHT_PROGRESSION : GOLDEN_PROGRESSION;
    const bar = progression[chordStep % progression.length];
    chordStep = (chordStep + 1) % progression.length;
    const currentBarNum = barCounter++;

    const beatSec = zoneState.mood === 'twilight' ? 1.32 : 1.22;
    const now = ctx.currentTime + 0.04;

    // Warm rolled Rhodes chord on beat 1 (leave occasional gentle air every 8th bar)
    const chordScale = currentBarNum % 8 === 7 ? 0.78 : 1.0;
    const count = bar.chord.length;
    bar.chord.forEach((midi, idx) => {
      const stagger = idx * 0.044 + Math.random() * 0.012;
      const pan = count > 1 ? ((idx / (count - 1)) * 0.66 - 0.33) : 0;
      const voiceVel = (idx === 0 ? 0.22 : 0.165 - idx * 0.01) * chordScale;
      triggerRhodesVoice({
        freq: midiToFreq(midi),
        startTime: now + stagger,
        duration: beatSec * 3.85,
        velocity: voiceVel,
        pan,
        destination: musicToneFilter,
        reverbAmount: 0.38
      });
    });

    // Soft velocity-shaped bell/plucked arpeggios every few beats
    const pattern = ARP_PATTERNS[currentBarNum % ARP_PATTERNS.length];
    for (const noteSpec of pattern) {
      const midi = bar.arp[noteSpec.idx % bar.arp.length];
      const tNote = now + noteSpec.beatOffset * beatSec + (Math.random() * 0.018);
      const pan = (Math.random() * 0.7 - 0.35);
      triggerBellPluck({
        freq: midiToFreq(midi),
        startTime: tNote,
        duration: beatSec * 1.45,
        velocity: 0.135 * noteSpec.vel,
        pan,
        destination: musicToneFilter,
        reverbAmount: 0.52
      });
    }
  }

  function buildAmbienceBed() {
    // --- Coastal SF / Seattle Breeze ---
    const breezeSrc = registerSource(ctx.createBufferSource());
    breezeSrc.buffer = pinkNoiseBuffer;
    breezeSrc.loop = true;

    const breezeBand = ctx.createBiquadFilter();
    breezeBand.type = 'bandpass';
    breezeBand.frequency.value = 460;
    breezeBand.Q.value = 0.65;

    const breezeLowpass = ctx.createBiquadFilter();
    breezeLowpass.type = 'lowpass';
    breezeLowpass.frequency.value = 820;
    breezeLowpass.Q.value = 0.5;

    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0;

    // Slow organic wind swell LFO
    const windLfo = registerSource(ctx.createOscillator());
    const windLfoGain = ctx.createGain();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.11;
    windLfoGain.gain.value = 175;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(breezeBand.frequency);

    breezeSrc.connect(breezeBand);
    breezeBand.connect(breezeLowpass);
    breezeLowpass.connect(breezeGain);
    breezeGain.connect(ambienceBus);

    // --- Water Fountain Shimmer ---
    const fountainSrc = registerSource(ctx.createBufferSource());
    fountainSrc.buffer = pinkNoiseBuffer;
    fountainSrc.loop = true;
    fountainSrc.playbackRate.value = 1.07;

    const fountainBodyFilter = ctx.createBiquadFilter();
    fountainBodyFilter.type = 'bandpass';
    fountainBodyFilter.frequency.value = 410;
    fountainBodyFilter.Q.value = 1.1;

    const fountainShimmerFilter = ctx.createBiquadFilter();
    fountainShimmerFilter.type = 'bandpass';
    fountainShimmerFilter.frequency.value = 1150;
    fountainShimmerFilter.Q.value = 1.65;

    // Gentle droplet/ripple LFO on fountain shimmer
    const rippleLfo = registerSource(ctx.createOscillator());
    const rippleLfoGain = ctx.createGain();
    rippleLfo.type = 'sine';
    rippleLfo.frequency.value = 2.7;
    rippleLfoGain.gain.value = 210;
    rippleLfo.connect(rippleLfoGain);
    rippleLfoGain.connect(fountainShimmerFilter.frequency);

    const fountainGain = ctx.createGain();
    fountainGain.gain.value = 0;

    fountainSrc.connect(fountainBodyFilter);
    fountainSrc.connect(fountainShimmerFilter);
    fountainBodyFilter.connect(fountainGain);
    fountainShimmerFilter.connect(fountainGain);
    fountainGain.connect(ambienceBus);

    // --- Indoor Warm Server-Room Hum (Kafka / Payments / Command Pavilions) ---
    const serverHumGain = ctx.createGain();
    serverHumGain.gain.value = 0;

    const hum60 = registerSource(ctx.createOscillator());
    const hum120 = registerSource(ctx.createOscillator());
    const hum120Gain = ctx.createGain();
    hum60.type = 'sine';
    hum60.frequency.value = 60;
    hum120.type = 'triangle';
    hum120.frequency.value = 120.15;
    hum120Gain.gain.value = 0.22;

    const airSrc = registerSource(ctx.createBufferSource());
    airSrc.buffer = brownNoiseBuffer;
    airSrc.loop = true;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'lowpass';
    airFilter.frequency.value = 165;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.55;

    const humLowpass = ctx.createBiquadFilter();
    humLowpass.type = 'lowpass';
    humLowpass.frequency.value = 210;

    hum60.connect(humLowpass);
    hum120.connect(hum120Gain);
    hum120Gain.connect(humLowpass);
    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(humLowpass);

    humLowpass.connect(serverHumGain);
    serverHumGain.connect(ambienceBus);

    const t0 = ctx.currentTime;
    breezeSrc.start(t0);
    windLfo.start(t0);
    fountainSrc.start(t0);
    rippleLfo.start(t0);
    hum60.start(t0);
    hum120.start(t0);
    airSrc.start(t0);

    ambienceNodes = {
      breezeGain,
      breezeLowpass,
      fountainGain,
      fountainShimmerFilter,
      serverHumGain
    };

    applyZoneAmbienceTargets(0.55, true);
  }

  function initAudioGraph() {
    if (ctx || disposed) return Boolean(ctx);
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return false;

    try {
      ctx = new Ctor();
    } catch (_) {
      ctx = null;
      return false;
    }

    masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    // Gentle safety limiter before masterGain so stacked chords + SFX never clip
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 12;
    limiter.ratio.value = 3.5;
    limiter.attack.value = 0.006;
    limiter.release.value = 0.18;

    musicBus = ctx.createGain();
    musicBus.gain.value = GAIN_LEVELS.music;

    musicToneFilter = ctx.createBiquadFilter();
    musicToneFilter.type = 'lowpass';
    musicToneFilter.frequency.value = 2250;
    musicToneFilter.Q.value = 0.55;

    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = GAIN_LEVELS.ambience;

    sfxBus = ctx.createGain();
    sfxBus.gain.value = GAIN_LEVELS.sfx;

    // Procedural warm hall reverb shared by music, birds, and melodic SFX
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 1.0;
    const convolver = ctx.createConvolver();
    convolver.buffer = createWarmReverbImpulse(ctx, 1.95, 2.7);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.46;

    reverbSend.connect(convolver);
    convolver.connect(reverbReturn);
    reverbReturn.connect(limiter);

    musicToneFilter.connect(musicBus);
    musicBus.connect(limiter);
    ambienceBus.connect(limiter);
    sfxBus.connect(limiter);

    limiter.connect(masterGain);
    masterGain.connect(ctx.destination);

    pinkNoiseBuffer = createSeamlessNoiseBuffer(ctx, 6.0, 'pink');
    brownNoiseBuffer = createSeamlessNoiseBuffer(ctx, 5.0, 'brown');

    buildAmbienceBed();

    // Start adaptive music loop (~5.0s per harmonic bar) + organic nature details
    trackTimeout(() => {
      scheduleMusicBar();
    }, 180);
    trackInterval(() => {
      scheduleMusicBar();
    }, 5000);
    trackInterval(() => {
      playFountainDropletTick();
    }, 950);
    scheduleNextBird();

    if (!muted) {
      rampParam(masterGain.gain, ctx, GAIN_LEVELS.master, 0.35);
    }

    return true;
  }

  function unlock() {
    if (disposed) return false;
    unlocked = true;
    // Defer creating AudioContext while mute is saved until user unmutes
    if (muted && !ctx) return true;
    const ready = initAudioGraph();
    if (!ready || !ctx) return false;

    // iOS Safari gesture unlock: play a 1-frame silent buffer + resume context
    try {
      if (ctx.state !== 'running') {
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
        const silentSrc = ctx.createBufferSource();
        silentSrc.buffer = silentBuf;
        silentSrc.connect(ctx.destination);
        silentSrc.start(0);
      }
      if (typeof ctx.resume === 'function' && ctx.state !== 'running') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (_) {}

    if (!muted && masterGain) {
      rampParam(masterGain.gain, ctx, GAIN_LEVELS.master, 0.25);
    }

    return true;
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    writeStoredMute(muted);

    if (!muted && !ctx && unlocked && !disposed) {
      unlock();
      return muted;
    }

    if (ctx && masterGain && !disposed) {
      if (!muted && ctx.state !== 'running' && unlocked && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      rampParam(masterGain.gain, ctx, muted ? 0 : GAIN_LEVELS.master, 0.14);
    }

    return muted;
  }

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function setZoneAmbience({ zoneId, distToFountain, mood } = {}) {
    if (typeof zoneId === 'string' && zoneId) {
      zoneState.zoneId = zoneId;
    }
    if (Number.isFinite(distToFountain)) {
      zoneState.distToFountain = distToFountain;
    }
    if (typeof mood === 'string' && mood) {
      zoneState.mood = mood;
    }
    applyZoneAmbienceTargets(0.45, false);
  }

  function playFootstep(surface = 'stone') {
    if (!canPlaySfx() || !pinkNoiseBuffer) return;

    const nowMs = Date.now();
    if (nowMs - lastFootstepAtMs < 85) return;
    lastFootstepAtMs = nowMs;

    const t = ctx.currentTime + 0.005;
    const jitter = 0.91 + Math.random() * 0.18;
    const pan = (Math.random() * 0.18 - 0.09);
    const panner = createSafePanner(ctx, pan);
    panner.connect(sfxBus);

    const noise = registerSource(ctx.createBufferSource());
    noise.buffer = pinkNoiseBuffer;
    noise.playbackRate.setValueAtTime(jitter, t);
    const offset = Math.random() * Math.max(0.1, pinkNoiseBuffer.duration - 0.2);

    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    if (surface === 'grass') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1750 * jitter, t);
      filter.Q.value = 1.25;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.22, t + 0.011);
      env.gain.exponentialRampToValueAtTime(0.0004, t + 0.072);
      env.gain.linearRampToValueAtTime(0, t + 0.082);

      noise.connect(filter);
      filter.connect(env);
      env.connect(panner);
      noise.start(t, offset, 0.095);
    } else if (surface === 'wood') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(420 * jitter, t);
      filter.Q.value = 3.2;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.26, t + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0004, t + 0.052);
      env.gain.linearRampToValueAtTime(0, t + 0.062);

      // Warm hollow timber deck resonance
      const body = registerSource(ctx.createOscillator());
      const bodyEnv = ctx.createGain();
      body.type = 'sine';
      body.frequency.setValueAtTime(132 * jitter, t);
      body.frequency.exponentialRampToValueAtTime(78 * jitter, t + 0.048);
      bodyEnv.gain.setValueAtTime(0.0001, t);
      bodyEnv.gain.linearRampToValueAtTime(0.21, t + 0.003);
      bodyEnv.gain.exponentialRampToValueAtTime(0.0003, t + 0.048);
      bodyEnv.gain.linearRampToValueAtTime(0, t + 0.056);

      noise.connect(filter);
      filter.connect(env);
      env.connect(panner);
      body.connect(bodyEnv);
      bodyEnv.connect(panner);

      noise.start(t, offset, 0.07);
      body.start(t);
      body.stop(t + 0.065);
    } else {
      // 'stone' (default plaza & pathways)
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1080 * jitter, t);
      filter.Q.value = 1.75;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.20, t + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0004, t + 0.04);
      env.gain.linearRampToValueAtTime(0, t + 0.05);

      const heel = registerSource(ctx.createOscillator());
      const heelEnv = ctx.createGain();
      heel.type = 'sine';
      heel.frequency.setValueAtTime(158 * jitter, t);
      heel.frequency.exponentialRampToValueAtTime(84 * jitter, t + 0.032);
      heelEnv.gain.setValueAtTime(0.0001, t);
      heelEnv.gain.linearRampToValueAtTime(0.14, t + 0.003);
      heelEnv.gain.exponentialRampToValueAtTime(0.0003, t + 0.034);
      heelEnv.gain.linearRampToValueAtTime(0, t + 0.042);

      noise.connect(filter);
      filter.connect(env);
      env.connect(panner);
      heel.connect(heelEnv);
      heelEnv.connect(panner);

      noise.start(t, offset, 0.058);
      heel.start(t);
      heel.stop(t + 0.05);
    }
  }

  function playPoints(amount = 100) {
    if (!canPlaySfx()) return;

    const t = ctx.currentTime + 0.008;
    const notes = amount >= 200
      ? [72, 76, 79, 83]
      : amount < 60
        ? [72, 79]
        : [72, 76, 83];

    notes.forEach((midi, idx) => {
      triggerBellPluck({
        freq: midiToFreq(midi),
        startTime: t + idx * 0.072,
        duration: 0.95 + idx * 0.15,
        velocity: 0.25 + idx * 0.03,
        pan: (idx - (notes.length - 1) / 2) * 0.18,
        destination: sfxBus,
        reverbAmount: 0.36
      });
    });
  }

  function playClueUnlock() {
    if (!canPlaySfx()) return;

    // Rich, resonant "Aha!" warm Fmaj9 / Cmaj9 discovery chord
    const t = ctx.currentTime + 0.01;
    const voicing = [53, 60, 64, 67, 69, 76];
    voicing.forEach((midi, idx) => {
      const startTime = t + idx * 0.046;
      const pan = ((idx / (voicing.length - 1)) * 0.6 - 0.3);
      triggerRhodesVoice({
        freq: midiToFreq(midi),
        startTime,
        duration: 2.35,
        velocity: idx === 0 ? 0.28 : 0.22 - idx * 0.012,
        pan,
        destination: sfxBus,
        reverbAmount: 0.44
      });
    });

    // Subtle crystalline top harmonic accent
    triggerBellPluck({
      freq: midiToFreq(79),
      startTime: t + 0.26,
      duration: 1.6,
      velocity: 0.22,
      pan: 0.15,
      destination: sfxBus,
      reverbAmount: 0.5
    });
  }

  function playCodexUnlock() {
    if (!canPlaySfx()) return;

    // Elegant crystalline maj9#11 arpeggio chord
    const t = ctx.currentTime + 0.01;
    const arpNotes = [67, 72, 76, 79, 83, 86];
    arpNotes.forEach((midi, idx) => {
      const pan = (idx % 2 === 0 ? -1 : 1) * (0.12 + idx * 0.05);
      triggerBellPluck({
        freq: midiToFreq(midi),
        startTime: t + idx * 0.068,
        duration: 1.55 + idx * 0.1,
        velocity: 0.22 + (idx === arpNotes.length - 1 ? 0.06 : 0),
        pan: clamp(pan, -0.45, 0.45),
        destination: sfxBus,
        reverbAmount: 0.54
      });
    });
  }

  function playPet(species = 'dog') {
    if (!canPlaySfx()) return;

    const t = ctx.currentTime + 0.008;

    if (species === 'cat') {
      // Cozy velvet purr + gentle ascending musical trill
      const purrCarrier = registerSource(ctx.createOscillator());
      const purrLfo = registerSource(ctx.createOscillator());
      const purrLfoGain = ctx.createGain();
      const purrMod = ctx.createGain();
      const purrFilter = ctx.createBiquadFilter();
      const purrEnv = ctx.createGain();

      purrCarrier.type = 'triangle';
      purrCarrier.frequency.setValueAtTime(148, t);
      purrCarrier.frequency.linearRampToValueAtTime(164, t + 0.36);

      purrLfo.type = 'sine';
      purrLfo.frequency.setValueAtTime(25, t);
      purrLfoGain.gain.setValueAtTime(0.42, t);
      purrMod.gain.setValueAtTime(0.55, t);

      purrFilter.type = 'lowpass';
      purrFilter.frequency.setValueAtTime(340, t);

      purrEnv.gain.setValueAtTime(0.0001, t);
      purrEnv.gain.linearRampToValueAtTime(0.22, t + 0.06);
      purrEnv.gain.exponentialRampToValueAtTime(0.0004, t + 0.42);
      purrEnv.gain.linearRampToValueAtTime(0, t + 0.45);

      purrLfo.connect(purrLfoGain);
      purrLfoGain.connect(purrMod.gain);
      purrCarrier.connect(purrMod);
      purrMod.connect(purrFilter);
      purrFilter.connect(purrEnv);
      purrEnv.connect(sfxBus);

      purrLfo.start(t);
      purrCarrier.start(t);
      purrLfo.stop(t + 0.47);
      purrCarrier.stop(t + 0.47);

      // Sweet soft melodic trill
      const trill = registerSource(ctx.createOscillator());
      const trillEnv = ctx.createGain();
      trill.type = 'sine';
      trill.frequency.setValueAtTime(587.33, t + 0.05); // D5
      trill.frequency.exponentialRampToValueAtTime(783.99, t + 0.24); // G5

      trillEnv.gain.setValueAtTime(0.0001, t + 0.05);
      trillEnv.gain.linearRampToValueAtTime(0.18, t + 0.09);
      trillEnv.gain.exponentialRampToValueAtTime(0.0004, t + 0.28);
      trillEnv.gain.linearRampToValueAtTime(0, t + 0.3);

      trill.connect(trillEnv);
      trillEnv.connect(sfxBus);
      if (reverbSend) {
        const wet = ctx.createGain();
        wet.gain.value = 0.32;
        trillEnv.connect(wet);
        wet.connect(reverbSend);
      }

      trill.start(t + 0.05);
      trill.stop(t + 0.32);
    } else {
      // Warm playful double woodwind/marimba chirp for dogs
      const pairs = [
        { start: 0, f0: 392.0, f1: 493.88, dur: 0.11 },     // G4 -> B4
        { start: 0.135, f0: 440.0, f1: 587.33, dur: 0.14 }  // A4 -> D5
      ];

      for (const p of pairs) {
        const t0 = t + p.start;
        const osc = registerSource(ctx.createOscillator());
        const lp = ctx.createBiquadFilter();
        const env = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(p.f0, t0);
        osc.frequency.exponentialRampToValueAtTime(p.f1, t0 + p.dur * 0.8);

        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1450, t0);

        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.25, t0 + 0.016);
        env.gain.exponentialRampToValueAtTime(0.0004, t0 + p.dur);
        env.gain.linearRampToValueAtTime(0, t0 + p.dur + 0.015);

        osc.connect(lp);
        lp.connect(env);
        env.connect(sfxBus);
        if (reverbSend) {
          const wet = ctx.createGain();
          wet.gain.value = 0.25;
          env.connect(wet);
          wet.connect(reverbSend);
        }

        osc.start(t0);
        osc.stop(t0 + p.dur + 0.03);
      }
    }
  }

  function playUiClick() {
    if (!canPlaySfx()) return;

    const t = ctx.currentTime + 0.003;
    const osc = registerSource(ctx.createOscillator());
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(440, t + 0.022);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.22, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0003, t + 0.024);
    env.gain.linearRampToValueAtTime(0, t + 0.03);

    osc.connect(env);
    env.connect(sfxBus);

    osc.start(t);
    osc.stop(t + 0.036);
  }

  function playPowerUp() {
    if (!canPlaySfx()) return;

    const t = ctx.currentTime + 0.01;

    // Warm rising harmonic pad swell
    const swellNotes = [48, 55, 62, 64]; // C3, G3, D4, E4
    const swellFilter = ctx.createBiquadFilter();
    const swellEnv = ctx.createGain();

    swellFilter.type = 'lowpass';
    swellFilter.frequency.setValueAtTime(280, t);
    swellFilter.frequency.exponentialRampToValueAtTime(2200, t + 0.48);
    swellFilter.frequency.exponentialRampToValueAtTime(900, t + 1.15);
    swellFilter.Q.value = 0.9;

    swellEnv.gain.setValueAtTime(0.0001, t);
    swellEnv.gain.linearRampToValueAtTime(0.32, t + 0.38);
    swellEnv.gain.exponentialRampToValueAtTime(0.0004, t + 1.18);
    swellEnv.gain.linearRampToValueAtTime(0, t + 1.24);

    swellFilter.connect(swellEnv);
    swellEnv.connect(sfxBus);
    if (reverbSend) {
      const wet = ctx.createGain();
      wet.gain.value = 0.42;
      swellEnv.connect(wet);
      wet.connect(reverbSend);
    }

    swellNotes.forEach((midi, idx) => {
      const osc = registerSource(ctx.createOscillator());
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi) * 0.996, t);
      osc.frequency.linearRampToValueAtTime(midiToFreq(midi), t + 0.22);
      osc.detune.setValueAtTime((idx - 1.5) * 3.5, t);
      osc.connect(swellFilter);
      osc.start(t);
      osc.stop(t + 1.28);
    });

    // Ascending sparkle bells
    [74, 79, 83, 88].forEach((midi, idx) => {
      triggerBellPluck({
        freq: midiToFreq(midi),
        startTime: t + 0.22 + idx * 0.075,
        duration: 1.15,
        velocity: 0.20 + idx * 0.02,
        pan: (idx - 1.5) * 0.2,
        destination: sfxBus,
        reverbAmount: 0.48
      });
    });
  }

  function playTrapAlert() {
    if (!canPlaySfx()) return;

    // Grounded, tense low-mid brass/sub-bass double pulse (cinematic, non-grating)
    const t = ctx.currentTime + 0.01;
    const pulses = [
      { offset: 0, rootMidi: 38, fifthMidi: 45, dur: 0.26 },     // D2 + A2
      { offset: 0.24, rootMidi: 37, fifthMidi: 44, dur: 0.44 }   // Db2 + Ab2 tension step
    ];

    for (const p of pulses) {
      const t0 = t + p.offset;
      const sub = registerSource(ctx.createOscillator());
      const brass = registerSource(ctx.createOscillator());
      const fifth = registerSource(ctx.createOscillator());
      const lp = ctx.createBiquadFilter();
      const env = ctx.createGain();

      const fRoot = midiToFreq(p.rootMidi);
      sub.type = 'sine';
      sub.frequency.setValueAtTime(fRoot, t0);

      brass.type = 'sawtooth';
      brass.frequency.setValueAtTime(fRoot * 2, t0);
      brass.detune.setValueAtTime(-4, t0);

      fifth.type = 'triangle';
      fifth.frequency.setValueAtTime(midiToFreq(p.fifthMidi) * 2, t0);
      fifth.detune.setValueAtTime(4, t0);

      const brassMix = ctx.createGain();
      brassMix.gain.value = 0.34;
      brass.connect(brassMix);
      fifth.connect(brassMix);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(160, t0);
      lp.frequency.exponentialRampToValueAtTime(430, t0 + 0.055);
      lp.frequency.exponentialRampToValueAtTime(145, t0 + p.dur);
      lp.Q.value = 1.4;

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.42, t0 + 0.028);
      env.gain.exponentialRampToValueAtTime(0.0005, t0 + p.dur - 0.02);
      env.gain.linearRampToValueAtTime(0, t0 + p.dur);

      sub.connect(lp);
      brassMix.connect(lp);
      lp.connect(env);
      env.connect(sfxBus);
      if (reverbSend) {
        const wet = ctx.createGain();
        wet.gain.value = 0.22;
        env.connect(wet);
        wet.connect(reverbSend);
      }

      sub.start(t0);
      brass.start(t0);
      fifth.start(t0);
      const stopAt = t0 + p.dur + 0.03;
      sub.stop(stopAt);
      brass.stop(stopAt);
      fifth.stop(stopAt);
    }
  }

  function playVictory() {
    if (!canPlaySfx()) return;

    const t = ctx.currentTime + 0.015;

    // Gently duck background score during the cinematic S-Rank fanfare, then restore
    if (musicBus) {
      const now = ctx.currentTime;
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setValueAtTime(musicBus.gain.value, now);
      musicBus.gain.linearRampToValueAtTime(GAIN_LEVELS.music * 0.25, now + 0.18);
      musicBus.gain.setValueAtTime(GAIN_LEVELS.music * 0.25, now + 3.1);
      musicBus.gain.linearRampToValueAtTime(GAIN_LEVELS.music, now + 4.4);
    }

    // Uplifting 3-chord cinematic progression: Fmaj9 -> G6/9 -> Radiant Cmaj9(#11)
    const cadence = [
      { offset: 0.0, dur: 1.25, notes: [41, 48, 57, 60, 64, 67] },
      { offset: 0.62, dur: 1.25, notes: [43, 50, 57, 59, 64, 67] },
      { offset: 1.28, dur: 2.85, notes: [36, 48, 55, 59, 62, 64, 67, 74] }
    ];

    for (const step of cadence) {
      const tChord = t + step.offset;
      const total = step.notes.length;
      step.notes.forEach((midi, idx) => {
        const pan = total > 1 ? ((idx / (total - 1)) * 0.72 - 0.36) : 0;
        triggerRhodesVoice({
          freq: midiToFreq(midi),
          startTime: tChord + idx * 0.032,
          duration: step.dur,
          velocity: idx <= 1 ? 0.25 : 0.20 - idx * 0.008,
          pan,
          destination: sfxBus,
          reverbAmount: 0.52
        });
      });
    }

    // Radiant ascending celesta / harp shimmer over the final Cmaj9 resolution
    const cascade = [72, 74, 76, 79, 83, 86, 88];
    cascade.forEach((midi, idx) => {
      triggerBellPluck({
        freq: midiToFreq(midi),
        startTime: t + 1.38 + idx * 0.085,
        duration: 2.1,
        velocity: 0.21 + (idx === cascade.length - 1 ? 0.06 : 0),
        pan: ((idx / (cascade.length - 1)) * 0.7 - 0.35),
        destination: sfxBus,
        reverbAmount: 0.6
      });
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    for (const id of activeIntervals) clearInterval(id);
    activeIntervals.clear();

    for (const id of activeTimeouts) clearTimeout(id);
    activeTimeouts.clear();

    if (ctx && masterGain) {
      try {
        const now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(masterGain.gain.value, now);
        masterGain.gain.linearRampToValueAtTime(0, now + 0.03);
      } catch (_) {}
    }

    for (const src of activeSourceNodes) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch (_) {}
    }
    activeSourceNodes.clear();
    ambienceNodes = null;

    if (ctx) {
      const closingCtx = ctx;
      ctx = null;
      try {
        if (typeof closingCtx.close === 'function' && closingCtx.state !== 'closed') {
          const p = closingCtx.close();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch (_) {}
    }
  }

  return {
    unlock,
    setMuted,
    isMuted,
    toggleMute,
    setZoneAmbience,
    playFootstep,
    playPoints,
    playClueUnlock,
    playCodexUnlock,
    playPet,
    playUiClick,
    playPowerUp,
    playTrapAlert,
    playVictory,
    dispose
  };
}
