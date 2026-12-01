// Soundcheck at Monsoon Lake · Procedural Web Audio Soundscape & Adaptive Live-Performance Engine
// Pure dependency-free ES module (zero external audio assets; 100% Web Audio API).

const MUTE_STORAGE_KEY = 'nishad_sev1_muted';
const LIVE_CROSSFADE_SEC = 1.6;

const GAIN_LEVELS = {
  master: 0.92,
  music: 0.66,
  ambience: 0.38,
  sfx: 0.78
};

// Original neo-psych groove material (no borrowed melodies): a soaring upper-octave answer to Mira's
// motif, plus syncopated 8th-note bass patterns built from per-chord tone sets.
const MIRA_SOARING_ANSWER = [
  { beatOffset: 0.10, midi: 74, durBeats: 1.10, vel: 0.62, pan: -0.14, bendSemitones: 0, vibrato: false },
  { beatOffset: 1.00, midi: 77, durBeats: 0.90, vel: 0.60, pan: 0.10, bendSemitones: 0, vibrato: false },
  { beatOffset: 1.90, midi: 81, durBeats: 1.55, vel: 0.70, pan: -0.06, bendSemitones: 2.0, vibrato: true },
  { beatOffset: 3.20, midi: 79, durBeats: 1.95, vel: 0.62, pan: 0.16, bendSemitones: 1.0, vibrato: true, harmonicMidi: 86 }
];

// Bass tones per chord: [root, fifth, octave, colour tone, stepwise approach into the next chord]
const BASS_TONES = {
  Dm9: [38, 45, 50, 48, 43],
  'Bbmaj7#11': [34, 41, 46, 48, 45],
  Gm9: [43, 50, 55, 53, 46],
  Asus4add9: [45, 52, 57, 55, 40],
  Fmaj9: [41, 48, 53, 45, 43],
  'C6/9': [40, 43, 52, 48, 45],
  G6sus4: [43, 50, 55, 48, 40]
};

// b = beat offset in the bar, i = BASS_TONES index, d = duration in beats, v = velocity scale
const BASS_PATTERNS = [
  [
    { b: 0, i: 0, d: 0.85, v: 1.0 },
    { b: 1.0, i: 2, d: 0.35, v: 0.60 },
    { b: 1.5, i: 0, d: 0.45, v: 0.92 },
    { b: 2.0, i: 1, d: 0.45, v: 0.84 },
    { b: 2.5, i: 3, d: 0.40, v: 0.66 },
    { b: 3.0, i: 2, d: 0.45, v: 0.78 },
    { b: 3.5, i: 4, d: 0.45, v: 0.72 }
  ],
  [
    { b: 0, i: 0, d: 0.70, v: 1.0 },
    { b: 0.5, i: 0, d: 0.30, v: 0.50 },
    { b: 1.5, i: 1, d: 0.40, v: 0.88 },
    { b: 2.0, i: 0, d: 0.45, v: 0.94 },
    { b: 2.5, i: 2, d: 0.40, v: 0.68 },
    { b: 3.0, i: 3, d: 0.40, v: 0.74 },
    { b: 3.5, i: 4, d: 0.45, v: 0.72 }
  ]
];

const CONTROL_TENT_ZONES = new Set([
  'control_tent',
  'fella_tent',
  'ops_tent',
  'kafka_pavilion',
  'payments_pavilion',
  'command_terrace'
]);

const BAZAAR_ZONES = new Set([
  'bazaar',
  'festival_bazaar',
  'night_bazaar',
  'kokum_bazaar',
  'market'
]);

const STAGE_ZONES = new Set([
  'stage',
  'lakeside_stage',
  'mira_stage',
  'pontoon',
  'pontoon_stage',
  'soundcheck_stage',
  'amphitheater'
]);

const LAKE_ZONES = new Set([
  'lake',
  'lakeside',
  'monsoon_lake',
  'shore',
  'waterfront',
  'dock',
  'pontoon',
  'lakeside_stage'
]);

// Mira's Original Recurring 4-Note Psychedelic-Folk Guitar Phrase (D Dorian / Monsoon Modal):
// D4 -> F4 -> A4 (bent smoothly to Bb4 -> A4) -> E4
const MIRA_PRIMARY_MOTIF = [
  { beatOffset: 0.08, midi: 62, durBeats: 1.02, vel: 0.72, pan: -0.09, bendSemitones: 0, vibrato: false },
  { beatOffset: 0.96, midi: 65, durBeats: 0.96, vel: 0.68, pan: 0.06, bendSemitones: 0, vibrato: false },
  { beatOffset: 1.84, midi: 69, durBeats: 1.42, vel: 0.80, pan: -0.03, bendSemitones: 1.0, vibrato: true },
  { beatOffset: 3.14, midi: 64, durBeats: 1.86, vel: 0.70, pan: 0.11, bendSemitones: 0, vibrato: true }
];

// Subtle 4th-bar turnaround ornament: preserves the iconic 4-note phrase while adding a gentle high harmonic sigh
const MIRA_TURNAROUND_MOTIF = [
  { beatOffset: 0.08, midi: 62, durBeats: 1.00, vel: 0.70, pan: -0.08, bendSemitones: 0, vibrato: false },
  { beatOffset: 0.98, midi: 65, durBeats: 0.94, vel: 0.66, pan: 0.07, bendSemitones: 0, vibrato: false },
  { beatOffset: 1.86, midi: 69, durBeats: 1.38, vel: 0.78, pan: -0.04, bendSemitones: 1.0, vibrato: true },
  { beatOffset: 3.16, midi: 64, durBeats: 1.92, vel: 0.68, pan: 0.10, bendSemitones: 0, vibrato: true, harmonicMidi: 76 }
];

// Monsoon Dusk Modal Progression supporting Mira's D-modal guitar motif:
// Dm9 -> Bbmaj7(#11) -> Gm9 -> Asus4(add9)
const MONSOON_DUSK_PROGRESSION = [
  {
    name: 'Dm9',
    chord: [38, 45, 53, 57, 60, 64],
    shimmer: [69, 74, 76, 77, 81]
  },
  {
    name: 'Bbmaj7#11',
    chord: [46, 53, 57, 60, 64],
    shimmer: [65, 69, 72, 76, 77]
  },
  {
    name: 'Gm9',
    chord: [43, 50, 53, 58, 62],
    shimmer: [65, 69, 70, 74, 79]
  },
  {
    name: 'Asus4add9',
    chord: [45, 52, 55, 60, 62, 64],
    shimmer: [67, 69, 74, 76, 81]
  }
];

// Warm After-Rain Clearing Progression (for 'golden' / 'resolved' / 'clear' moods):
// Dm9 -> Fmaj9 -> Cadd9/E -> Asus4(add9)
const GOLDEN_LAKE_PROGRESSION = [
  {
    name: 'Dm9',
    chord: [38, 45, 53, 57, 62, 64],
    shimmer: [69, 74, 76, 81, 84]
  },
  {
    name: 'Fmaj9',
    chord: [41, 48, 53, 57, 60, 64],
    shimmer: [69, 72, 76, 79, 81]
  },
  {
    name: 'C6/9',
    chord: [40, 48, 55, 57, 62, 64],
    shimmer: [67, 69, 72, 76, 79]
  },
  {
    name: 'G6sus4',
    chord: [43, 50, 55, 57, 62, 64],
    shimmer: [67, 69, 74, 76, 81]
  }
];

const SHIMMER_PATTERNS = [
  [
    { beatOffset: 1.5, idx: 0, vel: 0.46 },
    { beatOffset: 3.55, idx: 2, vel: 0.52 }
  ],
  [
    { beatOffset: 1.75, idx: 1, vel: 0.48 },
    { beatOffset: 2.75, idx: 3, vel: 0.44 }
  ],
  [
    { beatOffset: 1.5, idx: 2, vel: 0.44 },
    { beatOffset: 3.5, idx: 4, vel: 0.50 }
  ],
  [
    { beatOffset: 2.5, idx: 3, vel: 0.48 },
    { beatOffset: 3.65, idx: 1, vel: 0.42 }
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

function isControlTentZone(zoneId) {
  if (typeof zoneId !== 'string' || !zoneId) return false;
  const id = zoneId.toLowerCase();
  if (CONTROL_TENT_ZONES.has(id)) return true;
  return (id.includes('tent') && !id.includes('bazaar')) || id.includes('rack') || id.includes('server');
}

function isBazaarZone(zoneId) {
  if (typeof zoneId !== 'string' || !zoneId) return false;
  const id = zoneId.toLowerCase();
  if (BAZAAR_ZONES.has(id)) return true;
  return id.includes('bazaar') || id.includes('market') || id.includes('kokum') || id.includes('stall');
}

function inferDefaultStageDist(zoneId) {
  if (typeof zoneId !== 'string' || !zoneId) return 12;
  const id = zoneId.toLowerCase();
  if (STAGE_ZONES.has(id) || id.includes('stage') || id.includes('pontoon')) return 3.5;
  if (id === 'control_tent' || id.includes('tent')) return 13;
  if (LAKE_ZONES.has(id) || id.includes('lake') || id.includes('shore')) return 9;
  if (isBazaarZone(id)) return 22;
  if (id.includes('car') || id.includes('gate') || id.includes('road') || id.includes('arrival')) return 32;
  return 14;
}

function inferDefaultLakeDist(zoneId) {
  if (typeof zoneId !== 'string' || !zoneId) return 8;
  const id = zoneId.toLowerCase();
  if (LAKE_ZONES.has(id) || STAGE_ZONES.has(id) || id.includes('lake') || id.includes('pontoon') || id.includes('shore')) {
    return 2.5;
  }
  if (id === 'control_tent' || id.includes('tent')) return 11;
  if (isBazaarZone(id)) return 14;
  if (id.includes('car') || id.includes('gate') || id.includes('road')) return 24;
  return 9;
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
  if (durationSec <= 0.005) {
    param.setValueAtTime(target, now);
    return;
  }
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
 * Gentle analog tube saturation curve for Mira's electric/acoustic guitar & car stereo warmth.
 */
function createWarmTubeCurve(drive = 1.42, samples = 256) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive) || 1;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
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
 * Generates a warm, damped stereo lakeside dusk reflection impulse response.
 */
function createWarmReverbImpulse(ctx, durationSec = 2.15, decay = 2.65) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const attack = smoothstep(0, 0.01, t);
      const env = attack * Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      const damp = 0.27 - 0.17 * t;
      lp += damp * (white - lp);
      data[i] = lp * env * 0.65;
    }
  }

  return impulse;
}

/**
 * Generates a vintage psychedelic-folk tube spring-reverb tank impulse with
 * subtle dispersive metallic early reflections and warm damped shimmer.
 */
function createSpringReverbImpulse(ctx, durationSec = 1.32, decay = 3.15) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  const tapTimesSec = [0.031, 0.058, 0.089, 0.124, 0.163];

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    let hpState = 0;
    const chOffset = ch === 0 ? 0 : 0.0035;

    for (let i = 0; i < length; i++) {
      const tSec = i / sampleRate;
      const tNorm = i / length;
      const env = smoothstep(0, 0.005, tNorm) * Math.pow(1 - tNorm, decay);
      const white = Math.random() * 2 - 1;

      // Band-limit spring tank shimmer (~180 Hz - 3.1 kHz)
      const damp = 0.34 - 0.20 * tNorm;
      lp += damp * (white - lp);
      hpState += 0.025 * (lp - hpState);
      let sample = (lp - hpState) * env * 0.52;

      // Subtle dispersive spring-tank chirp reflections
      for (let k = 0; k < tapTimesSec.length; k++) {
        const dt = tSec - (tapTimesSec[k] + chOffset);
        if (dt >= 0 && dt < 0.018) {
          const w = Math.sin((dt / 0.018) * Math.PI);
          const chirpFreq = 1650 - dt * 52000;
          sample += Math.sin(2 * Math.PI * chirpFreq * dt) * w * (0.20 / (k + 1));
        }
      }

      data[i] = sample;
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
  let ambienceBus = null;
  let sfxBus = null;
  let voiceBus = null;
  let reverbSend = null;
  let springSend = null;
  let iosSilentPrimerAudio = null;
  let iosPrimerDone = false;

  // Tiny 46-byte silent WAV data URI — primes iOS Safari into the 'playback' audio category
  // so both Web Audio music/SFX and neural voices remain audible even with the iPhone silent switch on.
  const IOS_SILENT_WAV =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  function activateIosAudioSession() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        if (navigator.audioSession.type !== 'playback') {
          navigator.audioSession.type = 'playback';
        }
      }
    } catch (_) {}

    if (iosPrimerDone || typeof Audio === 'undefined') return;
    try {
      if (!iosSilentPrimerAudio) {
        iosSilentPrimerAudio = new Audio(IOS_SILENT_WAV);
        iosSilentPrimerAudio.setAttribute?.('playsinline', 'true');
        iosSilentPrimerAudio.setAttribute?.('webkit-playsinline', 'true');
        iosSilentPrimerAudio.preload = 'auto';
        iosSilentPrimerAudio.volume = 0.01;
      }
      const p = iosSilentPrimerAudio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => { iosPrimerDone = true; }).catch(() => {});
      } else {
        iosPrimerDone = true;
      }
    } catch (_) {}
  }
  let performanceSourceBus = null;
  let performanceNodes = null;
  let ambienceNodes = null;
  let pinkNoiseBuffer = null;
  let brownNoiseBuffer = null;
  let guitarDriveCurve = null;

  const activeSourceNodes = new Set();
  const activeIntervals = new Set();
  const activeTimeouts = new Set();

  let performanceMode = 'live';
  let chordStep = 0;
  let barCounter = 0;
  let lastBarAtMs = 0;
  let lastFootstepAtMs = 0;

  const zoneState = {
    zoneId: 'lakeside',
    distToLake: 8,
    distToStage: 12,
    hasExplicitLakeDist: false,
    hasExplicitStageDist: false,
    mood: 'dusk'
  };

  const appliedTargets = {
    lakeGain: -1,
    lakeFreq: -1,
    breezeGain: -1,
    breezeFreq: -1,
    bazaarGain: -1,
    serverHumGain: -1,
    cabinRainGain: -1,
    radioGain: -1,
    liveGain: -1,
    stageDistGain: -1,
    stageCutoff: -1,
    stageReverbGain: -1,
    shakerLevel: 0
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

  function canPlayVoices() {
    if (disposed || muted || !ctx) return false;
    return ctx.state === 'running';
  }

  function canPlaySfx() {
    return canPlayVoices();
  }

  /**
   * Warm Fender Rhodes / dusk harmonium-pad electric-piano voice:
   * Fundamental sine + rapidly decaying gentle tine FM harmonic,
   * shaped through a warm lowpass envelope so chords cushion Mira's guitar.
   */
  function triggerRhodesVoice({
    freq,
    startTime,
    duration = 4.1,
    velocity = 0.16,
    pan = 0,
    destination = performanceSourceBus,
    reverbAmount = 0.28
  }) {
    if (!canPlayVoices() || !destination) return;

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

    modulator.type = 'sine';
    modulator.frequency.setValueAtTime(freq * 2, startTime);
    const modPeak = freq * clamp(velocity * 1.35, 0.06, 0.38);
    modGain.gain.setValueAtTime(0.001, startTime);
    modGain.gain.linearRampToValueAtTime(modPeak, startTime + 0.009);
    modGain.gain.exponentialRampToValueAtTime(Math.max(0.01, freq * 0.022), startTime + 0.24);
    modGain.gain.linearRampToValueAtTime(0, endTime);

    subWarmth.type = 'triangle';
    subWarmth.frequency.setValueAtTime(freq, startTime);
    subWarmth.detune.setValueAtTime(pan >= 0 ? 2.4 : -2.4, startTime);
    subGain.gain.setValueAtTime(0.16, startTime);

    voiceFilter.type = 'lowpass';
    voiceFilter.frequency.setValueAtTime(Math.min(2400, freq * 4.8), startTime);
    voiceFilter.frequency.exponentialRampToValueAtTime(Math.max(340, freq * 1.95), startTime + duration * 0.75);
    voiceFilter.Q.value = 0.65;

    const peakGain = clamp(velocity, 0.008, 0.45);
    const sustainGain = Math.max(0.0005, peakGain * 0.42);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + 0.028);
    env.gain.exponentialRampToValueAtTime(sustainGain, startTime + 0.56);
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

    if (reverbSend && reverbAmount > 0 && destination === sfxBus) {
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
   * Soft velocity-shaped celesta / damped harp harmonic pluck for delicate accents & SFX.
   */
  function triggerBellPluck({
    freq,
    startTime,
    duration = 1.65,
    velocity = 0.16,
    pan = 0,
    destination = performanceSourceBus,
    reverbAmount = 0.44
  }) {
    if (!canPlayVoices() || !destination) return;

    const endTime = startTime + duration;
    const fundamental = registerSource(ctx.createOscillator());
    const overtone = registerSource(ctx.createOscillator());
    const overtoneGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = createSafePanner(ctx, pan);

    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freq, startTime);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 3, startTime);
    overtoneGain.gain.setValueAtTime(0.13 * clamp(velocity * 3.5, 0.3, 1), startTime);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);
    overtoneGain.gain.linearRampToValueAtTime(0, startTime + 0.18);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4100, freq * 4.4), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 1.45), endTime);
    filter.Q.value = 0.5;

    const peak = clamp(velocity, 0.008, 0.42);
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

    if (reverbSend && reverbAmount > 0 && destination === sfxBus) {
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

  /**
   * Mira's Warm Plucked Psychedelic-Folk Electric/Acoustic Guitar Voice:
   * Combines a Karplus-inspired damped pick/finger excitation burst, warm neck-pickup
   * triangle + detuned sawtooth string harmonics, a 12th-fret harmonic bloom,
   * smooth vocal-style string bend envelope (for Note 3: A4 -> Bb4 -> A4),
   * gentle tube saturation, and spring-reverb tank shimmer.
   */
  function triggerGuitarPluck({
    freq,
    startTime,
    duration = 1.6,
    velocity = 0.30,
    pan = 0,
    bendSemitones = 0,
    vibrato = false,
    destination = performanceSourceBus,
    springAmount = 0.44,
    hallAmount = 0
  }) {
    if (!canPlayVoices() || !destination) return;

    const endTime = startTime + duration;
    const stopAt = endTime + 0.04;

    const oscBody = registerSource(ctx.createOscillator());
    const oscString = registerSource(ctx.createOscillator());
    const oscHarmonic = registerSource(ctx.createOscillator());

    const stringMix = ctx.createGain();
    const harmonicEnv = ctx.createGain();
    const voiceFilter = ctx.createBiquadFilter();
    const bodyResonance = ctx.createBiquadFilter();
    const shaper = ctx.createWaveShaper();
    const env = ctx.createGain();
    const panner = createSafePanner(ctx, pan);

    oscBody.type = 'triangle';
    oscString.type = 'sawtooth';
    oscString.detune.setValueAtTime(3.2, startTime);
    stringMix.gain.value = 0.27;

    oscHarmonic.type = 'sine';
    const harmPeak = 0.20 * clamp(velocity * 2.8, 0.35, 1);
    harmonicEnv.gain.setValueAtTime(harmPeak, startTime);
    harmonicEnv.gain.exponentialRampToValueAtTime(0.001, startTime + Math.min(0.28, duration * 0.4));
    harmonicEnv.gain.linearRampToValueAtTime(0, startTime + Math.min(0.34, duration * 0.5));

    // Apply fundamental or smooth expressive string bend (e.g. A4 -> Bb4 -> A4)
    oscBody.frequency.setValueAtTime(freq, startTime);
    oscString.frequency.setValueAtTime(freq, startTime);
    oscHarmonic.frequency.setValueAtTime(freq * 2, startTime);

    if (bendSemitones !== 0) {
      const bentFreq = freq * Math.pow(2, bendSemitones / 12);
      const tHoldStart = startTime + Math.min(0.11, duration * 0.13);
      const tPeak = startTime + Math.min(0.39, duration * 0.35);
      const tHoldPeak = startTime + Math.min(0.53, duration * 0.48);
      const tRelease = startTime + Math.min(0.90, duration * 0.76);

      for (const [osc, mult] of [[oscBody, 1], [oscString, 1], [oscHarmonic, 2]]) {
        osc.frequency.setValueAtTime(freq * mult, tHoldStart);
        osc.frequency.exponentialRampToValueAtTime(bentFreq * mult, tPeak);
        osc.frequency.setValueAtTime(bentFreq * mult, tHoldPeak);
        osc.frequency.exponentialRampToValueAtTime(freq * mult, tRelease);
      }
    }

    // Subtle finger vibrato swelling naturally into the sustain
    if (vibrato || bendSemitones !== 0) {
      const vibLfo = registerSource(ctx.createOscillator());
      const vibGain = ctx.createGain();
      vibLfo.type = 'sine';
      vibLfo.frequency.setValueAtTime(5.1, startTime);
      vibGain.gain.setValueAtTime(0.0, startTime);
      vibGain.gain.linearRampToValueAtTime(0.0, startTime + Math.min(0.22, duration * 0.25));
      vibGain.gain.linearRampToValueAtTime(4.2, startTime + Math.min(0.58, duration * 0.55));
      vibGain.gain.linearRampToValueAtTime(0.5, endTime);

      vibLfo.connect(vibGain);
      vibGain.connect(oscBody.detune);
      vibGain.connect(oscString.detune);
      vibLfo.start(startTime);
      vibLfo.stop(stopAt);
    }

    // Tactile Karplus-like flesh-and-pick string excitation transient
    if (pinkNoiseBuffer) {
      const pickSrc = registerSource(ctx.createBufferSource());
      pickSrc.buffer = pinkNoiseBuffer;
      const offset = Math.random() * Math.max(0.1, pinkNoiseBuffer.duration - 0.15);
      const pickFilter = ctx.createBiquadFilter();
      const pickEnv = ctx.createGain();

      pickFilter.type = 'bandpass';
      pickFilter.frequency.setValueAtTime(clamp(freq * 3.8, 950, 2350), startTime);
      pickFilter.Q.value = 1.65;

      const pickAmp = clamp(velocity * 0.85, 0.04, 0.34);
      pickEnv.gain.setValueAtTime(0.0001, startTime);
      pickEnv.gain.linearRampToValueAtTime(pickAmp, startTime + 0.003);
      pickEnv.gain.exponentialRampToValueAtTime(0.0003, startTime + 0.026);
      pickEnv.gain.linearRampToValueAtTime(0, startTime + 0.032);

      pickSrc.connect(pickFilter);
      pickFilter.connect(pickEnv);
      pickEnv.connect(voiceFilter);
      pickSrc.start(startTime, offset, 0.04);
    }

    // Warm hollow acoustic-electric body resonance around ~265 Hz
    bodyResonance.type = 'peaking';
    bodyResonance.frequency.setValueAtTime(265, startTime);
    bodyResonance.Q.value = 1.1;
    bodyResonance.gain.value = 2.6;

    // Plucked string lowpass contour: warm crisp attack decaying into mellow fundamental
    voiceFilter.type = 'lowpass';
    voiceFilter.frequency.setValueAtTime(Math.min(3500, freq * 6.8), startTime);
    voiceFilter.frequency.exponentialRampToValueAtTime(Math.max(470, freq * 1.78), startTime + duration * 0.78);
    voiceFilter.Q.value = 1.15;

    if (guitarDriveCurve) {
      shaper.curve = guitarDriveCurve;
      shaper.oversample = '2x';
    }

    const peak = clamp(velocity, 0.01, 0.46);
    const bodySustain = Math.max(0.0006, peak * 0.34);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.009);
    env.gain.exponentialRampToValueAtTime(bodySustain, startTime + Math.min(0.42, duration * 0.36));
    env.gain.exponentialRampToValueAtTime(0.0003, endTime - 0.03);
    env.gain.linearRampToValueAtTime(0, endTime);

    oscBody.connect(voiceFilter);
    oscString.connect(stringMix);
    stringMix.connect(voiceFilter);
    oscHarmonic.connect(harmonicEnv);
    harmonicEnv.connect(voiceFilter);

    voiceFilter.connect(bodyResonance);
    bodyResonance.connect(shaper);
    shaper.connect(env);
    env.connect(panner);
    panner.connect(destination);

    if (springSend && springAmount > 0 && destination === performanceSourceBus) {
      const springWet = ctx.createGain();
      springWet.gain.value = springAmount;
      panner.connect(springWet);
      springWet.connect(springSend);
    }

    if (reverbSend && hallAmount > 0) {
      const hallWet = ctx.createGain();
      hallWet.gain.value = hallAmount;
      panner.connect(hallWet);
      hallWet.connect(reverbSend);
    }

    oscBody.start(startTime);
    oscString.start(startTime);
    oscHarmonic.start(startTime);

    oscBody.stop(stopAt);
    oscString.stop(stopAt);
    oscHarmonic.stop(stopAt);
  }

  /**
   * Schedules Mira's 4-note psychedelic-folk guitar motif starting at `baseTime`.
   */
  function scheduleMiraPhrase({
    baseTime,
    beatSec = 1.25,
    motif = MIRA_PRIMARY_MOTIF,
    velScale = 1.0,
    destination = performanceSourceBus,
    springAmount = 0.44,
    hallAmount = 0
  }) {
    if (!canPlayVoices() || !destination) return;

    for (const note of motif) {
      const humanJitter = (Math.random() * 0.014 - 0.007);
      const tNote = Math.max(ctx.currentTime + 0.004, baseTime + note.beatOffset * beatSec + humanJitter);
      const dur = note.durBeats * beatSec;

      triggerGuitarPluck({
        freq: midiToFreq(note.midi),
        startTime: tNote,
        duration: dur,
        velocity: note.vel * velScale,
        pan: note.pan,
        bendSemitones: note.bendSemitones || 0,
        vibrato: Boolean(note.vibrato),
        destination,
        springAmount,
        hallAmount
      });

      if (note.harmonicMidi) {
        triggerBellPluck({
          freq: midiToFreq(note.harmonicMidi),
          startTime: tNote + 0.04,
          duration: dur * 0.85,
          velocity: 0.11 * velScale,
          pan: -note.pan,
          destination,
          reverbAmount: hallAmount > 0 ? 0.42 : 0
        });
      }
    }
  }

  /**
   * Computes & smoothly ramps both the Car Radio <-> Live Lakeside Stage crossfade
   * and all spatial Dusk Lakeside Ambience layers (water lapping, monsoon breeze,
   * bazaar murmur + kokum shaker level, control_tent rack hum, and stage distance).
   */
  function applySceneMixTargets(rampSec = 0.45, force = false) {
    if (!ctx || !ambienceNodes || !performanceNodes || disposed) return;

    const inRadio = performanceMode === 'radio';
    const inControlTent = !inRadio && isControlTentZone(zoneState.zoneId);
    const inBazaar = !inRadio && isBazaarZone(zoneState.zoneId);
    const moodStr = (zoneState.mood || 'dusk').toLowerCase();
    const isGoldenClear = moodStr === 'golden' || moodStr === 'clear' || moodStr === 'resolved';

    const distLake = zoneState.hasExplicitLakeDist
      ? Math.max(0, zoneState.distToLake)
      : inferDefaultLakeDist(zoneState.zoneId);
    const distStage = zoneState.hasExplicitStageDist
      ? Math.max(0, zoneState.distToStage)
      : inferDefaultStageDist(zoneState.zoneId);

    // --- 1. Car Radio vs Live Lakeside Stage Mix ---
    const radioGain = inRadio ? 1.0 : 0.0;
    const liveGain = inRadio ? 0.0 : 1.0;

    // Distance attenuation toward Mira's lakeside stage (pontoon reflections carry across the water)
    const stageClose = 1 - smoothstep(3.5, 42.0, distStage);
    const tentStageAtten = inControlTent ? 0.74 : 1.0;
    const stageDistGain = Number(((0.44 + 0.56 * stageClose) * tentStageAtten).toFixed(4));

    const openCutoff = Math.round(1850 + stageClose * 2950);
    const stageCutoff = inControlTent ? Math.min(1420, openCutoff) : openCutoff;

    // Pontoon water reflections bloom slightly with distance across Monsoon Lake
    const liveWet = Number((0.32 + (1 - stageClose) * 0.24).toFixed(4));
    const stageReverbGain = inRadio ? 0.05 : liveWet;

    // --- 2. Dusk Lakeside Ambience Layers ---
    const outdoorScale = inRadio ? 0.20 : 1.0;

    // Lakeside water lapping: strong along the shore/pontoon, gently audible across lakeside meadow
    const lakeClose = 1 - smoothstep(1.5, 24.0, distLake);
    const tentLakeAtten = inControlTent ? 0.26 : 1.0;
    const lakeGain = Number(((0.12 + 0.64 * lakeClose) * tentLakeAtten * outdoorScale).toFixed(4));
    const lakeFreq = Math.round(680 + lakeClose * 560);

    // Rain-cooled dusk monsoon breeze outdoors
    const rawBreeze = inControlTent ? 0.14 : (isGoldenClear ? 0.44 : 0.52);
    const breezeGain = Number((rawBreeze * (inRadio ? 0.26 : 1.0)).toFixed(4));
    const breezeFreq = inControlTent ? 250 : (inRadio ? 390 : (isGoldenClear ? 790 : 670));

    // Distant warm festival bazaar hum + kokum-shaker pulse proximity
    const rawBazaar = inControlTent
      ? 0.04
      : (inBazaar ? 0.34 : 0.085);
    const bazaarGain = Number((rawBazaar * outdoorScale).toFixed(4));
    appliedTargets.shakerLevel = inRadio
      ? 0
      : (inBazaar ? 1.0 : (inControlTent ? 0.06 : 0.22));

    // Warm low-frequency server/rack hum inside the glowing control_tent
    const serverHumGain = inControlTent
      ? (zoneState.zoneId === 'control_tent' ? 0.38 : 0.30)
      : 0.0;

    // Car interior post-rain hush & roof-drip bed during 'radio' cutscene
    const cabinRainGain = inRadio ? 0.32 : 0.0;

    if (force || Math.abs(radioGain - appliedTargets.radioGain) > 0.005) {
      appliedTargets.radioGain = radioGain;
      rampParam(performanceNodes.radioGain.gain, ctx, radioGain, rampSec);
    }
    if (force || Math.abs(liveGain - appliedTargets.liveGain) > 0.005) {
      appliedTargets.liveGain = liveGain;
      rampParam(performanceNodes.liveGain.gain, ctx, liveGain, rampSec);
    }
    if (force || Math.abs(stageDistGain - appliedTargets.stageDistGain) > 0.008) {
      appliedTargets.stageDistGain = stageDistGain;
      rampParam(performanceNodes.liveDistanceGain.gain, ctx, stageDistGain, rampSec);
    }
    if (force || Math.abs(stageCutoff - appliedTargets.stageCutoff) > 30) {
      appliedTargets.stageCutoff = stageCutoff;
      rampParam(performanceNodes.stageDistanceFilter.frequency, ctx, stageCutoff, rampSec);
    }
    if (force || Math.abs(stageReverbGain - appliedTargets.stageReverbGain) > 0.01) {
      appliedTargets.stageReverbGain = stageReverbGain;
      rampParam(performanceNodes.liveStageReverbSend.gain, ctx, stageReverbGain, rampSec);
    }

    if (force || Math.abs(lakeGain - appliedTargets.lakeGain) > 0.008) {
      appliedTargets.lakeGain = lakeGain;
      rampParam(ambienceNodes.lakeGain.gain, ctx, lakeGain, rampSec);
    }
    if (force || Math.abs(lakeFreq - appliedTargets.lakeFreq) > 18) {
      appliedTargets.lakeFreq = lakeFreq;
      rampParam(ambienceNodes.lakeShimmerFilter.frequency, ctx, lakeFreq, rampSec);
    }
    if (force || Math.abs(breezeGain - appliedTargets.breezeGain) > 0.01) {
      appliedTargets.breezeGain = breezeGain;
      rampParam(ambienceNodes.breezeGain.gain, ctx, breezeGain, rampSec);
    }
    if (force || Math.abs(breezeFreq - appliedTargets.breezeFreq) > 20) {
      appliedTargets.breezeFreq = breezeFreq;
      rampParam(ambienceNodes.breezeLowpass.frequency, ctx, breezeFreq, rampSec);
    }
    if (force || Math.abs(bazaarGain - appliedTargets.bazaarGain) > 0.008) {
      appliedTargets.bazaarGain = bazaarGain;
      rampParam(ambienceNodes.bazaarGain.gain, ctx, bazaarGain, rampSec);
    }
    if (force || Math.abs(serverHumGain - appliedTargets.serverHumGain) > 0.01) {
      appliedTargets.serverHumGain = serverHumGain;
      rampParam(ambienceNodes.serverHumGain.gain, ctx, serverHumGain, rampSec * 1.15);
    }
    if (force || Math.abs(cabinRainGain - appliedTargets.cabinRainGain) > 0.01) {
      appliedTargets.cabinRainGain = cabinRainGain;
      rampParam(ambienceNodes.cabinRainGain.gain, ctx, cabinRainGain, rampSec);
    }
  }

  /**
   * Subtle monsoon-dusk lakeside cricket trills (high, gentle band-limited pulses).
   */
  function playDuskCricketChirp() {
    if (!canPlayVoices()) return;

    const inRadio = performanceMode === 'radio';
    const inControlTent = isControlTentZone(zoneState.zoneId);
    const moodStr = (zoneState.mood || 'dusk').toLowerCase();
    if (moodStr === 'golden' && Math.random() < 0.55) return;

    const scale = inRadio ? 0.16 : (inControlTent ? 0.24 : 1.0);
    if (scale <= 0.05) return;

    const now = ctx.currentTime + 0.02;
    const pulseCount = 3 + Math.floor(Math.random() * 3);
    const carrierFreq = 3920 + Math.random() * 420;
    const pan = (Math.random() * 1.6 - 0.8);
    const peakAmp = 0.026 * scale;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = inControlTent || inRadio ? 2100 : 4550;

    const panner = createSafePanner(ctx, pan);
    lp.connect(panner);
    panner.connect(ambienceBus);

    if (reverbSend && !inRadio) {
      const wet = ctx.createGain();
      wet.gain.value = 0.42;
      panner.connect(wet);
      wet.connect(reverbSend);
    }

    for (let i = 0; i < pulseCount; i++) {
      const t0 = now + i * 0.031;
      const dur = 0.020;
      const osc = registerSource(ctx.createOscillator());
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(carrierFreq * (i % 2 === 0 ? 1.0 : 1.012), t0);

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peakAmp, t0 + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0002, t0 + dur - 0.003);
      env.gain.linearRampToValueAtTime(0, t0 + dur);

      osc.connect(env);
      env.connect(lp);
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  function scheduleNextCricket() {
    if (disposed) return;
    const delayMs = 2400 + Math.floor(Math.random() * 3600);
    trackTimeout(() => {
      playDuskCricketChirp();
      scheduleNextCricket();
    }, delayMs);
  }

  /**
   * Distant dusk waterbird / koel-like flute call across Monsoon Lake.
   */
  function playDistantLakeBird() {
    if (!canPlayVoices()) return;
    if (performanceMode === 'radio' && Math.random() < 0.75) return;

    const inControlTent = isControlTentZone(zoneState.zoneId);
    const now = ctx.currentTime + 0.03;
    const noteCount = 2;
    const baseFreq = 1680 + Math.random() * 520;
    const pan = (Math.random() * 1.5 - 0.75);
    const level = performanceMode === 'radio' ? 0.012 : (inControlTent ? 0.018 : 0.048);

    const birdFilter = ctx.createBiquadFilter();
    birdFilter.type = 'lowpass';
    birdFilter.frequency.value = inControlTent ? 1100 : 3400;

    const panner = createSafePanner(ctx, pan);
    birdFilter.connect(panner);
    panner.connect(ambienceBus);
    if (reverbSend) {
      const wet = ctx.createGain();
      wet.gain.value = 0.68;
      panner.connect(wet);
      wet.connect(reverbSend);
    }

    let cursor = now;
    for (let i = 0; i < noteCount; i++) {
      const dur = 0.095 + Math.random() * 0.06;
      const osc = registerSource(ctx.createOscillator());
      const env = ctx.createGain();

      const fStart = baseFreq * (i === 0 ? 1.0 : 1.18);
      const fEnd = fStart * (i === 0 ? 1.12 : 1.04);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(fStart, cursor);
      osc.frequency.exponentialRampToValueAtTime(fEnd, cursor + dur);

      env.gain.setValueAtTime(0.0001, cursor);
      env.gain.linearRampToValueAtTime(level, cursor + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0003, cursor + dur - 0.01);
      env.gain.linearRampToValueAtTime(0, cursor + dur);

      osc.connect(env);
      env.connect(birdFilter);

      osc.start(cursor);
      osc.stop(cursor + dur + 0.02);

      cursor += dur + 0.075 + Math.random() * 0.05;
    }
  }

  function scheduleNextLakeBird() {
    if (disposed) return;
    const delayMs = 7500 + Math.floor(Math.random() * 8500);
    trackTimeout(() => {
      playDistantLakeBird();
      scheduleNextLakeBird();
    }, delayMs);
  }

  /**
   * Gentle lakeside pontoon & shore water-lap ripple droplets.
   */
  function playLakesideLapTick() {
    if (!canPlayVoices()) return;
    const lGain = appliedTargets.lakeGain;
    if (lGain < 0.14) return;

    const now = ctx.currentTime + 0.02;
    const drops = Math.random() < 0.4 ? 2 : 1;
    for (let i = 0; i < drops; i++) {
      const t = now + i * (0.09 + Math.random() * 0.11);
      const freq = 640 + Math.random() * 820;
      const osc = registerSource(ctx.createOscillator());
      const env = ctx.createGain();
      const panner = createSafePanner(ctx, Math.random() * 0.85 - 0.425);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.88, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.24, t + 0.055);

      const amp = 0.036 * lGain;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(amp, t + 0.007);
      env.gain.exponentialRampToValueAtTime(0.0002, t + 0.062);
      env.gain.linearRampToValueAtTime(0, t + 0.072);

      osc.connect(env);
      env.connect(panner);
      panner.connect(ambienceBus);
      if (reverbSend) {
        const wet = ctx.createGain();
        wet.gain.value = 0.48;
        panner.connect(wet);
        wet.connect(reverbSend);
      }

      osc.start(t);
      osc.stop(t + 0.085);
    }
  }

  /**
   * Gentle rain-just-stopped roof & windshield droplet tap during the 'radio' 00:00 car cutscene.
   */
  function playCarRoofDripTick() {
    if (!canPlayVoices() || !pinkNoiseBuffer) return;
    const cGain = appliedTargets.cabinRainGain;
    if (cGain < 0.05) return;
    if (Math.random() < 0.22) return;

    const now = ctx.currentTime + 0.015;
    const drops = Math.random() < 0.30 ? 2 : 1;
    const scale = clamp(cGain / 0.32, 0, 1);

    for (let i = 0; i < drops; i++) {
      const t = now + i * (0.14 + Math.random() * 0.22);
      const pan = Math.random() * 1.1 - 0.55;
      const panner = createSafePanner(ctx, pan);
      panner.connect(ambienceBus);

      // Muffled car-roof sheet-metal / glass raindrop thud + resonant bead
      const dropOsc = registerSource(ctx.createOscillator());
      const dropEnv = ctx.createGain();
      const baseF = 340 + Math.random() * 380;
      dropOsc.type = 'triangle';
      dropOsc.frequency.setValueAtTime(baseF * 1.18, t);
      dropOsc.frequency.exponentialRampToValueAtTime(baseF * 0.72, t + 0.038);

      const amp = 0.095 * scale * (0.75 + Math.random() * 0.4);
      dropEnv.gain.setValueAtTime(0.0001, t);
      dropEnv.gain.linearRampToValueAtTime(amp, t + 0.004);
      dropEnv.gain.exponentialRampToValueAtTime(0.0003, t + 0.044);
      dropEnv.gain.linearRampToValueAtTime(0, t + 0.052);

      dropOsc.connect(dropEnv);
      dropEnv.connect(panner);
      dropOsc.start(t);
      dropOsc.stop(t + 0.062);

      // Tiny windscreen bead transient
      const bead = registerSource(ctx.createBufferSource());
      bead.buffer = pinkNoiseBuffer;
      const offset = Math.random() * Math.max(0.1, pinkNoiseBuffer.duration - 0.1);
      const bp = ctx.createBiquadFilter();
      const beadEnv = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450 + Math.random() * 750, t);
      bp.Q.value = 2.4;

      beadEnv.gain.setValueAtTime(0.0001, t);
      beadEnv.gain.linearRampToValueAtTime(amp * 0.55, t + 0.002);
      beadEnv.gain.exponentialRampToValueAtTime(0.0002, t + 0.022);
      beadEnv.gain.linearRampToValueAtTime(0, t + 0.028);

      bead.connect(bp);
      bp.connect(beadEnv);
      beadEnv.connect(panner);
      bead.start(t, offset, 0.035);
    }
  }

  /**
   * Soft festival kokum-shaker rhythm pulse near `bazaar` (synced to each bar).
   */
  function scheduleBazaarShakerBar(barStartTime, beatSec) {
    if (!canPlayVoices() || !pinkNoiseBuffer) return;
    const level = appliedTargets.shakerLevel;
    if (level < 0.08) return;

    // Gentle 8-subdivision folk shaker pocket over 4 beats: accent on off-beats & gentle woody pulse
    const steps = 8;
    const stepDur = (beatSec * 4) / steps;

    for (let s = 0; s < steps; s++) {
      const swing = (s % 2 === 1) ? stepDur * 0.06 : 0;
      const t = barStartTime + s * stepDur + swing;
      const isAccent = (s % 2 === 1);
      const grainAmp = (isAccent ? 0.085 : 0.046) * level;

      const src = registerSource(ctx.createBufferSource());
      src.buffer = pinkNoiseBuffer;
      const offset = Math.random() * Math.max(0.1, pinkNoiseBuffer.duration - 0.12);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((isAccent ? 3450 : 2850) + (Math.random() * 260 - 130), t);
      bp.Q.value = 2.1;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(grainAmp, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0003, t + 0.038);
      env.gain.linearRampToValueAtTime(0, t + 0.046);

      const panner = createSafePanner(ctx, 0.22 + (s % 2 === 0 ? -0.08 : 0.08));
      src.connect(bp);
      bp.connect(env);
      env.connect(panner);
      panner.connect(ambienceBus);

      src.start(t, offset, 0.055);

      // Warm distant hand-drum wood pulse on beats 1 & 3 when right inside the bazaar
      if (level > 0.65 && (s === 0 || s === 5)) {
        const drum = registerSource(ctx.createOscillator());
        const drumEnv = ctx.createGain();
        drum.type = 'sine';
        drum.frequency.setValueAtTime(s === 0 ? 138 : 176, t);
        drum.frequency.exponentialRampToValueAtTime(s === 0 ? 96 : 128, t + 0.075);

        drumEnv.gain.setValueAtTime(0.0001, t);
        drumEnv.gain.linearRampToValueAtTime(0.052 * level, t + 0.005);
        drumEnv.gain.exponentialRampToValueAtTime(0.0003, t + 0.085);
        drumEnv.gain.linearRampToValueAtTime(0, t + 0.095);

        drum.connect(drumEnv);
        drumEnv.connect(panner);
        drum.start(t);
        drum.stop(t + 0.11);
      }
    }
  }

  let rhythmBus = null;
  let padBus = null;
  let guitarBus = null;

  /**
   * Warm vintage kick: sine thump with a fast pitch drop plus a soft felt-beater click.
   */
  function triggerVintageKick({ startTime, velocity = 0.3, destination = rhythmBus }) {
    if (!canPlayVoices() || !destination) return;

    const body = registerSource(ctx.createOscillator());
    const click = registerSource(ctx.createOscillator());
    const bodyEnv = ctx.createGain();
    const clickEnv = ctx.createGain();
    const warmth = ctx.createBiquadFilter();
    const panner = createSafePanner(ctx, -0.02);

    body.type = 'sine';
    body.frequency.setValueAtTime(128, startTime);
    body.frequency.exponentialRampToValueAtTime(52, startTime + 0.085);
    body.frequency.exponentialRampToValueAtTime(42, startTime + 0.26);

    bodyEnv.gain.setValueAtTime(0.0001, startTime);
    bodyEnv.gain.linearRampToValueAtTime(velocity, startTime + 0.006);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0004, startTime + 0.30);
    bodyEnv.gain.linearRampToValueAtTime(0, startTime + 0.32);

    click.type = 'triangle';
    click.frequency.setValueAtTime(190, startTime);
    click.frequency.exponentialRampToValueAtTime(70, startTime + 0.022);
    clickEnv.gain.setValueAtTime(0.0001, startTime);
    clickEnv.gain.linearRampToValueAtTime(velocity * 0.42, startTime + 0.002);
    clickEnv.gain.exponentialRampToValueAtTime(0.0003, startTime + 0.03);
    clickEnv.gain.linearRampToValueAtTime(0, startTime + 0.036);

    warmth.type = 'lowpass';
    warmth.frequency.value = 780;
    warmth.Q.value = 0.7;

    body.connect(bodyEnv);
    click.connect(clickEnv);
    bodyEnv.connect(warmth);
    clickEnv.connect(warmth);
    warmth.connect(panner);
    panner.connect(destination);

    body.start(startTime);
    click.start(startTime);
    body.stop(startTime + 0.34);
    click.stop(startTime + 0.045);
  }

  /**
   * Damped tape snare: band-limited noise crack + short triangle body, with a touch of spring-tank tail.
   */
  function triggerTapeSnare({ startTime, velocity = 0.2, pan = 0.05, destination = rhythmBus, springAmount = 0.4 }) {
    if (!canPlayVoices() || !destination || !pinkNoiseBuffer) return;

    const noise = registerSource(ctx.createBufferSource());
    noise.buffer = pinkNoiseBuffer;
    const offset = Math.random() * Math.max(0.1, pinkNoiseBuffer.duration - 0.3);
    const body = registerSource(ctx.createOscillator());
    const hp = ctx.createBiquadFilter();
    const lp = ctx.createBiquadFilter();
    const noiseEnv = ctx.createGain();
    const bodyEnv = ctx.createGain();
    const panner = createSafePanner(ctx, pan);

    hp.type = 'highpass';
    hp.frequency.value = 620;
    hp.Q.value = 0.7;
    lp.type = 'lowpass';
    lp.frequency.value = 4800;
    lp.Q.value = 0.6;

    const noisePeak = velocity * 1.4;
    noiseEnv.gain.setValueAtTime(0.0001, startTime);
    noiseEnv.gain.linearRampToValueAtTime(noisePeak, startTime + 0.0025);
    noiseEnv.gain.exponentialRampToValueAtTime(0.0003, startTime + 0.17);
    noiseEnv.gain.linearRampToValueAtTime(0, startTime + 0.19);

    body.type = 'triangle';
    body.frequency.setValueAtTime(214, startTime);
    body.frequency.exponentialRampToValueAtTime(150, startTime + 0.07);
    bodyEnv.gain.setValueAtTime(0.0001, startTime);
    bodyEnv.gain.linearRampToValueAtTime(velocity * 0.55, startTime + 0.002);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0003, startTime + 0.1);
    bodyEnv.gain.linearRampToValueAtTime(0, startTime + 0.11);

    noise.connect(hp);
    hp.connect(lp);
    lp.connect(noiseEnv);
    noiseEnv.connect(panner);
    body.connect(bodyEnv);
    bodyEnv.connect(panner);
    panner.connect(destination);

    if (springSend && springAmount > 0) {
      const wet = ctx.createGain();
      wet.gain.value = springAmount;
      panner.connect(wet);
      wet.connect(springSend);
    }

    noise.start(startTime, offset, 0.22);
    body.start(startTime);
    body.stop(startTime + 0.13);
  }

  /**
   * Soft brushed hi-hat: high-passed noise with a slightly slower attack so it shimmers instead of ticking.
   */
  function triggerBrushedHat({ startTime, velocity = 0.05, open = false, pan = 0.16, destination = rhythmBus }) {
    if (!canPlayVoices() || !destination || !pinkNoiseBuffer) return;

    const dur = open ? 0.22 : 0.055;
    const src = registerSource(ctx.createBufferSource());
    src.buffer = pinkNoiseBuffer;
    const offset = Math.random() * Math.max(0.1, pinkNoiseBuffer.duration - 0.3);
    const hp = ctx.createBiquadFilter();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = createSafePanner(ctx, pan);

    hp.type = 'highpass';
    hp.frequency.value = 4200;
    hp.Q.value = 0.6;
    lp.type = 'lowpass';
    lp.frequency.value = 9500;
    lp.Q.value = 0.5;

    const peak = velocity * 2.6;
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.007);
    env.gain.exponentialRampToValueAtTime(0.0003, startTime + dur);
    env.gain.linearRampToValueAtTime(0, startTime + dur + 0.01);

    src.connect(hp);
    hp.connect(lp);
    lp.connect(env);
    env.connect(panner);
    panner.connect(destination);

    src.start(startTime, offset, dur + 0.03);
  }

  /**
   * Round Hofner/Moog-style bass: triangle + sine with a resonant lowpass envelope and a tiny pitch scoop.
   */
  function triggerAnalogBass({
    freq,
    startTime,
    duration = 0.5,
    velocity = 0.22,
    pan = 0,
    destination = rhythmBus
  }) {
    if (!canPlayVoices() || !destination) return;

    const dur = Math.max(0.2, duration);
    const endTime = startTime + dur;
    const stopAt = endTime + 0.05;

    const tri = registerSource(ctx.createOscillator());
    const sub = registerSource(ctx.createOscillator());
    const triGain = ctx.createGain();
    const subGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = createSafePanner(ctx, pan);

    tri.type = 'triangle';
    tri.frequency.setValueAtTime(freq * 0.972, startTime);
    tri.frequency.exponentialRampToValueAtTime(freq, startTime + 0.035);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, startTime);
    triGain.gain.value = 0.62;
    subGain.gain.value = 0.58;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(1500, freq * 9), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(190, freq * 2.4), startTime + Math.min(0.26, dur * 0.8));
    filter.Q.value = 2.6;

    const peak = clamp(velocity, 0.01, 0.4);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peak, startTime + 0.014);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0006, peak * 0.58), startTime + Math.min(0.2, dur * 0.5));
    env.gain.exponentialRampToValueAtTime(0.0004, endTime - 0.012);
    env.gain.linearRampToValueAtTime(0, endTime);

    tri.connect(triGain);
    sub.connect(subGain);
    triGain.connect(filter);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(panner);
    panner.connect(destination);

    tri.start(startTime);
    sub.start(startTime);
    tri.stop(stopAt);
    sub.stop(stopAt);
  }

  /**
   * One bar of live-band rhythm: kick on beats 1 / 2.5 / 3, tape snare on 2 and 4,
   * swung 8th/16th brushed hats, and the syncopated analog bass line.
   */
  function scheduleRhythmSection(barStart, beatSec, barNum, bar) {
    if (!canPlayVoices() || !rhythmBus) return;

    const inRadio = performanceMode === 'radio';
    const drumScale = inRadio ? 0.82 : 1.0;
    const floor = ctx.currentTime + 0.004;
    const at = (beats, extra = 0) => Math.max(floor, barStart + beats * beatSec + extra + (Math.random() * 0.012 - 0.006));

    const kicks = [
      { b: 0, v: 0.34 },
      { b: 1.5, v: 0.26 },
      { b: 2, v: 0.30 }
    ];
    if (barNum % 2 === 1) kicks.push({ b: 3.5, v: 0.18 });
    for (const k of kicks) {
      triggerVintageKick({ startTime: at(k.b), velocity: k.v * drumScale });
    }

    triggerTapeSnare({ startTime: at(1), velocity: 0.20 * drumScale });
    triggerTapeSnare({ startTime: at(3), velocity: 0.23 * drumScale });
    if (barNum % 8 === 7) {
      triggerTapeSnare({ startTime: at(3.5), velocity: 0.10 * drumScale, pan: -0.04, springAmount: 0.2 });
      triggerTapeSnare({ startTime: at(3.75), velocity: 0.13 * drumScale, pan: -0.04, springAmount: 0.2 });
    }

    const hatAccents = [0.062, 0.034, 0.050, 0.038, 0.056, 0.034, 0.050, 0.042];
    for (let s = 0; s < 8; s++) {
      const offBeat = s % 2 === 1;
      const open = s === 7 && barNum % 4 === 3;
      const pan = 0.18 - (offBeat ? 0.10 : 0);
      triggerBrushedHat({
        startTime: at(s * 0.5, offBeat ? beatSec * 0.035 : 0),
        velocity: hatAccents[s] * drumScale,
        open,
        pan
      });
      if (offBeat && !open && barNum % 2 === 1) {
        triggerBrushedHat({ startTime: at(s * 0.5 + 0.25), velocity: 0.02 * drumScale, pan: -0.12 });
      }
    }

    const root = bar.chord[0];
    const tones = BASS_TONES[bar.name] || [root, root + 7, root + 12, root + 10, root - 2];
    const pattern = BASS_PATTERNS[barNum % BASS_PATTERNS.length];
    for (const n of pattern) {
      triggerAnalogBass({
        freq: midiToFreq(tones[n.i]),
        startTime: at(n.b),
        duration: n.d * beatSec,
        velocity: 0.25 * n.v * (inRadio ? 0.9 : 1.0),
        pan: -0.04
      });
    }
  }

  /**
   * Adaptive 4-beat soundcheck bar (~100 BPM, 3.6s):
   * Phaser-swept modal Rhodes pad + live drum pocket + syncopated analog bass
   * + Mira's recurring 4-note guitar motif (soaring upper-octave answer every other 4 bars, through stereo tape echo)
   * + delicate lakeside shimmer + synced bazaar kokum-shaker pulse.
   */
  function scheduleMusicBar() {
    if (!canPlayVoices()) return;

    const nowMs = Date.now();
    if (nowMs - lastBarAtMs < 2400) return;
    lastBarAtMs = nowMs;

    const moodStr = (zoneState.mood || 'dusk').toLowerCase();
    const isGoldenClear = moodStr === 'golden' || moodStr === 'clear' || moodStr === 'resolved';
    const progression = isGoldenClear ? GOLDEN_LAKE_PROGRESSION : MONSOON_DUSK_PROGRESSION;

    const bar = progression[chordStep % progression.length];
    const stepIdx = chordStep % progression.length;
    chordStep = (chordStep + 1) % progression.length;
    const currentBarNum = barCounter++;

    const beatSec = 0.90; // 4 beats = 3.60s seamless bar cycle (~100 BPM)
    const now = ctx.currentTime + 0.04;

    // 1. Warm rolled modal chord cushion, breathing through the phaser-swept pad bus
    const chordScale = performanceMode === 'radio' ? 0.72 : (currentBarNum % 8 === 7 ? 0.80 : 0.92);
    const count = bar.chord.length;
    bar.chord.forEach((midi, idx) => {
      const stagger = idx * 0.042 + Math.random() * 0.01;
      const pan = count > 1 ? ((idx / (count - 1)) * 0.64 - 0.32) : 0;
      const voiceVel = (idx === 0 ? 0.17 : 0.125 - idx * 0.008) * chordScale;
      triggerRhodesVoice({
        freq: midiToFreq(midi),
        startTime: now + stagger,
        duration: beatSec * 3.88,
        velocity: Math.max(0.05, voiceVel),
        pan,
        destination: padBus || performanceSourceBus
      });
    });

    // 2. Live drum pocket + syncopated analog bass
    scheduleRhythmSection(now, beatSec, currentBarNum, bar);

    // 3. Mira's recurring 4-note guitar phrase. Bars 4-7 of each 8-bar cycle answer the call with a
    // soaring upper-octave phrase (wide bend, long sustain); 'radio' keeps the original riff every bar.
    const soaring = performanceMode !== 'radio' && currentBarNum % 8 >= 4 && currentBarNum % 2 === 0;
    const motif = soaring
      ? MIRA_SOARING_ANSWER
      : (stepIdx === 3 ? MIRA_TURNAROUND_MOTIF : MIRA_PRIMARY_MOTIF);
    const guitarVelScale = performanceMode === 'radio'
      ? 1.06
      : (soaring ? 0.98 : (stepIdx % 2 === 1 ? 0.90 : 1.02));

    scheduleMiraPhrase({
      baseTime: now,
      beatSec,
      motif,
      velScale: guitarVelScale,
      destination: guitarBus || performanceSourceBus,
      springAmount: 0
    });

    // 4. Delicate lakeside harmonic shimmer accents
    const pattern = SHIMMER_PATTERNS[currentBarNum % SHIMMER_PATTERNS.length];
    for (const noteSpec of pattern) {
      const midi = bar.shimmer[noteSpec.idx % bar.shimmer.length];
      const tNote = now + noteSpec.beatOffset * beatSec + (Math.random() * 0.016);
      const pan = (Math.random() * 0.72 - 0.36);
      triggerBellPluck({
        freq: midiToFreq(midi),
        startTime: tNote,
        duration: beatSec * 1.4,
        velocity: 0.11 * noteSpec.vel,
        pan,
        destination: performanceSourceBus
      });
    }

    // 5. Synced festival bazaar kokum-shaker pulse when near `bazaar`
    scheduleBazaarShakerBar(now, beatSec);
  }

  /**
   * Builds the dual-branch Performance Network:
   * - `performanceSourceBus` + warm analog tube-amp hum + vintage spring-reverb tank
   * - `'radio'` branch: 320 Hz - 2.8 kHz car dashboard bandpass + warm cone saturation
   * - `'live'` branch: full-bandwidth stereo stage mix + distance filter/gain + lakeside reflections
   */
  function buildPerformanceGraph() {
    performanceSourceBus = ctx.createGain();
    performanceSourceBus.gain.value = 1.0;

    // Vintage spring-reverb tank shared by Mira's guitar across both radio & live feeds
    springSend = ctx.createGain();
    springSend.gain.value = 1.0;
    const springConvolver = ctx.createConvolver();
    springConvolver.buffer = createSpringReverbImpulse(ctx, 1.32, 3.15);
    const springReturn = ctx.createGain();
    springReturn.gain.value = 0.46;
    springSend.connect(springConvolver);
    springConvolver.connect(springReturn);
    springReturn.connect(performanceSourceBus);

    // Drums + bass share the band bus so radio/stage/distance treatment applies to the whole groove
    rhythmBus = ctx.createGain();
    rhythmBus.gain.value = 0.9;
    rhythmBus.connect(performanceSourceBus);

    // Phaser-swept pad: dry signal + four LFO-swept all-pass stages (moving notches) + a slow bandpass bloom
    padBus = ctx.createGain();
    padBus.gain.value = 1.0;
    padBus.connect(performanceSourceBus);

    const phaserLfo = registerSource(ctx.createOscillator());
    phaserLfo.type = 'sine';
    phaserLfo.frequency.value = 0.19;
    const phaserWet = ctx.createGain();
    phaserWet.gain.value = 0.6;
    let phaserTap = padBus;
    for (const base of [520, 900, 1500, 2400]) {
      const stage = ctx.createBiquadFilter();
      stage.type = 'allpass';
      stage.frequency.value = base;
      stage.Q.value = 0.8;
      const depth = ctx.createGain();
      depth.gain.value = base * 0.55;
      phaserLfo.connect(depth);
      depth.connect(stage.frequency);
      phaserTap.connect(stage);
      phaserTap = stage;
    }
    phaserTap.connect(phaserWet);
    phaserWet.connect(performanceSourceBus);

    const bloomLfo = registerSource(ctx.createOscillator());
    bloomLfo.type = 'sine';
    bloomLfo.frequency.value = 0.083;
    const bloomDepth = ctx.createGain();
    bloomDepth.gain.value = 650;
    const bloomBand = ctx.createBiquadFilter();
    bloomBand.type = 'bandpass';
    bloomBand.frequency.value = 1500;
    bloomBand.Q.value = 1.1;
    const bloomGain = ctx.createGain();
    bloomGain.gain.value = 0.22;
    bloomLfo.connect(bloomDepth);
    bloomDepth.connect(bloomBand.frequency);
    padBus.connect(bloomBand);
    bloomBand.connect(bloomGain);
    bloomGain.connect(performanceSourceBus);

    // Lead guitar bus: spring tank + stereo dotted-eighth tape echo (0.33s left / 0.45s right, damped 0.36 feedback)
    guitarBus = ctx.createGain();
    guitarBus.gain.value = 1.0;
    guitarBus.connect(performanceSourceBus);
    const guitarSpring = ctx.createGain();
    guitarSpring.gain.value = 0.46;
    guitarBus.connect(guitarSpring);
    guitarSpring.connect(springSend);

    const echoSend = ctx.createGain();
    echoSend.gain.value = 0.42;
    const echoReturn = ctx.createGain();
    echoReturn.gain.value = 0.62;
    guitarBus.connect(echoSend);
    for (const [delaySec, echoPanValue] of [[0.33, -0.65], [0.45, 0.65]]) {
      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = delaySec;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2600;
      damp.Q.value = 0.5;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.36;
      const echoPan = createSafePanner(ctx, echoPanValue);
      echoSend.connect(delay);
      delay.connect(damp);
      damp.connect(feedback);
      feedback.connect(delay);
      damp.connect(echoPan);
      echoPan.connect(echoReturn);
    }
    echoReturn.connect(performanceSourceBus);

    const modT0 = ctx.currentTime;
    phaserLfo.start(modT0);
    bloomLfo.start(modT0);

    // Subtle warm analog guitar tube-amp hum (50 Hz Indian mains + 100 Hz soft harmonic + gentle hiss)
    const ampHumOut = ctx.createGain();
    ampHumOut.gain.value = 0.022;

    const amp50 = registerSource(ctx.createOscillator());
    const amp100 = registerSource(ctx.createOscillator());
    const amp100Gain = ctx.createGain();
    amp50.type = 'sine';
    amp50.frequency.value = 50;
    amp100.type = 'triangle';
    amp100.frequency.value = 100.1;
    amp100Gain.gain.value = 0.32;

    const ampFloor = registerSource(ctx.createBufferSource());
    ampFloor.buffer = pinkNoiseBuffer;
    ampFloor.loop = true;
    ampFloor.playbackRate.value = 0.94;
    const ampFloorLp = ctx.createBiquadFilter();
    ampFloorLp.type = 'lowpass';
    ampFloorLp.frequency.value = 1250;
    const ampFloorGain = ctx.createGain();
    ampFloorGain.gain.value = 0.24;

    amp50.connect(ampHumOut);
    amp100.connect(amp100Gain);
    amp100Gain.connect(ampHumOut);
    ampFloor.connect(ampFloorLp);
    ampFloorLp.connect(ampFloorGain);
    ampFloorGain.connect(ampHumOut);
    ampHumOut.connect(performanceSourceBus);

    // --- Branch A: Car Radio ('radio' mode: 320 Hz - 2.8 kHz bandpass lo-fi stereo) ---
    const radioHighpass = ctx.createBiquadFilter();
    radioHighpass.type = 'highpass';
    radioHighpass.frequency.value = 320;
    radioHighpass.Q.value = 0.85;

    const radioLowpass = ctx.createBiquadFilter();
    radioLowpass.type = 'lowpass';
    radioLowpass.frequency.value = 2800;
    radioLowpass.Q.value = 0.90;

    const radioBoxPeak = ctx.createBiquadFilter();
    radioBoxPeak.type = 'peaking';
    radioBoxPeak.frequency.value = 1060;
    radioBoxPeak.Q.value = 1.05;
    radioBoxPeak.gain.value = 3.2;

    const radioShaper = ctx.createWaveShaper();
    if (guitarDriveCurve) radioShaper.curve = guitarDriveCurve;

    const radioPanner = createSafePanner(ctx, -0.06);
    const radioGain = ctx.createGain();
    radioGain.gain.value = performanceMode === 'radio' ? 1.0 : 0.0;

    performanceSourceBus.connect(radioHighpass);
    radioHighpass.connect(radioLowpass);
    radioLowpass.connect(radioBoxPeak);
    radioBoxPeak.connect(radioShaper);
    radioShaper.connect(radioPanner);
    radioPanner.connect(radioGain);
    radioGain.connect(musicBus);

    // --- Branch B: Live Lakeside Stage ('live' mode: full-bandwidth + stage distance) ---
    const stageDistanceFilter = ctx.createBiquadFilter();
    stageDistanceFilter.type = 'lowpass';
    stageDistanceFilter.frequency.value = 3400;
    stageDistanceFilter.Q.value = 0.55;

    const liveDistanceGain = ctx.createGain();
    liveDistanceGain.gain.value = 0.82;

    const liveGain = ctx.createGain();
    liveGain.gain.value = performanceMode === 'radio' ? 0.0 : 1.0;

    const liveStageReverbSend = ctx.createGain();
    liveStageReverbSend.gain.value = performanceMode === 'radio' ? 0.05 : 0.40;

    performanceSourceBus.connect(stageDistanceFilter);
    stageDistanceFilter.connect(liveDistanceGain);
    liveDistanceGain.connect(liveGain);
    liveGain.connect(musicBus);

    if (reverbSend) {
      liveDistanceGain.connect(liveStageReverbSend);
      liveStageReverbSend.connect(reverbSend);
    }

    const t0 = ctx.currentTime;
    amp50.start(t0);
    amp100.start(t0);
    ampFloor.start(t0);

    performanceNodes = {
      radioGain,
      liveGain,
      stageDistanceFilter,
      liveDistanceGain,
      liveStageReverbSend
    };
  }

  function buildAmbienceBed() {
    // --- 1. Rain-Cooled Dusk Monsoon Breeze ---
    const breezeSrc = registerSource(ctx.createBufferSource());
    breezeSrc.buffer = pinkNoiseBuffer;
    breezeSrc.loop = true;

    const breezeBand = ctx.createBiquadFilter();
    breezeBand.type = 'bandpass';
    breezeBand.frequency.value = 430;
    breezeBand.Q.value = 0.65;

    const breezeLowpass = ctx.createBiquadFilter();
    breezeLowpass.type = 'lowpass';
    breezeLowpass.frequency.value = 680;
    breezeLowpass.Q.value = 0.5;

    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0;

    const windLfo = registerSource(ctx.createOscillator());
    const windLfoGain = ctx.createGain();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.095;
    windLfoGain.gain.value = 165;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(breezeBand.frequency);

    breezeSrc.connect(breezeBand);
    breezeBand.connect(breezeLowpass);
    breezeLowpass.connect(breezeGain);
    breezeGain.connect(ambienceBus);

    // --- 2. Monsoon Lake Shore & Pontoon Water Lapping ---
    const lakeSrc = registerSource(ctx.createBufferSource());
    lakeSrc.buffer = pinkNoiseBuffer;
    lakeSrc.loop = true;
    lakeSrc.playbackRate.value = 0.92;

    const lakeBodyFilter = ctx.createBiquadFilter();
    lakeBodyFilter.type = 'bandpass';
    lakeBodyFilter.frequency.value = 340;
    lakeBodyFilter.Q.value = 1.15;

    const lakeShimmerFilter = ctx.createBiquadFilter();
    lakeShimmerFilter.type = 'bandpass';
    lakeShimmerFilter.frequency.value = 980;
    lakeShimmerFilter.Q.value = 1.55;

    // Gentle shoreline wave-lap swell LFO (~4.5s per wave lap)
    const waveLapLfo = registerSource(ctx.createOscillator());
    const waveLapMod = ctx.createGain();
    const waveEnvelope = ctx.createGain();
    waveEnvelope.gain.value = 0.68;
    waveLapLfo.type = 'sine';
    waveLapLfo.frequency.value = 0.22;
    waveLapMod.gain.value = 0.30;
    waveLapLfo.connect(waveLapMod);
    waveLapMod.connect(waveEnvelope.gain);

    const rippleLfo = registerSource(ctx.createOscillator());
    const rippleLfoGain = ctx.createGain();
    rippleLfo.type = 'sine';
    rippleLfo.frequency.value = 1.85;
    rippleLfoGain.gain.value = 175;
    rippleLfo.connect(rippleLfoGain);
    rippleLfoGain.connect(lakeShimmerFilter.frequency);

    const lakeGain = ctx.createGain();
    lakeGain.gain.value = 0;

    lakeSrc.connect(lakeBodyFilter);
    lakeSrc.connect(lakeShimmerFilter);
    lakeBodyFilter.connect(waveEnvelope);
    lakeShimmerFilter.connect(waveEnvelope);
    waveEnvelope.connect(lakeGain);
    lakeGain.connect(ambienceBus);

    // --- 3. Distant Warm Festival Bazaar Murmur ---
    const bazaarSrc = registerSource(ctx.createBufferSource());
    bazaarSrc.buffer = pinkNoiseBuffer;
    bazaarSrc.loop = true;
    bazaarSrc.playbackRate.value = 1.08;

    const bazaarFormantLow = ctx.createBiquadFilter();
    bazaarFormantLow.type = 'bandpass';
    bazaarFormantLow.frequency.value = 390;
    bazaarFormantLow.Q.value = 1.35;

    const bazaarFormantMid = ctx.createBiquadFilter();
    bazaarFormantMid.type = 'bandpass';
    bazaarFormantMid.frequency.value = 710;
    bazaarFormantMid.Q.value = 1.6;

    const bazaarLfo = registerSource(ctx.createOscillator());
    const bazaarLfoGain = ctx.createGain();
    bazaarLfo.type = 'sine';
    bazaarLfo.frequency.value = 0.16;
    bazaarLfoGain.gain.value = 95;
    bazaarLfo.connect(bazaarLfoGain);
    bazaarLfoGain.connect(bazaarFormantMid.frequency);

    const bazaarPanner = createSafePanner(ctx, 0.20);
    const bazaarGain = ctx.createGain();
    bazaarGain.gain.value = 0;

    bazaarSrc.connect(bazaarFormantLow);
    bazaarSrc.connect(bazaarFormantMid);
    bazaarFormantLow.connect(bazaarPanner);
    bazaarFormantMid.connect(bazaarPanner);
    bazaarPanner.connect(bazaarGain);
    bazaarGain.connect(ambienceBus);

    // --- 4. Glowing `control_tent` Low-Frequency Server / Rack Hum ---
    const serverHumGain = ctx.createGain();
    serverHumGain.gain.value = 0;

    const hum55 = registerSource(ctx.createOscillator());
    const hum110 = registerSource(ctx.createOscillator());
    const hum110Gain = ctx.createGain();
    hum55.type = 'sine';
    hum55.frequency.value = 55;
    hum110.type = 'triangle';
    hum110.frequency.value = 110.15;
    hum110Gain.gain.value = 0.24;

    const rackAirSrc = registerSource(ctx.createBufferSource());
    rackAirSrc.buffer = brownNoiseBuffer;
    rackAirSrc.loop = true;
    const rackAirFilter = ctx.createBiquadFilter();
    rackAirFilter.type = 'lowpass';
    rackAirFilter.frequency.value = 165;
    const rackAirGain = ctx.createGain();
    rackAirGain.gain.value = 0.58;

    const humLowpass = ctx.createBiquadFilter();
    humLowpass.type = 'lowpass';
    humLowpass.frequency.value = 215;

    hum55.connect(humLowpass);
    hum110.connect(hum110Gain);
    hum110Gain.connect(humLowpass);
    rackAirSrc.connect(rackAirFilter);
    rackAirFilter.connect(rackAirGain);
    rackAirGain.connect(humLowpass);

    humLowpass.connect(serverHumGain);
    serverHumGain.connect(ambienceBus);

    // --- 5. Car Cabin Post-Rain Hush (active during 'radio' 00:00 cutscene) ---
    const cabinSrc = registerSource(ctx.createBufferSource());
    cabinSrc.buffer = brownNoiseBuffer;
    cabinSrc.loop = true;
    cabinSrc.playbackRate.value = 0.86;

    const cabinFilter = ctx.createBiquadFilter();
    cabinFilter.type = 'lowpass';
    cabinFilter.frequency.value = 285;

    const cabinRainGain = ctx.createGain();
    cabinRainGain.gain.value = 0;

    cabinSrc.connect(cabinFilter);
    cabinFilter.connect(cabinRainGain);
    cabinRainGain.connect(ambienceBus);

    const t0 = ctx.currentTime;
    breezeSrc.start(t0);
    windLfo.start(t0);
    lakeSrc.start(t0);
    waveLapLfo.start(t0);
    rippleLfo.start(t0);
    bazaarSrc.start(t0);
    bazaarLfo.start(t0);
    hum55.start(t0);
    hum110.start(t0);
    rackAirSrc.start(t0);
    cabinSrc.start(t0);

    ambienceNodes = {
      breezeGain,
      breezeLowpass,
      lakeGain,
      lakeShimmerFilter,
      bazaarGain,
      serverHumGain,
      cabinRainGain
    };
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

    // Gentle safety limiter before masterGain so stacked guitar + chords + SFX never clip
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 12;
    limiter.ratio.value = 3.5;
    limiter.attack.value = 0.006;
    limiter.release.value = 0.18;

    musicBus = ctx.createGain();
    musicBus.gain.value = GAIN_LEVELS.music;

    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = GAIN_LEVELS.ambience;

    sfxBus = ctx.createGain();
    sfxBus.gain.value = GAIN_LEVELS.sfx;

    voiceBus = ctx.createGain();
    voiceBus.gain.value = 1.15;

    // Warm stereo Monsoon Lake reflection reverb shared by live stage, crickets, and SFX
    reverbSend = ctx.createGain();
    reverbSend.gain.value = 1.0;
    const convolver = ctx.createConvolver();
    convolver.buffer = createWarmReverbImpulse(ctx, 2.15, 2.65);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.46;

    reverbSend.connect(convolver);
    convolver.connect(reverbReturn);
    reverbReturn.connect(limiter);

    musicBus.connect(limiter);
    ambienceBus.connect(limiter);
    sfxBus.connect(limiter);
    voiceBus.connect(limiter);

    limiter.connect(masterGain);
    masterGain.connect(ctx.destination);

    pinkNoiseBuffer = createSeamlessNoiseBuffer(ctx, 6.0, 'pink');
    brownNoiseBuffer = createSeamlessNoiseBuffer(ctx, 5.0, 'brown');
    guitarDriveCurve = createWarmTubeCurve(1.42, 256);

    buildPerformanceGraph();
    buildAmbienceBed();
    applySceneMixTargets(0, true);

    // Kick off first bar & recover gain immediately whenever iOS transitions from suspended/interrupted -> running
    ctx.onstatechange = () => {
      if (!disposed && !muted && ctx && ctx.state === 'running') {
        if (masterGain) rampParam(masterGain.gain, ctx, GAIN_LEVELS.master, 0.22);
        if (barCounter === 0) scheduleMusicBar();
      }
    };

    trackTimeout(() => {
      scheduleMusicBar();
    }, 140);
    trackInterval(() => {
      scheduleMusicBar();
    }, 3600);
    trackInterval(() => {
      playLakesideLapTick();
    }, 1050);
    trackInterval(() => {
      playCarRoofDripTick();
    }, 1250);
    scheduleNextCricket();
    scheduleNextLakeBird();

    if (!muted) {
      rampParam(masterGain.gain, ctx, GAIN_LEVELS.master, 0.32);
    }

    return true;
  }

  function unlock() {
    if (disposed) return false;
    unlocked = true;
    // Defer creating AudioContext while mute is saved until user unmutes
    if (muted && !ctx) return true;
    activateIosAudioSession();
    const ready = initAudioGraph();
    if (!ready || !ctx) return false;

    // iOS Safari gesture unlock: play a 1-frame silent buffer + resume from 'suspended' or iOS 'interrupted'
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
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (!disposed && !muted && ctx && ctx.state === 'running') {
              if (masterGain) rampParam(masterGain.gain, ctx, GAIN_LEVELS.master, 0.22);
              if (barCounter === 0) scheduleMusicBar();
            }
          }).catch(() => {});
        }
      }
    } catch (_) {}

    if (!muted && masterGain) {
      rampParam(masterGain.gain, ctx, GAIN_LEVELS.master, 0.22);
    }
    if (!disposed && !muted && ctx && ctx.state === 'running' && barCounter === 0) {
      scheduleMusicBar();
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
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (!disposed && !muted && ctx && ctx.state === 'running' && barCounter === 0) {
              scheduleMusicBar();
            }
          }).catch(() => {});
        }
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

  /**
   * Switches between `'radio'` (bandpass lo-fi car stereo + warm amp hum & post-rain roof drip)
   * and `'live'` (1.6s smooth crossfade into full-bandwidth lush stereo lakeside stage mix).
   */
  function setPerformanceMix(mode = 'live') {
    const normalized = mode === 'radio' ? 'radio' : 'live';
    const changed = normalized !== performanceMode;
    performanceMode = normalized;

    if (ctx && !disposed) {
      const ramp = changed
        ? (normalized === 'live' ? LIVE_CROSSFADE_SEC : 0.85)
        : 0.35;
      applySceneMixTargets(ramp, false);
    }

    return performanceMode;
  }

  function setZoneAmbience({ zoneId, distToLake, distToStage, distToFountain, mood } = {}) {
    if (typeof zoneId === 'string' && zoneId) {
      zoneState.zoneId = zoneId;
    }
    if (Number.isFinite(distToLake)) {
      zoneState.distToLake = distToLake;
      zoneState.hasExplicitLakeDist = true;
    } else if (Number.isFinite(distToFountain)) {
      zoneState.distToLake = distToFountain;
      zoneState.hasExplicitLakeDist = true;
    }
    if (Number.isFinite(distToStage)) {
      zoneState.distToStage = distToStage;
      zoneState.hasExplicitStageDist = true;
    }
    if (typeof mood === 'string' && mood) {
      zoneState.mood = mood;
    }
    applySceneMixTargets(0.45, false);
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
    const surf = typeof surface === 'string' ? surface.toLowerCase() : 'stone';

    if (surf === 'grass') {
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
    } else if (surf === 'wood' || surf === 'pontoon' || surf === 'deck') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(420 * jitter, t);
      filter.Q.value = 3.2;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.26, t + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0004, t + 0.052);
      env.gain.linearRampToValueAtTime(0, t + 0.062);

      // Warm hollow lakeside pontoon / stage timber deck resonance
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
    } else if (surf === 'wet' || surf === 'mud' || surf === 'gravel' || surf === 'sand') {
      // Rain-cooled damp lakeside gravel / puddle-edge crunch
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2150 * jitter, t);
      filter.Q.value = 1.45;

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.23, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0004, t + 0.068);
      env.gain.linearRampToValueAtTime(0, t + 0.078);

      noise.connect(filter);
      filter.connect(env);
      env.connect(panner);
      noise.start(t, offset, 0.088);
    } else {
      // 'stone' (default lakeside pathways & tent flooring)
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
      ? [74, 77, 81, 86]
      : amount < 60
        ? [74, 81]
        : [74, 77, 84];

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

    // Rich, resonant "Aha!" warm Dm9 -> Fmaj9 discovery chord + plucked guitar bloom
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

    triggerGuitarPluck({
      freq: midiToFreq(74), // D5 warm harmonic chime
      startTime: t + 0.24,
      duration: 1.65,
      velocity: 0.24,
      pan: 0.14,
      vibrato: true,
      destination: sfxBus,
      springAmount: 0,
      hallAmount: 0.5
    });
  }

  function playCodexUnlock() {
    if (!canPlaySfx()) return;

    // Elegant crystalline modal arpeggio cascade
    const t = ctx.currentTime + 0.01;
    const arpNotes = [69, 74, 76, 81, 84, 88];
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
    const kind = typeof species === 'string' ? species.toLowerCase() : 'dog';

    if (kind === 'cat') {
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
    } else if (kind === 'bird' || kind === 'stork' || kind === 'heron') {
      // Gentle lakeside waterbird flute greeting
      const notes = [
        { start: 0, f0: 880, f1: 1174.66, dur: 0.11 },
        { start: 0.13, f0: 1046.5, f1: 1318.5, dur: 0.14 }
      ];
      for (const n of notes) {
        const t0 = t + n.start;
        const osc = registerSource(ctx.createOscillator());
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.f0, t0);
        osc.frequency.exponentialRampToValueAtTime(n.f1, t0 + n.dur);
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.19, t0 + 0.015);
        env.gain.exponentialRampToValueAtTime(0.0003, t0 + n.dur);
        env.gain.linearRampToValueAtTime(0, t0 + n.dur + 0.015);
        osc.connect(env);
        env.connect(sfxBus);
        osc.start(t0);
        osc.stop(t0 + n.dur + 0.025);
      }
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
    const swellNotes = [50, 57, 62, 65]; // D3, A3, D4, F4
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
    [74, 77, 81, 86].forEach((midi, idx) => {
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

  /**
   * Cutscene & narrative beat stinger: plays Mira's expressive 4-note psychedelic-folk
   * guitar phrase (D4 -> F4 -> A4[bent to Bb4 -> A4] -> E4) with spring shimmer,
   * automatically adapting to `'radio'` car stereo vs `'live'` lakeside stage fidelity.
   */
  function playGuitarStinger() {
    if (!canPlaySfx()) return;

    const now = ctx.currentTime;
    const t = now + 0.015;
    const inRadio = performanceMode === 'radio';

    // Gently duck ongoing background score so the cutscene stinger sings clearly
    if (musicBus) {
      const cur = Number.isFinite(musicBus.gain.value) ? musicBus.gain.value : GAIN_LEVELS.music;
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setValueAtTime(cur, now);
      musicBus.gain.linearRampToValueAtTime(GAIN_LEVELS.music * 0.35, now + 0.14);
      musicBus.gain.setValueAtTime(GAIN_LEVELS.music * 0.35, now + 2.35);
      musicBus.gain.linearRampToValueAtTime(GAIN_LEVELS.music, now + 3.35);
    }

    const stingerDest = ctx.createGain();
    stingerDest.gain.value = 0.95;

    if (inRadio) {
      // Match the 320 Hz - 2.8 kHz lo-fi dashboard radio tone during the 00:00 car cutscene
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 320;
      hp.Q.value = 0.85;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2800;
      lp.Q.value = 0.90;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1060;
      mid.Q.value = 1.05;
      mid.gain.value = 2.8;

      stingerDest.connect(hp);
      hp.connect(lp);
      lp.connect(mid);
      mid.connect(sfxBus);
    } else {
      stingerDest.connect(sfxBus);
      if (springSend) {
        const sp = ctx.createGain();
        sp.gain.value = 0.38;
        stingerDest.connect(sp);
        sp.connect(springSend);
      }
    }

    // Warm Dm9 cushion chord beneath Mira's stinger
    [50, 57, 60, 64].forEach((midi, idx) => {
      triggerRhodesVoice({
        freq: midiToFreq(midi),
        startTime: t + idx * 0.03,
        duration: 2.6,
        velocity: 0.15 - idx * 0.015,
        pan: (idx - 1.5) * 0.16,
        destination: stingerDest,
        reverbAmount: inRadio ? 0 : 0.34
      });
    });

    // Expressive cutscene pacing of Mira's 4-note phrase
    scheduleMiraPhrase({
      baseTime: t,
      beatSec: 0.62,
      motif: MIRA_PRIMARY_MOTIF,
      velScale: 1.12,
      destination: stingerDest,
      springAmount: 0,
      hallAmount: inRadio ? 0.06 : 0.46
    });
  }

  /**
   * Tactile analog tape / timeline rewind sound effect:
   * Swept reverse-envelope harmonic grains + capstan flutter + filtered tape zip + lock detent.
   */
  function playRewind() {
    if (!canPlaySfx() || !pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    const t = now + 0.008;

    // Briefly duck musicBus so the timeline scrub cuts through cleanly
    if (musicBus) {
      const cur = Number.isFinite(musicBus.gain.value) ? musicBus.gain.value : GAIN_LEVELS.music;
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setValueAtTime(cur, now);
      musicBus.gain.linearRampToValueAtTime(GAIN_LEVELS.music * 0.28, now + 0.06);
      musicBus.gain.setValueAtTime(GAIN_LEVELS.music * 0.28, now + 0.65);
      musicBus.gain.linearRampToValueAtTime(GAIN_LEVELS.music, now + 1.10);
    }

    // 1. Filtered analog tape-transport shuttle whoosh
    const zipSrc = registerSource(ctx.createBufferSource());
    zipSrc.buffer = pinkNoiseBuffer;
    const offset = Math.random() * Math.max(0.1, pinkNoiseBuffer.duration - 0.8);
    zipSrc.playbackRate.setValueAtTime(0.85, t);
    zipSrc.playbackRate.exponentialRampToValueAtTime(1.65, t + 0.42);
    zipSrc.playbackRate.exponentialRampToValueAtTime(0.95, t + 0.60);

    const zipBand = ctx.createBiquadFilter();
    zipBand.type = 'bandpass';
    zipBand.frequency.setValueAtTime(540, t);
    zipBand.frequency.exponentialRampToValueAtTime(2850, t + 0.38);
    zipBand.frequency.exponentialRampToValueAtTime(680, t + 0.58);
    zipBand.Q.value = 1.85;

    const zipEnv = ctx.createGain();
    zipEnv.gain.setValueAtTime(0.0001, t);
    zipEnv.gain.linearRampToValueAtTime(0.24, t + 0.14);
    zipEnv.gain.linearRampToValueAtTime(0.20, t + 0.44);
    zipEnv.gain.exponentialRampToValueAtTime(0.0003, t + 0.59);
    zipEnv.gain.linearRampToValueAtTime(0, t + 0.61);

    const zipPanner = createSafePanner(ctx, 0.28);
    if (zipPanner.pan) {
      zipPanner.pan.setValueAtTime(0.32, t);
      zipPanner.pan.linearRampToValueAtTime(-0.32, t + 0.58);
    }

    zipSrc.connect(zipBand);
    zipBand.connect(zipEnv);
    zipEnv.connect(zipPanner);
    zipPanner.connect(sfxBus);
    zipSrc.start(t, offset, 0.64);

    // 2. Reversed-envelope harmonic tape-flutter cascade (Mira's motif notes scrubbing backward!)
    const reverseNotes = [
      { offset: 0.00, fStart: midiToFreq(76), fEnd: midiToFreq(79), pan: 0.30 },  // E5
      { offset: 0.13, fStart: midiToFreq(70), fEnd: midiToFreq(74), pan: 0.10 },  // Bb4
      { offset: 0.26, fStart: midiToFreq(65), fEnd: midiToFreq(69), pan: -0.10 }, // F4
      { offset: 0.39, fStart: midiToFreq(62), fEnd: midiToFreq(65), pan: -0.28 }  // D4
    ];

    for (const rn of reverseNotes) {
      const gStart = t + rn.offset;
      const gDur = 0.16;
      const gEnd = gStart + gDur;

      const osc = registerSource(ctx.createOscillator());
      const flutter = registerSource(ctx.createOscillator());
      const flutterGain = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      const env = ctx.createGain();
      const panner = createSafePanner(ctx, rn.pan);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(rn.fStart, gStart);
      osc.frequency.exponentialRampToValueAtTime(rn.fEnd, gEnd);

      flutter.type = 'sine';
      flutter.frequency.setValueAtTime(16, gStart);
      flutterGain.gain.setValueAtTime(22, gStart);
      flutter.connect(flutterGain);
      flutterGain.connect(osc.detune);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, gStart);
      lp.frequency.exponentialRampToValueAtTime(3200, gEnd - 0.012);

      // Reverse tape swell: slow fade-in, crisp backward cutoff
      env.gain.setValueAtTime(0.0002, gStart);
      env.gain.exponentialRampToValueAtTime(0.24, gEnd - 0.014);
      env.gain.linearRampToValueAtTime(0, gEnd);

      osc.connect(lp);
      lp.connect(env);
      env.connect(panner);
      panner.connect(sfxBus);
      if (reverbSend) {
        const wet = ctx.createGain();
        wet.gain.value = 0.26;
        panner.connect(wet);
        wet.connect(reverbSend);
      }

      flutter.start(gStart);
      osc.start(gStart);
      flutter.stop(gEnd + 0.02);
      osc.stop(gEnd + 0.02);
    }

    // 3. Crisp mechanical transport stop-detent as the timeline locks in
    const tLock = t + 0.58;
    const click = registerSource(ctx.createOscillator());
    const clickEnv = ctx.createGain();
    click.type = 'sine';
    click.frequency.setValueAtTime(920, tLock);
    click.frequency.exponentialRampToValueAtTime(260, tLock + 0.028);

    clickEnv.gain.setValueAtTime(0.0001, tLock);
    clickEnv.gain.linearRampToValueAtTime(0.24, tLock + 0.002);
    clickEnv.gain.exponentialRampToValueAtTime(0.0003, tLock + 0.032);
    clickEnv.gain.linearRampToValueAtTime(0, tLock + 0.038);

    click.connect(clickEnv);
    clickEnv.connect(sfxBus);
    click.start(tLock);
    click.stop(tLock + 0.045);
  }

  function playVictory() {
    if (!canPlaySfx()) return;

    const t = ctx.currentTime + 0.015;

    // Gently duck background score during the Monsoon Lake encore fanfare, then restore
    if (musicBus) {
      const now = ctx.currentTime;
      const cur = Number.isFinite(musicBus.gain.value) ? musicBus.gain.value : GAIN_LEVELS.music;
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setValueAtTime(cur, now);
      musicBus.gain.linearRampToValueAtTime(GAIN_LEVELS.music * 0.24, now + 0.18);
      musicBus.gain.setValueAtTime(GAIN_LEVELS.music * 0.24, now + 3.3);
      musicBus.gain.linearRampToValueAtTime(GAIN_LEVELS.music, now + 4.6);
    }

    // Uplifting 3-chord Monsoon Lake encore progression: Bbmaj9 -> C6/9 -> Radiant Dmaj9(#11)
    const cadence = [
      { offset: 0.0, dur: 1.25, notes: [46, 53, 57, 60, 62, 69] },
      { offset: 0.62, dur: 1.25, notes: [48, 55, 57, 62, 64, 69] },
      { offset: 1.28, dur: 2.95, notes: [38, 50, 57, 61, 64, 66, 69, 76] }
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

    // Celebratory high-register Mira guitar flourish over the radiant resolution
    const encoreGuitar = [
      { offset: 1.32, midi: 62, dur: 1.1, pan: -0.18, bend: 0 },
      { offset: 1.54, midi: 66, dur: 1.1, pan: -0.04, bend: 0 },
      { offset: 1.78, midi: 69, dur: 1.5, pan: 0.08, bend: 2.0 }, // A4 -> B4 celebratory bend!
      { offset: 2.22, midi: 74, dur: 2.2, pan: 0.16, bend: 0 }    // Radiant high D5!
    ];
    for (const g of encoreGuitar) {
      triggerGuitarPluck({
        freq: midiToFreq(g.midi),
        startTime: t + g.offset,
        duration: g.dur,
        velocity: 0.28,
        pan: g.pan,
        bendSemitones: g.bend,
        vibrato: true,
        destination: sfxBus,
        springAmount: 0,
        hallAmount: 0.54
      });
    }

    // Radiant ascending celesta / harp shimmer over Monsoon Lake
    const cascade = [74, 76, 78, 81, 85, 86, 90];
    cascade.forEach((midi, idx) => {
      triggerBellPluck({
        freq: midiToFreq(midi),
        startTime: t + 1.42 + idx * 0.085,
        duration: 2.1,
        velocity: 0.20 + (idx === cascade.length - 1 ? 0.06 : 0),
        pan: ((idx / (cascade.length - 1)) * 0.7 - 0.35),
        destination: sfxBus,
        reverbAmount: 0.6
      });
    });
  }

  // Realistic Neural Human NPC Voices via Deepgram Aura-2 (/tts on Cloudflare Workers AI)
  // Never falls back to robotic browser speechSynthesis; stays cleanly subtitled if muted/offline.
  // Plays decoded MP3 buffers directly through the unlocked Web Audio AudioContext so iPhone Safari
  // NEVER blocks voice playback after async fetch() or when the hardware ringer switch is muted!
  const TTS_ENDPOINT_DEFAULT = 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/tts';
  const VOICE_STORAGE_KEY = 'nishad_sev1_voice_enabled';
  const voiceCache = new Map(); // cacheKey -> { bytes: ArrayBuffer, blobUrl: string | null }
  const voiceInFlight = new Map();
  let voiceEnabled = (() => {
    try { return localStorage.getItem(VOICE_STORAGE_KEY) !== '0'; } catch (_) { return true; }
  })();
  let currentVoiceAudio = null;
  let currentVoiceSource = null;
  let reusableHtmlVoice = null;
  let voiceRequestSeq = 0;

  function normalizeSpeechText(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= 210) return clean;
    // Clip cleanly at a natural sentence boundary for snappy low-latency synthesis
    const slice = clean.slice(0, 210);
    const sentenceEnd = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
    return sentenceEnd >= 60 ? slice.slice(0, sentenceEnd + 1).trim() : slice.trim();
  }

  function getTtsEndpoint() {
    try { return localStorage.getItem('nishad_sev1_tts_url') || TTS_ENDPOINT_DEFAULT; }
    catch (_) { return TTS_ENDPOINT_DEFAULT; }
  }

  function fetchVoiceEntry(specialistId, rawText) {
    const clean = normalizeSpeechText(rawText);
    if (!specialistId || clean.length < 2) return Promise.resolve(null);
    const cacheKey = `${specialistId}:${clean}`;
    if (voiceCache.has(cacheKey)) return Promise.resolve(voiceCache.get(cacheKey));
    if (voiceInFlight.has(cacheKey)) return voiceInFlight.get(cacheKey);

    const promise = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(getTtsEndpoint(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ specialistId, text: clean }),
          signal: controller.signal
        });
        if (!res.ok) return null;
        const bytes = await res.arrayBuffer();
        if (disposed || !bytes || bytes.byteLength < 16) return null;
        const blobUrl = (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function')
          ? URL.createObjectURL(new Blob([bytes], { type: res.headers?.get?.('content-type') || 'audio/mpeg' }))
          : null;
        const entry = { bytes, blobUrl };
        if (voiceCache.size >= 60) {
          const oldestKey = voiceCache.keys().next().value;
          const oldest = voiceCache.get(oldestKey);
          voiceCache.delete(oldestKey);
          if (oldest?.blobUrl) URL.revokeObjectURL(oldest.blobUrl);
        }
        voiceCache.set(cacheKey, entry);
        return entry;
      } catch (_) {
        return null;
      } finally {
        clearTimeout(timer);
        voiceInFlight.delete(cacheKey);
      }
    })();

    voiceInFlight.set(cacheKey, promise);
    return promise;
  }

  function prefetchNpcLines(items) {
    if (disposed || muted || !voiceEnabled || !Array.isArray(items)) return;
    // Prefetch up to 3 upcoming lines in parallel so clicking a choice plays instantaneously
    for (const item of items.slice(0, 3)) {
      if (item && item.specialistId && item.text) {
        fetchVoiceEntry(item.specialistId, item.text);
      }
    }
  }

  function duckMusicForVoice(ducking) {
    if (!ctx || !musicBus || disposed) return;
    try {
      const now = ctx.currentTime;
      const target = ducking ? GAIN_LEVELS.music * 0.34 : GAIN_LEVELS.music;
      musicBus.gain.cancelScheduledValues(now);
      musicBus.gain.setValueAtTime(Number.isFinite(musicBus.gain.value) ? musicBus.gain.value : GAIN_LEVELS.music, now);
      musicBus.gain.linearRampToValueAtTime(target, now + (ducking ? 0.14 : 0.45));
    } catch (_) {}
  }

  function stopVoice() {
    voiceRequestSeq += 1;
    if (currentVoiceSource) {
      try {
        currentVoiceSource.onended = null;
        currentVoiceSource.stop();
        currentVoiceSource.disconnect();
      } catch (_) {}
      currentVoiceSource = null;
    }
    if (currentVoiceAudio) {
      try {
        currentVoiceAudio.onended = null;
        currentVoiceAudio.onerror = null;
        currentVoiceAudio.pause();
        currentVoiceAudio.currentTime = 0;
      } catch (_) {}
      currentVoiceAudio = null;
    }
    duckMusicForVoice(false);
  }

  function setVoiceEnabled(enabled) {
    voiceEnabled = Boolean(enabled);
    try { localStorage.setItem(VOICE_STORAGE_KEY, voiceEnabled ? '1' : '0'); } catch (_) {}
    if (!voiceEnabled) stopVoice();
    return voiceEnabled;
  }

  function isVoiceEnabled() {
    return voiceEnabled;
  }

  async function speakNpcLine(specialistId, text) {
    if (disposed || muted || !voiceEnabled) return false;
    const clean = normalizeSpeechText(text);
    if (!specialistId || clean.length < 2) return false;

    stopVoice();
    const seq = voiceRequestSeq;
    const entry = await fetchVoiceEntry(specialistId, clean);
    if (!entry || seq !== voiceRequestSeq || disposed || muted || !voiceEnabled) return false;

    // Primary path (100% iOS Safari & Desktop safe): decode MP3 bytes into unlocked AudioContext!
    // Unlike `new Audio().play()`, Web Audio never loses user-gesture activation across `await fetch()`.
    if (ctx && voiceBus && typeof ctx.decodeAudioData === 'function') {
      try {
        if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
          await ctx.resume().catch(() => {});
        }
        if (seq !== voiceRequestSeq || disposed || muted || !voiceEnabled) return false;
        const decoded = await new Promise((resolve, reject) => {
          const copy = entry.bytes.slice(0);
          const maybePromise = ctx.decodeAudioData(copy, resolve, reject);
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(resolve, reject);
          }
        });
        if (!decoded || seq !== voiceRequestSeq || disposed || muted || !voiceEnabled || !ctx) return false;
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        src.connect(voiceBus);
        currentVoiceSource = src;
        duckMusicForVoice(true);
        src.onended = () => {
          if (currentVoiceSource === src) currentVoiceSource = null;
          duckMusicForVoice(false);
        };
        src.start(0);
        return true;
      } catch (_) {
        // Fall through to reusable HTMLAudioElement fallback
      }
    }

    if (!entry.blobUrl || typeof Audio === 'undefined') return false;
    
    if (seq !== voiceRequestSeq || disposed || muted || !voiceEnabled) return false;
    
    try {
      if (!reusableHtmlVoice) {
        reusableHtmlVoice = new Audio();
        reusableHtmlVoice.setAttribute?.('playsinline', 'true');
        reusableHtmlVoice.setAttribute?.('webkit-playsinline', 'true');
      }
      const el = reusableHtmlVoice;
      el.src = entry.blobUrl;
      el.preload = 'auto';
      el.volume = 1.0;
      currentVoiceAudio = el;
      duckMusicForVoice(true);
      el.onended = () => {
        if (currentVoiceAudio === el) currentVoiceAudio = null;
        duckMusicForVoice(false);
      };
      el.onerror = () => {
        if (currentVoiceAudio === el) currentVoiceAudio = null;
        duckMusicForVoice(false);
      };
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (currentVoiceAudio === el) currentVoiceAudio = null;
          duckMusicForVoice(false);
        });
      }
      return true;
    } catch (_) {
      duckMusicForVoice(false);
      return false;
    }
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
    performanceNodes = null;
    ambienceNodes = null;

    if (ctx) {
      const closingCtx = ctx;
      ctx = null;
      try {
        closingCtx.onstatechange = null;
        if (typeof closingCtx.close === 'function' && closingCtx.state !== 'closed') {
          const p = closingCtx.close();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch (_) {}
    }
  }

  // Keep voice audio cleanly cleaned up inside dispose()
  function disposeAll() {
    stopVoice();
    for (const entry of voiceCache.values()) {
      try { if (entry?.blobUrl) URL.revokeObjectURL(entry.blobUrl); } catch (_) {}
    }
    voiceCache.clear();
    dispose();
  }

  return {
    unlock,
    setMuted: (m) => { if (m) stopVoice(); return setMuted(m); },
    isMuted,
    toggleMute: () => { const next = toggleMute(); if (next) stopVoice(); return next; },
    setVoiceEnabled,
    isVoiceEnabled,
    prefetchNpcLines,
    speakNpcLine,
    stopVoice,
    setPerformanceMix,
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
    playGuitarStinger,
    playRewind,
    dispose: disposeAll
  };
}
