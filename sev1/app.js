// Soundcheck at Monsoon Lake · Game Orchestrator, 3D Cutscenes, Deterministic Simulators, Neural Voices & Pocket Notebook
import {
  GAME_META,
  ZONES,
  MISSIONS,
  CAST,
  STATIONS,
  CUTSCENES,
  NOTEBOOK_ENTRIES,
  CODEX_CARDS,
  WILDLIFE,
  SQUAD_BOTS,
  POINTS_RULES,
  POWER_UPS,
  PLAYER_PERSONAS,
  getPersonaCompanionNote,
  evaluateAiIntuition,
  evaluateBehaviouralRubric,
  getMissionGuidance
} from './scenario.js';
import {
  createSimulatorForMission,
  replayCommandLog,
  ARCHITECTURE_OPTIONS
} from './sim.js';
import { createCampusWorld } from './world.js';
import { createSoundEngine } from './audio.js';

const SAVE_KEY = 'nishad_monsoon_lake_v1';

// Scripted in-engine 3D camera keyframes for cinematic cutscenes
const CUTSCENE_SHOTS = {
  opening_drive: [
    { position: { x: 6.2, y: 2.3, z: 23.2 }, lookAt: { x: 1.5, y: 1.2, z: 16.5 }, sound: '♪ [rain stops · warm amp hum · Mira’s 4-note guitar phrase leaks through the car radio]' },
    { position: { x: -4.5, y: 4.8, z: 14.5 }, lookAt: { x: -6.0, y: 2.0, z: -18.0 }, sound: '♪ [crest of the hill · stage lights shimmer across Monsoon Lake · radio crossfades into live mix]' },
    { position: { x: -1.5, y: 2.6, z: 12.0 }, lookAt: { x: -3.5, y: 1.4, z: 5.5 }, sound: '♪ [warm dusk breeze · lanterns swaying above bazaar rugs · Mira waves from the hillside stage]' }
  ],
  chai_cliffhanger: [
    { position: { x: 2.4, y: 2.1, z: 8.6 }, lookAt: { x: -3.2, y: 1.3, z: 5.5 }, sound: '♪ [brass kettle hisses · phone freezes on Pending · till reads Awaiting confirmation]' },
    { position: { x: 4.0, y: 2.0, z: 11.2 }, lookAt: { x: 2.2, y: 1.4, z: 7.5 }, sound: '♪ [distant guitar riff · Kabir laughs deadpan beside the banyan tree]' }
  ],
  mission1_victory: [
    { position: { x: 1.2, y: 2.0, z: 8.2 }, lookAt: { x: -3.6, y: 1.3, z: 5.8 }, sound: '♪ [two hot chai glasses clink · phone & till both show Paid (C9)]' },
    { position: { x: 15.0, y: 3.4, z: -1.5 }, lookAt: { x: 20.0, y: 1.8, z: -8.5 }, sound: '♪ [radio crackles from North Gate · Mira starts the next song]' }
  ],
  mission2_victory: [
    { position: { x: 15.5, y: 3.5, z: -2.0 }, lookAt: { x: 21.0, y: 1.6, z: -9.0 }, sound: '♪ [lantern-lit North Gate clears · scanners chime steadily on the local store]' },
    { position: { x: -12.0, y: 5.2, z: -10.0 }, lookAt: { x: 0.0, y: 2.2, z: -22.0 }, sound: '♪ [sunrise breaks over Monsoon Lake · Mira leads the team toward tomorrow’s cloud-free stage]' }
  ],
  closing_lake: [
    { position: { x: 2.2, y: 2.3, z: 9.2 }, lookAt: { x: -3.5, y: 1.3, z: 5.5 }, sound: '♪ [local till printer hums · four chais paid in cash · calm dawn water lapping]' },
    { position: { x: -14.0, y: 4.5, z: 2.0 }, lookAt: { x: -20.0, y: 1.2, z: -10.0 }, sound: '♪ [Mira plays the final warm four-note resolution across Monsoon Lake]' }
  ]
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

const saved = loadSavedState();

const MISSION_SEEDS = { m1_chai_100: 42, m2_frozen_gates: 77, m3_offline_stage: 99 };
const sims = {
  m1_chai_100: createSimulatorForMission('m1_chai_100', MISSION_SEEDS.m1_chai_100),
  m2_frozen_gates: createSimulatorForMission('m2_frozen_gates', MISSION_SEEDS.m2_frozen_gates),
  m3_offline_stage: createSimulatorForMission('m3_offline_stage', MISSION_SEEDS.m3_offline_stage)
};

// Replay persisted deterministic command logs so save/reload reproduces exact simulator state!
if (saved?.simLogs && typeof saved.simLogs === 'object') {
  for (const [mid, entries] of Object.entries(saved.simLogs)) {
    if (!sims[mid] || !Array.isArray(entries) || entries.length === 0) continue;
    try {
      sims[mid] = replayCommandLog(mid, MISSION_SEEDS[mid], entries);
    } catch (_) {}
  }
}

const game = {
  started: Boolean(saved?.started),
  missionId: MISSIONS.some(m => m.id === saved?.missionId) ? saved.missionId : 'm1_chai_100',
  completedMissions: new Set(Array.isArray(saved?.completedMissions) ? saved.completedMissions : []),
  seenCutscenes: new Set(Array.isArray(saved?.seenCutscenes) ? saved.seenCutscenes : []),
  stability: Number.isFinite(saved?.stability) ? saved.stability : 100,
  stabilityRevealed: Boolean(saved?.stabilityRevealed),
  score: Number.isFinite(saved?.score) ? saved.score : 0,
  spentPoints: Number.isFinite(saved?.spentPoints) ? saved.spentPoints : 0,
  awardedActions: new Set(Array.isArray(saved?.awardedActions) ? saved.awardedActions : []),
  powerUps: new Set(Array.isArray(saved?.powerUps) ? saved.powerUps : []),
  notebook: new Set(Array.isArray(saved?.notebook) ? saved.notebook.filter(id => NOTEBOOK_ENTRIES[id]) : []),
  discardedNotes: Array.isArray(saved?.discardedNotes) ? saved.discardedNotes.slice(0, 12) : [],
  codex: new Set(Array.isArray(saved?.codex) ? saved.codex.filter(id => CODEX_CARDS.some(c => c.id === id)) : []),
  doneActions: new Set(Array.isArray(saved?.doneActions) ? saved.doneActions : []),
  botCount: Number.isFinite(saved?.botCount) ? saved.botCount : 1,
  personaId: PLAYER_PERSONAS.some(p => p.id === saved?.personaId) ? saved.personaId : 'engineer',
  mood: saved?.mood === 'golden' ? 'golden' : 'dusk',
  familyFriendly: Boolean(saved?.familyFriendly),
  highContrast: Boolean(saved?.highContrast),
  aiHistoryByCast: {},
  commsLog: []
};

function currentMission() {
  return MISSIONS.find(m => m.id === game.missionId) || MISSIONS[0];
}

function currentSim() {
  return sims[game.missionId];
}

function availablePoints() {
  return Math.max(0, game.score - game.spentPoints);
}

function persistState() {
  try {
    const simLogs = {};
    for (const [mid, sim] of Object.entries(sims)) {
      const log = Array.isArray(sim.commandLog) ? sim.commandLog : [];
      simLogs[mid] = log.map(c => ({ command: c.command, args: c.args }));
    }
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      started: game.started,
      missionId: game.missionId,
      completedMissions: [...game.completedMissions],
      seenCutscenes: [...game.seenCutscenes],
      stability: game.stability,
      stabilityRevealed: game.stabilityRevealed,
      score: game.score,
      spentPoints: game.spentPoints,
      awardedActions: [...game.awardedActions],
      powerUps: [...game.powerUps],
      notebook: [...game.notebook],
      discardedNotes: game.discardedNotes,
      codex: [...game.codex],
      doneActions: [...game.doneActions],
      botCount: game.botCount,
      personaId: game.personaId,
      mood: game.mood,
      familyFriendly: game.familyFriendly,
      highContrast: game.highContrast,
      simLogs
    }));
  } catch (_) {}
}

// Audio + Neural Human Voices Engine
const audio = createSoundEngine();

// DOM
const viewport = document.getElementById('viewport');
const labelLayer = document.getElementById('label-layer');
const feedbackVignette = document.getElementById('feedback-vignette');
const cutsceneOverlay = document.getElementById('cutscene-overlay');
const csTime = document.getElementById('cs-time');
const csLoc = document.getElementById('cs-loc');
const csSoundCaption = document.getElementById('cs-sound-caption');
const csSpeaker = document.getElementById('cs-speaker');
const csText = document.getElementById('cs-text');
const csActions = document.getElementById('cs-actions');
const csPersona = document.getElementById('cs-persona');
const csSkip = document.getElementById('cs-skip');
const presenceBadge = document.getElementById('presence-badge');
const missionBanner = document.getElementById('mission-banner');
const mbEyebrow = document.getElementById('mb-eyebrow');
const mbTitle = document.getElementById('mb-title');
const mbSub = document.getElementById('mb-sub');
const hudTop = document.getElementById('hud-top');
const missionBadge = document.getElementById('mission-badge');
const zoneIndicator = document.getElementById('zone-indicator');
const objectiveText = document.getElementById('objective-text');
const kpiStability = document.getElementById('kpi-stability');
const stabFill = document.getElementById('stab-fill');
const statStability = document.getElementById('stat-stability');
const kpiScoreBtn = document.getElementById('kpi-score-btn');
const statScore = document.getElementById('stat-score');
const kpiNotebookBtn = document.getElementById('kpi-notebook-btn');
const statClues = document.getElementById('stat-clues');
const btnOpenCodex = document.getElementById('btn-open-codex');
const statCodex = document.getElementById('stat-codex');
const btnToggleAudio = document.getElementById('btn-toggle-audio');
const btnOpenMenu = document.getElementById('btn-open-menu');
const radioWhisper = document.getElementById('radio-whisper');
const radioWhisperText = document.getElementById('radio-whisper-text');
const pointsPop = document.getElementById('points-pop');
const toastBanner = document.getElementById('toast-banner');
const actionBtn = document.getElementById('action-btn');
const actionLabel = document.getElementById('action-label');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalSheet = document.getElementById('modal-sheet');

if (game.highContrast) document.body.classList.add('high-contrast');

let vignetteTimer = null;
function triggerFeedback(kind) {
  feedbackVignette.className = 'feedback-vignette ' + (
    kind === 'damage' ? 'hit-damage' : kind === 'heal' ? 'hit-heal' : 'hit-positive'
  );
  clearTimeout(vignetteTimer);
  vignetteTimer = setTimeout(() => { feedbackVignette.className = 'feedback-vignette'; }, kind === 'damage' ? 520 : 380);
  if (kind === 'damage') {
    viewport.classList.remove('shake');
    void viewport.offsetWidth;
    viewport.classList.add('shake');
    setTimeout(() => viewport.classList.remove('shake'), 420);
  }
}

let bannerTimer = null;
function showMissionBanner(eyebrow, title, sub) {
  mbEyebrow.textContent = eyebrow;
  mbTitle.textContent = title;
  mbSub.textContent = sub;
  missionBanner.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { missionBanner.hidden = true; }, 4500);
}

let toastTimer = null;
function showToast(message) {
  toastBanner.textContent = message;
  toastBanner.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBanner.hidden = true; }, 4400);
}

let pointsTimer = null;
function showPointsPop(text, negative = false) {
  pointsPop.textContent = text;
  pointsPop.className = 'points-pop' + (negative ? ' negative' : '');
  pointsPop.hidden = false;
  clearTimeout(pointsTimer);
  pointsTimer = setTimeout(() => { pointsPop.hidden = true; }, 3400);
}

let radioTimer = null;
function pushComms(text) {
  game.commsLog.unshift(text);
  if (game.commsLog.length > 16) game.commsLog.length = 16;
  if (game.started && modalBackdrop.hidden && cutsceneOverlay.hidden) {
    radioWhisperText.textContent = text;
    radioWhisper.hidden = false;
    clearTimeout(radioTimer);
    radioTimer = setTimeout(() => { radioWhisper.hidden = true; }, 6800);
  }
}

function awardPoints(actionKey, amount, reason) {
  if (!amount || amount <= 0) return 0;
  if (actionKey && game.awardedActions.has(actionKey)) return 0;
  if (actionKey) game.awardedActions.add(actionKey);
  game.score += amount;
  audio.playPoints(amount);
  triggerFeedback('positive');
  showPointsPop(`+${amount} INTUITION · ${reason}`);
  updateHud();
  persistState();
  return amount;
}

const world = createCampusWorld({
  container: viewport,
  labelLayer,
  specialists: CAST,
  stations: STATIONS,
  wildlife: WILDLIFE,
  squadBots: SQUAD_BOTS,
  onInteract: handleInteract,
  onFootstep: (surface) => audio.playFootstep(surface)
});

world.setMood(game.mood);
world.setBotCount(game.botCount);
world.setLabelsMinimal?.(true);
world.setFamilyFriendly?.(game.familyFriendly);
if (game.powerUps.has('chai_sprint')) world.setSpeedMultiplier?.(1.4);

function updateHud() {
  const m = currentMission();
  const guidance = getMissionGuidance({
    missionId: game.missionId,
    notebookIds: [...game.notebook],
    completedMissionIds: [...game.completedMissions]
  });

  const persona = PLAYER_PERSONAS.find(p => p.id === game.personaId) || PLAYER_PERSONAS[0];
  missionBadge.textContent = `M${m.number} · ${persona.shortLabel}`;
  objectiveText.textContent = guidance.whisper;
  world.setGuidedTarget?.(game.powerUps.has('trace_lens') ? guidance.targetEntityId : null);

  // Packet-alert fiber glow inside Control Tent / Bazaar when an unresolved fault is live
  const alertZone = currentSim().isWon()
    ? null
    : game.missionId === 'm2_frozen_gates' ? 'north_gate' : game.missionId === 'm3_offline_stage' ? 'control_tent' : 'bazaar';
  world.setPacketAlert?.(alertZone);

  // Progressive Minimal HUD: only show KPIs once earned/triggered!
  kpiStability.hidden = !game.stabilityRevealed && game.stability >= 100;
  stabFill.style.width = `${Math.max(0, Math.min(100, game.stability))}%`;
  statStability.textContent = `${Math.round(game.stability)}%`;
  statStability.className = 'kpi-v ' + (game.stability >= 70 ? 'good' : game.stability >= 40 ? 'warn' : 'danger');

  kpiScoreBtn.hidden = game.score === 0 && game.powerUps.size === 0;
  statScore.textContent = `${availablePoints()} pts`;

  kpiNotebookBtn.hidden = game.notebook.size === 0;
  statClues.textContent = `${game.notebook.size} note${game.notebook.size === 1 ? '' : 's'}`;

  btnOpenCodex.hidden = game.codex.size === 0;
  statCodex.textContent = `${game.codex.size}/${CODEX_CARDS.length}`;

  btnToggleAudio.textContent = audio.isMuted() ? '🔇' : '🔊';
}

function awardNotebookAndCodex({ notebookId, codexId }) {
  const notices = [];
  if (notebookId && NOTEBOOK_ENTRIES[notebookId] && !game.notebook.has(notebookId)) {
    game.notebook.add(notebookId);
    const entry = NOTEBOOK_ENTRIES[notebookId];
    audio.playClueUnlock();
    triggerFeedback('positive');
    awardPoints(`nb:${notebookId}`, POINTS_RULES.notebookClaim, entry.title);
    notices.push(`📓 Notebook: ${entry.title}`);
    if (entry.codexId && !codexId) codexId = entry.codexId;
  }
  if (codexId && !game.codex.has(codexId)) {
    const card = CODEX_CARDS.find(c => c.id === codexId);
    if (card) {
      game.codex.add(codexId);
      audio.playCodexUnlock();
      awardPoints(`codex:${codexId}`, POINTS_RULES.codexMastery, `Codex #${card.number}`);
      notices.push(`📘 Codex #${card.number}: ${card.title}`);
    }
  }
  if (notices.length) {
    updateHud();
    persistState();
    showToast(notices.join(' · '));
  }
  return notices;
}

// =========================================================================
// IN-ENGINE 3D CUTSCENE PLAYER (with Mira's Guitar Crossfade + Neural Voices)
// =========================================================================
let activeCutscene = null;

function speakerLabel(id) {
  if (!id || id === 'narrator') return 'MONSOON LAKE';
  const found = CAST.find(c => c.id === id);
  return found ? `${found.name} · ${found.role}` : id.toUpperCase();
}

function playCutscene(cutsceneId, onComplete) {
  const cs = CUTSCENES[cutsceneId];
  if (!cs || !Array.isArray(cs.beats) || !cs.beats.length) {
    onComplete?.();
    return;
  }
  closeModal();
  world.setPaused(true);
  hudTop.hidden = true;
  actionBtn.hidden = true;
  radioWhisper.hidden = true;
  cutsceneOverlay.hidden = false;

  if (cutsceneId === 'opening_drive') {
    audio.setPerformanceMix?.('radio');
  } else {
    audio.setPerformanceMix?.('live');
  }

  let beatIdx = 0;
  let lineIdx = 0;
  let choiceReply = null;
  const shots = CUTSCENE_SHOTS[cutsceneId] || [];

  activeCutscene = { cutsceneId, finish };

  function finish() {
    activeCutscene = null;
    audio.stopVoice?.();
    audio.setPerformanceMix?.('live');
    world.setCutsceneShot?.(null);
    cutsceneOverlay.hidden = true;
    hudTop.hidden = false;
    game.seenCutscenes.add(cutsceneId);
    game.started = true;
    world.setPaused(false);
    updateHud();
    persistState();
    onComplete?.();
  }

  function renderBeat() {
    const beat = cs.beats[beatIdx];
    const shot = shots[Math.min(beatIdx, Math.max(0, shots.length - 1))];
    if (shot) {
      world.setCutsceneShot?.(shot);
      csSoundCaption.textContent = shot.sound || '♪ [Monsoon Lake dusk ambience]';
    }
    if (cutsceneId === 'opening_drive' && beatIdx >= 1) {
      audio.setPerformanceMix?.('live');
    }

    csTime.textContent = beat.time || '00:00';
    csLoc.textContent = beat.location || cs.title;

    const currentLine = choiceReply || beat.lines[lineIdx] || beat.lines[beat.lines.length - 1];
    csSpeaker.textContent = speakerLabel(currentLine?.speaker);
    csText.textContent = currentLine?.text || '';

    // Speak character dialogue with studio-quality Deepgram Aura-2 neural human voice!
    if (currentLine?.speaker && currentLine.speaker !== 'narrator') {
      audio.speakNpcLine?.(currentLine.speaker, currentLine.text);
    } else {
      audio.stopVoice?.();
    }

    const isLastLineOfBeat = lineIdx >= beat.lines.length - 1;
    const hasChoices = isLastLineOfBeat && !choiceReply && Array.isArray(beat.choices) && beat.choices.length > 0;

    if (hasChoices) {
      csActions.innerHTML = beat.choices.map(ch => `
        <button type="button" class="btn-hud primary" data-cs-choice="${escapeHtml(ch.id)}">${escapeHtml(ch.label)}</button>
      `).join('');
      csActions.querySelectorAll('[data-cs-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          audio.unlock();
          const chosen = beat.choices.find(c => c.id === btn.dataset.csChoice);
          if (chosen?.reply) {
            choiceReply = chosen.reply;
            renderBeat();
          } else {
            advance();
          }
        });
      });
    } else {
      const isFinalBeat = beatIdx >= cs.beats.length - 1 && (isLastLineOfBeat || Boolean(choiceReply));
      csActions.innerHTML = `
        <button type="button" class="btn-hud primary" id="cs-next">
          ${isFinalBeat ? (cutsceneId === 'opening_drive' ? 'Step Out Into Monsoon Lake 🎧 →' : 'Continue →') : 'Next →'}
        </button>
      `;
      csActions.querySelector('#cs-next').addEventListener('click', () => {
        audio.unlock();
        audio.playGuitarStinger?.();
        advance();
      });
    }
  }

  function advance() {
    const beat = cs.beats[beatIdx];
    if (choiceReply) {
      choiceReply = null;
      beatIdx += 1;
      lineIdx = 0;
    } else if (lineIdx < beat.lines.length - 1) {
      lineIdx += 1;
    } else {
      beatIdx += 1;
      lineIdx = 0;
    }
    if (beatIdx >= cs.beats.length) {
      finish();
    } else {
      renderBeat();
    }
  }

  renderBeat();
}

csSkip.addEventListener('click', () => {
  audio.unlock();
  activeCutscene?.finish();
});

if (csPersona) {
  csPersona.value = game.personaId;
  csPersona.addEventListener('change', () => {
    game.personaId = csPersona.value;
    updateHud();
    persistState();
  });
}

// Anonymous live player count + persistent total views via Cloudflare Durable Object (/presence)
const PRESENCE_ENDPOINT = (() => {
  try {
    return localStorage.getItem('nishad_sev1_presence_url') ||
      GAME_META.defaultWorkersAiEndpoint.replace(/\/chat$/, '/presence');
  } catch (_) {
    return 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/presence';
  }
})();
const tabSessionId = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
  ? crypto.randomUUID()
  : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
let countedPageVisit = false;

async function pingPresence() {
  if (document.visibilityState === 'hidden') return;
  try {
    const isNewVisit = !countedPageVisit;
    const res = await fetch(PRESENCE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: tabSessionId, isNewVisit }),
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return;
    const data = await res.json();
    if (isNewVisit) countedPageVisit = true;
    if (presenceBadge && Number.isFinite(data?.livePlayers) && Number.isFinite(data?.totalViews)) {
      presenceBadge.textContent = `🟢 ${data.livePlayers} live · ${data.totalViews.toLocaleString()} views`;
      presenceBadge.hidden = false;
    }
  } catch (_) {
    // Degrade silently when offline or in isolated tests
  }
}
pingPresence();
setInterval(pingPresence, 25000);

// =========================================================================
// WORLD EVENTS & AMBIENCE LOOP
// =========================================================================
world.onNearChange((item) => {
  if (!item || !modalBackdrop.hidden || !cutsceneOverlay.hidden) {
    actionBtn.hidden = true;
    return;
  }
  actionLabel.textContent = item.prompt;
  actionBtn.hidden = false;
});

world.onBotComms((bot, wp) => {
  if (wp.commsLine) pushComms(wp.commsLine);
});

actionBtn.addEventListener('click', () => {
  audio.unlock();
  world.triggerNearestInteract();
});

let lakeHealTicks = 0;
setInterval(() => {
  const pos = world.getPlayerPosition();
  let currentZone = ZONES.bazaar;
  let minDist = Infinity;
  for (const z of Object.values(ZONES)) {
    const d = Math.hypot(pos.x - z.position.x, pos.z - z.position.z);
    if (d < z.radius + 3 && d < minDist) {
      currentZone = z;
      minDist = d;
    }
  }
  zoneIndicator.textContent = currentZone.shortName;

  const distToLake = Math.max(0, pos.x + 12);
  const distToStage = Math.hypot(pos.x + 4, pos.z + 21);
  audio.setZoneAmbience({ zoneId: currentZone.id, distToLake, distToStage, mood: game.mood });

  // Downtime by Monsoon Lake pontoon gently restores Stability ("take cover")
  if (game.started && modalBackdrop.hidden && cutsceneOverlay.hidden && currentZone.id === 'pontoon' && game.stability < 100) {
    lakeHealTicks += 1;
    if (lakeHealTicks >= 4) {
      lakeHealTicks = 0;
      game.stability = Math.min(100, game.stability + 10);
      triggerFeedback('heal');
      showPointsPop('+10% STABILITY · Lake breeze breather');
      updateHud();
      persistState();
    }
  } else {
    lakeHealTicks = 0;
  }
}, 500);

// Mobile Virtual Touch Thumbstick
const joystickEl = document.getElementById('touch-joystick');
const knobEl = document.getElementById('joystick-knob');
let joyTouchId = null;

function updateJoystickFromPoint(clientX, clientY) {
  const rect = joystickEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.36;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
  knobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  world.setJoystick(dx / maxR, dy / maxR);
}
function resetJoystick() {
  joyTouchId = null;
  knobEl.style.transform = 'translate(0px, 0px)';
  world.setJoystick(0, 0);
}
joystickEl.addEventListener('pointerdown', (e) => {
  e.stopPropagation(); audio.unlock(); joyTouchId = e.pointerId;
  joystickEl.setPointerCapture?.(e.pointerId); updateJoystickFromPoint(e.clientX, e.clientY);
});
joystickEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyTouchId) return;
  e.stopPropagation(); updateJoystickFromPoint(e.clientX, e.clientY);
});
joystickEl.addEventListener('pointerup', (e) => { if (e.pointerId === joyTouchId) resetJoystick(); });
joystickEl.addEventListener('pointercancel', resetJoystick);

// Modal Lifecycle
let modalToken = 0;
let activeAiAbort = null;

function openModal(renderFn, extraClass = '') {
  modalToken += 1;
  activeAiAbort?.abort();
  activeAiAbort = null;
  audio.stopVoice?.();
  world.setPaused(true);
  actionBtn.hidden = true;
  radioWhisper.hidden = true;
  modalSheet.className = 'sheet' + (extraClass ? ` ${extraClass}` : '');
  modalBackdrop.hidden = false;
  renderFn(modalToken);
}

function closeModal() {
  modalToken += 1;
  activeAiAbort?.abort();
  activeAiAbort = null;
  audio.stopVoice?.();
  modalBackdrop.hidden = true;
  modalSheet.innerHTML = '';
  if (cutsceneOverlay.hidden) {
    world.setPaused(false);
    const near = world.getNearestInteractable();
    if (near) {
      actionLabel.textContent = near.prompt;
      actionBtn.hidden = false;
    }
  }
}

modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop && game.started) closeModal();
});
window.addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.code === 'Escape' && !modalBackdrop.hidden && game.started) closeModal();
  if (e.code === 'Tab' && cutsceneOverlay.hidden && game.started) {
    e.preventDefault();
    if (modalBackdrop.hidden) openNotebookModal();
    else closeModal();
  }
});

// =========================================================================
// MISSION VICTORY CHECK & PROGRESSION
// =========================================================================
function checkMissionCompletion(missionId) {
  const sim = sims[missionId];
  if (!sim || !sim.isWon() || game.completedMissions.has(missionId)) return false;

  game.completedMissions.add(missionId);
  const m = MISSIONS.find(x => x.id === missionId);
  audio.playVictory();
  awardPoints(`mission:${missionId}`, POINTS_RULES.missionComplete, `${m?.title || missionId} cleared`);
  showMissionBanner(
    `MISSION ${m?.number || ''} COMPLETE`,
    m?.id === 'm1_chai_100' ? 'EXACTLY ONE HUNDRED RUPEES' : m?.id === 'm2_frozen_gates' ? 'THE QUEUE CLEARS' : 'OFFLINE STAGE LIVE',
    `+${POINTS_RULES.missionComplete} INTUITION`
  );

  // Transition cleanly to the mission victory cutscene and advance chapter!
  const nextId = missionId === 'm1_chai_100'
    ? 'm2_frozen_gates'
    : missionId === 'm2_frozen_gates'
      ? 'm3_offline_stage'
      : null;

  if (m?.victoryCutsceneId && !game.seenCutscenes.has(m.victoryCutsceneId)) {
    setTimeout(() => {
      playCutscene(m.victoryCutsceneId, () => {
        if (nextId) {
          game.missionId = nextId;
          if (nextId === 'm3_offline_stage') {
            game.mood = 'golden';
            world.setMood('golden');
          }
          updateHud();
          persistState();
          showToast(`Chapter ${m.number + 1} unlocked: ${MISSIONS.find(x => x.id === nextId)?.title}`);
        } else {
          openDebriefModal();
        }
      });
    }, 900);
  }
  updateHud();
  persistState();
  return true;
}

// =========================================================================
// INTERACTIONS (PETS, BOTS, CAST, STATIONS)
// =========================================================================
function handleInteract(item) {
  if (!item) return;
  audio.unlock();
  if (item.type === 'pet') {
    world.celebratePet(item.data.id);
    audio.playPet(item.data.species);
    if (game.stability < 100) {
      game.stability = Math.min(100, game.stability + 15);
      triggerFeedback('heal');
      showPointsPop(`+15% STABILITY · Pet ${item.data.name}`);
    } else {
      awardPoints(`pet:${item.data.id}`, POINTS_RULES.petCalm, `Pet ${item.data.name}`);
    }
    updateHud();
    persistState();
    showToast(item.data.petMessage);
    return;
  }
  if (item.type === 'bot') {
    audio.playUiClick();
    const lines = item.data.talkLines;
    const line = lines[Math.floor(Math.random() * lines.length)];
    showToast(line);
    pushComms(line);
    return;
  }
  audio.playUiClick();
  if (item.type === 'specialist') {
    openCastModal(item.data);
    return;
  }
  if (item.type === 'station') {
    if (item.data.id === 'chai_stall' && game.missionId === 'm1_chai_100' && !game.seenCutscenes.has('chai_cliffhanger')) {
      playCutscene('chai_cliffhanger', () => openStationModal(item.data));
      return;
    }
    openStationModal(item.data);
  }
}

// 1. Cast Encounter Modal (Structured Topics + Clue Cross-Exam + Live Workers AI + Neural Human Voices!)
function openCastModal(person) {
  let currentReply = person.greeting;
  let unlockedBanner = '';
  let encounterToken = 0;

  function render(tokenFromOpen) {
    if (tokenFromOpen) encounterToken = tokenFromOpen;
    if (encounterToken !== modalToken) return;
    const reactions = person.evidenceReactions || person.clueReactions || {};
    const presentableNotes = [...game.notebook].filter(nid => reactions[nid]);
    const showKabirHint = game.powerUps.has('kabir_ping') && person.blindSpotHint;
    const persona = PLAYER_PERSONAS.find(p => p.id === game.personaId) || PLAYER_PERSONAS[0];
    const personaNote = getPersonaCompanionNote(game.personaId, currentReply);

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">${escapeHtml(person.badge)} · ${escapeHtml(person.role)}</div>
          <h2 id="modal-title">${escapeHtml(person.name)}</h2>
        </div>
        <div style="display:flex;gap:6px">
          <button type="button" class="close-btn" id="btn-replay-voice" title="Hear spoken line">🎙️ Voice</button>
          <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
        </div>
      </div>
      <p style="margin:0 0 10px;font-size:12px;color:var(--muted)">${escapeHtml(person.specialtySummary)}</p>
      ${showKabirHint ? `<div class="slot-card" style="margin-bottom:10px;border-color:rgba(94,234,212,0.38);font-size:12px;color:var(--mint)"><strong>📻 Kabir’s Field Hint:</strong> ${escapeHtml(person.blindSpotHint)}</div>` : ''}
      <div class="dialogue-box" id="sp-reply-box">${escapeHtml(currentReply)}</div>
      ${personaNote ? `<div class="slot-card" style="margin-bottom:12px;border-color:rgba(251,191,36,0.35);font-size:12.5px;color:#fef3c7"><strong>${persona.icon} ${escapeHtml(persona.label)} Lens:</strong> ${escapeHtml(personaNote)}</div>` : ''}
      ${unlockedBanner ? `<div class="debrief-banner" style="margin-bottom:12px">${escapeHtml(unlockedBanner)}</div>` : ''}
      <div class="eyebrow" style="margin-bottom:7px">Ask ${escapeHtml(person.name)}</div>
      <div class="topic-grid">
        ${(person.topics || []).map((t) => {
          const reqId = t.requiresNotebookId || t.requiresClueId;
          const locked = reqId && !game.notebook.has(reqId);
          const reqTitle = locked ? NOTEBOOK_ENTRIES[reqId]?.title || reqId : '';
          const asked = game.awardedActions.has(`topic:${person.id}:${t.id}`);
          return `
            <button type="button" class="topic-btn" data-topic-id="${escapeHtml(t.id)}" ${locked ? 'disabled' : ''}>
              <span>${asked ? '✓ ' : ''}${escapeHtml(t.label)}</span>
              <span class="count-pill">${locked ? `Needs note: ${escapeHtml(reqTitle)}` : asked ? 'Asked' : `+${POINTS_RULES.topicInsight} pts`}</span>
            </button>
          `;
        }).join('')}
      </div>
      ${presentableNotes.length ? `
        <div class="eyebrow" style="margin-bottom:6px;color:var(--amber)">Show a Pocket Notebook Finding</div>
        <div class="clue-present-row">
          ${presentableNotes.map(nid => `
            <button type="button" class="clue-pill-btn" data-present-note="${escapeHtml(nid)}">
              📓 Show: ${escapeHtml(NOTEBOOK_ENTRIES[nid].title)}
            </button>
          `).join('')}
        </div>
      ` : ''}
      <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
        <div class="eyebrow" style="color:var(--sky)">⚡ Ask ${escapeHtml(person.name)} in Your Own Words (Live Cloudflare AI · +${POINTS_RULES.liveAiIntuition} pts for sharp intuition)</div>
        <form class="ai-ask-form" id="sp-ai-form">
          <input type="text" id="sp-ai-input" maxlength="280" placeholder="Ask about a term, hypothesis, or what they saw..." autocomplete="off">
          <button type="submit" class="btn-hud primary" id="sp-ai-submit">Ask</button>
        </form>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelector('#btn-replay-voice').addEventListener('click', () => {
      audio.unlock();
      audio.speakNpcLine?.(person.id, currentReply);
    });

    modalSheet.querySelectorAll('[data-topic-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const topic = person.topics.find(t => t.id === btn.dataset.topicId);
        if (!topic) return;
        currentReply = topic.response;
        audio.speakNpcLine?.(person.id, currentReply);
        awardPoints(`topic:${person.id}:${topic.id}`, POINTS_RULES.topicInsight, `${person.name}`);
        const notices = awardNotebookAndCodex({
          notebookId: topic.unlocksNotebookId || topic.unlocksClueId,
          codexId: topic.unlocksCodexId
        });
        unlockedBanner = notices.join(' · ');
        render();
      });
    });

    modalSheet.querySelectorAll('[data-present-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nid = btn.dataset.presentNote;
        const reactions = person.evidenceReactions || person.clueReactions || {};
        const reaction = reactions[nid];
        if (!reaction) return;
        currentReply = reaction.response;
        audio.speakNpcLine?.(person.id, currentReply);
        awardPoints(`cross:${person.id}:${nid}`, POINTS_RULES.crossExamAha, 'Cross-check');
        const notices = awardNotebookAndCodex({
          notebookId: reaction.unlocksNotebookId || reaction.unlocksClueId,
          codexId: reaction.unlocksCodexId
        });
        unlockedBanner = notices.join(' · ');
        render();
      });
    });

    const aiForm = modalSheet.querySelector('#sp-ai-form');
    const aiInput = modalSheet.querySelector('#sp-ai-input');
    const aiSubmit = modalSheet.querySelector('#sp-ai-submit');
    aiForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const question = aiInput.value.trim();
      if (question.length < 2) return;
      aiInput.disabled = true;
      aiSubmit.disabled = true;
      aiSubmit.textContent = 'Thinking…';
      unlockedBanner = '';

      const intuition = evaluateAiIntuition(person.id, question, game.awardedActions);
      if (intuition.matched) {
        awardPoints(intuition.tag, intuition.points, intuition.reason);
      }

      const history = game.aiHistoryByCast[person.id] || [];
      const requestToken = encounterToken;
      activeAiAbort?.abort();
      const controller = new AbortController();
      activeAiAbort = controller;
      const timeoutId = setTimeout(() => controller.abort(), 18000);
      try {
        const endpoint = localStorage.getItem('nishad_sev1_ai_url') || GAME_META.defaultWorkersAiEndpoint;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            specialistId: person.id,
            personaId: game.personaId,
            question,
            clueIds: [...game.notebook],
            history: history.slice(-4)
          }),
          signal: controller.signal
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (requestToken !== modalToken) return;
        currentReply = data.reply || person.specialtySummary;
        history.push(
          { role: 'user', content: question.slice(0, 380) },
          { role: 'assistant', content: currentReply.slice(0, 560) }
        );
        game.aiHistoryByCast[person.id] = history.slice(-4);
        audio.speakNpcLine?.(person.id, currentReply);
      } catch (_) {
        if (requestToken !== modalToken) return;
        currentReply = `${person.name} (Camp Radio): ${person.topics?.[0]?.response || person.specialtySummary}`;
      } finally {
        clearTimeout(timeoutId);
      }
      render();
    });
  }

  openModal(render);
  // Start realistic Deepgram Aura-2 greeting AFTER openModal clears any prior voice!
  audio.speakNpcLine?.(person.id, person.greeting);
}

// 2. Interactive H4cker Station / Deterministic Simulator Terminal Modal
function renderLiveScreensForStation(stationId) {
  if (stationId === 'chai_stall' || stationId === 'replay_desk' || stationId === 'pontoon_ledger') {
    const s1 = sims.m1_chai_100.getState();
    const capturesCount = s1.captures.length;
    const procLabel = s1.views.processor || (s1.evidence?.includes('processor') ? `Captured (${s1.captures.map(c => c.id).join(', ')})` : 'HIDDEN');
    return `
      <div class="screens-trio">
        <div class="screen-box">
          <div class="sb-label">Customer Phone</div>
          <div class="sb-val ${s1.views.phone?.startsWith('Paid') ? 'ok' : ''}">${escapeHtml(s1.views.phone)}</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Leela’s Till</div>
          <div class="sb-val ${s1.views.till?.startsWith('Paid') ? 'ok' : ''}">${escapeHtml(s1.views.till)}</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Processor (${capturesCount} capture${capturesCount === 1 ? '' : 's'})</div>
          <div class="sb-val ${capturesCount > 1 ? 'bad' : procLabel.includes('C9') ? 'ok' : ''}">${escapeHtml(procLabel)}</div>
        </div>
      </div>
    `;
  }
  if (stationId === 'gate_scanners') {
    const s2 = sims.m2_frozen_gates.getState();
    return `
      <div class="screens-trio">
        <div class="screen-box">
          <div class="sb-label">North Gate Queue</div>
          <div class="sb-val ${s2.queue === 0 ? 'ok' : 'bad'}">${s2.queue} waiting</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Link State</div>
          <div class="sb-val ${s2.wanUp ? 'ok' : 'bad'}">WAN: ${s2.wanUp ? 'UP' : 'DOWN'} · LAN: ${s2.lanUp ? 'UP' : 'DOWN'}</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Integrity</div>
          <div class="sb-val ${s2.integrityBreached ? 'bad' : 'ok'}">${s2.integrityBreached ? 'DUPLICATE ADMITTED' : 'CLEAN'}</div>
        </div>
      </div>
    `;
  }
  if (stationId === 'packing_table') {
    const s3 = sims.m3_offline_stage.getState();
    const passed = Object.values(s3.trialResults || {}).filter(r => r?.passed).length;
    return `
      <div class="screens-trio">
        <div class="screen-box">
          <div class="sb-label">WAN Uplink</div>
          <div class="sb-val bad">PHYSICALLY UNPLUGGED</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Stage Boot</div>
          <div class="sb-val ${s3.booted ? 'ok' : ''}">${s3.booted ? 'COLD-BOOT READY' : 'POWERED OFF'}</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Fault Trials</div>
          <div class="sb-val ${passed >= 6 ? 'ok' : ''}">${passed} / 6 passed</div>
        </div>
      </div>
    `;
  }
  return '';
}

function openStationModal(station) {
  let activeResult = null;
  let lastSimOutput = null;
  let unlockedBanner = '';

  function render() {
    const relevantActions = station.inspectActions.filter(a => !a.missionId || a.missionId === game.missionId);
    const otherActions = station.inspectActions.filter(a => a.missionId && a.missionId !== game.missionId);
    const actionsToShow = relevantActions.length ? relevantActions : station.inspectActions;

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">⚡ MONSOON LAKE TERMINAL · ${escapeHtml(currentMission().title)}</div>
          <h2 id="modal-title">${escapeHtml(station.name)}</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <p style="margin:0 0 8px;font-size:13px;color:#cbd5e1">${escapeHtml(station.summary)}</p>
      ${renderLiveScreensForStation(station.id)}
      <pre class="telemetry-pre">${escapeHtml(station.telemetryLines.join('\n'))}</pre>
      ${unlockedBanner ? `<div class="debrief-banner" style="margin-bottom:12px">${escapeHtml(unlockedBanner)}</div>` : ''}
      ${activeResult ? `
        <div class="dialogue-box">
          <strong>${escapeHtml(activeResult.resultTitle)}</strong><br>
          ${escapeHtml(activeResult.resultBody)}
          ${activeResult.codeSnippet ? `<pre class="code-snippet">${escapeHtml(activeResult.codeSnippet)}</pre>` : ''}
          ${lastSimOutput ? `<div style="margin-top:8px;font:600 12px/1.45 var(--font-mono);color:var(--sky)">Simulator → ${escapeHtml(lastSimOutput)}</div>` : ''}
        </div>
        ${(() => {
          const p = PLAYER_PERSONAS.find(x => x.id === game.personaId);
          const note = getPersonaCompanionNote(game.personaId, `${activeResult.resultTitle} ${activeResult.resultBody}`);
          return note && p ? `<div class="slot-card" style="margin-bottom:12px;border-color:rgba(251,191,36,0.35);font-size:12.5px;color:#fef3c7"><strong>${p.icon} ${escapeHtml(p.label)} Lens:</strong> ${escapeHtml(note)}</div>` : '';
        })()}
      ` : ''}
      <div class="eyebrow" style="margin-bottom:7px">Available Actions &amp; Experiments</div>
      <div class="topic-grid">
        ${actionsToShow.map((act) => {
          const reqId = act.requiresNotebookId || act.requiresClueId;
          const locked = reqId && !game.notebook.has(reqId);
          const done = game.doneActions.has(`${station.id}:${act.id}`);
          const isRisky = /scan_again|wave_everyone|paint|replicas|cloud_habit/i.test(act.id);
          return `
            <button type="button" class="topic-btn ${isRisky ? 'danger-opt' : ''}" data-act-id="${escapeHtml(act.id)}" ${locked ? 'disabled' : ''}>
              <span>${done ? '✓ ' : '▶ '}${escapeHtml(act.label)}</span>
              <span class="count-pill">${locked ? `Needs: ${escapeHtml(NOTEBOOK_ENTRIES[reqId]?.title || reqId)}` : done ? 'Run again' : `+${POINTS_RULES.stationProbe} pts`}</span>
            </button>
          `;
        }).join('')}
      </div>
      ${station.id === 'packing_table' && game.missionId === 'm3_offline_stage' ? renderPackingTableControls() : ''}
      ${otherActions.length && relevantActions.length === 0 ? '<p style="font-size:12px;color:var(--muted)">This station belongs to another chapter — switch chapters in ≡ Menu anytime.</p>' : ''}
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-act-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = station.inspectActions.find(a => a.id === btn.dataset.actId);
        if (!act) return;
        const targetMissionId = act.missionId || game.missionId;
        const sim = sims[targetMissionId] || currentSim();

        // Ensure a safe recovery checkpoint exists before any destructive experiment so missions never deadlock
        if (act.id === 'try_scan_again' && !sim.listCheckpoints?.().some(cp => cp.label === 'before_retry')) {
          sim.saveCheckpoint?.('before_retry');
        }
        if (act.id === 'wave_everyone_through' && !sim.listCheckpoints?.().some(cp => cp.label === 'before_live_tests')) {
          sim.saveCheckpoint?.('before_live_tests');
        }

        let simRes = null;
        if (Array.isArray(act.simCommands)) {
          for (const cmd of act.simCommands) {
            if (typeof sim[cmd.method] === 'function') {
              simRes = sim[cmd.method](...(Array.isArray(cmd.args) ? cmd.args : []));
            }
          }
        }

        activeResult = act;
        game.doneActions.add(`${station.id}:${act.id}`);

        // Visceral GTA/COD feedback based on real simulator result!
        const isRewind = Boolean(act.simCommands?.some(c => c.method === 'rewind'));
        const isNegativeEvent = Boolean(
          simRes?.doubleCharged || simRes?.unsafe || simRes?.duplicateAdmitted ||
          simRes?.conflict || simRes?.passed === false || simRes?.ok === false
        );

        if (isRewind && simRes?.ok !== false) {
          audio.playRewind?.();
          triggerFeedback('heal');
          if (Array.isArray(simRes?.discardedEvidence)) {
            for (const note of simRes.discardedEvidence) {
              game.discardedNotes.unshift(String(note));
            }
            game.discardedNotes = game.discardedNotes.slice(0, 10);
          }
          awardPoints(`rewind:${station.id}:${act.id}`, POINTS_RULES.rewindRecovery, 'Clean Timeline Rewind');
        } else if (isNegativeEvent) {
          audio.playTrapAlert();
          triggerFeedback('damage');
          game.stabilityRevealed = true;
          game.stability = Math.max(20, game.stability - 20);
          showPointsPop('-20% STABILITY · Unsafe production effect! Rewind or adjust policy', true);
        } else {
          awardPoints(`probe:${station.id}:${act.id}`, POINTS_RULES.stationProbe, 'Field evidence');
        }

        lastSimOutput = simRes?.message || simRes?.reason || simRes?.outcome || (simRes?.passed === true ? 'Trial passed!' : '');
        const notices = awardNotebookAndCodex({
          notebookId: act.unlocksNotebookId || act.unlocksClueId,
          codexId: act.unlocksCodexId
        });
        unlockedBanner = notices.join(' · ');

        updateHud();
        persistState();
        const justWon = checkMissionCompletion(targetMissionId);
        if (!justWon) render();
      });
    });

    // Interactive custom Packing Table architecture builder for Mission 3
    modalSheet.querySelector('#btn-run-custom-arch')?.addEventListener('click', () => {
      const config = {};
      for (const key of Object.keys(ARCHITECTURE_OPTIONS)) {
        const sel = modalSheet.querySelector(`#arch-${key}`);
        if (!sel || !sel.value) {
          showToast('Choose a design for all 6 offline layers before booting the stage.');
          return;
        }
        config[key] = sel.value;
      }
      sims.m3_offline_stage.configureArchitecture(config);
      const outcome = sims.m3_offline_stage.runAllTrials();
      if (outcome.allPassed) {
        activeResult = {
          resultTitle: 'All 6 Air-Gap Fault Trials Passed!',
          resultBody: 'Tomorrow’s hillside stage booted cleanly with WAN physically unplugged and survived every seeded fault honestly.'
        };
        checkMissionCompletion('m3_offline_stage');
      } else {
        audio.playTrapAlert();
        triggerFeedback('damage');
        game.stabilityRevealed = true;
        game.stability = Math.max(20, game.stability - 20);
        const failedNames = Object.values(outcome.results || {}).filter(r => !r.passed).map(r => `${r.faultId}: ${r.symptom}`).join(' · ');
        activeResult = {
          resultTitle: 'Offline Stage Faults Exposed',
          resultBody: failedNames || 'One or more cloud dependencies broke when WAN stayed unplugged. Adjust your packing table and retry.'
        };
        updateHud();
        persistState();
        render();
      }
    });
  }

  openModal(render, 'hacker-terminal');
}

function renderPackingTableControls() {
  const curArch = sims.m3_offline_stage.getState().architecture || {};
  return `
    <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
      <div class="eyebrow" style="margin-bottom:8px;color:var(--mint)">🛠️ Interactive Air-Gap Packing Table (Custom Design)</div>
      <div class="slot-grid">
        ${Object.entries(ARCHITECTURE_OPTIONS).map(([key, spec]) => `
          <div class="slot-card">
            <label for="arch-${escapeHtml(key)}">${escapeHtml(key)} (${escapeHtml(spec.faultId)})</label>
            <select id="arch-${escapeHtml(key)}">
              <option value="">— Select an offline design —</option>
              ${Object.entries(spec.options).map(([optId, opt]) => `
                <option value="${escapeHtml(optId)}" ${curArch[key] === optId ? 'selected' : ''}>${escapeHtml(opt.label)}</option>
              `).join('')}
            </select>
          </div>
        `).join('')}
      </div>
      <button type="button" class="btn-hud primary" id="btn-run-custom-arch" style="width:100%;justify-content:center;padding:12px">
        ⚡ Cold-Boot Stage &amp; Run All 6 Offline Fault Trials
      </button>
    </div>
  `;
}

// 3. Pocket Notebook (Claim · Evidence · Remaining Doubt + Discarded Timeline Log!)
function openNotebookModal() {
  openModal(() => {
    const entries = [...game.notebook].map(id => NOTEBOOK_ENTRIES[id]).filter(Boolean);
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">POCKET NOTEBOOK · CLAIM / EVIDENCE / REMAINING DOUBT (TAB)</div>
          <h2 id="modal-title">📓 Field Notes (${entries.length})</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      ${entries.length === 0
        ? '<div class="dialogue-box">Your notebook is empty. Walk over to Leela’s chai stall or talk to Kabir to log your first observation.</div>'
        : `<div class="notebook-grid">${entries.map(e => `
          <div class="nb-card">
            <div class="eyebrow">${escapeHtml(e.missionId)} · ${escapeHtml(e.title)}</div>
            <p style="margin:6px 0 4px;font-size:13px"><strong>Claim:</strong> ${escapeHtml(e.claim)}</p>
            <p style="margin:0 0 4px;font-size:12.5px;color:var(--mint)"><strong>Evidence:</strong> ${escapeHtml(e.evidence)}</p>
            <p style="margin:0;font-size:12px;color:var(--amber)"><strong>Remaining doubt:</strong> ${escapeHtml(e.remainingDoubt)}</p>
          </div>
        `).join('')}</div>`
      }
      ${game.discardedNotes.length ? `
        <div class="eyebrow" style="margin:12px 0 6px;color:var(--muted)">Rewound / Discarded Timeline Observations</div>
        <div class="notebook-grid">
          ${game.discardedNotes.map(n => `<div class="nb-card discarded" style="font-size:12px">↺ [Discarded Timeline] ${escapeHtml(n)}</div>`).join('')}
        </div>
      ` : ''}
    `;
    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
  });
}

// 4. Unified Menu (Chapters, Quick-Walk, Voices, Family-Friendly Preset, Accessibility, Cutscenes)
function openMenuModal() {
  openModal(() => {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">SOUNDCHECK AT MONSOON LAKE · MENU</div>
          <h2 id="modal-title">Chapters, Map &amp; Comfort</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>

      <div class="slot-card" style="margin-bottom:14px">
        <label for="menu-persona">Playing As (Adapts NPC Explanations &amp; Analogies)</label>
        <select id="menu-persona" class="lobby-select">
          ${PLAYER_PERSONAS.map(p => `<option value="${escapeHtml(p.id)}" ${game.personaId === p.id ? 'selected' : ''}>${p.icon} ${escapeHtml(p.label)} — ${escapeHtml(p.tagline)}</option>`).join('')}
        </select>
      </div>

      <div class="eyebrow" style="margin-bottom:7px">Quick-Walk Around Monsoon Lake</div>
      <div class="quick-jump-grid">
        <button type="button" class="topic-btn" data-jump="bazaar"><span>🏮 Bazaar &amp; Chai Lane</span><span class="count-pill">Leela &amp; Kabir</span></button>
        <button type="button" class="topic-btn" data-jump="pontoon"><span>🌊 Lake Pontoon</span><span class="count-pill">Ira &amp; Receipts</span></button>
        <button type="button" class="topic-btn" data-jump="north_gate"><span>🚧 North Gate</span><span class="count-pill">Dev &amp; Scanners</span></button>
        <button type="button" class="topic-btn" data-jump="control_tent"><span>🎸 Stage &amp; Control Tent</span><span class="count-pill">Mira &amp; Maya</span></button>
      </div>

      <div class="eyebrow" style="margin-bottom:7px">Missions (Play in Order or Jump In)</div>
      <div class="level-grid">
        ${MISSIONS.map(m => {
          const isCur = m.id === game.missionId;
          const isDone = game.completedMissions.has(m.id);
          return `
            <div class="level-card ${isCur ? 'active' : ''}">
              <div>
                <div class="eyebrow">Mission ${m.number} ${isDone ? '· ✓ COMPLETE' : ''}</div>
                <strong style="display:block;margin:2px 0;font-size:13.5px">${escapeHtml(m.title)}</strong>
                <div style="font-size:12px;color:var(--muted)">${escapeHtml(m.objective)}</div>
              </div>
              <button type="button" class="btn-hud ${isCur ? 'primary' : ''}" data-select-mission="${escapeHtml(m.id)}" ${isCur ? 'disabled' : ''}>
                ${isCur ? 'Active' : 'Play →'}
              </button>
            </div>
          `;
        }).join('')}
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button type="button" class="btn-hud" id="menu-voices">${audio.isVoiceEnabled?.() ? '🎙️ Human Voices: ON' : '🎙️ Human Voices: OFF'}</button>
        <button type="button" class="btn-hud" id="menu-family">${game.familyFriendly ? '🌿 Family-Friendly: ON' : '🍸 Ambient Dusk Props: Default'}</button>
        <button type="button" class="btn-hud" id="menu-sky">${game.mood === 'dusk' ? '🌅 Switch to Sunrise' : '🌙 Switch to Dusk'}</button>
        <button type="button" class="btn-hud" id="menu-contrast">${game.highContrast ? '◐ High Contrast: ON' : '◐ High Contrast: OFF'}</button>
        <button type="button" class="btn-hud" id="menu-replay-intro">🎬 Replay Opening Drive</button>
        <button type="button" class="btn-hud" id="menu-notebook">📓 Notebook</button>
        <button type="button" class="btn-hud" id="menu-powerups">⚡ Power-Ups (${availablePoints()} pts)</button>
        <button type="button" class="btn-hud" id="menu-debrief">📊 Staff Rubric</button>
        <button type="button" class="btn-hud" id="menu-reset">↺ Reset Save</button>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelector('#menu-persona').addEventListener('change', (e) => {
      game.personaId = e.target.value;
      if (csPersona) csPersona.value = game.personaId;
      updateHud();
      persistState();
      const chosen = PLAYER_PERSONAS.find(p => p.id === game.personaId);
      if (chosen) showToast(`${chosen.icon} NPCs now speak in ${chosen.label} language!`);
    });
    modalSheet.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const z = ZONES[btn.dataset.jump];
        if (!z) return;
        world.teleportNear(z.position.x, z.position.z);
        closeModal();
        showToast(`Walked to ${z.name}`);
      });
    });
    modalSheet.querySelectorAll('[data-select-mission]').forEach((btn) => {
      btn.addEventListener('click', () => {
        game.missionId = btn.dataset.selectMission;
        if (game.missionId === 'm3_offline_stage') {
          game.mood = 'golden';
          world.setMood('golden');
        }
        updateHud();
        persistState();
        closeModal();
        showToast(`Active chapter: ${currentMission().title}`);
      });
    });
    modalSheet.querySelector('#menu-voices').addEventListener('click', () => {
      audio.setVoiceEnabled?.(!audio.isVoiceEnabled?.());
      openMenuModal();
    });
    modalSheet.querySelector('#menu-family').addEventListener('click', () => {
      game.familyFriendly = !game.familyFriendly;
      world.setFamilyFriendly?.(game.familyFriendly);
      persistState();
      openMenuModal();
    });
    modalSheet.querySelector('#menu-sky').addEventListener('click', () => {
      game.mood = game.mood === 'dusk' ? 'golden' : 'dusk';
      world.setMood(game.mood);
      persistState();
      openMenuModal();
    });
    modalSheet.querySelector('#menu-contrast').addEventListener('click', () => {
      game.highContrast = !game.highContrast;
      document.body.classList.toggle('high-contrast', game.highContrast);
      persistState();
      openMenuModal();
    });
    modalSheet.querySelector('#menu-replay-intro').addEventListener('click', () => playCutscene('opening_drive'));
    modalSheet.querySelector('#menu-notebook').addEventListener('click', openNotebookModal);
    modalSheet.querySelector('#menu-powerups').addEventListener('click', openPowerUpsModal);
    modalSheet.querySelector('#menu-debrief').addEventListener('click', openDebriefModal);
    modalSheet.querySelector('#menu-reset').addEventListener('click', () => {
      localStorage.removeItem(SAVE_KEY);
      window.location.reload();
    });
  });
}

// 5. Power-Ups & Scoreboard Modal
function openPowerUpsModal() {
  openModal(() => {
    const pts = availablePoints();
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">INTUITION SCOREBOARD &amp; FESTIVAL BOOSTS</div>
          <h2 id="modal-title">⚡ ${pts} pts available (${game.score} earned)</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <div class="powerup-grid">
        ${POWER_UPS.map((p) => {
          const owned = game.powerUps.has(p.id);
          const canBuy = !owned && pts >= p.cost;
          return `
            <div class="powerup-card">
              <div>
                <strong style="font-size:14px">${p.icon} ${escapeHtml(p.name)}</strong>
                <div style="font-size:12.5px;color:#cbd5e1;margin-top:3px">${escapeHtml(p.summary)}</div>
              </div>
              <button type="button" class="btn-hud ${canBuy ? 'primary' : ''}" data-buy-powerup="${escapeHtml(p.id)}" ${owned || !canBuy ? 'disabled' : ''}>
                ${owned ? '✓ Active' : `${p.cost} pts`}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;
    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-buy-powerup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pu = POWER_UPS.find(x => x.id === btn.dataset.buyPowerup);
        if (!pu || game.powerUps.has(pu.id) || availablePoints() < pu.cost) return;
        game.spentPoints += pu.cost;
        game.powerUps.add(pu.id);
        if (pu.id === 'chai_sprint') world.setSpeedMultiplier?.(1.4);
        audio.playPowerUp();
        triggerFeedback('positive');
        updateHud();
        persistState();
        showToast(`${pu.icon} ${pu.name} activated!`);
        openPowerUpsModal();
      });
    });
  });
}

// 6. Systems Codex Modal
function openCodexModal() {
  openModal(() => {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">SYSTEMS CODEX · ZERO-JARGON FIELD GUIDE</div>
          <h2 id="modal-title">📘 Unlocked Cards (${game.codex.size} / ${CODEX_CARDS.length})</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <div class="codex-grid">
        ${CODEX_CARDS.map((card) => {
          const unlocked = game.codex.has(card.id);
          if (!unlocked) {
            return `
              <div class="codex-card" style="opacity:0.55">
                <div class="eyebrow">#${escapeHtml(card.number)} · ${escapeHtml(card.domain)} · ${escapeHtml(card.level)}</div>
                <strong style="display:block;margin:4px 0">🔒 ${escapeHtml(card.title)}</strong>
                <span style="font-size:12px;color:var(--muted)">Explore Monsoon Lake and run experiments to unlock.</span>
              </div>
            `;
          }
          return `
            <div class="codex-card">
              <div class="eyebrow">#${escapeHtml(card.number)} · ${escapeHtml(card.domain)} · ${escapeHtml(card.technicalName || card.level)}</div>
              <h3 style="margin:4px 0 8px;font-size:16px">${escapeHtml(card.title)}</h3>
              <p style="margin:0 0 8px;font-size:13px;line-height:1.55">${escapeHtml(card.mentalModel)}</p>
              <p style="margin:0 0 8px;font-size:12px;color:#fca5a5"><strong>Production Trap:</strong> ${escapeHtml(card.productionTrap)}</p>
              <p style="margin:0;font-size:12px;color:var(--mint)"><strong>Interview Soundbite:</strong> “${escapeHtml(card.interviewSoundbite)}”</p>
            </div>
          `;
        }).join('')}
      </div>
    `;
    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
  });
}

// 7. Evidence-Based 0 / 1 / 2 Behavioural Debrief Rubric
function openDebriefModal() {
  const rubric = evaluateBehaviouralRubric({
    m1: sims.m1_chai_100.summary(),
    m2: sims.m2_frozen_gates.summary(),
    m3: sims.m3_offline_stage.summary(),
    communication: { notebookEntries: game.notebook.size }
  });
  openModal(() => {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">BEHAVIOURAL DEBRIEF · ${escapeHtml(rubric.band)}</div>
          <h2 id="modal-title">📊 Engineering Readiness (${rubric.total} / ${rubric.max})</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <p style="margin:0 0 12px;font-size:13px;color:#cbd5e1">${escapeHtml(rubric.summary)}</p>
      <div class="notebook-grid">
        ${(rubric.dimensions || []).map((info) => `
          <div class="nb-card">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>${escapeHtml(info.label)}</strong>
              <span class="count-pill">${info.score} / ${info.max}</span>
            </div>
            <p style="margin:6px 0 0;font-size:12.5px;color:#cbd5e1">${escapeHtml(info.rationale)}</p>
          </div>
        `).join('')}
      </div>
    `;
    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
  });
}

// Unlock Web Audio & Neural Voices on ANY first user gesture (click, tap, or WASD keypress)
function unlockOnFirstGesture() {
  audio.unlock();
  window.removeEventListener('pointerdown', unlockOnFirstGesture);
  window.removeEventListener('keydown', unlockOnFirstGesture);
}
window.addEventListener('pointerdown', unlockOnFirstGesture, { passive: true });
window.addEventListener('keydown', unlockOnFirstGesture, { passive: true });

// Top HUD Listeners
kpiScoreBtn.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openPowerUpsModal(); });
kpiNotebookBtn.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openNotebookModal(); });
btnOpenCodex.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openCodexModal(); });
btnOpenMenu.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openMenuModal(); });
btnToggleAudio.addEventListener('click', () => {
  audio.unlock();
  audio.toggleMute();
  updateHud();
});

updateHud();
if (!game.seenCutscenes.has('opening_drive')) {
  // Show a crisp one-click Audio/Radio arrival card inside the opening cutscene so browsers allow immediate guitar & neural voice playback!
  const cs = CUTSCENES.opening_drive;
  const firstShot = CUTSCENE_SHOTS.opening_drive[0];
  world.setPaused(true);
  world.setCutsceneShot?.(firstShot);
  hudTop.hidden = true;
  actionBtn.hidden = true;
  cutsceneOverlay.hidden = false;
  csTime.textContent = '00:00';
  csLoc.textContent = cs.title + ' · Monsoon Lake';
  csSoundCaption.textContent = '♪ [headphones recommended · live guitar score + human voices]';
  csSpeaker.textContent = 'SOUNDCHECK AT MONSOON LAKE';
  csText.textContent = 'One lake. One live set. One hundred rupees. Rain just stopped above the festival valley — choose your persona above, turn on the car radio, and drive in.';
  activeCutscene = {
    cutsceneId: 'opening_drive',
    finish: () => {
      activeCutscene = null;
      audio.unlock();
      audio.setPerformanceMix?.('live');
      world.setCutsceneShot?.(null);
      cutsceneOverlay.hidden = true;
      hudTop.hidden = false;
      game.seenCutscenes.add('opening_drive');
      game.started = true;
      world.setPaused(false);
      updateHud();
      persistState();
    }
  };
  csActions.innerHTML = `
    <button type="button" class="btn-hud primary" id="cs-start-sound">🎧 Turn On Radio &amp; Drive In →</button>
  `;
  csActions.querySelector('#cs-start-sound').addEventListener('click', () => {
    audio.unlock();
    audio.setPerformanceMix?.('radio');
    audio.playGuitarStinger?.();
    playCutscene('opening_drive');
  });
}

window.__monsoonLake = {
  teleportNear: world.teleportNear,
  setMission: (id) => { game.missionId = id; updateHud(); },
  playCutscene,
  getState: () => ({
    started: game.started,
    missionId: game.missionId,
    completedMissions: [...game.completedMissions],
    stability: game.stability,
    score: game.score,
    availablePoints: availablePoints(),
    powerUps: [...game.powerUps],
    notebook: [...game.notebook],
    codex: [...game.codex],
    simM1Won: sims.m1_chai_100.isWon(),
    simM2Won: sims.m2_frozen_gates.isWon(),
    simM3Won: sims.m3_offline_stage.isWon()
  })
};
