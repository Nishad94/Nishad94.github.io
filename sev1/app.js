// Root Cause Wilds v2 · Career Ladder (SWE-1 -> Staff), Progressive HUD, Visceral Feedback, Points & Audio
import {
  GAME_META,
  ZONES,
  CLUES,
  CODEX_CARDS,
  SPECIALISTS,
  STATIONS,
  WILDLIFE,
  SQUAD_BOTS,
  HYPOTHESIS_SLOTS,
  MITIGATION_PLANS,
  POINTS_RULES,
  POWER_UPS,
  CAREER_LEVELS,
  evaluateResolution,
  evaluateAiIntuition,
  getNextGuidance,
  evaluateSwe1Resolution,
  getSwe1Guidance
} from './scenario.js';
import { createCampusWorld } from './world.js';
import { createSoundEngine } from './audio.js';

const SAVE_KEY = 'nishad_sev1_save_v3';
const LEGACY_SAVE_KEY = 'nishad_sev1_save_v1';
const SWE1_DATA = CAREER_LEVELS.find(l => l.id === 'swe1_cache_stampede');

const L1_BOT_COMMS = {
  koda: [
    'Koda: Checkout traffic is flat at 1,200 req/s, yet p99 is over 3 seconds!',
    'Koda: Biscuit says hi. Best incident teammate so far.'
  ],
  juno: [
    'Juno: Kafka is completely calm — zero lag, zero rebalances. Look elsewhere!',
    'Juno: Nimbus is napping on the warm glass. Streaming is healthy.'
  ],
  taro: [
    'Taro: PostgreSQL CPU is pinned at 98% from repeated product lookups!',
    'Taro: Something stopped absorbing reads before they hit the database.'
  ]
};

const L1_STAFF_HINTS = {
  priya_pm: 'Priya knows traffic is normal — ask what deployed right before the slowdown.',
  devon_payments: 'Ask Devon how checkout looks up products and what env var changed in the last config deploy.',
  carlos_sre: 'Ask Carlos what query is pegging PostgreSQL CPU and how to prevent a repeat cache stampede.',
  maya_kafka: 'Maya can help you quickly rule Kafka out — ruling systems out fast is great Staff triage.'
};

function makeEmptyLevelState() {
  return {
    solved: false,
    stability: 100,
    stabilityRevealed: false,
    exposureMillions: GAME_META.initialExposureMillions,
    exposureRevealed: false,
    talkedToPriya: false,
    hypothesis: { symptom: '', cause: '', trigger: '', amplification: '', sideEffect: '' },
    selectedPlanId: ''
  };
}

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
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
    // Seamlessly migrate existing v1 Phantom Charge saves into Level 2
    const legacyRaw = localStorage.getItem(LEGACY_SAVE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy && typeof legacy === 'object') {
        const l2 = makeEmptyLevelState();
        l2.solved = Boolean(legacy.solved);
        if (Number.isFinite(legacy.exposureMillions)) l2.exposureMillions = legacy.exposureMillions;
        l2.exposureRevealed = Boolean(legacy.clues?.length >= 2 || legacy.solved);
        if (legacy.hypothesis && typeof legacy.hypothesis === 'object') {
          l2.hypothesis = { ...l2.hypothesis, ...legacy.hypothesis };
        }
        l2.selectedPlanId = legacy.selectedPlanId || '';
        return {
          started: Boolean(legacy.started),
          levelId: 'staff_phantom_charge',
          completedLevels: legacy.solved ? ['staff_phantom_charge'] : [],
          calmScore: Number.isFinite(legacy.calmScore) ? legacy.calmScore : 0,
          pressureMode: legacy.pressureMode === 'realtime' ? 'realtime' : 'calm',
          botCount: Number.isFinite(legacy.botCount) ? legacy.botCount : 2,
          mood: legacy.mood === 'twilight' ? 'twilight' : 'golden',
          clues: Array.isArray(legacy.clues) ? legacy.clues : [],
          codex: Array.isArray(legacy.codex) ? legacy.codex : [],
          inspectedActions: Array.isArray(legacy.inspectedActions) ? legacy.inspectedActions : [],
          levels: { swe1_cache_stampede: makeEmptyLevelState(), staff_phantom_charge: l2 }
        };
      }
    }
    return null;
  } catch (_) {
    return null;
  }
}

const saved = loadSavedState();

function hydrateLevelState(id) {
  const src = saved?.levels?.[id] || (saved?.levelId === id ? saved : null);
  const base = makeEmptyLevelState();
  if (!src) return base;
  return {
    solved: Boolean(src.solved || saved?.completedLevels?.includes(id)),
    stability: Number.isFinite(src.stability) ? src.stability : 100,
    stabilityRevealed: Boolean(src.stabilityRevealed),
    exposureMillions: Number.isFinite(src.exposureMillions) ? src.exposureMillions : GAME_META.initialExposureMillions,
    exposureRevealed: Boolean(src.exposureRevealed),
    talkedToPriya: Boolean(src.talkedToPriya),
    hypothesis: { ...base.hypothesis, ...(src.hypothesis && typeof src.hypothesis === 'object' ? src.hypothesis : {}) },
    selectedPlanId: src.selectedPlanId || ''
  };
}

const initialLevelId = saved?.levelId === 'staff_phantom_charge' ? 'staff_phantom_charge' : 'swe1_cache_stampede';
const initialLevelStates = {
  swe1_cache_stampede: hydrateLevelState('swe1_cache_stampede'),
  staff_phantom_charge: hydrateLevelState('staff_phantom_charge')
};
const activeInit = initialLevelStates[initialLevelId];

const game = {
  started: Boolean(saved?.started),
  levelId: initialLevelId,
  levels: initialLevelStates,
  completedLevels: new Set(Array.isArray(saved?.completedLevels) ? saved.completedLevels : []),
  solved: activeInit.solved,
  stability: activeInit.stability,
  stabilityRevealed: activeInit.stabilityRevealed,
  exposureMillions: activeInit.exposureMillions,
  exposureRevealed: activeInit.exposureRevealed,
  talkedToPriya: activeInit.talkedToPriya,
  calmScore: Number.isFinite(saved?.calmScore) ? saved.calmScore : 0,
  score: Number.isFinite(saved?.score) ? saved.score : 0,
  spentPoints: Number.isFinite(saved?.spentPoints) ? saved.spentPoints : 0,
  awardedActions: new Set(Array.isArray(saved?.awardedActions) ? saved.awardedActions : []),
  powerUps: new Set(Array.isArray(saved?.powerUps) ? saved.powerUps : []),
  pressureMode: saved?.pressureMode === 'realtime' ? 'realtime' : 'calm',
  botCount: Number.isFinite(saved?.botCount) ? saved.botCount : 2,
  mood: saved?.mood === 'twilight' ? 'twilight' : 'golden',
  clues: new Set(Array.isArray(saved?.clues) ? saved.clues : []),
  codex: new Set(Array.isArray(saved?.codex) ? saved.codex : []),
  inspectedActions: new Set(Array.isArray(saved?.inspectedActions) ? saved.inspectedActions : []),
  hypothesis: { ...activeInit.hypothesis },
  selectedPlanId: activeInit.selectedPlanId,
  aiHistoryBySpecialist: {},
  commsLog: [],
  lastResolution: null
};

function isSwe1() {
  return game.levelId === 'swe1_cache_stampede';
}

function activeClueMap() {
  return isSwe1() ? SWE1_DATA.clues : CLUES;
}

function activeCodexList() {
  return isSwe1() ? SWE1_DATA.codex : CODEX_CARDS;
}

function activeHypothesisSlots() {
  return isSwe1() ? SWE1_DATA.hypothesisSlots : HYPOTHESIS_SLOTS;
}

function activeMitigationPlans() {
  return isSwe1() ? SWE1_DATA.mitigationPlans : MITIGATION_PLANS;
}

function activeLevelClueIds() {
  const map = activeClueMap();
  return [...game.clues].filter(id => Boolean(map[id]));
}

function activeLevelCodexIds() {
  const valid = new Set(activeCodexList().map(c => c.id));
  return [...game.codex].filter(id => valid.has(id));
}

function availablePoints() {
  return Math.max(0, game.score - game.spentPoints);
}

function syncCurrentLevelToStore() {
  game.levels[game.levelId] = {
    solved: game.solved,
    stability: game.stability,
    stabilityRevealed: game.stabilityRevealed,
    exposureMillions: Number(game.exposureMillions.toFixed(2)),
    exposureRevealed: game.exposureRevealed,
    talkedToPriya: game.talkedToPriya,
    hypothesis: { ...game.hypothesis },
    selectedPlanId: game.selectedPlanId
  };
}

function persistState() {
  syncCurrentLevelToStore();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      started: game.started,
      levelId: game.levelId,
      levels: game.levels,
      completedLevels: [...game.completedLevels],
      calmScore: game.calmScore,
      score: game.score,
      spentPoints: game.spentPoints,
      awardedActions: [...game.awardedActions],
      powerUps: [...game.powerUps],
      pressureMode: game.pressureMode,
      botCount: game.botCount,
      mood: game.mood,
      clues: [...game.clues],
      codex: [...game.codex],
      inspectedActions: [...game.inspectedActions]
    }));
  } catch (_) {}
}

// Audio Engine
const audio = createSoundEngine();

// DOM
const viewport = document.getElementById('viewport');
const labelLayer = document.getElementById('label-layer');
const feedbackVignette = document.getElementById('feedback-vignette');
const missionBanner = document.getElementById('mission-banner');
const mbEyebrow = document.getElementById('mb-eyebrow');
const mbTitle = document.getElementById('mb-title');
const mbSub = document.getElementById('mb-sub');
const rankBadge = document.getElementById('rank-badge');
const zoneIndicator = document.getElementById('zone-indicator');
const objectiveText = document.getElementById('objective-text');
const kpiStability = document.getElementById('kpi-stability');
const stabFill = document.getElementById('stab-fill');
const statStability = document.getElementById('stat-stability');
const kpiScoreBtn = document.getElementById('kpi-score-btn');
const statScore = document.getElementById('stat-score');
const kpiClues = document.getElementById('kpi-clues');
const statClues = document.getElementById('stat-clues');
const kpiExposure = document.getElementById('kpi-exposure');
const exposureLabel = document.getElementById('exposure-label');
const statExposure = document.getElementById('stat-exposure');
const btnOpenBoard = document.getElementById('btn-open-board');
const boardReadyPill = document.getElementById('board-ready-pill');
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

// Visceral GTA/COD feedback pulses
let vignetteTimer = null;
function triggerFeedback(kind) {
  feedbackVignette.className = 'feedback-vignette ' + (
    kind === 'damage' ? 'hit-damage' : kind === 'heal' ? 'hit-heal' : 'hit-positive'
  );
  clearTimeout(vignetteTimer);
  vignetteTimer = setTimeout(() => {
    feedbackVignette.className = 'feedback-vignette';
  }, kind === 'damage' ? 520 : 380);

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
  if (game.started && modalBackdrop.hidden) {
    radioWhisperText.textContent = text;
    radioWhisper.hidden = false;
    clearTimeout(radioTimer);
    radioTimer = setTimeout(() => { radioWhisper.hidden = true; }, 7000);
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
  specialists: SPECIALISTS,
  stations: STATIONS,
  wildlife: WILDLIFE,
  squadBots: SQUAD_BOTS,
  onInteract: handleInteract,
  onFootstep: (surface) => audio.playFootstep(surface)
});

world.setMood(game.mood);
world.setBotCount(game.botCount);
world.setLabelsMinimal?.(true);
if (game.powerUps.has('espresso_sprint')) world.setSpeedMultiplier?.(1.4);

function switchLevel(nextLevelId, openWelcome = false) {
  if (nextLevelId !== 'swe1_cache_stampede' && nextLevelId !== 'staff_phantom_charge') return;
  syncCurrentLevelToStore();
  game.levelId = nextLevelId;
  const restored = game.levels[nextLevelId] || makeEmptyLevelState();
  game.solved = Boolean(restored.solved || game.completedLevels.has(nextLevelId));
  game.stability = restored.stability;
  game.stabilityRevealed = restored.stabilityRevealed;
  game.exposureMillions = restored.exposureMillions;
  game.exposureRevealed = restored.exposureRevealed;
  game.talkedToPriya = restored.talkedToPriya;
  game.hypothesis = { ...makeEmptyLevelState().hypothesis, ...restored.hypothesis };
  game.selectedPlanId = restored.selectedPlanId || '';
  game.lastResolution = null;
  updateHud();
  persistState();
  if (openWelcome) openWelcomeModal();
  else showToast(isSwe1() ? 'Switched to Level 1 (SWE-1 · Cache Stampede)' : 'Switched to Level 2 (Senior/Staff · Phantom Charge)');
}

function updateHud() {
  const clueIds = activeLevelClueIds();
  const codexIds = activeLevelCodexIds();
  const totalClues = Object.keys(activeClueMap()).length;
  const totalCodex = activeCodexList().length;

  const currentRank = game.completedLevels.has('staff_phantom_charge')
    ? 'STAFF'
    : game.completedLevels.has('swe1_cache_stampede') || !isSwe1()
      ? 'SWE-2'
      : 'SWE-1';
  rankBadge.textContent = currentRank;

  const guidance = isSwe1()
    ? getSwe1Guidance({ clues: clueIds, solved: game.solved })
    : getNextGuidance({ clues: clueIds, codex: codexIds, solved: game.solved, talkedToPriya: game.talkedToPriya });

  objectiveText.textContent = guidance.whisper;
  world.setGuidedTarget?.(game.powerUps.has('trace_lens') ? guidance.targetEntityId : null);

  // Progressive disclosure: HUD starts clean & grows slowly with progress!
  kpiStability.hidden = !game.stabilityRevealed && game.stability >= 100;
  stabFill.style.width = `${Math.max(0, Math.min(100, game.stability))}%`;
  statStability.textContent = `${Math.round(game.stability)}%`;
  statStability.className = 'kpi-v ' + (game.stability >= 70 ? 'good' : game.stability >= 40 ? 'warn' : 'danger');

  kpiScoreBtn.hidden = game.score === 0 && game.powerUps.size === 0;
  statScore.textContent = `${availablePoints()} pts`;

  kpiClues.hidden = clueIds.length === 0;
  statClues.textContent = `${clueIds.length} / ${totalClues}`;

  if (!isSwe1() && (clueIds.length >= 2 || game.talkedToPriya || game.clues.has('low_5xx_paradox') || game.clues.has('gmv_asymmetry_constraint'))) {
    game.exposureRevealed = true;
  }
  kpiExposure.hidden = isSwe1() || (!game.exposureRevealed && !game.solved);
  exposureLabel.textContent = game.solved ? 'Contained' : game.pressureMode === 'realtime' ? 'Live Burn' : 'Exposure';
  statExposure.textContent = `$${game.exposureMillions.toFixed(1)}M`;
  statExposure.className = 'kpi-v ' + (game.solved ? 'good' : 'danger');

  btnOpenCodex.hidden = codexIds.length === 0;
  statCodex.textContent = `${codexIds.length}/${totalCodex}`;

  const slotKeys = Object.keys(activeHypothesisSlots());
  const filledSlots = slotKeys.filter(k => Boolean(game.hypothesis[k])).length;
  const minCluesToRevealBoard = isSwe1() ? 1 : 2;
  btnOpenBoard.hidden = clueIds.length < minCluesToRevealBoard && !game.solved;
  boardReadyPill.textContent = game.solved ? 'SOLVED' : `${filledSlots}/${slotKeys.length}`;

  btnToggleAudio.textContent = audio.isMuted() ? '🔇' : '🔊';
}

function awardUnlocks({ clueId, codexId }) {
  const notices = [];
  const clueMap = activeClueMap();
  if (clueId && clueMap[clueId] && !game.clues.has(clueId)) {
    game.clues.add(clueId);
    const clue = clueMap[clueId];
    if (isSwe1()) {
      if (clue.slotTag === 'symptom' && !game.hypothesis.symptom) game.hypothesis.symptom = clueId;
      if (clue.slotTag === 'cause' && !game.hypothesis.cause) game.hypothesis.cause = clueId;
    } else {
      if (clue.slotTag === 'trigger' && !game.hypothesis.trigger) game.hypothesis.trigger = clueId;
      if (clue.slotTag === 'amplification' && !game.hypothesis.amplification) game.hypothesis.amplification = clueId;
      if (clue.slotTag === 'side_effect' && !game.hypothesis.sideEffect) game.hypothesis.sideEffect = clueId;
    }
    audio.playClueUnlock();
    triggerFeedback('positive');
    notices.push(`🔎 Clue: ${clue.title}`);
  }
  if (codexId && !game.codex.has(codexId)) {
    const card = activeCodexList().find(c => c.id === codexId);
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

world.onNearChange((item) => {
  if (!item || !modalBackdrop.hidden) {
    actionBtn.hidden = true;
    return;
  }
  actionLabel.textContent = item.prompt;
  actionBtn.hidden = false;
});

world.onBotComms((bot, wp) => {
  if (isSwe1()) {
    const l1Lines = L1_BOT_COMMS[bot.id];
    if (l1Lines?.length) pushComms(l1Lines[Math.floor(Math.random() * l1Lines.length)]);
    return;
  }
  if (wp.commsLine) pushComms(wp.commsLine);
});

actionBtn.addEventListener('click', () => {
  audio.unlock();
  world.triggerNearestInteract();
});

// Zone tracking, ambient audio, fountain "take cover" healing & optional realtime burn
let fountainHealTicks = 0;
setInterval(() => {
  const pos = world.getPlayerPosition();
  let currentZone = ZONES.courtyard;
  let minDist = Infinity;
  for (const z of Object.values(ZONES)) {
    const d = Math.hypot(pos.x - z.position.x, pos.z - z.position.z);
    if (d < z.radius + 3 && d < minDist) {
      currentZone = z;
      minDist = d;
    }
  }
  zoneIndicator.textContent = currentZone.shortName;
  const distToFountain = Math.hypot(pos.x, pos.z - 2);
  audio.setZoneAmbience({ zoneId: currentZone.id, distToFountain, mood: game.mood });

  // Taking cover by the sunlit courtyard fountain gently restores Stability
  if (game.started && modalBackdrop.hidden && distToFountain < 5.5 && game.stability < 100) {
    fountainHealTicks += 1;
    if (fountainHealTicks >= 4) {
      fountainHealTicks = 0;
      game.stability = Math.min(100, game.stability + 10);
      triggerFeedback('heal');
      showPointsPop('+10% STABILITY · Fountain breather');
      updateHud();
      persistState();
    }
  } else {
    fountainHealTicks = 0;
  }

  if (game.started && !isSwe1() && !game.solved && game.pressureMode === 'realtime' && modalBackdrop.hidden) {
    game.exposureMillions += GAME_META.realtimeBurnPerSecondMillions * 0.5;
    updateHud();
  }
}, 500);

// Touch Joystick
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

// Modal lifecycle
let modalToken = 0;
let activeAiAbort = null;

function openModal(renderFn, extraClass = '') {
  modalToken += 1;
  activeAiAbort?.abort();
  activeAiAbort = null;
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
  modalBackdrop.hidden = true;
  modalSheet.innerHTML = '';
  world.setPaused(false);
  const near = world.getNearestInteractable();
  if (near) {
    actionLabel.textContent = near.prompt;
    actionBtn.hidden = false;
  }
}

modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop && game.started) closeModal();
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !modalBackdrop.hidden && game.started) closeModal();
});

// Interactions
function handleInteract(item) {
  if (!item) return;
  audio.unlock();
  if (item.type === 'pet') {
    game.calmScore += 1;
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
    const lines = isSwe1() ? (L1_BOT_COMMS[item.data.id] || item.data.talkLines) : item.data.talkLines;
    const line = lines[Math.floor(Math.random() * lines.length)];
    showToast(line);
    pushComms(line);
    return;
  }
  audio.playUiClick();
  if (item.type === 'specialist') {
    if (item.data.id === 'priya_pm') {
      game.talkedToPriya = true;
      if (!isSwe1()) game.exposureRevealed = true;
      updateHud();
      persistState();
    }
    openSpecialistModal(item.data);
    return;
  }
  if (item.type === 'station') {
    openStationModal(item.data);
  }
}

// 1. Clean Welcome / Level Selection
function openWelcomeModal() {
  const lvl = CAREER_LEVELS.find(l => l.id === game.levelId) || SWE1_DATA;
  openModal(() => {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">${escapeHtml(lvl.rankTitle)} · ${escapeHtml(lvl.difficulty)}</div>
          <h2 id="modal-title">${escapeHtml(lvl.title)}</h2>
        </div>
      </div>
      <div class="dialogue-box">
        ${escapeHtml(lvl.subtitle)}
        <br><br>
        Walk the sunlit campus, inspect the server pavilions, talk to engineers, and earn <strong>Intuition Points</strong> whenever your instinct hits a probable cause.
      </div>
      <details class="menu-details">
        <summary>Switch Career Level (SWE-1 / Senior-Staff) or Customize Squad</summary>
        <div class="lobby-grid">
          <div class="slot-card">
            <label for="cfg-level">Starting Incident Level</label>
            <select id="cfg-level" class="lobby-select">
              <option value="swe1_cache_stampede" ${isSwe1() ? 'selected' : ''}>Level 1 (SWE-1) · The Disappearing Cache (Beginner)</option>
              <option value="staff_phantom_charge" ${!isSwe1() ? 'selected' : ''}>Level 2 (Senior/Staff) · $1.8M/Min Phantom Charge</option>
            </select>
          </div>
          <div class="slot-card">
            <label for="cfg-bots">AI Squad Bots (0–3)</label>
            <select id="cfg-bots" class="lobby-select">
              <option value="0" ${game.botCount === 0 ? 'selected' : ''}>0 Bots · Solo</option>
              <option value="1" ${game.botCount === 1 ? 'selected' : ''}>1 Bot · Koda</option>
              <option value="2" ${game.botCount === 2 ? 'selected' : ''}>2 Bots · Koda + Juno</option>
              <option value="3" ${game.botCount === 3 ? 'selected' : ''}>3 Bots · Full Squad</option>
            </select>
          </div>
        </div>
      </details>
      <div style="font-size:12px;color:var(--muted);margin-bottom:16px">
        Laptop: <code>WASD</code> to move · drag to look · <code>E</code> to interact &nbsp;|&nbsp; iPhone: left thumbstick + green action button
      </div>
      <button type="button" class="btn-hud primary" id="btn-start-play" style="width:100%;justify-content:center;padding:13px;font-size:14px">
        Enter Campus 🎧
      </button>
    `;

    modalSheet.querySelector('#btn-start-play').addEventListener('click', () => {
      audio.unlock();
      const lvlSel = modalSheet.querySelector('#cfg-level');
      const botSel = modalSheet.querySelector('#cfg-bots');
      if (botSel) game.botCount = Number(botSel.value);
      if (lvlSel && lvlSel.value !== game.levelId) {
        switchLevel(lvlSel.value, false);
      }
      game.started = true;
      world.setBotCount(game.botCount);
      updateHud();
      persistState();
      closeModal();
    });
  });
}

// 2. Unified Clean Menu (Career Ladder, Quick-Walk, Power-Ups, Sky, Squad, Reset)
function openMenuModal() {
  openModal(() => {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">CAREER LADDER · MAP · SETTINGS</div>
          <h2 id="modal-title">Root Cause Wilds</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>

      <div class="eyebrow" style="margin-bottom:7px">Quick-Walk to Campus Zones</div>
      <div class="quick-jump-grid">
        <button type="button" class="topic-btn" data-jump="courtyard"><span>🌳 Willow Courtyard</span><span class="count-pill">Priya &amp; Kiosk</span></button>
        <button type="button" class="topic-btn" data-jump="kafka_pavilion"><span>💠 Kafka Pavilion</span><span class="count-pill">Maya &amp; Racks</span></button>
        <button type="button" class="topic-btn" data-jump="payments_pavilion"><span>💳 Payments Hall</span><span class="count-pill">Devon &amp; Traces</span></button>
        <button type="button" class="topic-btn" data-jump="command_terrace"><span>🛡️ Command Terrace</span><span class="count-pill">Carlos &amp; Deck</span></button>
      </div>

      <div class="eyebrow" style="margin-bottom:7px">Career Ladder Episodes</div>
      <div class="level-grid">
        ${CAREER_LEVELS.map(l => {
          const isCurrent = l.id === game.levelId;
          const isDone = game.completedLevels.has(l.id);
          return `
            <div class="level-card ${isCurrent ? 'active' : ''}" style="${l.playable ? '' : 'opacity:0.55'}">
              <div>
                <div class="eyebrow">${escapeHtml(l.rankTitle)} · ${escapeHtml(l.difficulty)} ${isDone ? '· ✓ CLEARED' : ''}</div>
                <strong style="display:block;margin:2px 0;font-size:13.5px">${escapeHtml(l.title)}</strong>
                <div style="font-size:12px;color:var(--muted)">${escapeHtml(l.concepts.join(' · '))}</div>
              </div>
              <button type="button" class="btn-hud ${isCurrent ? 'primary' : ''}" data-select-level="${escapeHtml(l.id)}" ${!l.playable || isCurrent ? 'disabled' : ''}>
                ${isCurrent ? 'Playing' : l.playable ? 'Play →' : 'Soon'}
              </button>
            </div>
          `;
        }).join('')}
      </div>

      <div class="lobby-grid">
        <div class="slot-card">
          <label for="menu-bots">AI Squad Bots (0–3)</label>
          <select id="menu-bots" class="lobby-select">
            <option value="0" ${game.botCount === 0 ? 'selected' : ''}>0 Bots · Solo</option>
            <option value="1" ${game.botCount === 1 ? 'selected' : ''}>1 Bot · Koda</option>
            <option value="2" ${game.botCount === 2 ? 'selected' : ''}>2 Bots · Koda + Juno</option>
            <option value="3" ${game.botCount === 3 ? 'selected' : ''}>3 Bots · Full Squad</option>
          </select>
        </div>
        <div class="slot-card">
          <label for="menu-pacing">Sev-1 Pacing</label>
          <select id="menu-pacing" class="lobby-select">
            <option value="calm" ${game.pressureMode === 'calm' ? 'selected' : ''}>🌿 Calm Tactical</option>
            <option value="realtime" ${game.pressureMode === 'realtime' ? 'selected' : ''}>⏱️ Live Burn Clock</option>
          </select>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button type="button" class="btn-hud" id="menu-sky">${game.mood === 'golden' ? '🌙 Coastal Dusk' : '☀️ Sunlit Day'}</button>
        <button type="button" class="btn-hud" id="menu-powerups">⚡ Power-Ups (${availablePoints()} pts)</button>
        <button type="button" class="btn-hud" id="menu-board">🧩 Mitigation Deck</button>
        <button type="button" class="btn-hud" id="menu-codex">📘 Codex</button>
        <button type="button" class="btn-hud" id="menu-reset">↺ Reset Progress</button>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const z = ZONES[btn.dataset.jump];
        if (!z) return;
        world.teleportNear(z.position.x, z.position.z);
        closeModal();
        showToast(`Walked to ${z.name}`);
      });
    });
    modalSheet.querySelectorAll('[data-select-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchLevel(btn.dataset.selectLevel, false);
        closeModal();
      });
    });
    modalSheet.querySelector('#menu-bots').addEventListener('change', (e) => {
      game.botCount = Number(e.target.value);
      world.setBotCount(game.botCount);
      persistState();
    });
    modalSheet.querySelector('#menu-pacing').addEventListener('change', (e) => {
      game.pressureMode = e.target.value === 'realtime' ? 'realtime' : 'calm';
      updateHud();
      persistState();
    });
    modalSheet.querySelector('#menu-sky').addEventListener('click', () => {
      game.mood = game.mood === 'golden' ? 'twilight' : 'golden';
      world.setMood(game.mood);
      persistState();
      openMenuModal();
    });
    modalSheet.querySelector('#menu-powerups').addEventListener('click', openPowerUpsModal);
    modalSheet.querySelector('#menu-board').addEventListener('click', openHypothesisModal);
    modalSheet.querySelector('#menu-codex').addEventListener('click', openCodexModal);
    modalSheet.querySelector('#menu-reset').addEventListener('click', () => {
      localStorage.removeItem(SAVE_KEY);
      window.location.reload();
    });
  });
}

// 3. Power-Ups & Scoreboard Modal
function openPowerUpsModal() {
  openModal(() => {
    const pts = availablePoints();
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">INTUITION SCOREBOARD &amp; POWER-UPS</div>
          <h2 id="modal-title">⚡ ${pts} pts available (${game.score} earned)</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <p style="margin:0 0 10px;font-size:13px;color:var(--muted)">
        Sharp engineering intuition earns points whenever you uncover a probable cause. Spend them on campus boosts below:
      </p>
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
        if (pu.id === 'espresso_sprint') world.setSpeedMultiplier?.(1.4);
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

// 4. Specialist Encounter Modal (Level-Aware + Live AI + Intuition Points)
function openSpecialistModal(sp) {
  const topics = isSwe1() ? (SWE1_DATA.specialistTopics[sp.id] || []) : sp.topics;
  let currentReply = isSwe1()
    ? `${sp.name} (${sp.badge}): Glad you're on-call for Level 1! Checkout latency just jumped to 3.4s on normal traffic — ask me what my systems see.`
    : sp.greeting;
  let unlockedBanner = '';
  let encounterToken = 0;

  function render(tokenFromOpen) {
    if (tokenFromOpen) encounterToken = tokenFromOpen;
    if (encounterToken !== modalToken) return;
    const clueMap = activeClueMap();
    const presentableClues = isSwe1() ? [] : [...game.clues].filter(cid => sp.clueReactions[cid]);
    const showStaffPing = game.powerUps.has('staff_whisper');
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">${escapeHtml(sp.badge)} · ${escapeHtml(sp.role)}</div>
          <h2 id="modal-title">${escapeHtml(sp.name)}</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <p style="margin:0 0 10px;font-size:12px;color:var(--muted)">${escapeHtml(sp.specialtySummary)}</p>
      ${showStaffPing ? `<div class="slot-card" style="margin-bottom:10px;border-color:rgba(56,189,248,0.4);font-size:12px;color:var(--sky)"><strong>🧠 Staff Intuition Ping:</strong> ${escapeHtml(isSwe1() ? (L1_STAFF_HINTS[sp.id] || sp.specialtySummary) : sp.blindSpotHint)}</div>` : ''}
      <div class="dialogue-box" id="sp-reply-box">${escapeHtml(currentReply)}</div>
      ${unlockedBanner ? `<div class="debrief-banner" style="margin-bottom:12px">${escapeHtml(unlockedBanner)}</div>` : ''}
      <div class="eyebrow" style="margin-bottom:7px">Investigation Questions</div>
      <div class="topic-grid">
        ${topics.map((t) => {
          const locked = t.requiresClueId && !game.clues.has(t.requiresClueId);
          const reqTitle = locked ? clueMap[t.requiresClueId]?.title || t.requiresClueId : '';
          const asked = game.awardedActions.has(`topic:${game.levelId}:${sp.id}:${t.id}`);
          return `
            <button type="button" class="topic-btn" data-topic-id="${escapeHtml(t.id)}" ${locked ? 'disabled' : ''}>
              <span>${asked ? '✓ ' : ''}${escapeHtml(t.label)}</span>
              <span class="count-pill">${locked ? `Needs clue: ${escapeHtml(reqTitle)}` : asked ? 'Asked' : `+${POINTS_RULES.topicInsight} pts`}</span>
            </button>
          `;
        }).join('')}
      </div>
      ${presentableClues.length ? `
        <div class="eyebrow" style="margin-bottom:6px;color:var(--amber)">Cross-Examine With Collected Evidence</div>
        <div class="clue-present-row">
          ${presentableClues.map(cid => `
            <button type="button" class="clue-pill-btn" data-present-clue="${escapeHtml(cid)}">
              🔎 Show: ${escapeHtml(CLUES[cid].title)}
            </button>
          `).join('')}
        </div>
      ` : ''}
      ${!isSwe1() ? `
        <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
          <div class="eyebrow" style="color:var(--sky)">⚡ Live AI Interrogation · Ask in Your Own Words (+${POINTS_RULES.liveAiIntuition} pts for sharp intuition!)</div>
          <form class="ai-ask-form" id="sp-ai-form">
            <input type="text" id="sp-ai-input" maxlength="280" placeholder="Ask ${escapeHtml(sp.name.split(' ')[0])} your own hypothesis..." autocomplete="off">
            <button type="submit" class="btn-hud primary" id="sp-ai-submit">Ask AI</button>
          </form>
        </div>
      ` : ''}
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-topic-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const topic = topics.find(t => t.id === btn.dataset.topicId);
        if (!topic) return;
        currentReply = topic.response;
        awardPoints(`topic:${game.levelId}:${sp.id}:${topic.id}`, POINTS_RULES.topicInsight, `${sp.badge} intuition`);
        const notices = awardUnlocks({ clueId: topic.unlocksClueId, codexId: topic.unlocksCodexId });
        unlockedBanner = notices.join(' · ');
        render();
      });
    });

    modalSheet.querySelectorAll('[data-present-clue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.presentClue;
        const reaction = sp.clueReactions[cid];
        if (!reaction) return;
        currentReply = reaction.response;
        awardPoints(`cross:${sp.id}:${cid}`, POINTS_RULES.crossExamAha, 'Cross-domain synthesis');
        const notices = awardUnlocks({ clueId: reaction.unlocksClueId, codexId: reaction.unlocksCodexId });
        unlockedBanner = notices.join(' · ');
        render();
      });
    });

    const aiForm = modalSheet.querySelector('#sp-ai-form');
    if (aiForm) {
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

        const intuition = evaluateAiIntuition(sp.id, question, game.awardedActions);
        if (intuition.matched) {
          awardPoints(intuition.tag, intuition.points, intuition.reason);
        }

        const history = game.aiHistoryBySpecialist[sp.id] || [];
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
              specialistId: sp.id,
              question,
              clueIds: [...game.clues],
              history: history.slice(-4)
            }),
            signal: controller.signal
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (requestToken !== modalToken) return;
          currentReply = data.reply || sp.specialtySummary;
          history.push(
            { role: 'user', content: question.slice(0, 380) },
            { role: 'assistant', content: currentReply.slice(0, 560) }
          );
          game.aiHistoryBySpecialist[sp.id] = history.slice(-4);
        } catch (_) {
          if (requestToken !== modalToken) return;
          currentReply = `${sp.name} (Offline Radio Fallback): Within my ${sp.badge} domain—${sp.topics[0].response}`;
        } finally {
          clearTimeout(timeoutId);
        }
        render();
      });
    }
  }

  openModal(render);
}

// 5. H4cker NOC Station Terminal Modal (Level-Aware)
function openStationModal(station) {
  const probes = isSwe1() ? (SWE1_DATA.stationProbes[station.id] || []) : station.inspectActions;
  const telemetry = isSwe1()
    ? (station.id === 'merchant_kiosk'
        ? ['checkout.req_rate ............. 1,200 req/s (NORMAL)', 'checkout.p99_latency .......... 3,420 ms (+4,700%)', 'postgres.cpu_utilization ...... 98%']
        : station.id === 'gateway_trace'
          ? ['redis.cache_hit_rate .......... 0.0% (expected 96%)', 'env.CACHE_TTL_SECONDS ......... <UNSET> (fallback: 0)', 'db.product_lookups / sec ...... 38,400']
          : station.id === 'ledger_console'
            ? ['postgres.cpu_utilization ...... 98%', 'top_query ..................... SELECT * FROM products WHERE id=$1', 'calls / sec ................... 38,400']
            : station.id === 'kafka_rack'
              ? ['kafka.consumer_lag ............ 0 (HEALTHY)', 'kafka.rebalances / min ........ 0 (HEALTHY)', 'status ........................ NOT INVOLVED IN LEVEL 1']
              : ['incident.level ................ LEVEL 1 (SWE-1)', 'stability ..................... ' + Math.round(game.stability) + '%', 'runbook ....................... cache-stampede-triage'])
    : station.telemetryLines;

  let activeResult = null;
  let unlockedBanner = '';

  function render() {
    const clueMap = activeClueMap();
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">⚡ NOC TERMINAL · LIVE PACKET &amp; TELEMETRY INSPECTOR</div>
          <h2 id="modal-title">${escapeHtml(station.name)}</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <pre class="telemetry-pre">${escapeHtml(telemetry.join('\n'))}</pre>
      ${unlockedBanner ? `<div class="debrief-banner" style="margin-bottom:12px">${escapeHtml(unlockedBanner)}</div>` : ''}
      ${activeResult ? `
        <div class="dialogue-box">
          <strong>${escapeHtml(activeResult.resultTitle)}</strong><br>
          ${escapeHtml(activeResult.resultBody)}
          ${activeResult.codeSnippet ? `<pre class="code-snippet">${escapeHtml(activeResult.codeSnippet)}</pre>` : ''}
        </div>
      ` : ''}
      ${probes.length ? `
        <div class="eyebrow" style="margin-bottom:7px">Run Diagnostic Probes</div>
        <div class="topic-grid">
          ${probes.map((act) => {
            const locked = act.requiresClueId && !game.clues.has(act.requiresClueId);
            const done = game.inspectedActions.has(`${game.levelId}:${station.id}:${act.id}`);
            return `
              <button type="button" class="topic-btn" data-act-id="${escapeHtml(act.id)}" ${locked ? 'disabled' : ''}>
                <span>${done ? '✓ ' : '▶ '}${escapeHtml(act.label)}</span>
                <span class="count-pill">${locked ? `Requires ${escapeHtml(clueMap[act.requiresClueId]?.title || act.requiresClueId)}` : done ? 'Reviewed' : `+${POINTS_RULES.stationProbe} pts`}</span>
              </button>
            `;
          }).join('')}
        </div>
      ` : '<div class="dialogue-box">Telemetry looks completely clean here for this incident. Check the other pavilions!</div>'}
      ${station.kind === 'command_deck' ? `
        <button type="button" class="btn-hud primary" id="btn-jump-hypothesis" style="width:100%;justify-content:center;padding:13px">
          🧩 Open Hypothesis Board &amp; Execute Containment →
        </button>
      ` : ''}
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-act-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = probes.find(a => a.id === btn.dataset.actId);
        if (!act) return;
        activeResult = act;
        game.inspectedActions.add(`${game.levelId}:${station.id}:${act.id}`);
        awardPoints(`probe:${game.levelId}:${station.id}:${act.id}`, POINTS_RULES.stationProbe, 'Diagnostic probe');
        const notices = awardUnlocks({ clueId: act.unlocksClueId, codexId: act.unlocksCodexId });
        unlockedBanner = notices.join(' · ');
        if (probes.every(a => game.inspectedActions.has(`${game.levelId}:${station.id}:${a.id}`))) {
          world.markStationComplete(station.id);
        }
        persistState();
        render();
      });
    });
    modalSheet.querySelector('#btn-jump-hypothesis')?.addEventListener('click', openHypothesisModal);
  }

  openModal(render, 'hacker-terminal');
}

// 6. Hypothesis Board & Mitigation Deck (Level 1 + Level 2 + GTA/COD Feedback!)
function openHypothesisModal() {
  function render() {
    const clueMap = activeClueMap();
    const discovered = activeLevelClueIds().map(id => clueMap[id]);
    const slots = activeHypothesisSlots();
    const plans = activeMitigationPlans();
    const renderOptions = (selectedId) => `
      <option value="">— Select a discovered clue —</option>
      ${discovered.map(c => `<option value="${escapeHtml(c.id)}" ${selectedId === c.id ? 'selected' : ''}>${escapeHtml(c.title)}</option>`).join('')}
    `;

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">${isSwe1() ? 'LEVEL 1 (SWE-1) · CONTAINMENT DECK' : 'LEVEL 2 (SENIOR/STAFF) · SEV-1 CONTAINMENT DECK'}</div>
          <h2 id="modal-title">🧩 Root Cause &amp; Mitigation Deck</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <div class="slot-grid">
        ${Object.entries(slots).map(([key, slot]) => `
          <div class="slot-card">
            <label for="slot-${escapeHtml(key)}">${escapeHtml(slot.label)}</label>
            <select id="slot-${escapeHtml(key)}" data-slot-key="${escapeHtml(key)}" ${game.solved ? 'disabled' : ''}>
              ${renderOptions(game.hypothesis[key])}
            </select>
          </div>
        `).join('')}
      </div>

      <div class="eyebrow" style="margin-bottom:8px">Production Intervention Plan</div>
      <div>
        ${plans.map(plan => `
          <label class="plan-option">
            <input type="radio" name="mitigation-plan" value="${escapeHtml(plan.id)}" ${game.selectedPlanId === plan.id ? 'checked' : ''} ${game.solved ? 'disabled' : ''}>
            <span>${escapeHtml(plan.label)}</span>
          </label>
        `).join('')}
      </div>

      <button type="button" class="btn-hud primary" id="btn-execute-plan" style="width:100%;justify-content:center;padding:13px;font-size:14px;margin-top:6px" ${game.solved ? 'disabled' : ''}>
        ${game.solved ? '✓ Incident Contained (S-Rank)' : '⚡ Validate Hypothesis &amp; Deploy Mitigation'}
      </button>

      ${isSwe1() && game.solved && !game.lastResolution ? `
        <button type="button" class="btn-hud primary" id="btn-advance-l2" style="width:100%;justify-content:center;margin-top:12px;padding:12px">
          🚀 Accept SWE-2 Promotion · Start Level 2 ($1.8M/Min Phantom Charge) →
        </button>
      ` : ''}

      ${game.lastResolution ? `
        <div class="debrief-banner ${game.lastResolution.solved ? '' : 'retry'}">
          <strong>${escapeHtml(game.lastResolution.title)}</strong>
          <p style="margin:6px 0;font-size:13px;line-height:1.55">
            ${escapeHtml(game.lastResolution.solved ? game.lastResolution.summary : game.lastResolution.feedback)}
          </p>
          ${game.lastResolution.solved ? `
            <div style="display:flex;gap:12px;flex-wrap:wrap;font:700 12px/1.4 var(--font-mono);color:var(--mint);margin:8px 0">
              ${Object.entries(game.lastResolution.metricsAfter).map(([k, v]) => `<span>${escapeHtml(k)}: ${escapeHtml(v)}</span>`).join('')}
            </div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.55">
              ${game.lastResolution.staffDebrief.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
            </ul>
            ${isSwe1() ? `
              <button type="button" class="btn-hud primary" id="btn-advance-l2" style="width:100%;justify-content:center;margin-top:14px;padding:12px">
                🚀 Accept SWE-2 Promotion · Start Level 2 ($1.8M/Min Phantom Charge) →
              </button>
            ` : ''}
          ` : `
            <p style="margin:6px 0 0;font-size:12px;color:#fde68a"><strong>Tactical Nudge:</strong> ${escapeHtml(game.lastResolution.coachingHint)}</p>
          `}
        </div>
      ` : ''}
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-slot-key]').forEach((sel) => {
      sel.addEventListener('change', () => {
        game.hypothesis[sel.dataset.slotKey] = sel.value;
        updateHud();
        persistState();
      });
    });
    modalSheet.querySelectorAll('input[name="mitigation-plan"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        game.selectedPlanId = radio.value;
        persistState();
      });
    });
    modalSheet.querySelector('#btn-advance-l2')?.addEventListener('click', () => {
      switchLevel('staff_phantom_charge', true);
    });
    modalSheet.querySelector('#btn-execute-plan').addEventListener('click', () => {
      if (game.solved) return;
      const res = isSwe1()
        ? evaluateSwe1Resolution({
            symptomClueId: game.hypothesis.symptom,
            causeClueId: game.hypothesis.cause,
            planId: game.selectedPlanId
          })
        : evaluateResolution({
            triggerClueId: game.hypothesis.trigger,
            amplificationClueId: game.hypothesis.amplification,
            sideEffectClueId: game.hypothesis.sideEffect,
            planId: game.selectedPlanId,
            collectedClueIds: [...game.clues]
          });
      game.lastResolution = res;
      if (res.solved) {
        game.solved = true;
        game.completedLevels.add(game.levelId);
        audio.playVictory();
        awardPoints(`resolution:${game.levelId}`, POINTS_RULES.sRankResolution, 'S-Rank Containment');
        showMissionBanner(
          isSwe1() ? 'LEVEL 1 CONTAINED' : 'SEV-1 CONTAINED',
          isSwe1() ? 'PROMOTED TO SWE-2' : 'STAFF ARCHITECT RANK',
          `+${POINTS_RULES.sRankResolution} INTUITION · ALL METRICS GREEN`
        );
      } else {
        audio.playTrapAlert();
        triggerFeedback('damage');
        game.stabilityRevealed = true;
        game.stability = Math.max(15, game.stability - 25);
        showPointsPop('-25% STABILITY · Pager Alert! Take cover or verify evidence', true);
        if (!isSwe1()) {
          game.exposureRevealed = true;
          game.exposureMillions += res.exposureDeltaMillions;
        }
      }
      updateHud();
      persistState();
      render();
    });
  }

  openModal(render, 'hacker-terminal');
}

// 7. Systems Codex Modal
function openCodexModal() {
  openModal(() => {
    const list = activeCodexList();
    const unlockedCount = activeLevelCodexIds().length;
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">SYSTEMS CODEX · INTERVIEW FIELD NOTES</div>
          <h2 id="modal-title">📘 Unlocked Cards (${unlockedCount} / ${list.length})</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <div class="codex-grid">
        ${list.map((card) => {
          const unlocked = game.codex.has(card.id);
          if (!unlocked) {
            return `
              <div class="codex-card" style="opacity:0.55">
                <div class="eyebrow">#${escapeHtml(card.number)} · ${escapeHtml(card.domain)} · ${escapeHtml(card.level)}</div>
                <strong style="display:block;margin:4px 0">🔒 ${escapeHtml(card.title)}</strong>
                <span style="font-size:12px;color:var(--muted)">Inspect campus terminals and talk to specialists to unlock.</span>
              </div>
            `;
          }
          return `
            <div class="codex-card">
              <div class="eyebrow">#${escapeHtml(card.number)} · ${escapeHtml(card.domain)} · ${escapeHtml(card.level)}</div>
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

// Top HUD listeners
kpiScoreBtn.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openPowerUpsModal(); });
btnOpenBoard.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openHypothesisModal(); });
btnOpenCodex.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openCodexModal(); });
btnOpenMenu.addEventListener('click', () => { audio.unlock(); audio.playUiClick(); openMenuModal(); });
btnToggleAudio.addEventListener('click', () => {
  audio.unlock();
  audio.toggleMute();
  updateHud();
});

updateHud();
if (!game.started) {
  openWelcomeModal();
}

window.__rootCauseWilds = {
  teleportNear: world.teleportNear,
  setLevel: (id) => switchLevel(id, false),
  getState: () => ({
    started: game.started,
    levelId: game.levelId,
    solved: game.solved,
    stability: game.stability,
    score: game.score,
    availablePoints: availablePoints(),
    powerUps: [...game.powerUps],
    clues: [...game.clues],
    codex: [...game.codex],
    calmScore: game.calmScore,
    botCount: game.botCount
  })
};
