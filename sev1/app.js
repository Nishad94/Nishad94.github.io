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
} from './scenario.js?v=44';
import {
  createSimulatorForMission,
  replayCommandLog,
  ARCHITECTURE_OPTIONS,
  MISSION3_FAULTS
} from './sim.js?v=44';
import { createCampusWorld } from './world.js?v=44';
import { createSoundEngine } from './audio.js?v=44';
import { createRun, gameMilestone, reportMilestones, keepActiveWhile, furthestStep } from '../assets/game-bridge.js?v=44';
import { sev1Funnel, sev1Milestones } from './milestones.js?v=44';

const SAVE_KEY = 'nishad_monsoon_lake_v1';

// Choreographed real-time 3D cinema sequences (moving car, stepping out, walking to greet NPCs, sweeping dolly shots!)
const CUTSCENE_SHOTS = {
  opening_drive: [
    {
      mode: 'drive_in',
      sound: '♪ [rain clears over the valley · car cruises the lakeside road · Mira’s 4-note guitar plays on the radio]'
    },
    {
      mode: 'step_out_and_greet',
      sound: '♪ [car parks under warm lanterns · you step out into Chai Bazaar as the radio fades into the live band]'
    },
    {
      mode: 'stage_sweep',
      sound: '♪ [camera glides across the shimmering lake & dancing crowd toward Mira onstage]'
    }
  ],
  chai_cliffhanger: [
    {
      mode: 'chai_confrontation',
      sound: '♪ [brass kettle hisses · phone freezes on Pending · checkout screen reads Awaiting confirmation]'
    },
    {
      mode: 'camera_dolly',
      fromPos: { x: 4.6, y: 2.2, z: 11.4 },
      toPos: { x: 1.6, y: 2.4, z: 9.2 },
      fromLook: { x: -2.2, y: 1.4, z: 5.8 },
      toLook: { x: -3.8, y: 1.4, z: 5.8 },
      durationSec: 6.5,
      sound: '♪ [distant guitar riff · Kabir steps up beside you under the swaying lanterns]'
    }
  ],
  mission1_victory: [
    {
      mode: 'chai_handover',
      sound: '♪ [two hot chai glasses clink · phone & checkout screen both show Paid (C9)]'
    },
    {
      mode: 'camera_dolly',
      fromPos: { x: 8.0, y: 4.5, z: 2.0 },
      toPos: { x: 15.8, y: 3.1, z: -2.0 },
      fromLook: { x: 18.5, y: 1.8, z: -8.0 },
      toLook: { x: 20.5, y: 1.6, z: -9.0 },
      durationSec: 6.5,
      sound: '♪ [radio crackles from North Gate · Mira launches into the next song]'
    }
  ],
  mission2_victory: [
    {
      mode: 'gate_queue_flow',
      sound: '♪ [lantern-lit North Gate clears · scanners chime green as the crowd flows smoothly through]'
    },
    {
      mode: 'camera_dolly',
      fromPos: { x: -16.0, y: 6.2, z: -6.0 },
      toPos: { x: -7.5, y: 4.2, z: -14.5 },
      fromLook: { x: 0.0, y: 2.0, z: -22.0 },
      toLook: { x: 2.5, y: 1.6, z: -23.0 },
      durationSec: 7.0,
      sound: '♪ [sunrise illuminates Monsoon Lake · Mira leads the crew to the offline packing table]'
    }
  ],
  closing_lake: [
    {
      mode: 'chai_handover',
      sound: '♪ [local receipt printer hums · four chais paid in cash · dawn water lapping]'
    },
    {
      mode: 'concert_encore',
      sound: '♪ [Mira plays the final warm four-note resolution across Monsoon Lake as sky lanterns rise]'
    }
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

// Always start fresh on every page refresh; users can explicitly Save & Load anytime from ≡ Menu!
const MISSION_SEEDS = { m1_chai_100: 42, m2_frozen_gates: 77, m3_offline_stage: 99 };
const sims = {
  m1_chai_100: createSimulatorForMission('m1_chai_100', MISSION_SEEDS.m1_chai_100),
  m2_frozen_gates: createSimulatorForMission('m2_frozen_gates', MISSION_SEEDS.m2_frozen_gates),
  m3_offline_stage: createSimulatorForMission('m3_offline_stage', MISSION_SEEDS.m3_offline_stage)
};

const game = {
  started: false,
  missionId: 'm1_chai_100',
  completedMissions: new Set(),
  seenCutscenes: new Set(),
  stability: 100,
  stabilityRevealed: false,
  score: 0,
  spentPoints: 0,
  awardedActions: new Set(),
  powerUps: new Set(),
  notebook: new Set(),
  discardedNotes: [],
  codex: new Set(),
  doneActions: new Set(),
  botCount: 1,
  personaId: 'engineer',
  mood: 'dusk',
  familyFriendly: false,
  highContrast: false,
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

// Auto-save is intentionally disabled so every refresh starts fresh; use saveGameManually() from ≡ Menu.
function persistState() {}

// Insights: allowlisted ids and counts only. Questions, replies and notes never leave the game.
const insights = { started: false, restoring: false, seen: new Set() };
const sev1Run = createRun('sev1');
const sev1Feature = (id) => { if (insights.started) gameMilestone('sev1', id); };
const sev1Finished = () => game.completedMissions.has(MISSIONS[MISSIONS.length - 1].id);

function trackSev1Progress() {
  if (!insights.started || insights.restoring) return;
  try {
    reportMilestones('sev1', insights.seen, sev1Milestones(MISSIONS, game));
    if (sev1Finished()) sev1Run.complete();
  } catch (_) { /* Insights never interrupt play. */ }
}

// Starting again (e.g. from a loaded save) ends the previous run as a restart; `reached` seeds the drop-off point.
// A save that already finished the last mission is resumed as finished, so loading it is not a new completion.
function beginSev1Run(resumed) {
  insights.started = true;
  sev1Run.start({ mode: 'default', resumed, reached: furthestStep(sev1Funnel(MISSIONS), insights.seen) }, { completed: sev1Finished() });
  // Every run reports its entry step at once: the radio drive-in is still on screen, and a restored save
  // already counts it as seen. The restored drop-off point stays, since this is the first funnel step.
  insights.seen.add('drive-in');
  gameMilestone('sev1', 'drive-in');
}

// The arrival card starts the run whether the player drives in or skips it.
function beginSev1Arrival() {
  if (insights.started) return;
  beginSev1Run(false);
  if (game.personaId !== 'engineer') sev1Feature('persona-changed');
  // Cutscenes play without input; sample them as activity on a slow timer while visible.
  keepActiveWhile(() => Boolean(activeCutscene) && !cutsceneOverlay.hidden);
}

// A loaded save seeds progress silently: only achievements made after loading are reported.
function restoreSev1Game() {
  insights.restoring = true;
  try {
    return loadGameManually();
  } finally {
    insights.restoring = false;
    try { insights.seen = new Set(sev1Milestones(MISSIONS, game)); } catch (_) {}
  }
}

function saveGameManually() {
  try {
    const simLogs = {};
    for (const [mid, sim] of Object.entries(sims)) {
      const log = Array.isArray(sim.commandLog) ? sim.commandLog : [];
      simLogs[mid] = log.map(c => ({ command: c.command, args: c.args }));
    }
    const payload = {
      savedAt: new Date().toISOString(),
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
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return payload;
  } catch (_) {
    return null;
  }
}

function loadGameManually() {
  const data = loadSavedState();
  if (!data) return false;

  // Replay persisted deterministic simulator command logs from clean seeds
  for (const mid of Object.keys(MISSION_SEEDS)) {
    const entries = data.simLogs?.[mid];
    if (Array.isArray(entries) && entries.length > 0) {
      try {
        sims[mid] = replayCommandLog(mid, MISSION_SEEDS[mid], entries);
      } catch (_) {
        sims[mid] = createSimulatorForMission(mid, MISSION_SEEDS[mid]);
      }
    } else {
      sims[mid] = createSimulatorForMission(mid, MISSION_SEEDS[mid]);
    }
  }

  game.started = true;
  game.missionId = MISSIONS.some(m => m.id === data.missionId) ? data.missionId : 'm1_chai_100';
  game.completedMissions = new Set(Array.isArray(data.completedMissions) ? data.completedMissions : []);
  game.seenCutscenes = new Set(Array.isArray(data.seenCutscenes) ? data.seenCutscenes : ['opening_drive']);
  game.stability = Number.isFinite(data.stability) ? data.stability : 100;
  game.stabilityRevealed = Boolean(data.stabilityRevealed);
  game.score = Number.isFinite(data.score) ? data.score : 0;
  game.spentPoints = Number.isFinite(data.spentPoints) ? data.spentPoints : 0;
  game.awardedActions = new Set(Array.isArray(data.awardedActions) ? data.awardedActions : []);
  game.powerUps = new Set(Array.isArray(data.powerUps) ? data.powerUps : []);
  game.notebook = new Set(Array.isArray(data.notebook) ? data.notebook.filter(id => NOTEBOOK_ENTRIES[id]) : []);
  game.discardedNotes = Array.isArray(data.discardedNotes) ? data.discardedNotes.slice(0, 12) : [];
  game.codex = new Set(Array.isArray(data.codex) ? data.codex.filter(id => CODEX_CARDS.some(c => c.id === id)) : []);
  game.doneActions = new Set(Array.isArray(data.doneActions) ? data.doneActions : []);
  game.botCount = Number.isFinite(data.botCount) ? data.botCount : 1;
  game.personaId = PLAYER_PERSONAS.some(p => p.id === data.personaId) ? data.personaId : 'engineer';
  game.mood = data.mood === 'golden' ? 'golden' : 'dusk';
  game.familyFriendly = Boolean(data.familyFriendly);
  game.highContrast = Boolean(data.highContrast);

  if (csPersona) csPersona.value = game.personaId;
  document.body.classList.toggle('high-contrast', game.highContrast);
  world.setMood(game.mood);
  world.setBotCount(game.botCount);
  world.setLabelsMinimal?.(!game.powerUps.has('signal_lens'));
  world.setFamilyFriendly?.(game.familyFriendly);
  world.setSpeedMultiplier?.(game.powerUps.has('chai_sprint') ? 1.4 : 1.0);
  updateHud();
  return true;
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
const objectiveWhisper = document.getElementById('objective-whisper');
const objectiveTag = document.getElementById('objective-tag');
const objectiveLearned = document.getElementById('objective-learned');
const objectiveText = document.getElementById('objective-text');
const objectiveDist = document.getElementById('objective-dist');
const btnGoalHint = document.getElementById('btn-goal-hint');
const btnGoalGuide = document.getElementById('btn-goal-guide');
const insightCard = document.getElementById('insight-card');
const icBadge = document.getElementById('ic-badge');
const icTitle = document.getElementById('ic-title');
const icBody = document.getElementById('ic-body');
const icClose = document.getElementById('ic-close');
let latestGuidance = null;
let lastInteractionTitle = '';
let lastInteractionTakeaway = '';
let hadInteractiveProgress = false;

// Quick 2–5 min Mini-Level Checkpoints for instant dopamine wins & steady progression
const MINI_CHECKPOINTS = [
  {
    id: 'cp_1_1',
    missionId: 'm1_chai_100',
    badge: 'LVL 1.1',
    title: 'LEVEL 1.1 CLEARED · THE SILENT REPLY',
    triggerNoteId: 'm1_pending_screens',
    points: 120,
    takeaway: 'A “Pending” screen does NOT mean the payment failed — the network may have dropped the reply after the money already moved!'
  },
  {
    id: 'cp_1_2',
    missionId: 'm1_chai_100',
    badge: 'LVL 1.2',
    title: 'LEVEL 1.2 CLEARED · SOURCE OF TRUTH',
    triggerNoteId: 'm1_processor_has_c9',
    points: 160,
    takeaway: 'Always check the bank’s official payment record (the Source of Truth) before letting a customer pay twice!'
  },
  {
    id: 'cp_2_1',
    missionId: 'm2_frozen_gates',
    badge: 'LVL 2.1',
    title: 'LEVEL 2.1 CLEARED · ROAD VS DESTINATION',
    triggerNoteId: 'm2_cloud_healthy',
    points: 160,
    takeaway: 'Checking both sides proved the internet cable broke while the cloud is healthy — adding more cloud servers cannot fix a broken road!'
  },
  {
    id: 'cp_3_1',
    missionId: 'm3_offline_stage',
    badge: 'LVL 3.1',
    title: 'LEVEL 3.1 CLEARED · HONEST OFFLINE BOUNDARIES',
    triggerNoteId: 'm3_money_boundary',
    points: 180,
    takeaway: 'Offline systems can keep checking tickets locally, but must NEVER pretend a bank approved money without reaching the bank!'
  }
];

function getCurrentMiniLevelLabel() {
  const m = currentMission();
  if (m.id === 'm1_chai_100') {
    if (game.completedMissions.has(m.id)) return 'LVL 1 ✓';
    if (game.notebook.has('m1_processor_has_c9')) return 'LVL 1.3';
    if (game.notebook.has('m1_pending_screens')) return 'LVL 1.2';
    return 'LVL 1.1';
  }
  if (m.id === 'm2_frozen_gates') {
    if (game.completedMissions.has(m.id)) return 'LVL 2 ✓';
    if (game.notebook.has('m2_cloud_healthy')) return 'LVL 2.2';
    return 'LVL 2.1';
  }
  if (game.completedMissions.has(m.id)) return 'LVL 3 ✓';
  if (game.notebook.has('m3_money_boundary') || game.notebook.has('m3_import_dedupe')) return 'LVL 3.2';
  return 'LVL 3.1';
}

function checkMiniCheckpoints(unlockedNoteId) {
  if (!unlockedNoteId) return;
  for (const cp of MINI_CHECKPOINTS) {
    if (cp.triggerNoteId !== unlockedNoteId) continue;
    const key = `mini:${cp.id}`;
    if (game.awardedActions.has(key)) continue;
    awardPoints(key, cp.points, cp.badge);
    audio.playCodexUnlock?.();
    showMissionBanner(`✓ ${cp.title}`, `Learned: ${cp.takeaway.slice(0, 68)}${cp.takeaway.length > 68 ? '…' : ''}`, `+${cp.points} INTUITION`);
    lastInteractionTakeaway = cp.takeaway;
  }
}

let nextStepTimer = null;
let fadeStepTimer = null;
function hideNextStepCard() {
  if (objectiveLearned) objectiveLearned.hidden = true;
  if (objectiveWhisper) objectiveWhisper.classList.remove('pulse-new');
  if (insightCard) {
    insightCard.classList.remove('fading');
    insightCard.hidden = true;
  }
  clearTimeout(nextStepTimer);
  clearTimeout(fadeStepTimer);
}

// Complementary, zero-redundancy feedback:
// - Bottom-center Goal Dock stays strictly for WHERE to go next (step + compass + Guide Me).
// - Right-side Insight Card shows ONLY WHAT technical concept you just unlocked, then slowly fades out (~7.5s) to free screen space!
function showNextStepCard(learnedText = '', learnedTitle = '') {
  if (!objectiveWhisper || !game.started || !modalBackdrop.hidden || !cutsceneOverlay.hidden) return;
  if (objectiveLearned) objectiveLearned.hidden = true;
  objectiveWhisper.classList.add('pulse-new');
  clearTimeout(nextStepTimer);
  clearTimeout(fadeStepTimer);

  if (insightCard && learnedText) {
    if (icBadge) icBadge.textContent = `💡 CONCEPT LEARNED · ${getCurrentMiniLevelLabel()}`;
    if (icTitle) icTitle.textContent = learnedTitle || 'Field Insight';
    if (icBody) icBody.textContent = learnedText;
    insightCard.classList.remove('fading');
    insightCard.hidden = false;
    // Stay crisp for 5.5s, then fade gently out over 1.8s so it never clutters the screen!
    fadeStepTimer = setTimeout(() => {
      insightCard.classList.add('fading');
    }, 5500);
    nextStepTimer = setTimeout(() => {
      insightCard.hidden = true;
      insightCard.classList.remove('fading');
      objectiveWhisper.classList.remove('pulse-new');
    }, 7400);
  } else {
    nextStepTimer = setTimeout(() => {
      objectiveWhisper.classList.remove('pulse-new');
    }, 3500);
  }
}

icClose?.addEventListener('click', () => {
  audio.unlock();
  hideNextStepCard();
});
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
world.setLabelsMinimal?.(!game.powerUps.has('signal_lens'));
world.setFamilyFriendly?.(game.familyFriendly);
if (game.powerUps.has('chai_sprint')) world.setSpeedMultiplier?.(1.4);

function updateHud() {
  trackSev1Progress();
  const m = currentMission();
  const guidance = getMissionGuidance({
    missionId: game.missionId,
    notebookIds: [...game.notebook],
    completedMissionIds: [...game.completedMissions]
  });

  const persona = PLAYER_PERSONAS.find(p => p.id === game.personaId) || PLAYER_PERSONAS[0];
  const lvl = getCurrentMiniLevelLabel();
  missionBadge.textContent = `${lvl} · ${persona.shortLabel}`;
  latestGuidance = guidance;
  if (objectiveTag) objectiveTag.textContent = `🎯 CURRENT GOAL · ${lvl}`;
  objectiveText.textContent = guidance.whisper;
  if (objectiveWhisper) {
    objectiveWhisper.hidden = !cutsceneOverlay.hidden || !modalBackdrop.hidden;
  }
  // Always highlight the next mission target with a golden 3D waypoint beacon so players never get lost!
  world.setGuidedTarget?.(guidance.targetEntityId || null);
  updateGoalDistance();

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
    lastInteractionTitle = entry.title;
    lastInteractionTakeaway = entry.summary || entry.title;
    hadInteractiveProgress = true;
    checkMiniCheckpoints(notebookId);
    if (entry.codexId && !codexId) codexId = entry.codexId;
  }
  if (codexId && !game.codex.has(codexId)) {
    const card = CODEX_CARDS.find(c => c.id === codexId);
    if (card) {
      game.codex.add(codexId);
      audio.playCodexUnlock();
      awardPoints(`codex:${codexId}`, POINTS_RULES.codexMastery, `Codex #${card.number}`);
      notices.push(`📘 Codex #${card.number}: ${card.title}`);
      if (!lastInteractionTakeaway) {
        lastInteractionTitle = `Codex #${card.number}: ${card.title}`;
        lastInteractionTakeaway = card.mentalModel || card.title;
      }
      hadInteractiveProgress = true;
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
  if (objectiveWhisper) objectiveWhisper.hidden = true;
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
  let lastShotBeatIdx = -1;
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
    if (modalBackdrop.hidden && cutsceneOverlay.hidden) {
      showNextStepCard(cutsceneId === 'opening_drive'
        ? 'Start quick: Level 1.1 takes ~2 minutes. Follow the golden beacon!'
        : '');
    }
  }

  function renderBeat() {
    const beat = cs.beats[beatIdx];
    const shotIdx = Math.min(beatIdx, Math.max(0, shots.length - 1));
    const shot = shots[shotIdx];
    if (shot && beatIdx !== lastShotBeatIdx) {
      lastShotBeatIdx = beatIdx;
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

    // Background-prefetch upcoming cutscene character lines & choice replies for instant (<50ms) playback!
    const upcomingVoiceLines = [];
    for (let li = lineIdx + 1; li < beat.lines.length; li++) {
      const l = beat.lines[li];
      if (l?.speaker && l.speaker !== 'narrator') upcomingVoiceLines.push({ specialistId: l.speaker, text: l.text });
    }
    if (Array.isArray(beat.choices)) {
      for (const ch of beat.choices) {
        if (ch?.reply?.speaker && ch.reply.speaker !== 'narrator') {
          upcomingVoiceLines.push({ specialistId: ch.reply.speaker, text: ch.reply.text });
        }
      }
    }
    const nextBeat = cs.beats[beatIdx + 1];
    if (nextBeat?.lines) {
      for (const l of nextBeat.lines) {
        if (l?.speaker && l.speaker !== 'narrator') upcomingVoiceLines.push({ specialistId: l.speaker, text: l.text });
      }
    }
    audio.prefetchNpcLines?.(upcomingVoiceLines);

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
  const skipping = Boolean(activeCutscene);
  activeCutscene?.finish();
  // Finishing the arrival card is what starts the run, so the skip is reported after it.
  if (skipping) sev1Feature('cutscene-skipped');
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
    return 'https://nishad-sev1-ai.nishad-ai.workers.dev/presence';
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

function getTargetEntityCoords(entityId) {
  if (!entityId) return null;
  const st = STATIONS.find(s => s.id === entityId);
  if (st) return { x: st.position.x, z: st.position.z, name: st.name };
  const person = CAST.find(c => c.id === entityId);
  if (person) return { x: person.position.x, z: person.position.z, name: person.name };
  return null;
}

function compassDirection(dx, dz) {
  const ang = Math.atan2(dx, -dz) * (180 / Math.PI);
  if (ang >= -22.5 && ang < 22.5) return 'North';
  if (ang >= 22.5 && ang < 67.5) return 'NE';
  if (ang >= 67.5 && ang < 112.5) return 'East';
  if (ang >= 112.5 && ang < 157.5) return 'SE';
  if (ang >= 157.5 || ang < -157.5) return 'South';
  if (ang >= -157.5 && ang < -112.5) return 'SW';
  if (ang >= -112.5 && ang < -67.5) return 'West';
  return 'NW';
}

function updateGoalDistance() {
  if (!objectiveDist) return;
  const target = getTargetEntityCoords(latestGuidance?.targetEntityId);
  if (!target) {
    objectiveDist.textContent = '✓ Explore freely';
    if (btnGoalGuide) btnGoalGuide.hidden = true;
    return;
  }
  const pos = world.getPlayerPosition();
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const meters = Math.round(Math.hypot(dx, dz));
  const dir = compassDirection(dx, dz);
  objectiveDist.textContent = meters <= 3
    ? `✨ Right here (${target.name})`
    : `🧭 ${meters}m ${dir} · ${target.name}`;
  if (btnGoalGuide) btnGoalGuide.hidden = meters <= 3;
}

btnGoalHint?.addEventListener('click', () => {
  audio.unlock();
  sev1Feature('hint-used');
  audio.playUiClick();
  const target = getTargetEntityCoords(latestGuidance?.targetEntityId);
  const hint = target
    ? `Kabir (Radio Hint): Follow the golden beacon to ${target.name} — ${latestGuidance.whisper}`
    : `Kabir (Radio Hint): ${latestGuidance?.whisper || 'Explore the bazaar, pontoon, or stage!'}`;
  showToast(hint);
  pushComms(hint);
  audio.speakNpcLine?.('kabir', target ? `Follow the golden beacon to ${target.name}. ${latestGuidance.whisper}` : latestGuidance?.whisper);
});

btnGoalGuide?.addEventListener('click', () => {
  audio.unlock();
  sev1Feature('guide-used');
  audio.playUiClick();
  const target = getTargetEntityCoords(latestGuidance?.targetEntityId);
  if (!target) return;
  world.teleportNear(target.x, target.z);
  updateGoalDistance();
  showToast(`🧭 Walked right up to ${target.name} — press E to interact!`);
});

let lakeHealTicks = 0;
setInterval(() => {
  const pos = world.getPlayerPosition();
  updateGoalDistance();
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
  hideNextStepCard();
  world.setPaused(true);
  actionBtn.hidden = true;
  if (objectiveWhisper) objectiveWhisper.hidden = true;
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
    if (objectiveWhisper) objectiveWhisper.hidden = false;
    const near = world.getNearestInteractable();
    if (near) {
      actionLabel.textContent = near.prompt;
      actionBtn.hidden = false;
    }
    if (hadInteractiveProgress) {
      const learned = lastInteractionTakeaway;
      const learnedTitle = lastInteractionTitle;
      lastInteractionTitle = '';
      lastInteractionTakeaway = '';
      hadInteractiveProgress = false;
      showNextStepCard(learned, learnedTitle);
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
  let lastTakeaway = '';
  let encounterToken = 0;

  function render(tokenFromOpen) {
    if (tokenFromOpen) encounterToken = tokenFromOpen;
    if (encounterToken !== modalToken) return;
    const reactions = person.evidenceReactions || person.clueReactions || {};
    const presentableNotes = [...game.notebook].filter(nid => reactions[nid]);
    const showKabirHint = game.powerUps.has('kabir_ping') && person.blindSpotHint;
    const persona = PLAYER_PERSONAS.find(p => p.id === game.personaId) || PLAYER_PERSONAS[0];
    const personaNote = getPersonaCompanionNote(game.personaId, currentReply);
    const topics = person.topics || [];
    const recommendedTopic =
      topics.find(t => {
        const reqId = t.requiresNotebookId || t.requiresClueId;
        const locked = reqId && !game.notebook.has(reqId);
        const unlocksId = t.unlocksNotebookId || t.unlocksClueId;
        return !locked && unlocksId && !game.notebook.has(unlocksId);
      }) ||
      topics.find(t => {
        const reqId = t.requiresNotebookId || t.requiresClueId;
        return (!reqId || game.notebook.has(reqId)) && !game.awardedActions.has(`topic:${person.id}:${t.id}`);
      });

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
      ${lastTakeaway ? `<div class="takeaway-callout"><strong>💡 Key Takeaway:</strong> ${escapeHtml(lastTakeaway)}</div>` : ''}
      ${personaNote ? `<div class="slot-card" style="margin-bottom:12px;border-color:rgba(251,191,36,0.35);font-size:12.5px;color:#fef3c7"><strong>${persona.icon} ${escapeHtml(persona.label)} Lens:</strong> ${escapeHtml(personaNote)}</div>` : ''}
      ${unlockedBanner ? `<div class="debrief-banner" style="margin-bottom:12px">${escapeHtml(unlockedBanner)}</div>` : ''}
      <div class="eyebrow" style="margin-bottom:7px">Ask ${escapeHtml(person.name)}</div>
      <div class="topic-grid">
        ${topics.map((t) => {
          const reqId = t.requiresNotebookId || t.requiresClueId;
          const locked = reqId && !game.notebook.has(reqId);
          const reqTitle = locked ? NOTEBOOK_ENTRIES[reqId]?.title || reqId : '';
          const asked = game.awardedActions.has(`topic:${person.id}:${t.id}`);
          const isRec = recommendedTopic && recommendedTopic.id === t.id;
          return `
            <button type="button" class="topic-btn ${isRec ? 'recommended' : ''}" data-topic-id="${escapeHtml(t.id)}" ${locked ? 'disabled' : ''}>
              <span>${asked ? '✓ ' : isRec ? '★ ' : ''}${escapeHtml(t.label)}</span>
              <span class="count-pill">${locked ? `Needs note: ${escapeHtml(reqTitle)}` : isRec ? '★ Recommended' : asked ? 'Asked' : `+${POINTS_RULES.topicInsight} pts`}</span>
            </button>
          `;
        }).join('')}
      </div>
      ${presentableNotes.length ? `
        <div class="eyebrow" style="margin-bottom:6px;color:var(--amber)">Show ${escapeHtml(person.name)} Something From Your Notebook</div>
        <div class="clue-present-row">
          ${presentableNotes.map(nid => `
            <button type="button" class="clue-pill-btn" data-present-note="${escapeHtml(nid)}">
              📓 Show: ${escapeHtml(NOTEBOOK_ENTRIES[nid].title)}
            </button>
          `).join('')}
        </div>
      ` : ''}
      <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
        <div class="eyebrow" style="color:var(--sky)">⚡ Or Ask ${escapeHtml(person.name)} Anything in Your Own Words (Live AI · +${POINTS_RULES.liveAiIntuition} pts for sharp thinking)</div>
        <form class="ai-ask-form" id="sp-ai-form">
          <input type="text" id="sp-ai-input" maxlength="280" placeholder="Ask what a word means, or what you think is going on..." autocomplete="off">
          <button type="submit" class="btn-hud primary" id="sp-ai-submit">Ask</button>
        </form>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelector('#btn-replay-voice').addEventListener('click', () => {
      audio.unlock();
      sev1Feature('voice-replay');
      audio.speakNpcLine?.(person.id, currentReply);
    });

    modalSheet.querySelectorAll('[data-topic-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        const topic = person.topics.find(t => t.id === btn.dataset.topicId);
        if (!topic) return;
        currentReply = topic.response;
        audio.speakNpcLine?.(person.id, currentReply);
        awardPoints(`topic:${person.id}:${topic.id}`, POINTS_RULES.topicInsight, `${person.name}`);
        const noteId = topic.unlocksNotebookId || topic.unlocksClueId;
        const notices = awardNotebookAndCodex({
          notebookId: noteId,
          codexId: topic.unlocksCodexId
        });
        lastTakeaway = (noteId && NOTEBOOK_ENTRIES[noteId]?.summary) || '';
        hadInteractiveProgress = true;
        unlockedBanner = notices.join(' · ');
        render();
      });
    });

    modalSheet.querySelectorAll('[data-present-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.unlock();
        const nid = btn.dataset.presentNote;
        const reactions = person.evidenceReactions || person.clueReactions || {};
        const reaction = reactions[nid];
        if (!reaction) return;
        currentReply = reaction.response;
        audio.speakNpcLine?.(person.id, currentReply);
        awardPoints(`cross:${person.id}:${nid}`, POINTS_RULES.crossExamAha, 'Cross-check');
        const noteId = reaction.unlocksNotebookId || reaction.unlocksClueId;
        const notices = awardNotebookAndCodex({
          notebookId: noteId,
          codexId: reaction.unlocksCodexId
        });
        lastTakeaway = (noteId && NOTEBOOK_ENTRIES[noteId]?.summary) || '';
        hadInteractiveProgress = true;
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
      sev1Feature('npc-chat');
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
  // Start realistic Deepgram Aura-2 greeting AFTER openModal clears any prior voice,
  // and prefetch this character's unlocked topic responses so clicking a prompt plays instantaneously!
  audio.speakNpcLine?.(person.id, person.greeting);
  const unlockedTopics = (person.topics || [])
    .filter(t => !(t.requiresNotebookId || t.requiresClueId) || game.notebook.has(t.requiresNotebookId || t.requiresClueId))
    .slice(0, 3)
    .map(t => ({ specialistId: person.id, text: t.response }));
  audio.prefetchNpcLines?.(unlockedTopics);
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
          <div class="sb-label">Leela’s Checkout Screen</div>
          <div class="sb-val ${s1.views.till?.startsWith('Paid') ? 'ok' : ''}">${escapeHtml(s1.views.till)}</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Bank’s Record (${capturesCount} charge${capturesCount === 1 ? '' : 's'})</div>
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
          <div class="sb-label">Connections</div>
          <div class="sb-val ${s2.wanUp ? 'ok' : 'bad'}">Outside internet (WAN): ${s2.wanUp ? 'UP' : 'DOWN'}<br>Camp Wi-Fi (LAN): ${s2.lanUp ? 'UP' : 'DOWN'}</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Ticket Check</div>
          <div class="sb-val ${s2.integrityBreached ? 'bad' : 'ok'}">${s2.integrityBreached ? 'A COPY GOT IN' : 'ALL CLEAR'}</div>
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
          <div class="sb-label">Outside Internet (WAN)</div>
          <div class="sb-val bad">CABLE UNPLUGGED</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Stage Boot</div>
          <div class="sb-val ${s3.booted ? 'ok' : ''}">${s3.booted ? 'BOOTED OK' : 'POWERED OFF'}</div>
        </div>
        <div class="screen-box">
          <div class="sb-label">Offline Trials</div>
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
  let lastTakeaway = '';
  let allowChapterPreview = false;

  function render() {
    const relevantActions = station.inspectActions.filter(a => !a.missionId || a.missionId === game.missionId);
    const otherActions = station.inspectActions.filter(a => a.missionId && a.missionId !== game.missionId);

    // Linear chapter gating: keep future-chapter terminals cleanly locked until their chapter starts
    // so players never stumble into confusing Mission 2/3 screens while solving Mission 1!
    if (relevantActions.length === 0 && otherActions.length > 0 && !allowChapterPreview) {
      const ownerMission = MISSIONS.find(m => m.id === otherActions[0].missionId);
      const curTarget = getTargetEntityCoords(latestGuidance?.targetEntityId);
      modalSheet.innerHTML = `
        <div class="sheet-head">
          <div>
            <div class="eyebrow">🔒 OPENS IN CHAPTER ${ownerMission ? ownerMission.number : ''} · ${escapeHtml(ownerMission ? ownerMission.title : 'Later Chapter')}</div>
            <h2 id="modal-title">${escapeHtml(station.name)}</h2>
          </div>
          <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
        </div>
        <div class="dialogue-box" style="margin-bottom:14px">
          <strong>Not active yet!</strong><br>
          Right now you’re solving <strong>${escapeHtml(currentMission().title)}</strong> (${escapeHtml(getCurrentMiniLevelLabel())}).
          Finish your current mystery first so every concept clicks in order — then you’ll come right back here for <strong>${escapeHtml(ownerMission ? ownerMission.title : 'the next chapter')}</strong>!
        </div>
        <div class="takeaway-callout">
          <strong>📍 Your Current Step:</strong> ${escapeHtml(latestGuidance?.whisper || currentMission().objective)}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          ${curTarget ? `<button type="button" class="btn-hud primary" id="btn-gate-walk">🧭 Walk to ${escapeHtml(curTarget.name)} →</button>` : ''}
          <button type="button" class="btn-hud" id="btn-gate-peek">Peek anyway</button>
        </div>
      `;
      modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
      modalSheet.querySelector('#btn-gate-walk')?.addEventListener('click', () => {
        audio.unlock();
        audio.playUiClick();
        closeModal();
        if (curTarget) {
          world.teleportNear(curTarget.x, curTarget.z);
          updateGoalDistance();
          showToast(`🧭 Walked right up to ${curTarget.name} — press E to interact!`);
        }
      });
      modalSheet.querySelector('#btn-gate-peek')?.addEventListener('click', () => {
        allowChapterPreview = true;
        render();
      });
      return;
    }

    const actionsToShow = relevantActions.length ? relevantActions : station.inspectActions;
    const isRiskyAction = (id) => /scan_again|wave_everyone|paint|replicas|cloud_habit/i.test(id);
    const isRewindAction = (act) => Boolean(act.simCommands?.some(c => c.method === 'rewind'));
    const isOptionalExplore = (id) => /save_checkpoint|try_scan_again|try_changed_amount|replay_webhooks|honest_unresolved|paint|replicas|wave_everyone|cloud_habit|race_two_scanners|isolated_lane/i.test(id);

    const needsM1Rewind = game.missionId === 'm1_chai_100' && sims.m1_chai_100.getState().captures.length > 1;
    const needsM2Rewind = game.missionId === 'm2_frozen_gates' && Boolean(sims.m2_frozen_gates.getState().integrityBreached);
    const needsTimelineRewind = needsM1Rewind || needsM2Rewind;
    const m3NeedsArch = game.missionId === 'm3_offline_stage' && !sims.m3_offline_stage.getState().architecture;

    const unlockedActions = actionsToShow.filter(act => {
      const reqId = act.requiresNotebookId || act.requiresClueId;
      return !reqId || game.notebook.has(reqId) || (needsTimelineRewind && isRewindAction(act));
    });
    const lockedActions = actionsToShow.filter(act => !unlockedActions.includes(act));

    const primaryActions = unlockedActions.filter(act =>
      !isOptionalExplore(act.id) || (needsTimelineRewind && isRewindAction(act))
    );
    const deepDiveActions = unlockedActions.filter(act => !primaryActions.includes(act));

    const recommendedAct =
      (needsTimelineRewind ? unlockedActions.find(isRewindAction) : null) ||
      (m3NeedsArch ? primaryActions.find(act => act.simCommands?.some(c => c.method === 'configureArchitecture')) : null) ||
      primaryActions.find(act => {
        const unlocksId = act.unlocksNotebookId || act.unlocksClueId;
        return !isRewindAction(act) && unlocksId && !game.notebook.has(unlocksId);
      }) ||
      primaryActions.find(act => !isRewindAction(act) && !game.doneActions.has(`${station.id}:${act.id}`)) ||
      unlockedActions.find(act => !isRiskyAction(act.id) && !game.doneActions.has(`${station.id}:${act.id}`));

    // Visual KISS linear step trail for the current chapter so players always see where they are
    const curM = currentMission();
    const stepDots = (curM.steps || []).slice(0, 6).map((st, idx) => {
      const done = game.notebook.has(st.doneWhenNotebookId);
      const active = latestGuidance?.stage === st.id;
      return `<span class="step-pill ${done ? 'done' : active ? 'active' : ''}">${done ? '✓' : idx + 1}</span>`;
    }).join('<span class="step-arrow">→</span>');

    const renderActionButton = (act) => {
      const reqId = act.requiresNotebookId || act.requiresClueId;
      const locked = reqId && !game.notebook.has(reqId);
      const done = game.doneActions.has(`${station.id}:${act.id}`);
      const isRisky = isRiskyAction(act.id);
      const isRec = recommendedAct && recommendedAct.id === act.id;
      return `
        <button type="button" class="topic-btn ${isRisky ? 'danger-opt' : isRec ? 'recommended' : ''}" data-act-id="${escapeHtml(act.id)}" ${locked ? 'disabled' : ''}>
          <span>${done ? '✓ ' : isRec ? '★ ' : '▶ '}${escapeHtml(act.label)}</span>
          <span class="count-pill">${locked ? `Unlocks after: ${escapeHtml(NOTEBOOK_ENTRIES[reqId]?.title || reqId)}` : isRec ? '★ Next Step' : done ? 'Done' : `+${POINTS_RULES.stationProbe} pts`}</span>
        </button>
      `;
    };

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">⚡ ${escapeHtml(getCurrentMiniLevelLabel())} · ${escapeHtml(curM.title)}</div>
          <h2 id="modal-title">${escapeHtml(station.name)}</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      ${stepDots ? `<div class="step-trail" aria-label="Chapter progress">${stepDots}</div>` : ''}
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
        ${lastTakeaway ? `<div class="takeaway-callout"><strong>💡 Key Takeaway:</strong> ${escapeHtml(lastTakeaway)}</div>` : ''}
        ${(() => {
          const p = PLAYER_PERSONAS.find(x => x.id === game.personaId);
          const note = getPersonaCompanionNote(game.personaId, `${activeResult.resultTitle} ${activeResult.resultBody}`);
          return note && p ? `<div class="slot-card" style="margin-bottom:12px;border-color:rgba(251,191,36,0.35);font-size:12.5px;color:#fef3c7"><strong>${p.icon} ${escapeHtml(p.label)} Lens:</strong> ${escapeHtml(note)}</div>` : '';
        })()}
      ` : ''}
      ${primaryActions.length ? `
        <div class="eyebrow" style="margin-bottom:7px;color:var(--amber)">Your Next Step Here</div>
        <div class="topic-grid">
          ${primaryActions.map(renderActionButton).join('')}
        </div>
      ` : ''}
      ${deepDiveActions.length ? `
        <details class="deep-dive-drawer" ${primaryActions.length === 0 ? 'open' : ''}>
          <summary>🧪 Optional Experiments &amp; Deep Dives (${deepDiveActions.length})</summary>
          <div class="topic-grid" style="margin-top:8px">
            ${deepDiveActions.map(renderActionButton).join('')}
          </div>
        </details>
      ` : ''}
      ${lockedActions.length ? `
        <details class="deep-dive-drawer locked-drawer">
          <summary>🔒 ${lockedActions.length} upcoming step${lockedActions.length === 1 ? '' : 's'} unlock as you investigate</summary>
          <div class="topic-grid" style="margin-top:8px">
            ${lockedActions.map(renderActionButton).join('')}
          </div>
        </details>
      ` : ''}
      ${station.id === 'packing_table' && game.missionId === 'm3_offline_stage' ? renderPackingTableControls() : ''}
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
          showPointsPop('-20% STABILITY · Ouch, that would hurt in production. Rewind or change course', true);
        } else {
          awardPoints(`probe:${station.id}:${act.id}`, POINTS_RULES.stationProbe, 'Field evidence');
        }

        lastSimOutput = simRes?.message || simRes?.reason || simRes?.outcome || (simRes?.passed === true ? 'Trial passed!' : '');
        const blockedBySetupOrBrokenTimeline = Boolean(
          simRes?.needsArchitecture ||
          (isRewind && simRes?.ok === false) ||
          (act.id === 'retry_same_key' && sims.m1_chai_100.getState().captures.length > 1) ||
          (act.id === 'open_gate_and_run' && sims.m2_frozen_gates.getState().integrityBreached)
        );
        const noteId = blockedBySetupOrBrokenTimeline ? null : (act.unlocksNotebookId || act.unlocksClueId);
        const notices = noteId || (!blockedBySetupOrBrokenTimeline && act.unlocksCodexId)
          ? awardNotebookAndCodex({
              notebookId: noteId,
              codexId: blockedBySetupOrBrokenTimeline ? null : act.unlocksCodexId
            })
          : [];
        lastTakeaway = (noteId && NOTEBOOK_ENTRIES[noteId]?.summary) || '';
        if (notices.length || !blockedBySetupOrBrokenTimeline) hadInteractiveProgress = true;
        unlockedBanner = notices.join(' · ');

        updateHud();
        persistState();
        const justWon = checkMissionCompletion(targetMissionId);
        if (!justWon) render();
      });
    });

    // Interactive custom Packing Table architecture builder for Mission 3
    modalSheet.querySelector('#btn-run-custom-arch')?.addEventListener('click', () => {
      sev1Feature('custom-arch-run');
      const config = {};
      for (const key of Object.keys(ARCHITECTURE_OPTIONS)) {
        const sel = modalSheet.querySelector(`#arch-${key}`);
        if (!sel || !sel.value) {
          showToast('Pick a design for all six layers before you boot the stage.');
          return;
        }
        config[key] = sel.value;
      }
      sims.m3_offline_stage.configureArchitecture(config);
      const outcome = sims.m3_offline_stage.runAllTrials();
      if (outcome.allPassed) {
        activeResult = {
          resultTitle: 'All 6 Offline Trials Passed!',
          resultBody: 'Tomorrow’s hillside stage booted cleanly with the internet cable unplugged, and it came through all six trials without telling a single lie.'
        };
        checkMissionCompletion('m3_offline_stage');
      } else {
        audio.playTrapAlert();
        triggerFeedback('damage');
        game.stabilityRevealed = true;
        game.stability = Math.max(20, game.stability - 20);
        const faultTitle = id => MISSION3_FAULTS.find(f => f.id === id)?.title || String(id).replace(/_/g, ' ');
        const failedNames = Object.values(outcome.results || {}).filter(r => !r.passed).map(r => `${faultTitle(r.faultId)}: ${r.symptom}`).join(' · ');
        activeResult = {
          resultTitle: 'Offline Trials Found Weak Spots',
          resultBody: failedNames || 'Something on your packing table still leans on the cloud. Adjust the design and try again.'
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
  const layerLabels = {
    powerAndDns: 'Power, names & clock',
    offlineRegistry: 'Where software comes from',
    localAuth: 'Who gets backstage',
    durableStore: 'Where data waits safely',
    opsAndBackup: 'Backups & disk space',
    moneyBoundary: 'Taking payment'
  };
  return `
    <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
      <div class="eyebrow" style="margin-bottom:8px;color:var(--mint)">🛠️ Build Your No-Cloud Stage (Packing Table)</div>
      <div class="slot-grid">
        ${Object.entries(ARCHITECTURE_OPTIONS).map(([key, spec]) => `
          <div class="slot-card">
            <label for="arch-${escapeHtml(key)}">${escapeHtml(layerLabels[key] || key)}</label>
            <select id="arch-${escapeHtml(key)}">
              <option value="">— Pick a design —</option>
              ${Object.entries(spec.options).map(([optId, opt]) => `
                <option value="${escapeHtml(optId)}" ${curArch[key] === optId ? 'selected' : ''}>${escapeHtml(opt.label)}</option>
              `).join('')}
            </select>
          </div>
        `).join('')}
      </div>
      <button type="button" class="btn-hud primary" id="btn-run-custom-arch" style="width:100%;justify-content:center;padding:12px">
        ⚡ Boot the Stage &amp; Run All 6 Offline Trials
      </button>
    </div>
  `;
}

// 3. Pocket Notebook (Claim · Evidence · Remaining Doubt + Discarded Timeline Log!)
function openNotebookModal() {
  sev1Feature('notebook-opened');
  openModal(() => {
    const entries = [...game.notebook].map(id => NOTEBOOK_ENTRIES[id]).filter(Boolean);
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">POCKET NOTEBOOK · WHAT WE THINK / WHAT WE SAW / STILL UNSURE (TAB)</div>
          <h2 id="modal-title">📓 Field Notes (${entries.length})</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      ${entries.length === 0
        ? '<div class="dialogue-box">Your notebook is empty. Wander over to Leela’s chai stall or have a chat with Kabir to jot down your first clue.</div>'
        : `<div class="notebook-grid">${entries.map(e => `
          <div class="nb-card">
            <div class="eyebrow">${escapeHtml(e.missionId)} · ${escapeHtml(e.title)}</div>
            <p style="margin:6px 0 4px;font-size:13px"><strong>What we think:</strong> ${escapeHtml(e.claim)}</p>
            <p style="margin:0 0 4px;font-size:12.5px;color:var(--mint)"><strong>What we saw:</strong> ${escapeHtml(e.evidence)}</p>
            <p style="margin:0;font-size:12px;color:var(--amber)"><strong>Still wondering:</strong> ${escapeHtml(e.remainingDoubt)}</p>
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
    const existingSave = loadSavedState();
    const saveMission = existingSave ? MISSIONS.find(m => m.id === existingSave.missionId) : null;
    const saveSummary = existingSave
      ? `Saved: Ch. ${saveMission?.number || 1} (${saveMission?.title || 'Monsoon Lake'}) · ${Array.isArray(existingSave.notebook) ? existingSave.notebook.length : 0} notes · ${existingSave.score || 0} pts`
      : 'Refreshing starts a brand-new run. Save manually here anytime to resume later.';

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">SOUNDCHECK AT MONSOON LAKE · MENU</div>
          <h2 id="modal-title">Save, Chapters &amp; Map</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>

      <div class="slot-card" style="margin-bottom:14px;border-color:rgba(251,191,36,0.45)">
        <div class="eyebrow" style="margin-bottom:6px;color:var(--amber)">💾 Manual Save &amp; Load</div>
        <div style="font-size:12.5px;color:#cbd5e1;margin-bottom:10px">${escapeHtml(saveSummary)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-hud primary" id="menu-save-game">💾 Save Progress</button>
          <button type="button" class="btn-hud" id="menu-load-game" ${existingSave ? '' : 'disabled'}>📂 Load Saved Game</button>
          <button type="button" class="btn-hud" id="menu-reset">↺ Restart Fresh</button>
        </div>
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
        <button type="button" class="topic-btn" data-jump="pontoon"><span>🌊 Lake Pontoon</span><span class="count-pill">Ira &amp; Payments</span></button>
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
        <a class="btn-hud primary" href="/sev2/" style="text-decoration:none">🌧️ Play SEV-2: Triple Point (Pune × SF × NYC FinTech Python IDE) →</a>
        <button type="button" class="btn-hud" id="menu-gfx-mode">${(() => {
          const m = (() => { try { return localStorage.getItem('nishad_sev1_gfx_mode'); } catch (_) { return null; } })()
            || ((window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 820) ? 'phone' : 'desktop');
          return m === 'phone' ? '📱 Graphics: Phone (Fast · Full Textures)' : '🖥️ Graphics: Desktop (Full Density)';
        })()}</button>
        <button type="button" class="btn-hud" id="menu-voices">${audio.isVoiceEnabled?.() ? '🎙️ Human Voices: ON' : '🎙️ Human Voices: OFF'}</button>
        <button type="button" class="btn-hud" id="menu-family">${game.familyFriendly ? '🌿 Family-Friendly: ON' : '🍸 Ambient Dusk Props: Default'}</button>
        <button type="button" class="btn-hud" id="menu-sky">${game.mood === 'dusk' ? '🌅 Switch to Sunrise' : '🌙 Switch to Dusk'}</button>
        <button type="button" class="btn-hud" id="menu-contrast">${game.highContrast ? '◐ High Contrast: ON' : '◐ High Contrast: OFF'}</button>
        <button type="button" class="btn-hud" id="menu-replay-intro">🎬 Replay Opening Drive</button>
        <button type="button" class="btn-hud" id="menu-notebook">📓 Notebook</button>
        <button type="button" class="btn-hud" id="menu-powerups">⚡ Power-Ups (${availablePoints()} pts)</button>
        <button type="button" class="btn-hud" id="menu-debrief">📊 Staff Rubric</button>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelector('#menu-save-game').addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      const savedOk = saveGameManually();
      if (savedOk) {
        sev1Feature('save-game');
        showToast('💾 Progress saved! Use “Load Saved Game” in Menu anytime.');
        openMenuModal();
      } else {
        showToast('Could not save to browser storage.');
      }
    });
    modalSheet.querySelector('#menu-load-game').addEventListener('click', () => {
      audio.unlock();
      audio.playUiClick();
      if (restoreSev1Game()) {
        beginSev1Run(true);
        sev1Feature('save-loaded');
        closeModal();
        showToast(`📂 Loaded saved game — ${currentMission().title} (${getCurrentMiniLevelLabel()})!`);
      }
    });
    modalSheet.querySelector('#menu-persona').addEventListener('change', (e) => {
      game.personaId = e.target.value;
      sev1Feature('persona-changed');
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
        sev1Feature('fast-travel');
        world.teleportNear(z.position.x, z.position.z);
        closeModal();
        showToast(`Walked to ${z.name}`);
      });
    });
    modalSheet.querySelectorAll('[data-select-mission]').forEach((btn) => {
      btn.addEventListener('click', () => {
        game.missionId = btn.dataset.selectMission;
        sev1Feature('chapter-jump');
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
    modalSheet.querySelector('#menu-gfx-mode').addEventListener('click', () => {
      const cur = (() => { try { return localStorage.getItem('nishad_sev1_gfx_mode'); } catch (_) { return null; } })()
        || ((window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 820) ? 'phone' : 'desktop');
      const next = cur === 'phone' ? 'desktop' : 'phone';
      try { localStorage.setItem('nishad_sev1_gfx_mode', next); } catch (_) {}
      sev1Feature('phone-mode-toggled');
      // The reload starts a fresh run (auto-save is off), so this is a restart, not a drop-off.
      sev1Run.end('restart');
      window.location.reload();
    });
    modalSheet.querySelector('#menu-voices').addEventListener('click', () => {
      sev1Feature('voices-toggled');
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
    modalSheet.querySelector('#menu-replay-intro').addEventListener('click', () => {
      sev1Feature('intro-replayed');
      playCutscene('opening_drive');
    });
    modalSheet.querySelector('#menu-notebook').addEventListener('click', openNotebookModal);
    modalSheet.querySelector('#menu-powerups').addEventListener('click', openPowerUpsModal);
    modalSheet.querySelector('#menu-debrief').addEventListener('click', openDebriefModal);
    modalSheet.querySelector('#menu-reset').addEventListener('click', () => {
      sev1Run.end('restart');
      window.location.reload();
    });
  });
}

// 5. Power-Ups & Scoreboard Modal
function openPowerUpsModal() {
  sev1Feature('powerups-opened');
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
        if (pu.id === 'signal_lens') world.setLabelsMinimal?.(false);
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
  sev1Feature('codex-opened');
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

// Unlock Web Audio & Neural Voices on iPhone Safari (touchend/click) and Desktop (pointerdown/keydown),
// and keep a lightweight recovery hook so iOS Safari's 'interrupted' audio state resumes seamlessly on the next tap.
function ensureAudioUnlockedOnGesture() {
  if (!audio.isMuted()) audio.unlock();
}
window.addEventListener('touchend', ensureAudioUnlockedOnGesture, { passive: true });
window.addEventListener('click', ensureAudioUnlockedOnGesture, { passive: true });
window.addEventListener('pointerdown', ensureAudioUnlockedOnGesture, { passive: true });
window.addEventListener('keydown', ensureAudioUnlockedOnGesture, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !audio.isMuted()) {
    audio.unlock();
  }
});

// Top HUD Listeners
kpiScoreBtn.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openPowerUpsModal(); });
kpiNotebookBtn.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openNotebookModal(); });
btnOpenCodex.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openCodexModal(); });
btnOpenMenu.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openMenuModal(); });
btnToggleAudio.addEventListener('click', () => {
  audio.unlock();
  audio.toggleMute();
  if (audio.isMuted()) sev1Feature('audio-muted');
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
  if (objectiveWhisper) objectiveWhisper.hidden = true;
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
      beginSev1Arrival();
      world.setPaused(false);
      updateHud();
      persistState();
    }
  };
  csActions.innerHTML = `
    <button type="button" class="btn-hud primary" id="cs-start-sound">🎧 Turn On Radio &amp; Drive In →</button>
  `;
  // Pre-warm Kabir's first spoken line while the arrival card is onscreen so it plays with zero lag!
  const firstKabir = cs.beats?.[0]?.lines?.find(l => l.speaker === 'kabir');
  if (firstKabir) audio.prefetchNpcLines?.([{ specialistId: 'kabir', text: firstKabir.text }]);
  csActions.querySelector('#cs-start-sound').addEventListener('click', () => {
    beginSev1Arrival();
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
