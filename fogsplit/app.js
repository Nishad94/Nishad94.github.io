// FOGSPLIT — Free-Roam Living City Orchestrator (Instant Free-Roam, Live Oddities, Landmark Interiors & Optional Field Journal)
import {
  MAPS,
  TICK_MS,
  createInitialState,
  applyCommand,
  step,
  getEligibleMergeJunctions,
  getLeafList,
  parseSeedHash
} from './sim.js';
import { createAudioEngine } from './audio.js';
import { createFogsplitWorld } from './world.js';
import { renderRequestCode } from './render-pool.js';
import { createSubway, currentSubwayStop, SUBWAY_STATIONS } from './subway.js';
import { mountCarriage } from './carriage.js';
import { attachSfStory } from './sf-story-ui.js';
import { startGame, reportMilestones, furthestStep, keepActiveWhile } from '../assets/game-bridge.js';
import { FOGSPLIT_FUNNEL, fogsplitMode, isResumedSfStory, sfStoryMilestones, fogdexRewardFeature } from './milestones.js';
import {
  createJournalState,
  recordInteriorVisit,
  getMapJournalSummary,
  pickNextNudge
} from './oddities-data.js';
import { getInteriorForMap, getInteriorById } from './interiors-data.js';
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
const helpModal = document.getElementById('help-modal');
const econDrawer = document.getElementById('econ-drawer');
const evolveDrawer = document.getElementById('evolve-drawer');
const sentinelDrawer = document.getElementById('sentinel-drawer');
const mpModal = document.getElementById('mp-modal');
const coachBanner = document.getElementById('coach-banner');
const captionPill = document.getElementById('caption-pill');
const journalBtn = document.getElementById('btn-journal');
const journalPopover = document.getElementById('journal-popover');
const journalCountEl = document.getElementById('journal-count');
const journalCityTitleEl = document.getElementById('journal-city-title');
const journalListEl = document.getElementById('journal-list');
const whisperBar = document.getElementById('whisper-bar');
const whisperIconEl = document.getElementById('whisper-icon');
const whisperTextEl = document.getElementById('whisper-text');
const interiorCtaBtn = document.getElementById('btn-enter-interior');
const interiorCtaLabel = document.getElementById('interior-cta-label');
const interiorCtaSub = document.getElementById('interior-cta-sub');

let selectedMapId = 'sf';
let activeSeed = 104729;
let simState = null;
const journal = createJournalState();
let ledger = createEconomyLedger({ initialRail: 'FOG', agentStartingTokens: 250 });
let cityEvo = createCityEvolutionState('sf');
const sentinel = createSentinelSession({ onChange: renderSentinelDrawer, onDirective: applyStudioSentinelDirective });
const sentinelState = sentinel.state;
let appliedSavedPrompts = new Set();
let running = true;
let reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
let coachHideAt = 0;
let captionHideAt = 0;
let whisperHideAt = 0;
let nextWhisperAt = performance.now() + 6500;
let activeWhisperTarget = null;
let whisperCursor = 0;
let lastReceiptRenderKey = '';
let lastCommissionRenderKey = '';
let lastMpStatus = null;

// Parse optional deterministic #seed=sf-9k4m2p or #room=nyc-prime&map=pune deep link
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
  captionHideAt = performance.now() + 2000;
}

function showCoach(text, durationMs = 4500) {
  coachBanner.textContent = text;
  coachBanner.hidden = false;
  coachHideAt = performance.now() + durationMs;
}

function hideWhisper() {
  whisperBar.hidden = true;
  activeWhisperTarget = null;
}

function showWhisper({ icon, text, target, durationMs = 11000 }) {
  if (world?.isInteriorActive?.() || !helpModal.hidden || !mpModal.hidden) return;
  whisperIconEl.textContent = icon || '✨';
  whisperTextEl.textContent = text;
  activeWhisperTarget = target;
  whisperBar.hidden = false;
  whisperHideAt = performance.now() + durationMs;
}

const audio = createAudioEngine({
  onCaption(msg) {
    if (audio.isMuted() || msg.includes('Audio')) showCaption(msg);
  }
});

// Unlock WebAudio cleanly on first user gesture (required for iOS Mobile Safari)
window.addEventListener('pointerdown', () => audio.unlock(), { once: true, passive: true });

const world = createFogsplitWorld({
  container: viewportEl,
  overlayLayer,
  audio,
  journal,
  getSfStory: () => sfStory.getSceneStory(),
  onSfTarget: id => sfStory.lookAt(id),
  onDiscoverOddity(oddity, info) {
    hideWhisper();
    renderJournal();
    if (info?.isNew) {
      fogMilestone('first-oddity');
      showCaption(`${oddity.icon} Logged in Field Journal · ${info.found}/${info.total}`);
    }
  },
  onEnterInterior(interior) {
    hideWhisper();
    sfStory.close({ restoreFocus: false });
    journalPopover.hidden = true;
    journalBtn.setAttribute('aria-expanded', 'false');
    recordInteriorVisit(journal, interior.mapId, interior.id);
    fogMilestone(`interior-${interior.id}`);
    renderJournal();
  },
  onExitInterior() {
    renderJournal();
  },
  onPlaqueRead() {
    renderJournal();
  },
  // Map labels start tours inside the world, so both they and the menu report through this one hook.
  onGatewayTour: () => fogMilestone('gateway-tour')
});

const sfStory = attachSfStory({
  focusTarget: (spot, { continuous = false } = {}) => {
    if (world.isInteriorActive()) world.exitInterior();
    world.focusSfStory(spot, { continuous });
  },
  onOpen: view => {
    hideWhisper();
    if (view !== 'fogdex') fogMilestone('story-opened');
  },
  getConditions: () => ({
    weather: cityEvo.rain > 0.01 ? 'rain' : 'dry',
    oddities: getMapJournalSummary(journal, 'sf').items.filter(item => item.discovered).map(item => item.id)
  })
});
world.setReducedMotion(reducedMotion);
document.getElementById('btn-motion').setAttribute('aria-pressed', String(reducedMotion));

// Insights: allowlisted ids only. Chat, room ids, names, prompts and positions never leave the game.
const insights = { started: false, pendingMap: null, city: null, seen: new Set(), early: [] };

function fogMilestone(id) {
  if (!id) return;
  if (!insights.started) {
    if (!insights.early.includes(id)) insights.early.push(id);
    return;
  }
  reportMilestones('fogsplit', insights.seen, [id]);
}

function trackSfStory() {
  try {
    for (const id of sfStoryMilestones(sfStory.getProgress())) fogMilestone(id);
  } catch { /* Insights never interrupt play. */ }
}

// The run starts in the first city that actually loads; later switches are city-* features.
function trackCity(mapId) {
  try {
    if (insights.pendingMap && mapId !== insights.pendingMap) return;
    insights.pendingMap = null;
    if (!insights.started) {
      const story = sfStory.getProgress();
      for (const id of sfStoryMilestones(story)) insights.seen.add(id);
      insights.started = true;
      startGame('fogsplit', {
        mode: fogsplitMode(mapId), resumed: isResumedSfStory(story), reached: furthestStep(FOGSPLIT_FUNNEL, insights.seen)
      });
      for (const id of insights.early.splice(0)) fogMilestone(id);
    } else if (mapId !== insights.city) {
      fogMilestone(`city-${mapId}`);
    }
    insights.city = mapId;
  } catch { /* Insights never interrupt play. */ }
}

// Any gameplay input counts as the first interaction: the 3D view, HUD, story panel, landmark labels or
// keys. Leaving through a link, Tab focus moves and the Insights control itself don't.
const FIRST_INPUT = ['pointerdown', 'wheel', 'keydown'];
const NOT_GAMEPLAY_KEYS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta']);
function firstInteraction(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('a[href], [data-insights-control]')) return;
  if (event.type === 'keydown' && NOT_GAMEPLAY_KEYS.has(event.key)) return;
  for (const type of FIRST_INPUT) document.removeEventListener(type, firstInteraction, true);
  fogMilestone('first-interaction');
}
for (const type of FIRST_INPUT) document.addEventListener(type, firstInteraction, { capture: true, passive: true });
window.addEventListener('fogsplit:story', trackSfStory);
window.addEventListener('fogsplit:reward', event => {
  trackSfStory();
  fogMilestone(fogdexRewardFeature(event.detail));
});
keepActiveWhile(() => world.getGatewayFlyoverState?.()?.active === true);

function getMaxDepthForViewport() {
  return window.innerWidth < 768 ? 3 : 4;
}

const subwayPanel = document.getElementById('subway');
const subwayButton = document.getElementById('btn-subway');
const subway = createSubway({
  panel: subwayPanel, button: subwayButton, getLedger: () => ledger,
  getState: () => simState,
  onFare: receipt => {
    renderEconomyDesk();
    if (receipt?.actor === 'human') fogMilestone('subway-ride');
  }
});
const carriage = mountCarriage(document.getElementById('subway-passengers'), () => ledger.market.stocks);

function updateInteriorCta() {
  const interior = getInteriorForMap(selectedMapId);
  if (!interior) {
    interiorCtaBtn.hidden = true;
    return;
  }
  interiorCtaBtn.hidden = false;
  interiorCtaBtn.dataset.interiorId = interior.id;
  interiorCtaLabel.textContent = interior.portalLabel;
  interiorCtaSub.textContent = interior.id === 'shaniwar-wada'
    ? 'Explore Peshwai & Maratha history (1732 ↔ Ruins)'
    : 'Swoop inside the 1937 Art Deco tower & cable deck';
}

function renderJournal() {
  const summary = getMapJournalSummary(journal, selectedMapId);
  const interior = getInteriorForMap(selectedMapId);
  const visitedInterior = Boolean(interior && (journal.interiors?.[selectedMapId] || []).includes(interior.id));
  const totalCount = summary.total + (interior ? 1 : 0);
  const foundCount = summary.found + (visitedInterior ? 1 : 0);

  journalCountEl.textContent = `${foundCount} / ${totalCount}`;
  journalCityTitleEl.textContent = `${MAPS[selectedMapId]?.shortName || 'City'} · Field Journal`;
  document.getElementById('btn-fogdex').hidden = selectedMapId !== 'sf';

  journalListEl.replaceChildren();
  if (interior) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `journal-item${visitedInterior ? ' is-found' : ''}`;
    btn.innerHTML = `<span class="journal-item-icon" aria-hidden="true">${interior.id === 'shaniwar-wada' ? '🏰' : '🌉'}</span><span class="journal-item-body"><span class="journal-item-title"></span><span class="journal-item-hint"></span></span><span class="journal-item-check"></span>`;
    btn.querySelector('.journal-item-title').textContent = `Inside ${interior.name}`;
    btn.querySelector('.journal-item-hint').textContent = interior.subtitle;
    btn.querySelector('.journal-item-check').textContent = visitedInterior ? '✓ Visited' : 'Enter →';
    btn.addEventListener('click', () => {
      journalPopover.hidden = true;
      journalBtn.setAttribute('aria-expanded', 'false');
      world.enterInterior(interior.id);
    });
    li.appendChild(btn);
    journalListEl.appendChild(li);
  }

  for (const item of summary.items) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `journal-item${item.discovered ? ' is-found' : ''}`;
    btn.innerHTML = `<span class="journal-item-icon" aria-hidden="true"></span><span class="journal-item-body"><span class="journal-item-title"></span><span class="journal-item-hint"></span></span><span class="journal-item-check"></span>`;
    btn.querySelector('.journal-item-icon').textContent = item.icon || '✨';
    btn.querySelector('.journal-item-title').textContent = item.discovered ? item.title : 'Unspotted street moment';
    btn.querySelector('.journal-item-hint').textContent = item.hint;
    btn.querySelector('.journal-item-check').textContent = item.discovered ? '✓ Spotted' : 'Look →';
    btn.addEventListener('click', () => {
      journalPopover.hidden = true;
      journalBtn.setAttribute('aria-expanded', 'false');
      world.triggerOddity(item.id);
    });
    li.appendChild(btn);
    journalListEl.appendChild(li);
  }
}

function scheduleAtmosphericWhisper(now) {
  if (world.isInteriorActive() || sfStory.isOpen() || !helpModal.hidden || !mpModal.hidden || !whisperBar.hidden) return;
  const interior = getInteriorForMap(selectedMapId);
  const visitedInterior = Boolean(interior && (journal.interiors?.[selectedMapId] || []).includes(interior.id));
  const nextOddity = pickNextNudge(journal, selectedMapId, whisperCursor++);

  if (interior && !visitedInterior && whisperCursor % 2 === 0) {
    showWhisper({
      icon: interior.id === 'shaniwar-wada' ? '🏰' : '🌉',
      text: interior.id === 'shaniwar-wada'
        ? 'Dilli Darwaza stands open — tap Shaniwar Wada to explore Peshwai & Maratha history inside.'
        : 'Karl the Fog is drifting past Golden Gate Bridge — tap to swoop inside the 1937 Art Deco tower.',
      target: { kind: 'interior', id: interior.id }
    });
  } else if (nextOddity) {
    showWhisper({
      icon: nextOddity.icon || '✨',
      text: nextOddity.hint,
      target: { kind: 'oddity', id: nextOddity.id }
    });
  }
  nextWhisperAt = now + 28000;
}

function initShift(mapId, seed) {
  selectedMapId = MAPS[mapId] ? mapId : 'sf';
  activeSeed = (seed >>> 0) || 104729;
  simState = createInitialState(activeSeed, {
    mapId: selectedMapId,
    maxDepth: getMaxDepthForViewport(),
    endless: true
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
  running = true;
  hideWhisper();
  sfStory.setAvailable(selectedMapId === 'sf');
  nextWhisperAt = performance.now() + 6500;

  document.getElementById('hud-map-name').textContent = MAPS[selectedMapId].shortName;
  updateMapButtons();
  updateInteriorCta();
  if (lastMpStatus) {
    world.setRemotePlayers?.(
      lastMpStatus.connected ? lastMpStatus.players : [],
      lastMpStatus.identity?.id ?? null,
      { roomId: lastMpStatus.connected ? lastMpStatus.roomId : null, resetPending: !lastMpStatus.connected }
    );
  }
  renderJournal();
  updateHud();
  trackCity(selectedMapId);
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

async function loadThenInit(mapId, seed) {
  const token = ++mapRequestToken;
  mapLoadAbort?.abort();
  if (!world.isMapReady(mapId)) {
    const ok = await ensureMapReady(mapId, () => loadThenInit(mapId, seed));
    if (!ok || token !== mapRequestToken) return false;
  }
  initShift(mapId, seed);
  return true;
}

async function enterInteriorSafe(interiorId, opts) {
  const spec = getInteriorById(interiorId);
  if (!spec) return false;
  if (spec.mapId !== selectedMapId) {
    const ok = await loadThenInit(spec.mapId, activeSeed);
    if (!ok) return false;
  }
  // Ensure the destination map geometry is installed before entering the interior,
  // otherwise the next world.render() frame rebuilds the map and immediately exits the interior.
  world.ensureMapBuilt(spec.mapId);
  return world.enterInterior(interiorId, opts);
}

async function flyGatewaySafe(connectorId, opts) {
  if (selectedMapId !== 'pune') {
    const ok = await loadThenInit('pune', activeSeed);
    if (!ok) return { ok: false, reason: 'cancelled' };
  }
  hideWhisper();
  world.ensureMapBuilt('pune');
  const res = world.flyGateway(connectorId, opts);
  if (res?.ok) {
    showCaption(res.reducedMotion
      ? `🌄 ${res.name} (Reduced Motion Overlook)`
      : `🌄 Gateway Flyover: ${res.name} (Drag to orbit)`);
  }
  return res;
}

function updateMapButtons() {
  document.querySelectorAll('.map-option').forEach(btn => {
    const active = btn.dataset.map === selectedMapId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const gwBtn = document.getElementById('btn-gateway-flyover');
  if (gwBtn) gwBtn.hidden = selectedMapId !== 'pune';
}

function updateHud() {
  if (!simState) return;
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
}

// Keyboard shortcuts for free-roam exploration (V = camera view, Escape = close overlays)
window.addEventListener('keydown', e => {
  if (e.target.closest?.('#subway, #btn-subway')) return;
  if (e.target.closest?.('#party-chat')) {
    if (e.key === 'Escape') {
      expandParty(false);
      e.target.blur();
    }
    return;
  }
  if (!simState || !mpModal.hidden) return;
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) && e.key !== 'Escape') {
    return;
  }
  if (e.code === 'KeyV' && !world.isInteriorActive()) {
    e.preventDefault();
    const mode = world.toggleCameraView();
    fogMilestone('camera-view');
    const btn = document.getElementById('btn-camera');
    const labels = { aerial: 'Skyline (V)', skyline: 'Flyover (V)', flyover: 'Aerial (V)' };
    if (btn) btn.textContent = labels[mode] || 'Skyline (V)';
    const msg = mode === 'flyover' ? 'Helicopter Flyover' : mode === 'skyline' ? 'Golden-Hour Skyline (Drag to orbit)' : 'Aerial City View';
    showCaption(msg);
    return;
  }
  if (e.key === 'Escape') {
    if (!journalPopover.hidden) { journalPopover.hidden = true; journalBtn.setAttribute('aria-expanded', 'false'); }
    else if (!helpModal.hidden) { helpModal.hidden = true; running = true; }
    else if (sfStory.isOpen()) sfStory.close();
  }
});

// Wire City Switcher, Field Journal, Atmospheric Whisper, Landmark Interior CTA & Utility UI
document.querySelectorAll('.map-option').forEach(btn => {
  btn.addEventListener('click', () => {
    loadThenInit(btn.dataset.map, activeSeed);
  });
});

document.getElementById('btn-stadium-map')?.addEventListener('click', () => {
  loadThenInit('stadium', activeSeed);
});

interiorCtaBtn.addEventListener('click', () => {
  const id = interiorCtaBtn.dataset.interiorId;
  if (id) enterInteriorSafe(id);
});

document.getElementById('btn-spot-oddity').addEventListener('click', () => {
  if (world.isInteriorActive()) world.exitInterior();
  world.focusNextOddity();
});

journalBtn.addEventListener('click', e => {
  e.stopPropagation();
  const open = journalPopover.hidden;
  journalPopover.hidden = !open;
  journalBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    renderJournal();
    fogMilestone('journal-opened');
  }
});
document.getElementById('btn-close-journal').addEventListener('click', () => {
  journalPopover.hidden = true;
  journalBtn.setAttribute('aria-expanded', 'false');
});
document.getElementById('btn-journal-nudge').addEventListener('click', () => {
  journalPopover.hidden = true;
  journalBtn.setAttribute('aria-expanded', 'false');
  world.focusNextOddity();
});
document.getElementById('btn-fogdex').addEventListener('click', () => {
  journalPopover.hidden = true;
  journalBtn.setAttribute('aria-expanded', 'false');
  journalBtn.focus();
  sfStory.openFogdex();
});
document.addEventListener('pointerdown', e => {
  if (!journalPopover.hidden && !journalPopover.contains(e.target) && !journalBtn.contains(e.target)) {
    journalPopover.hidden = true;
    journalBtn.setAttribute('aria-expanded', 'false');
  }
});

document.getElementById('btn-whisper-look').addEventListener('click', () => {
  const target = activeWhisperTarget;
  hideWhisper();
  if (!target) return;
  if (target.kind === 'interior') enterInteriorSafe(target.id);
  else if (target.kind === 'oddity') world.triggerOddity(target.id);
});
document.getElementById('btn-whisper-dismiss').addEventListener('click', hideWhisper);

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
    running = true;
    ledger.metrics.lastAgentDecision = `${ledger.agentName} connected to observe() -> quote() -> settle() -> act() API!`;
    showCaption(`${ledger.agentName} playing & paying live!`);
  } else {
    ledger.metrics.lastAgentDecision = 'AI Agent paused.';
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
    if (ev.payload?.pos || (typeof ev.payload?.x === 'number' && typeof ev.payload?.z === 'number')) {
      world.reportRemotePlayerPosition?.(ev.playerId, ev.payload.pos || ev.payload);
    }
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
    const roomChanged = !status.connected || status.roomId !== partyRoom.textContent;
    lastMpStatus = status;
    world.setRemotePlayers?.(
      status.connected ? status.players : [],
      status.identity?.id ?? null,
      { roomId: status.connected ? status.roomId : null, resetPending: roomChanged }
    );
    if (roomChanged) {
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
  fogMilestone('multiplayer-joined');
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
  fogMilestone('camera-view');
  const labels = { aerial: 'Skyline (V)', skyline: 'Flyover (V)', flyover: 'Aerial (V)' };
  e.currentTarget.textContent = labels[mode] || 'Skyline (V)';
  const msg = mode === 'flyover' ? 'Helicopter Flyover' : mode === 'skyline' ? 'Golden-Hour Skyline (Drag to orbit)' : 'Aerial City View';
  showCaption(msg);
});

document.getElementById('btn-help').addEventListener('click', () => {
  helpModal.hidden = false;
});

document.getElementById('btn-close-help').addEventListener('click', () => {
  helpModal.hidden = true;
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

// Expose read-only & verification handle for Playwright & GPU QA checks
window.__FOGSPLIT__ = {
  getState: () => simState,
  getLedger: () => ledger,
  getJournal: () => getMapJournalSummary(journal, selectedMapId),
  getCityEvolution: () => cityEvo,
  evolveCity: (prompt, actor = 'Human Director') => evolveCityWithPrompt(prompt, { actor, broadcast: true }),
  getWorldSave: () => buildWorldSaveSnapshot(),
  getMultiplayer: () => mp,
  getDrawCalls: () => world.getDrawCalls(),
  getMemory: () => world.getMemory(),
  getView: () => world.getView(),
  getScaleLodState: () => world.getScaleLodState(),
  setCameraDistance: dist => world.setCameraDistance(dist),
  loadMap: (mapId, seed = activeSeed) => loadThenInit(mapId, seed),
  isMapReady: mapId => world.isMapReady(mapId),
  getPuneInfo: () => world.getPuneInfo(),
  selectPerson: id => world.selectPerson(id),
  setRemotePlayers: (players, selfId, opts) => world.setRemotePlayers?.(players, selfId, opts),
  reportRemotePlayerPosition: (playerId, pos) => world.reportRemotePlayerPosition?.(playerId, pos),
  selectBackgroundPerson: opts => world.selectBackgroundPerson(opts),
  enterInterior: (id, opts) => enterInteriorSafe(id, opts),
  exitInterior: () => world.exitInterior(),
  getInteriorInfo: () => world.getInteriorInfo(),
  setInteriorMode: modeId => world.setInteriorMode(modeId),
  selectInteriorPlaque: (plaqueId, opts) => world.selectInteriorPlaque(plaqueId, opts),
  getOddities: () => world.getOddities(),
  triggerOddity: id => world.triggerOddity(id),
  focusNextOddity: () => world.focusNextOddity(),
  auditGeometry: () => world.auditGeometry(),
  flyToLandmark: (id, dist, instant) => world.flyToLandmark(id, dist, instant),
  flyGateway: (id, opts) => flyGatewaySafe(id, opts),
  startGatewayFlyover: (id, opts) => flyGatewaySafe(id, opts),
  stopGatewayFlyover: () => world.stopGatewayFlyover(),
  getGatewayFlyoverState: () => world.getGatewayFlyoverState(),
  getTrain: () => subway.getTrip(),
  start: () => { running = true; },
  command: cmd => simState && applyCommand(simState, cmd)
};

// Drop straight into live free-roam city (San Francisco by default, or deep-linked city)
if (selectedMapId === 'pune' && !world.isMapReady('pune')) {
  const wantedMap = selectedMapId;
  selectedMapId = 'sf';
  insights.pendingMap = wantedMap;
  initShift('sf', activeSeed);
  loadThenInit(wantedMap, activeSeed).then(ok => {
    if (ok) return;
    insights.pendingMap = null;
    trackCity(selectedMapId);
  });
} else {
  initShift(selectedMapId, activeSeed);
}
renderEvolutionDrawer();
sentinel.verify();
if (initialHashRoom) {
  mp.join(initialHashRoom).then(joined => { if (joined) fogMilestone('multiplayer-joined'); });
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

  if (running && simState) {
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

    updateHud();
  }

  if (!coachBanner.hidden && now >= coachHideAt) coachBanner.hidden = true;
  if (!captionPill.hidden && now >= captionHideAt) captionPill.hidden = true;
  if (!whisperBar.hidden && now >= whisperHideAt) hideWhisper();
  if (running && simState && now >= nextWhisperAt) scheduleAtmosphericWhisper(now);

  if (simState) {
    world.render(simState, (benchmark ? now - benchmark.start : now) / 1000, subway.getTrip(), !subwayPanel.hidden);
    if (benchmark) measureFrame(now);
  }
}

requestAnimationFrame(animate);
