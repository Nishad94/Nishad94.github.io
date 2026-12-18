// FOGSPLIT — App Orchestrator (Controls, Keyboard/Touch Parity, 3-Beat Coach, #seed= Share)
import {
  MAPS,
  TICK_MS,
  BATCH_MAX_HOLD_MS,
  createInitialState,
  applyCommand,
  step,
  computeShiftGrade,
  getAdjacentLeaf,
  getEligibleMergeJunctions,
  getLeafList,
  parseSeedHash,
  formatSeedHash
} from './sim.js';
import { createAudioEngine } from './audio.js';
import { createFogsplitWorld } from './world.js';
import { renderRequestCode } from './render-pool.js';
import { createSubway, currentSubwayStop, SUBWAY_STATIONS } from './subway.js';
import { mountCarriage } from './carriage.js';
import {
  AGENT_ARCHETYPES,
  STORY_CREATIVE_FEE_TOKENS,
  createEconomyLedger,
  settleActionPayment,
  syncServedEconomicReturns,
  buildAgentObservation,
  decideAgentAction,
  formatRailAmount,
  updateAgentStockMarket,
  tradeAgentStock,
  stepAgentCommissions,
  triggerAgentCommission,
  commissionStoryCreative
} from './economy.js';
import {
  CITY_UPGRADE_FEE_TOKENS,
  CITY_PROMPT_PRESETS,
  createCityEvolutionState,
  applyPromptToEvolution,
  pickAutonomousAgentUpgradePrompt
} from './city-mutator.js';
import {
  createMultiplayerClient,
  parseRoomFromHash
} from './multiplayer.js';
import {
  createSentinelSession,
  isStudioOrigin,
  collectLiveDiagnostics,
  runMonitoringPipeline
} from './sentinel-monitor.js';

const viewportEl = document.getElementById('viewport');
const overlayLayer = document.getElementById('overlay-layer');
const startModal = document.getElementById('start-modal');
const summaryModal = document.getElementById('summary-modal');
const helpModal = document.getElementById('help-modal');
const econDrawer = document.getElementById('econ-drawer');
const evolveDrawer = document.getElementById('evolve-drawer');
const sentinelDrawer = document.getElementById('sentinel-drawer');
const mpModal = document.getElementById('mp-modal');
const liveObjective = document.getElementById('live-objective');
const guideCard = document.getElementById('guide-card');
const guideStepPill = document.getElementById('guide-step-pill');
const guideTitle = document.getElementById('guide-title');
const guideText = document.getElementById('guide-text');
const coachBanner = document.getElementById('coach-banner');
const captionPill = document.getElementById('caption-pill');
const batchBtn = document.getElementById('batch-btn');
const batchProgress = document.getElementById('batch-progress');
const batchLabel = document.getElementById('batch-label');
const batchSub = document.getElementById('batch-sub');

let selectedMapId = 'sf';
let activeSeed = 104729;
let simState = null;
let ledger = createEconomyLedger({ initialRail: 'FOG', agentStartingTokens: 250 });
let cityEvo = createCityEvolutionState('sf');
const sentinel = createSentinelSession({ onChange: renderSentinelDrawer, onDirective: applyStudioSentinelDirective });
const sentinelState = sentinel.state;
let appliedSavedPrompts = new Set();
let running = false;
let guideEnabled = true;
let guideStep = 0; // 0=off/done, 1=wait slice, 2=wait merge, 3=wait batch
let guidePaused = false;
let tapLatchMode = false;
let reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
let focusedLeafId = null;
let coachHideAt = 0;
let captionHideAt = 0;
let lastReceiptRenderKey = '';
let lastCommissionRenderKey = '';

// Parse optional deterministic #seed=sf-9k4m2p or #room=nyc-prime&map=nyc deep link
const hashParsed = parseSeedHash(window.location.hash);
if (hashParsed) {
  selectedMapId = hashParsed.mapId;
  activeSeed = hashParsed.seed;
}
const hashMapMatch = String(window.location.hash || '').match(/(?:^|[#&])map=(sf|nyc|stadium|pune)/i);
if (hashMapMatch) {
  selectedMapId = hashMapMatch[1].toLowerCase();
  cityEvo = createCityEvolutionState(selectedMapId);
}
const initialHashRoom = parseRoomFromHash(window.location.hash);

function showCaption(text) {
  captionPill.textContent = text;
  captionPill.hidden = false;
  captionHideAt = performance.now() + 1800;
}

function showCoach(text, durationMs = 4500) {
  coachBanner.textContent = text;
  coachBanner.hidden = false;
  coachHideAt = performance.now() + durationMs;
}

function setGuideUI(stepNum, stepCls, pillText, title, body, pauseSim = false) {
  guideStep = stepNum;
  guidePaused = pauseSim;
  batchBtn.classList.toggle('pulse-callout', stepNum === 3);
  if (stepNum === 0) {
    guideCard.hidden = true;
    return;
  }
  guideCard.className = `guide-card ${stepCls}`;
  guideStepPill.textContent = pillText;
  guideTitle.textContent = title;
  guideText.textContent = body;
  guideCard.hidden = false;
}

const audio = createAudioEngine({
  onCaption(msg) {
    if (audio.isMuted() || msg.includes('Audio')) showCaption(msg);
  }
});

const world = createFogsplitWorld({
  container: viewportEl,
  overlayLayer,
  onSliceCell(cellId) {
    if (!running || !simState) return;
    audio.unlock();
    if (applyCommand(simState, { type: 'SPLIT_CELL', cellId })) {
      settleActionPayment(ledger, simState, { actor: 'human', actionType: 'SPLIT_CELL', idempotencyKey: `h-slice-${cellId}-${simState.tick}` });
      mp?.send('SLICE', { cellId });
      audio.playSlice();
      const node = simState.nodes[cellId];
      if (node) world.spawnPopText(node.x + node.size / 2, node.y + node.size / 2, 'SLICED · 4× FASTER!', 'mint');
      if (focusedLeafId === cellId) {
        focusedLeafId = `${cellId}.0`;
        world.setFocusedLeaf(focusedLeafId);
      }
      if (guideEnabled && guideStep === 1) {
        setGuideUI(0, '', '', '', '', false);
        showCoach('✓ FAST DISPATCH! Smaller squares cut Uber/DoorDash radar scan time 4×. Slice any busy red square!', 4200);
      }
    }
  },
  onMergeParent(parentId) {
    if (!running || !simState) return;
    audio.unlock();
    if (applyCommand(simState, { type: 'MERGE_PARENT', parentId })) {
      settleActionPayment(ledger, simState, { actor: 'human', actionType: 'MERGE_PARENT', idempotencyKey: `h-merge-${parentId}-${simState.tick}` });
      mp?.send('MERGE', { parentId });
      audio.playMerge();
      const node = simState.nodes[parentId];
      if (node) world.spawnPopText(node.x + node.size / 2, node.y + node.size / 2, 'MERGED QUIET BLOCK!', 'gold');
      if (focusedLeafId && focusedLeafId.startsWith(`${parentId}.`)) {
        focusedLeafId = parentId;
        world.setFocusedLeaf(focusedLeafId);
      }
      if (guideEnabled && guideStep === 2) {
        setGuideUI(0, '', '', '', '', false);
        showCoach('✓ SMART MERGE! Pool quiet hills together so riders always have nearby cabs!', 4000);
      }
    }
  }
});

world.setReducedMotion(reducedMotion);
document.getElementById('btn-motion').setAttribute('aria-pressed', String(reducedMotion));

function getMaxDepthForViewport() {
  return window.innerWidth < 768 ? 3 : 4;
}

const subwayPanel = document.getElementById('subway');
const subwayButton = document.getElementById('btn-subway');
subwayButton.addEventListener('click', () => {
  if (guidePaused) document.getElementById('btn-skip-guide').click();
});
const subway = createSubway({
  panel: subwayPanel, button: subwayButton, getLedger: () => ledger,
  getState: () => simState, onFare: () => renderEconomyDesk()
});
const carriage = mountCarriage(document.getElementById('subway-passengers'), () => ledger.market.stocks);

function initShift(mapId, seed, endless = false) {
  selectedMapId = MAPS[mapId] ? mapId : 'sf';
  activeSeed = (seed >>> 0) || 104729;
  simState = createInitialState(activeSeed, {
    mapId: selectedMapId,
    maxDepth: getMaxDepthForViewport(),
    endless
  });
  const keepRail = ledger.activeRail;
  const keepArch = ledger.archetypeId;
  const keepAuto = ledger.agentAutoPilot;
  ledger = createEconomyLedger({ initialRail: keepRail, archetypeId: keepArch, agentStartingTokens: 250 });
  ledger.agentAutoPilot = keepAuto;
  subway.reset();
  carriage.reset();
  if (cityEvo.mapId !== selectedMapId) {
    const keepEvoAuto = cityEvo.autoEvolve;
    cityEvo = createCityEvolutionState(selectedMapId);
    cityEvo.autoEvolve = keepEvoAuto;
    appliedSavedPrompts.clear();
    world.resetEvolution?.();
    renderEvolutionDrawer();
  }
  lastReceiptRenderKey = '';
  lastCommissionRenderKey = '';
  focusedLeafId = null;
  world.setFocusedLeaf(null);
  setGuideUI(0, '', '', '', '', false);

  document.getElementById('hud-map-name').textContent = MAPS[selectedMapId].shortName;
  document.getElementById('start-seed-note').textContent = `Seed ${formatSeedHash(selectedMapId, activeSeed)}`;
  updateMapButtons();
  updateHud();
}

// Maps whose data is downloaded on demand (Pune). Everything else initialises synchronously.
let mapRequestToken = 0;
let mapLoadAbort = null;
let puneOverlay = null;

async function ensureMapReady(mapId, retry) {
  if (world.isMapReady(mapId)) return true;
  const [{ createLoadingOverlay }, { IDLE_SNAPSHOT, failedSnapshot }] = await Promise.all([import('./pune/loading-overlay.js'), import('./pune/loader.js')]);
  const controller = new AbortController();
  mapLoadAbort = controller;
  puneOverlay ||= createLoadingOverlay({
    title: 'Loading Pune',
    subtitle: 'Real streets, terrain and landmarks: loading honestly, ETA shown only when measured.',
    onCancel: () => { mapLoadAbort?.abort(); puneOverlay.hide(); },
    onRetry: () => retry?.()
  });
  puneOverlay.reset();
  puneOverlay.show();
  let tracker = null;
  let failure = null;
  const poll = () => puneOverlay.update(failure || (tracker ? tracker.snapshot() : IDLE_SNAPSHOT));
  const timer = setInterval(poll, 120);
  poll();
  try {
    await world.prepareMap(mapId, { signal: controller.signal, onTracker: t => { tracker = t; } });
    // Cancel can land while the last step is finishing; never enter a map the player backed out of.
    if (controller.signal.aborted) { puneOverlay.hide(); return false; }
    poll();
    puneOverlay.hide();
    return true;
  } catch (err) {
    if (controller.signal.aborted) { puneOverlay.hide(); return false; }
    // Failures before preparePune publishes a tracker (manifest request) have no snapshot of their own.
    if (!tracker) failure = failedSnapshot(err);
    poll(); // failed snapshot: overlay shows the error and the Retry button
    console.warn('Pune load failed', err);
    return false;
  } finally {
    clearInterval(timer);
  }
}

async function loadThenInit(mapId, seed, { start = false } = {}) {
  const token = ++mapRequestToken;
  mapLoadAbort?.abort();
  if (!world.isMapReady(mapId)) {
    const ok = await ensureMapReady(mapId, () => loadThenInit(mapId, seed, { start }));
    if (!ok || token !== mapRequestToken) return false;
  }
  initShift(mapId, seed, false);
  if (start) startShift();
  return true;
}

function startShift() {
  audio.unlock();
  startModal.hidden = true;
  summaryModal.hidden = true;
  helpModal.hidden = true;
  running = true;
  if (guideEnabled && !simState.coach.hasSliced) {
    setGuideUI(
      1,
      'step-coral',
      'STEP 1 OF 3 · SLICE CROWDED ZONE',
      'Why are commuters stuck waiting?',
      'Tap inside the red square to split it into four faster zones. Slide one finger to move around the city and pinch to zoom in or out.',
      true
    );
  }
  liveObjective.hidden = false;
  updateLiveObjective();
}

function updateLiveObjective() {
  if (!simState || !running) {
    liveObjective.hidden = true;
    return;
  }
  liveObjective.hidden = false;
  const leaves = getLeafList(simState.nodes);
  const overloaded = leaves.filter(l => l.status === 'overloaded');
  const urgentMerge = getEligibleMergeJunctions(simState).filter(j => j.urgent);
  const waiting = simState.pings.filter(p => p.status === 'waiting' || p.status === 'batched').length;

  if (guideStep === 1) {
    liveObjective.textContent = 'STEP 1: Left-click inside the RED square to slice 20 crowded cabs into 4 faster zones!';
  } else if (guideStep === 2) {
    liveObjective.textContent = 'STEP 2: Click the glowing ⇄ MERGE button on the map to reunite empty blocks!';
  } else if (guideStep === 3) {
    liveObjective.textContent = 'STEP 3: Press & HOLD the GOLD BATCH button below (or Space) for 2 full seconds!';
  } else if (overloaded.length > 0) {
    liveObjective.textContent = `🔴 ${overloaded.length} CROWDED ZONE${overloaded.length > 1 ? 'S' : ''}: Left-click inside any RED square to slice traffic & speed up pickups!`;
  } else if (urgentMerge.length > 0) {
    liveObjective.textContent = '🔵 EMPTY ZONE: Click a glowing ⇄ MERGE button so nearby cabs can reach stranded commuters!';
  } else if (waiting >= 3 && simState.batch.mode === 'IDLE') {
    liveObjective.textContent = `🟡 ${waiting} COMMUTERS WAITING: Hold GOLD BATCH (bottom) or Space for 2s for a golden downhill combo!`;
  } else {
    liveObjective.textContent = '🟢 CITY FLOWING! Slice red crowded squares · Merge blue empty ones · Right-drag to orbit · Press V for Skyline View.';
  }
}

function updateMapButtons() {
  document.querySelectorAll('.map-option').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.map === selectedMapId);
  });
}

function formatClock(ms) {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function updateHud() {
  if (!simState) return;
  const h = Math.round(simState.dials.happiness);
  const sp = Math.round(simState.dials.scanSpeed);
  const f = Math.round(simState.dials.fairness);

  document.getElementById('dial-happiness').style.width = `${h}%`;
  document.getElementById('val-happiness').textContent = String(h);
  document.getElementById('dial-speed').style.width = `${sp}%`;
  document.getElementById('val-speed').textContent = String(sp);
  document.getElementById('dial-fairness').style.width = `${f}%`;
  document.getElementById('val-fairness').textContent = String(f);

  const comboEl = document.getElementById('combo-badge');
  comboEl.textContent = `x${Math.max(1, simState.stats.combo)} FLOW`;
  comboEl.classList.toggle('hot', simState.stats.combo >= 4);

  document.getElementById('hud-served').textContent = String(simState.stats.served);
  document.getElementById('hud-clock').textContent = simState.endless
    ? `${formatClock(simState.elapsedMs)} · ∞`
    : `${formatClock(simState.elapsedMs)} / ${formatClock(simState.shiftDurationMs)}`;
  updateLiveObjective();
  renderEconomyDesk();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEconomyDesk() {
  if (!simState || !ledger) return;
  const r = ledger.activeRail;
  document.getElementById('econ-agent-name').textContent = ledger.agentName;
  document.getElementById('econ-thought').textContent = ledger.metrics.lastAgentDecision;
  document.getElementById('econ-wallet').textContent = formatRailAmount(r, ledger.accounts.agentWalletTokens);
  document.getElementById('econ-treasury').textContent = formatRailAmount(r, ledger.accounts.platformTreasuryTokens);
  document.getElementById('econ-driver-pool').textContent = formatRailAmount(r, ledger.accounts.driverPoolTokens);
  document.getElementById('econ-surge').textContent = `${ledger.metrics.congestionMultiplier.toFixed(2)}×`;

  const storyFeeDisplay = formatRailAmount(r, STORY_CREATIVE_FEE_TOKENS);
  const storyPriceEl = document.getElementById('story-pitch-price');
  if (storyPriceEl) storyPriceEl.textContent = storyFeeDisplay;
  const storyMetaEl = document.getElementById('story-fee-meta');
  if (storyMetaEl) storyMetaEl.textContent = `(${storyFeeDisplay} fee → Spreads via Stock Trades)`;

  const panicPct = Math.round(ledger.metrics.riderPanicIndex * 100);
  const trustPct = Math.round(ledger.metrics.driverTrustIndex * 100);
  document.getElementById('psych-panic-bar').style.width = `${panicPct}%`;
  document.getElementById('psych-panic-val').textContent = `${panicPct}%`;
  document.getElementById('psych-trust-bar').style.width = `${trustPct}%`;
  document.getElementById('psych-trust-val').textContent = `${trustPct}%`;

  // Update Simulated Agent Stock Market rows (KSTL, VLTR, STWD, SCRV) in-place without DOM thrashing
  const stocks = ledger.market?.stocks;
  if (stocks) {
    let portfolioTokens = 0;
    for (const id of ['kestrel', 'vulture', 'steward', 'storyteller']) {
      const s = stocks[id];
      if (!s) continue;
      portfolioTokens += s.playerShares * s.sharePrice;
      const pct = s.prevPrice > 0 ? ((s.sharePrice - s.prevPrice) / s.prevPrice) * 100 : 0;
      const priceEl = document.getElementById(`stock-price-${id}`);
      const deltaEl = document.getElementById(`stock-delta-${id}`);
      const sharesEl = document.getElementById(`stock-shares-${id}`);
      const tasksEl = document.getElementById(`stock-tasks-${id}`);
      const sellBtn = document.getElementById(`btn-sell-${id}`);
      if (priceEl) priceEl.textContent = formatRailAmount(r, s.sharePrice);
      if (deltaEl) {
        const sign = pct > 0.05 ? '+' : '';
        deltaEl.textContent = `${sign}${pct.toFixed(1)}%`;
        deltaEl.className = `stock-delta ${pct > 0.05 ? 'up' : pct < -0.05 ? 'down' : 'flat'}`;
      }
      if (sharesEl) sharesEl.textContent = `${s.playerShares} sh`;
      if (tasksEl) tasksEl.textContent = `${s.tasksCompleted} ${s.tasksCompleted === 1 ? 'gig' : 'gigs'}`;
      if (sellBtn) sellBtn.disabled = s.playerShares <= 0;
    }
    const portfolioEl = document.getElementById('econ-portfolio-val');
    if (portfolioEl) portfolioEl.textContent = `Portfolio: ${formatRailAmount(r, portfolioTokens)}`;
  }

  // Update Agent-to-Agent Storyline Commissions feed when changed
  const commList = ledger.market?.commissions || [];
  const commKey = `${r}:${commList.length}:${commList[0]?.id || ''}`;
  if (commKey !== lastCommissionRenderKey) {
    lastCommissionRenderKey = commKey;
    const commEl = document.getElementById('econ-commissions');
    if (commEl) {
      if (!commList.length) {
        commEl.innerHTML = '<li class="receipt-empty">Agents hire each other for math, CS &amp; storyline experiments &mdash; click Run Commission Now or let the city flow...</li>';
      } else {
        commEl.innerHTML = commList.slice(0, 6).map(c => {
          const isStory = c.hireeTicker === 'SCRV';
          const cls = isStory ? 'commission-item story-syndicate' : 'commission-item';
          const headline = escapeHtml(c.title || c.storyline || '');
          const taskPart = c.task ? ` &mdash; ${escapeHtml(c.task)}` : '';
          const body = escapeHtml(c.summary || c.outcome || '');
          return `<li class="${cls}"><div class="comm-top"><span><strong class="comm-pair">${escapeHtml(c.hirerTicker)} &rarr; ${escapeHtml(c.hireeTicker)}</strong> &middot; <span class="comm-domain">${escapeHtml(c.domain)}</span></span><strong class="comm-fee">${escapeHtml(formatRailAmount(r, c.feeTokens))}</strong></div><div class="comm-story">&ldquo;${headline}&rdquo;${taskPart}</div><div class="comm-outcome">${body}</div></li>`;
        }).join('');
      }
    }
  }

  const receiptKey = `${r}:${ledger.receipts.length}:${ledger.receipts[0]?.txId || ''}`;
  if (receiptKey !== lastReceiptRenderKey) {
    lastReceiptRenderKey = receiptKey;
    const listEl = document.getElementById('econ-receipts');
    if (!ledger.receipts.length) {
      listEl.innerHTML = '<li class="receipt-empty">Slice, Merge, Batch, or summon the AI Agent to emit live multi-rail receipts...</li>';
    } else {
      listEl.innerHTML = ledger.receipts.slice(0, 8).map(tx => {
        const label = tx.actionType === 'STORY_FEE'
          ? `STORY SCRV → ${(tx.signalTickers || []).join('+')}`
          : tx.ticker
            ? `${tx.actionType === 'BUY_STOCK' ? 'BUY' : 'SELL'} ${tx.shares} ${tx.ticker}`
            : tx.actionType === 'AGENT_COMMISSION'
              ? `GIG ${tx.actor}`
              : `${tx.actionType.replace('_CELL', '').replace('_PARENT', '').replace('_HOLD_START', '')} (${tx.actor === 'human' ? 'You' : 'AI'})`;
        return `<li class="receipt-item rail-${escapeHtml(tx.railId)}"><span>${escapeHtml(tx.txId)} &middot; ${escapeHtml(label)}</span><strong>${escapeHtml(tx.displayCost)} &middot; ${escapeHtml(tx.status)}</strong></li>`;
      }).join('');
    }
  }

  // Update Batch button visual state
  const b = simState.batch;
  batchBtn.classList.toggle('holding', b.mode === 'HOLDING');
  batchBtn.classList.toggle('cooldown', b.mode === 'COOLDOWN');
  if (b.mode === 'HOLDING') {
    const pct = Math.min(100, (b.holdElapsedMs / BATCH_MAX_HOLD_MS) * 100);
    batchProgress.style.width = `${pct.toFixed(1)}%`;
    batchLabel.textContent = tapLatchMode ? 'BATCHING... TAP TO RELEASE' : 'HOLDING... RELEASE FOR GOLD!';
    batchSub.textContent = `${(b.holdElapsedMs / 1000).toFixed(1)}s / 2.0s`;
  } else if (b.mode === 'COOLDOWN') {
    batchProgress.style.width = '0%';
    batchLabel.textContent = 'RECHARGING RADAR...';
    batchSub.textContent = `${(b.cooldownMs / 1000).toFixed(1)}s`;
  } else {
    batchProgress.style.width = '0%';
    batchLabel.textContent = tapLatchMode ? 'TAP · 2s BATCH SWEEP' : 'HOLD 2s · BATCH SWEEP';
    batchSub.textContent = 'Swap crossing hill routes into gold combos';
  }
}

function handleSimEvents(events) {
  for (const ev of events) {
    if (ev.type === 'laser_match') {
      audio.playLaserMatch(ev.combo || 1);
    } else if (ev.type === 'batch_tick') {
      audio.playBatchTick(ev.beat);
    } else if (ev.type === 'batch_chord') {
      audio.playBatchChord(ev.count);
      const savedSec = (ev.savedMs / 1000).toFixed(1);
      world.spawnPopText(512, 420, `GOLD BATCH x${ev.count} · -${savedSec}s ETA`, 'gold');
      if (guideEnabled && guideStep === 3) {
        guideEnabled = false;
        setGuideUI(0, '', '', '', '', false);
        showCoach('✓ YOU GOT IT! Keep Happy, Speed & Fair high until 3:00 — click ? Guide anytime!', 5000);
      }
    } else if (ev.type === 'walkaway') {
      audio.playWalkaway();
      world.spawnPopText(ev.x, ev.y, 'MISSED', 'coral');
    } else if (ev.type === 'shift_complete') {
      audio.playShiftComplete();
      running = false;
      openSummaryModal(ev.grade);
    }
  }
}

function openSummaryModal(grade) {
  const map = MAPS[selectedMapId];
  document.getElementById('summary-title').textContent = map.name;
  document.getElementById('summary-grade').textContent = grade.letter;
  document.getElementById('sum-served').textContent = String(simState.stats.served);
  document.getElementById('sum-combo').textContent = `x${Math.max(1, simState.stats.peakCombo)}`;
  document.getElementById('sum-saved').textContent = `${(simState.stats.etaSavedMs / 1000).toFixed(1)}s`;
  document.getElementById('sum-missed').textContent = String(simState.stats.missed);

  const nextBtn = document.getElementById('btn-next-map');
  if (selectedMapId === 'sf') {
    nextBtn.textContent = 'Play Rainy NYC Bridges →';
    nextBtn.dataset.nextMap = 'nyc';
  } else if (selectedMapId === 'nyc') {
    nextBtn.textContent = 'Play Stadium Surge →';
    nextBtn.dataset.nextMap = 'stadium';
  } else if (selectedMapId === 'stadium') {
    nextBtn.textContent = 'Play Pune Monsoon Crossings →';
    nextBtn.dataset.nextMap = 'pune';
  } else {
    nextBtn.textContent = 'Replay San Francisco →';
    nextBtn.dataset.nextMap = 'sf';
  }
  summaryModal.hidden = false;
}

function beginBatchPress() {
  if (!running || !simState) return;
  audio.unlock();
  if (guidePaused && guideStep === 3) {
    guidePaused = false;
  }
  if (tapLatchMode && simState.batch.mode === 'HOLDING') {
    applyCommand(simState, { type: 'BATCH_HOLD_RELEASE' });
    return;
  }
  if (applyCommand(simState, { type: 'BATCH_HOLD_START' })) {
    settleActionPayment(ledger, simState, { actor: 'human', actionType: 'BATCH_HOLD_START', idempotencyKey: `h-batch-${simState.tick}` });
    audio.playBatchStart();
  }
}

function endBatchPress() {
  if (!running || !simState || tapLatchMode) return;
  if (simState.batch.mode === 'HOLDING') {
    applyCommand(simState, { type: 'BATCH_HOLD_RELEASE' });
  }
}

// Wire Batch Button (Pointer Hold + Tap-Latch)
batchBtn.addEventListener('pointerdown', e => {
  e.preventDefault();
  beginBatchPress();
});
window.addEventListener('pointerup', () => {
  endBatchPress();
});

// Wire Full Keyboard Parity (FIX-009-KB: Arrows/WASD leaf focus, Enter Slice, Backspace/M Merge, Space Batch)
window.addEventListener('keydown', e => {
  if (e.target.closest?.('#subway, #btn-subway')) return;
  if (e.target.closest?.('#party-chat')) {
    if (e.key === 'Escape') {
      expandParty(false);
      e.target.blur();
    }
    return;
  }
  if (!running || !simState || !mpModal.hidden) return;
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) && e.key !== 'Escape') {
    return;
  }
  if (e.target && ['BUTTON', 'A'].includes(e.target.tagName) && e.key !== 'Escape') {
    if (e.key === 'Tab') return;
  }

  const dirMap = {
    ArrowRight: 'right', KeyD: 'right',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowDown: 'down', KeyS: 'down',
    ArrowUp: 'up', KeyW: 'up'
  };

  if (dirMap[e.code]) {
    e.preventDefault();
    if (!focusedLeafId || !simState.nodes[focusedLeafId]?.isLeaf) {
      focusedLeafId = getLeafList(simState.nodes)[0]?.id || '0';
    } else {
      focusedLeafId = getAdjacentLeaf(simState, focusedLeafId, dirMap[e.code]);
    }
    world.setFocusedLeaf(focusedLeafId);
    showCaption(`Focused quadrant ${focusedLeafId}`);
    return;
  }

  if (e.code === 'Enter' && focusedLeafId) {
    e.preventDefault();
    audio.unlock();
    if (applyCommand(simState, { type: 'SPLIT_CELL', cellId: focusedLeafId })) {
      audio.playSlice();
      focusedLeafId = `${focusedLeafId}.0`;
      world.setFocusedLeaf(focusedLeafId);
    }
    return;
  }

  if (e.code === 'Backspace' || e.code === 'KeyM') {
    e.preventDefault();
    audio.unlock();
    const targetParent = focusedLeafId && focusedLeafId.includes('.')
      ? focusedLeafId.slice(0, focusedLeafId.lastIndexOf('.'))
      : getEligibleMergeJunctions(simState)[0]?.parentId;
    if (targetParent && applyCommand(simState, { type: 'MERGE_PARENT', parentId: targetParent })) {
      audio.playMerge();
      focusedLeafId = targetParent;
      world.setFocusedLeaf(focusedLeafId);
    }
    return;
  }

  if (e.code === 'KeyV') {
    e.preventDefault();
    const mode = world.toggleCameraView();
    const btn = document.getElementById('btn-camera');
    const labels = { aerial: 'Skyline (V)', skyline: 'Flyover (V)', flyover: 'Aerial (V)' };
    if (btn) btn.textContent = labels[mode] || 'Skyline (V)';
    const msg = mode === 'flyover' ? 'Succession Helicopter Flyover (4K HDR)' : mode === 'skyline' ? 'Golden-Hour Skyline View (Right-drag to orbit)' : 'Aerial Dispatch View';
    showCaption(msg);
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    beginBatchPress();
    return;
  }

  if (e.code === 'Escape' && simState.batch.mode === 'HOLDING') {
    e.preventDefault();
    applyCommand(simState, { type: 'BATCH_HOLD_CANCEL' });
    showCaption('Batch cancelled');
  }
});

window.addEventListener('keyup', e => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (e.code === 'Space') {
    endBatchPress();
  }
});

// Wire Start & Utility UI
document.querySelectorAll('.map-option').forEach(btn => {
  btn.addEventListener('click', () => {
    loadThenInit(btn.dataset.map, activeSeed);
  });
});

document.getElementById('btn-play').addEventListener('click', startShift);

document.getElementById('btn-skip-guide').addEventListener('click', () => {
  guideEnabled = false;
  setGuideUI(0, '', '', '', '', false);
  showCaption('Guide skipped — free play!');
});

document.getElementById('btn-economy').addEventListener('click', e => {
  const open = econDrawer.hidden;
  econDrawer.hidden = !open;
  e.currentTarget.setAttribute('aria-pressed', String(open));
  if (open) renderEconomyDesk();
});

document.getElementById('btn-close-econ').addEventListener('click', () => {
  econDrawer.hidden = true;
  document.getElementById('btn-economy').setAttribute('aria-pressed', 'false');
});

document.getElementById('btn-agent-autopilot').addEventListener('click', e => {
  ledger.agentAutoPilot = !ledger.agentAutoPilot;
  e.currentTarget.setAttribute('aria-pressed', String(ledger.agentAutoPilot));
  e.currentTarget.textContent = ledger.agentAutoPilot ? '⚡ AI Agent LIVE' : '🤖 Summon AI Agent';
  if (ledger.agentAutoPilot) {
    if (!running) startShift();
    guideEnabled = false;
    setGuideUI(0, '', '', '', '', false);
    ledger.metrics.lastAgentDecision = `${ledger.agentName} connected to observe() -> quote() -> settle() -> act() API!`;
    showCaption(`${ledger.agentName} playing & paying live!`);
  } else {
    ledger.metrics.lastAgentDecision = 'AI Agent paused — human operator in control.';
  }
  renderEconomyDesk();
});

document.querySelectorAll('.rail-tab[data-rail]').forEach(btn => {
  btn.addEventListener('click', () => {
    ledger.activeRail = btn.dataset.rail;
    document.querySelectorAll('.rail-tab[data-rail]').forEach(b => b.classList.toggle('active', b === btn));
    showCaption(`Settlement rail switched to ${btn.textContent}`);
    renderEconomyDesk();
  });
});

document.querySelectorAll('.rail-tab[data-arch]').forEach(btn => {
  btn.addEventListener('click', () => {
    const arch = AGENT_ARCHETYPES[btn.dataset.arch];
    if (!arch) return;
    ledger.archetypeId = arch.id;
    ledger.agentName = arch.name;
    ledger.metrics.lastAgentDecision = `Loaded Agent Factory archetype: ${arch.strategy}`;
    document.querySelectorAll('.rail-tab[data-arch]').forEach(b => b.classList.toggle('active', b === btn));
    renderEconomyDesk();
  });
});

document.getElementById('btn-crucible-endless').addEventListener('click', e => {
  if (!simState) return;
  simState.endless = !simState.endless;
  e.currentTarget.classList.toggle('active', simState.endless);
  e.currentTarget.setAttribute('aria-pressed', String(simState.endless));
  showCaption(simState.endless ? '∞ Never-Ending Crucible Simulation ON' : '3:00 Shift Mode ON');
  updateHud();
});

document.querySelectorAll('[data-trade-stock]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!simState || !ledger) return;
    const tickerId = btn.dataset.tradeStock;
    const side = btn.dataset.tradeSide;
    const res = tradeAgentStock(ledger, simState, { tickerId, side, shares: 1 });
    if (res.ok) {
      showCaption(`${side === 'BUY' ? 'Bought' : 'Sold'} 1 ${res.ticker} @ ${formatRailAmount(ledger.activeRail, res.sharePrice)} (Sandbox)`);
    } else if (res.error === 'insufficient_shares') {
      showCaption(`No ${tickerId.toUpperCase()} shares owned to sell`);
    }
    renderEconomyDesk();
  });
});

document.getElementById('btn-run-commission').addEventListener('click', () => {
  if (!simState || !ledger) return;
  const comm = triggerAgentCommission(ledger, simState);
  if (comm) {
    ledger.metrics.lastAgentDecision = `[Commission] ${comm.hirerName} hired ${comm.hireeName} for "${comm.storyline}" (${formatRailAmount(ledger.activeRail, comm.feeTokens)}).`;
    showCaption(`${comm.hirerTicker}→${comm.hireeTicker}: ${comm.storyline}`);
  }
  renderEconomyDesk();
});

document.getElementById('story-pitch-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!simState || !ledger) return;
  const inputEl = document.getElementById('story-prompt-input');
  const promptVal = inputEl ? inputEl.value : '';
  const res = commissionStoryCreative(ledger, simState, promptVal);
  if (inputEl) inputEl.value = '';
  if (res?.ok) {
    ledger.metrics.lastAgentDecision = `[SCRV Syndicate] ${res.commission.summary}`;
    showCaption(`🎭 SCRV pitched "${res.commission.title}" · ${res.commission.displayFee} → signaled ${res.signalTickers.join(' & ')}!`);
    mp.send('STORY_PITCH', { prompt: promptVal || res.commission.title }, buildWorldSaveSnapshot());
  }
  renderEconomyDesk();
});

// --- LIVE EVER-IMPROVING CITY ENGINE + CROSS-DEVICE MULTIPLAYER & CLOUD WORLD SAVES ---
function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildWorldSaveSnapshot() {
  const stocks = {};
  if (ledger?.market?.stocks) {
    for (const [k, s] of Object.entries(ledger.market.stocks)) {
      stocks[k] = {
        sharePrice: s.sharePrice,
        playerShares: s.playerShares,
        tasksCompleted: s.tasksCompleted
      };
    }
  }
  return {
    schema: 'fogsplit.world-save.v1',
    mapId: selectedMapId,
    seed: activeSeed,
    generation: cityEvo.generation,
    atmosphere: cityEvo.atmosphere,
    rain: cityEvo.rain,
    totalServed: simState?.stats?.served || 0,
    prompts: [...cityEvo.chronicle].reverse().slice(-14).map(c => ({
      generation: c.generation,
      actor: c.actor,
      prompt: c.prompt
    })),
    stocks,
    commissions: (ledger?.market?.commissions || []).slice(0, 8)
  };
}

function renderEvolutionDrawer() {
  const genPill = document.getElementById('hud-city-gen');
  const badge = document.getElementById('evolve-gen-badge');
  if (genPill) genPill.textContent = `Gen #${cityEvo.generation}`;
  if (badge) badge.textContent = `LIVE DYNAMIC WORLD GEN · GEN #${cityEvo.generation} (${cityEvo.totalSpawns} spawns)`;

  const aiBtn = document.getElementById('btn-ai-upgrade-now');
  if (aiBtn) aiBtn.textContent = `🤖 AI Agent Upgrade (${formatRailAmount(ledger.activeRail, CITY_UPGRADE_FEE_TOKENS)})`;

  const listEl = document.getElementById('evolve-chronicle');
  if (!listEl) return;
  if (!cityEvo.chronicle.length) {
    listEl.innerHTML = '<li class="receipt-empty">Send any prompt above or click AI Agent Upgrade to evolve this city live...</li>';
    return;
  }
  listEl.innerHTML = cityEvo.chronicle.map(item => `
    <li class="commission-item ${item.actor === 'Human Director' ? '' : 'story-syndicate'}">
      <div class="comm-top">
        <span class="comm-pair">Gen #${item.generation} · ${escHtml(item.actor)}</span>
        <span class="comm-fee">+${item.spawnCount} 3D</span>
      </div>
      <div class="comm-story">"${escHtml(item.prompt)}"</div>
      <div class="comm-outcome">${escHtml(item.summary)}</div>
    </li>
  `).join('');
}

function evolveCityWithPrompt(promptText, { actor = 'Human Director', broadcast = true, settleFee = false } = {}) {
  const clean = String(promptText || '').trim();
  if (!clean || !simState) return null;
  if (settleFee) {
    settleActionPayment(ledger, simState, {
      actor,
      actionType: 'CITY_EVOLVE',
      idempotencyKey: `evolve-${cityEvo.generation + 1}-${simState.tick}`
    });
  }
  const mutation = applyPromptToEvolution(cityEvo, clean, { actor });
  world.applyCityMutation?.(mutation);
  appliedSavedPrompts.add(`${mutation.actor}:${mutation.prompt}`);
  renderEvolutionDrawer();
  renderEconomyDesk();
  showCaption(`🏙️ Gen #${mutation.generation} (${actor}): ${mutation.summary.slice(0, 72)}`);
  if (broadcast) {
    mp.send('CITY_EVOLVE', { prompt: clean, actor }, buildWorldSaveSnapshot());
  }
  return mutation;
}

function hydrateWorldSave(save, sourceLabel) {
  if (!save || typeof save !== 'object') return;
  if (save.mapId && MAPS[save.mapId] && save.mapId !== selectedMapId) {
    if (!world.isMapReady(save.mapId)) {
      loadThenInit(save.mapId, save.seed || activeSeed).then(ok => { if (ok) hydrateWorldSave(save, sourceLabel); });
      return;
    }
    selectedMapId = save.mapId;
    initShift(selectedMapId, save.seed || activeSeed, false);
  }
  if (Array.isArray(save.prompts)) {
    for (const p of save.prompts) {
      const key = `${p.actor || 'Saved'}:${p.prompt}`;
      if (!p.prompt || appliedSavedPrompts.has(key)) continue;
      appliedSavedPrompts.add(key);
      const mutation = applyPromptToEvolution(cityEvo, p.prompt, { actor: p.actor || 'Saved World' });
      world.applyCityMutation?.(mutation);
    }
    renderEvolutionDrawer();
  }
  if (save.stocks && ledger?.market?.stocks) {
    for (const [k, vals] of Object.entries(save.stocks)) {
      if (ledger.market.stocks[k] && typeof vals?.sharePrice === 'number') {
        ledger.market.stocks[k].sharePrice = vals.sharePrice;
      }
    }
  }
  const saveStatus = document.getElementById('mp-save-status');
  if (saveStatus) saveStatus.textContent = `Loaded (${sourceLabel})`;
  renderEconomyDesk();
}

const party = document.getElementById('party-chat');
const partyBody = document.getElementById('party-body');
const partyLog = document.getElementById('party-log');
const partyRoom = document.getElementById('party-room');
const partyInput = document.getElementById('party-input');
const partyToggle = document.getElementById('party-toggle');
const partyAction = document.getElementById('party-action');
const dock = document.querySelector('.hud-dock');
let unread = 0;

new ResizeObserver(() => {
  party.style.setProperty('--dock-height', `${dock.offsetHeight}px`);
}).observe(dock);

function expandParty(open) {
  partyBody.hidden = !open;
  partyToggle.setAttribute('aria-expanded', String(open));
  partyAction.textContent = open ? 'Minimize' : 'Open';
  unread = 0;
  if (open) partyLog.scrollTop = partyLog.scrollHeight;
}
partyToggle.addEventListener('click', () => expandParty(partyBody.hidden));

function showPartyMessage(name, text, ts, mine = false) {
  if (typeof text !== 'string' || !text.trim()) return;
  const row = document.createElement('li');
  const time = document.createElement('time');
  time.textContent = new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const author = document.createElement('strong');
  author.textContent = `${name}${mine ? ' (you)' : ''}: `;
  if (mine) author.className = 'mine';
  row.append(time, author, text.trim().slice(0, 100));
  partyLog.append(row);
  if (partyLog.children.length > 40) partyLog.firstElementChild.remove();
  if (party.hidden || mine) expandParty(true);
  party.hidden = false;
  if (partyBody.hidden) partyAction.textContent = `${++unread} new`;
  else partyLog.scrollTop = partyLog.scrollHeight;
}

const mp = createMultiplayerClient({
  onRemoteEvent(ev) {
    if (!simState || !ev) return;
    const tag = `${ev.device === 'phone' ? '📱' : ev.device === 'tablet' ? '📲' : '💻'} ${ev.playerName}`;
    if (ev.kind === 'SLICE' && ev.payload?.cellId) {
      if (applyCommand(simState, { type: 'SPLIT_CELL', cellId: ev.payload.cellId })) {
        audio.playSlice();
        showCaption(`${tag} sliced cell ${ev.payload.cellId}`);
      }
    } else if (ev.kind === 'MERGE' && ev.payload?.parentId) {
      if (applyCommand(simState, { type: 'MERGE_PARENT', parentId: ev.payload.parentId })) {
        audio.playMerge();
        showCaption(`${tag} merged ${ev.payload.parentId}`);
      }
    } else if (ev.kind === 'BATCH') {
      applyCommand(simState, { type: 'BATCH_HOLD_START' });
      showCaption(`${tag} started 2s Batch Sweep!`);
    } else if (ev.kind === 'CITY_EVOLVE' && ev.payload?.prompt) {
      evolveCityWithPrompt(ev.payload.prompt, { actor: `${tag}`, broadcast: false, settleFee: false });
    } else if (ev.kind === 'STORY_PITCH' && ev.payload?.prompt) {
      commissionStoryCreative(ledger, simState, ev.payload.prompt);
      renderEconomyDesk();
      showCaption(`${tag} pitched Story Creative: "${String(ev.payload.prompt).slice(0, 40)}"`);
    } else if (ev.kind === 'PING_CHAT' && ev.payload?.text) {
      showPartyMessage(ev.playerName, ev.payload.text, ev.ts);
    }
  },
  onWorldLoaded(save, source) {
    hydrateWorldSave(save, source);
  },
  onStatusChange(status) {
    if (!status.connected || status.roomId !== partyRoom.textContent) {
      party.hidden = true;
      partyRoom.textContent = status.roomId;
      partyLog.replaceChildren();
      partyInput.value = '';
      expandParty(true);
    }
    document.getElementById('party-network').textContent = status.storageBackend.startsWith('cloudflare')
      ? 'Live' : status.storageBackend === 'connecting' ? 'Connecting' : 'Local only';
    if (sentinel.active) sentinelState.mpStatus = status;
    const mpBtn = document.getElementById('btn-multiplayer');
    if (mpBtn) {
      mpBtn.classList.toggle('connected', status.connected);
      mpBtn.textContent = status.connected ? `🌐 ${status.roomId} (${status.players.length})` : '🌐 Room · Save';
    }
    const countEl = document.getElementById('mp-player-count');
    if (countEl) countEl.textContent = String(status.players.length);
    const badgeEl = document.getElementById('mp-backend-badge');
    if (badgeEl) {
      const storeLabel = status.cosmosEnabled
        ? 'DURABLE SQLITE + AZURE COSMOS DB'
        : status.storageBackend.toUpperCase();
      badgeEl.textContent = `CROSS-DEVICE MULTIPLAYER · ${storeLabel}`;
    }
    const listEl = document.getElementById('mp-players-list');
    if (listEl) {
      listEl.innerHTML = status.players.map(p => {
        const icon = p.device === 'phone' ? '📱' : p.device === 'tablet' ? '📲' : '💻';
        const isMe = p.id === status.identity.id ? ' (you)' : '';
        return `<span class="mp-player-chip">${icon} ${escHtml(p.name)}${isMe}</span>`;
      }).join('');
    }
    const urlEl = document.getElementById('mp-invite-url');
    if (urlEl) urlEl.textContent = mp.getInviteUrl(selectedMapId);
    const saveEl = document.getElementById('mp-save-status');
    if (saveEl && status.lastSavedAt) {
      saveEl.textContent = `Saved ${new Date(status.lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
    }
  }
});

// Render quick Evolution Preset buttons
const presetsEl = document.getElementById('evolve-presets');
if (presetsEl) {
  presetsEl.innerHTML = CITY_PROMPT_PRESETS.map(p =>
    `<button type="button" class="evolve-preset-btn" data-city-preset="${escHtml(p.prompt)}">${escHtml(p.label)}</button>`
  ).join('');
  presetsEl.querySelectorAll('[data-city-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      evolveCityWithPrompt(btn.dataset.cityPreset, { actor: 'Human Director', broadcast: true, settleFee: false });
    });
  });
}

document.getElementById('btn-evolve-city').addEventListener('click', e => {
  const open = evolveDrawer.hidden;
  evolveDrawer.hidden = !open;
  e.currentTarget.setAttribute('aria-pressed', String(open));
  if (open) renderEvolutionDrawer();
});
document.getElementById('btn-close-evolve').addEventListener('click', () => {
  evolveDrawer.hidden = true;
  document.getElementById('btn-evolve-city').setAttribute('aria-pressed', 'false');
});
document.getElementById('city-evolve-form').addEventListener('submit', e => {
  e.preventDefault();
  const input = document.getElementById('city-prompt-input');
  if (!input || !input.value.trim()) return;
  evolveCityWithPrompt(input.value.trim(), { actor: 'Human Director', broadcast: true, settleFee: false });
  input.value = '';
});
document.getElementById('btn-ai-upgrade-now').addEventListener('click', () => {
  const proposal = pickAutonomousAgentUpgradePrompt(cityEvo, simState);
  evolveCityWithPrompt(proposal.prompt, { actor: proposal.actor, broadcast: true, settleFee: true });
});
document.getElementById('btn-ai-autoevolve').addEventListener('click', e => {
  cityEvo.autoEvolve = !cityEvo.autoEvolve;
  e.currentTarget.classList.toggle('active', cityEvo.autoEvolve);
  e.currentTarget.setAttribute('aria-pressed', String(cityEvo.autoEvolve));
  showCaption(cityEvo.autoEvolve ? '⚡ AI Agents will continuously evolve the city!' : 'AI Auto-Evolve paused');
  if (cityEvo.autoEvolve) {
    const proposal = pickAutonomousAgentUpgradePrompt(cityEvo, simState);
    evolveCityWithPrompt(proposal.prompt, { actor: proposal.actor, broadcast: true, settleFee: true });
  }
});
document.getElementById('btn-city-reset').addEventListener('click', () => {
  cityEvo = createCityEvolutionState(selectedMapId);
  appliedSavedPrompts.clear();
  world.resetEvolution?.();
  renderEvolutionDrawer();
  showCaption('City mutations reset to Gen #1');
});

// Multiplayer & Cloud Save Modal Wiring
const mpRoomInput = document.getElementById('mp-room-input');
const mpNameInput = document.getElementById('mp-name-input');
if (mpNameInput) mpNameInput.value = mp.getIdentity().name;
if (mpRoomInput) mpRoomInput.value = initialHashRoom || mp.getRoomId();

document.getElementById('btn-multiplayer').addEventListener('click', () => {
  mpModal.hidden = false;
  if (mpRoomInput) mpRoomInput.value = mp.getRoomId();
  if (mpNameInput) mpNameInput.value = mp.getIdentity().name;
  const urlEl = document.getElementById('mp-invite-url');
  if (urlEl) urlEl.textContent = mp.getInviteUrl(selectedMapId);
});
document.getElementById('btn-close-mp').addEventListener('click', () => {
  mpModal.hidden = true;
  clearGpuPanel();
});
async function joinRoom() {
  const room = mpRoomInput?.value || 'nyc-prime';
  const joined = await mp.join(room);
  if (!joined) return;
  mpRoomInput.value = joined;
  window.history.replaceState(null, '', `#room=${joined}&map=${selectedMapId}`);
  showCaption(`Joined #${joined}`);
}
document.getElementById('btn-mp-join').addEventListener('click', joinRoom);
document.getElementById('btn-mp-save-now').addEventListener('click', async () => {
  const result = await mp.send('SAVE_WORLD', { generation: cityEvo.generation }, buildWorldSaveSnapshot());
  showCaption(`World save · ${result.cloud ? 'Cloud + local' : 'Local only'}`);
});
document.getElementById('btn-mp-copy-link').addEventListener('click', async () => {
  const url = mp.getInviteUrl(selectedMapId);
  try {
    await navigator.clipboard.writeText(url);
    showCaption('📋 Copied Laptop/Phone room invite link!');
  } catch {
    showCaption(`Invite URL: ${url}`);
  }
});
function sendPartyMessage(e) {
  e.preventDefault();
  const fromModal = e.currentTarget.id === 'mp-ping-form';
  const input = fromModal ? document.getElementById('mp-ping-input') : partyInput;
  const text = input.value.trim().slice(0, 100);
  if (!text) return;
  if (fromModal) {
    if (!mp.isConnected() || mpRoomInput.value !== mp.getRoomId()) void joinRoom();
    document.getElementById('btn-close-mp').click();
  }
  if (!mp.isConnected()) return;
  showPartyMessage(mp.getIdentity().name, text, Date.now(), true);
  void mp.send('PING_CHAT', { text });
  input.value = '';
  partyInput.focus({ preventScroll: true });
}
document.getElementById('mp-ping-form').addEventListener('submit', sendPartyMessage);
document.getElementById('party-form').addEventListener('submit', sendPartyMessage);

const gpuStatus = document.getElementById('gpu-status');
function clearGpuPanel() {
  gpuStatus.textContent = '';
}
window.addEventListener('pagehide', clearGpuPanel);

document.getElementById('gpu-request').addEventListener('click', async () => {
  const code = renderRequestCode(selectedMapId, activeSeed);
  try {
    await navigator.clipboard.writeText(code);
    gpuStatus.textContent = `Copied ${code}. Send this code to the owner for a private link.`;
  } catch {
    gpuStatus.textContent = `Copy this code for the owner: ${code}`;
  }
});

// --- SUPER-ADMIN SENTINEL MONITORING PIPELINE + STUDIO TELEMETRY/DIRECTIVE BRIDGE ---
if (isStudioOrigin()) {
  document.getElementById('sentinel-studio-link').href = '/studio/?tab=sentinel';
  document.getElementById('sentinel-auth-msg').textContent =
    'Sign in as the Studio owner, then return to FogSplit and reopen Sentinel. Sign out in Studio to end the session.';
  window.addEventListener('focus', () => {
    if (sentinel.active || !sentinelDrawer.hidden) sentinel.verify();
  });
  window.addEventListener('pagehide', sentinel.lock);
  window.addEventListener('pageshow', e => { if (e.persisted) sentinel.verify(); });
}

function applySentinelCityPrompt(prompt) {
  if (!sentinel.active || !simState || typeof prompt !== 'string' || !prompt.trim()) return;
  // The normal evolution chronicle is included in every later multiplayer save.
  const local = { ...cityEvo, chronicle: [] };
  const mutation = applyPromptToEvolution(local, prompt.trim(), { actor: 'Sentinel' });
  cityEvo = { ...local, chronicle: cityEvo.chronicle };
  world.applyCityMutation?.(mutation);
  renderEvolutionDrawer();
}

function applySimSelfImprovement(simAction, storyPrompt) {
  if (!sentinel.active || !simState) return;
  if (simAction === 'AUTO_BALANCE_QUADTREE') {
    const overloaded = getLeafList(simState.nodes).filter(l => l.status === 'overloaded' && l.depth < simState.maxDepth);
    if (overloaded.length) {
      applyCommand(simState, { type: 'SPLIT_CELL', cellId: overloaded[0].id });
      audio.playSlice();
      showCaption(`🛡️ Sentinel auto-sliced overloaded zone ${overloaded[0].id}!`);
    } else {
      const m = getEligibleMergeJunctions(simState)[0];
      if (m) applyCommand(simState, { type: 'MERGE_PARENT', parentId: m.parentId });
      showCaption('🛡️ Sentinel balanced spatial quadtree!');
    }
  } else if (simAction === 'FAIRNESS_PARK_BOOST') {
    applySentinelCityPrompt('Add lush waterfront park groves and cozy sidewalk cafes to restore driver fairness');
  } else if (simAction === 'STORY_SYNDICATE_WAVE' || simAction === 'SURGE_STABILIZE') {
    const res = commissionStoryCreative(ledger, simState, storyPrompt || 'Market Calibration');
    if (res?.ok) showCaption(`🛡️ Sentinel dispatched Story Syndicate wave (${res.signalTickers.join(' & ')})!`);
    renderEconomyDesk();
  }
}

function applyStudioSentinelDirective(dir) {
  if (!sentinel.active || !dir || !simState) return;
  if (dir.prompt) applySentinelCityPrompt(dir.prompt);
  if (dir.simAction) applySimSelfImprovement(dir.simAction);
  publishSentinelTelemetry();
}

function publishSentinelTelemetry() {
  if (!sentinel.active || !simState) return null;
  const frameMs = sentinelState.frameMs;
  const diag = collectLiveDiagnostics(sentinelState, {
    simState,
    ledger,
    cityEvo,
    perf: { fps: Math.min(120, Math.max(10, Math.round(1000 / frameMs))), frameMs, drawCalls: world.getDrawCalls() },
    mpStatus: sentinelState.mpStatus
  });
  sentinelState.latestDiagnostics = diag;
  sentinel.publish(diag);
  return diag;
}

function renderSentinelDrawer() {
  const lockedView = document.getElementById('sentinel-locked-view');
  const adminView = document.getElementById('sentinel-admin-view');
  const badge = document.getElementById('sentinel-lock-badge');
  const sentBtn = document.getElementById('btn-sentinel');
  const active = sentinel.active;
  sentinelDrawer.classList.toggle('is-unlocked', active);
  sentBtn.classList.toggle('unlocked', active);
  lockedView.hidden = active;
  adminView.hidden = !active;
  badge.textContent = active ? '🔓 SUPER-ADMIN · Studio owner' : '🔒 SUPER-ADMIN ONLY · NON-BIDDABLE';
  if (!active) {
    adminView.replaceChildren();
    if (captionPill.textContent.includes('Sentinel')) {
      captionPill.hidden = true;
      captionPill.textContent = '';
    }
    return;
  }
  if (!adminView.childElementCount) {
    adminView.append(document.getElementById('sentinel-admin-template').content.cloneNode(true));
  }

  const diag = sentinelState.latestDiagnostics || publishSentinelTelemetry();
  if (diag) {
    document.getElementById('sent-health').textContent = `${diag.healthScore}/100`;
    document.getElementById('sent-fps').textContent = `${diag.graphics.fps} fps`;
    document.getElementById('sent-draws').textContent = String(diag.graphics.drawCalls);
    document.getElementById('sent-leaves').textContent = `${diag.simulation.leafCount} leaves`;
    document.getElementById('sent-ledger').textContent = diag.economy.ledgerBalanced ? '✓ EXACT' : '⚠ DRIFT';
    document.getElementById('sent-blocked').textContent = String(sentinelState.blockedBidCount);
  }

  const pipeEl = document.getElementById('sentinel-pipeline-list');
  if (pipeEl && sentinelState.pipelineRun?.stages) {
    pipeEl.innerHTML = sentinelState.pipelineRun.stages.map(st => `
      <div class="sentinel-stage-card">
        <div class="sentinel-stage-head"><span>${escHtml(st.agent)}</span><span>${escHtml(st.status)}</span></div>
        <div class="sentinel-stage-body">${escHtml(st.summary || st.finding || '')}</div>
      </div>
    `).join('');
  }

  const auditEl = document.getElementById('sentinel-audit-log');
  if (auditEl) {
    auditEl.innerHTML = sentinelState.auditLog.length
      ? sentinelState.auditLog.slice(0, 12).map(a => `
          <li class="commission-item">
            <div class="comm-top"><span class="comm-pair">${escHtml(a.type)}</span><span>${new Date(a.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span></div>
            <div class="comm-outcome">${escHtml(a.detail)}</div>
          </li>
        `).join('')
      : '<li class="receipt-empty">Run a 4-agent sweep to populate diagnostics &amp; audit events...</li>';
  }
}

document.getElementById('btn-sentinel').addEventListener('click', e => {
  const open = sentinelDrawer.hidden;
  sentinelDrawer.hidden = !open;
  if (open && evolveDrawer) evolveDrawer.hidden = true;
  e.currentTarget.setAttribute('aria-pressed', String(open));
  if (open) {
    renderSentinelDrawer();
    sentinel.verify();
  }
});
document.getElementById('btn-close-sentinel').addEventListener('click', () => {
  sentinelDrawer.hidden = true;
  document.getElementById('btn-sentinel').setAttribute('aria-pressed', 'false');
});
document.getElementById('sentinel-admin-view').addEventListener('click', e => {
  if (!sentinel.active) return;
  const button = e.target.closest('button');
  if (!button) return;
  if (button.id === 'btn-sentinel-lock') {
    sentinel.lock();
    document.getElementById('btn-close-sentinel').click();
    return;
  }
  if (button.id === 'btn-sentinel-auto') {
    sentinelState.autoSelfImprove = !sentinelState.autoSelfImprove;
    button.classList.toggle('active', sentinelState.autoSelfImprove);
    button.setAttribute('aria-pressed', String(sentinelState.autoSelfImprove));
    return;
  }
  const diag = publishSentinelTelemetry();
  if (!diag) return;
  if (button.id === 'btn-sentinel-sweep' || !sentinelState.pipelineRun || !diag.economy.ledgerBalanced) {
    runMonitoringPipeline(sentinelState, diag);
  }
  if (button.id === 'btn-apply-gfx-improve') {
    applySentinelCityPrompt(sentinelState.pendingProposals.find(p => p.track === 'graphics')?.cityPrompt);
  } else if (button.id === 'btn-apply-sim-improve') {
    const sim = sentinelState.pendingProposals.find(p => p.track === 'simulation');
    if (sim) applySimSelfImprovement(sim.simAction, sim.storyPrompt);
  }
  renderSentinelDrawer();
});

document.getElementById('btn-camera').addEventListener('click', e => {
  const mode = world.toggleCameraView();
  const labels = { aerial: 'Skyline (V)', skyline: 'Flyover (V)', flyover: 'Aerial (V)' };
  e.currentTarget.textContent = labels[mode] || 'Skyline (V)';
  const msg = mode === 'flyover' ? 'Succession Helicopter Flyover (4K HDR)' : mode === 'skyline' ? 'Golden-Hour Skyline View (Right-drag to orbit)' : 'Aerial Dispatch View';
  showCaption(msg);
});

document.getElementById('btn-help').addEventListener('click', () => {
  running = false;
  helpModal.hidden = false;
});

document.getElementById('btn-close-help').addEventListener('click', () => {
  helpModal.hidden = true;
  if (simState && !simState.shiftComplete) running = true;
});

document.getElementById('btn-tap-latch').addEventListener('click', e => {
  tapLatchMode = !tapLatchMode;
  e.currentTarget.setAttribute('aria-pressed', String(tapLatchMode));
  showCaption(tapLatchMode ? 'Tap-Latch Batch ON' : 'Hold-to-Batch ON');
  updateHud();
});

document.getElementById('btn-mute').addEventListener('click', e => {
  const next = !audio.isMuted();
  audio.setMuted(next);
  e.currentTarget.textContent = next ? 'Muted' : 'Sound On';
  e.currentTarget.setAttribute('aria-pressed', String(next));
});

document.getElementById('btn-motion').addEventListener('click', e => {
  reducedMotion = !reducedMotion;
  world.setReducedMotion(reducedMotion);
  e.currentTarget.setAttribute('aria-pressed', String(reducedMotion));
  showCaption(reducedMotion ? 'Reduced Motion ON' : 'Full Motion ON');
});

document.getElementById('btn-maps').addEventListener('click', () => {
  running = false;
  summaryModal.hidden = true;
  startModal.hidden = false;
});

document.getElementById('btn-restart').addEventListener('click', () => {
  initShift(selectedMapId, activeSeed, false);
  startShift();
});

document.getElementById('btn-next-map').addEventListener('click', e => {
  const nextMap = e.currentTarget.dataset.nextMap || 'nyc';
  summaryModal.hidden = true;
  loadThenInit(nextMap, activeSeed + 17, { start: true });
});

document.getElementById('btn-endless').addEventListener('click', () => {
  simState.endless = true;
  simState.shiftComplete = false;
  summaryModal.hidden = true;
  running = true;
  showCaption('Endless After-Hours active');
});

document.getElementById('btn-copy-seed').addEventListener('click', async () => {
  const url = `${window.location.origin}${window.location.pathname}${formatSeedHash(selectedMapId, activeSeed)}`;
  window.history.replaceState(null, '', formatSeedHash(selectedMapId, activeSeed));
  try {
    await navigator.clipboard.writeText(url);
    showCaption('Copied #seed challenge link!');
  } catch {
    showCaption(`Seed link: ${formatSeedHash(selectedMapId, activeSeed)}`);
  }
});

document.getElementById('btn-replay-same').addEventListener('click', () => {
  initShift(selectedMapId, activeSeed, false);
  startShift();
});

// Expose read-only test handle for Playwright & QA checks
window.__FOGSPLIT__ = {
  getState: () => simState,
  getLedger: () => ledger,
  getCityEvolution: () => cityEvo,
  evolveCity: (prompt, actor = 'Human Director') => evolveCityWithPrompt(prompt, { actor, broadcast: true }),
  getWorldSave: () => buildWorldSaveSnapshot(),
  getMultiplayer: () => mp,
  getDrawCalls: () => world.getDrawCalls(),
  getMemory: () => world.getMemory(),
  getView: () => world.getView(),
  loadMap: (mapId, seed = activeSeed) => loadThenInit(mapId, seed),
  isMapReady: mapId => world.isMapReady(mapId),
  getPuneInfo: () => world.getPuneInfo(),
  selectPerson: id => world.selectPerson(id),
  selectBackgroundPerson: () => world.selectBackgroundPerson(),
  auditGeometry: () => world.auditGeometry(),
  flyToLandmark: (id, dist, instant) => world.flyToLandmark(id, dist, instant),
  getTrain: () => subway.getTrip(),
  start: startShift,
  command: cmd => simState && applyCommand(simState, cmd)
};

// Initialize live animated diorama immediately behind the sleek start card
if (selectedMapId === 'pune' && !world.isMapReady('pune')) {
  // Deep links to Pune show the default diorama behind the loading overlay until the data is ready.
  const wantedMap = selectedMapId;
  selectedMapId = 'sf';
  initShift('sf', activeSeed, false);
  loadThenInit(wantedMap, activeSeed);
} else {
  initShift(selectedMapId, activeSeed, false);
}
renderEvolutionDrawer();
sentinel.verify();
if (initialHashRoom) {
  mp.join(initialHashRoom);
}

let lastFrameAt = performance.now();
let accumulatorMs = 0;
let benchmark;
const benchmarkBox = document.getElementById('benchmark');
const benchmarkResult = document.getElementById('benchmark-result');

document.getElementById('gpu-test').addEventListener('click', () => {
  const target = world.getRenderTarget();
  benchmark = { start: performance.now(), preset: world.getCameraPreset(), frames: [], target };
  world.setCameraPreset(reducedMotion ? 'skyline' : 'flyover');
  document.body.classList.add('benchmarking');
  benchmarkBox.hidden = false;
  document.getElementById('benchmark-map').textContent =
    `WebGL2 · ${renderRequestCode(selectedMapId, activeSeed)} · ${reducedMotion ? 'Still' : 'Flyover'} · ${target.resolution}`;
  document.getElementById('benchmark-gpu').textContent = target.device;
  benchmarkResult.textContent = 'Warming up…';
  document.getElementById('benchmark-close').focus();
});

function endBenchmark() {
  if (!benchmark) return;
  world.setCameraPreset(benchmark.preset);
  benchmark = null;
  document.body.classList.remove('benchmarking');
  benchmarkBox.hidden = true;
  document.getElementById('gpu-test').focus();
}
document.getElementById('benchmark-close').addEventListener('click', endBenchmark);
document.addEventListener('keydown', event => { if (event.key === 'Escape') endBenchmark(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) endBenchmark(); });
window.addEventListener('resize', endBenchmark);

function measureFrame(now) {
  const b = benchmark;
  if (b.finished || now - b.start < 2000) return;
  if (!b.previous) {
    b.first = b.previous = now;
    return;
  }
  b.frames.push(now - b.previous);
  b.previous = now;
  const elapsed = now - b.first;
  const left = Math.max(0, Math.ceil((15000 - elapsed) / 1000));
  if (left === b.left) return;
  b.left = left;
  const fps = (b.frames.length * 1000 / elapsed).toFixed(1);
  benchmarkResult.textContent = `${fps} FPS · ${left}s left`;
  if (!left) {
    b.finished = true;
    const p95 = b.frames.sort((a, b) => a - b)[Math.ceil(b.frames.length * 0.95) - 1];
    benchmarkResult.textContent = `${fps} FPS · p95 ${p95.toFixed(1)} ms · ${world.getDrawCalls()} draws in final frame`;
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(100, now - lastFrameAt);
  lastFrameAt = now;
  if (dt > 0 && sentinel.active) {
    sentinelState.frameMs = sentinelState.frameMs * 0.92 + dt * 0.08;
  }

  if (running && simState && !guidePaused) {
    accumulatorMs += dt;
    while (accumulatorMs >= TICK_MS) {
      step(simState, TICK_MS);
      if (simState.mapId === 'nyc') {
        const before = subway.getTrip();
        subway.step();
        const trip = subway.getTrip();
        if (trip) carriage.visit(SUBWAY_STATIONS[currentSubwayStop(trip)].name);
        else if (before) carriage.visit(SUBWAY_STATIONS[before.to].name);
      }
      if (simState.events.length) handleSimEvents(simState.events);
      syncServedEconomicReturns(ledger, simState);

      // Throttled Simulated Agent Stock Market update (every 20 ticks = 1Hz)
      if (simState.tick > 0 && simState.tick % 20 === 0) {
        updateAgentStockMarket(ledger, simState);
      }

      // Periodic Agent-to-Agent Storyline & Puzzle Commission (every 60 ticks while running)
      if (simState.tick > 0 && simState.tick % 60 === 0) {
        const comm = stepAgentCommissions(ledger, simState, { intervalTicks: 60 });
        if (comm) {
          ledger.metrics.lastAgentDecision = `[Commission] ${comm.hirerName} hired ${comm.hireeName} for "${comm.storyline}" (${formatRailAmount(ledger.activeRail, comm.feeTokens)}).`;
        }
      }

      // Autonomous AI Agent Continuous City Evolution (every ~320 ticks = 16s when Auto-Evolve is ON!)
      if (cityEvo.autoEvolve && simState.tick - cityEvo.lastAutoTick >= 320) {
        cityEvo.lastAutoTick = simState.tick;
        const proposal = pickAutonomousAgentUpgradePrompt(cityEvo, simState);
        evolveCityWithPrompt(proposal.prompt, { actor: proposal.actor, broadcast: true, settleFee: true });
      }

      // Live Sentinel Telemetry Stream -> Studio every 40 ticks (2s) + Super-Admin Auto-Self-Improve every 360 ticks
      if (sentinel.active && simState.tick > 0 && simState.tick % 40 === 0) {
        const diag = publishSentinelTelemetry();
        if (diag && sentinelState.autoSelfImprove && simState.tick - sentinelState.lastAutoTick >= 360) {
          sentinelState.lastAutoTick = simState.tick;
          runMonitoringPipeline(sentinelState, diag);
          const gfx = sentinelState.pendingProposals.find(p => p.track === 'graphics');
          const simP = sentinelState.pendingProposals.find(p => p.track === 'simulation');
          if (gfx) applySentinelCityPrompt(gfx.cityPrompt);
          if (simP) applySimSelfImprovement(simP.simAction, simP.storyPrompt);
        }
        if (!sentinelDrawer.hidden) renderSentinelDrawer();
      }

      // Autonomous AI Agent Crucible Loop (uses ONLY public buildAgentObservation -> settle -> applyCommand!)
      if (ledger.agentAutoPilot && simState) {
        const obs = buildAgentObservation(simState, ledger);
        const decision = decideAgentAction(obs, ledger);
        if (decision) {
          ledger.lastAgentTick = simState.tick;
          const res = settleActionPayment(ledger, simState, {
            actor: ledger.agentName,
            actionType: decision.cmd.type,
            idempotencyKey: `ai-${decision.cmd.type}-${simState.tick}`
          });
          if (res.ok && applyCommand(simState, decision.cmd)) {
            ledger.metrics.lastAgentDecision = decision.rationale;
            if (decision.cmd.type === 'SPLIT_CELL') audio.playSlice();
            else if (decision.cmd.type === 'MERGE_PARENT') audio.playMerge();
            else if (decision.cmd.type === 'BATCH_HOLD_START') audio.playBatchStart();
          }
        }
      }

      accumulatorMs -= TICK_MS;
    }

    // Trigger Interactive Step 2 (Merge) as soon as a quiet Merge pill appears after first slice
    if (guideEnabled && guideStep === 0 && simState.coach.hasSliced && !simState.coach.hasMerged && simState.elapsedMs >= 7000) {
      if (getEligibleMergeJunctions(simState).length > 0) {
        setGuideUI(
          2,
          'step-blue',
          'STEP 2 OF 3 · MERGE',
          'Quiet Blocks Need Merging!',
          'A glowing ⇄ MERGE button just appeared over quiet blocks with few cabs. Click ⇄ MERGE (or press M) so stranded riders can reach nearby drivers!',
          true
        );
      }
    }

    // Trigger Interactive Step 3 (2s Batch Sweep) once player sliced and 2+ riders are waiting around 20s+
    if (guideEnabled && guideStep === 0 && simState.coach.hasSliced && !simState.coach.hasBatched && simState.elapsedMs >= 18000) {
      const waitingNow = simState.pings.filter(p => p.status === 'waiting').length;
      if (waitingNow >= 2) {
        setGuideUI(
          3,
          'step-gold',
          'STEP 3 OF 3 · 2s BATCH SWEEP',
          'Steep Hill Rush — Batch Everyone at Once!',
          'Hold the glowing GOLD BATCH button at the bottom (or press & hold Space) for 2 seconds to swap crossing hilltop pickups into golden downhill combos!',
          true
        );
      }
    }

    updateHud();
  }

  if (!coachBanner.hidden && now >= coachHideAt) coachBanner.hidden = true;
  if (!captionPill.hidden && now >= captionHideAt) captionPill.hidden = true;

  if (simState) {
    world.render(simState, (benchmark ? now - benchmark.start : now) / 1000, subway.getTrip(), !subwayPanel.hidden);
    if (benchmark) measureFrame(now);
  }
}

requestAnimationFrame(animate);
