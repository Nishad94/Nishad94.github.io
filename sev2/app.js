// Triple Point (SEV-2) · Desktop AAA FinTech Senior SWE Practice Orchestrator
// Coordinates: 3D Citadel & Locked Physical Gates, Pyodide Python 3 IDE, Chaos Labs, Trivia Drills, Staff AI Reviews & Aura-2 Voices.
import {
  WORLD_META,
  WINGS,
  GATES,
  CAST,
  STATIONS,
  PYTHON_CHALLENGES,
  CHAOS_LABS,
  TRIVIA_DECKS,
  evaluateChaosLab,
  getCampaignGuidance,
  evaluateHiringRubric
} from './curriculum.js?v=1';
import { createCitadelWorld } from './world.js?v=1';
import { createSoundEngine as createCitadelAudio } from './audio.js?v=1';
import { preloadPythonRuntime, isPythonReady, runPythonChallenge } from './py-runner.js?v=1';
import { attachPythonEditor } from './py-editor.js?v=1';
import { INFERENCE_CHAT_ENDPOINT } from '../deployment.js';
import { createRun, gameMilestone, reportMilestones, furthestStep } from '../assets/game-bridge.js?v=1';
import { sev2Funnel, sev2Milestones, sev2Mode, sev2WingFeature } from './milestones.js?v=1';

const SAVE_KEY = 'nishad_sev2_citadel_save_v1';
const GFX_KEY = 'nishad_sev2_gfx_preset';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getAiBase() {
  try {
    return (localStorage.getItem('nishad_sev2_ai_base') || WORLD_META.defaultAiBase).replace(/\/+$/, '');
  } catch (_) {
    return WORLD_META.defaultAiBase.replace(/\/+$/, '');
  }
}

function getSelfHostedChatUrl() {
  try {
    return localStorage.getItem('nishad_sev2_qwen_url') || INFERENCE_CHAT_ENDPOINT || '';
  } catch (_) {
    return INFERENCE_CHAT_ENDPOINT || '';
  }
}

// Parse SSE stream (`data: {"delta":"..."}`) from Nishad's self-hosted Qwen3.5-9B gateway (zero daily neuron cap!)
async function callSelfHostedQwen(messages, { signal, onDelta } = {}) {
  const url = getSelfHostedChatUrl();
  if (!url) throw new Error('Self-hosted AI endpoint unconfigured');
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    body: JSON.stringify({ mode: 'chat', messages }),
    signal
  });
  if (!resp.ok) throw new Error(`Self-hosted HTTP ${resp.status}`);

  const ctype = resp.headers.get('content-type') || '';
  if (ctype.includes('text/event-stream') && resp.body) {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const raw = trimmed.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        try {
          const parsed = JSON.parse(raw);
          const chunk = typeof parsed.delta === 'string'
            ? parsed.delta
            : typeof parsed.content === 'string'
              ? parsed.content
              : '';
          if (chunk) {
            full += chunk;
            onDelta?.(full);
          }
        } catch (_) {}
      }
    }
    const clean = full.trim();
    if (!clean) throw new Error('Empty stream');
    return clean;
  }

  const json = await resp.json();
  const text = String(json?.content || json?.reply || json?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('Empty JSON reply');
  onDelta?.(text);
  return text;
}

// Primary: Cloudflare Workers AI (/sev2/*); Automatic Seamless Failover: Self-Hosted Qwen3.5-9B (unlimited!)
async function callSev2Ai({ path, body, fallbackMessages, signal, onDelta }) {
  try {
    const resp = await fetch(`${getAiBase()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal
    });
    if (resp.ok) {
      const data = await resp.json();
      const text = String(data?.reply || data?.review || '').trim();
      if (text) return { text, provider: 'Workers AI' };
    }
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
  }

  // Workers AI returned 502/429 (e.g. daily 10,000-neuron free cap) -> seamlessly route to Self-Hosted Qwen3.5-9B!
  const text = await callSelfHostedQwen(fallbackMessages, { signal, onDelta });
  return { text, provider: 'Qwen3.5-9B' };
}

function loadSavedRun() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

const game = {
  started: false,
  currentWingId: WINGS[0].id,
  points: 0,
  unlockedGates: new Set(),
  solvedCoding: new Set(),
  passedLabs: new Set(),
  clearedDecks: new Set(),
  userCodeById: {},
  lastReviewById: {},
  lastLabConfigById: {},
  lastLabResultById: {},
  lastDesignReviewById: {},
  interviewerLogById: {},
  hintPenaltiesById: {},
  revealedHintsById: {},
  clarifyBonusIds: new Set(),
  aiHistoryByCast: {},
  graphicsPreset: (() => {
    try {
      const p = localStorage.getItem(GFX_KEY);
      if (p === 'ultra' || p === 'high' || p === 'fast') return p;
    } catch (_) {}
    return 'ultra';
  })()
};

// Insights: allowlisted ids and counts only. Code, prompts, reviews and lab choices never leave the game.
const insights = { started: false, restoring: false, seen: new Set(), entered: false, ideOpened: false, codeRuns: 0, dossierOpened: false };
const sev2Run = createRun('sev2');
const sev2Feature = (id) => { if (insights.started && id) gameMilestone('sev2', id); };

function sev2Reached() {
  return sev2Milestones(GATES, {
    entered: insights.entered, ideOpened: insights.ideOpened, codeRuns: insights.codeRuns, dossierOpened: insights.dossierOpened,
    unlockedGates: game.unlockedGates, solvedCoding: game.solvedCoding, passedLabs: game.passedLabs, clearedDecks: game.clearedDecks
  });
}

function trackSev2Progress() {
  if (!insights.started || insights.restoring) return;
  try {
    reportMilestones('sev2', insights.seen, sev2Reached());
    if (insights.dossierOpened) sev2Run.complete();
  } catch (_) { /* Insights never interrupt play. */ }
}

// A restored save seeds progress silently: only achievements made after loading are reported.
// Reading the dossier completes a run, so a restored run completes only when the dossier is read again.
function restoreSev2Run() {
  insights.restoring = true;
  let restored = false;
  try {
    restored = loadRunManually();
    return restored;
  } finally {
    insights.restoring = false;
    // Saves don't keep IDE or code-run state, and the dossier read completes only the run it happened in.
    if (restored) Object.assign(insights, { dossierOpened: false, ideOpened: false, codeRuns: 0 });
    try { insights.seen = new Set(sev2Reached()); } catch (_) {}
  }
}

// Starting again (e.g. from a loaded save) ends the previous run as a restart; `reached` seeds the drop-off point.
function beginSev2Run(resumed) {
  insights.started = true;
  insights.entered = true;
  sev2Run.start({ mode: sev2Mode(game.currentWingId), resumed, reached: furthestStep(sev2Funnel(GATES), insights.seen) });
  // Every run reports its entry step, even when a restored save already counts it as seen.
  insights.seen.add('citadel-entered');
  gameMilestone('sev2', 'citadel-entered');
  trackSev2Progress();
}

function classifyInterviewerQuestion(question) {
  const q = String(question || '').toLowerCase();
  if (
    /\b(give me (the )?code|write (the )?(code|solution|function|class)|full (code|solution|answer)|exact (code|solution|implementation)|solve (it|this)|show (me )?(the )?answer|step[- ]by[- ]step|complete (code|solution)|do it for me|paste (the )?code|just tell me)\b/.test(q) ||
    /\b(implement|code it|pseudo ?code)\b/.test(q)
  ) {
    return { tier: 'heavy_hint', penalty: -40, label: 'Heavy Hint (-40 pts)' };
  }
  if (
    /\b(hint|nudge|stuck|clue|how (do|should) i (start|solve|approach|design)|which data structure|what algorithm|approach|idea|direction|help me)\b/.test(q)
  ) {
    return { tier: 'light_hint', penalty: -15, label: 'Light Nudge (-15 pts)' };
  }
  return { tier: 'clarification', penalty: 0, label: 'Clarification (0 penalty)' };
}

function adjustPoints(delta, reason) {
  if (!delta) return;
  game.points = Math.max(0, game.points + delta);
  if (delta > 0) {
    showPop(`+${delta} PTS · ${reason}`);
  } else {
    showPop(`${delta} PTS · ${reason}`, true);
  }
  updateHud();
}

function saveRunManually() {
  try {
    const pos = world.getPlayerPosition();
    const payload = {
      savedAt: new Date().toISOString(),
      playerPos: { x: pos.x, z: pos.z },
      points: game.points,
      unlockedGates: [...game.unlockedGates],
      solvedCoding: [...game.solvedCoding],
      passedLabs: [...game.passedLabs],
      clearedDecks: [...game.clearedDecks],
      userCodeById: game.userCodeById,
      lastLabConfigById: game.lastLabConfigById,
      hintPenaltiesById: game.hintPenaltiesById,
      revealedHintsById: game.revealedHintsById
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return payload;
  } catch (_) {
    return null;
  }
}

function isPositionReachable(z, unlockedSet) {
  for (const gate of GATES) {
    if (!unlockedSet.has(gate.id) && z < gate.z + 0.9) return false;
  }
  return true;
}

function loadRunManually() {
  const data = loadSavedRun();
  if (!data) return false;
  // Enforce contiguous gate chain on loaded saves too
  const loadedGates = new Set();
  const rawGates = new Set(Array.isArray(data.unlockedGates) ? data.unlockedGates : []);
  for (const gate of GATES) {
    if (rawGates.has(gate.id)) loadedGates.add(gate.id);
    else break;
  }
  game.points = Number.isFinite(data.points) ? Math.max(0, data.points) : 0;
  game.unlockedGates = loadedGates;
  game.solvedCoding = new Set(Array.isArray(data.solvedCoding) ? data.solvedCoding : []);
  game.passedLabs = new Set(Array.isArray(data.passedLabs) ? data.passedLabs : []);
  game.clearedDecks = new Set(Array.isArray(data.clearedDecks) ? data.clearedDecks : []);
  game.userCodeById = data.userCodeById && typeof data.userCodeById === 'object' ? { ...data.userCodeById } : {};
  game.lastLabConfigById = data.lastLabConfigById && typeof data.lastLabConfigById === 'object' ? { ...data.lastLabConfigById } : {};
  game.hintPenaltiesById = data.hintPenaltiesById && typeof data.hintPenaltiesById === 'object' ? { ...data.hintPenaltiesById } : {};
  game.revealedHintsById = data.revealedHintsById && typeof data.revealedHintsById === 'object' ? { ...data.revealedHintsById } : {};
  world.setUnlockedGates([...game.unlockedGates]);

  // Restore saved player position ONLY if reachable with the loaded gate chain; otherwise return cleanly to Atrium spawn!
  const savedPos = data.playerPos;
  if (savedPos && Number.isFinite(savedPos.x) && Number.isFinite(savedPos.z) && isPositionReachable(savedPos.z, game.unlockedGates)) {
    world.teleportNear(savedPos.x, savedPos.z - 1.4);
  } else {
    world.teleportNear(0, 20.1);
  }
  updateHud();
  return true;
}

// DOM Refs
const viewport = document.getElementById('viewport');
const labelLayer = document.getElementById('label-layer');
const feedbackVignette = document.getElementById('feedback-vignette');
const briefingOverlay = document.getElementById('briefing-overlay');
const btnEnterCitadel = document.getElementById('btn-enter-citadel');
const btnLoadFromIntro = document.getElementById('btn-load-from-intro');
const gateBanner = document.getElementById('gate-banner');
const gbEyebrow = document.getElementById('gb-eyebrow');
const gbTitle = document.getElementById('gb-title');
const gbSub = document.getElementById('gb-sub');
const hudTop = document.getElementById('hud-top');
const hudWingBadge = document.getElementById('hud-wing-badge');
const hudWingName = document.getElementById('hud-wing-name');
const statGates = document.getElementById('stat-gates');
const statCode = document.getElementById('stat-code');
const statLabs = document.getElementById('stat-labs');
const statPoints = document.getElementById('stat-points');
const statReadiness = document.getElementById('stat-readiness');
const btnGfxPreset = document.getElementById('btn-gfx-preset');
const btnToggleAudio = document.getElementById('btn-toggle-audio');
const btnOpenMenu = document.getElementById('btn-open-menu');
const minimapPanel = document.getElementById('minimap-panel');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCtx = minimapCanvas?.getContext('2d') || null;
const insightCard = document.getElementById('insight-card');
const icBadge = document.getElementById('ic-badge');
const icTitle = document.getElementById('ic-title');
const icBody = document.getElementById('ic-body');
const icClose = document.getElementById('ic-close');
const pointsPop = document.getElementById('points-pop');
const toastBanner = document.getElementById('toast-banner');
const actionBtn = document.getElementById('action-btn');
const actionLabel = document.getElementById('action-label');
const objectiveDock = document.getElementById('objective-dock');
const objectiveTag = document.getElementById('objective-tag');
const objectiveDist = document.getElementById('objective-dist');
const objectiveText = document.getElementById('objective-text');
const btnGoalHint = document.getElementById('btn-goal-hint');
const btnGoalGuide = document.getElementById('btn-goal-guide');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalSheet = document.getElementById('modal-sheet');

if (loadSavedRun() && btnLoadFromIntro) {
  btnLoadFromIntro.hidden = false;
}

const audio = createCitadelAudio();

let latestGuidance = null;
let lastGateBumpAt = 0;

const world = createCitadelWorld({
  container: viewport,
  labelLayer,
  cast: CAST,
  stations: STATIONS,
  gates: GATES,
  onInteract: handleInteract,
  onLockedGateBump: (gate) => {
    const now = Date.now();
    if (now - lastGateBumpAt < 1800) return;
    lastGateBumpAt = now;
    audio.playGateLocked?.();
    triggerFeedback('damage');
    const reqs = describeMissingGateRequirements(gate);
    showToast(`🔒 ${gate.name} LOCKED — ${reqs}`);
  },
  onFootstep: (surface) => audio.playFootstep?.(surface),
  onWingChange: (wingId) => {
    const idx = WINGS.findIndex(w => w.id === wingId);
    if (idx >= 0) {
      game.currentWingId = wingId;
      if (!insights.restoring) sev2Feature(sev2WingFeature(wingId));
      audio.setWing?.(idx);
      updateWingBadge();
    }
  }
});

world.setGraphicsPreset?.(game.graphicsPreset);
world.setUnlockedGates([]);
world.setPaused(true);

let vignetteTimer = null;
function triggerFeedback(kind) {
  feedbackVignette.className = 'feedback-vignette ' + (
    kind === 'damage' ? 'hit-damage' : kind === 'unlock' ? 'hit-unlock' : 'hit-positive'
  );
  clearTimeout(vignetteTimer);
  vignetteTimer = setTimeout(() => { feedbackVignette.className = 'feedback-vignette'; }, kind === 'unlock' ? 850 : 420);
  if (kind === 'damage') {
    viewport.classList.remove('shake');
    void viewport.offsetWidth;
    viewport.classList.add('shake');
    setTimeout(() => viewport.classList.remove('shake'), 380);
  }
}

let gateBannerTimer = null;
function showGateBanner(eyebrow, title, sub) {
  gbEyebrow.textContent = eyebrow;
  gbTitle.textContent = title;
  gbSub.textContent = sub;
  gateBanner.hidden = false;
  clearTimeout(gateBannerTimer);
  gateBannerTimer = setTimeout(() => { gateBanner.hidden = true; }, 4800);
}

let toastTimer = null;
function showToast(msg) {
  toastBanner.textContent = msg;
  toastBanner.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBanner.hidden = true; }, 4400);
}

let popTimer = null;
function showPop(text, negative = false) {
  pointsPop.textContent = text;
  pointsPop.className = 'points-pop' + (negative ? ' negative' : '');
  pointsPop.hidden = false;
  clearTimeout(popTimer);
  popTimer = setTimeout(() => { pointsPop.hidden = true; }, 3400);
}

let insightTimer = null;
let insightFadeTimer = null;
function hideInsightCard() {
  if (!insightCard) return;
  insightCard.classList.remove('fading');
  insightCard.hidden = true;
  clearTimeout(insightTimer);
  clearTimeout(insightFadeTimer);
}

function showInsightCard(title, body, badge = '💡 INTERVIEW INSIGHT') {
  if (!insightCard || !game.started || !modalBackdrop.hidden) return;
  icBadge.textContent = badge;
  icTitle.textContent = title;
  icBody.textContent = body;
  insightCard.classList.remove('fading');
  insightCard.hidden = false;
  clearTimeout(insightTimer);
  clearTimeout(insightFadeTimer);
  insightFadeTimer = setTimeout(() => insightCard.classList.add('fading'), 5800);
  insightTimer = setTimeout(() => {
    insightCard.hidden = true;
    insightCard.classList.remove('fading');
  }, 7700);
}
icClose?.addEventListener('click', hideInsightCard);

function updateWingBadge() {
  const idx = Math.max(0, WINGS.findIndex(w => w.id === game.currentWingId));
  const w = WINGS[idx] || WINGS[0];
  hudWingBadge.textContent = `WING ${idx}`;
  hudWingName.textContent = w.label.replace(/^Wing \d+\s*·\s*/i, '');
}

function getTargetCoords(entityId) {
  if (!entityId) return null;
  const st = STATIONS.find(s => s.id === entityId);
  if (st) return { x: st.position.x, z: st.position.z, name: st.name };
  const npc = CAST.find(c => c.id === entityId);
  if (npc) return { x: npc.position.x, z: npc.position.z, name: npc.name };
  return null;
}

function compassDir(dx, dz) {
  const deg = Math.atan2(dx, -dz) * (180 / Math.PI);
  if (deg >= -22.5 && deg < 22.5) return 'North';
  if (deg >= 22.5 && deg < 67.5) return 'NE';
  if (deg >= 67.5 && deg < 112.5) return 'East';
  if (deg >= 112.5 && deg < 157.5) return 'SE';
  if (deg >= 157.5 || deg < -157.5) return 'South';
  if (deg >= -157.5 && deg < -112.5) return 'SW';
  if (deg >= -112.5 && deg < -67.5) return 'West';
  return 'NW';
}

function isGateRequirementsMet(gate) {
  const codeOk = (gate.requiredChallengeIds || []).every(id => game.solvedCoding.has(id));
  const labOk = !gate.requiredLabId || game.passedLabs.has(gate.requiredLabId);
  const deckOk = !gate.requiredTriviaDeckId || game.clearedDecks.has(gate.requiredTriviaDeckId);
  return codeOk && labOk && deckOk;
}

function describeMissingGateRequirements(gate) {
  const parts = [];
  for (const cid of gate.requiredChallengeIds || []) {
    if (!game.solvedCoding.has(cid)) {
      const ch = PYTHON_CHALLENGES.find(c => c.id === cid);
      parts.push(`Solve Python: ${ch ? ch.title : cid}`);
    }
  }
  if (gate.requiredLabId && !game.passedLabs.has(gate.requiredLabId)) {
    const lab = CHAOS_LABS.find(l => l.id === gate.requiredLabId);
    parts.push(`Pass Chaos Lab: ${lab ? lab.title : gate.requiredLabId}`);
  }
  if (gate.requiredTriviaDeckId && !game.clearedDecks.has(gate.requiredTriviaDeckId)) {
    parts.push('Pass Atrium Incident Triage Drill');
  }
  return parts.length ? parts.join(' + ') : 'Ready to unlock!';
}

function isPriorGateChainUnlocked(gateId) {
  for (const g of GATES) {
    if (g.id === gateId) return true;
    if (!game.unlockedGates.has(g.id)) return false;
  }
  return false;
}

function isWingAccessible(wingIdx) {
  if (wingIdx <= 0) return true;
  for (let i = 0; i < wingIdx; i++) {
    const g = GATES[i];
    if (g && !game.unlockedGates.has(g.id)) return false;
  }
  return true;
}

// Strict sequential gate unlock: only the next unopened gate in chain can physically unseal!
function checkAndUnlockGates() {
  for (const gate of GATES) {
    if (game.unlockedGates.has(gate.id)) continue;
    if (!isGateRequirementsMet(gate)) break;

    game.unlockedGates.add(gate.id);
    world.setUnlockedGates([...game.unlockedGates]);
    closeModal();
    audio.playGateUnlock?.(gate.style);
    triggerFeedback('unlock');
    showGateBanner('🔓 SECURITY CLEARANCE GRANTED', gate.unlockHeadline || `${gate.name} OPEN`, gate.unlockSub || 'New wing accessible!');
    world.triggerGateUnlockCinematic?.(gate.id, () => {
      updateHud();
      showInsightCard(gate.unlockHeadline || `${gate.name} Unlocked`, gate.unlockSub || 'Walk forward through the unsealed doorway!', '🔓 WING UNLOCKED');
    });
    updateHud();
    return true;
  }
  return false;
}

function updateHud() {
  trackSev2Progress();
  const progress = {
    unlockedGates: [...game.unlockedGates],
    solvedCoding: [...game.solvedCoding],
    passedLabs: [...game.passedLabs],
    clearedDecks: [...game.clearedDecks]
  };
  const guidance = getCampaignGuidance(progress);
  const rubric = evaluateHiringRubric(progress);
  latestGuidance = guidance;

  updateWingBadge();
  statGates.textContent = `${game.unlockedGates.size} / ${GATES.length}`;
  statCode.textContent = `${game.solvedCoding.size} / ${PYTHON_CHALLENGES.length}`;
  statLabs.textContent = `${game.passedLabs.size} / ${CHAOS_LABS.length}`;
  if (statPoints) statPoints.textContent = `${game.points} pts`;
  const pct = rubric.max > 0 ? Math.round((rubric.total / rubric.max) * 100) : 0;
  statReadiness.textContent = `${pct}%`;

  const gfxLabels = { ultra: '✨ Ultra', high: '⚡ High', fast: '🚀 Fast' };
  btnGfxPreset.textContent = gfxLabels[game.graphicsPreset] || '✨ Ultra';
  btnToggleAudio.textContent = audio.isMuted() ? '🔇' : '🔊';

  objectiveTag.textContent = `🎯 ${guidance.stepLabel || 'ACTIVE OBJECTIVE'}`;
  objectiveText.textContent = guidance.whisper;
  world.setGuidedTarget?.(guidance.targetEntityId || null);

  if (game.started) {
    objectiveDock.hidden = !modalBackdrop.hidden;
  }
  updateGoalDistance();
}

function updateGoalDistance() {
  const target = getTargetCoords(latestGuidance?.targetEntityId);
  if (!target) {
    objectiveDist.textContent = '✓ All wings open';
    btnGoalGuide.hidden = true;
    return;
  }
  const pos = world.getPlayerPosition();
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const m = Math.round(Math.hypot(dx, dz));
  objectiveDist.textContent = m <= 3 ? `✨ Right here (${target.name})` : `🧭 ${m}m ${compassDir(dx, dz)} · ${target.name}`;
  btnGoalGuide.hidden = m <= 3;
}

// Live Architectural Blueprint Mini-Map Renderer
function drawMiniMap() {
  if (!minimapCtx || !game.started || minimapPanel.hidden) return;
  const ctx = minimapCtx;
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // World bounds: x in [-16, 16], z in [-96, 30]
  const toX = (wx) => ((wx + 16) / 32) * (w - 16) + 8;
  const toY = (wz) => ((wz + 96) / 126) * (h - 16) + 8;

  // Draw Citadel Corridor Hall
  ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.fillRect(toX(-13.5), toY(-94), toX(13.5) - toX(-13.5), toY(26) - toY(-94));
  ctx.strokeRect(toX(-13.5), toY(-94), toX(13.5) - toX(-13.5), toY(26) - toY(-94));

  // Draw 4 Physical Security Gates (Red = Locked, Emerald = Open)
  for (const g of GATES) {
    const gy = toY(g.z);
    const open = game.unlockedGates.has(g.id);
    ctx.strokeStyle = open ? '#34d399' : '#fb7185';
    ctx.lineWidth = open ? 2 : 3;
    ctx.beginPath();
    if (open) {
      ctx.moveTo(toX(-13), gy); ctx.lineTo(toX(-4.5), gy);
      ctx.moveTo(toX(4.5), gy); ctx.lineTo(toX(13), gy);
    } else {
      ctx.moveTo(toX(-13), gy); ctx.lineTo(toX(13), gy);
    }
    ctx.stroke();
  }

  // Draw Interactive Stations
  const guidedId = latestGuidance?.targetEntityId;
  for (const st of STATIONS) {
    const sx = toX(st.position.x);
    const sy = toY(st.position.z);
    const isGuided = st.id === guidedId;
    ctx.fillStyle = isGuided ? '#fbbf24' : st.markerColor || '#38bdf8';
    ctx.beginPath();
    ctx.arc(sx, sy, isGuided ? 4 : 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw Player Position & Heading
  const pos = world.getPlayerPosition();
  const px = toX(pos.x);
  const py = toY(pos.z);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px, py, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// Poll nearest interactable prompt + distance + minimap cleanly
setInterval(() => {
  if (!game.started) return;
  updateGoalDistance();
  drawMiniMap();
  if (modalBackdrop.hidden) {
    const near = world.getNearestInteractable?.();
    if (near) {
      actionLabel.textContent = near.prompt;
      actionBtn.hidden = false;
    } else {
      actionBtn.hidden = true;
    }
  }
}, 180);

// Modal Lifecycle
let modalToken = 0;
let activeAbort = null;

function openModal(renderFn, extraClass = '') {
  modalToken += 1;
  activeAbort?.abort();
  activeAbort = null;
  audio.stopVoice?.();
  hideInsightCard();
  world.setPaused(true);
  actionBtn.hidden = true;
  objectiveDock.hidden = true;
  modalSheet.className = 'sheet' + (extraClass ? ` ${extraClass}` : '');
  modalBackdrop.hidden = false;
  renderFn(modalToken);
}

function closeModal() {
  modalToken += 1;
  activeAbort?.abort();
  activeAbort = null;
  audio.stopVoice?.();
  modalBackdrop.hidden = true;
  modalSheet.innerHTML = '';
  if (game.started) {
    world.setPaused(false);
    objectiveDock.hidden = false;
  }
}

modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop && game.started) closeModal();
});
window.addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.code === 'Escape' && !modalBackdrop.hidden && game.started) closeModal();
  if (e.code === 'Tab' && game.started) {
    e.preventDefault();
    if (modalBackdrop.hidden) openDossierModal();
    else closeModal();
  }
});

// =========================================================================
// INTERACTION ROUTER
// =========================================================================
function handleInteract(item) {
  if (!item) return;
  audio.unlock();
  audio.playUiClick?.();
  if (item.type === 'npc') {
    openNpcModal(item.data);
    return;
  }
  if (item.type === 'station') {
    const st = item.data;
    if (st.kind === 'coding') {
      const ch = PYTHON_CHALLENGES.find(c => c.id === st.refId);
      if (ch) openCodingIdeModal(ch);
      return;
    }
    if (st.kind === 'chaos_lab') {
      const lab = CHAOS_LABS.find(l => l.id === st.refId);
      if (lab) openChaosLabModal(lab);
      return;
    }
    if (st.kind === 'trivia') {
      openTriviaModal(st.refId || 'deck_atrium');
      return;
    }
    if (st.kind === 'boss_dossier') {
      openDossierModal();
    }
  }
}

// =========================================================================
// 1. DESKTOP SPLIT-PANE PYTHON 3 CODING IDE (Pyodide WASM + Staff LLM Review)
// =========================================================================
function updateLineNumbers(textarea, gutter) {
  const count = Math.max(1, textarea.value.split('\n').length);
  let nums = '';
  for (let i = 1; i <= count; i++) nums += i + '\n';
  gutter.textContent = nums;
}

function openCodingIdeModal(challenge) {
  insights.ideOpened = true;
  trackSev2Progress();
  let runResult = null;
  let running = false;
  let pyStatus = isPythonReady() ? 'Python 3.12 ready' : 'Python 3.12 loads on first Run (~4s)';
  let reviewing = false;
  let askingInterviewer = false;
  let reviewText = game.lastReviewById[challenge.id] || '';
  if (!Array.isArray(game.interviewerLogById[challenge.id])) {
    game.interviewerLogById[challenge.id] = [];
  }
  const STATIC_HINT_COSTS = [15, 25, 35];

  // Pre-warm Pyodide WASM in the background as soon as the IDE opens!
  preloadPythonRuntime((msg) => {
    pyStatus = msg;
    const stEl = modalSheet.querySelector('#py-runtime-status');
    if (stEl) stEl.textContent = msg;
  }).catch(() => {});

  function render(tokenFromOpen) {
    const myToken = tokenFromOpen || modalToken;
    const currentCode = game.userCodeById[challenge.id] ?? challenge.starterCode;
    const isSolved = game.solvedCoding.has(challenge.id);
    const revealedHints = game.revealedHintsById[challenge.id] || 0;
    const penaltySpent = game.hintPenaltiesById[challenge.id] || 0;
    const potentialAward = Math.max(50, 250 - penaltySpent);
    const ivLog = game.interviewerLogById[challenge.id] || [];
    const nextHintCost = STATIC_HINT_COSTS[revealedHints] ?? 35;
    const gate = challenge.gateId ? GATES.find(g => g.id === challenge.gateId) : null;
    const gateCanUnlockNow = gate && !game.unlockedGates.has(gate.id) && isPriorGateChainUnlocked(gate.id) && isGateRequirementsMet(gate);

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">🐍 PYTHON 3 CODING LOCK · ${escapeHtml(challenge.companyFlavor)} ${gate ? `· UNLOCKS ${escapeHtml(gate.name)}` : '· BONUS ARCADE'}</div>
          <h2 id="modal-title">${isSolved ? '✅ ' : ''}${escapeHtml(challenge.title)}</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>

      <div class="ide-grid">
        <div class="ide-left">
          <div class="meta-badges">
            <span class="m-badge gold">${escapeHtml(challenge.difficulty)}</span>
            <span class="m-badge">Target: ${escapeHtml(challenge.targetComplexity)}</span>
            <span class="m-badge mint">${isSolved ? '🏅 Solved' : `Solo Reward: +${potentialAward} pts`}${penaltySpent > 0 ? ` (-${penaltySpent} hint penalty)` : ''}</span>
          </div>
          <div class="story-box"><strong>Incident Context:</strong> ${escapeHtml(challenge.storyContext)}</div>
          <p style="margin:0 0 12px;font-size:13.5px;line-height:1.6;color:#e2e8f0;white-space:pre-line">${escapeHtml(challenge.description)}</p>

          <div class="eyebrow" style="margin-bottom:6px;color:var(--cyan)">Examples</div>
          ${(challenge.examples || []).map(ex => `
            <div class="example-card"><strong>Input:</strong> ${escapeHtml(ex.input)}\n<strong>Output:</strong> ${escapeHtml(ex.output)}${ex.explanation ? `\n<strong>Why:</strong> ${escapeHtml(ex.explanation)}` : ''}</div>
          `).join('')}

          <div class="interviewer-box">
            <div class="interviewer-head">
              <span class="eyebrow" style="color:var(--cyan)">🎤 ASK LIVE INTERVIEWER (CLARIFICATIONS &amp; DIRECTIONAL HINTS)</span>
              <span style="font:700 10.5px/1 var(--font-mono);color:var(--gold)">Score: ${game.points} pts</span>
            </div>
            <div class="penalty-legend">
              <span class="pl-free">Clarification: Free (+15 1st bonus)</span> ·
              <span class="pl-warn">Nudge: -15 pts</span> ·
              <span class="pl-heavy">Heavy/Code Ask: -40 pts (no full answers!)</span>
            </div>
            ${ivLog.length ? `
              <div class="interviewer-log" id="iv-log">
                ${ivLog.map(m => `
                  <div class="iv-msg ${m.role}">
                    <strong>${m.role === 'user' ? 'You' : 'Interviewer'}:</strong>
                    ${m.tier ? `<span class="iv-tier ${escapeHtml(m.tier)}">${escapeHtml(m.tierLabel || m.tier)}</span>` : ''}
                    <div style="margin-top:3px">${escapeHtml(m.content)}</div>
                  </div>
                `).join('')}
              </div>
            ` : ''}
            <form class="ai-ask-form" id="ide-interviewer-form" style="margin-top:4px">
              <input type="text" id="ide-interviewer-input" maxlength="360" placeholder="Ask a clarifying question (e.g. edge cases, constraints) or request a directional hint..." autocomplete="off" ${askingInterviewer ? 'disabled' : ''}>
              <button type="submit" class="btn-hud primary" id="ide-interviewer-submit" ${askingInterviewer ? 'disabled' : ''}>${askingInterviewer ? 'Thinking…' : 'Ask'}</button>
            </form>
          </div>

          <details class="hint-drawer" ${revealedHints > 0 ? 'open' : ''}>
            <summary>💡 Static Staff Hints (${revealedHints}/${challenge.hints?.length || 0} unlocked · costs points)</summary>
            <div style="margin-top:8px;font-size:12.5px;line-height:1.5;color:#fef3c7">
              ${revealedHints === 0 ? '<p style="margin:0 0 8px;color:var(--muted)">Try solving solo first for the full <strong>+250 pts</strong> Solo Mastery reward! Each unlocked hint reduces your score.</p>' : ''}
              ${(challenge.hints || []).slice(0, revealedHints).map((h, i) => `<p style="margin:0 0 6px"><strong>Hint ${i + 1}:</strong> ${escapeHtml(h)}</p>`).join('')}
              ${revealedHints < (challenge.hints?.length || 0) ? `<button type="button" class="od-btn" id="btn-next-hint">Reveal Hint ${revealedHints + 1}/${challenge.hints.length} (-${nextHintCost} pts)</button>` : ''}
              ${isSolved ? `<button type="button" class="od-btn" id="btn-show-ref" style="margin-left:6px">📘 View Reference Solution (Free — already solved!)</button>` : ''}
            </div>
          </details>

          ${Array.isArray(challenge.interviewFollowUps) && challenge.interviewFollowUps.length ? `
            <details class="hint-drawer" style="border-color:rgba(168,85,247,0.38);background:rgba(88,28,135,0.16)">
              <summary style="color:#e9d5ff">🎤 Triple Point / FinTech Staff Follow-Up Questions (${challenge.interviewFollowUps.length})</summary>
              <ul style="margin:8px 0 0;padding-left:18px;font-size:12px;line-height:1.5;color:#ede9fe">
                ${challenge.interviewFollowUps.map(q => `<li style="margin-bottom:5px">${escapeHtml(q)}</li>`).join('')}
              </ul>
            </details>
          ` : ''}

          ${reviewText ? `
            <div class="staff-review-box">
              <div class="eyebrow" style="color:#c084fc;margin-bottom:6px">🧠 STAFF ENGINEER CODE REVIEW (TRIPLE POINT / FINTECH BAR)</div>
              ${escapeHtml(reviewText)}
            </div>
          ` : ''}
        </div>

        <div class="ide-right">
          <div class="ide-toolbar">
            <div class="ide-toolbar-group">
              <span style="font:700 11.5px/1 var(--font-mono);color:var(--cyan)">solution.py</span>
              <span id="py-runtime-status" style="font:500 11px/1 var(--font-mono);color:var(--muted)">${escapeHtml(pyStatus)}</span>
            </div>
            <div class="ide-toolbar-group">
              <button type="button" class="btn-hud" id="btn-reset-code" title="Restore starter template">↺ Reset</button>
              <button type="button" class="btn-hud" id="btn-staff-review" ${reviewing ? 'disabled' : ''}>
                ${reviewing ? '⏳ Reviewing…' : '🧠 Staff AI Review'}
              </button>
              <button type="button" class="btn-hud primary" id="btn-run-py" ${running ? 'disabled' : ''}>
                ${running ? '⏳ Running CPython…' : '⚡ Run Tests (Ctrl+Enter)'}
              </button>
              ${gateCanUnlockNow ? `<button type="button" class="btn-hud success" id="btn-unlock-now">🔓 Unseal Gate →</button>` : ''}
            </div>
          </div>

          <div class="editor-shell">
            <pre class="editor-gutter" id="editor-gutter"></pre>
            <div class="editor-stage">
              <pre class="code-highlight" id="py-code-highlight" aria-hidden="true"></pre>
              <textarea class="code-editor" id="py-code-editor" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off">${escapeHtml(currentCode)}</textarea>
            </div>
            <div class="ac-popup" id="py-ac-popup" hidden role="listbox" aria-label="Python autocomplete"></div>
          </div>

          <div class="test-console" id="py-test-console">
            ${!runResult ? `
              <div style="color:var(--muted)">Press <strong>⚡ Run Tests</strong> (or <kbd>Ctrl+Enter</kbd>) to execute your Python 3 solution inside WebAssembly CPython against all visible + hidden FinTech edge-case tests.</div>
            ` : runResult.compileError ? `
              <div class="test-row fail"><strong>❌ Syntax / Runtime Error</strong><span>${runResult.elapsedMs || 0} ms</span></div>
              <div class="test-err">${escapeHtml(runResult.compileError)}</div>
            ` : `
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                <strong style="color:${runResult.ok ? 'var(--mint)' : 'var(--rose)'}">
                  ${runResult.ok ? '✅ ALL DETERMINISTIC TESTS PASSED!' : `❌ ${runResult.passedCount} / ${runResult.totalCount} Tests Passed`}
                </strong>
                <span style="color:var(--muted)">${runResult.elapsedMs} ms total</span>
              </div>
              ${(runResult.results || []).map(r => `
                <div class="test-row ${r.passed ? 'pass' : 'fail'}">
                  <div>
                    <strong>${r.passed ? '✓' : '✕'} ${r.hidden ? '[Hidden] ' : ''}${escapeHtml(r.name)}</strong>
                    ${r.error ? `<div class="test-err">${escapeHtml(r.error)}</div>` : ''}
                  </div>
                  <span>${r.elapsedMs}ms</span>
                </div>
              `).join('')}
              ${runResult.stdout ? `<div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.2);color:#94a3b8"><strong>stdout:</strong>\n${escapeHtml(runResult.stdout)}</div>` : ''}
            `}
          </div>
        </div>
      </div>
    `;

    const editor = modalSheet.querySelector('#py-code-editor');
    const highlightEl = modalSheet.querySelector('#py-code-highlight');
    const gutter = modalSheet.querySelector('#editor-gutter');
    const acPopup = modalSheet.querySelector('#py-ac-popup');

    attachPythonEditor({
      textarea: editor,
      highlightEl,
      gutterEl: gutter,
      acPopupEl: acPopup,
      onChange: (nextVal) => { game.userCodeById[challenge.id] = nextVal; },
      onRunShortcut: executeTests
    });

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelector('#btn-reset-code').addEventListener('click', () => {
      game.userCodeById[challenge.id] = challenge.starterCode;
      render(myToken);
    });
    modalSheet.querySelector('#btn-next-hint')?.addEventListener('click', () => {
      sev2Feature('hint-used');
      const curCount = game.revealedHintsById[challenge.id] || 0;
      const cost = STATIC_HINT_COSTS[curCount] ?? 35;
      game.revealedHintsById[challenge.id] = Math.min((challenge.hints?.length || 0), curCount + 1);
      if (!game.solvedCoding.has(challenge.id)) {
        game.hintPenaltiesById[challenge.id] = (game.hintPenaltiesById[challenge.id] || 0) + cost;
        adjustPoints(-cost, `Static Hint #${curCount + 1}`);
        audio.playTestFail?.();
      }
      render(myToken);
    });
    modalSheet.querySelector('#btn-show-ref')?.addEventListener('click', () => {
      sev2Feature('reference-viewed');
      game.userCodeById[challenge.id] = challenge.referenceSolution;
      showToast('📘 Loaded optimal reference solution into editor for study!');
      render(myToken);
    });
    modalSheet.querySelector('#btn-unlock-now')?.addEventListener('click', () => {
      checkAndUnlockGates();
    });

    // Live Interviewer Q&A (Clarifications + Strictly Directional Hints + Point Penalties)
    modalSheet.querySelector('#ide-interviewer-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (askingInterviewer) return;
      const inp = modalSheet.querySelector('#ide-interviewer-input');
      const q = inp?.value?.trim() || '';
      if (q.length < 2) return;

      sev2Feature('interviewer-ask');
      const cls = classifyInterviewerQuestion(q);
      const log = game.interviewerLogById[challenge.id];
      log.push({ role: 'user', content: q, tier: cls.tier, tierLabel: cls.label });

      // Apply transparent points incentive: reward first smart clarification, penalize nudges & heavy/solution asks!
      if (!game.solvedCoding.has(challenge.id)) {
        if (cls.penalty < 0) {
          game.hintPenaltiesById[challenge.id] = (game.hintPenaltiesById[challenge.id] || 0) + Math.abs(cls.penalty);
          adjustPoints(cls.penalty, cls.tier === 'heavy_hint' ? 'Heavy Hint Penalty — solve it yourself!' : 'Directional Nudge');
          audio.playTestFail?.();
        } else if (!game.clarifyBonusIds.has(challenge.id)) {
          game.clarifyBonusIds.add(challenge.id);
          adjustPoints(15, 'Sharp Requirements Clarification!');
          audio.playTestPass?.();
        }
      }

      askingInterviewer = true;
      const placeholderIdx = log.push({ role: 'assistant', content: 'Interviewer is thinking…' }) - 1;
      render(myToken);
      const scrollLog = () => {
        const el = modalSheet.querySelector('#iv-log');
        if (el) el.scrollTop = el.scrollHeight;
      };
      scrollLog();

      const priorTurns = log.slice(0, placeholderIdx - 1).slice(-4).map(m => ({ role: m.role, content: m.content }));
      const strictSystem =
        `You are a Principal FinTech Engineer interviewing a Senior Backend candidate live on "${challenge.title}" (target: ${challenge.targetComplexity}). ` +
        (cls.tier === 'heavy_hint'
          ? 'The candidate asked for direct code, exact steps, or a full solution. STRICTLY REFUSE to provide code, pseudocode, or full steps. Give ONLY ONE short directional conceptual hint (2–3 sentences) and challenge them to write it themselves.'
          : cls.tier === 'light_hint'
            ? 'Give ONLY ONE short directional conceptual nudge (2–3 sentences). NEVER write Python code or reveal the complete algorithm.'
            : 'Answer their clarifying question about requirements, constraints, or edge cases directly and crisply (2–3 sentences) WITHOUT spoiling the algorithm or giving code.') +
        ' Absolute rule: NEVER reveal complete answers or code blocks.';

      activeAbort?.abort();
      const ctrl = new AbortController();
      activeAbort = ctrl;
      try {
        const result = await callSev2Ai({
          path: '/sev2/interviewer-ask',
          body: {
            challengeId: challenge.id,
            challengeTitle: challenge.title,
            targetComplexity: challenge.targetComplexity,
            question: q,
            code: (game.userCodeById[challenge.id] ?? challenge.starterCode).slice(0, 4500),
            history: priorTurns
          },
          fallbackMessages: [
            { role: 'system', content: strictSystem },
            ...priorTurns,
            {
              role: 'user',
              content: `Problem: ${challenge.title}\nDescription: ${challenge.description.slice(0, 600)}\nCandidate question: ${q}`
            }
          ],
          signal: ctrl.signal,
          onDelta: (partial) => {
            if (myToken !== modalToken) return;
            log[placeholderIdx].content = partial;
            const msgs = modalSheet.querySelectorAll('#iv-log .iv-msg.assistant');
            const lastMsg = msgs[msgs.length - 1];
            if (lastMsg) lastMsg.lastElementChild.textContent = partial;
            scrollLog();
          }
        });
        if (myToken !== modalToken) return;
        log[placeholderIdx].content = result.text;
      } catch (_) {
        if (myToken !== modalToken) return;
        log[placeholderIdx].content =
          cls.tier === 'heavy_hint'
            ? 'I cannot write the solution for you—focus on the core invariant first, pick an O(1)/O(log N) structure, and test edge cases directly in the runner.'
            : (challenge.hints?.[0] || 'Check the problem constraints and examples above, and verify edge cases step by step.');
      } finally {
        askingInterviewer = false;
        if (myToken === modalToken) {
          render(myToken);
          scrollLog();
        }
      }
    });

    async function executeTests() {
      if (running) return;
      running = true;
      const code = editor.value;
      game.userCodeById[challenge.id] = code;
      insights.codeRuns += 1;
      trackSev2Progress();
      render(myToken);

      const res = await runPythonChallenge(code, challenge, (msg) => {
        pyStatus = msg;
        const stEl = modalSheet.querySelector('#py-runtime-status');
        if (stEl) stEl.textContent = msg;
      });
      if (myToken !== modalToken) return;
      running = false;
      runResult = res;

      if (res.ok) {
        const newlySolved = !game.solvedCoding.has(challenge.id);
        game.solvedCoding.add(challenge.id);
        audio.playTestPass?.();
        triggerFeedback('positive');
        if (newlySolved) {
          const penalty = game.hintPenaltiesById[challenge.id] || 0;
          const reward = Math.max(50, 250 - penalty);
          adjustPoints(reward, penalty === 0 ? `🏅 Solo Mastery · ${challenge.title}` : `Cleared · ${challenge.title}`);
        }
        updateHud();
        render(myToken);
        // Automatically request Staff LLM code review right after passing so you get Big-O + interview follow-up!
        requestStaffCodeReview(code, res);
      } else {
        audio.playTestFail?.();
        triggerFeedback('damage');
        render(myToken);
      }
    }

    async function requestStaffCodeReview(codeOverride, resultOverride) {
      if (reviewing) return;
      reviewing = true;
      sev2Feature('code-review');
      render(myToken);
      const code = codeOverride ?? (game.userCodeById[challenge.id] ?? challenge.starterCode);
      const res = resultOverride ?? runResult;
      const failedTests = (res?.results || []).filter(r => !r.passed).slice(0, 4).map(r => `${r.name}: ${r.error || 'failed'}`);

      activeAbort?.abort();
      const ctrl = new AbortController();
      activeAbort = ctrl;
      try {
        const result = await callSev2Ai({
          path: '/sev2/code-review',
          body: {
            challengeId: challenge.id,
            challengeTitle: challenge.title,
            targetComplexity: challenge.targetComplexity,
            code: code.slice(0, 9000),
            passedCount: res?.passedCount ?? 0,
            totalCount: res?.totalCount ?? 0,
            failedTests
          },
          fallbackMessages: [
            {
              role: 'system',
              content:
                `You are a Principal FinTech Engineer conducting a Tier-1 fintech caliber Senior Python code review for "${challenge.title}" (target complexity: ${challenge.targetComplexity}). ` +
                'Be concise (<=180 words), warm, and rigorous: state Time/Space Big-O, 1 strong point, 1 concrete FinTech production edge case (integer minor units, lock ordering, concurrency, memory), and 1 sharp follow-up question. Never dump a full corrected solution if tests failed.'
            },
            {
              role: 'user',
              content: `Tests passed: ${res?.passedCount ?? 0}/${res?.totalCount ?? 0}${failedTests.length ? `\nFailed: ${failedTests.join('; ')}` : ''}\n\nPython code:\n${code.slice(0, 3500)}`
            }
          ],
          signal: ctrl.signal,
          onDelta: (partial) => {
            if (myToken !== modalToken) return;
            reviewText = partial;
            const box = modalSheet.querySelector('.staff-review-box');
            if (box) box.textContent = partial;
          }
        });
        if (myToken !== modalToken) return;
        reviewText = result.text;
        game.lastReviewById[challenge.id] = reviewText;
      } catch (_) {
        if (myToken !== modalToken) return;
        reviewText = res?.ok
          ? `All ${res.passedCount}/${res.totalCount} deterministic tests passed (${res.elapsedMs}ms). Target complexity: ${challenge.targetComplexity}. In a senior fintech loop, be ready to defend memory bounds, integer minor-unit precision, and thread-safety under concurrent load.`
          : 'AI reviewer temporarily unavailable (daily cloud quota reached and local Qwen gateway unreachable). Check edge cases and re-run tests!';
      } finally {
        reviewing = false;
        if (myToken === modalToken) render(myToken);
      }
    }

    modalSheet.querySelector('#btn-run-py').addEventListener('click', executeTests);
    modalSheet.querySelector('#btn-staff-review').addEventListener('click', () => requestStaffCodeReview());
  }

  openModal(render, 'coding-ide');
}

// =========================================================================
// 2. INTERACTIVE SYSTEM DESIGN & PRODUCTION CHAOS SIMULATOR MODAL
// =========================================================================
function openChaosLabModal(lab) {
  let simResult = game.lastLabResultById[lab.id] || null;
  let reviewText = game.lastDesignReviewById[lab.id] || '';
  let reviewing = false;

  if (!game.lastLabConfigById[lab.id]) {
    const initial = {};
    for (const slot of lab.slots) initial[slot.id] = slot.options[0].id;
    game.lastLabConfigById[lab.id] = initial;
  }

  function render(tokenFromOpen) {
    const myToken = tokenFromOpen || modalToken;
    const config = game.lastLabConfigById[lab.id];
    const isPassed = game.passedLabs.has(lab.id);
    const gate = lab.gateId ? GATES.find(g => g.id === lab.gateId) : null;
    const gateReady = gate && !game.unlockedGates.has(gate.id) && isPriorGateChainUnlocked(gate.id) && isGateRequirementsMet(gate);

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">🔥 SYSTEM DESIGN CHAOS LAB · ${escapeHtml(lab.companyFlavor)}</div>
          <h2 id="modal-title">${isPassed ? '✅ ' : ''}${escapeHtml(lab.title)}</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <div class="story-box">${escapeHtml(lab.incidentBrief)}</div>

      <div class="chaos-grid">
        ${lab.slots.map(slot => `
          <div class="slot-card">
            <label for="lab-slot-${escapeHtml(slot.id)}">${escapeHtml(slot.label)}</label>
            <select id="lab-slot-${escapeHtml(slot.id)}" data-slot-id="${escapeHtml(slot.id)}">
              ${slot.options.map(opt => `
                <option value="${escapeHtml(opt.id)}" ${config[slot.id] === opt.id ? 'selected' : ''}>
                  ${escapeHtml(opt.label)}
                </option>
              `).join('')}
            </select>
            <div style="margin-top:6px;font-size:11.5px;color:var(--muted)">
              ${escapeHtml(slot.options.find(o => o.id === config[slot.id])?.detail || '')}
            </div>
          </div>
        `).join('')}
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:12px 0">
        <button type="button" class="btn-hud primary" id="btn-fire-chaos">🔥 Inject Production Chaos &amp; Simulate</button>
        <button type="button" class="btn-hud" id="btn-design-review" ${!simResult || reviewing ? 'disabled' : ''}>
          ${reviewing ? '⏳ Reviewing Architecture…' : '🧠 Defend Design to Staff Reviewer'}
        </button>
        ${gateReady ? `<button type="button" class="btn-hud success" id="btn-lab-unlock">🔓 Unseal Gate Now →</button>` : ''}
      </div>

      ${simResult ? `
        <div class="metrics-strip">
          ${(simResult.metrics || []).map(m => `
            <div class="metric-tile ${m.ok ? 'ok' : 'bad'}">
              <div class="mt-k">${escapeHtml(m.label)}</div>
              <div class="mt-v">${escapeHtml(m.value)}</div>
              <div class="mt-t">Target: ${escapeHtml(m.target)}</div>
            </div>
          `).join('')}
        </div>
        <div class="story-box" style="border-color:${simResult.passed ? 'var(--mint)' : 'var(--rose)'}">
          <strong style="color:${simResult.passed ? 'var(--mint)' : 'var(--rose)'}">
            ${simResult.passed ? '✅ ARCHITECTURE SURVIVED PRODUCTION CHAOS!' : '⚠️ PRODUCTION FAILURE DETECTED'}
          </strong><br>
          ${escapeHtml(simResult.rootCauseSummary)}
          <div style="margin-top:8px;color:var(--cyan);font-size:12.5px"><strong>💡 Staff Interview Takeaway:</strong> ${escapeHtml(simResult.staffTakeaway)}</div>
        </div>
        <div class="test-console">
          ${(simResult.incidentLog || []).map(line => `<div style="margin-bottom:3px;color:#cbd5e1">${escapeHtml(line)}</div>`).join('')}
        </div>
      ` : ''}

      ${reviewText ? `
        <div class="staff-review-box">
          <div class="eyebrow" style="color:#c084fc;margin-bottom:6px">🧠 STAFF SYSTEM DESIGN CRITIQUE</div>
          ${escapeHtml(reviewText)}
        </div>
      ` : ''}
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-slot-id]').forEach(sel => {
      sel.addEventListener('change', () => {
        config[sel.dataset.slotId] = sel.value;
        render(myToken);
      });
    });

    modalSheet.querySelector('#btn-fire-chaos').addEventListener('click', () => {
      sev2Feature('chaos-lab-run');
      const outcome = evaluateChaosLab(lab.id, config);
      simResult = outcome;
      game.lastLabResultById[lab.id] = outcome;
      if (outcome.passed) {
        const fresh = !game.passedLabs.has(lab.id);
        game.passedLabs.add(lab.id);
        audio.playTestPass?.();
        triggerFeedback('positive');
        if (fresh) adjustPoints(200, `Chaos Lab Survived · ${lab.title}`);
        updateHud();
        render(myToken);
      } else {
        audio.playChaosAlert?.();
        triggerFeedback('damage');
        showPop('⚠️ CHAOS BREACH — Tweak architecture & retry', true);
        render(myToken);
      }
    });

    modalSheet.querySelector('#btn-lab-unlock')?.addEventListener('click', () => {
      checkAndUnlockGates();
    });

    modalSheet.querySelector('#btn-design-review')?.addEventListener('click', async () => {
      if (!simResult || reviewing) return;
      reviewing = true;
      sev2Feature('design-review');
      render(myToken);
      const chosen = {};
      for (const slot of lab.slots) {
        const opt = slot.options.find(o => o.id === config[slot.id]);
        chosen[slot.label] = opt ? opt.label : config[slot.id];
      }
      activeAbort?.abort();
      const ctrl = new AbortController();
      activeAbort = ctrl;
      try {
        const result = await callSev2Ai({
          path: '/sev2/design-review',
          body: {
            labId: lab.id,
            labTitle: lab.title,
            chosenArchitecture: chosen,
            simMetrics: simResult.metrics,
            passed: simResult.passed
          },
          fallbackMessages: [
            {
              role: 'system',
              content:
                `You are a Principal FinTech Systems Architect reviewing a candidate's architecture for "${lab.title}" (Tier-1 fintech Senior System Design bar). ` +
                'Give concise (<=160 words) critique: 1 praise, 1 real production tradeoff/failure probe (CAP, lock ordering, <250ms card auth, outbox, RPO=0), and 1 bar-raiser follow-up question.'
            },
            {
              role: 'user',
              content: `Outcome: ${simResult.passed ? 'PASSED' : 'FAILED'}\nChosen architecture: ${JSON.stringify(chosen)}\nMetrics: ${JSON.stringify(simResult.metrics)}`
            }
          ],
          signal: ctrl.signal
        });
        if (myToken !== modalToken) return;
        reviewText = result.text || simResult.staffTakeaway;
        game.lastDesignReviewById[lab.id] = reviewText;
      } catch (_) {
        if (myToken !== modalToken) return;
        reviewText = simResult.staffTakeaway;
      } finally {
        reviewing = false;
        if (myToken === modalToken) render(myToken);
      }
    });
  }

  openModal(render, 'chaos-modal');
}

// =========================================================================
// 3. WAR-ROOM INCIDENT DEBUGGING TRIVIA DRILL MODAL
// =========================================================================
function openTriviaModal(initialDeckId = 'deck_atrium') {
  let deckId = TRIVIA_DECKS[initialDeckId] ? initialDeckId : 'deck_atrium';
  let qIndex = 0;
  let selectedIdx = null;
  let correctCount = 0;

  function render() {
    const deck = TRIVIA_DECKS[deckId];
    const questions = deck.questions || [];
    const q = questions[qIndex];
    const finished = qIndex >= questions.length;
    const deckPassed = game.clearedDecks.has(deckId);
    const gate1 = GATES[0];
    const gate1Ready = deckId === 'deck_atrium' && !game.unlockedGates.has(gate1.id) && isGateRequirementsMet(gate1);

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">⚡ FINTECH WAR-ROOM INCIDENT TRIAGE · ${escapeHtml(deck.title)}</div>
          <h2 id="modal-title">${deckPassed ? '✅ ' : ''}${escapeHtml(deck.title)} (${Math.min(qIndex + 1, questions.length)}/${questions.length})</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
        ${Object.entries(TRIVIA_DECKS).map(([id, d]) => `
          <button type="button" class="od-btn ${id === deckId ? 'od-btn-primary' : ''}" data-switch-deck="${escapeHtml(id)}">
            ${game.clearedDecks.has(id) ? '✓ ' : ''}${escapeHtml(d.shortTitle || d.title)}
          </button>
        `).join('')}
      </div>

      ${finished ? `
        <div class="story-box" style="border-color:${correctCount >= Math.ceil(questions.length * 0.75) ? 'var(--mint)' : 'var(--amber)'}">
          <strong>Drill Complete: ${correctCount} / ${questions.length} Correct</strong><br>
          ${correctCount >= Math.ceil(questions.length * 0.75)
            ? 'Clearance verified! You spotted the exact FinTech production traps Senior interviewers love to test.'
            : 'Score at least 3/4 to clear this War-Room deck. Review the explanations and run it again!'}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-hud primary" id="btn-retry-deck">↺ Retake Drill</button>
          ${gate1Ready ? `<button type="button" class="btn-hud success" id="btn-trivia-unlock">🔓 Unseal Gate 1 →</button>` : ''}
        </div>
      ` : `
        <div class="meta-badges">
          <span class="m-badge gold">${escapeHtml(q.companyTag || 'FinTech Core')}</span>
          <span class="m-badge">Question ${qIndex + 1} of ${questions.length}</span>
        </div>
        <div class="dialogue-box">${escapeHtml(q.prompt)}</div>
        <div class="topic-grid">
          ${q.options.map((opt, idx) => {
            const cls = selectedIdx === null ? '' : idx === q.correctIndex ? 'correct' : idx === selectedIdx ? 'wrong' : '';
            return `
              <button type="button" class="topic-btn ${cls}" data-opt-idx="${idx}" ${selectedIdx !== null ? 'disabled' : ''}>
                <span><strong>${String.fromCharCode(65 + idx)}.</strong> ${escapeHtml(opt)}</span>
                <span class="count-pill">${selectedIdx === null ? 'Pick' : idx === q.correctIndex ? '✓ Correct' : idx === selectedIdx ? '✕ Trap' : ''}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${selectedIdx !== null ? `
          <div class="story-box" style="border-color:var(--cyan)">
            <strong>Why:</strong> ${escapeHtml(q.explanation)}<br>
            <div style="margin-top:6px;color:var(--mint)"><strong>🎤 Interview Soundbite:</strong> “${escapeHtml(q.interviewSoundbite)}”</div>
          </div>
          <button type="button" class="btn-hud primary" id="btn-next-q">${qIndex + 1 < questions.length ? 'Next Question →' : 'Finish Drill →'}</button>
        ` : ''}
      `}
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-switch-deck]').forEach(btn => {
      btn.addEventListener('click', () => {
        deckId = btn.dataset.switchDeck;
        qIndex = 0; selectedIdx = null; correctCount = 0;
        render();
      });
    });
    modalSheet.querySelectorAll('[data-opt-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedIdx = Number(btn.dataset.optIdx);
        if (selectedIdx === q.correctIndex) {
          correctCount += 1;
          audio.playTestPass?.();
          triggerFeedback('positive');
        } else {
          audio.playTestFail?.();
          triggerFeedback('damage');
        }
        render();
      });
    });
    modalSheet.querySelector('#btn-next-q')?.addEventListener('click', () => {
      qIndex += 1;
      selectedIdx = null;
      if (qIndex >= questions.length && correctCount >= Math.ceil(questions.length * 0.75)) {
        const fresh = !game.clearedDecks.has(deckId);
        game.clearedDecks.add(deckId);
        if (fresh) adjustPoints(100, `War-Room Deck · ${deck.title}`);
        updateHud();
      }
      render();
    });
    modalSheet.querySelector('#btn-retry-deck')?.addEventListener('click', () => {
      qIndex = 0; selectedIdx = null; correctCount = 0;
      render();
    });
    modalSheet.querySelector('#btn-trivia-unlock')?.addEventListener('click', () => {
      checkAndUnlockGates();
    });
  }

  openModal(render);
}

// =========================================================================
// 4. STAFF / PRINCIPAL FINTECH NPC INTERVIEW MODAL (Live Workers AI + Aura-2 Voices)
// =========================================================================
function openNpcModal(person) {
  let currentReply = person.greeting;
  let takeaway = '';
  let encounterToken = 0;

  function render(tokenFromOpen) {
    if (tokenFromOpen) encounterToken = tokenFromOpen;
    if (encounterToken !== modalToken) return;

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">${escapeHtml(person.badge)} · ${escapeHtml(person.role)}</div>
          <h2 id="modal-title">${escapeHtml(person.name)}</h2>
        </div>
        <div style="display:flex;gap:6px">
          <button type="button" class="close-btn" id="btn-voice-replay">🎙️ Voice</button>
          <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
        </div>
      </div>
      <p style="margin:0 0 10px;font-size:12.5px;color:var(--muted)">${escapeHtml(person.specialtySummary)}</p>
      <div class="dialogue-box" id="npc-reply-box">${escapeHtml(currentReply)}</div>
      ${takeaway ? `<div class="story-box" style="border-color:var(--mint);color:#ccfbf1"><strong>💡 Key Interview Takeaway:</strong> ${escapeHtml(takeaway)}</div>` : ''}

      <div class="eyebrow" style="margin-bottom:6px">Ask ${escapeHtml(person.name)}</div>
      <div class="topic-grid">
        ${(person.topics || []).map(t => `
          <button type="button" class="topic-btn" data-topic-id="${escapeHtml(t.id)}">
            <span>${escapeHtml(t.label)}</span>
            <span class="count-pill">Briefing</span>
          </button>
        `).join('')}
      </div>

      <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
        <div class="eyebrow" style="color:var(--cyan)">⚡ Live Senior FinTech Mock Interview — Ask or Defend Your Approach</div>
        <form class="ai-ask-form" id="npc-ai-form">
          <input type="text" id="npc-ai-input" maxlength="340" placeholder="Ask about classic LLD, ledgers, order books, or pitch your system design..." autocomplete="off">
          <button type="submit" class="btn-hud primary" id="npc-ai-submit">Ask</button>
        </form>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelector('#btn-voice-replay').addEventListener('click', () => {
      audio.unlock();
      sev2Feature('voice-replay');
      audio.speakNpcLine?.(person.id, currentReply);
    });
    modalSheet.querySelectorAll('[data-topic-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        audio.unlock();
        const topic = person.topics.find(t => t.id === btn.dataset.topicId);
        if (!topic) return;
        currentReply = topic.response;
        takeaway = topic.takeaway || '';
        audio.speakNpcLine?.(person.id, currentReply);
        render();
      });
    });

    const form = modalSheet.querySelector('#npc-ai-form');
    const input = modalSheet.querySelector('#npc-ai-input');
    const submit = modalSheet.querySelector('#npc-ai-submit');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (q.length < 2) return;
      sev2Feature('npc-chat');
      input.disabled = true;
      submit.disabled = true;
      submit.textContent = 'Thinking…';
      takeaway = '';

      const history = game.aiHistoryByCast[person.id] || [];
      const reqToken = encounterToken;
      activeAbort?.abort();
      const ctrl = new AbortController();
      activeAbort = ctrl;
      const replyBox = modalSheet.querySelector('#npc-reply-box');
      if (replyBox) replyBox.textContent = `${person.name} is thinking…`;

      const fallbackSystem =
        `You are ${person.name} (${person.role}) inside Triple Point, a three-city (Pune, San Francisco, New York) fintech world, coaching a Senior Backend Engineer preparing for a senior fintech interview. ` +
        `Domain expertise: ${person.specialtySummary}. ` +
        'Answer the candidate directly, accurately, and concisely (3–5 crisp sentences, ~70–130 words) with real FinTech production depth (integer minor units, sorted lock ordering, Transactional Outbox, <250ms card auth, Stand-in Processing, RPO=0 failover) and end with 1 sharp follow-up question.';

      try {
        const result = await callSev2Ai({
          path: '/sev2/chat',
          body: {
            specialistId: person.id,
            question: q,
            unlockedGates: [...game.unlockedGates],
            contextSummary: `Solved ${game.solvedCoding.size}/7 Python labs, ${game.passedLabs.size}/3 chaos labs, ${game.unlockedGates.size}/4 gates open.`,
            history: history.slice(-4)
          },
          fallbackMessages: [
            { role: 'system', content: fallbackSystem },
            ...history.slice(-4),
            { role: 'user', content: q }
          ],
          signal: ctrl.signal,
          onDelta: (partial) => {
            if (reqToken !== modalToken) return;
            currentReply = partial;
            const liveBox = modalSheet.querySelector('#npc-reply-box');
            if (liveBox) liveBox.textContent = partial;
          }
        });
        if (reqToken !== modalToken) return;
        currentReply = result.text;
        history.push({ role: 'user', content: q.slice(0, 380) }, { role: 'assistant', content: currentReply.slice(0, 560) });
        game.aiHistoryByCast[person.id] = history.slice(-4);
        if (result.provider === 'Workers AI') audio.speakNpcLine?.(person.id, currentReply);
      } catch (_) {
        if (reqToken !== modalToken) return;
        currentReply = `⚠️ Live AI is temporarily unreachable (Cloudflare daily free quota hit and local Qwen3.5-9B gateway offline). Meanwhile, check ${person.name}’s briefing buttons below!`;
      }
      render();
    });
  }

  openModal(render);
}

// =========================================================================
// 5. CITADEL MENU (Save/Load, Wing Teleports, All Challenges, World Switcher)
// =========================================================================
function openMenuModal() {
  openModal(() => {
    const saved = loadSavedRun();
    const saveText = saved
      ? `Saved: ${saved.unlockedGates?.length || 0}/4 gates · ${saved.solvedCoding?.length || 0}/7 Python · ${saved.passedLabs?.length || 0}/3 labs`
      : 'No saved run yet. Save manually anytime to keep your 4–5 hour interview prep progress.';

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">TRIPLE POINT · COMMAND MENU</div>
          <h2 id="modal-title">Save, Fast-Travel &amp; Worlds</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>

      <div class="slot-card" style="margin-bottom:14px;border-color:var(--border-gold)">
        <div class="eyebrow" style="margin-bottom:6px">💾 Manual Save &amp; Load</div>
        <div style="font-size:12.5px;color:#cbd5e1;margin-bottom:10px">${escapeHtml(saveText)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn-hud primary" id="m-save">💾 Save Progress</button>
          <button type="button" class="btn-hud" id="m-load" ${saved ? '' : 'disabled'}>📂 Load Saved Run</button>
          <button type="button" class="btn-hud" id="m-restart">↺ Start Fresh</button>
        </div>
      </div>

      <div class="eyebrow" style="margin-bottom:7px">Fast-Travel Unlocked Wings</div>
      <div class="wing-grid">
        ${WINGS.map((w, idx) => {
          const open = isWingAccessible(idx);
          return `
            <button type="button" class="topic-btn" data-jump-wing="${escapeHtml(w.id)}" ${open ? '' : 'disabled'}>
              <span>${open ? '🔓' : '🔒'} ${escapeHtml(w.label)}</span>
              <span class="count-pill">${open ? 'Walk' : `Gate ${idx}`}</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="eyebrow" style="margin-bottom:7px">Jump Straight to Python 3 Labs (${game.solvedCoding.size}/${PYTHON_CHALLENGES.length})</div>
      <div class="topic-grid">
        ${PYTHON_CHALLENGES.map(ch => `
          <button type="button" class="topic-btn" data-open-py="${escapeHtml(ch.id)}">
            <span>${game.solvedCoding.has(ch.id) ? '✅ ' : '🐍 '}${escapeHtml(ch.title)}</span>
            <span class="count-pill">${escapeHtml(ch.companyFlavor)}</span>
          </button>
        `).join('')}
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        <a class="btn-hud" href="/sev1/">🌲 Switch to SEV-1: Monsoon Lake</a>
        <button type="button" class="btn-hud" id="m-voices">${audio.isVoiceEnabled?.() ? '🎙️ Human Voices: ON' : '🎙️ Human Voices: OFF'}</button>
        <button type="button" class="btn-hud" id="m-dossier">🏆 Interview Readiness Dossier</button>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelector('#m-save').addEventListener('click', () => {
      if (saveRunManually()) {
        sev2Feature('save-run');
        showToast('💾 Citadel progress & Python solutions saved!');
        openMenuModal();
      }
    });
    modalSheet.querySelector('#m-load').addEventListener('click', () => {
      if (restoreSev2Run()) {
        beginSev2Run(true);
        sev2Feature('save-loaded');
        closeModal();
        showToast('📂 Saved run restored!');
      }
    });
    modalSheet.querySelector('#m-restart').addEventListener('click', () => {
      sev2Run.end('restart');
      window.location.reload();
    });
    modalSheet.querySelector('#m-voices').addEventListener('click', () => {
      audio.setVoiceEnabled?.(!audio.isVoiceEnabled?.());
      openMenuModal();
    });
    modalSheet.querySelector('#m-dossier').addEventListener('click', openDossierModal);
    modalSheet.querySelectorAll('[data-jump-wing]').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = WINGS.find(x => x.id === btn.dataset.jumpWing);
        if (!w) return;
        sev2Feature('fast-travel');
        world.teleportNear(w.x, w.z);
        closeModal();
        showToast(`Entered ${w.label}`);
      });
    });
    modalSheet.querySelectorAll('[data-open-py]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ch = PYTHON_CHALLENGES.find(c => c.id === btn.dataset.openPy);
        if (ch) openCodingIdeModal(ch);
      });
    });
  });
}

// =========================================================================
// 6. SENIOR FINTECH HIRING COMMITTEE READINESS DOSSIER (+ Export .md)
// =========================================================================
function openDossierModal() {
  // The final step is the dossier read in the Penthouse, after Gate 4; earlier peeks are not completion.
  if (game.unlockedGates.has(GATES[GATES.length - 1].id)) {
    insights.dossierOpened = true;
    trackSev2Progress();
  }
  const progress = {
    unlockedGates: [...game.unlockedGates],
    solvedCoding: [...game.solvedCoding],
    passedLabs: [...game.passedLabs],
    clearedDecks: [...game.clearedDecks]
  };
  const rubric = evaluateHiringRubric(progress);

  openModal(() => {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">HIRING COMMITTEE RUBRIC · ${escapeHtml(rubric.band)}</div>
          <h2 id="modal-title">🏆 Senior FinTech Readiness (${rubric.total} / ${rubric.max})</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <div class="story-box">${escapeHtml(rubric.summary)}</div>

      ${(rubric.dimensions || []).map(d => `
        <div class="rubric-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>${escapeHtml(d.label)}</strong>
            <span class="count-pill">${d.score} / ${d.max}</span>
          </div>
          <p style="margin:6px 0 0;font-size:12.5px;color:#cbd5e1">${escapeHtml(d.rationale)}</p>
        </div>
      `).join('')}

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
        <button type="button" class="btn-hud primary" id="btn-export-dossier">⬇ Download Interview Cheat-Sheet (.md)</button>
        <button type="button" class="btn-hud" id="btn-open-trivia-from-dossier">⚡ Practice War-Room Trivia (16 Qs)</button>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelector('#btn-open-trivia-from-dossier').addEventListener('click', () => openTriviaModal('deck_atrium'));
    modalSheet.querySelector('#btn-export-dossier').addEventListener('click', () => {
      const lines = [
        `# Triple Point — Senior FinTech Interview Dossier`,
        ``,
        `- **Hiring Band:** ${rubric.band} (${rubric.total}/${rubric.max})`,
        `- **Security Gates Unsealed:** ${game.unlockedGates.size}/${GATES.length}`,
        `- **Python 3 Challenges Passed:** ${game.solvedCoding.size}/${PYTHON_CHALLENGES.length}`,
        `- **Chaos Labs Survived:** ${game.passedLabs.size}/${CHAOS_LABS.length}`,
        ``,
        `## Rubric Breakdown`,
        ...(rubric.dimensions || []).map(d => `- **${d.label} (${d.score}/${d.max}):** ${d.rationale}`),
        ``,
        `## Your Solved Python 3 Solutions`,
        ...PYTHON_CHALLENGES.filter(c => game.solvedCoding.has(c.id)).map(c =>
          `\n### ${c.title} (${c.companyFlavor} · ${c.targetComplexity})\n\`\`\`python\n${game.userCodeById[c.id] || c.referenceSolution}\n\`\`\`\n`
        )
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'fintech-senior-interview-dossier.md';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    });
  });
}

// =========================================================================
// TOP HUD & ENTRY CONTROLS
// =========================================================================
function enterCitadel(shouldLoadSave = false) {
  audio.unlock();
  audio.setWing?.(0);
  const resumed = shouldLoadSave ? restoreSev2Run() : false;
  game.started = true;
  if (!insights.started) beginSev2Run(resumed);
  briefingOverlay.hidden = true;
  hudTop.hidden = false;
  minimapPanel.hidden = false;
  objectiveDock.hidden = false;
  world.setPaused(false);
  updateHud();
  showInsightCard('Welcome to Triple Point', 'Solve the Gate 1 Python Rate Limiter + Atrium Incident Triage to drop the Perimeter Laser Curtain!', '🌧️ WING 0 · PUNE MONSOON ATRIUM');
}

btnEnterCitadel.addEventListener('click', () => enterCitadel(false));
btnLoadFromIntro?.addEventListener('click', () => enterCitadel(true));

actionBtn.addEventListener('click', () => {
  audio.unlock();
  world.interactNearest?.();
});

btnGoalHint.addEventListener('click', () => {
  audio.unlock();
  sev2Feature('guide-used');
  audio.playUiClick?.();
  const target = getTargetCoords(latestGuidance?.targetEntityId);
  showToast(target ? `💡 Head to ${target.name} — ${latestGuidance.whisper}` : latestGuidance?.whisper || 'Explore Triple Point!');
});

btnGoalGuide.addEventListener('click', () => {
  audio.unlock();
  sev2Feature('guide-used');
  audio.playUiClick?.();
  const target = getTargetCoords(latestGuidance?.targetEntityId);
  if (!target) return;
  world.teleportNear(target.x, target.z);
  updateGoalDistance();
  showToast(`🧭 Walked to ${target.name} — press E to interact!`);
});

btnGfxPreset.addEventListener('click', () => {
  const order = ['ultra', 'high', 'fast'];
  const next = order[(order.indexOf(game.graphicsPreset) + 1) % order.length];
  game.graphicsPreset = next;
  try { localStorage.setItem(GFX_KEY, next); } catch (_) {}
  world.setGraphicsPreset?.(next);
  updateHud();
  showToast(`Desktop Graphics: ${next.toUpperCase()}`);
});

btnToggleAudio.addEventListener('click', () => {
  audio.unlock();
  audio.toggleMute();
  updateHud();
});

btnOpenMenu.addEventListener('click', () => { audio.unlock(); audio.playUiClick?.(); openMenuModal(); });
document.getElementById('kpi-gates-btn').addEventListener('click', () => { audio.unlock(); openMenuModal(); });
document.getElementById('kpi-code-btn').addEventListener('click', () => { audio.unlock(); openMenuModal(); });
document.getElementById('kpi-labs-btn').addEventListener('click', () => {
  audio.unlock();
  const nextLab = CHAOS_LABS.find(l => !game.passedLabs.has(l.id)) || CHAOS_LABS[0];
  if (nextLab) openChaosLabModal(nextLab);
});
document.getElementById('kpi-points-btn')?.addEventListener('click', () => { audio.unlock(); openDossierModal(); });
document.getElementById('kpi-dossier-btn').addEventListener('click', () => { audio.unlock(); openDossierModal(); });

window.addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.code === 'KeyE' && game.started && modalBackdrop.hidden) {
    audio.unlock();
    world.interactNearest?.();
  }
});

// Clean global test/debug bridge
window.__citadel = {
  teleportNear: world.teleportNear,
  openCoding: (id) => { const c = PYTHON_CHALLENGES.find(x => x.id === id); if (c) openCodingIdeModal(c); },
  openLab: (id) => { const l = CHAOS_LABS.find(x => x.id === id); if (l) openChaosLabModal(l); },
  openTrivia: (deckId) => openTriviaModal(deckId),
  markCodingSolved: (id) => { game.solvedCoding.add(id); updateHud(); return checkAndUnlockGates(); },
  markDeckCleared: (id) => { game.clearedDecks.add(id); updateHud(); return checkAndUnlockGates(); },
  getState: () => ({
    started: game.started,
    currentWingId: game.currentWingId,
    unlockedGates: [...game.unlockedGates],
    solvedCoding: [...game.solvedCoding],
    passedLabs: [...game.passedLabs],
    clearedDecks: [...game.clearedDecks],
    graphicsPreset: game.graphicsPreset,
    playerPos: world.getPlayerPosition()
  })
};
