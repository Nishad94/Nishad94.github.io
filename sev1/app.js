// Root Cause Wilds · Main Game Orchestrator, Encounter Sheets, Codex & Workers AI Client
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
  evaluateResolution
} from './scenario.js';
import { createCampusWorld } from './world.js';

const SAVE_KEY = 'nishad_sev1_save_v1';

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
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

const saved = loadSavedState();
const totalClues = Object.keys(CLUES).length;
const totalCodex = CODEX_CARDS.length;

const game = {
  started: Boolean(saved?.started),
  solved: Boolean(saved?.solved),
  exposureMillions: Number.isFinite(saved?.exposureMillions) ? saved.exposureMillions : GAME_META.initialExposureMillions,
  calmScore: Number.isFinite(saved?.calmScore) ? saved.calmScore : 0,
  pressureMode: saved?.pressureMode === 'realtime' ? 'realtime' : 'calm',
  botCount: Number.isFinite(saved?.botCount) ? saved.botCount : 2,
  mood: saved?.mood === 'twilight' ? 'twilight' : 'golden',
  clues: new Set(Array.isArray(saved?.clues) ? saved.clues.filter(id => CLUES[id]) : []),
  codex: new Set(Array.isArray(saved?.codex) ? saved.codex.filter(id => CODEX_CARDS.some(c => c.id === id)) : []),
  inspectedActions: new Set(Array.isArray(saved?.inspectedActions) ? saved.inspectedActions : []),
  hypothesis: {
    trigger: saved?.hypothesis?.trigger || '',
    amplification: saved?.hypothesis?.amplification || '',
    sideEffect: saved?.hypothesis?.sideEffect || ''
  },
  selectedPlanId: saved?.selectedPlanId || '',
  aiHistoryBySpecialist: {},
  lastResolution: null
};

function persistState() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      started: game.started,
      solved: game.solved,
      exposureMillions: Number(game.exposureMillions.toFixed(2)),
      calmScore: game.calmScore,
      pressureMode: game.pressureMode,
      botCount: game.botCount,
      mood: game.mood,
      clues: [...game.clues],
      codex: [...game.codex],
      inspectedActions: [...game.inspectedActions],
      hypothesis: game.hypothesis,
      selectedPlanId: game.selectedPlanId
    }));
  } catch (_) {}
}

// DOM Elements
const viewport = document.getElementById('viewport');
const labelLayer = document.getElementById('label-layer');
const zoneIndicator = document.getElementById('zone-indicator');
const exposureLabel = document.getElementById('exposure-label');
const statExposure = document.getElementById('stat-exposure');
const statClues = document.getElementById('stat-clues');
const statCodex = document.getElementById('stat-codex');
const statCalm = document.getElementById('stat-calm');
const boardReadyPill = document.getElementById('board-ready-pill');
const squadCountBadge = document.getElementById('squad-count-badge');
const commsList = document.getElementById('comms-list');
const toastBanner = document.getElementById('toast-banner');
const actionBtn = document.getElementById('action-btn');
const actionLabel = document.getElementById('action-label');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalSheet = document.getElementById('modal-sheet');

let toastTimer = null;
function showToast(message) {
  toastBanner.textContent = message;
  toastBanner.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastBanner.hidden = true;
  }, 4600);
}

function pushComms(text, isLead = false) {
  const li = document.createElement('li');
  if (isLead) li.className = 'lead';
  li.textContent = text;
  commsList.prepend(li);
  while (commsList.children.length > 10) {
    commsList.lastElementChild.remove();
  }
}

function updateHud() {
  exposureLabel.textContent = game.solved
    ? 'Exposure (Contained)'
    : game.pressureMode === 'realtime' ? 'Exposure (Live)' : 'Exposure (Calm)';
  statExposure.textContent = `$${game.exposureMillions.toFixed(1)}M`;
  statExposure.className = 'stat-val ' + (game.solved ? 'good' : 'danger');
  statClues.textContent = `${game.clues.size} / ${totalClues}`;
  statCodex.textContent = `${game.codex.size} / ${totalCodex}`;
  statCalm.textContent = `🌿 ${game.calmScore}`;
  const filledSlots = [game.hypothesis.trigger, game.hypothesis.amplification, game.hypothesis.sideEffect].filter(Boolean).length;
  boardReadyPill.textContent = game.solved ? 'SOLVED' : `${filledSlots}/3`;
  squadCountBadge.textContent = `${game.botCount} AI Bot${game.botCount === 1 ? '' : 's'}`;
}

function awardUnlocks({ clueId, codexId }) {
  const notices = [];
  if (clueId && CLUES[clueId] && !game.clues.has(clueId)) {
    game.clues.add(clueId);
    const clue = CLUES[clueId];
    // Auto-slot into empty matching Hypothesis Board slot as a helpful GBA-style assist
    if (clue.slotTag === 'trigger' && !game.hypothesis.trigger) game.hypothesis.trigger = clueId;
    if (clue.slotTag === 'amplification' && !game.hypothesis.amplification) game.hypothesis.amplification = clueId;
    if (clue.slotTag === 'side_effect' && !game.hypothesis.sideEffect) game.hypothesis.sideEffect = clueId;
    notices.push(`🔎 Clue Unlocked: ${clue.title}`);
    pushComms(`Logged clue → ${clue.title}`, true);
  }
  if (codexId && !game.codex.has(codexId)) {
    const card = CODEX_CARDS.find(c => c.id === codexId);
    if (card) {
      game.codex.add(codexId);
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

const world = createCampusWorld({
  container: viewport,
  labelLayer,
  specialists: SPECIALISTS,
  stations: STATIONS,
  wildlife: WILDLIFE,
  squadBots: SQUAD_BOTS,
  onInteract: handleInteract
});

world.setMood(game.mood);
world.setBotCount(game.botCount);

STATIONS.forEach((st) => {
  const allDone = st.inspectActions.every(act => game.inspectedActions.has(`${st.id}:${act.id}`));
  if (allDone) world.markStationComplete(st.id);
});

world.onNearChange((item) => {
  if (!item || !modalBackdrop.hidden) {
    actionBtn.hidden = true;
    return;
  }
  actionLabel.textContent = item.prompt;
  actionBtn.hidden = false;
});

world.onBotComms((bot, wp) => {
  if (wp.commsLine) {
    pushComms(wp.commsLine, Boolean(wp.isPartialLead));
  }
});

actionBtn.addEventListener('click', () => {
  world.triggerNearestInteract();
});

// Zone indicator + optional realtime clock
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
  zoneIndicator.textContent = `📍 ${currentZone.name}`;

  if (game.started && !game.solved && game.pressureMode === 'realtime' && modalBackdrop.hidden) {
    game.exposureMillions += GAME_META.realtimeBurnPerSecondMillions * 0.5;
    updateHud();
  }
}, 500);

// Quick-Walk / Jump buttons
document.querySelectorAll('[data-jump]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const z = ZONES[btn.dataset.jump];
    if (!z) return;
    world.teleportNear(z.position.x, z.position.z);
    showToast(`Walked to ${z.name}`);
  });
});

// Virtual Touch Thumbstick (iPhone / iPad)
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
  if (dist > maxR) {
    dx = (dx / dist) * maxR;
    dy = (dy / dist) * maxR;
  }
  knobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  world.setJoystick(dx / maxR, dy / maxR);
}

function resetJoystick() {
  joyTouchId = null;
  knobEl.style.transform = 'translate(0px, 0px)';
  world.setJoystick(0, 0);
}

joystickEl.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  joyTouchId = e.pointerId;
  joystickEl.setPointerCapture?.(e.pointerId);
  updateJoystickFromPoint(e.clientX, e.clientY);
});
joystickEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyTouchId) return;
  e.stopPropagation();
  updateJoystickFromPoint(e.clientX, e.clientY);
});
joystickEl.addEventListener('pointerup', (e) => {
  if (e.pointerId === joyTouchId) resetJoystick();
});
joystickEl.addEventListener('pointercancel', resetJoystick);

// Modal helpers
let modalToken = 0;
let activeAiAbort = null;

function openModal(renderFn) {
  modalToken += 1;
  activeAiAbort?.abort();
  activeAiAbort = null;
  world.setPaused(true);
  actionBtn.hidden = true;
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

// Interaction router
function handleInteract(item) {
  if (!item) return;
  if (item.type === 'pet') {
    game.calmScore += 1;
    world.celebratePet(item.data.id);
    updateHud();
    persistState();
    showToast(item.data.petMessage);
    pushComms(`🐾 ${item.data.name}: ${item.data.petMessage}`);
    return;
  }
  if (item.type === 'bot') {
    const lines = item.data.talkLines;
    const line = lines[Math.floor(Math.random() * lines.length)];
    showToast(line);
    pushComms(line, true);
    return;
  }
  if (item.type === 'specialist') {
    openSpecialistModal(item.data);
    return;
  }
  if (item.type === 'station') {
    openStationModal(item.data);
  }
}

// 1. Briefing / Settings Modal
function openBriefingModal() {
  openModal(() => {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">${escapeHtml(GAME_META.episode)}</div>
          <h2 id="modal-title">🌲 Welcome to ${escapeHtml(GAME_META.title)}</h2>
        </div>
        ${game.started ? '<button type="button" class="close-btn" id="sheet-close">Close ✕</button>' : ''}
      </div>
      <div class="dialogue-box">
        <strong>Sev-1 Briefing:</strong> Duplicate card charges are accumulating at <strong>$1.8M/min</strong> during a flash drop, yet checkout HTTP errors sit at <strong>0.2%</strong>.
        Explore the sunlit campus park, inspect the 3 glass pavilions, talk to the 4 domain specialists, and pet Biscuit, Mochi, Pixel &amp; Nimbus whenever you want a breather.
      </div>
      <div class="lobby-grid">
        <div class="slot-card">
          <label for="cfg-bots">Cooperative AI Squad Bots (0–3)</label>
          <select id="cfg-bots" class="lobby-select">
            <option value="0" ${game.botCount === 0 ? 'selected' : ''}>0 Bots · Pure Solo Investigation</option>
            <option value="1" ${game.botCount === 1 ? 'selected' : ''}>1 Bot · Koda (Customer Scout)</option>
            <option value="2" ${game.botCount === 2 ? 'selected' : ''}>2 Bots · Koda + Juno (Recommended)</option>
            <option value="3" ${game.botCount === 3 ? 'selected' : ''}>3 Bots · Full Autonomous Squad</option>
          </select>
        </div>
        <div class="slot-card">
          <label for="cfg-pacing">Sev-1 Pacing &amp; Stress Mode</label>
          <select id="cfg-pacing" class="lobby-select">
            <option value="calm" ${game.pressureMode === 'calm' ? 'selected' : ''}>🌿 Calm Tactical Mode (No reading timer)</option>
            <option value="realtime" ${game.pressureMode === 'realtime' ? 'selected' : ''}>⏱️ Live Sev-1 Burn Clock (Replay challenge)</option>
          </select>
        </div>
      </div>
      <div class="slot-card" style="margin-bottom:16px;font-size:13px;line-height:1.55;color:#cbd5e1">
        <strong>Controls:</strong>
        Laptop: <code>WASD</code> / Arrows to run (<code>Shift</code> sprint), drag to orbit camera, <code>E</code> or click nearby badges to interact.<br>
        iPhone / Touch: Left thumbstick to walk, drag right side to look around, tap glowing badges or the green action button.
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between">
        <button type="button" class="btn-hud primary" id="btn-start-play" style="padding:12px 20px;font-size:14px">
          ${game.started ? 'Resume Campus Investigation →' : 'Enter Sunlit Campus →'}
        </button>
        ${game.started ? '<button type="button" class="btn-hud" id="btn-reset-run">↺ Reset Episode</button>' : ''}
      </div>
    `;

    modalSheet.querySelector('#sheet-close')?.addEventListener('click', closeModal);
    modalSheet.querySelector('#btn-start-play').addEventListener('click', () => {
      game.botCount = Number(modalSheet.querySelector('#cfg-bots').value);
      game.pressureMode = modalSheet.querySelector('#cfg-pacing').value === 'realtime' ? 'realtime' : 'calm';
      game.started = true;
      world.setBotCount(game.botCount);
      updateHud();
      persistState();
      closeModal();
    });
    modalSheet.querySelector('#btn-reset-run')?.addEventListener('click', () => {
      localStorage.removeItem(SAVE_KEY);
      window.location.reload();
    });
  });
}

// 2. Specialist Encounter + Hybrid Workers AI Interrogation
function openSpecialistModal(sp) {
  let currentReply = sp.greeting;
  let unlockedBanner = '';
  let encounterToken = 0;

  function render(tokenFromOpen) {
    if (tokenFromOpen) encounterToken = tokenFromOpen;
    if (encounterToken !== modalToken) return;
    const presentableClues = [...game.clues].filter(cid => sp.clueReactions[cid]);
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">${escapeHtml(sp.badge)} · ${escapeHtml(sp.role)}</div>
          <h2 id="modal-title">${escapeHtml(sp.name)}</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <p style="margin:0 0 10px;font-size:12px;color:#94a3b8">${escapeHtml(sp.specialtySummary)}</p>
      <div class="dialogue-box" id="sp-reply-box">${escapeHtml(currentReply)}</div>
      ${unlockedBanner ? `<div class="debrief-banner" style="margin-bottom:12px">${escapeHtml(unlockedBanner)}</div>` : ''}
      <div class="eyebrow" style="margin-bottom:7px">Structured Investigation Questions</div>
      <div class="topic-grid">
        ${sp.topics.map((t) => {
          const locked = t.requiresClueId && !game.clues.has(t.requiresClueId);
          const reqTitle = locked ? CLUES[t.requiresClueId]?.title || t.requiresClueId : '';
          return `
            <button type="button" class="topic-btn" data-topic-id="${escapeHtml(t.id)}" ${locked ? 'disabled' : ''}>
              <span>${escapeHtml(t.label)}</span>
              <span class="count-pill">${locked ? `Needs clue: ${escapeHtml(reqTitle)}` : 'Ask →'}</span>
            </button>
          `;
        }).join('')}
      </div>
      ${presentableClues.length ? `
        <div class="eyebrow" style="margin-bottom:6px;color:var(--amber)">Present Collected Evidence to Cross-Examine</div>
        <div class="clue-present-row">
          ${presentableClues.map(cid => `
            <button type="button" class="clue-pill-btn" data-present-clue="${escapeHtml(cid)}">
              🔎 Show: ${escapeHtml(CLUES[cid].title)}
            </button>
          `).join('')}
        </div>
      ` : ''}
      <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
        <div class="eyebrow" style="color:var(--sky)">⚡ Live AI Interrogation (Cloudflare Workers AI · Domain-Bounded)</div>
        <form class="ai-ask-form" id="sp-ai-form">
          <input type="text" id="sp-ai-input" maxlength="280" placeholder="Ask ${escapeHtml(sp.name.split(' ')[0])} a custom follow-up question..." autocomplete="off">
          <button type="submit" class="btn-hud primary" id="sp-ai-submit">Ask AI</button>
        </form>
      </div>
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-topic-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const topic = sp.topics.find(t => t.id === btn.dataset.topicId);
        if (!topic) return;
        currentReply = topic.response;
        const notices = awardUnlocks({ clueId: topic.unlocksClueId, codexId: topic.unlocksCodexId });
        unlockedBanner = notices.join(' · ');
        render();
      });
    });

    modalSheet.querySelectorAll('[data-present-clue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const reaction = sp.clueReactions[btn.dataset.presentClue];
        if (!reaction) return;
        currentReply = reaction.response;
        const notices = awardUnlocks({ clueId: reaction.unlocksClueId, codexId: reaction.unlocksCodexId });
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
        // Resilient offline / rate-limit fallback grounded in the specialist's domain
        currentReply = `${sp.name} (Offline Radio Fallback): Within my ${sp.badge} domain—${sp.topics[0].response}`;
      } finally {
        clearTimeout(timeoutId);
      }
      render();
    });
  }

  openModal(render);
}

// 3. Station / Terminal Inspector Modal
function openStationModal(station) {
  let activeResult = null;
  let unlockedBanner = '';

  function render() {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">CAMPUS TELEMETRY TERMINAL</div>
          <h2 id="modal-title">${escapeHtml(station.name)}</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <p style="margin:0 0 8px;font-size:13px;color:#cbd5e1">${escapeHtml(station.summary)}</p>
      <pre class="telemetry-pre">${escapeHtml(station.telemetryLines.join('\n'))}</pre>
      ${unlockedBanner ? `<div class="debrief-banner" style="margin-bottom:12px">${escapeHtml(unlockedBanner)}</div>` : ''}
      ${activeResult ? `
        <div class="dialogue-box">
          <strong>${escapeHtml(activeResult.resultTitle)}</strong><br>
          ${escapeHtml(activeResult.resultBody)}
          ${activeResult.codeSnippet ? `<pre class="code-snippet">${escapeHtml(activeResult.codeSnippet)}</pre>` : ''}
        </div>
      ` : ''}
      <div class="eyebrow" style="margin-bottom:7px">Diagnostic Probes</div>
      <div class="topic-grid">
        ${station.inspectActions.map((act) => {
          const locked = act.requiresClueId && !game.clues.has(act.requiresClueId);
          const done = game.inspectedActions.has(`${station.id}:${act.id}`);
          return `
            <button type="button" class="topic-btn" data-act-id="${escapeHtml(act.id)}" ${locked ? 'disabled' : ''}>
              <span>${done ? '✓ ' : '▶ '}${escapeHtml(act.label)}</span>
              <span class="count-pill">${locked ? `Requires ${escapeHtml(CLUES[act.requiresClueId]?.title || act.requiresClueId)}` : done ? 'Reviewed' : 'Run Probe'}</span>
            </button>
          `;
        }).join('')}
      </div>
      ${station.kind === 'command_deck' ? `
        <button type="button" class="btn-hud primary" id="btn-jump-hypothesis" style="width:100%;justify-content:center;padding:13px">
          🧩 Open Hypothesis Board &amp; Execute Containment Plan →
        </button>
      ` : ''}
    `;

    modalSheet.querySelector('#sheet-close').addEventListener('click', closeModal);
    modalSheet.querySelectorAll('[data-act-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = station.inspectActions.find(a => a.id === btn.dataset.actId);
        if (!act) return;
        activeResult = act;
        game.inspectedActions.add(`${station.id}:${act.id}`);
        const notices = awardUnlocks({ clueId: act.unlocksClueId, codexId: act.unlocksCodexId });
        unlockedBanner = notices.join(' · ');
        const allDone = station.inspectActions.every(a => game.inspectedActions.has(`${station.id}:${a.id}`));
        if (allDone) world.markStationComplete(station.id);
        persistState();
        render();
      });
    });
    modalSheet.querySelector('#btn-jump-hypothesis')?.addEventListener('click', openHypothesisModal);
  }

  openModal(render);
}

// 4. Hypothesis Board & Mitigation Simulator Modal
function openHypothesisModal() {
  function render() {
    const discovered = [...game.clues].map(id => CLUES[id]);
    const renderOptions = (selectedId) => `
      <option value="">— Select a discovered clue —</option>
      ${discovered.map(c => `<option value="${escapeHtml(c.id)}" ${selectedId === c.id ? 'selected' : ''}>${escapeHtml(c.title)}</option>`).join('')}
    `;

    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">INCIDENT COMMAND · HYPOTHESIS &amp; CONTAINMENT</div>
          <h2 id="modal-title">🧩 Sev-1 Root Cause &amp; Mitigation Deck</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <p style="margin:0 0 10px;font-size:13px;color:#cbd5e1">
        Connect the 3-layer causal chain using clues gathered across the campus, then execute the safest containment plan.
        (${discovered.length} of ${totalClues} clues collected so far.)
      </p>
      <div class="slot-grid">
        ${Object.entries(HYPOTHESIS_SLOTS).map(([key, slot]) => `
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
        ${MITIGATION_PLANS.map(plan => `
          <label class="plan-option">
            <input type="radio" name="mitigation-plan" value="${escapeHtml(plan.id)}" ${game.selectedPlanId === plan.id ? 'checked' : ''} ${game.solved ? 'disabled' : ''}>
            <span>${escapeHtml(plan.label)}</span>
          </label>
        `).join('')}
      </div>

      <button type="button" class="btn-hud primary" id="btn-execute-plan" style="width:100%;justify-content:center;padding:13px;font-size:14px;margin-top:6px" ${game.solved ? 'disabled' : ''}>
        ${game.solved ? '✓ Incident Contained (S-Rank) · Reset Episode in ⚙️ Squad to Replay' : '⚡ Validate Hypothesis &amp; Execute Mitigation'}
      </button>

      ${game.lastResolution ? `
        <div class="debrief-banner ${game.lastResolution.solved ? '' : 'retry'}">
          <strong>${escapeHtml(game.lastResolution.title)}</strong>
          <p style="margin:6px 0;font-size:13px;line-height:1.55">
            ${escapeHtml(game.lastResolution.solved ? game.lastResolution.summary : game.lastResolution.feedback)}
          </p>
          ${game.lastResolution.solved ? `
            <div style="display:flex;gap:12px;flex-wrap:wrap;font:700 12px/1.4 var(--font-mono);color:var(--mint);margin:8px 0">
              <span>Duplicates: ${escapeHtml(game.lastResolution.metricsAfter.duplicateRate)}</span>
              <span>Rebalances: ${escapeHtml(game.lastResolution.metricsAfter.consumerRebalances)}</span>
              <span>Gateway p99: ${escapeHtml(game.lastResolution.metricsAfter.gatewayP99)}</span>
              <span>GMV Protected: ${escapeHtml(game.lastResolution.metricsAfter.gmvProtected)}</span>
            </div>
            <ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.55">
              ${game.lastResolution.staffDebrief.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
            </ul>
          ` : `
            <p style="margin:6px 0 0;font-size:12px;color:#fde68a"><strong>Staff Coaching Hint:</strong> ${escapeHtml(game.lastResolution.coachingHint)}</p>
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
    modalSheet.querySelector('#btn-execute-plan').addEventListener('click', () => {
      const res = evaluateResolution({
        triggerClueId: game.hypothesis.trigger,
        amplificationClueId: game.hypothesis.amplification,
        sideEffectClueId: game.hypothesis.sideEffect,
        planId: game.selectedPlanId,
        collectedClueIds: [...game.clues]
      });
      game.lastResolution = res;
      if (res.solved) {
        game.solved = true;
        pushComms('🎉 SEV-1 MITIGATED! Duplicate rate dropped to 0.00% while $3.2M/min GMV stayed online.', true);
        showToast('🏆 S-Rank Staff Resolution Achieved!');
      } else {
        game.exposureMillions += res.exposureDeltaMillions;
        pushComms(`⚠️ Intervention "${res.title}" added +$${res.exposureDeltaMillions.toFixed(1)}M exposure.`, true);
      }
      updateHud();
      persistState();
      render();
    });
  }

  openModal(render);
}

// 5. GBA-Style Systems Codex Modal
function openCodexModal() {
  openModal(() => {
    modalSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="eyebrow">SYSTEMS CODEX · STAFF INTERVIEW FIELD GUIDE</div>
          <h2 id="modal-title">📘 Unlocked CS &amp; Distributed Systems Cards (${game.codex.size} / ${totalCodex})</h2>
        </div>
        <button type="button" class="close-btn" id="sheet-close">Close ✕</button>
      </div>
      <div class="codex-grid">
        ${CODEX_CARDS.map((card) => {
          const unlocked = game.codex.has(card.id);
          if (!unlocked) {
            return `
              <div class="codex-card" style="opacity:0.58">
                <div class="eyebrow">#${escapeHtml(card.number)} · ${escapeHtml(card.domain)} · ${escapeHtml(card.level)}</div>
                <strong style="display:block;margin:4px 0">🔒 ${escapeHtml(card.title)}</strong>
                <span style="font-size:12px;color:#94a3b8">Inspect campus terminals and cross-examine specialists to unlock this field note.</span>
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

// Top HUD Button Listeners
document.getElementById('btn-open-board').addEventListener('click', openHypothesisModal);
document.getElementById('btn-open-codex').addEventListener('click', openCodexModal);
document.getElementById('btn-open-briefing').addEventListener('click', openBriefingModal);
document.getElementById('btn-toggle-mood').addEventListener('click', (e) => {
  game.mood = game.mood === 'golden' ? 'twilight' : 'golden';
  world.setMood(game.mood);
  e.currentTarget.textContent = game.mood === 'golden' ? '☀️ Sky' : '🌙 Sky';
  persistState();
});

updateHud();
if (!game.started) {
  openBriefingModal();
}

// Expose deterministic test/inspection hook for automated Playwright checks
window.__rootCauseWilds = {
  teleportNear: world.teleportNear,
  getState: () => ({
    started: game.started,
    solved: game.solved,
    clues: [...game.clues],
    codex: [...game.codex],
    calmScore: game.calmScore,
    botCount: game.botCount
  })
};
