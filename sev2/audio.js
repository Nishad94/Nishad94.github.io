// nishad://multiverse — SEV-2 "Midnight Clearinghouse" soundscape.
// 100% original, procedurally synthesized with the Web Audio API. Zero audio assets.
// Warm analog sub pulse x midnight lounge x clearinghouse vault: calm, focused, never fatiguing.

export const GAIN_LEVELS = Object.freeze({
  master: 0.9,
  music: 0.5,
  ambience: 0.36,
  sfx: 0.8,
  voice: 1.0
});

const MUTE_KEY = 'nishad_sev2_muted';
const VOICE_KEY = 'nishad_sev2_voice_enabled';
const TTS_URL_KEY = 'nishad_sev2_tts_url';
const TTS_ENDPOINT_DEFAULT = 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/tts';

// ~94 BPM, six beats per bar => ~3.83s bar. Twelve eighth-note steps per bar.
const BPM = 94;
const BEAT = 60 / BPM;
const STEP = BEAT / 2;
const STEPS_PER_BAR = 12;
const BAR = STEP * STEPS_PER_BAR;
const LOOKAHEAD = 0.7;
const TICK_MS = 120;

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a, b) => a + Math.random() * (b - a);

// Cm9 -> Abmaj7#11 -> Fm9 -> Gsus4
const MINOR_PROG = [
  { name: 'Cm9', root: 36, pad: [58, 62, 63, 67], arp: [60, 63, 67, 70, 74] },
  { name: 'Abmaj7#11', root: 32, pad: [60, 63, 67, 74], arp: [56, 60, 63, 67, 74] },
  { name: 'Fm9', root: 29, pad: [56, 60, 63, 67], arp: [56, 60, 63, 67, 72] },
  { name: 'Gsus4', root: 31, pad: [60, 62, 65, 67], arp: [62, 65, 67, 72, 74] }
];

// Penthouse: the same night, resolved into warm major light.
const MAJOR_PROG = [
  { name: 'Cmaj9', root: 36, pad: [59, 62, 64, 67], arp: [60, 64, 67, 71, 74] },
  { name: 'Fmaj9', root: 29, pad: [57, 60, 64, 67], arp: [57, 60, 64, 67, 72] },
  { name: 'Abmaj7#11', root: 32, pad: [60, 63, 67, 74], arp: [56, 60, 63, 67, 74] },
  { name: 'Gadd9', root: 31, pad: [59, 62, 67, 69], arp: [62, 67, 69, 71, 74] }
];

const WINGS = [
  { name: 'Lobby', mode: 'minor', bass: 'slow', arp: 'sparse', perc: 0, rain: 0.55, hum: 0, shimmer: 0, pad: 0.9, padCut: 850, bassGain: 0.85, tension: 0, bright: 0.9 },
  { name: 'Vault', mode: 'minor', bass: 'heart', arp: 'low', perc: 0, rain: 0.32, hum: 0.85, shimmer: 0, pad: 0.75, padCut: 560, bassGain: 1, tension: 0.3, bright: 0.6 },
  { name: 'Trading Pit', mode: 'minor', bass: 'seq', arp: 'mid', perc: 1, rain: 0.2, hum: 0.3, shimmer: 0, pad: 0.7, padCut: 950, bassGain: 0.9, tension: 0.6, bright: 1 },
  { name: 'Global Spire', mode: 'minor', bass: 'slow', arp: 'crystal', perc: 0.45, rain: 0.38, hum: 0.12, shimmer: 1, pad: 0.8, padCut: 1500, bassGain: 0.8, tension: 0.75, bright: 1.4 },
  { name: 'Penthouse', mode: 'major', bass: 'warm', arp: 'warm', perc: 0.3, rain: 0.28, hum: 0, shimmer: 0.55, pad: 1, padCut: 1250, bassGain: 0.8, tension: 0, bright: 1.1 }
];
export const WING_NAMES = Object.freeze(WINGS.map((w) => w.name));

// [step, chord-tone index, octave offset, velocity]
const ARP_STYLES = {
  sparse: [[0, 2, 0, 0.5], [4, 3, 0, 0.38], [8, 4, 0, 0.42]],
  low: [[1, 0, 0, 0.4], [5, 1, 0, 0.34], [9, 2, 0, 0.36]],
  mid: [[0, 2, 0, 0.5], [2, 3, 0, 0.4], [3, 4, 0, 0.45], [5, 2, 0, 0.38], [6, 3, 0, 0.45], [8, 4, 0, 0.4], [9, 1, 0, 0.38], [11, 3, 0, 0.42]],
  crystal: [[0, 0, 12, 0.4], [1, 2, 12, 0.26], [2, 4, 12, 0.32], [3, 3, 12, 0.26], [4, 1, 12, 0.3], [5, 2, 12, 0.24], [6, 4, 12, 0.38], [7, 3, 12, 0.24], [8, 2, 12, 0.3], [9, 4, 12, 0.26], [10, 3, 12, 0.3], [11, 1, 12, 0.24]],
  warm: [[0, 2, 0, 0.5], [3, 3, 0, 0.4], [5, 4, 0, 0.42], [8, 3, 0, 0.38], [10, 2, 0, 0.34]]
};

const SEQ_PATTERN = [[0, 1], [12, 0.42], [0, 0.6], [7, 0.5], [0, 0.85], [12, 0.42], [0, 0.9], [12, 0.4], [0, 0.6], [7, 0.5], [7, 0.55], [12, 0.5]];

function bassHits(style, s) {
  switch (style) {
    case 'slow':
      if (s === 0) return [{ n: 0, d: 5.2, v: 0.95, c: 420 }];
      if (s === 6) return [{ n: 0, d: 3.6, v: 0.6, c: 360 }];
      return null;
    case 'heart':
      if (s === 0) return [{ n: 0, d: 2.6, v: 1, c: 300 }];
      if (s === 2) return [{ n: 0, d: 1.6, v: 0.55, c: 280 }];
      if (s === 6) return [{ n: 0, d: 2.6, v: 0.8, c: 290 }];
      if (s === 8) return [{ n: 0, d: 1.6, v: 0.45, c: 270 }];
      return null;
    case 'seq': {
      const [n, v] = SEQ_PATTERN[s];
      return [{ n, d: 1.4, v: v * 0.9, c: 520 + (s % 6 === 0 ? 220 : 0) }];
    }
    case 'warm':
      if (s === 0) return [{ n: 0, d: 5.4, v: 0.85, c: 400 }];
      if (s === 6) return [{ n: 7, d: 4, v: 0.5, c: 380 }];
      return null;
    default:
      return null;
  }
}

function getStorage() {
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}
function readStore(key) {
  try { const s = getStorage(); return s ? s.getItem(key) : null; } catch (_) { return null; }
}
function writeStore(key, value) {
  try { const s = getStorage(); if (s) s.setItem(key, value); } catch (_) { /* storage unavailable */ }
}

function normalizeSpeechText(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= 210) return clean;
  const slice = clean.slice(0, 210);
  const end = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
  return end >= 60 ? slice.slice(0, end + 1).trim() : slice.trim();
}

export function createSoundEngine() {
  let ctx = null;
  let masterGain = null;
  let musicDuck = null;
  let musicBus = null;
  let ambienceBus = null;
  let sfxBus = null;
  let voiceBus = null;
  let reverbIn = null;
  let reverbOut = null;
  let padBus = null;
  let arpBus = null;
  let dryBus = null;
  let whiteBuf = null;
  let pinkBuf = null;
  let rainGain = null;
  let patterGain = null;
  let humGain = null;
  let shimmerLevel = null;

  let disposed = false;
  let muted = readStore(MUTE_KEY) === '1';
  let wing = 0;
  let timer = null;
  let suspendTimer = null;
  let nextStepTime = 0;
  let stepIdx = 0;
  let barChord = null;
  let lastStepAt = 0;
  let visHandler = null;
  const live = new Set();

  let voiceEnabled = readStore(VOICE_KEY) !== '0';
  const voiceCache = new Map();
  const voiceInFlight = new Map();
  const voiceAborts = new Set();
  const decodedOrder = [];
  let currentVoiceSource = null;
  let voiceSeq = 0;

  const debug = (name, err) => {
    if (globalThis.__SEV2_AUDIO_DEBUG__) console.warn('[sev2 audio]', name, err);
  };
  const ready = () => Boolean(ctx) && !disposed && !muted && ctx.state !== 'closed';
  const now = () => ctx.currentTime + 0.01;

  // ---------- primitives ----------
  function track(node) {
    live.add(node);
    node.onended = () => {
      live.delete(node);
      try { node.disconnect(); } catch (_) { /* already gone */ }
    };
    return node;
  }

  function env(param, t, peak, attack, hold, release) {
    const p = Math.max(peak, 0.0002);
    const a = Math.max(attack, 0.002);
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(p, t + a);
    const h = t + Math.max(hold, a + 0.002);
    if (h > t + a + 0.0005) param.setValueAtTime(p, h);
    param.exponentialRampToValueAtTime(0.0001, h + Math.max(release, 0.02));
  }

  function route(node, pan, dest) {
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      p.connect(dest);
    } else {
      node.connect(dest);
    }
  }

  function gainNode(v) {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }
  function biquad(type, f, q) {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    if (q !== undefined) b.Q.value = q;
    return b;
  }

  function tone(t, dur, o = {}) {
    const { type = 'sine', f0 = 440, f1 = 0, peak = 0.1, attack = 0.004, hold = 0, dest = sfxBus, lp = 0, detune = 0, pan = 0 } = o;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    if (detune) osc.detune.value = detune;
    const g = ctx.createGain();
    env(g.gain, t, peak, attack, hold, dur - Math.max(hold, attack));
    osc.connect(g);
    let out = g;
    if (lp) {
      const f = biquad('lowpass', lp, 0.7);
      g.connect(f);
      out = f;
    }
    route(out, pan, dest);
    osc.start(t);
    osc.stop(t + dur + 0.08);
    track(osc);
    return osc;
  }

  function noiseBurst(t, dur, o = {}) {
    const { filter = 'bandpass', f0 = 1000, f1 = 0, q = 1, peak = 0.1, attack = 0.004, dest = sfxBus, buffer = whiteBuf, pan = 0 } = o;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const flt = biquad(filter, f0, q);
    flt.frequency.setValueAtTime(f0, t);
    if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    env(g.gain, t, peak, attack, 0, dur - attack);
    src.connect(flt);
    flt.connect(g);
    route(g, pan, dest);
    src.start(t, Math.random() * Math.max(0.1, buffer.duration - 0.2));
    src.stop(t + dur + 0.05);
    track(src);
  }

  // Rhodes/glass-marimba tine: FM carrier + decaying index + brief glass partial.
  function tine(t, midi, vel, o = {}) {
    const { dest = arpBus, dur = 1.5, bright = 1, pan = rand(-0.35, 0.35) } = o;
    const f = mtof(midi);
    const out = gainNode(1);
    route(out, pan, dest);
    const car = ctx.createOscillator();
    car.frequency.value = f;
    const cg = ctx.createGain();
    env(cg.gain, t, 0.15 * vel, 0.004, 0, dur);
    const mod = ctx.createOscillator();
    mod.frequency.value = f;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.6 * bright, t);
    mg.gain.exponentialRampToValueAtTime(Math.max(f * 0.05, 0.01), t + dur * 0.45);
    mod.connect(mg);
    mg.connect(car.frequency);
    car.connect(cg);
    cg.connect(out);
    const gl = ctx.createOscillator();
    gl.frequency.value = f * 3.99;
    const gg = ctx.createGain();
    env(gg.gain, t, 0.05 * vel * bright, 0.002, 0, 0.28);
    gl.connect(gg);
    gg.connect(out);
    for (const o2 of [car, mod, gl]) {
      o2.start(t);
      o2.stop(t + dur + 0.1);
      track(o2);
    }
  }

  function duckMusicSfx(level, hold) {
    if (!musicDuck) return;
    const t = ctx.currentTime;
    musicDuck.gain.cancelScheduledValues(t);
    musicDuck.gain.setTargetAtTime(level, t, 0.08);
    musicDuck.gain.setTargetAtTime(1, t + hold, 0.7);
  }

  // ---------- buffers ----------
  function makeNoiseBuffers() {
    const sr = ctx.sampleRate;
    whiteBuf = ctx.createBuffer(1, Math.floor(sr * 2), sr);
    const w = whiteBuf.getChannelData(0);
    for (let i = 0; i < w.length; i += 1) w[i] = Math.random() * 2 - 1;
    pinkBuf = ctx.createBuffer(1, Math.floor(sr * 6), sr);
    const p = pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < p.length; i += 1) {
      const x = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + x * 0.0555179;
      b1 = 0.99332 * b1 + x * 0.0750759;
      b2 = 0.969 * b2 + x * 0.153852;
      b3 = 0.8665 * b3 + x * 0.3104856;
      b4 = 0.55 * b4 + x * 0.5329522;
      b5 = -0.7616 * b5 - x * 0.016898;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
      b6 = x * 0.115926;
    }
  }

  function makeImpulse(seconds = 2.6) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c += 1) {
      const d = buf.getChannelData(c);
      let y = 0;
      for (let i = 0; i < len; i += 1) {
        const k = i / len;
        y += ((Math.random() * 2 - 1) - y) * (0.9 - 0.78 * k);
        d[i] = y * Math.pow(1 - k, 2.6);
      }
    }
    return buf;
  }

  // ---------- graph ----------
  function buildGraph() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    makeNoiseBuffers();

    masterGain = gainNode(muted ? 0 : GAIN_LEVELS.master);
    const softTop = biquad('highshelf', 6500);
    softTop.gain.value = -3.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    masterGain.connect(softTop);
    softTop.connect(comp);
    comp.connect(ctx.destination);

    musicDuck = gainNode(1);
    musicDuck.connect(masterGain);
    musicBus = gainNode(GAIN_LEVELS.music);
    musicBus.connect(musicDuck);
    ambienceBus = gainNode(GAIN_LEVELS.ambience);
    ambienceBus.connect(masterGain);
    sfxBus = gainNode(GAIN_LEVELS.sfx);
    sfxBus.connect(masterGain);
    voiceBus = gainNode(GAIN_LEVELS.voice);
    voiceBus.connect(masterGain);

    reverbIn = gainNode(1);
    const conv = ctx.createConvolver();
    conv.buffer = makeImpulse(2.6);
    reverbOut = gainNode(0.55);
    reverbIn.connect(conv);
    conv.connect(reverbOut);
    reverbOut.connect(masterGain);

    dryBus = gainNode(1);
    dryBus.connect(musicBus);
    padBus = gainNode(1);
    padBus.connect(musicBus);
    padBus.connect(gainNode(0.17)).connect(reverbIn);
    arpBus = gainNode(1);
    arpBus.connect(musicBus);
    arpBus.connect(gainNode(0.2)).connect(reverbIn);
    const dly = ctx.createDelay(1.5);
    dly.delayTime.value = STEP * 1.5;
    const dlyLp = biquad('lowpass', 2600, 0.5);
    const dlyFb = gainNode(0.36);
    arpBus.connect(gainNode(0.33)).connect(dly);
    dly.connect(dlyLp);
    dlyLp.connect(dlyFb);
    dlyFb.connect(dly);
    dlyLp.connect(musicBus);
    sfxBus.connect(gainNode(0.22)).connect(reverbIn);

    buildLayers();
    applyWingLayers(0.05);
    return true;
  }

  function loopNoise(buffer) {
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.start(0, Math.random() * (buffer.duration - 0.5));
    track(s);
    return s;
  }
  function lfo(freq, depth, target) {
    const o = ctx.createOscillator();
    o.frequency.value = freq;
    const d = gainNode(depth);
    o.connect(d);
    d.connect(target);
    o.start(0);
    track(o);
  }

  // Continuous layers: window rain, vault hum, crystalline shimmer.
  function buildLayers() {
    const gust = gainNode(0.8);
    lfo(0.06, 0.2, gust.gain);
    rainGain = gainNode(0);
    loopNoise(pinkBuf).connect(biquad('highpass', 220, 0.5)).connect(biquad('lowpass', 1900, 0.5)).connect(rainGain);
    rainGain.connect(gust);
    gust.connect(ambienceBus);
    patterGain = gainNode(0);
    loopNoise(pinkBuf).connect(biquad('bandpass', 3400, 0.7)).connect(patterGain);
    patterGain.connect(ambienceBus);

    humGain = gainNode(0);
    for (const [type, f] of [['sine', 65.41], ['sine', 65.93], ['triangle', 98]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = gainNode(type === 'triangle' ? 0.35 : 0.8);
      o.connect(g);
      g.connect(humGain);
      o.start(0);
      track(o);
    }
    const air = gainNode(0.5);
    loopNoise(pinkBuf).connect(biquad('lowpass', 140, 0.7)).connect(air);
    air.connect(humGain);
    const humSway = gainNode(0.85);
    lfo(0.22, 0.15, humSway.gain);
    humGain.connect(humSway);
    humSway.connect(ambienceBus);

    shimmerLevel = gainNode(0);
    const trem = gainNode(0.6);
    lfo(0.13, 0.3, trem.gain);
    for (const f of [1046.5, 1568, 2093, 2349.3]) {
      for (const dt of [-3, 3]) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        o.detune.value = dt;
        const g = gainNode(0.25);
        o.connect(g);
        g.connect(shimmerLevel);
        o.start(0);
        track(o);
      }
    }
    shimmerLevel.connect(trem);
    trem.connect(padBus);
  }

  function applyWingLayers(tc = 1.4) {
    if (!ctx) return;
    const w = WINGS[wing];
    const t = ctx.currentTime;
    rainGain.gain.setTargetAtTime(w.rain * 0.32, t, tc);
    patterGain.gain.setTargetAtTime(w.rain * 0.1, t, tc);
    humGain.gain.setTargetAtTime(w.hum * 0.2, t, tc);
    shimmerLevel.gain.setTargetAtTime(w.shimmer * 0.03, t, tc);
  }

  // ---------- music voices ----------
  function padVoice(t, chord, w) {
    const dur = BAR + 1.6;
    const lp = biquad('lowpass', w.padCut, 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(w.pad * 0.03, t + 1.1);
    g.gain.setValueAtTime(w.pad * 0.03, t + BAR - 0.2);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    lp.connect(g);
    g.connect(padBus);
    for (const m of chord.pad) {
      for (const dt of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = dt;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.1);
        track(o);
      }
    }
  }

  function moogNote(t, midi, dur, vel, cut) {
    const f = mtof(midi);
    const peak = cut * 2.4;
    const lp1 = biquad('lowpass', cut, 5.5);
    lp1.frequency.setValueAtTime(cut * 0.6, t);
    lp1.frequency.exponentialRampToValueAtTime(peak, t + 0.04);
    lp1.frequency.exponentialRampToValueAtTime(cut, t + 0.04 + dur * 0.55);
    const lp2 = biquad('lowpass', Math.min(3000, peak * 1.2), 0.8);
    const amp = ctx.createGain();
    env(amp.gain, t, 0.3 * vel, 0.014, Math.max(dur * 0.7, 0.05), Math.max(0.12, dur * 0.3 + 0.12));
    const mix = gainNode(1);
    const defs = [['sawtooth', f, 0.5], ['square', f * 1.004, 0.3]];
    const oscs = defs.map(([type, fr, lv]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = fr;
      const g = gainNode(lv);
      o.connect(g);
      g.connect(mix);
      return o;
    });
    const sub = ctx.createOscillator();
    sub.frequency.value = f;
    mix.connect(lp1);
    lp1.connect(lp2);
    lp2.connect(amp);
    sub.connect(amp);
    amp.connect(dryBus);
    for (const o of [...oscs, sub]) {
      o.start(t);
      o.stop(t + dur + 0.35);
      track(o);
    }
  }

  function kick(t, v) {
    tone(t, 0.32, { f0: 118, f1: 46, peak: 0.42 * v, dest: dryBus });
    noiseBurst(t, 0.02, { filter: 'lowpass', f0: 900, peak: 0.06 * v, dest: dryBus });
  }
  function hat(t, v, open) {
    noiseBurst(t, open ? 0.14 : 0.04, { filter: 'bandpass', f0: 8000, q: 0.5, peak: 0.03 * v, attack: 0.002, dest: dryBus, pan: rand(-0.3, 0.3) });
  }
  function percStep(t, s, w) {
    if (!w.perc) return;
    if (w.bass === 'seq') {
      if (s === 0 || s === 6) kick(t, 0.9 * w.perc);
      if (s % 2 === 1) hat(t, s === 3 || s === 9 ? 0.8 : 0.5, s === 11);
    } else if (s === 3 || s === 9) {
      hat(t, 0.6 * w.perc, false);
    }
  }
  function swell(t, w) {
    noiseBurst(t, BAR, { filter: 'bandpass', f0: 300, f1: 2600, q: 1.2, peak: w.tension * 0.05, attack: BAR * 0.8, dest: padBus, buffer: pinkBuf });
  }

  function scheduleStep(t, idx) {
    const s = idx % STEPS_PER_BAR;
    const bar = Math.floor(idx / STEPS_PER_BAR);
    const w = WINGS[wing];
    if (s === 0) {
      const prog = w.mode === 'major' ? MAJOR_PROG : MINOR_PROG;
      barChord = prog[bar % prog.length];
      padVoice(t, barChord, w);
      if (w.tension >= 0.5 && bar % 4 === 3) swell(t, w);
    }
    if (!barChord) return;
    const hits = bassHits(w.bass, s);
    if (hits) for (const h of hits) moogNote(t, barChord.root + h.n, h.d * STEP, h.v * w.bassGain, h.c);
    for (const a of ARP_STYLES[w.arp]) {
      if (a[0] !== s) continue;
      const m = Math.min(100, barChord.arp[a[1]] + a[2]);
      tine(t + rand(-0.007, 0.007), m, a[3] * rand(0.9, 1.1), { dur: w.arp === 'crystal' ? 2.2 : 1.6, bright: w.bright * (a[2] ? 1.1 : 1) });
    }
    percStep(t, s, w);
  }

  function rainDrop(t, level) {
    noiseBurst(t, 0.03, { filter: 'bandpass', f0: rand(2200, 5400), q: 5, peak: rand(0.02, 0.05) * level * 1.6, dest: ambienceBus, pan: rand(-0.6, 0.6) });
  }

  function tick() {
    if (!ctx || disposed || muted) return;
    try {
      const t0 = ctx.currentTime;
      if (nextStepTime < t0 - 0.25) {
        nextStepTime = t0 + 0.05;
        stepIdx = Math.ceil(stepIdx / STEPS_PER_BAR) * STEPS_PER_BAR;
      }
      while (nextStepTime < t0 + LOOKAHEAD) {
        scheduleStep(nextStepTime, stepIdx);
        nextStepTime += STEP;
        stepIdx += 1;
      }
      const rain = WINGS[wing].rain;
      if (Math.random() < Math.min(0.9, rain * 1.1)) rainDrop(t0 + 0.05 + Math.random() * 0.1, rain);
    } catch (err) {
      debug('tick', err);
    }
  }

  function startScheduler() {
    if (!ctx || disposed || timer) return;
    nextStepTime = ctx.currentTime + 0.12;
    stepIdx = Math.ceil(stepIdx / STEPS_PER_BAR) * STEPS_PER_BAR;
    barChord = null;
    timer = setInterval(tick, TICK_MS);
    tick();
  }
  function stopScheduler() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  // ---------- SFX ----------
  const sfx = (name, fn) => (...args) => {
    if (!ready()) return false;
    try { fn(...args); return true; } catch (err) { debug(name, err); return false; }
  };

  function emeraldBloom(t, notes, o = {}) {
    const { gain = 1, tail = 2.6, strum = 0.05 } = o;
    notes.forEach((m, i) => {
      const tt = t + i * strum;
      const pan = i % 2 ? 0.25 : -0.25;
      tone(tt, tail, { f0: mtof(m), peak: 0.11 * gain, attack: 0.03, hold: 0.35, pan });
      tone(tt, tail * 0.8, { type: 'triangle', f0: mtof(m), peak: 0.05 * gain, attack: 0.05, hold: 0.3, lp: 2600, detune: 4 });
    });
    for (let k = 0; k < 4; k += 1) {
      tine(t + 0.12 + k * 0.07, Math.min(100, notes[k % notes.length] + 24), 0.6 * gain, { dest: sfxBus, dur: 1.8, bright: 1.3 });
    }
    noiseBurst(t, 1.2, { filter: 'bandpass', f0: 500, f1: 5200, q: 1.4, peak: 0.04 * gain, attack: 0.5, buffer: pinkBuf });
  }

  function subLock(t, s = 1) {
    tone(t, 1.1, { f0: 68, f1: 34, peak: 0.55 * s });
    tone(t, 0.6, { f0: 136, f1: 60, peak: 0.15 * s });
    noiseBurst(t, 0.12, { filter: 'lowpass', f0: 160, peak: 0.3 * s, attack: 0.003 });
    for (const [f, p] of [[220, 0.06], [347, 0.045], [592, 0.03]]) tone(t, 0.5, { f0: f, peak: p * s, attack: 0.002, lp: 1800 });
  }
  function hiss(t, dur, pan = 0, peak = 0.09) {
    noiseBurst(t, dur, { f0: 7000, f1: 2800, q: 0.8, peak, attack: 0.025, pan });
    noiseBurst(t, dur, { filter: 'lowpass', f0: 1600, q: 0.5, peak: peak * 0.5, attack: 0.03, pan });
  }
  function piston(t, pan) {
    tone(t, 0.2, { f0: 170, f1: 70, peak: 0.2, pan });
    noiseBurst(t, 0.05, { f0: 900, q: 2, peak: 0.14, pan });
  }
  function laserPowerDown(t, dur) {
    tone(t, dur, { f0: 1760, f1: 110, peak: 0.1, attack: 0.05, hold: dur * 0.3 });
    tone(t, dur, { type: 'sawtooth', f0: 1320, f1: 82, peak: 0.06, attack: 0.05, hold: dur * 0.3, lp: 2400, detune: 6 });
    noiseBurst(t, dur, { f0: 5000, f1: 300, q: 2, peak: 0.06, attack: 0.1 });
    tone(t + dur, 0.3, { f0: 90, f1: 50, peak: 0.3 });
  }
  function metalClick(t, vel, pan) {
    noiseBurst(t, 0.05, { f0: 1900, q: 6, peak: 0.16 * vel, attack: 0.002, pan });
    const base = rand(600, 650);
    [[1, 0.09, 0.15], [2.76, 0.05, 0.09], [5.4, 0.03, 0.05]].forEach(([r, p, d]) => tone(t, d, { f0: base * r, peak: p * vel, attack: 0.001, pan }));
    tone(t, 0.08, { f0: 150, f1: 90, peak: 0.12 * vel });
  }
  function wheelRatchet(t, clicks, span) {
    noiseBurst(t, span, { filter: 'lowpass', f0: 380, f1: 760, q: 3, peak: 0.05, attack: 0.1 });
    for (let i = 0; i < clicks; i += 1) {
      const x = clicks > 1 ? i / (clicks - 1) : 0;
      const pos = x + (0.55 * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);
      metalClick(t + span * pos, 0.6 + 0.4 * (i % 2), (i % 2 ? 0.3 : -0.3));
    }
  }

  const gateUnlock = sfx('gateUnlock', (style) => {
    const t = now();
    duckMusicSfx(0.5, 3.4);
    switch (style) {
      case 'vault_wheel':
        wheelRatchet(t, 9, 1.5);
        hiss(t + 1.55, 0.8);
        subLock(t + 1.6);
        tone(t + 1.7, 3, { f0: mtof(36), peak: 0.14, attack: 0.3, hold: 1.2 });
        emeraldBloom(t + 1.75, [48, 55, 60, 64, 67, 71]);
        break;
      case 'twin_airlock':
        piston(t, -0.6);
        piston(t + 0.12, 0.6);
        hiss(t + 0.05, 0.7, -0.5);
        hiss(t + 0.17, 0.7, 0.5);
        noiseBurst(t + 0.35, 0.9, { filter: 'lowpass', f0: 2400, f1: 600, q: 0.7, peak: 0.07, attack: 0.1 });
        subLock(t + 0.95);
        emeraldBloom(t + 1.05, [53, 60, 64, 67, 72], { gain: 0.8, tail: 2 });
        emeraldBloom(t + 1.55, [60, 64, 67, 71, 74, 79]);
        break;
      case 'executive_glass':
        [79, 81, 83, 86, 88, 91, 93, 95].forEach((m, k) => tine(t + k * 0.06, m, 0.35, { dest: sfxBus, dur: 1.6, bright: 1.4 }));
        [0, 0.18, 0.3].forEach((d) => {
          noiseBurst(t + d, 0.02, { f0: 2400, q: 3, peak: 0.07 });
          tone(t + d, 0.03, { f0: 1400, f1: 900, peak: 0.04 });
        });
        noiseBurst(t, 0.8, { f0: 2000, f1: 700, q: 1.2, peak: 0.05, attack: 0.15 });
        subLock(t + 0.7, 0.5);
        emeraldBloom(t + 0.85, [60, 64, 67, 71, 74, 78, 81], { gain: 0.9 });
        break;
      default:
        laserPowerDown(t, 1);
        hiss(t + 0.9, 0.6);
        subLock(t + 1);
        emeraldBloom(t + 1.1, [60, 64, 67, 71, 74, 79]);
    }
  });

  const gateLocked = sfx('gateLocked', () => {
    const t = now();
    tone(t, 0.32, { f0: 78, f1: 46, peak: 0.5 });
    tone(t, 0.22, { type: 'square', f0: 116, peak: 0.09, lp: 520 });
    tone(t + 0.17, 0.16, { type: 'square', f0: 116, peak: 0.07, lp: 480 });
    noiseBurst(t, 0.03, { f0: 1400, q: 3, peak: 0.1 });
  });

  const testPass = sfx('testPass', () => {
    const t = now();
    [72, 76, 79, 83, 86, 91].forEach((m, i) => tine(t + i * 0.055, m, 0.7 + i * 0.05, { dest: sfxBus, dur: 1.2 + i * 0.1, bright: 1.4 }));
    tone(t + 0.3, 1.2, { f0: mtof(79), peak: 0.03, attack: 0.05, hold: 0.3, pan: 0.2 });
  });

  const testFail = sfx('testFail', () => {
    const t = now();
    tone(t, 0.22, { type: 'triangle', f0: 150, f1: 110, peak: 0.28, lp: 600 });
    tone(t + 0.13, 0.3, { type: 'triangle', f0: 118, f1: 82, peak: 0.26, lp: 500 });
    tone(t + 0.13, 0.3, { f0: 70, peak: 0.12 });
  });

  const chaosAlert = sfx('chaosAlert', () => {
    const t = now();
    duckMusicSfx(0.6, 1.2);
    [0, 0.26, 0.52].forEach((d, i) => {
      tone(t + d, 0.2, { type: 'square', f0: i % 2 ? 311 : 440, peak: 0.09, attack: 0.01, hold: 0.1, lp: 1600 });
      tone(t + d, 0.22, { f0: 55, peak: 0.2 });
    });
    noiseBurst(t, 0.9, { filter: 'lowpass', f0: 200, f1: 900, q: 0.8, peak: 0.05, attack: 0.5, buffer: pinkBuf });
  });

  const footstep = sfx('footstep', (surface) => {
    const wallNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (wallNow - lastStepAt < 60) return;
    lastStepAt = wallNow;
    const t = now();
    if (surface === 'steel') {
      tone(t, 0.22, { f0: 150, f1: 105, peak: 0.2 });
      tone(t, 0.3, { f0: 310, peak: 0.04, attack: 0.002 });
      tone(t, 0.3, { f0: 487, peak: 0.03, attack: 0.002 });
      noiseBurst(t, 0.08, { f0: 420, q: 5, peak: 0.1 });
    } else if (surface === 'glass') {
      tone(t, 0.25, { f0: 2300, peak: 0.025, attack: 0.002 });
      tone(t, 0.3, { f0: 3450, peak: 0.018, attack: 0.002 });
      tone(t, 0.18, { f0: 1380, peak: 0.02, attack: 0.002 });
      noiseBurst(t, 0.03, { filter: 'highpass', f0: 6000, peak: 0.03 });
    } else {
      noiseBurst(t, 0.035, { filter: 'highpass', f0: 2400, peak: 0.1, attack: 0.001 });
      noiseBurst(t, 0.05, { f0: rand(1500, 1800), q: 3, peak: 0.09, attack: 0.001 });
      tone(t, 0.09, { f0: rand(260, 290), f1: 150, peak: 0.14 });
      tone(t + 0.07, 0.07, { f0: rand(330, 350), f1: 200, peak: 0.07 });
    }
  });

  const uiClick = sfx('uiClick', () => {
    const t = now();
    tone(t, 0.05, { f0: 2100, f1: 1100, peak: 0.08 });
    noiseBurst(t, 0.015, { f0: 3000, q: 2, peak: 0.04, attack: 0.001 });
  });

  const victory = sfx('victory', () => {
    const t = now();
    duckMusicSfx(0.35, 5);
    [60, 64, 67, 71, 74, 79, 83, 86].forEach((m, i) => tine(t + i * 0.11, m, 0.7, { dest: sfxBus, dur: 1.8, bright: 1.3 }));
    tone(t + 1, 4.2, { f0: mtof(36), peak: 0.16, attack: 0.4, hold: 1.5 });
    [48, 55, 60, 64, 67].forEach((m) => tone(t + 1, 3.6, { type: 'sawtooth', f0: mtof(m), peak: 0.03, attack: 0.8, hold: 1.4, lp: 1400, detune: 5 }));
    emeraldBloom(t + 1, [60, 64, 67, 71, 74, 79], { gain: 1.1, tail: 3.2 });
    [0, 0.64].forEach((d) => kick(t + 1 + d, 0.8));
    [96, 98, 100].forEach((m, i) => tine(t + 2.2 + i * 0.12, m, 0.4, { dest: sfxBus, dur: 2, bright: 1.2 }));
  });

  // ---------- voice (Deepgram Aura-2 via Cloudflare Worker) ----------
  function getTtsEndpoint() {
    return readStore(TTS_URL_KEY) || TTS_ENDPOINT_DEFAULT;
  }

  function fetchVoiceEntry(specialistId, rawText) {
    const clean = normalizeSpeechText(rawText);
    if (!specialistId || clean.length < 2) return Promise.resolve(null);
    const key = `${specialistId}:${clean}`;
    const hit = voiceCache.get(key);
    if (hit) {
      voiceCache.delete(key);
      voiceCache.set(key, hit);
      return Promise.resolve(hit);
    }
    if (voiceInFlight.has(key)) return voiceInFlight.get(key);

    const promise = (async () => {
      await Promise.resolve();
      const controller = new AbortController();
      voiceAborts.add(controller);
      const timer2 = setTimeout(() => controller.abort(), 9000);
      try {
        const res = await fetch(getTtsEndpoint(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ specialistId, text: clean }),
          signal: controller.signal
        });
        if (!res.ok) return null;
        const type = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
        if (/json|text/i.test(type)) return null;
        const bytes = await res.arrayBuffer();
        if (disposed || !bytes || bytes.byteLength < 16) return null;
        const entry = { bytes, buffer: null };
        voiceCache.set(key, entry);
        while (voiceCache.size > 48) {
          const oldest = voiceCache.keys().next().value;
          voiceCache.delete(oldest);
        }
        return entry;
      } catch (_) {
        return null;
      } finally {
        clearTimeout(timer2);
        voiceAborts.delete(controller);
        voiceInFlight.delete(key);
      }
    })();
    voiceInFlight.set(key, promise);
    return promise;
  }

  async function decodeEntry(entry) {
    if (entry.buffer) return entry.buffer;
    const copy = entry.bytes.slice(0);
    const buffer = await new Promise((resolve, reject) => {
      const p = ctx.decodeAudioData(copy, resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
    entry.buffer = buffer;
    decodedOrder.push(entry);
    while (decodedOrder.length > 6) decodedOrder.shift().buffer = null;
    return buffer;
  }

  function duckMusicForVoice(ducking) {
    if (!ctx || !musicBus || disposed) return;
    try {
      const t = ctx.currentTime;
      const target = ducking ? 0.32 * GAIN_LEVELS.music : GAIN_LEVELS.music;
      const cur = Number.isFinite(musicBus.gain.value) ? musicBus.gain.value : GAIN_LEVELS.music;
      musicBus.gain.cancelScheduledValues(t);
      musicBus.gain.setValueAtTime(cur, t);
      musicBus.gain.linearRampToValueAtTime(target, t + (ducking ? 0.14 : 0.45));
      reverbOut.gain.cancelScheduledValues(t);
      reverbOut.gain.setValueAtTime(reverbOut.gain.value, t);
      reverbOut.gain.linearRampToValueAtTime(ducking ? 0.28 : 0.55, t + (ducking ? 0.14 : 0.45));
    } catch (err) {
      debug('duck', err);
    }
  }

  function stopVoice() {
    voiceSeq += 1;
    if (currentVoiceSource) {
      const src = currentVoiceSource;
      currentVoiceSource = null;
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch (_) { /* already stopped */ }
    }
    duckMusicForVoice(false);
  }

  function prefetchNpcLines(items) {
    if (disposed || muted || !voiceEnabled || !Array.isArray(items)) return;
    for (const item of items.slice(0, 3)) {
      if (item && item.specialistId && item.text) fetchVoiceEntry(item.specialistId, item.text);
    }
  }

  async function speakNpcLine(specialistId, text) {
    if (disposed || muted || !voiceEnabled || !ctx || !voiceBus) return false;
    const clean = normalizeSpeechText(text);
    if (!specialistId || clean.length < 2) return false;
    stopVoice();
    const seq = voiceSeq;
    const alive = () => seq === voiceSeq && !disposed && !muted && voiceEnabled && Boolean(ctx);
    const entry = await fetchVoiceEntry(specialistId, clean);
    if (!entry || !alive()) return false;
    try {
      if (ctx.state !== 'running') await ctx.resume();
      if (!alive()) return false;
      const buffer = await decodeEntry(entry);
      if (!alive()) return false;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(voiceBus);
      src.onended = () => {
        if (currentVoiceSource === src) {
          currentVoiceSource = null;
          try { src.disconnect(); } catch (_) { /* gone */ }
          duckMusicForVoice(false);
        }
      };
      currentVoiceSource = src;
      duckMusicForVoice(true);
      src.start();
      return true;
    } catch (err) {
      debug('speak', err);
      if (seq === voiceSeq) duckMusicForVoice(false);
      return false;
    }
  }

  function setVoiceEnabled(enabled) {
    voiceEnabled = Boolean(enabled);
    writeStore(VOICE_KEY, voiceEnabled ? '1' : '0');
    if (!voiceEnabled) stopVoice();
    return voiceEnabled;
  }
  const isVoiceEnabled = () => voiceEnabled;

  // ---------- lifecycle ----------
  async function unlock() {
    if (disposed) return false;
    if (!ctx && !buildGraph()) return false;
    if (!visHandler && typeof document !== 'undefined' && document.addEventListener) {
      visHandler = () => {
        if (!document.hidden && ctx && !muted && ctx.state !== 'running' && ctx.state !== 'closed') {
          ctx.resume().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', visHandler);
    }
    try { if (ctx.state !== 'running') await ctx.resume(); } catch (_) { /* needs gesture */ }
    if (disposed || !ctx) return false;
    if (!muted) startScheduler();
    return ctx.state === 'running';
  }

  function setMuted(next) {
    muted = Boolean(next);
    writeStore(MUTE_KEY, muted ? '1' : '0');
    if (muted) stopVoice();
    clearTimeout(suspendTimer);
    if (ctx && !disposed && masterGain) {
      const t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setValueAtTime(masterGain.gain.value, t);
      masterGain.gain.linearRampToValueAtTime(muted ? 0 : GAIN_LEVELS.master, t + 0.14);
      if (muted) {
        stopScheduler();
        suspendTimer = setTimeout(() => {
          if (muted && ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
        }, 450);
      } else {
        if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
        startScheduler();
      }
    }
    return muted;
  }
  const isMuted = () => muted;
  function toggleMute() {
    return setMuted(!muted);
  }

  function setWing(index) {
    const n = Math.round(Number(index));
    if (!Number.isFinite(n)) return wing;
    const prev = wing;
    wing = Math.max(0, Math.min(WINGS.length - 1, n));
    applyWingLayers();
    if (wing === 4 && prev !== 4 && ready() && ctx.state === 'running') {
      try { emeraldBloom(now() + 0.15, [60, 64, 67, 71, 74, 79], { gain: 0.55, tail: 3.4 }); } catch (err) { debug('wingBloom', err); }
    }
    return wing;
  }

  function dispose() {
    if (disposed) return;
    stopVoice();
    disposed = true;
    stopScheduler();
    clearTimeout(suspendTimer);
    for (const c of voiceAborts) {
      try { c.abort(); } catch (_) { /* ignore */ }
    }
    voiceAborts.clear();
    if (visHandler && typeof document !== 'undefined' && document.removeEventListener) {
      document.removeEventListener('visibilitychange', visHandler);
    }
    visHandler = null;
    for (const n of live) {
      try { n.onended = null; n.stop(); } catch (_) { /* never started or stopped */ }
      try { n.disconnect(); } catch (_) { /* detached */ }
    }
    live.clear();
    for (const b of [masterGain, musicDuck, musicBus, ambienceBus, sfxBus, voiceBus, reverbIn, reverbOut, padBus, arpBus, dryBus]) {
      try { if (b) b.disconnect(); } catch (_) { /* detached */ }
    }
    voiceCache.clear();
    voiceInFlight.clear();
    decodedOrder.length = 0;
    const c = ctx;
    ctx = null;
    masterGain = musicDuck = musicBus = ambienceBus = sfxBus = voiceBus = reverbIn = reverbOut = null;
    padBus = arpBus = dryBus = rainGain = patterGain = humGain = shimmerLevel = whiteBuf = pinkBuf = null;
    if (c && c.state !== 'closed') c.close().catch(() => {});
  }

  return {
    unlock,
    setMuted,
    isMuted,
    toggleMute,
    setWing,
    getWing: () => wing,
    setVoiceEnabled,
    isVoiceEnabled,
    prefetchNpcLines,
    speakNpcLine,
    stopVoice,
    playGateUnlock: gateUnlock,
    playGateLocked: gateLocked,
    playTestPass: testPass,
    playTestFail: testFail,
    playChaosAlert: chaosAlert,
    playFootstep: footstep,
    playUiClick: uiClick,
    playVictory: victory,
    dispose
  };
}

export const createAudioEngine = createSoundEngine;
export default createSoundEngine;
