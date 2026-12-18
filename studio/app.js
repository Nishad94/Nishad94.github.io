import {
  sendDirectAgentPrompt,
  sendRawStudioMessages,
  sendCopilotPrompt,
  clearCopilotThread,
  COPILOT_ORCHESTRATION_THREAD_PREFIX,
  buildStudioContextText,
  buildAgentSystemPrompt,
  buildOfflinePersonaDraft,
  getSavedByokKey,
  setSavedByokKey
} from './agent-chat.js';
import {
  AUTO_AGENT_ID,
  DEFAULT_MAX_SPECIALISTS,
  buildCompactCatalogManifest,
  runOrchestration,
  compilePromptToFactoryGraph,
  doesAutoWireMatchActiveGraph
} from './orchestrator.js';
import { mountHistory } from './history.js';
import { checkProduction, isValidAgentEntry, loadTelemetry } from './timeline.js';
import { INFERENCE_METRICS_ENDPOINT } from '../deployment.js';

let timeline;

const CUSTOM_AGENTS_STORAGE = 'nishad_studio_custom_agents_v1';
const AGENT_THREADS_STORAGE = 'nishad_studio_agent_threads_v1';

const AGENT_CATEGORY_META = {
  custom: { label: 'Custom Agents', tagCls: 'tag-mint' },
  studios: { label: 'Creative Studios', tagCls: 'tag-yellow' },
  universe: { label: 'Universe Architects', tagCls: 'tag-purple' },
  craft: { label: 'Craft & Engineering', tagCls: 'tag-purple' },
  review: { label: 'Critics & Final Gates', tagCls: 'tag-pink' },
  coordination: { label: 'Coordination', tagCls: 'tag-mint' }
};

const AGENT_TEMPLATES = {
  storyboard: {
    name: 'Neon Megacity Storyboarder',
    category: 'studios',
    stages: '1, 4',
    lens: 'Cinematic urban worldbuilding, high-agency player fantasies, and iconic 15-second visual hooks.',
    layer: 1,
    cost: 20,
    prompt: 'You are an elite World Storyboard Agent. When given a city, theme, or mechanic, pitch vivid spatial scenes, tactile interactions, and unforgettable 60-second moments. Always tie visuals directly to gameplay rules and explain how AI agents could participate.'
  },
  critic: {
    name: 'Ruthless Retention Critic',
    category: 'review',
    stages: '2, 6',
    lens: 'First-60-second hook clarity, cognitive load, difficulty balance, and falsifiable playtest experiments.',
    layer: 4,
    cost: 14,
    prompt: 'You are an uncompromising Game Critic. Identify the single biggest reason a smart 18-40 player would bounce within 60 seconds. Provide: (1) Strongest Case, (2) Sharpest Objection, (3) Concrete 1-hour Repair, and (4) Cheapest Falsifier.'
  },
  economy: {
    name: 'Virtual Payments & Token Architect',
    category: 'review',
    stages: '4, 6, 7',
    lens: 'Multi-rail agent settlement (USD/Stripe, INR/UPI, USDC/x402, native tokens), double-entry conservation, and behavioral economics.',
    layer: 2,
    cost: 24,
    prompt: 'You design real-world virtual economies and agent-to-agent markets. Specify pricing units, sinks/faucets, anti-arbitrage invariants, idempotency guarantees, and clear compliance boundaries separating sandboxed simulations from live fiat/crypto settlement.'
  },
  physics: {
    name: 'RTX PC UE5 & Physics Director',
    category: 'craft',
    stages: '4, 5',
    lens: 'Unreal Engine 5.5 Nanite/Lumen/Chaos Physics, Cesium Google Photorealistic 3D Tiles, and deterministic WebSocket sim sync.',
    layer: 2,
    cost: 32,
    prompt: 'You bridge engine-agnostic deterministic simulations with photorealistic high-end RTX PC renderers (UE5 + Cesium 3D Tiles). Give concrete performance budgets, LOD streaming strategies, shader/lighting craft guidance, and crisp WebSocket state schemas.'
  }
};

function loadLocalCustomAgents() {
  try {
    const raw = localStorage.getItem(CUSTOM_AGENTS_STORAGE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isValidAgentEntry) : [];
  } catch {
    return [];
  }
}

function saveLocalCustomAgents(list) {
  try {
    localStorage.setItem(CUSTOM_AGENTS_STORAGE, JSON.stringify(list));
  } catch {
    // Ignore quota errors
  }
}

function loadAgentThreads() {
  try {
    const raw = localStorage.getItem(AGENT_THREADS_STORAGE);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveAgentThreads(threads) {
  if (state.liveMode) return;
  try {
    // Trim to 20 messages per agent before storing
    const compact = {};
    for (const [id, msgs] of Object.entries(threads)) {
      if (Array.isArray(msgs) && msgs.length) compact[id] = msgs.slice(-20);
    }
    localStorage.setItem(AGENT_THREADS_STORAGE, JSON.stringify(compact));
  } catch {
    // Ignore quota errors
  }
}

const FACTORY_RAILS = {
  STUDIO: { id: 'STUDIO', label: 'STUDIO Token', sym: '', suffix: ' STUDIO', rate: 1, decimals: 1, protocol: 'Closed-Loop Double-Entry Ledger' },
  USD: { id: 'USD', label: 'USD · Stripe', sym: '$', suffix: '', rate: 0.05, decimals: 2, protocol: 'Stripe Metered API (Idempotency-Key)' },
  INR: { id: 'INR', label: 'INR · UPI', sym: '₹', suffix: '', rate: 4.25, decimals: 2, protocol: 'NPCI UPI 2.0 Mandate (UTR)' },
  CRYPTO: { id: 'CRYPTO', label: 'USDC · x402', sym: '', suffix: ' USDC', rate: 0.05, decimals: 3, protocol: 'HTTP 402 x402 Atomic Receipt' }
};

const FACTORY_LAYERS = [
  {
    layer: 1,
    title: 'L1 · AI Storyboard Agents',
    badge: 'World Seeds',
    nodes: [
      { id: 'sb-manhattan', name: 'Succession Manhattan Storyboarder', cost: 18, tag: 'Urban Prestige', desc: 'Generates high-stakes NYC financial corridor skylines, helicopter beats & East River bridge bottlenecks.' },
      { id: 'sb-monsoon', name: 'Nilaward Monsoon Storyboarder', cost: 22, tag: 'Urban India', desc: 'Generates coastal civic flood-gate worlds, UPI/Khata merchant alleys & monsoon resonance arcs.' },
      { id: 'sb-parallax', name: 'Parallax L5 Habitat Storyboarder', cost: 25, tag: 'Hard Sci-Fi', desc: 'Generates rotating orbital ring stations with centrifugal wind shear & faction resource politics.' },
      { id: 'sb-tidebell', name: 'Tidebell Limestone Cove Storyboarder', cost: 20, tag: 'Acoustic Mystery', desc: 'Generates subterranean karst cave tides, bronze resonance bells & tidal memory puzzles.' }
    ]
  },
  {
    layer: 2,
    title: 'L2 · Sim, Economy & Renderer',
    badge: 'Engines & Targets',
    nodes: [
      { id: 'sim-quadtree', name: 'Quadtree & Hungarian Dispatch Kernel', cost: 16, tag: '20Hz Deterministic', desc: 'Pure JS spatial partitioning & O(M^3) min-cost matching kernel with bit-exact replay.' },
      { id: 'sim-stock', name: 'Agent Stock Market & Vickrey Auction', cost: 24, tag: 'Markets & Econ', desc: 'Models Kestrel/Vulture/Steward archetypes as tradeable shares driven by surge elasticity & trust.' },
      { id: 'sim-microgrid', name: 'Coupled Microgrid & UPI/Khata Sim', cost: 26, tag: 'Civic Systems', desc: 'Couples battery dispatch, transformer thermal limits & local merchant credit flows.' },
      { id: 'ren-ue5-cesium', name: 'RTX PC: UE5.5 + Cesium 3D Tiles', cost: 38, tag: 'High-End PC', desc: 'Targets native desktop RTX GPUs: Nanite/Lumen/Chaos Physics + Google Photorealistic 3D Tiles over WebSocket.' }
    ]
  },
  {
    layer: 3,
    title: 'L3 · Storylines & Agent Psychology',
    badge: 'Meaning & Play',
    nodes: [
      { id: 'st-story-creative', name: 'Story Creative · Narrative Broker (SCRV)', cost: 22, tag: 'Paid Prompts + Ticker', desc: 'Turns your thoughts into playable storylines for a special 12 STUDIO fee and spreads the word to peer agents by trading KSTL/VLTR/STWD stocks.' },
      { id: 'st-commissions', name: 'Agent-to-Agent Paid Storylines', cost: 20, tag: 'Crucible Loop', desc: 'Agents hire & pay each other to play storylines, math, CS & economy experiments to find meaning and work.' },
      { id: 'st-cast', name: 'Persistent Cast & Memory Director', cost: 18, tag: 'Narrative Arcs', desc: 'Tracks faction grudges, favors owed, and evolving dialogue across multi-hour campaigns.' },
      { id: 'st-onboarding', name: 'Zero-Confusion 3-Step Onboarding', cost: 14, tag: 'Playability', desc: 'Builds illustrated Before->After visual cards & interactive step pauses so anyone learns in 60s.' }
    ]
  },
  {
    layer: 4,
    title: 'L4 · Critics, G7 & Admin Monitor',
    badge: 'Quality & Root',
    nodes: [
      { id: 'cr-sentinel', name: 'Sentinel · Super-Admin Monitor', cost: 0, tag: 'SUPER-ADMIN ONLY', adminOnly: true, desc: 'Non-biddable root diagnostics & 4-agent self-improvement pipeline (GPU/FPS, Quadtree, Ledger, Auto-Evolution). Only Super Admins can unlock.' },
      { id: 'cr-fantasy', name: 'Player Fantasy Soul Critic (GU1)', cost: 12, tag: 'World Magnetism', desc: 'Rejects dry tutorials; ensures the first 3 minutes feel irresistible and unmissable.' },
      { id: 'cr-difficulty', name: 'Difficulty & Engageability Gauge (GU3)', cost: 12, tag: 'Retention Gate', desc: 'Tests 60-second graspability & 5-minute replay pull for ages 18-40.' },
      { id: 'cr-g7', name: 'Multi-Rail Agent Economy Gate (G7)', cost: 15, tag: 'Final Gate', desc: 'Audits USD/INR-UPI/USDC-x402/Token double-entry parity, anti-exploit rules & compliance guardrails.' }
    ]
  }
];

function formatFactoryPrice(railId, studioUnits) {
  const r = FACTORY_RAILS[railId] || FACTORY_RAILS.STUDIO;
  const val = (studioUnits * r.rate).toFixed(r.decimals);
  return `${r.sym}${val}${r.suffix}`;
}

const NEURAL_TRANSFER_SOURCES = [
  { id: 'sf-waterfront-craft', label: 'SF Waterfront Visual Craft (Trees, Cafés, Sunset PBR)' },
  { id: 'succession-nyc-noir', label: 'Succession Manhattan Dusk & Glass Curtain-Wall Priors' },
  { id: 'steward-fairness-weights', label: 'Steward Fairness-Collateral Policy Weights' },
  { id: 'kestrel-quadtree-heuristics', label: 'Kestrel Balanced-Tree Split/Merge Heuristics' },
  { id: 'story-creative-hooks', label: 'Story Creative Narrative & Stock-Signal Hooks' },
  { id: 'ue5-cesium-lighting', label: 'Tier-2 UE5.5 Lumen & Volumetric Sky Priors' }
];

const NEURAL_TRANSFER_TARGETS = [
  { id: 'nyc-3d-world', label: 'NYC 3D World (Live Visuals & Atmosphere)' },
  { id: 'sf-3d-world', label: 'SF 3D World (Live Visuals & Atmosphere)' },
  { id: 'dispatch-sim-kernel', label: 'FOGSPLIT Dispatch Simulation & Fairness Tuning' },
  { id: 'agent-stock-syndicate', label: 'Agent Stock Market & Storyline Commissions' },
  { id: 'node-factory-dag', label: 'Studio 4-Layer Node Factory Orchestration' }
];

const CLOUD_HARDWARE_TIERS = [
  { id: 'webgl-browser', provider: 'Browser', sku: 'WebGL2 Zero-Install (nishad.ai)', usdPerHr: 0.00, vram: 'Shared GPU', mcpTool: 'local-browser-renderer' },
  { id: 'local-rtx', provider: 'Local PC', sku: 'RTX 4090 / Gaming Laptop (UE5.5 + Cesium)', usdPerHr: 0.00, vram: '24 GB VRAM', mcpTool: 'local-ue5-websocket-bridge' },
  { id: 'aws-g6e', provider: 'AWS', sku: 'EC2 g6e.4xlarge (NVIDIA L40S Pixel Stream)', usdPerHr: 2.24, vram: '48 GB VRAM', mcpTool: 'aws-ec2-gpu:provision_subworld' },
  { id: 'azure-a100', provider: 'Azure', sku: 'NC24ads A100 v4 + Cosmos DB World State', usdPerHr: 3.67, vram: '80 GB HBM2e', mcpTool: 'azure-compute:deploy_gpu_subworld' },
  { id: 'azure-h100', provider: 'Azure', sku: 'ND96isr H100 v5 Photorealism Cluster', usdPerHr: 27.20, vram: '640 GB HBM3', mcpTool: 'azure-compute:scale_h100_cluster' }
];

const SUBWORLD_OFFLOAD_DEFAULTS = [
  { id: 'nyc-manhattan', name: 'NYC Manhattan & East River', hardwareId: 'webgl-browser', bidPoolUsd: 4.50, targetBidUsd: 10.00, fidelityTier: 'Tier-1 Jewel-Box HDR' },
  { id: 'sf-bay', name: 'San Francisco Bay & Hills', hardwareId: 'webgl-browser', bidPoolUsd: 6.00, targetBidUsd: 10.00, fidelityTier: 'Tier-1 Photoreal Bay' },
  { id: 'monsoon-nilaward', name: 'Monsoon Accord · Nilaward', hardwareId: 'local-rtx', bidPoolUsd: 8.20, targetBidUsd: 15.00, fidelityTier: 'Tier-2 UE5 Planned' },
  { id: 'parallax-l5', name: 'Parallax Harbor · L5 Ring', hardwareId: 'aws-g6e', bidPoolUsd: 12.00, targetBidUsd: 20.00, fidelityTier: 'Cloud GPU Offload Target' }
];

let sentinelChannel = null;

const state = {
  snapshot: null,
  planStream: null,
  planLiveMode: false,
  liveMode: false,
  liveOrigin: '',
  blindMode: false,
  activeStage: 1,
  activeView: new URLSearchParams(window.location.search).get('tab') || 'agents',
  activeAnalytics: 'funnel',
  filterStatus: 'all',
  searchQuery: '',
  selectedCandidateId: null,
  drawerTab: 'overview',
  selectedDossierSlug: null,
  agentsHub: {
    serverAgents: [],
    localCustomAgents: [],
    catalog: [],
    catalogError: null,
    skills: [],
    selectedId: AUTO_AGENT_ID,
    categoryFilter: 'all',
    search: '',
    includeContext: false,
    criticGate: true,
    showPromptPreview: false,
    threads: {},
    copilotThreads: {},
    copilotAvailable: false,
    useCopilot: false,
    streaming: false,
    abortController: null,
    draftPrompt: ''
  },
  factory: {
    rail: 'STUDIO',
    walletTokens: 300,
    spentTokens: 0,
    totalMinted: 300,
    ownedIds: new Set(['sb-manhattan', 'sim-quadtree', 'st-story-creative', 'st-commissions', 'cr-g7']),
    activeIds: new Set(['sb-manhattan', 'sim-quadtree', 'st-story-creative', 'st-commissions', 'cr-g7']),
    receipts: [],
    lastBlueprint: null,
    promptDraft: '',
    lastAutoWire: null,
    runCount: 0,
    storyFeeTokens: 12,
    syndicateStocks: {
      SCRV: { ticker: 'SCRV', name: 'Story Creative', price: 16.0, prev: 16.0, signaled: false },
      KSTL: { ticker: 'KSTL', name: 'Kestrel Optimizer', price: 14.0, prev: 14.0, signaled: false },
      VLTR: { ticker: 'VLTR', name: 'Vulture Surge', price: 11.5, prev: 11.5, signaled: false },
      STWD: { ticker: 'STWD', name: 'Steward Fairness', price: 12.8, prev: 12.8, signaled: false }
    },
    syndicateTape: []
  },
  sentinel: {
    unlocked: false,
    adminActor: null,
    subpage: new URLSearchParams(window.location.search).get('sub') || 'diagnostics',
    blockedBids: 0,
    sweepCount: 0,
    autoImprove: false,
    liveWorldTelemetry: null,
    pipelineStages: [],
    transferSource: 'sf-waterfront-craft',
    transferTarget: 'nyc-3d-world',
    transferWeight: 75,
    promptDraft: '',
    lastTransferOutput: null,
    transfers: [],
    auditLog: [],
    subworlds: SUBWORLD_OFFLOAD_DEFAULTS.map(w => ({ ...w })),
    lastMcpPlan: null
  }
};

const STUDIO_LABELS = {
  'studio-odyssey': 'Odyssey · Exploration',
  'studio-singularity': 'Singularity · Hard Sci-Fi',
  'studio-entropy': 'Entropy · Emergent Systems',
  'studio-mirage': 'Mirage · Surreal Abstraction',
  'studio-anima': 'Anima · Contemplative',
  'studio-pulse': 'Pulse · Social Suspense',
  'studio-solstice': 'Solstice · Solarpunk Sound',
  'studio-deccan': 'Deccan · Urban India',
  'studio-pacific-atlantic': 'Pacific Atlantic · Urban US'
};

const TRACK_B_DIMENSIONS = [
  { key: 'fun', label: 'Intrinsic Fun & Agency', weight: 25, color: '#53f3c4' },
  { key: 'learning', label: 'Learning Transfer', weight: 20, color: '#60a5fa' },
  { key: 'immersion', label: 'Immersion & Legibility', weight: 15, color: '#b58cff' },
  { key: 'originality', label: 'Originality / Signature', weight: 15, color: '#ffd166' },
  { key: 'feasibility', label: 'Feasibility / Perf', weight: 10, color: '#34d399' },
  { key: 'engagement', label: 'Engagement / Replay', weight: 7, color: '#ff6b9d' },
  { key: 'commercial', label: 'Commercial Viability', weight: 5, color: '#f59e0b' },
  { key: 'reach', label: 'Reach / Clip / Share', weight: 3, color: '#38bdf8' }
];

const TRACK_A_DIMENSIONS = [
  { key: 'interconnected_systems', label: 'Interconnected Systems Depth', weight: 20, color: '#53f3c4' },
  { key: 'fun', label: 'Intrinsic Enjoyment', weight: 15, color: '#34d399' },
  { key: 'world_identity', label: 'World Identity & Immersion', weight: 15, color: '#b58cff' },
  { key: 'curiosity_exploration', label: 'Curiosity & Exploration', weight: 15, color: '#60a5fa' },
  { key: 'emotional_narrative', label: 'Emotional & Narrative', weight: 10, color: '#ff6b9d' },
  { key: 'learning', label: 'Learning Depth & Transfer', weight: 10, color: '#38bdf8' },
  { key: 'originality', label: 'Originality & Signature', weight: 10, color: '#ffd166' },
  { key: 'commercial', label: 'Commercial & Expansion', weight: 5, color: '#f59e0b' }
];

function getActiveDimensions() {
  const mode = String(state.snapshot?.mode || '');
  const rub = String(state.snapshot?.manifest?.rubric_version || '');
  return (mode.includes('universe') || rub.includes('universe')) ? TRACK_A_DIMENSIONS : TRACK_B_DIMENSIONS;
}

function getActiveGates() {
  const mode = String(state.snapshot?.mode || '');
  const rub = String(state.snapshot?.manifest?.rubric_version || '');
  return (mode.includes('universe') || rub.includes('universe'))
    ? ['GU1', 'GU2', 'GU3', 'GU4', 'GU5', 'GU6', 'GU7']
    : ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'];
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function asText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(' · ');
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([k, v]) => `${k}: ${asText(v)}`)
      .join(' | ');
  }
  return '';
}

function shortTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function studioDisplay(roleId) {
  if (state.blindMode) return 'Blind Studio [Hidden]';
  return STUDIO_LABELS[roleId] || roleId || 'Studio';
}

function getCandidateStatus(cid) {
  const snap = state.snapshot;
  if (!snap) return 'seed';
  const eligible = snap.ranking?.eligible || [];
  if (eligible.includes(cid)) return 'finalist';
  const rankedRow = (snap.ranking?.ranked || []).find(r => r.candidate_id === cid);
  if (rankedRow?.status === 'eligible') return 'finalist';
  if (rankedRow?.status === 'rejected' || rankedRow?.status === 'deferred') return 'rejected';
  const shortlisted = snap.shortlist?.selected_ids || [];
  if (shortlisted.includes(cid)) return 'shortlisted';
  if (snap.shortlist && !shortlisted.includes(cid)) return 'rejected';
  return 'seed';
}

function getCandidateScore(cid) {
  const row = (state.snapshot?.ranking?.ranked || []).find(r => r.candidate_id === cid);
  return row ? row.weighted_score : null;
}

function renderMarkdownSafe(md) {
  const lines = String(md || '').split(/\r?\n/);
  const out = [];
  let inList = false;
  let inTable = false;

  const closeBlocks = () => {
    if (inList) { out.push('</ul>'); inList = false; }
    if (inTable) { out.push('</tbody></table></div>'); inTable = false; }
  };

  const inline = text => esc(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      closeBlocks();
      continue;
    }

    if (trimmed === '---' || trimmed === '***') {
      closeBlocks();
      out.push('<hr style="border:0;border-top:1px solid var(--border);margin:14px 0;">');
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const cells = trimmed.slice(1, -1).split('|').map(c => c.trim());
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
      if (!inTable) {
        closeBlocks();
        out.push('<div class="data-table-wrap"><table class="studio-table"><thead><tr>');
        out.push(cells.map(c => `<th>${inline(c)}</th>`).join(''));
        out.push('</tr></thead><tbody>');
        inTable = true;
      } else {
        out.push('<tr>' + cells.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>');
      }
      continue;
    }

    if (trimmed.startsWith('### ')) {
      closeBlocks();
      out.push(`<h3>${inline(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      closeBlocks();
      out.push(`<h2>${inline(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('# ')) {
      closeBlocks();
      out.push(`<h1>${inline(trimmed.slice(2))}</h1>`);
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (inTable) { out.push('</tbody></table></div>'); inTable = false; }
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${inline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
    } else {
      closeBlocks();
      out.push(`<p>${inline(trimmed)}</p>`);
    }
  }
  closeBlocks();
  return out.join('\n');
}

function renderTopAndKpis() {
  const snap = state.snapshot;
  if (!snap) return;

  document.getElementById('run-id-pill').textContent = `${snap.run_id} · ${snap.mode}`;
  document.getElementById('footer-commit').textContent = `Pinned commit: ${(snap.source_revision || 'unknown').slice(0, 12)}`;
  document.getElementById('last-updated').textContent = `Updated ${shortTime(snap.generated_at)}`;

  const s = snap.stats || {};
  document.getElementById('kpi-stages').textContent = `${s.completed_stages ?? 0}/${s.total_stages ?? 9}`;
  document.getElementById('kpi-mode').textContent = `${snap.mode || 'lean'} tournament`;
  document.getElementById('kpi-ideas').textContent = `${s.ideas_count ?? 0}/9`;
  document.getElementById('kpi-craft').textContent = `${s.shortlisted_count ?? 0} → ${s.craft_patches_count ?? 0}`;
  document.getElementById('kpi-craft-sub').textContent = `${s.syntheses_count ?? 0} rev-2 syntheses`;
  document.getElementById('kpi-reviews').textContent = String((s.stage2_reviews_count ?? 0) + (s.stage6_reviews_count ?? 0));
  document.getElementById('kpi-reviews-sub').textContent = `S2: ${s.stage2_reviews_count ?? 0} · S6: ${s.stage6_reviews_count ?? 0}`;
  document.getElementById('kpi-top-score').textContent = s.top_score !== null && s.top_score !== undefined
    ? `${Number(s.top_score).toFixed(1)}`
    : '—';
  document.getElementById('kpi-disagreements').textContent = snap.ranking
    ? `${s.disagreement_count ?? 0} splits (>=2pt)`
    : 'Awaiting Stage 7';
  document.getElementById('kpi-dossiers').textContent = String(s.dossiers_count ?? 0);
}

function renderStageRail() {
  const rail = document.getElementById('stage-rail');
  const stages = state.snapshot?.stages || [];
  rail.innerHTML = stages.map(st => {
    const isActive = state.activeStage === st.id;
    return `
      <li>
        <button type="button" class="stage-node ${esc(st.status)} ${isActive ? 'active' : ''}" data-stage-id="${st.id}">
          <span class="stage-top">
            <span>S${st.id}</span>
            <span class="stage-badge ${esc(st.status)}">${esc(st.status)}</span>
          </span>
          <span class="stage-name">${esc(st.name)}</span>
          <span class="stage-count">${st.count}/${st.expected}</span>
        </button>
      </li>
    `;
  }).join('');

  rail.querySelectorAll('.stage-node').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeStage = Number(btn.dataset.stageId);
      state.activeView = 'stage';
      syncViewTabs();
      renderStageRail();
      renderSummaries();
      renderWorkspace();
    });
  });
}

function renderSummaries() {
  const snap = state.snapshot;
  const container = document.getElementById('ai-summaries-body');
  const badge = document.getElementById('summary-stage-badge');
  if (!snap) return;

  const currentStage = (snap.stages || []).find(s => s.id === state.activeStage);
  badge.textContent = currentStage ? `Stage ${currentStage.id}: ${currentStage.name}` : 'Overview';

  const sums = snap.summaries || {};
  const blocks = [];

  if (sums.executive) {
    blocks.push(`
      <div class="summary-block">
        <h3>Executive AI Synthesis</h3>
        <p>${esc(sums.executive.headline || sums.executive)}</p>
        ${Array.isArray(sums.executive.highlights) ? `<ul class="summary-bullets">${sums.executive.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      </div>
    `);
  }

  const stageKey = `stage_${state.activeStage}`;
  if (sums[stageKey]) {
    const stSum = sums[stageKey];
    blocks.push(`
      <div class="summary-block">
        <h3>Stage ${state.activeStage} AI Takeaway</h3>
        <p>${esc(stSum.summary || stSum)}</p>
        ${Array.isArray(stSum.bullets) ? `<ul class="summary-bullets">${stSum.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
      </div>
    `);
  }

  // Always show live auto-computed summary if custom summaries haven't arrived yet
  if (blocks.length === 0) {
    const ideas = snap.ideas || [];
    const concepts = ideas.map(i => `${i.payload?.title}: ${asText(i.payload?.learning_objective).slice(0, 90)}`);
    blocks.push(`
      <div class="summary-block">
        <h3>Live Telemetry Summary</h3>
        <p>${ideas.length} independent creative studios have submitted distinct scientific/computational game seeds across physics, distributed systems, signal processing, ecology, and urban infrastructure.</p>
        <ul class="summary-bullets">
          ${concepts.slice(0, 5).map(c => `<li>${esc(c)}${c.length >= 90 ? '…' : ''}</li>`).join('')}
        </ul>
      </div>
    `);
  }

  if (sums.cultural_comparison) {
    blocks.push(`
      <div class="summary-block">
        <h3>Cross-Cultural Lens (Deccan vs. Pacific Atlantic)</h3>
        <p>${esc(sums.cultural_comparison)}</p>
      </div>
    `);
  }

  container.innerHTML = blocks.join('');
}

function renderAnalytics() {
  const snap = state.snapshot;
  const el = document.getElementById('analytics-body');
  if (!snap) return;

  if (state.activeAnalytics === 'funnel') {
    const s = snap.stats || {};
    const rows = [
      { label: 'Studio Seeds', val: s.ideas_count || 0, max: 9, color: 'linear-gradient(90deg,#53f3c4,#60a5fa)' },
      { label: 'Blind Screens (S2)', val: s.stage2_reviews_count || 0, max: 27, color: 'linear-gradient(90deg,#ffd166,#ff6b9d)' },
      { label: 'Shortlisted', val: s.shortlisted_count || 0, max: 9, color: 'linear-gradient(90deg,#ffd166,#53f3c4)' },
      { label: 'Craft Patches (S4)', val: s.craft_patches_count || 0, max: 9, color: 'linear-gradient(90deg,#b58cff,#60a5fa)' },
      { label: 'Panel Reviews (S6)', val: s.stage6_reviews_count || 0, max: 33, color: 'linear-gradient(90deg,#ff6b9d,#b58cff)' },
      { label: 'Final Dossiers', val: s.dossiers_count || 0, max: 3, color: 'linear-gradient(90deg,#53f3c4,#34d399)' }
    ];

    let scoresHtml = '';
    if (snap.ranking?.ranked?.length) {
      scoresHtml = `
        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">
          <div style="font-family:var(--font-mono);font-size:0.72rem;color:var(--text-dim);margin-bottom:8px;text-transform:uppercase;">Weighted Rubric Scores (/100)</div>
          <div class="funnel-chart">
            ${snap.ranking.ranked.map(r => {
              const idea = (snap.ideas || []).find(i => i.candidate_id === r.candidate_id);
              const pct = Math.min(100, Math.max(0, Number(r.weighted_score || 0)));
              return `
                <div class="funnel-row">
                  <span>${esc(idea?.payload?.title || r.candidate_id)}</span>
                  <div class="funnel-bar-track"><div class="funnel-bar-fill" style="width:${pct}%;background:linear-gradient(90deg,#53f3c4,#b58cff)"></div></div>
                  <span class="funnel-num">${pct.toFixed(1)}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    el.innerHTML = `
      <div class="funnel-chart">
        ${rows.map(r => {
          const pct = r.max ? Math.min(100, Math.round((r.val / r.max) * 100)) : 0;
          return `
            <div class="funnel-row">
              <span>${esc(r.label)}</span>
              <div class="funnel-bar-track"><div class="funnel-bar-fill" style="width:${pct}%;background:${r.color}"></div></div>
              <span class="funnel-num">${r.val}/${r.max}</span>
            </div>
          `;
        }).join('')}
      </div>
      ${scoresHtml}
    `;
    return;
  }

  if (state.activeAnalytics === 'gates') {
    const ranked = snap.ranking?.ranked || [];
    if (!ranked.length) {
      el.innerHTML = `<div class="empty-box">Critical Gate Matrix (G1–G6) populates once Stage 6 blind reviews and Stage 7 deterministic gate checks finish.</div>`;
      return;
    }
    const gates = getActiveGates();
    el.innerHTML = `
      <div class="data-table-wrap">
        <table class="studio-table">
          <thead>
            <tr>
              <th>Candidate</th>
              ${gates.map(g => `<th>${g}</th>`).join('')}
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            ${ranked.map(r => {
              const idea = (snap.ideas || []).find(i => i.candidate_id === r.candidate_id);
              return `
                <tr>
                  <td><strong>${esc(idea?.payload?.title || r.candidate_id)}</strong></td>
                  ${gates.map(g => {
                    const st = r.gates?.[g] || 'unknown';
                    const cls = st === 'pass' ? 'gate-pass' : st === 'fail' ? 'gate-fail' : 'gate-unknown';
                    return `<td><span class="gate-pill ${cls}">${esc(st)}</span></td>`;
                  }).join('')}
                  <td class="score-badge">${Number(r.weighted_score || 0).toFixed(1)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    return;
  }

  // Live Feed
  const feed = snap.activity_feed || [];
  if (!feed.length) {
    el.innerHTML = `<div class="empty-box">Waiting for live agent artifacts...</div>`;
    return;
  }
  el.innerHTML = `
    <ul class="feed-list">
      ${feed.slice(0, 20).map(item => `
        <li class="feed-item">
          <div class="feed-item-head">
            <span>Stage ${esc(item.stage)} · ${esc(state.blindMode && item.stage === 1 ? 'hidden-studio' : item.substage)}</span>
            <span>${esc(shortTime(item.ts))}</span>
          </div>
          <strong>${esc(item.label)}</strong>
          ${item.detail ? `<span class="feed-detail">${esc(String(item.detail).slice(0, 115))}</span>` : ''}
        </li>
      `).join('')}
    </ul>
  `;
}

function renderIdeaGallery() {
  const snap = state.snapshot;
  const ideas = snap?.ideas || [];
  const q = state.searchQuery.trim().toLowerCase();

  const filtered = ideas.filter(idea => {
    const status = getCandidateStatus(idea.candidate_id);
    if (state.filterStatus === 'shortlisted' && status !== 'shortlisted' && status !== 'finalist') return false;
    if (state.filterStatus === 'finalist' && status !== 'finalist') return false;
    if (state.filterStatus === 'rejected' && status !== 'rejected') return false;
    if (q) {
      const hay = JSON.stringify(idea.payload || {}).toLowerCase();
      if (!hay.includes(q) && !idea.candidate_id.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    return `<div class="empty-box">No ideas match this filter yet. Try switching filters or wait for the next pipeline stage.</div>`;
  }

  return `
    <div class="idea-grid">
      ${filtered.map(idea => {
        const p = idea.payload || {};
        const status = getCandidateStatus(idea.candidate_id);
        const score = getCandidateScore(idea.candidate_id);
        const statusTag = status === 'finalist'
          ? '<span class="tag tag-mint">Finalist</span>'
          : status === 'shortlisted'
            ? '<span class="tag tag-yellow">Shortlisted</span>'
            : status === 'rejected'
              ? '<span class="tag tag-danger">Rejected / Deferred</span>'
              : '<span class="tag tag-purple">Stage 1 Seed</span>';

        const verbs = (p.core_verbs || []).slice(0, 3).map(v => {
          const clean = String(v).split('(')[0].trim();
          return `<span class="tag">${esc(clean.slice(0, 24))}</span>`;
        }).join('');

        const s2Count = (snap.stage2_reviews || []).filter(r => (r.candidate_id || r.payload?.candidate_id) === idea.candidate_id).length;
        const s4Count = (snap.craft_patches || []).filter(x => (x.candidate_id || x.payload?.candidate_id) === idea.candidate_id).length;
        const s6Count = (snap.stage6_reviews || []).filter(r => (r.candidate_id || r.payload?.candidate_id) === idea.candidate_id).length;

        return `
          <button type="button" class="idea-card is-${esc(status)}" data-open-candidate="${esc(idea.candidate_id)}">
            <div class="idea-card-head">
              <span class="idea-id">${esc(idea.candidate_id)} · ${esc(studioDisplay(idea.role_id))}</span>
              ${statusTag}
            </div>
            <h3 class="idea-title">${esc(p.title || idea.candidate_id)}</h3>
            <p class="idea-pitch">${esc(p.one_sentence_pitch || '')}</p>
            <div class="idea-callout">
              <strong>Signature Mechanic</strong>
              ${esc(asText(p.signature_mechanic).slice(0, 155))}${asText(p.signature_mechanic).length > 155 ? '…' : ''}
            </div>
            <div class="tag-row">${verbs}</div>
            <div class="idea-footer">
              <span>S2:${s2Count} · Craft:${s4Count} · Panel:${s6Count}</span>
              <span class="score-badge">${score !== null ? `${Number(score).toFixed(1)}/100` : 'Inspect →'}</span>
            </div>
          </button>
        `;
      }).join('')}
    </div>
  `;
}

function renderStageExplorer() {
  const snap = state.snapshot;
  const st = state.activeStage;

  if (st === 0) {
    return `<div class="dossier-prose">${renderMarkdownSafe(snap.brief_md || 'Brief loading...')}</div>`;
  }

  if (st === 1) {
    return renderIdeaGallery();
  }

  if (st === 2) {
    const reviews = snap.stage2_reviews || [];
    if (!reviews.length) {
      return `<div class="empty-box">Stage 2 Blind Critics (Fun Critic + Contrarian Critic) are queued or running...</div>`;
    }
    return `
      <div class="stage-cards-grid">
        ${reviews.map(r => {
          const p = r.payload || {};
          const cid = r.candidate_id || p.candidate_id;
          const idea = (snap.ideas || []).find(i => i.candidate_id === cid);
          const dec = p.decision || 'reviewed';
          const decCls = dec === 'advance' ? 'tag-mint' : dec === 'reject' ? 'tag-danger' : 'tag-yellow';
          return `
            <article class="detail-card">
              <div class="idea-card-head" style="margin-bottom:8px;">
                <span class="tag tag-purple">${esc(r.role_id || p.reviewer_id)}</span>
                <span class="tag ${decCls}">${esc(dec)}</span>
              </div>
              <h3>${esc(cid)} — ${esc(idea?.payload?.title || '')}</h3>
              <p><strong>Scores:</strong> ${esc(asText(p.dimension_scores))}</p>
              <p><strong>Strongest Case:</strong> ${esc(p.strongest_case || '')}</p>
              <p><strong>Strongest Objection:</strong> ${esc(p.strongest_objection || '')}</p>
              <p><strong>Falsifier:</strong> ${esc(p.falsifier || '')}</p>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  if (st === 3) {
    const sl = snap.shortlist;
    if (!sl) return `<div class="empty-box">Stage 3 Shortlist will lock immediately after Stage 2 blind critics finish.</div>`;
    return `
      <div class="detail-card" style="margin-bottom:14px;">
        <h3>Shortlist Selection Rationale (Top 3 Survivors)</h3>
        <p>${esc(sl.rationale || '')}</p>
        <div class="tag-row" style="margin-top:8px;">
          ${(sl.selected_ids || []).map(id => `<span class="tag tag-mint">${esc(id)}</span>`).join('')}
        </div>
      </div>
      ${Array.isArray(sl.clusters) ? `
        <div class="stage-cards-grid">
          ${sl.clusters.map(c => `
            <article class="detail-card">
              <h3>Cluster: ${esc(c.name || c.family)}</h3>
              <p><strong>Core Action / Consequence:</strong> ${esc(c.core_mechanic || c.summary || '')}</p>
              <p><strong>Candidates:</strong> ${esc((c.candidate_ids || []).join(', '))}</p>
            </article>
          `).join('')}
        </div>
      ` : ''}
    `;
  }

  if (st === 4) {
    const patches = snap.craft_patches || [];
    if (!patches.length) return `<div class="empty-box">Stage 4 Craft &amp; Engineering Specialist Patches (3 grouped teams × 3 survivors = 9 patches) will appear here live.</div>`;
    return `
      <div class="stage-cards-grid">
        ${patches.map(pt => {
          const p = pt.payload || {};
          const cid = pt.candidate_id || p.candidate_id;
          const idea = (snap.ideas || []).find(i => i.candidate_id === cid);
          return `
            <article class="detail-card">
              <div class="idea-card-head" style="margin-bottom:6px;">
                <span class="tag tag-yellow">${esc(p.discipline || pt.role_id)}</span>
                <span class="tag">${esc(p.effort_range_hours || 'est. n/a')}</span>
              </div>
              <h3>${esc(cid)} · ${esc(idea?.payload?.title || '')}</h3>
              <p><strong>Additions:</strong> ${esc(asText(p.additions).slice(0, 260))}</p>
              <p><strong>Removals / Cuts:</strong> ${esc(asText(p.removals).slice(0, 180))}</p>
              <p><strong>Key Risk:</strong> ${esc(asText(p.risk).slice(0, 160))}</p>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  if (st === 5) {
    const syns = snap.syntheses || [];
    if (!syns.length) return `<div class="empty-box">Stage 5 Creative Synthesis (Revision 2 specs with scope cuts &amp; dependency graphs) will appear here.</div>`;
    return `
      <div class="stage-cards-grid">
        ${syns.map(s => {
          const p = s.payload || {};
          return `
            <article class="detail-card">
              <div class="idea-card-head" style="margin-bottom:6px;">
                <span class="tag tag-mint">${esc(s.candidate_id)} · rev ${esc(s.revision || 2)}</span>
                <span class="tag">${(p.accepted_patch_ids || []).length} patches merged</span>
              </div>
              <h3>${esc(p.title || s.candidate_id)}</h3>
              <p><strong>Explicit Scope Cut:</strong> ${esc(asText(p.explicit_scope_cut).slice(0, 240))}</p>
              <p><strong>Conflict Resolutions:</strong> ${esc(asText(p.conflict_resolutions).slice(0, 220))}</p>
              <p><strong>Simulation Invariants:</strong> ${esc(asText(p.expected_simulation_invariants).slice(0, 220))}</p>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  if (st === 6) {
    const revs = snap.stage6_reviews || [];
    if (!revs.length) return `<div class="empty-box">Stage 6 Independent Blind Panel (Fun, Playtester, Learning, Sim-Truth, QA, Contrarian, Novelty Scout with live web search, Commercial, Engagement &amp; Reach) will stream here.</div>`;
    return `
      <div class="stage-cards-grid">
        ${revs.map(r => {
          const p = r.payload || {};
          const cid = r.candidate_id || p.candidate_id;
          const idea = (snap.ideas || []).find(i => i.candidate_id === cid);
          return `
            <article class="detail-card">
              <div class="idea-card-head" style="margin-bottom:6px;">
                <span class="tag tag-pink">${esc(r.role_id || p.reviewer_id)}</span>
                <span class="tag tag-purple">${esc(p.decision || 'scored')} · ${esc(p.confidence || '')}</span>
              </div>
              <h3>${esc(cid)} — ${esc(idea?.payload?.title || '')}</h3>
              <p><strong>Scores:</strong> ${esc(asText(p.dimension_scores))}</p>
              <p><strong>Strongest Objection:</strong> ${esc(p.strongest_objection || '')}</p>
              <p><strong>Falsifier:</strong> ${esc(p.falsifier || '')}</p>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  if (st === 7) {
    return renderRubricMatrix();
  }

  if (st === 8) {
    return renderDossiersView();
  }

  return `<div class="empty-box">Select a stage to inspect.</div>`;
}

function renderRubricMatrix() {
  const snap = state.snapshot;
  const ranked = snap?.ranking?.ranked || [];
  if (!ranked.length) {
    return `<div class="empty-box">Rubric comparison matrix populates once Stage 6 blind evaluations and Stage 7 deterministic scoring complete.</div>`;
  }

  const disagreements = snap.ranking?.disagreements || [];

  return `
    <div class="data-table-wrap">
      <table class="studio-table">
        <thead>
          <tr>
            <th>Dimension (Weight)</th>
            ${ranked.map(r => {
              const idea = (snap.ideas || []).find(i => i.candidate_id === r.candidate_id);
              return `<th>${esc(r.candidate_id)}<br>${esc(idea?.payload?.title || '')}</th>`;
            }).join('')}
          </tr>
        </thead>
        <tbody>
          ${getActiveDimensions().map(d => `
            <tr>
              <td><strong>${esc(d.label)}</strong> <span class="tag">${d.weight}%</span></td>
              ${ranked.map(r => {
                const dim = r.dimensions?.[d.key];
                const raw = dim?.raw ? dim.raw.join(', ') : '—';
                const med = dim?.median !== undefined && dim?.median !== null ? `${dim.median}/5` : 'null';
                const split = dim?.spread >= 2 ? ' <span class="tag tag-pink">split</span>' : '';
                return `<td><strong>${esc(med)}</strong>${split}<br><span style="color:var(--text-dim);font-size:0.75rem;">raw: [${esc(raw)}]</span></td>`;
              }).join('')}
            </tr>
          `).join('')}
          <tr>
            <td><strong>Weighted Total (/100)</strong></td>
            ${ranked.map(r => `<td class="score-badge">${Number(r.weighted_score || 0).toFixed(1)} · <span class="tag tag-mint">${esc(r.status)}</span></td>`).join('')}
          </tr>
        </tbody>
      </table>
    </div>
    ${disagreements.length ? `
      <div class="detail-card" style="margin-top:14px;">
        <h3>Preserved Reviewer Disagreements (&gt;= 2 pt spread)</h3>
        <ul>
          ${disagreements.map(d => `<li><strong>${esc(d.candidate_id)} · ${esc(d.dimension)}:</strong> ${esc(d.summary || asText(d))}</li>`).join('')}
        </ul>
      </div>
    ` : ''}
  `;
}

function renderDossiersView() {
  const dossiers = state.snapshot?.final_dossiers || [];
  if (!dossiers.length) {
    return `<div class="empty-box">Final Concept Dossiers (Stage 8) will appear here once Stage 7 gates and ranking lock, ready for Human Creative Director approval.</div>`;
  }
  const activeSlug = state.selectedDossierSlug && dossiers.some(d => d.slug === state.selectedDossierSlug)
    ? state.selectedDossierSlug
    : dossiers[0].slug;
  const active = dossiers.find(d => d.slug === activeSlug) || dossiers[0];

  return `
    <div class="dossier-grid">
      <nav class="dossier-nav" aria-label="Final dossiers">
        ${dossiers.map(d => `
          <button type="button" class="dossier-btn ${d.slug === active.slug ? 'active' : ''}" data-dossier-slug="${esc(d.slug)}">
            <strong>${esc(d.slug)}</strong>
            <div style="font-size:0.74rem;color:var(--text-soft);margin-top:3px;">${esc(d.file)}</div>
          </button>
        `).join('')}
      </nav>
      <article class="dossier-prose">
        ${renderMarkdownSafe(active.content)}
      </article>
    </div>
  `;
}

function renderLedgerView() {
  const snap = state.snapshot;
  const sl = snap?.shortlist;
  const rejected = sl?.rejected || [];
  const cultural = sl?.cultural_comparison || snap?.summaries?.cultural_comparison;

  return `
    ${cultural ? `
      <div class="detail-card" style="margin-bottom:14px;">
        <h3>Cross-Cultural Studio Comparison (Deccan vs. Pacific Atlantic · Lean Mode)</h3>
        <p>${esc(asText(cultural))}</p>
      </div>
    ` : ''}
    ${rejected.length ? `
      <div class="data-table-wrap">
        <table class="studio-table">
          <thead>
            <tr>
              <th>Candidate</th>
              <th>Title</th>
              <th>Status</th>
              <th>Rejection / Deferral Rationale &amp; Salvageable Spark</th>
            </tr>
          </thead>
          <tbody>
            ${rejected.map(item => {
              const idea = (snap.ideas || []).find(i => i.candidate_id === item.candidate_id);
              return `
                <tr>
                  <td><code>${esc(item.candidate_id)}</code></td>
                  <td><strong>${esc(idea?.payload?.title || item.title || '')}</strong></td>
                  <td><span class="tag tag-danger">${esc(item.status || 'deferred')}</span></td>
                  <td>${esc(item.reason || '')}${item.salvageable ? `<br><strong>Salvage:</strong> ${esc(item.salvageable)}` : ''}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    ` : `<div class="empty-box">Rejection ledger &amp; cross-cultural comparison populate after Stage 2 blind critique and Stage 3 selection.</div>`}
  `;
}

function renderInlineMd(text) {
  return esc(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function renderLivePlanView() {
  const ps = state.planStream;
  if (!ps) {
    return `<div class="empty-box">Loading live plan stream... Start <code>node scripts/studio-server.mjs --plan-file &lt;plan.md&gt; --snapshot-interval 20</code> or wait for the 20s snapshot.</div>`;
  }

  const todos = ps.todos || [];
  const doneCount = todos.filter(t => t.status === 'done').length;
  const activeCount = todos.filter(t => t.status === 'in_progress').length;
  const pct = todos.length ? Math.round((doneCount / todos.length) * 100) : 0;
  const snaps = [...(ps.snapshots || [])].reverse();
  const changed = ps.git?.changed_files || [];
  const streamModeLabel = state.planLiveMode
    ? 'LIVE SSE + 20s SNAPSHOTS'
    : `STATIC AUTO-POLL (${ps.snapshot_interval_sec || 20}s)`;

  return `
    <div class="plan-hero">
      <div>
        <div class="plan-meta-pills" style="margin-bottom:6px;">
          <span class="tag tag-mint">${esc(streamModeLabel)}</span>
          <span class="tag tag-yellow">Snapshot #${esc(snaps[0]?.seq || 0)} · ${esc(shortTime(ps.generated_at))}</span>
          <span class="tag tag-purple">${esc(ps.git?.branch || 'branch')} @ ${esc(ps.git?.head || 'HEAD')}</span>
          <span class="tag">Hash: ${esc(ps.plan_hash || '—')}</span>
        </div>
        <h3>${esc(ps.plan_title || 'Live Implementation Plan')}</h3>
        <div class="muted" style="font-size:0.8rem;">${esc(ps.live_note || 'Streaming live plan & build milestones every 20 seconds.')}</div>
      </div>
      <div class="factory-actions">
        <button type="button" class="btn-ghost" id="btn-refresh-plan">↻ Pull Snapshot Now</button>
      </div>
    </div>

    <div class="plan-split">
      <article class="dossier-prose" style="max-height:76vh;">
        ${renderMarkdownSafe(ps.plan_markdown || 'No plan markdown loaded yet.')}
      </article>

      <div style="display:flex;flex-direction:column;gap:14px;">
        <section class="detail-card">
          <h3>Live Execution Todos (${doneCount}/${todos.length} Done · ${activeCount} Active)</h3>
          <div class="todo-progress-track">
            <div class="todo-progress-fill" style="width:${pct}%;"></div>
          </div>
          <div class="todo-list">
            ${todos.length ? todos.map(t => {
              const cls = t.status === 'done' ? 'tag-mint' : t.status === 'in_progress' ? 'tag-yellow' : 'tag';
              return `
                <div class="todo-item is-${esc(t.status)}">
                  <div class="todo-item-head">
                    <strong><code>${esc(t.id)}</code></strong>
                    <span class="tag ${cls}">${esc(t.status)}</span>
                  </div>
                  <div style="font-size:0.78rem;color:var(--text-soft);">${renderInlineMd(t.description || t.title)}</div>
                </div>
              `;
            }).join('') : '<div class="muted" style="font-size:0.8rem;">No numbered todos detected in plan yet.</div>'}
          </div>
        </section>

        <section class="detail-card">
          <h3>Working Tree Files (${changed.length})</h3>
          ${changed.length ? `
            <div class="tag-row">
              ${changed.map(f => `<span class="tag tag-purple">${esc(f.code)} ${esc(f.path)}</span>`).join('')}
            </div>
          ` : '<div class="muted" style="font-size:0.78rem;">Working tree clean — all milestones committed.</div>'}
        </section>

        <section class="detail-card">
          <h3>Latest 20-second snapshots</h3>
          <button class="btn-ghost" type="button" id="open-history">Explore 6 days of snapshots &amp; production pushes →</button>
          <ul class="snap-timeline">
            ${snaps.map((s, idx) => `
              <li class="snap-row ${idx === 0 ? 'latest' : ''}">
                <div class="snap-row-top">
                  <span>Snap #${esc(s.seq)} · ${esc(s.reason || '20s-snapshot')}</span>
                  <span>${esc(shortTime(s.captured_at))}</span>
                </div>
                <div style="color:var(--text-soft);">${esc(s.note || '')}</div>
                <div style="font-family:var(--font-mono);font-size:0.69rem;color:var(--text-dim);margin-top:3px;">
                  hash ${esc(s.plan_hash)} · ${esc(s.plan_chars)} chars · ${esc(s.changed_files_count)} modified
                </div>
              </li>
            `).join('')}
          </ul>
        </section>
      </div>
    </div>
  `;
}

function findFactoryNode(nodeId) {
  for (const layer of FACTORY_LAYERS) {
    const found = layer.nodes.find(n => n.id === nodeId);
    if (found) return { layer: layer.layer, node: found };
  }
  return null;
}

function invalidateStaleAutoWire(f = state.factory) {
  if (f.lastAutoWire && !doesAutoWireMatchActiveGraph(f.lastAutoWire, f.activeIds)) {
    f.lastAutoWire = null;
  }
}

function purchaseOrToggleFactoryNode(nodeId) {
  const found = findFactoryNode(nodeId);
  if (!found) return;
  const f = state.factory;
  const { node } = found;

  // Non-biddable Super-Admin Gate for Sentinel Monitor!
  if (node.adminOnly && !state.sentinel.unlocked) {
    state.sentinel.blockedBids++;
    logSentinelAudit('BID_REJECTED_403', `Blocked non-admin bid on ${node.name} in Node Factory (Super-Admin privilege required).`);
    f.receipts.unshift({
      txId: `deny_403_${String(f.receipts.length + 1).padStart(4, '0')}`,
      at: new Date().toISOString(),
      nodeId,
      nodeName: `${node.name} [NON-BIDDABLE ADMIN AGENT]`,
      rail: f.rail,
      displayCost: 'BLOCKED',
      protocol: 'Super-Admin RBAC Guard',
      status: '403 FORBIDDEN_SUPER_ADMIN_ONLY'
    });
    renderWorkspace();
    return;
  }

  if (f.ownedIds.has(nodeId)) {
    if (f.activeIds.has(nodeId)) f.activeIds.delete(nodeId);
    else f.activeIds.add(nodeId);
    invalidateStaleAutoWire(f);
    renderWorkspace();
    return;
  }

  // Sandbox faucet auto-refill if wallet runs low (strictly tracked in totalMinted)
  if (f.walletTokens < node.cost) {
    const refill = 150;
    f.walletTokens += refill;
    f.totalMinted += refill;
  }

  f.walletTokens = Number((f.walletTokens - node.cost).toFixed(2));
  f.spentTokens = Number((f.spentTokens + node.cost).toFixed(2));
  f.ownedIds.add(nodeId);
  f.activeIds.add(nodeId);
  invalidateStaleAutoWire(f);

  const rail = FACTORY_RAILS[f.rail] || FACTORY_RAILS.STUDIO;
  f.receipts.unshift({
    txId: `dag_${f.rail.toLowerCase()}_${String(f.receipts.length + 1).padStart(4, '0')}`,
    at: new Date().toISOString(),
    nodeId,
    nodeName: node.name,
    rail: rail.id,
    displayCost: formatFactoryPrice(rail.id, node.cost),
    protocol: rail.protocol,
    status: rail.id === 'CRYPTO' ? '402->200 OK' : '200 SETTLED'
  });
  if (f.receipts.length > 20) f.receipts.pop();
  renderWorkspace();
}

function executeCustomFactoryGraph() {
  const f = state.factory;
  invalidateStaleAutoWire(f);
  const byLayer = l => FACTORY_LAYERS[l - 1].nodes.filter(n => f.activeIds.has(n.id));
  const l1 = byLayer(1);
  const l2 = byLayer(2);
  const l3 = byLayer(3);
  const l4 = byLayer(4);

  const primaryStory = f.lastAutoWire?.prompt
    ? f.lastAutoWire.prompt.replace(/[.?!]+$/, '').slice(0, 56)
    : (l1[0]?.name.replace(' Storyboarder', '') || 'Untitled Crucible World');
  const hasUe5 = f.activeIds.has('ren-ue5-cesium');
  const hasStock = f.activeIds.has('sim-stock');
  const hasCommissions = f.activeIds.has('st-commissions');
  const hasG7 = f.activeIds.has('cr-g7');

  f.runCount++;
  const runCost = Number([...f.activeIds].reduce((acc, id) => acc + (findFactoryNode(id)?.node.cost || 0) * 0.15, 0).toFixed(2));

  f.lastBlueprint = {
    schema: 'sev1.crucible-dag-run.v1',
    run_number: f.runCount,
    executed_at: new Date().toISOString(),
    source_prompt: f.lastAutoWire?.prompt || null,
    world_title: `${primaryStory}${hasStock ? ' · Market Crucible' : ' · Live Simulation'}`,
    target_renderer: hasUe5
      ? 'Tier 2 High-End RTX PC — Unreal Engine 5.5 (Nanite/Lumen/Chaos Physics) + Cesium for Unreal (Google Photorealistic 3D Tiles) via WebSocket'
      : 'Tier 1 Zero-Install Web — Three.js 4K HDR Jewel-Box WebGL2 Showcase on nishad.ai',
    payment_rail: FACTORY_RAILS[f.rail].label,
    estimated_run_cost: formatFactoryPrice(f.rail, runCost),
    layers: {
      L1_storyboards: l1.map(n => n.name),
      L2_sim_and_renderers: l2.map(n => n.name),
      L3_storylines_and_psychology: l3.map(n => n.name),
      L4_critics_and_gates: l4.map(n => n.name)
    },
    orchestrated_skills: f.lastAutoWire?.skills || [],
    orchestrated_specialists: f.lastAutoWire?.specialistIds || [],
    emergent_loop: hasCommissions
      ? 'Autonomous agents hire & pay each other across USD/INR-UPI/USDC-x402/Tokens to play storylines, math, CS & economic puzzles to earn meaning, reputation collateral & capital.'
      : 'Standard player-directed loop (purchase L3 Agent-to-Agent Paid Storylines node to unlock autonomous peer commissions!).',
    gate_verdict: (l1.length && l2.length && hasG7)
      ? 'PASS (G7 Multi-Rail Conservation + Determinism Verified · Ready for Sandbox Execution)'
      : 'WARN (Wire at least 1 L1 Storyboard, 1 L2 Engine, and the L4 G7 Economy Gate for full production certification)',
    node_ids: [...f.activeIds]
  };
  renderWorkspace();
}

function autoWireFactoryFromPrompt(rawPrompt) {
  const prompt = String(rawPrompt || '').trim();
  if (!prompt) return;
  const f = state.factory;
  const compiled = compilePromptToFactoryGraph(
    prompt,
    FACTORY_LAYERS,
    state.agentsHub.catalog,
    state.agentsHub.skills,
    { sentinelUnlocked: state.sentinel.unlocked, criticGate: state.agentsHub.criticGate }
  );

  // Settle any newly required non-admin nodes cleanly through the sandbox wallet
  const rail = FACTORY_RAILS[f.rail] || FACTORY_RAILS.STUDIO;
  for (const nodeId of compiled.nodeIds) {
    const found = findFactoryNode(nodeId);
    if (!found) continue;
    const { node } = found;
    if (node.adminOnly && !state.sentinel.unlocked) continue;
    if (!f.ownedIds.has(nodeId)) {
      if (f.walletTokens < node.cost) {
        const refill = 150;
        f.walletTokens += refill;
        f.totalMinted += refill;
      }
      f.walletTokens = Number((f.walletTokens - node.cost).toFixed(2));
      f.spentTokens = Number((f.spentTokens + node.cost).toFixed(2));
      f.ownedIds.add(nodeId);
      f.receipts.unshift({
        txId: `auto_${f.rail.toLowerCase()}_${String(f.receipts.length + 1).padStart(4, '0')}`,
        at: new Date().toISOString(),
        nodeId,
        nodeName: `${node.name} [Auto-Wired]`,
        rail: rail.id,
        displayCost: formatFactoryPrice(rail.id, node.cost),
        protocol: rail.protocol,
        status: rail.id === 'CRYPTO' ? '402->200 OK' : '200 SETTLED'
      });
      if (f.receipts.length > 20) f.receipts.pop();
    }
  }

  f.activeIds = new Set(compiled.nodeIds);
  f.lastAutoWire = compiled;
  f.promptDraft = prompt;
  executeCustomFactoryGraph();
}

function renderNodeFactoryView() {
  const f = state.factory;
  invalidateStaleAutoWire(f);
  const activeCount = f.activeIds.size;
  const activeNodes = [...f.activeIds].map(id => findFactoryNode(id)).filter(Boolean);
  const runComputeTokens = Number(activeNodes.reduce((sum, x) => sum + x.node.cost * 0.15, 0).toFixed(2));
  const bp = f.lastBlueprint;
  const aw = f.lastAutoWire;
  const autoWiredSet = new Set(aw?.nodeIds || []);

  return `
    <div class="factory-topbar">
      <div>
        <div class="plan-meta-pills" style="margin-bottom:5px;">
          <span class="tag tag-mint">SANDBOX SIMULATION · NO REAL CHARGES</span>
          <span class="tag tag-purple">4-Layer Composable AI Agent DAG</span>
        </div>
        <div class="factory-wallet-stats">
          <div class="f-stat">
            <span>Sandbox Wallet</span>
            <strong>${esc(formatFactoryPrice(f.rail, f.walletTokens))}</strong>
          </div>
          <div class="f-stat">
            <span>Active Nodes</span>
            <strong>${activeCount} / 14 wired</strong>
          </div>
          <div class="f-stat">
            <span>Graph Run Cost</span>
            <strong>${esc(formatFactoryPrice(f.rail, runComputeTokens))}</strong>
          </div>
          <div class="f-stat">
            <span>Total Settled</span>
            <strong>${esc(formatFactoryPrice(f.rail, f.spentTokens))}</strong>
          </div>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end;">
        <div class="pill-group" role="group" aria-label="Node Factory settlement payment rail">
          ${Object.values(FACTORY_RAILS).map(r => `
            <button type="button" class="filter-pill ${f.rail === r.id ? 'active' : ''}" data-factory-rail="${esc(r.id)}">${esc(r.label)}</button>
          `).join('')}
        </div>
        <div class="factory-actions">
          <button type="button" class="btn-primary-studio" id="btn-run-dag">▶ Execute Custom Graph</button>
          <button type="button" class="btn-ghost" id="btn-export-dag">⬇ Export DAG JSON</button>
          <button type="button" class="btn-ghost" id="btn-reset-dag">Reset Starter</button>
        </div>
      </div>
    </div>

    <section class="factory-prompt-bar" aria-label="Prompt-to-Graph Auto-Orchestrator">
      <div class="factory-prompt-head">
        <div class="plan-meta-pills">
          <span class="tag tag-mint">⚡ PROMPT-TO-GRAPH AUTO-WIRER</span>
          <span class="muted" style="font-size:0.78rem;">Describe a world, mechanic, or viral launch goal — lights up L1–L4 nodes &amp; catalog specialists automatically.</span>
        </div>
        <div class="factory-prompt-presets">
          <button type="button" class="starter-chip" data-factory-preset="Build a viral NYC subway and stock market simulation with autonomous agent commissions and TikTok trailer hooks">NYC Market + Viral</button>
          <button type="button" class="starter-chip" data-factory-preset="Design a Pune monsoon civic microgrid and UPI payment mystery with easy onboarding for casual players">Pune Monsoon + UPI</button>
          <button type="button" class="starter-chip" data-factory-preset="Target high-end RTX PC UE5 photorealistic world with live human cast dialogue and retention critique">RTX UE5 Photoreal</button>
        </div>
      </div>
      <form id="factory-prompt-form" class="factory-prompt-form">
        <input type="text" id="factory-prompt-input" class="search-input" style="flex:1;width:auto;" value="${esc(f.promptDraft)}" placeholder="Express what you want to build or orchestrate in plain English…" aria-label="Prompt to auto-wire Node Factory DAG">
        <button type="submit" class="btn-primary-studio" id="btn-factory-autowire">⚡ Auto-Wire &amp; Run DAG</button>
      </form>
      ${aw ? `
        <div class="factory-autowire-trace">
          <div class="factory-autowire-rationale">${esc(aw.rationale)}</div>
          <div class="plan-meta-pills">
            ${aw.skills.map(sid => `<span class="tag tag-yellow">🧩 skill:${esc(sid)}</span>`).join('')}
            ${aw.specialistIds.map(aid => `<button type="button" class="tag tag-purple trace-jump-chip" data-jump-agent="${esc(aid)}" title="Open ${esc(aid)} in Agent Hub">🤖 ${esc(aid)} →</button>`).join('')}
            ${aw.criticAgent ? `<span class="tag tag-pink">🛡️ critic:${esc(aw.criticAgent)}</span>` : ''}
          </div>
        </div>
      ` : ''}
    </section>

    <div class="dag-layers">
      ${FACTORY_LAYERS.map(col => `
        <section class="dag-col">
          <div class="dag-col-head">
            <h4>${esc(col.title)}</h4>
            <span class="tag">${esc(col.badge)}</span>
          </div>
          ${col.nodes.map(node => {
            const owned = f.ownedIds.has(node.id);
            const active = f.activeIds.has(node.id);
            const autoWired = active && autoWiredSet.has(node.id);
            const statusPill = node.adminOnly && !state.sentinel.unlocked
              ? '<span class="tag tag-danger">🔒 SUPER-ADMIN ONLY</span>'
              : autoWired
                ? '<span class="tag tag-mint">⚡ AUTO-WIRED</span>'
                : active
                  ? '<span class="tag tag-mint">WIRED ON</span>'
                  : owned
                    ? '<span class="tag tag-purple">OWNED · OFF</span>'
                    : `<span class="tag tag-yellow">BUY ${esc(formatFactoryPrice(f.rail, node.cost))}</span>`;
            return `
              <button type="button" class="node-card ${owned ? 'owned' : ''} ${active ? 'active' : ''} ${autoWired ? 'auto-wired' : ''}" data-factory-node="${esc(node.id)}">
                <div class="node-card-top">
                  <span style="color:var(--text-dim);">${esc(node.tag)}</span>
                  ${statusPill}
                </div>
                <div class="node-card-title">${esc(node.name)}</div>
                <div class="node-card-desc">${esc(node.desc)}</div>
              </button>
            `;
          }).join('')}
        </section>
      `).join('')}
    </div>

    <div class="factory-output-grid">
      <section class="detail-card">
        <h3>Synthesized Custom World Blueprint</h3>
        ${bp ? `
          <div class="plan-meta-pills" style="margin-bottom:8px;">
            <span class="tag tag-mint">Run #${esc(bp.run_number)}</span>
            <span class="tag tag-yellow">${esc(bp.estimated_run_cost)} / run</span>
            <span class="tag tag-purple">${esc(bp.payment_rail)}</span>
            ${bp.source_prompt ? '<span class="tag tag-mint">⚡ Prompt-Compiled</span>' : ''}
          </div>
          ${bp.source_prompt ? `<p><strong>Creative Prompt:</strong> "${esc(bp.source_prompt)}"</p>` : ''}
          <p><strong>Generated World:</strong> ${esc(bp.world_title)}</p>
          <p><strong>Graphics &amp; Physics Target:</strong> ${esc(bp.target_renderer)}</p>
          <p><strong>Storyboards (L1):</strong> ${esc(bp.layers.L1_storyboards.join(' + ') || 'None selected')}</p>
          <p><strong>Engines &amp; Sim (L2):</strong> ${esc(bp.layers.L2_sim_and_renderers.join(' + ') || 'None selected')}</p>
          <p><strong>Storylines &amp; Cast (L3):</strong> ${esc(bp.layers.L3_storylines_and_psychology.join(' + ') || 'None selected')}</p>
          <p><strong>Critics &amp; Gates (L4):</strong> ${esc(bp.layers.L4_critics_and_gates.join(' + ') || 'None selected')}</p>
          ${bp.orchestrated_specialists?.length ? `<p><strong>Matched Catalog Specialists:</strong> ${esc(bp.orchestrated_specialists.join(', '))}${bp.orchestrated_skills?.length ? ` · <strong>Skills:</strong> ${esc(bp.orchestrated_skills.join(', '))}` : ''}</p>` : ''}
          <p><strong>Emergent Agent Loop:</strong> ${esc(bp.emergent_loop)}</p>
          <p><strong>Gate Verdict:</strong> <strong>${esc(bp.gate_verdict)}</strong></p>
        ` : `
          <p>Describe your idea in the <strong>⚡ Prompt-to-Graph Auto-Wirer</strong> above, or click any agent node to wire Layers 1–4 manually and hit <strong>▶ Execute Custom Graph</strong>.</p>
        `}
      </section>

      <section class="detail-card">
        <h3>Multi-Rail Node Settlement Receipts (${f.receipts.length})</h3>
        ${f.receipts.length ? `
          <ul class="snap-timeline" style="max-height:260px;">
            ${f.receipts.map((r, idx) => `
              <li class="snap-row ${idx === 0 ? 'latest' : ''}">
                <div class="snap-row-top">
                  <span>${esc(r.txId)} · ${esc(r.status)}</span>
                  <span>${esc(r.displayCost)}</span>
                </div>
                <div style="color:var(--text);">Purchased <strong>${esc(r.nodeName)}</strong></div>
                <div style="font-family:var(--font-mono);font-size:0.68rem;color:var(--text-dim);">${esc(r.protocol)} · ${esc(shortTime(r.at))}</div>
              </li>
            `).join('')}
          </ul>
        ` : '<div class="muted" style="font-size:0.8rem;">Purchase any new agent node across Layers 1–4 to emit live idempotent sandbox receipts here.</div>'}
      </section>
    </div>
  `;
}

function syncCustomAgentsIntoFactory(agents) {
  for (const agent of agents) {
    if (agent.builtIn || !Number.isInteger(agent.factoryLayer)) continue;
    const layerObj = FACTORY_LAYERS[agent.factoryLayer - 1];
    if (!layerObj) continue;
    const nodeId = `custom-${agent.id}`;
    if (!layerObj.nodes.some(n => n.id === nodeId)) {
      layerObj.nodes.push({
        id: nodeId,
        name: agent.name,
        cost: Number(agent.factoryCost) || 18,
        tag: 'Custom Agent',
        desc: agent.lens || agent.mission || 'User-created Studio Agent'
      });
      state.factory.ownedIds.add(nodeId);
      state.factory.activeIds.add(nodeId);
      invalidateStaleAutoWire(state.factory);
    }
  }
}

function syncMergedAgentCatalog() {
  const hub = state.agentsHub;
  const byId = new Map();
  for (const a of hub.serverAgents) {
    if (isValidAgentEntry(a)) byId.set(a.id, a);
  }
  for (const a of hub.localCustomAgents) {
    if (!isValidAgentEntry(a)) continue;
    if (!byId.has(a.id) || !byId.get(a.id).builtIn) {
      byId.set(a.id, { ...a, builtIn: false });
    }
  }
  const order = { custom: 0, studios: 1, universe: 2, craft: 3, review: 4, coordination: 5 };
  hub.catalog = [...byId.values()].sort((a, b) => {
    const ca = a.builtIn ? (Object.hasOwn(order, a.category) ? order[a.category] : 9) : -1;
    const cb = b.builtIn ? (Object.hasOwn(order, b.category) ? order[b.category] : 9) : -1;
    if (ca !== cb) return ca - cb;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
  syncCustomAgentsIntoFactory(hub.catalog);
  if (hub.selectedId !== AUTO_AGENT_ID && !hub.catalog.some(a => a.id === hub.selectedId) && hub.catalog.length) {
    hub.selectedId = AUTO_AGENT_ID;
  }
}

function applySkillsCatalog(payload) {
  if (!payload || !Array.isArray(payload.skills)) return;
  state.agentsHub.skills = payload.skills.filter(s => s && typeof s === 'object' && typeof s.id === 'string' && s.id.trim());
}

function isAutoSelected() {
  return state.agentsHub.selectedId === AUTO_AGENT_ID;
}

function getSelectedAgent() {
  const hub = state.agentsHub;
  if (hub.selectedId === AUTO_AGENT_ID) return null;
  return hub.catalog.find(a => a.id === hub.selectedId) || hub.catalog[0] || null;
}

const AUTO_STARTER_PROMPTS = [
  'Create viral gameplay video ideas for FOGSPLIT across TikTok, Instagram Reels and Reddit',
  'Plan a new Pune world feature epic with GitHub issue tracking and retention critique',
  'Pitch a high-signal LinkedIn and Twitter/X demo for SEV-2 Triple Point (Pune, SF and NYC)'
];

function renderOrchestrationTraceHtml(orch, { isLatest = false, catalog = [], streaming = false } = {}) {
  if (!orch) return '';
  const plan = orch.plan;
  if (!plan) {
    return `
      <div class="orch-trace">
        <div class="orch-trace-head">
          <span class="tag tag-mint">⚡ AUTO ORCHESTRATOR</span>
          <span class="tag tag-yellow">Routing prompt across ${catalog.length} agents &amp; ${state.agentsHub.skills.length} skills…</span>
        </div>
      </div>
    `;
  }

  const routerBadge = plan.routerSource === 'llm'
    ? '🧠 Semantic LLM Router'
    : plan.routerSource === 'user-override'
      ? '🎛️ Custom Team Override'
      : '⚡ Local BM25 Router';

  const statusSymbol = status => status === 'done' ? '✓' : status === 'running' ? '◐' : status === 'error' ? '!' : '○';
  const roleLabel = role => role === 'critic' ? '1-Pass Critic' : role === 'synthesizer' ? 'Synthesizer' : 'Specialist';
  const stepMap = new Map((orch.steps || []).map(s => [s.stepId, s]));

  const currentSpecialists = (orch.overrideAgentIds ?? plan.specialistIds ?? []).slice(0, DEFAULT_MAX_SPECIALISTS);
  const currentSkills = orch.overrideSkillIds ?? plan.skills ?? [];
  const addableAgents = catalog.filter(a => !currentSpecialists.includes(a.id));
  const atSpecialistCap = currentSpecialists.length >= DEFAULT_MAX_SPECIALISTS;

  const wavesHtml = (plan.waves || []).map((wave, wIdx) => `
    <div class="orch-wave">
      <span class="orch-wave-label">Wave ${wIdx + 1}</span>
      <div class="orch-wave-nodes">
        ${wave.map(step => {
          const rec = stepMap.get(step.id) || { status: 'queued', agentName: step.agent };
          const roleCls = step.role === 'critic' ? 'tag-pink' : step.role === 'synthesizer' ? 'tag-mint' : 'tag-purple';
          return `
            <span class="orch-step-pill is-${esc(rec.status || 'queued')} ${roleCls}">
              <span class="orch-step-dot">${statusSymbol(rec.status)}</span>
              <strong>${esc(step.agent)}</strong>
              <span class="orch-role-mini">${esc(roleLabel(step.role))}</span>
            </span>
          `;
        }).join('')}
      </div>
    </div>
  `).join('');

  const detailSteps = (orch.steps || []).filter(s => s.text && s.role !== 'synthesizer');
  const detailsHtml = detailSteps.length ? `
    <div class="orch-details-list">
      ${detailSteps.map(s => `
        <details class="orch-detail-card ${s.role === 'critic' ? 'is-critic' : ''}" ${plan.mode === 'single' ? 'open' : ''}>
          <summary>
            <span><strong>${esc(s.agentName || s.agentId)}</strong> <code>${esc(s.agentId)}</code> · ${esc(roleLabel(s.role))}</span>
            <span class="orch-detail-provider">${esc(s.provider || s.status || '')}</span>
          </summary>
          <div class="orch-detail-body">${renderMarkdownSafe(s.text)}</div>
        </details>
      `).join('')}
    </div>
  ` : '';

  const overrideBarHtml = isLatest && !streaming ? `
    <div class="orch-override-bar">
      <div class="orch-override-chips">
        <span class="orch-override-label">Team:</span>
        ${currentSpecialists.map(aid => `
          <span class="orch-chip">
            ${esc(aid)}
            ${currentSpecialists.length > 1 ? `<button type="button" class="orch-chip-x" data-orch-remove-agent="${esc(aid)}" aria-label="Remove ${esc(aid)}">×</button>` : ''}
          </span>
        `).join('')}
        ${currentSkills.map(sid => `
          <span class="orch-chip is-skill">
            🧩 ${esc(sid)}
            <button type="button" class="orch-chip-x" data-orch-remove-skill="${esc(sid)}" aria-label="Remove skill ${esc(sid)}">×</button>
          </span>
        `).join('')}
      </div>
      <div class="orch-override-actions">
        <select class="agent-select orch-add-select" id="orch-add-agent-select" aria-label="Add specialist agent to orchestration" ${atSpecialistCap ? `disabled title="Max ${DEFAULT_MAX_SPECIALISTS} specialists — remove an existing specialist chip first"` : ''}>
          <option value="">${atSpecialistCap ? `Max ${DEFAULT_MAX_SPECIALISTS} specialists — remove one first` : '+ Add specialist…'}</option>
          ${addableAgents.map(a => `<option value="${esc(a.id)}">${esc(a.name)} [${esc(a.id)}]</option>`).join('')}
        </select>
        <button type="button" class="btn-ghost" id="btn-orch-rerun" style="padding:4px 10px;font-size:0.74rem;">↻ Re-run Plan</button>
      </div>
      ${atSpecialistCap ? `<div class="orch-cap-note" role="status">Max ${DEFAULT_MAX_SPECIALISTS} specialists reached — remove an existing specialist chip before adding another.</div>` : ''}
    </div>
  ` : '';

  return `
    <div class="orch-trace">
      <div class="orch-trace-head">
        <span class="tag tag-mint">${esc(routerBadge)}</span>
        <span class="tag tag-purple">${esc(String(plan.mode || 'single').toUpperCase())}</span>
        ${plan.criticAgent ? `<span class="tag tag-pink">🛡️ Critic: ${esc(plan.criticAgent)}</span>` : ''}
        ${plan.skills?.length ? plan.skills.map(sid => `<span class="tag tag-yellow">🧩 ${esc(sid)}</span>`).join('') : ''}
      </div>
      <div class="orch-rationale">${esc(plan.rationale || '')}${plan.routerFallbackReason ? ` <span class="muted">(fallback: ${esc(plan.routerFallbackReason)})</span>` : ''}</div>
      <div class="orch-waves">${wavesHtml}</div>
      ${overrideBarHtml}
      ${detailsHtml}
    </div>
  `;
}

function getActiveFactoryNodeNames() {
  return [...state.factory.activeIds]
    .map(id => findFactoryNode(id)?.node.name)
    .filter(Boolean);
}

function settleStoryCreativeAndBroadcastStockSignal(promptText) {
  const f = state.factory;
  const fee = f.storyFeeTokens || 12;
  if (f.walletTokens < fee) {
    const refill = 150;
    f.walletTokens += refill;
    f.totalMinted += refill;
  }
  f.walletTokens = Number((f.walletTokens - fee).toFixed(2));
  f.spentTokens = Number((f.spentTokens + fee).toFixed(2));

  // Clear previous signal highlights and compute deterministic stock-trade word-of-mouth signals
  const lower = String(promptText || '').toLowerCase();
  for (const s of Object.values(f.syndicateStocks)) {
    s.prev = s.price;
    s.signaled = false;
  }

  // Story Creative (SCRV) always appreciates on a commissioned storyline
  const scrv = f.syndicateStocks.SCRV;
  scrv.price = Number(Math.min(120, scrv.price * 1.045).toFixed(2));
  scrv.signaled = true;

  const trades = [];
  if (/surge|greed|heist|crash|market|short|bet|casino|money|stock|crypto|token/.test(lower)) {
    const vltr = f.syndicateStocks.VLTR;
    vltr.price = Number(Math.min(120, vltr.price * 1.062).toFixed(2));
    vltr.signaled = true;
    trades.push('BUY +6.2% VLTR (alerts Vulture Surge)');
  }
  if (/fair|trust|union|peace|community|ethics|karma|co-?op|steward|society/.test(lower)) {
    const stwd = f.syndicateStocks.STWD;
    stwd.price = Number(Math.min(120, stwd.price * 1.055).toFixed(2));
    stwd.signaled = true;
    trades.push('ACCUMULATE +5.5% STWD (alerts Steward)');
  }
  if (trades.length === 0) {
    const kstl = f.syndicateStocks.KSTL;
    const stwd = f.syndicateStocks.STWD;
    kstl.price = Number(Math.min(120, kstl.price * 1.048).toFixed(2));
    kstl.signaled = true;
    stwd.price = Number(Math.min(120, stwd.price * 1.028).toFixed(2));
    stwd.signaled = true;
    trades.push('BUY +4.8% KSTL (alerts Kestrel)', 'ACCUMULATE +2.8% STWD (alerts Steward)');
  }

  const rail = FACTORY_RAILS[f.rail] || FACTORY_RAILS.STUDIO;
  const displayFee = formatFactoryPrice(rail.id, fee);
  const receipt = {
    txId: `story_${f.rail.toLowerCase()}_${String(f.receipts.length + 1).padStart(4, '0')}`,
    at: new Date().toISOString(),
    nodeId: 'story-creative',
    nodeName: `Story Creative Fee -> ${trades.join(' & ')}`,
    rail: rail.id,
    displayCost: displayFee,
    protocol: rail.protocol,
    status: '200 SETTLED · WORD SPREAD'
  };
  f.receipts.unshift(receipt);
  if (f.receipts.length > 20) f.receipts.pop();

  const summary = `📣 Paid ${displayFee} fee to Story Creative (SCRV +4.5%) · Spread storyline word via stock trades: ${trades.join(' · ')}`;
  f.syndicateTape.unshift({ ts: Date.now(), summary, snippet: String(promptText).slice(0, 70) });
  if (f.syndicateTape.length > 10) f.syndicateTape.pop();
  return { receipt, summary, displayFee, trades };
}

function renderStorySyndicateStrip() {
  const f = state.factory;
  const feeStr = formatFactoryPrice(f.rail, f.storyFeeTokens || 12);
  const walletStr = formatFactoryPrice(f.rail, f.walletTokens);
  const latest = f.syndicateTape[0];
  return `
    <div class="syndicate-strip">
      <div class="syndicate-top">
        <div class="plan-meta-pills">
          <span class="tag tag-yellow">🎭 SPECIAL STORYLINE FEE: ${esc(feeStr)} / PROMPT</span>
          <span class="tag tag-mint">Wallet: ${esc(walletStr)}</span>
          <span class="tag tag-purple">Spreads Word via Peer Stock Trades</span>
        </div>
        <div class="pill-group" role="group" aria-label="Story Creative payment rail">
          ${Object.values(FACTORY_RAILS).map(r => `
            <button type="button" class="cat-pill ${f.rail === r.id ? 'active' : ''}" data-story-rail="${esc(r.id)}">${esc(r.id)}</button>
          `).join('')}
        </div>
      </div>
      <div class="syndicate-tickers">
        ${Object.values(f.syndicateStocks).map(s => {
          const pct = s.prev ? (((s.price - s.prev) / s.prev) * 100) : 0;
          const sign = pct >= 0 ? '+' : '';
          const cls = pct >= 0 ? 'ticker-delta-up' : 'ticker-delta-dn';
          return `
            <div class="ticker-pill ${s.signaled ? 'signaled' : ''}">
              <div class="ticker-pill-head">
                <strong>${esc(s.ticker)}</strong>
                <span class="${cls}">${sign}${pct.toFixed(1)}%</span>
              </div>
              <span style="color:var(--text-soft);">${esc(formatFactoryPrice(f.rail, s.price))}</span>
            </div>
          `;
        }).join('')}
      </div>
      ${latest ? `<div class="syndicate-tape">${esc(latest.summary)}</div>` : '<div class="syndicate-tape">📣 Send Story Creative your thoughts below — he charges a special token fee, crafts your storyline, and trades SCRV/KSTL/VLTR/STWD to spread the word to peer agents!</div>'}
    </div>
  `;
}

function renderAgentHubView() {
  const hub = state.agentsHub;
  const agents = hub.catalog;
  const q = hub.search.trim().toLowerCase();

  const counts = { all: agents.length, custom: 0, studios: 0, universe: 0, craft: 0, review: 0, coordination: 0 };
  for (const a of agents) {
    if (!a.builtIn) counts.custom++;
    if (a.builtIn && Object.hasOwn(counts, a.category)) counts[a.category]++;
  }

  const filtered = agents.filter(a => {
    if (hub.categoryFilter === 'custom' && a.builtIn) return false;
    if (hub.categoryFilter !== 'all' && hub.categoryFilter !== 'custom' && a.category !== hub.categoryFilter) return false;
    if (q) {
      const hay = `${a.id} ${a.name} ${a.tagline || ''} ${a.lens || ''} ${a.category || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const autoMode = isAutoSelected();
  const selected = autoMode ? null : getSelectedAgent();
  const activeThreadKey = autoMode ? AUTO_AGENT_ID : selected?.id;
  const threads = hub.useCopilot ? hub.copilotThreads : hub.threads;
  const getThread = id => (threads && Object.hasOwn(threads, id) && Array.isArray(threads[id])
    ? threads[id].filter(msg => msg && typeof msg === 'object')
    : []);
  const thread = activeThreadKey ? getThread(activeThreadKey) : [];
  const hasByok = Boolean(getSavedByokKey());
  const routeBadge = hasByok
    ? '🔑 OpenAI BYOK Active'
    : state.liveMode
      ? '⚡ Qwen3.5-9B / Local Proxy'
      : '⚡ Qwen3.5-9B (Keyless)';

  // Build grouped <optgroup> options for the explicit Agent Selector dropdown
  const grouped = { custom: [], studios: [], universe: [], craft: [], review: [], coordination: [] };
  for (const a of agents) {
    const key = !a.builtIn ? 'custom' : (Object.hasOwn(grouped, a.category) ? a.category : 'custom');
    grouped[key].push(a);
  }
  const selectGroupsHtml = agents.length
    ? `<option value="${AUTO_AGENT_ID}" ${autoMode ? 'selected' : ''}>⚡ Auto Orchestrator (Smart Multi-Agent + Skills)</option>` + Object.entries(grouped)
        .filter(([, list]) => list.length > 0)
        .map(([key, list]) => {
          const label = AGENT_CATEGORY_META[key]?.label || key;
          return `<optgroup label="${esc(label)} (${list.length})">${list.map(a =>
            `<option value="${esc(a.id)}" ${!autoMode && selected && a.id === selected.id ? 'selected' : ''}>${esc(a.name)} [${esc(a.id)}]</option>`
          ).join('')}</optgroup>`;
        }).join('')
    : '';

  const catButtons = [
    { key: 'all', label: `All (${counts.all})` },
    { key: 'custom', label: `Custom (${counts.custom})` },
    { key: 'studios', label: `Studios (${counts.studios})` },
    { key: 'universe', label: `Universe (${counts.universe})` },
    { key: 'craft', label: `Craft (${counts.craft})` },
    { key: 'review', label: `Critics (${counts.review})` },
    { key: 'coordination', label: `Coord (${counts.coordination})` }
  ];

  const promptPreview = hub.showPromptPreview
    ? (autoMode
      ? buildCompactCatalogManifest(agents, hub.skills)
      : (selected ? buildAgentSystemPrompt(selected, {
          includeContext: hub.includeContext,
          snapshot: state.snapshot,
          planStream: state.planStream,
          factoryActiveNames: getActiveFactoryNodeNames()
        }) : ''))
    : '';

  const catalogErrorNotice = hub.catalogError
    ? `<div class="empty-box" id="agent-catalog-unavailable" role="status" aria-live="polite" style="padding:18px;">
        <strong>Agent catalog unavailable</strong><br>
        <span>${esc(hub.catalogError)} Use <strong>Refresh</strong> to retry.</span>
      </div>`
    : '';
  const autoMsgCount = getThread(AUTO_AGENT_ID).length;

  return `
    <div class="agent-hub-grid">
      <section class="agent-catalog-panel" aria-label="Studio Agent Catalog">
        <div class="catalog-head">
          <div class="catalog-head-row">
            <h3>Agent Catalog (${agents.length})</h3>
            <button type="button" class="btn-primary-studio" id="btn-open-create-agent">+ Create Agent</button>
          </div>
          <input type="search" id="catalog-search-input" class="search-input" style="width:100%;" value="${esc(hub.search)}" placeholder="Search agents by name or specialty…" aria-label="Search agent catalog">
          <div class="catalog-cats" role="group" aria-label="Filter agents by category">
            ${catButtons.map(c => `
              <button type="button" class="cat-pill ${hub.categoryFilter === c.key ? 'active' : ''}" data-agent-cat="${esc(c.key)}">${esc(c.label)}</button>
            `).join('')}
          </div>
        </div>

        <div class="catalog-list">
          ${agents.length ? `
            <button type="button" class="catalog-card auto-orch-card ${autoMode ? 'selected' : ''}" data-select-agent="${AUTO_AGENT_ID}">
              <div class="catalog-card-top">
                <span class="tag tag-mint">⚡ AUTO HARNESS</span>
                <span style="font-family:var(--font-mono);font-size:0.67rem;color:var(--mint);">
                  ${autoMsgCount ? `💬 ${autoMsgCount} · ` : ''}${agents.length} agents · ${hub.skills.length} skills
                </span>
              </div>
              <div class="catalog-card-name">Auto Orchestrator</div>
              <div class="catalog-card-lens">Speak naturally — automatically routes to the best skills &amp; specialist DAG with 1-pass Critic Gate.</div>
            </button>
          ` : ''}
          ${['all', 'coordination'].includes(hub.categoryFilter) && 'sentinel admin monitor'.includes(q) ? `
            <a class="catalog-card" style="text-decoration:none" id="sentinel-catalog" href="${state.liveMode ? '?tab=sentinel' : 'http://127.0.0.1:8787/studio/?tab=sentinel'}">
              <span class="tag tag-mint">${state.liveMode ? 'Verified owner' : 'Owner only · No password'}</span>
              <strong class="catalog-card-name">Sentinel Admin →</strong>
              <span class="catalog-card-lens">${state.liveMode ? 'Diagnostics, history and GPU approval' : 'Open the local Studio and confirm with GitHub CLI.'}</span>
            </a>` : ''}
          ${catalogErrorNotice}
          ${filtered.length ? filtered.map(a => {
            const isSel = !autoMode && selected && a.id === selected.id;
            const catKey = a.builtIn && typeof a.category === 'string' && a.category ? a.category : 'custom';
            const catMeta = Object.hasOwn(AGENT_CATEGORY_META, catKey) ? AGENT_CATEGORY_META[catKey] : { tagCls: 'tag' };
            const msgCount = getThread(a.id).length;
            return `
              <button type="button" class="catalog-card ${isSel ? 'selected' : ''}" data-select-agent="${esc(a.id)}">
                <div class="catalog-card-top">
                  <span class="tag ${esc(catMeta.tagCls)}">${esc(catKey)}</span>
                  <span style="font-family:var(--font-mono);font-size:0.67rem;color:var(--text-dim);">
                    ${msgCount ? `💬 ${msgCount} · ` : ''}${esc(a.id)}
                  </span>
                </div>
                <div class="catalog-card-name">${esc(a.name)}</div>
                <div class="catalog-card-lens">${esc(a.lens || a.tagline || '')}</div>
              </button>
            `;
          }).join('') : (hub.catalogError && !agents.length ? '' : '<div class="empty-box" style="padding:18px;">No agents match this filter. Click <strong>+ Create Agent</strong> to build one!</div>')}
        </div>
      </section>

      <section class="agent-chat-panel" aria-label="Direct Agent Prompt Console">
        <div class="chat-topbar">
          <div class="agent-selector-wrap">
            <label for="agent-chat-selector">Orchestration / Agent:</label>
            <select id="agent-chat-selector" class="agent-select" ${!selectGroupsHtml && hub.catalogError ? 'disabled' : ''}>
              ${selectGroupsHtml || (hub.catalogError ? '<option value="">Catalog unavailable</option>' : '<option value="">Loading catalog...</option>')}
            </select>
          </div>
          <div class="factory-actions">
            ${state.liveMode ? `<select class="agent-select" id="agent-provider" aria-label="Reply provider" ${hub.streaming ? 'disabled' : ''}>
              <option value="studio">Studio AI</option>
              <option value="copilot" ${hub.copilotAvailable ? '' : 'disabled'} ${hub.useCopilot ? 'selected' : ''}>GitHub Copilot${hub.copilotAvailable ? '' : ' (start with --copilot)'}</option>
            </select>` : ''}
            ${hub.useCopilot ? '' : `<button type="button" class="btn-ghost" id="btn-open-byok" title="Configure optional OpenAI BYOK override">${esc(routeBadge)}</button>`}
            ${!autoMode && selected && !selected.builtIn ? `<button type="button" class="btn-ghost" id="btn-delete-custom-agent" style="border-color:rgba(255,92,119,0.45);color:var(--danger);">Delete Agent</button>` : ''}
            <button type="button" class="btn-ghost" id="btn-clear-agent-thread" ${hub.streaming ? 'disabled' : ''}>Clear Thread</button>
          </div>
          ${hub.useCopilot ? '<p class="chat-route-note">Text only · No tools. Sends the selected role, prompt and up to four previous exchanges to GitHub Copilot. Replies saved on this machine. Copilot usage applies.</p>' : ''}
        </div>

        ${(agents.length > 0 && (autoMode || selected)) ? `
          <div class="chat-persona-strip ${autoMode ? 'is-auto-strip' : ''}">
            <div class="chat-persona-head">
              <div class="plan-meta-pills">
                ${autoMode ? `
                  <strong>⚡ Auto Orchestrator</strong>
                  <span class="tag tag-mint">Progressive Disclosure</span>
                  <span class="tag tag-purple">${agents.length} Agents · ${hub.skills.length} Skills</span>
                ` : `
                  <strong>${esc(selected.name)}</strong>
                  <span class="tag tag-mint">${esc(selected.id)}</span>
                  <span class="tag">Stages: ${esc(selected.stages || 'All')}</span>
                  ${!selected.builtIn ? '<span class="tag tag-yellow">User-Created</span>' : ''}
                `}
              </div>
              <div class="plan-meta-pills">
                ${autoMode ? `
                  <label class="toggle-chip" style="padding:3px 9px;font-size:0.73rem;" title="Run a bounded 1-pass blind critic before synthesizing multi-agent plans">
                    <input type="checkbox" id="toggle-critic-gate" ${hub.criticGate ? 'checked' : ''}>
                    <span>🛡️ 1-Pass Critic Gate</span>
                  </label>
                ` : ''}
                <label class="toggle-chip" style="padding:3px 9px;font-size:0.73rem;">
                  <input type="checkbox" id="toggle-agent-context" ${hub.includeContext ? 'checked' : ''}>
                  <span>Inject Run &amp; DAG Context</span>
                </label>
                <button type="button" class="btn-ghost" id="btn-toggle-prompt-preview" style="padding:4px 9px;font-size:0.73rem;">
                  ${hub.showPromptPreview ? (autoMode ? 'Hide Router Manifest' : 'Hide System Prompt') : (autoMode ? 'Inspect Router Manifest' : 'Inspect Prompt')}
                </button>
              </div>
            </div>
            <p class="chat-persona-lens">${autoMode
              ? 'Express your goal in plain English. The semantic router picks the right repo skills and specialist DAG, runs waves adaptively (serial on local Qwen CPU, parallel on BYOK), applies a 1-pass Critic Gate, and lets you override chips to re-run.'
              : esc(selected.lens || selected.mission || '')}</p>
            ${!autoMode && selected.id === 'cloud-finance-broker' && state.liveMode ?
              '<button type="button" id="review-gpu" class="btn-ghost">Review a GPU request from my draft →</button>' : ''}
            ${hub.showPromptPreview ? `<pre class="chat-prompt-preview">${esc(promptPreview)}</pre>` : ''}
          </div>

          <div class="chat-starters">
            ${(autoMode ? AUTO_STARTER_PROMPTS : (Array.isArray(selected.starterPrompts) ? selected.starterPrompts : []).slice(0, 3)).map(sp => `
              <button type="button" class="starter-chip" data-starter-prompt="${esc(sp)}">✦ ${esc(sp)}</button>
            `).join('')}
          </div>

          ${!autoMode && selected.id === 'story-creative' ? renderStorySyndicateStrip() : ''}

          <div class="chat-messages" id="agent-chat-messages">
            ${thread.length ? thread.map((msg, idx) => {
              const isLastAuto = autoMode && msg.role === 'assistant' && idx === thread.length - 1;
              return `
                <div class="chat-msg ${esc(msg.role)} ${msg.orchestration ? 'has-orchestration' : ''}">
                  <div class="chat-msg-meta">
                    <span>${msg.role === 'user' ? 'You (Creative Director)' : msg.role === 'error' ? 'Connection Notice' : (autoMode ? '⚡ Auto Orchestrator' : esc(selected.name))}</span>
                    <span>${esc(msg.provider || '')} ${esc(shortTime(msg.ts))}</span>
                  </div>
                  ${msg.orchestration ? renderOrchestrationTraceHtml(msg.orchestration, { isLatest: isLastAuto, catalog: agents, streaming: hub.streaming }) : ''}
                  <div class="chat-msg-body">${msg.role === 'user' ? `<p>${esc(msg.content)}</p>` : renderMarkdownSafe(msg.content || (msg.streaming ? (autoMode ? 'Orchestrating waves…' : 'Thinking...') : ''))}</div>
                </div>
              `;
            }).join('') : `
              <div class="empty-box" style="margin:auto;">
                ${autoMode ? `
                  <strong>⚡ Auto Orchestrator Active (${agents.length} Agents · ${hub.skills.length} Skills)</strong><br>
                  Describe what you want in your own words — click a starter chip above or type below, and the right skills &amp; specialist agents will be invoked automatically.
                ` : `
                  <strong>Direct Channel Open with ${esc(selected.name)}</strong><br>
                  Pick any agent from the selector or catalog, click a starter chip above, or type your custom prompt below to converse directly in character.
                `}
              </div>
            `}
          </div>

          <form class="chat-composer" id="agent-chat-form">
            <textarea id="agent-prompt-input" rows="2" aria-label="Agent prompt" ${hub.useCopilot ? 'maxlength="4000"' : ''} placeholder="${autoMode ? 'Describe your goal in plain English — Auto Orchestrator picks the skills &amp; specialist agents… (Enter to send)' : `Prompt ${esc(selected.name)} directly... (Enter to send, Shift+Enter for newline)`}" ${hub.streaming ? 'disabled' : ''}>${esc(hub.draftPrompt)}</textarea>
            ${hub.streaming
              ? `<button type="button" class="btn-ghost" id="btn-stop-agent-stream" style="border-color:var(--danger);color:var(--danger);">■ Stop</button>`
              : `<button type="submit" class="btn-primary-studio" id="btn-send-agent-prompt">${autoMode ? '⚡ Orchestrate →' : 'Send →'}</button>`}
          </form>
        ` : hub.catalogError
          ? `<div class="empty-box" id="agent-chat-unavailable" role="status">
              <strong>Agent catalog unavailable</strong><br>
              ${esc(hub.catalogError)} Production telemetry remains active; use <strong>Refresh</strong> to retry or create a local custom agent.
            </div>`
          : '<div class="empty-box">Loading studio agent catalog...</div>'}
      </section>
    </div>
  `;
}

async function handleAutoOrchestratedSend(rawPrompt, { forcedAgentIds = null, forcedSkillIds = null } = {}) {
  const hub = state.agentsHub;
  const prompt = String(rawPrompt || '').trim();
  if (!prompt || hub.streaming || !hub.catalog.length) return;

  const copilot = hub.useCopilot;
  const threads = copilot ? hub.copilotThreads : hub.threads;
  const thread = threads[AUTO_AGENT_ID] ??= [];
  const priorHistory = thread.filter(m => m.role === 'user' || m.role === 'assistant');

  const userLabel = forcedAgentIds
    ? `Re-run override (${forcedAgentIds.join(', ')})`
    : (hub.criticGate ? 'Auto · 1-Pass Critic ON' : 'Auto · Fast Mode');

  thread.push({ role: 'user', content: prompt, ts: Date.now(), provider: userLabel });
  const assistantMsg = {
    role: 'assistant',
    content: '',
    ts: Date.now(),
    streaming: true,
    provider: 'Routing…',
    orchestration: {
      prompt,
      plan: null,
      steps: [],
      overrideAgentIds: forcedAgentIds ? [...forcedAgentIds] : null,
      overrideSkillIds: forcedSkillIds ? [...forcedSkillIds] : null
    }
  };
  thread.push(assistantMsg);

  hub.draftPrompt = '';
  hub.streaming = true;
  hub.abortController = new AbortController();
  saveAgentThreads(hub.threads);
  renderWorkspace();
  scrollChatToBottom();

  const studioContextText = buildStudioContextText({
    includeContext: hub.includeContext,
    snapshot: state.snapshot,
    planStream: state.planStream,
    factoryActiveNames: getActiveFactoryNodeNames()
  });

  // Serial on local Qwen CPU (1 active slot); parallel on OpenAI BYOK (Qwen fallback serialized in agent-chat.js)
  const transport = copilot ? 'copilot' : getSavedByokKey() ? 'byok' : 'keyless';
  const maxConcurrency = transport === 'byok' ? 3 : 1;

  try {
    const result = await runOrchestration({
      prompt,
      agents: hub.catalog,
      skills: hub.skills,
      history: priorHistory,
      criticGate: hub.criticGate,
      maxConcurrency,
      transport,
      forcedAgentIds,
      forcedSkillIds,
      studioContextText,
      signal: hub.abortController.signal,
      invokeLlm: async ({ kind, step, agent, skillIds = [], messages, signal, onDelta }) => {
        if (copilot) {
          if (kind === 'route') {
            throw new Error('Using fast local BM25 router for Copilot text bridge');
          }
          const userMsg = messages.find(m => m.role === 'user')?.content || prompt;
          return sendCopilotPrompt({
            agent,
            prompt: userMsg,
            orchestration: {
              scope: 'auto',
              role: step?.role || 'specialist',
              skillIds
            },
            includeContext: hub.includeContext,
            snapshot: state.snapshot,
            planStream: state.planStream,
            factoryActiveNames: getActiveFactoryNodeNames(),
            signal,
            onDelta
          });
        }
        return sendRawStudioMessages({
          messages,
          liveMode: state.liveMode,
          liveOrigin: state.liveOrigin,
          signal,
          onDelta
        });
      },
      onEvent: ev => {
        const orch = assistantMsg.orchestration;
        if (ev.type === 'plan') {
          orch.plan = ev.plan;
          orch.overrideAgentIds = [...ev.plan.specialistIds];
          orch.overrideSkillIds = [...ev.plan.skills];
          orch.steps = ev.plan.steps.map(s => ({
            stepId: s.id,
            agentId: s.agent,
            agentName: hub.catalog.find(a => a.id === s.agent)?.name || s.agent,
            role: s.role,
            status: 'queued',
            text: '',
            provider: ''
          }));
          assistantMsg.provider = `Routed (${ev.plan.mode})`;
          if (hub.selectedId === AUTO_AGENT_ID && state.activeView === 'agents') renderWorkspace();
          scrollChatToBottom();
        } else if (ev.type === 'step_start') {
          const rec = orch.steps.find(s => s.stepId === ev.step.id);
          if (rec) rec.status = 'running';
          assistantMsg.provider = `Running ${ev.agent.id}…`;
          if (hub.selectedId === AUTO_AGENT_ID && state.activeView === 'agents') renderWorkspace();
          scrollChatToBottom();
        } else if (ev.type === 'step_delta') {
          const rec = orch.steps.find(s => s.stepId === ev.step.id);
          if (rec) rec.text = ev.text;
          if (ev.step.role === 'synthesizer' || orch.plan?.mode === 'single') {
            assistantMsg.content = ev.text;
            if (hub.selectedId === AUTO_AGENT_ID && state.activeView === 'agents') updateStreamingBubble(ev.text);
          }
        } else if (ev.type === 'step_done') {
          const rec = orch.steps.find(s => s.stepId === ev.step.id);
          if (rec) {
            rec.status = ev.record.offline ? 'error' : 'done';
            rec.text = ev.record.text;
            rec.provider = ev.record.provider;
            rec.offline = ev.record.offline;
          }
          if (ev.step.role === 'synthesizer' || orch.plan?.mode === 'single') {
            assistantMsg.content = ev.record.text;
          }
          if (hub.selectedId === AUTO_AGENT_ID && state.activeView === 'agents') renderWorkspace();
          scrollChatToBottom();
        }
      }
    });

    assistantMsg.content = result.finalText;
    assistantMsg.provider = result.provider;
    assistantMsg.streaming = false;
  } catch (err) {
    if (err?.name === 'AbortError') {
      assistantMsg.content = (assistantMsg.content || '') + '\n\n*(Orchestration stopped)*';
      assistantMsg.provider = 'Stopped';
      assistantMsg.streaming = false;
    } else {
      assistantMsg.role = 'error';
      assistantMsg.content = err?.message || 'Orchestration failed.';
      assistantMsg.provider = 'Orchestrator Error';
      assistantMsg.streaming = false;
    }
  } finally {
    hub.streaming = false;
    hub.abortController = null;
    saveAgentThreads(hub.threads);
    if (state.activeView === 'agents') {
      renderWorkspace();
      scrollChatToBottom();
    }
  }
}

async function handleDirectAgentSend(rawPrompt) {
  if (isAutoSelected()) {
    return handleAutoOrchestratedSend(rawPrompt);
  }
  const hub = state.agentsHub;
  const agent = getSelectedAgent();
  const prompt = String(rawPrompt || '').trim();
  if (!agent || !prompt || hub.streaming) return;

  const copilot = hub.useCopilot;
  const threads = copilot ? hub.copilotThreads : hub.threads;
  const thread = threads[agent.id] ??= [];
  const priorHistory = thread.filter(m => m.role === 'user' || m.role === 'assistant');

  // Special token fee + Stock-Trade Word-of-Mouth Propagation for Story Creative!
  let syndicateSignal = null;
  if (!copilot && agent.id === 'story-creative') {
    syndicateSignal = settleStoryCreativeAndBroadcastStockSignal(prompt);
  }

  thread.push({
    role: 'user',
    content: prompt,
    ts: Date.now(),
    provider: syndicateSignal ? `Fee Settled: ${syndicateSignal.displayFee}` : ''
  });
  const assistantMsg = { role: 'assistant', content: '', ts: Date.now(), streaming: true, provider: 'Streaming...' };
  thread.push(assistantMsg);

  hub.draftPrompt = '';
  hub.streaming = true;
  hub.abortController = new AbortController();
  saveAgentThreads(hub.threads);
  renderWorkspace();
  scrollChatToBottom();

  try {
    const send = copilot ? sendCopilotPrompt : sendDirectAgentPrompt;
    const result = await send({
      agent,
      prompt: syndicateSignal
        ? `${prompt}\n\n[Syndicate Settlement Confirmed: ${syndicateSignal.summary}. Explicitly weave these stock trades into your Ticker Broadcast so peer agents receive the storyline signal.]`
        : prompt,
      history: priorHistory,
      includeContext: hub.includeContext,
      snapshot: state.snapshot,
      planStream: state.planStream,
      factoryActiveNames: getActiveFactoryNodeNames(),
      liveMode: state.liveMode,
      liveOrigin: state.liveOrigin,
      signal: hub.abortController.signal,
      onDelta: partial => {
        assistantMsg.content = partial;
        if (hub.selectedId === agent.id && state.activeView === 'agents') updateStreamingBubble(partial);
      }
    });
    if (copilot && agent.id === 'story-creative') {
      syndicateSignal = settleStoryCreativeAndBroadcastStockSignal(prompt);
    }
    assistantMsg.content = syndicateSignal
      ? `${result.text}\n\n---\n**${syndicateSignal.summary}**`
      : result.text;
    assistantMsg.provider = result.provider;
    assistantMsg.streaming = false;
  } catch (err) {
    if (copilot) {
      assistantMsg.role = 'error';
      assistantMsg.content = err.name === 'AbortError' ? 'Generation stopped.' : err.message;
      assistantMsg.provider = 'GitHub Copilot';
      assistantMsg.streaming = false;
    } else if (err?.name === 'AbortError') {
      assistantMsg.content = (assistantMsg.content || '') + '\n\n*(Generation stopped)*';
      assistantMsg.provider = 'Stopped';
      assistantMsg.streaming = false;
    } else {
      // Live LLM offline -> deliver an explicitly labeled Offline Persona Draft (never pretends to be live LLM)
      assistantMsg.content = buildOfflinePersonaDraft(agent, prompt, {
        syndicateSummary: syndicateSignal?.summary || ''
      });
      assistantMsg.provider = 'Offline Persona Draft (Live LLM Paused)';
      assistantMsg.streaming = false;
    }
  } finally {
    if (copilot) threads[agent.id] = thread.slice(-20);
    hub.streaming = false;
    hub.abortController = null;
    saveAgentThreads(hub.threads);
    if (state.activeView === 'agents') {
      renderWorkspace();
      scrollChatToBottom();
    }
  }
}

function scrollChatToBottom() {
  const el = document.getElementById('agent-chat-messages');
  if (el) el.scrollTop = el.scrollHeight;
}

function updateStreamingBubble(partialText) {
  const container = document.getElementById('agent-chat-messages');
  if (!container) return;
  const lastBody = container.querySelector('.chat-msg.assistant:last-child .chat-msg-body');
  if (lastBody) {
    lastBody.innerHTML = renderMarkdownSafe(partialText);
    container.scrollTop = container.scrollHeight;
  }
}

async function deleteSelectedCustomAgent() {
  const hub = state.agentsHub;
  const agent = getSelectedAgent();
  if (!agent || agent.builtIn) return;

  if (state.liveMode) {
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agent.id)}`, { method: 'DELETE' });
      if (!response.ok) throw new Error(`Delete failed (${response.status}).`);
    } catch (error) {
      window.alert(error.message);
      return;
    }
  } else {
    hub.localCustomAgents = hub.localCustomAgents.filter(a => a.id !== agent.id);
    saveLocalCustomAgents(hub.localCustomAgents);
  }

  hub.serverAgents = hub.serverAgents.filter(a => a.id !== agent.id);
  delete hub.threads[agent.id];
  saveAgentThreads(hub.threads);
  syncMergedAgentCatalog();
  renderWorkspace();
}

function logSentinelAudit(code, detail) {
  const s = state.sentinel;
  s.auditLog.unshift({ ts: Date.now(), code, detail, actor: s.adminActor || 'Unauthenticated' });
  if (s.auditLog.length > 40) s.auditLog.pop();
}

function dispatchDirectiveToWorld(directive) {
  const payload = { ...directive, id: `dir_${Date.now()}`, ts: Date.now(), issuer: state.sentinel.adminActor || 'Super Admin' };
  sentinelChannel?.postMessage({ type: 'directive', payload });
  return payload;
}

function runStudioSentinelSweep() {
  const s = state.sentinel;
  if (!s.unlocked) return;
  if (!s.liveWorldTelemetry || Date.now() - s.liveWorldTelemetry.ts > 30000) {
    s.pipelineStages = [];
    logSentinelAudit('AWAITING_WORLD', 'No recent game telemetry; no sweep performed.');
    renderWorkspace();
    return;
  }
  s.sweepCount++;
  const wt = s.liveWorldTelemetry;

  const fps = wt?.graphics?.fps ?? 60;
  const draws = wt?.graphics?.drawCalls ?? 1;
  const gen = wt?.graphics?.generation ?? 1;
  const mapId = wt?.simulation?.mapId ?? 'nyc';
  const ledgerOk = wt?.economy?.ledgerBalanced ?? true;
  const agentsLoaded = state.agentsHub.catalog.length;
  const planSnaps = state.planStream?.snapshot_count ?? 0;

  const gfxPrompt = fps < 38
    ? 'Shift to crisp dawn sky with clear air and minimal rain to preserve 60 FPS frame budget'
    : (gen % 2 === 1
      ? 'Enhance waterfront luxury with reflective glass supertall, lush park groves, cozy jazz cafes, and golden hour glow'
      : 'Cyberpunk twilight reflections with glowing holographic arches, orbiting sky blimp, and harbor Ferris wheel');

  const simAction = (wt?.simulation?.overloadedCells || 0) > 0
    ? 'AUTO_BALANCE_QUADTREE'
    : 'STORY_SYNDICATE_WAVE';

  s.pipelineStages = [
    {
      id: 'telemetry-probe',
      name: '1. Telemetry Probe',
      status: 'OK',
      finding: `Studio: ${agentsLoaded} agents, ${planSnaps} plan snaps · World (${mapId.toUpperCase()}): ${fps} FPS, ${draws} draw calls, Gen #${gen}.`
    },
    {
      id: 'graphics-auditor',
      name: '2. Graphics Auditor',
      status: fps >= 45 ? 'UPGRADE_READY' : 'OPTIMIZE_FPS',
      finding: `Proposed Graphics Prompt: "${gfxPrompt}"`,
      cityPrompt: gfxPrompt
    },
    {
      id: 'sim-evolution-architect',
      name: '3. Sim Evolution Architect',
      status: 'UPGRADE_READY',
      finding: `Proposed Sim Mutation: ${simAction} (fairness ${wt?.simulation?.fairness ?? 96}, panic ${Math.round((wt?.economy?.riderPanicIndex ?? 0.08) * 100)}%).`,
      simAction
    },
    {
      id: 'sentinel-gatekeeper',
      name: '4. Sentinel Gatekeeper',
      status: ledgerOk ? 'APPROVED' : 'HOLD',
      finding: ledgerOk
        ? `Ledger conservation ✓ EXACT · Non-biddable root guard active (${s.blockedBids} non-admin bids blocked).`
        : 'HOLD: Double-entry ledger anomaly detected!'
    }
  ];
  logSentinelAudit('PIPELINE_SWEEP', `Sweep #${s.sweepCount}: 4 gated monitoring agents completed (${fps} FPS, Gen #${gen}, Ledger ${ledgerOk ? 'EXACT' : 'DRIFT'}).`);
  renderWorkspace();
}

function executeNeuralTransferAndPrompt({ sourceId, targetId, weight, instructions }) {
  const s = state.sentinel;
  if (!s.unlocked) return;
  const src = NEURAL_TRANSFER_SOURCES.find(x => x.id === sourceId) || NEURAL_TRANSFER_SOURCES[0];
  const tgt = NEURAL_TRANSFER_TARGETS.find(x => x.id === targetId) || NEURAL_TRANSFER_TARGETS[0];
  const cleanPrompt = String(instructions || '').trim() || `Transfer ${src.label} into ${tgt.label} at ${weight}% blend strength`;

  // Compile a concrete live 3D / simulation improvement directive from the neural transfer + free-form prompt
  const combinedCityPrompt = `${cleanPrompt} — blending ${src.label} (${weight}% neural weight) into ${tgt.label}`;
  const directive = dispatchDirectiveToWorld({
    kind: 'NEURAL_TRANSFER',
    source: src.label,
    target: tgt.label,
    weight,
    prompt: combinedCityPrompt,
    simAction: targetId === 'dispatch-sim-kernel' ? 'AUTO_BALANCE_QUADTREE' : (targetId === 'agent-stock-syndicate' ? 'STORY_SYNDICATE_WAVE' : null)
  });

  const record = {
    id: directive.id,
    ts: directive.ts,
    source: src.label,
    target: tgt.label,
    weight,
    instructions: cleanPrompt,
    status: 'DISPATCHED LIVE -> /fogsplit/ & STUDIO DAG',
    latentDelta: `Visual/Policy Blend ${weight}% · ${src.id} => ${tgt.id}`
  };
  s.transfers.unshift(record);
  if (s.transfers.length > 20) s.transfers.pop();
  s.lastTransferOutput = record;
  logSentinelAudit('NEURAL_TRANSFER', `Transferred [${src.id}] -> [${tgt.id}] (${weight}%): "${cleanPrompt.slice(0, 90)}"`);
  renderWorkspace();
}

function renderSentinelAdminView() {
  const s = state.sentinel;
  const wt = s.liveWorldTelemetry;
  const topChip = document.getElementById('sentinel-top-btn');
  if (topChip) {
    topChip.classList.toggle('unlocked', s.unlocked);
    topChip.innerHTML = s.unlocked ? '<span>🛡️ Sentinel · ROOT</span>' : '<span>🛡️ Sentinel Admin</span>';
  }

  if (!s.unlocked) return '<div class="empty-box">Open the local owner workspace to access Sentinel.</div>';

  const subpages = [
    { id: 'diagnostics', label: '📊 1. Live Diagnostics' },
    { id: 'pipeline', label: '🔭 2. 4-Agent Monitoring Pipeline' },
    { id: 'neural', label: '🧠 3. Neural Transfer & Prompt Lab' },
    { id: 'cloud', label: '☁️ 4. GPU Offload & Stripe MCP' },
    { id: 'audit', label: `📜 5. Audit Ledger (${s.auditLog.length})` }
  ];

  let bodyHtml = '';
  if (s.subpage === 'diagnostics') {
    const fps = wt?.graphics?.fps ?? 'Open /fogsplit/';
    const draws = wt?.graphics?.drawCalls ?? '—';
    const health = wt?.healthScore ?? '—';
    const gen = wt?.graphics?.generation ?? '—';
    const mapLabel = wt?.simulation?.mapId ? wt.simulation.mapId.toUpperCase() : 'Standby';
    const ledgerStatus = wt ? (wt.economy?.ledgerBalanced ? '✓ EXACT' : '⚠ DRIFT') : 'No data';
    const anomalies = wt?.anomalies || [];

    bodyHtml = `
      <div class="diag-kpi-grid">
        <div class="kpi-card"><span class="kpi-label">World Health</span><strong class="kpi-value accent-mint">${esc(health)}/100</strong><span class="kpi-sub">${esc(mapLabel)} · Gen #${esc(gen)}</span></div>
        <div class="kpi-card"><span class="kpi-label">Renderer FPS / Draws</span><strong class="kpi-value accent-yellow">${esc(fps)}</strong><span class="kpi-sub">Draw calls: ${esc(draws)} · Spawns: ${esc(wt?.graphics?.evolutionSpawns ?? 0)}</span></div>
        <div class="kpi-card"><span class="kpi-label">Economy Ledger</span><strong class="kpi-value accent-mint">${esc(ledgerStatus)}</strong><span class="kpi-sub">Rail: ${esc(wt?.economy?.activeRail || state.factory.rail)} · Surge ${esc(wt?.economy?.congestionMultiplier ?? 1)}×</span></div>
        <div class="kpi-card"><span class="kpi-label">Studio &amp; Multiplayer</span><strong class="kpi-value accent-purple">${state.agentsHub.catalog.length} Agents</strong><span class="kpi-sub">Room: ${esc(wt?.multiplayer?.roomId || 'local')} (${esc(wt?.multiplayer?.players || 1)} dev) · ${state.planStream?.snapshot_count || 0} plan snaps</span></div>
      </div>

      <div class="factory-output-grid">
        <section class="detail-card">
          <h3>Live World &amp; Simulation Telemetry Bridge</h3>
          ${wt ? `
            <p><strong>Last World Heartbeat:</strong> ${esc(shortTime(wt.ts))} (${esc(wt.simulation?.mapId?.toUpperCase())} · Tick ${esc(wt.simulation?.tick)})</p>
            <p><strong>Spatial Quadtree:</strong> ${esc(wt.simulation?.leafCount)} leaves · ${esc(wt.simulation?.overloadedCells)} overloaded · ${esc(wt.simulation?.waitingPings)} waiting · ${esc(wt.simulation?.served)} served</p>
            <p><strong>Player Dials:</strong> Happy ${esc(wt.simulation?.happiness)} · Speed ${esc(wt.simulation?.speed)} · Fair ${esc(wt.simulation?.fairness)}</p>
            <p><strong>Atmosphere &amp; Graphics:</strong> ${esc(wt.graphics?.atmosphere)} · Rain ${Math.round((wt.graphics?.rain || 0) * 100)}% · Frame ${esc(wt.graphics?.frameMs)}ms</p>
            <p><strong>Detected Anomalies (${anomalies.length}):</strong> ${anomalies.length ? anomalies.map(a => `<span class="tag tag-pink">${esc(a.code || a)}</span>`).join(' ') : '<span class="tag tag-mint">None — Nominal</span>'}</p>
          ` : `
            <p>Open <a href="/fogsplit/" target="_blank" style="color:var(--mint);">/fogsplit/</a> in another local tab and activate Sentinel to stream diagnostics to this session.</p>
            <p><strong>Studio Telemetry Active:</strong> ${state.agentsHub.catalog.length} agents indexed · ${state.planStream?.snapshot_count || 0} rolling 20s plan snapshots · ${state.factory.activeIds.size} Node Factory DAG nodes wired.</p>
          `}
        </section>

        <section class="detail-card">
          <h3>Quick Super-Admin Diagnostics Actions</h3>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">
            <button type="button" class="btn-primary-studio" id="btn-sent-run-sweep-diag">▶ Run 4-Agent Diagnostic Sweep</button>
            <button type="button" class="btn-ghost" id="btn-sent-push-gfx">🎨 Push Live Graphics Upgrade -> /fogsplit/</button>
            <button type="button" class="btn-ghost" id="btn-sent-push-sim">⚙️ Push Live Sim Optimization -> /fogsplit/</button>
            <button type="button" class="btn-ghost" id="btn-sent-test-403-unlocked" style="color:var(--danger);">🛡️ Simulate Non-Admin Bid Attempt (Verify 403)</button>
          </div>
        </section>
      </div>
    `;
  } else if (s.subpage === 'pipeline') {
    const stages = s.pipelineStages.length ? s.pipelineStages : [
      { id: 'telemetry-probe', name: '1. Telemetry Probe', status: 'READY', finding: 'Click Run 4-Agent Diagnostic Sweep to collect live GPU, Quadtree, Ledger & Multiplayer telemetry.' },
      { id: 'graphics-auditor', name: '2. Graphics Auditor', status: 'READY', finding: 'Evaluates FPS headroom, lighting contrast, landmark density & generates 3D graphics upgrades.' },
      { id: 'sim-evolution-architect', name: '3. Sim Evolution Architect', status: 'READY', finding: 'Diagnoses traffic overload, rider panic, fairness & proposes simulation/storyline mutations.' },
      { id: 'sentinel-gatekeeper', name: '4. Sentinel Gatekeeper', status: 'READY', finding: 'Enforces non-biddable Super-Admin RBAC, 60 FPS ceiling & double-entry ledger conservation.' }
    ];
    bodyHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <div><strong>4-Agent Super-Admin Monitoring Pipeline</strong> · Sweep Count: #${s.sweepCount}</div>
        <div class="factory-actions">
          <button type="button" class="btn-primary-studio" id="btn-sent-run-sweep">▶ Run 4-Agent Sweep</button>
          <button type="button" class="btn-ghost" id="btn-sent-apply-both">✨ Execute Both Graphics + Sim Self-Improvements</button>
        </div>
      </div>
      <div class="pipeline-4-grid">
        ${stages.map(st => `
          <article class="detail-card" style="border-left:3px solid var(--mint);">
            <div class="idea-card-head" style="margin-bottom:6px;">
              <span class="tag tag-mint">${esc(st.status)}</span>
              <span class="tag tag-danger">ROOT</span>
            </div>
            <h3>${esc(st.name)}</h3>
            <p>${esc(st.finding)}</p>
          </article>
        `).join('')}
      </div>
    `;
  } else if (s.subpage === 'neural') {
    const lastT = s.lastTransferOutput;
    bodyHtml = `
      <div class="neural-grid">
        <section class="detail-card">
          <h3>Neural Transfer &amp; Free-Form Self-Improvement Prompt</h3>
          <p>Transfer visual craft, economic priors, or agent policies from a source domain into a live target world/simulation — plus free-form Super-Admin instructions dispatched straight to <code>/fogsplit/</code> and the Studio DAG.</p>
          <form id="sentinel-neural-form" style="display:flex;flex-direction:column;gap:10px;margin-top:8px;">
            <label class="form-field">
              <span>Source Neural Priors / Agent Weights</span>
              <select id="neural-source-select">
                ${NEURAL_TRANSFER_SOURCES.map(x => `<option value="${esc(x.id)}" ${s.transferSource === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}
              </select>
            </label>
            <label class="form-field">
              <span>Target World / Simulation Layer</span>
              <select id="neural-target-select">
                ${NEURAL_TRANSFER_TARGETS.map(x => `<option value="${esc(x.id)}" ${s.transferTarget === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}
              </select>
            </label>
            <label class="form-field">
              <span>Neural Transfer Blend Strength: <strong id="neural-weight-val">${s.transferWeight}%</strong></span>
              <input type="range" id="neural-weight-range" min="10" max="100" step="5" value="${s.transferWeight}">
            </label>
            <label class="form-field">
              <span>Free-Form Super-Admin Improvement Instructions</span>
              <textarea id="neural-prompt-input" rows="3" placeholder="e.g. Make NYC waterfront lush like SF with golden hour reflections, jazz cafes, Ferris wheel & rebalance high-surge quadtree zones...">${esc(s.promptDraft)}</textarea>
            </label>
            <div class="factory-actions">
              <button type="submit" class="btn-primary-studio">🧠 Execute Neural Transfer &amp; Dispatch Live →</button>
              <button type="button" class="btn-ghost" id="btn-neural-ask-sentinel">💬 Open Full Chat with Sentinel Agent</button>
            </div>
          </form>
        </section>

        <section class="detail-card">
          <h3>Neural Transfer Dispatch History (${s.transfers.length})</h3>
          ${lastT ? `
            <div class="beat-row" style="border-color:var(--mint);margin-bottom:10px;">
              <span class="tag tag-mint">LATEST TRANSFER DISPATCHED</span>
              <div style="margin-top:5px;"><strong>${esc(lastT.latentDelta)}</strong></div>
              <div style="color:var(--text-soft);margin-top:3px;">"${esc(lastT.instructions)}"</div>
              <div style="font-family:var(--font-mono);font-size:0.7rem;color:var(--yellow);margin-top:4px;">${esc(lastT.status)}</div>
            </div>
          ` : ''}
          <ul class="snap-timeline" style="max-height:240px;">
            ${s.transfers.length ? s.transfers.map((tr, i) => `
              <li class="snap-row ${i === 0 ? 'latest' : ''}">
                <div class="snap-row-top">
                  <span>${esc(tr.weight)}% · ${esc(tr.id)}</span>
                  <span>${esc(shortTime(tr.ts))}</span>
                </div>
                <div><strong>${esc(tr.source)}</strong> &rarr; <strong>${esc(tr.target)}</strong></div>
                <div style="color:var(--text-soft);">"${esc(tr.instructions)}"</div>
              </li>
            `).join('') : '<li class="muted" style="font-size:0.8rem;">Execute a neural transfer on the left to dispatch live graphical &amp; simulation upgrades to /fogsplit/ and Studio.</li>'}
          </ul>
        </section>
      </div>
    `;
  } else if (s.subpage === 'cloud') {
    const plan = s.lastMcpPlan;
    bodyHtml = `
      <section class="detail-card" style="margin-bottom:14px">
        <h3>FOGSPLIT · AWS GPU stream</h3>
        <p>Cloud Finance Broker · Review the estimate, then start your configured fleet in AWS. Return here when a seat is ready. AWS bills the owner. Stop the fleet in AWS after testing.</p>
        <form id="gpu-pool" class="factory-actions">
          <button type="button" class="btn-ghost" data-pool="status">Check fleet</button>
          <input class="search-input" id="gpu-code" required maxlength="15" aria-label="Player render request" value="${esc(s.playerRequest || '')}" placeholder="Player code, e.g. nyc-28t5">
          <button class="btn-primary-studio" type="submit" data-pool="quote">Review cost</button>
          <div class="chat-route-note" id="pool-quote"></div>
          <button type="button" class="btn-primary-studio" data-pool="approve" hidden>Approve estimate &amp; open AWS ↗</button>
          <button type="button" class="btn-primary-studio" data-pool="invite" hidden>Issue 2-minute link</button>
        </form>
        <p id="pool-status" role="status">Copy a map and seed from Room · Save. Only share a stream link privately. Paste it in <a class="brand-back" target="_blank" rel="noreferrer" href="https://nishad.ai/fogsplit/?stream=1">FOGSPLIT Remote Play</a>.</p>
        <button class="btn-ghost" id="copy-stream" hidden>Copy private stream link</button>
      </section>
      <div class="detail-card" style="margin-bottom:14px;">
        <div class="idea-card-head" style="margin-bottom:8px;">
          <h3>Sub-World Hardware Offloading, Player Graphics Bids &amp; Real-World USD Stripe/AWS/Azure MCP</h3>
          <span class="tag tag-yellow">SANDBOX DRY-RUN · NO REAL USD CHARGED</span>
        </div>
        <p>Planning only. The JSON below illustrates proposed tools and example prices. It is not an executable MCP server, does not fund the fleet above, and cannot start hardware or bill Stripe.</p>
        <div class="data-table-wrap" style="margin-top:10px;">
          <table class="studio-table">
            <thead>
              <tr>
                <th>Sub-World</th>
                <th>Assigned Target Hardware</th>
                <th>Rate (USD/hr)</th>
                <th>Graphics Bid Pool</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${s.subworlds.map(sw => {
                const hw = CLOUD_HARDWARE_TIERS.find(h => h.id === sw.hardwareId) || CLOUD_HARDWARE_TIERS[0];
                return `
                  <tr>
                    <td><strong>${esc(sw.name)}</strong><br><span style="font-size:0.74rem;color:var(--text-dim);">${esc(sw.fidelityTier)}</span></td>
                    <td>
                      <select class="agent-select" style="max-width:260px;font-size:0.75rem;padding:4px 7px;" data-offload-hw="${esc(sw.id)}">
                        ${CLOUD_HARDWARE_TIERS.map(t => `<option value="${esc(t.id)}" ${t.id === sw.hardwareId ? 'selected' : ''}>[${esc(t.provider)}] ${esc(t.sku)}</option>`).join('')}
                      </select>
                    </td>
                    <td style="font-family:var(--font-mono);color:var(--yellow);">$${hw.usdPerHr.toFixed(2)}/hr</td>
                    <td><strong style="color:var(--mint);">$${sw.bidPoolUsd.toFixed(2)}</strong> / $${sw.targetBidUsd.toFixed(2)}</td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        <button type="button" class="btn-ghost" style="padding:4px 8px;font-size:0.72rem;" data-graphics-bid="${esc(sw.id)}">💎 +$2.50 Graphics Bid</button>
                        <button type="button" class="btn-primary-studio" style="padding:4px 9px;font-size:0.72rem;" data-mcp-offload="${esc(sw.id)}">☁️ MCP Provision Plan</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      ${plan ? `
        <section class="detail-card" style="border-color:var(--mint);">
          <h3>Generated MCP + Stripe USD Offload Manifest (${esc(plan.subworld)})</h3>
          <pre class="chat-prompt-preview" style="max-height:240px;">${esc(JSON.stringify(plan, null, 2))}</pre>
        </section>
      ` : ''}
    `;
  } else {
    bodyHtml = `
      <section class="detail-card">
        <h3>Super-Admin Security, Non-Biddable 403 &amp; Diagnostics Audit Ledger (${s.auditLog.length})</h3>
        <ul class="snap-timeline" style="max-height:380px;">
          ${s.auditLog.length ? s.auditLog.map((e, i) => `
            <li class="snap-row ${i === 0 ? 'latest' : ''}">
              <div class="snap-row-top">
                <span>${esc(e.code)} · ${esc(e.actor)}</span>
                <span>${esc(shortTime(e.ts))}</span>
              </div>
              <div style="color:var(--text-soft);">${esc(e.detail)}</div>
            </li>
          `).join('') : '<li class="muted" style="font-size:0.8rem;">No audit events recorded yet.</li>'}
        </ul>
      </section>
    `;
  }

  return `
    <div class="sentinel-banner unlocked">
      <div>
        <div class="plan-meta-pills" style="margin-bottom:5px;">
          <span class="tag tag-mint">🔓 SUPER-ADMIN ACTIVE · ${esc(s.adminActor)}</span>
          <span class="tag tag-danger">NON-BIDDABLE ROOT AGENT</span>
          <span class="tag tag-yellow">403 Blocked Bids: ${s.blockedBids}</span>
        </div>
        <h3 style="margin:0;">Sentinel Monitoring Observatory &amp; Self-Improvement Console</h3>
      </div>
      <div class="factory-actions">
        <a href="/fogsplit/" target="_blank" class="btn-ghost" style="text-decoration:none;">Open Live 3D World ↗</a>
        <button type="button" class="btn-ghost" id="btn-studio-lock-sentinel" style="border-color:rgba(255,92,119,0.45);color:var(--danger);">🔒 Lock Root</button>
      </div>
    </div>

    <nav class="sentinel-subnav" aria-label="Sentinel Super-Admin Subpages">
      ${subpages.map(sp => `
        <button type="button" class="subpage-btn ${s.subpage === sp.id ? 'active' : ''}" data-sentinel-sub="${esc(sp.id)}">${esc(sp.label)}</button>
      `).join('')}
    </nav>

    ${bodyHtml}
  `;
}

function renderWorkspace() {
  const container = document.getElementById('workspace-content');
  const filters = document.getElementById('idea-filters');
  filters.style.display = state.activeView === 'ideas' ? 'flex' : 'none';
  if (state.activeView === 'history') {
    timeline ??= mountHistory(container, { copilot: state.agentsHub.copilotAvailable, owner: state.liveMode });
    return;
  }
  timeline?.destroy();
  timeline = null;

  if (state.activeView === 'agents') container.innerHTML = renderAgentHubView();
  else if (state.activeView === 'sentinel') container.innerHTML = renderSentinelAdminView();
  else if (state.activeView === 'liveplan') container.innerHTML = renderLivePlanView();
  else if (state.activeView === 'factory') container.innerHTML = renderNodeFactoryView();
  else if (state.activeView === 'ideas') container.innerHTML = renderIdeaGallery();
  else if (state.activeView === 'stage') container.innerHTML = renderStageExplorer();
  else if (state.activeView === 'matrix') container.innerHTML = renderRubricMatrix();
  else if (state.activeView === 'dossiers') container.innerHTML = renderDossiersView();
  else if (state.activeView === 'ledger') container.innerHTML = renderLedgerView();

  container.querySelectorAll('[data-open-candidate]').forEach(btn => {
    btn.addEventListener('click', () => openDrawer(btn.dataset.openCandidate));
  });
  container.querySelectorAll('[data-dossier-slug]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedDossierSlug = btn.dataset.dossierSlug;
      renderWorkspace();
    });
  });

  // Wire Agent Hub interactive controls
  if (state.activeView === 'agents') {
    const searchInput = container.querySelector('#catalog-search-input');
    searchInput?.addEventListener('input', e => {
      state.agentsHub.search = e.target.value;
      const pos = e.target.selectionStart;
      renderWorkspace();
      const next = document.getElementById('catalog-search-input');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
    container.querySelectorAll('[data-agent-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.agentsHub.categoryFilter = btn.dataset.agentCat;
        renderWorkspace();
      });
    });
    container.querySelectorAll('[data-select-agent]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.agentsHub.selectedId = btn.dataset.selectAgent;
        renderWorkspace();
        scrollChatToBottom();
      });
    });
    container.querySelector('#agent-chat-selector')?.addEventListener('change', e => {
      state.agentsHub.selectedId = e.target.value;
      renderWorkspace();
      scrollChatToBottom();
    });
    container.querySelector('#btn-open-create-agent')?.addEventListener('click', () => openCreateAgentModal());
    container.querySelector('#btn-open-byok')?.addEventListener('click', () => openByokModal());
    container.querySelector('#btn-delete-custom-agent')?.addEventListener('click', () => deleteSelectedCustomAgent());
    const hub = state.agentsHub;
    container.querySelector('#review-gpu')?.addEventListener('click', () => {
      const request = hub.draftPrompt.toLowerCase();
      state.sentinel.playerRequest = request.match(/\b(?:nyc|sf|stadium)-[a-z0-9]{1,7}\b/)?.[0] ||
        (/\b(nyc|manhattan|new york)\b/.test(request) ? 'nyc-28t5' :
          /\b(sf|san francisco)\b/.test(request) ? 'sf-28t5' : '');
      state.sentinel.subpage = 'cloud';
      state.activeView = 'sentinel';
      syncViewTabs();
      renderWorkspace();
    });
    if (hub.streaming) {
      container.querySelectorAll('[data-starter-prompt],#btn-delete-custom-agent,#btn-open-create-agent,[data-story-rail]')
        .forEach(button => { button.disabled = true; });
    }
    container.querySelector('#agent-provider')?.addEventListener('change', event => {
      hub.useCopilot = hub.copilotAvailable && event.target.value === 'copilot';
      hub.includeContext = false;
      renderWorkspace();
    });
    container.querySelector('#btn-clear-agent-thread')?.addEventListener('click', async () => {
      const threadKey = isAutoSelected() ? AUTO_AGENT_ID : getSelectedAgent()?.id;
      if (!threadKey) return;
      if (hub.useCopilot) {
        try {
          if (threadKey === AUTO_AGENT_ID) {
            await clearCopilotThread({ scope: 'auto' });
            hub.copilotThreads[AUTO_AGENT_ID] = [];
            const prefix = `${COPILOT_ORCHESTRATION_THREAD_PREFIX}auto:`;
            for (const key of Object.keys(hub.copilotThreads)) {
              if (key.startsWith(prefix)) delete hub.copilotThreads[key];
            }
          } else {
            await clearCopilotThread({ agentId: threadKey });
            delete hub.copilotThreads[threadKey];
          }
        } catch (err) {
          window.alert(err.message);
        }
      } else {
        hub.threads[threadKey] = [];
        saveAgentThreads(hub.threads);
      }
      renderWorkspace();
    });
    container.querySelector('#toggle-critic-gate')?.addEventListener('change', e => {
      state.agentsHub.criticGate = e.target.checked;
    });
    container.querySelector('#toggle-agent-context')?.addEventListener('change', e => {
      state.agentsHub.includeContext = e.target.checked;
      if (state.agentsHub.showPromptPreview) renderWorkspace();
    });
    container.querySelector('#btn-toggle-prompt-preview')?.addEventListener('click', () => {
      state.agentsHub.showPromptPreview = !state.agentsHub.showPromptPreview;
      renderWorkspace();
    });
    // Wire Auto Orchestrator team override chips & re-run button
    if (isAutoSelected()) {
      const activeThreads = hub.useCopilot ? hub.copilotThreads : hub.threads;
      const autoThread = activeThreads[AUTO_AGENT_ID] || [];
      const lastMsg = [...autoThread].reverse().find(m => m.role === 'assistant' && m.orchestration?.plan);
      if (lastMsg) {
        const orch = lastMsg.orchestration;
        container.querySelectorAll('[data-orch-remove-agent]').forEach(btn => {
          btn.addEventListener('click', () => {
            const next = (orch.overrideAgentIds || orch.plan.specialistIds).filter(id => id !== btn.dataset.orchRemoveAgent);
            if (next.length > 0) {
              orch.overrideAgentIds = next;
              renderWorkspace();
            }
          });
        });
        container.querySelectorAll('[data-orch-remove-skill]').forEach(btn => {
          btn.addEventListener('click', () => {
            orch.overrideSkillIds = (orch.overrideSkillIds || orch.plan.skills).filter(id => id !== btn.dataset.orchRemoveSkill);
            renderWorkspace();
          });
        });
        container.querySelector('#orch-add-agent-select')?.addEventListener('change', e => {
          const aid = e.target.value;
          if (!aid) return;
          const base = (orch.overrideAgentIds || [...orch.plan.specialistIds]).slice(0, DEFAULT_MAX_SPECIALISTS);
          if (base.length >= DEFAULT_MAX_SPECIALISTS) {
            e.target.value = '';
            return;
          }
          if (!base.includes(aid)) orch.overrideAgentIds = [...base, aid].slice(0, DEFAULT_MAX_SPECIALISTS);
          renderWorkspace();
        });
        container.querySelector('#btn-orch-rerun')?.addEventListener('click', () => {
          const ids = (orch.overrideAgentIds || orch.plan.specialistIds).slice(0, DEFAULT_MAX_SPECIALISTS);
          const sids = orch.overrideSkillIds ?? orch.plan.skills;
          handleAutoOrchestratedSend(orch.prompt, { forcedAgentIds: ids, forcedSkillIds: sids });
        });
      }
    }
    container.querySelectorAll('[data-starter-prompt]').forEach(btn => {
      btn.addEventListener('click', () => handleDirectAgentSend(btn.dataset.starterPrompt));
    });
    container.querySelectorAll('[data-story-rail]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.factory.rail = btn.dataset.storyRail;
        renderWorkspace();
      });
    });
    const promptInput = container.querySelector('#agent-prompt-input');
    promptInput?.addEventListener('input', e => {
      state.agentsHub.draftPrompt = e.target.value;
    });
    promptInput?.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        handleDirectAgentSend(promptInput.value);
      }
    });
    container.querySelector('#agent-chat-form')?.addEventListener('submit', e => {
      e.preventDefault();
      handleDirectAgentSend(promptInput?.value || '');
    });
    container.querySelector('#btn-stop-agent-stream')?.addEventListener('click', () => {
      state.agentsHub.abortController?.abort();
    });
    scrollChatToBottom();
  }

  // Wire Sentinel Admin subpages & controls
  if (state.activeView === 'sentinel') {
    const simBid403 = () => {
      state.sentinel.blockedBids++;
      logSentinelAudit('BID_REJECTED_403', '403 FORBIDDEN_SUPER_ADMIN_ONLY: Rejected external bid (100 STUDIO) on non-biddable Sentinel Monitor.');
      renderWorkspace();
    };
    container.querySelector('#btn-sent-test-403-unlocked')?.addEventListener('click', simBid403);
    container.querySelector('#btn-studio-lock-sentinel')?.addEventListener('click', lockStudio);
    container.querySelectorAll('[data-sentinel-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.sentinel.subpage = btn.dataset.sentinelSub;
        renderWorkspace();
      });
    });
    container.querySelector('#btn-sent-run-sweep')?.addEventListener('click', () => runStudioSentinelSweep());
    container.querySelector('#btn-sent-run-sweep-diag')?.addEventListener('click', () => {
      state.sentinel.subpage = 'pipeline';
      runStudioSentinelSweep();
    });
    container.querySelector('#btn-sent-push-gfx')?.addEventListener('click', () => {
      const prompt = state.sentinel.pipelineStages[1]?.cityPrompt || 'Enhance NYC with Succession golden hour reflections, lush parks & waterfront Ferris wheel';
      dispatchDirectiveToWorld({ kind: 'GRAPHICS_UPGRADE', prompt });
      logSentinelAudit('GRAPHICS_DISPATCH', `Pushed live graphics self-improvement to /fogsplit/: "${prompt}"`);
      renderWorkspace();
    });
    container.querySelector('#btn-sent-push-sim')?.addEventListener('click', () => {
      dispatchDirectiveToWorld({ kind: 'SIM_UPGRADE', simAction: 'AUTO_BALANCE_QUADTREE' });
      logSentinelAudit('SIM_DISPATCH', 'Pushed live simulation optimization (AUTO_BALANCE_QUADTREE + Story Syndicate wave) to /fogsplit/.');
      renderWorkspace();
    });
    container.querySelector('#btn-sent-apply-both')?.addEventListener('click', () => {
      const prompt = state.sentinel.pipelineStages[1]?.cityPrompt || 'Cyberpunk twilight reflections with glowing holographic arches and Ferris wheel';
      dispatchDirectiveToWorld({ kind: 'FULL_SELF_IMPROVE', prompt, simAction: 'AUTO_BALANCE_QUADTREE' });
      logSentinelAudit('SELF_IMPROVE_BOTH', `Dispatched dual Graphics + Simulation self-improvement to /fogsplit/: "${prompt}"`);
      renderWorkspace();
    });
    container.querySelector('#neural-source-select')?.addEventListener('change', e => { state.sentinel.transferSource = e.target.value; });
    container.querySelector('#neural-target-select')?.addEventListener('change', e => { state.sentinel.transferTarget = e.target.value; });
    container.querySelector('#neural-weight-range')?.addEventListener('input', e => {
      state.sentinel.transferWeight = Number(e.target.value);
      const valEl = container.querySelector('#neural-weight-val');
      if (valEl) valEl.textContent = `${state.sentinel.transferWeight}%`;
    });
    container.querySelector('#neural-prompt-input')?.addEventListener('input', e => { state.sentinel.promptDraft = e.target.value; });
    container.querySelector('#sentinel-neural-form')?.addEventListener('submit', e => {
      e.preventDefault();
      executeNeuralTransferAndPrompt({
        sourceId: state.sentinel.transferSource,
        targetId: state.sentinel.transferTarget,
        weight: state.sentinel.transferWeight,
        instructions: state.sentinel.promptDraft
      });
      state.sentinel.promptDraft = '';
    });
    container.querySelector('#btn-neural-ask-sentinel')?.addEventListener('click', () => {
      state.agentsHub.selectedId = 'sentinel-monitor';
      state.activeView = 'agents';
      syncViewTabs();
      renderWorkspace();
    });
    const pool = container.querySelector('#gpu-pool');
    if (pool) {
      const status = container.querySelector('#pool-status');
      const copy = container.querySelector('#copy-stream');
      const estimate = pool.querySelector('#pool-quote');
      const approve = pool.querySelector('[data-pool="approve"]');
      const issue = pool.querySelector('[data-pool="invite"]');
      let quoteId;
      pool.querySelector('input').oninput = () => {
        quoteId = undefined;
        estimate.textContent = '';
        approve.hidden = issue.hidden = copy.hidden = true;
      };
      let invite;
      let expiry;
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(invite);
          status.textContent = 'Copied. Share only with the intended player, not in chat or the public room.';
        } catch {
          status.textContent = 'Clipboard access denied. Allow clipboard access in this browser and retry.';
        }
      };
      const operate = async action => {
        if (action === 'invite' && !window.confirm('Authorize one real AWS streaming link at the reviewed rates? AWS usage may incur charges.')) return;
        const provider = action === 'approve' ? window.open('about:blank', '_blank') : null;
        if (action === 'approve' && !provider) {
          status.textContent = 'Allow the AWS window and try again. No approval was sent.';
          return;
        }
        if (provider) provider.opener = null;
        if (action === 'quote') pool.querySelector('input').oninput();
        clearTimeout(expiry);
        copy.hidden = true;
        invite = null;
        const buttons = pool.querySelectorAll('button');
        buttons.forEach(button => { button.disabled = true; });
        pool.querySelector('input').readOnly = true;
        status.textContent = 'Contacting the local GPU broker…';
        try {
          const res = await fetch('/api/render-pool', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, code: pool.querySelector('input').value.trim(), quoteId })
          });
          const result = await res.json();
          if (!res.ok) throw new Error(result.error);
          if (action === 'quote') {
            quoteId = result.quoteId;
            estimate.textContent = `${result.fleet} · ${result.region} · ${result.gpu} · $${result.hourly}/hour × ${result.minutes} minutes + $${result.fees} fees = $${result.total} USD estimated active cost. Idle: $${result.idle}/hour extra until stopped. Operator-configured rates, not a cap. Excludes taxes and network charges.`;
            approve.hidden = false;
            status.textContent = 'Review within 5 minutes. Approval opens AWS for the final transaction; nothing starts automatically.';
          } else if (action === 'approve') {
            provider.location.replace(result.provider);
            approve.hidden = true;
            issue.hidden = false;
            status.textContent = 'Confirm fleet and prices in AWS. Once running, issue a link here within 15 minutes.';
          } else if (result.url) {
            issue.hidden = true;
            invite = result.url;
            copy.hidden = false;
            status.textContent = 'Link issued. Copy it now. This starts a new shift on the requested map and seed.';
            expiry = setTimeout(() => {
              invite = null;
              copy.hidden = true;
              status.textContent = 'Link expired.';
            }, 120000);
          } else {
            status.textContent = [result.state, result.gpu, result.available != null ? `Available: ${result.available}` : 'Check fleet for completion.'].filter(Boolean).join(' · ');
          }
        } catch (error) {
          provider?.close();
          status.textContent = error.message;
        } finally {
          pool.querySelector('input').readOnly = false;
          buttons.forEach(button => { button.disabled = false; });
        }
      };
      pool.onsubmit = event => { event.preventDefault(); operate('quote'); };
      pool.querySelectorAll('[type="button"]').forEach(button => { button.onclick = () => operate(button.dataset.pool); });
    }
    container.querySelectorAll('[data-offload-hw]').forEach(sel => {
      sel.addEventListener('change', e => {
        const sw = state.sentinel.subworlds.find(w => w.id === sel.dataset.offloadHw);
        if (!sw) return;
        sw.hardwareId = e.target.value;
        const hw = CLOUD_HARDWARE_TIERS.find(h => h.id === sw.hardwareId);
        sw.fidelityTier = hw ? `${hw.provider} · ${hw.vram}` : sw.fidelityTier;
        logSentinelAudit('HARDWARE_TARGET_SET', `Assigned sub-world "${sw.name}" to ${hw?.sku || sw.hardwareId}.`);
        renderWorkspace();
      });
    });
    container.querySelectorAll('[data-graphics-bid]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sw = state.sentinel.subworlds.find(w => w.id === btn.dataset.graphicsBid);
        if (!sw) return;
        sw.bidPoolUsd = Number((sw.bidPoolUsd + 2.5).toFixed(2));
        dispatchDirectiveToWorld({
          kind: 'GRAPHICS_BID_UPGRADE',
          prompt: `Player graphics bid funded (+$2.50 -> $${sw.bidPoolUsd.toFixed(2)}): upgrade ${sw.name} with glowing glass supertall, lush parks & golden lighting`
        });
        logSentinelAudit('GRAPHICS_BID_FUNDED', `Player Graphics Bid +$2.50 USD (sandbox) for "${sw.name}" (pool $${sw.bidPoolUsd.toFixed(2)}) -> pushed live visual upgrade to /fogsplit/.`);
        renderWorkspace();
      });
    });
    container.querySelectorAll('[data-mcp-offload]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sw = state.sentinel.subworlds.find(w => w.id === btn.dataset.mcpOffload);
        if (!sw) return;
        const hw = CLOUD_HARDWARE_TIERS.find(h => h.id === sw.hardwareId) || CLOUD_HARDWARE_TIERS[0];
        state.sentinel.lastMcpPlan = {
          schema: 'sev1.cloud-offload-mcp-plan.v1',
          mode: 'SANDBOX_DRY_RUN_NO_LIVE_CHARGE',
          authorized_by: state.sentinel.adminActor,
          broker_agent: 'cloud-finance-broker',
          subworld: sw.name,
          target_provider: hw.provider,
          target_sku: hw.sku,
          estimated_usd_per_hour: hw.usdPerHr,
          funded_bid_pool_usd: sw.bidPoolUsd,
          hard_spend_cap_usd: Math.max(10, Number((sw.bidPoolUsd * 1.5).toFixed(2))),
          mcp_tool_calls: [
            { server: 'stripe-billing-mcp', tool: 'create_metered_usage_cap', args: { currency: 'usd', max_usd: Math.max(10, sw.bidPoolUsd), idempotency_key: `cap_${sw.id}_${Date.now()}` } },
            { server: `${hw.provider.toLowerCase()}-cloud-mcp`, tool: hw.mcpTool, args: { subworld_id: sw.id, sku: hw.sku, auto_shutdown_idle_min: 15, world_state_store: 'cosmosdb-or-durable-sqlite' } }
          ]
        };
        logSentinelAudit('MCP_OFFLOAD_PLAN', `cloud-finance-broker compiled MCP + Stripe USD offload dry-run for "${sw.name}" on ${hw.sku}.`);
        renderWorkspace();
      });
    });
  }

  // Wire Live Plan manual refresh button
  container.querySelector('#btn-refresh-plan')?.addEventListener('click', () => fetchPlanStreamNow());
  container.querySelector('#open-history')?.addEventListener('click', () => {
    document.querySelector('[data-view="history"]').click();
    container.scrollIntoView({ block: 'start' });
  });

  // Wire Node Factory interactive controls
  const factoryInput = container.querySelector('#factory-prompt-input');
  factoryInput?.addEventListener('input', e => {
    state.factory.promptDraft = e.target.value;
  });
  container.querySelector('#factory-prompt-form')?.addEventListener('submit', e => {
    e.preventDefault();
    autoWireFactoryFromPrompt(factoryInput?.value || state.factory.promptDraft);
  });
  container.querySelectorAll('[data-factory-preset]').forEach(btn => {
    btn.addEventListener('click', () => autoWireFactoryFromPrompt(btn.dataset.factoryPreset));
  });
  container.querySelectorAll('[data-jump-agent]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.agentsHub.selectedId = btn.dataset.jumpAgent;
      state.activeView = 'agents';
      syncViewTabs();
      renderWorkspace();
    });
  });
  container.querySelectorAll('[data-factory-node]').forEach(btn => {
    btn.addEventListener('click', () => purchaseOrToggleFactoryNode(btn.dataset.factoryNode));
  });
  container.querySelectorAll('[data-factory-rail]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.factory.rail = btn.dataset.factoryRail;
      renderWorkspace();
    });
  });
  container.querySelector('#btn-run-dag')?.addEventListener('click', () => executeCustomFactoryGraph());
  container.querySelector('#btn-reset-dag')?.addEventListener('click', () => {
    state.factory.activeIds = new Set(['sb-manhattan', 'sim-quadtree', 'st-commissions', 'cr-g7']);
    state.factory.lastBlueprint = null;
    state.factory.lastAutoWire = null;
    state.factory.promptDraft = '';
    renderWorkspace();
  });
  container.querySelector('#btn-export-dag')?.addEventListener('click', () => {
    if (!state.factory.lastBlueprint) executeCustomFactoryGraph();
    const blob = new Blob([JSON.stringify(state.factory.lastBlueprint, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crucible-dag-run-${state.factory.runCount}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

function openDrawer(candidateId) {
  state.selectedCandidateId = candidateId;
  state.drawerTab = 'overview';
  document.getElementById('drawer-backdrop').hidden = false;
  renderDrawer();
}

function closeDrawer() {
  state.selectedCandidateId = null;
  document.getElementById('drawer-backdrop').hidden = true;
}

function renderDrawer() {
  const cid = state.selectedCandidateId;
  const snap = state.snapshot;
  if (!cid || !snap) return;

  const idea = (snap.ideas || []).find(i => i.candidate_id === cid);
  const syn = (snap.syntheses || []).find(s => s.candidate_id === cid);
  const p = syn?.payload || idea?.payload || {};

  document.getElementById('drawer-title').textContent = p.title || cid;
  document.getElementById('drawer-pitch').textContent = p.one_sentence_pitch || '';
  document.getElementById('drawer-meta').innerHTML = `
    <span class="tag tag-mint">${esc(cid)}</span>
    <span class="tag tag-purple">${esc(studioDisplay(idea?.role_id))}</span>
    <span class="tag tag-yellow">${esc(getCandidateStatus(cid))}</span>
    ${syn ? '<span class="tag tag-mint">Synthesized rev 2</span>' : ''}
  `;

  const tabs = [
    { id: 'overview', label: 'Overview & 90s Loop' },
    { id: 'system', label: 'System & Learning' },
    { id: 's2', label: 'S2 Blind Critique' },
    { id: 's4', label: 'S4 Craft Patches' },
    { id: 's5', label: 'S5 Synthesis' },
    { id: 's6', label: 'S6 Blind Panel' },
    { id: 's8', label: 'S8 Final Dossier' }
  ];

  const tabsEl = document.getElementById('drawer-tabs');
  tabsEl.innerHTML = tabs.map(t => `
    <button type="button" class="drawer-tab ${state.drawerTab === t.id ? 'active' : ''}" data-dtab="${t.id}">${esc(t.label)}</button>
  `).join('');
  tabsEl.querySelectorAll('.drawer-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.drawerTab = btn.dataset.dtab;
      renderDrawer();
    });
  });

  const body = document.getElementById('drawer-body');

  if (state.drawerTab === 'overview') {
    const beats90 = Array.isArray(p.first_90_seconds) ? p.first_90_seconds : [];
    const clip = Array.isArray(p['15s_clip']) ? p['15s_clip'] : [];
    body.innerHTML = `
      <div class="detail-card">
        <h3>World, Fantasy &amp; Audience</h3>
        <p><strong>Audience:</strong> ${esc(asText(p.audience))}</p>
        <p><strong>World:</strong> ${esc(asText(p.world))}</p>
        <p><strong>Fantasy:</strong> ${esc(asText(p.fantasy))}</p>
      </div>
      <div class="detail-card">
        <h3>Signature Mechanic vs. Cosmetic Theme</h3>
        <p><strong>Signature:</strong> ${esc(asText(p.signature_mechanic))}</p>
        <p><strong>Core vs Theme:</strong> ${esc(asText(p.core_mechanic_vs_theme))}</p>
      </div>
      <div class="detail-card">
        <h3>First 90 Seconds</h3>
        <div class="beat-list">
          ${beats90.map(b => `
            <div class="beat-row">
              <span class="beat-time">${esc(b.time || b.seconds || '')}</span>
              <strong>${esc(b.action || '')}</strong> — ${esc(b.feedback || '')}
            </div>
          `).join('')}
        </div>
      </div>
      <div class="detail-card">
        <h3>Five-Minute Loop &amp; Replay Hook</h3>
        <p>${esc(asText(p.five_minute_loop))}</p>
        <p><strong>Replay Hook:</strong> ${esc(asText(p.replay_hook))}</p>
      </div>
      <div class="detail-card">
        <h3>15-Second Muted Clip Storyboard</h3>
        <div class="beat-list">
          ${clip.map((c, idx) => `
            <div class="beat-row">
              <span class="beat-time">${esc(c.seconds || `Beat ${c.beat || idx + 1}`)}</span>
              ${esc(c.visual || asText(c))}
            </div>
          `).join('')}
        </div>
      </div>
    `;
    return;
  }

  if (state.drawerTab === 'system') {
    const asf = Array.isArray(p.action_state_feedback) ? p.action_state_feedback : [];
    body.innerHTML = `
      <div class="detail-card">
        <h3>Core System Rule &amp; Learning Objective</h3>
        <p><strong>System Rule:</strong> ${esc(asText(p.system_rule))}</p>
        <p><strong>Learning Objective:</strong> ${esc(asText(p.learning_objective))}</p>
        <p><strong>Unseen Transfer Task:</strong> ${esc(asText(p.transfer_task))}</p>
      </div>
      <div class="detail-card">
        <h3>Action → State → Feedback Transitions (${asf.length})</h3>
        <div class="beat-list">
          ${asf.map(row => `
            <div class="beat-row">
              <strong>${esc(row.action)}</strong> (pre: ${esc(row.precondition)})<br>
              <em>Δ State:</em> ${esc(row.state_delta)}<br>
              <em>Feedback:</em> ${esc(row.visible_feedback)}<br>
              <em>Failure:</em> ${esc(row.failure_feedback)}
            </div>
          `).join('')}
        </div>
      </div>
      <div class="detail-card">
        <h3>Smallest Playable Prototype, Alternatives &amp; Non-Goals</h3>
        <p><strong>Prototype:</strong> ${esc(asText(p.smallest_prototype))}</p>
        <p><strong>Reuse Paths:</strong> ${esc(asText(p.reuse_paths))}</p>
        <p><strong>Alternatives:</strong> ${esc(asText(p.alternatives))}</p>
        <p><strong>Non-Goals:</strong> ${esc(asText(p.non_goals))}</p>
        <p><strong>Key Risks:</strong> ${esc(asText(p.risks))}</p>
      </div>
    `;
    return;
  }

  if (state.drawerTab === 's2') {
    const revs = (snap.stage2_reviews || []).filter(r => (r.candidate_id || r.payload?.candidate_id) === cid);
    body.innerHTML = revs.length ? revs.map(r => {
      const rp = r.payload || {};
      return `
        <div class="detail-card">
          <h3>${esc(r.role_id || rp.reviewer_id)} · Decision: ${esc(rp.decision)}</h3>
          <p><strong>Scores:</strong> ${esc(asText(rp.dimension_scores))}</p>
          <p><strong>Strongest Case:</strong> ${esc(rp.strongest_case)}</p>
          <p><strong>Strongest Objection:</strong> ${esc(rp.strongest_objection)}</p>
          <p><strong>Falsifier:</strong> ${esc(rp.falsifier)}</p>
          ${rp.repair ? `<p><strong>Repair:</strong> ${esc(asText(rp.repair))}</p>` : ''}
        </div>
      `;
    }).join('') : `<div class="empty-box">No Stage 2 reviews recorded for ${esc(cid)} yet.</div>`;
    return;
  }

  if (state.drawerTab === 's4') {
    const patches = (snap.craft_patches || []).filter(x => (x.candidate_id || x.payload?.candidate_id) === cid);
    body.innerHTML = patches.length ? patches.map(pt => {
      const pp = pt.payload || {};
      return `
        <div class="detail-card">
          <h3>${esc(pp.discipline || pt.role_id)} · Effort: ${esc(pp.effort_range_hours || 'n/a')}</h3>
          <p><strong>Preserve:</strong> ${esc(asText(pp.preserve))}</p>
          <p><strong>Additions:</strong> ${esc(asText(pp.additions))}</p>
          <p><strong>Removals:</strong> ${esc(asText(pp.removals))}</p>
          <p><strong>Affected Paths:</strong> ${esc(asText(pp.affected_paths))}</p>
          <p><strong>Acceptance Tests:</strong> ${esc(asText(pp.acceptance_tests))}</p>
          <p><strong>Risk:</strong> ${esc(asText(pp.risk))}</p>
        </div>
      `;
    }).join('') : `<div class="empty-box">No Stage 4 craft patches for ${esc(cid)} (only shortlisted survivors enter Craft Lab).</div>`;
    return;
  }

  if (state.drawerTab === 's5') {
    if (!syn) {
      body.innerHTML = `<div class="empty-box">No Stage 5 synthesis record for ${esc(cid)}.</div>`;
      return;
    }
    const sp = syn.payload || {};
    body.innerHTML = `
      <div class="detail-card">
        <h3>Synthesis Revision ${esc(syn.revision || 2)}</h3>
        <p><strong>Accepted Patches:</strong> ${esc((sp.accepted_patch_ids || []).join(', '))}</p>
        <p><strong>Rejected Patches:</strong> ${esc(asText(sp.rejected_patch_ids))}</p>
        <p><strong>Conflict Resolutions:</strong> ${esc(asText(sp.conflict_resolutions))}</p>
        <p><strong>Explicit Scope Cut:</strong> ${esc(asText(sp.explicit_scope_cut))}</p>
        <p><strong>Prototype Dependency Graph:</strong> ${esc(asText(sp.prototype_dependency_graph))}</p>
        <p><strong>Simulation Invariants:</strong> ${esc(asText(sp.expected_simulation_invariants))}</p>
      </div>
    `;
    return;
  }

  if (state.drawerTab === 's6') {
    const revs = (snap.stage6_reviews || []).filter(r => (r.candidate_id || r.payload?.candidate_id) === cid);
    body.innerHTML = revs.length ? revs.map(r => {
      const rp = r.payload || {};
      return `
        <div class="detail-card">
          <h3>${esc(r.role_id || rp.reviewer_id)} · ${esc(rp.decision)} (${esc(rp.confidence)})</h3>
          <p><strong>Dimension Scores:</strong> ${esc(asText(rp.dimension_scores))}</p>
          <p><strong>Gates:</strong> ${esc(asText(rp.gate_checks))}</p>
          <p><strong>Strongest Case:</strong> ${esc(rp.strongest_case)}</p>
          <p><strong>Strongest Objection:</strong> ${esc(rp.strongest_objection)}</p>
          <p><strong>Falsifier:</strong> ${esc(rp.falsifier)}</p>
          ${r.evidence?.length ? `<p><strong>Evidence:</strong> ${esc(asText(r.evidence))}</p>` : ''}
        </div>
      `;
    }).join('') : `<div class="empty-box">No Stage 6 blind panel reviews for ${esc(cid)} yet.</div>`;
    return;
  }

  if (state.drawerTab === 's8') {
    const dossier = (snap.final_dossiers || []).find(d => d.slug.includes(cid));
    body.innerHTML = dossier
      ? `<div class="dossier-prose" style="max-height:none;">${renderMarkdownSafe(dossier.content)}</div>`
      : `<div class="empty-box">No Stage 8 final dossier generated for ${esc(cid)} yet.</div>`;
  }
}

function syncViewTabs() {
  document.querySelectorAll('.view-tab').forEach(btn => {
    const active = btn.dataset.view === state.activeView;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function renderAll() {
  renderTopAndKpis();
  renderStageRail();
  renderSummaries();
  renderAnalytics();
  renderWorkspace();
  if (state.selectedCandidateId) renderDrawer();
}

let workspaceInitialized = false;
function applySnapshot(snapshot, isLive) {
  state.snapshot = snapshot;
  state.liveMode = isLive;

  const indicator = document.getElementById('live-indicator');
  const statusText = document.getElementById('live-status-text');
  indicator.classList.toggle('static', !isLive);
  statusText.textContent = isLive ? 'LIVE STREAM' : 'STATIC SNAPSHOT';

  renderTopAndKpis();
  renderStageRail();
  renderSummaries();
  renderAnalytics();
  // Always render on initial load; afterwards never wipe active chat/DAG/Sentinel admin inputs on background ticks
  if (!workspaceInitialized || (state.activeView !== 'agents' && state.activeView !== 'factory' && state.activeView !== 'sentinel')) {
    workspaceInitialized = true;
    renderWorkspace();
  }
  if (state.selectedCandidateId) renderDrawer();
}

function applyAgentsCatalog(payload) {
  if (!payload || !Array.isArray(payload.agents) || !payload.agents.every(isValidAgentEntry)) return false;
  state.agentsHub.serverAgents = payload.agents;
  state.agentsHub.catalogError = null;
  syncMergedAgentCatalog();
  if (state.activeView === 'agents' && !state.agentsHub.streaming) {
    renderWorkspace();
  }
  return true;
}

function openCreateAgentModal() {
  const errEl = document.getElementById('create-agent-error');
  if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
  document.getElementById('create-agent-backdrop').hidden = false;
  document.getElementById('new-agent-name')?.focus();
}

function closeCreateAgentModal() {
  document.getElementById('create-agent-backdrop').hidden = true;
}

function openByokModal() {
  const input = document.getElementById('byok-key-input');
  if (input) input.value = getSavedByokKey();
  document.getElementById('byok-backdrop').hidden = false;
}

function closeByokModal() {
  document.getElementById('byok-backdrop').hidden = true;
}

function slugifyClient(val) {
  return String(val || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

async function loadJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    const error = new Error(`Studio request failed (${res.status}).`);
    error.status = res.status;
    throw error;
  }
  return res.json();
}

function catalogUnavailableMessage(error) {
  return Number.isInteger(error?.status)
    ? `Agent catalog unavailable (HTTP ${error.status}).`
    : 'Agent catalog unavailable.';
}

async function loadAgentsCatalog(url) {
  const payload = await loadJson(url);
  if (!applyAgentsCatalog(payload)) throw new Error('Invalid agent catalog.');
}

const UNAVAILABLE = 'Unavailable';

function setTelemetry(id, text, { unavailable = false, title = '' } = {}) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.title = title;
  el.classList.toggle('is-unavailable', unavailable);
}

function upLabel(value) {
  return value === true ? 'up' : value === false ? 'down' : 'unknown';
}

// Skills lead the subtext so the count stays visible when the category breakdown is ellipsized.
function skillsSuffix(skills) {
  if (!skills) return 'Skills unavailable';
  return `${skills.total} ${skills.total === 1 ? 'skill' : 'skills'}`;
}

function renderTelemetry({ release, catalog, metrics, skills, boards, checkedAt }) {
  if (release) {
    setTelemetry('tele-release', release.sha, { title: release.subject });
    const sub = document.getElementById('tele-release-sub');
    if (release.deployedAt) {
      sub.dateTime = release.deployedAt;
      setTelemetry('tele-release-sub', `${release.age} · ${release.deployedAt}`, { title: release.deployedAt });
    } else {
      sub.removeAttribute('datetime');
      setTelemetry('tele-release-sub', 'Release time unavailable', { unavailable: true });
    }
  } else {
    setTelemetry('tele-release', UNAVAILABLE, { unavailable: true });
    document.getElementById('tele-release-sub')?.removeAttribute('datetime');
    setTelemetry('tele-release-sub', 'Release record unreachable', { unavailable: true });
  }

  if (catalog) {
    setTelemetry('tele-agents', String(catalog.total));
    const breakdown = catalog.categories
      .map(({ name, count }) => `${AGENT_CATEGORY_META[name]?.label || name} ${count}`).join(' · ');
    const agentsSub = `${skillsSuffix(skills)} · ${breakdown || 'No categories'}`;
    setTelemetry('tele-agents-sub', agentsSub, { title: agentsSub });
  } else {
    setTelemetry('tele-agents', UNAVAILABLE, { unavailable: true });
    setTelemetry('tele-agents-sub', `${skillsSuffix(skills)} · Agent catalog unreachable`, { unavailable: true });
  }

  if (metrics) {
    const pct = metrics.availability;
    setTelemetry('tele-availability', pct === null ? UNAVAILABLE : `${Math.round(pct * 10) / 10}%`, { unavailable: pct === null });
    setTelemetry('tele-services', `Gateway ${upLabel(metrics.gateway)} · Model ${upLabel(metrics.model)}`);
    const ms = metrics.latencyMs;
    setTelemetry('tele-latency', ms === null ? UNAVAILABLE : `${Math.round(ms)} ms p50`, { unavailable: ms === null });
    const queue = metrics.active === null || metrics.waiting === null
      ? 'Queue unavailable' : `Queue ${metrics.active} active · ${metrics.waiting} waiting`;
    setTelemetry('tele-queue', queue, { unavailable: metrics.active === null || metrics.waiting === null });
  } else {
    setTelemetry('tele-availability', UNAVAILABLE, { unavailable: true });
    setTelemetry('tele-services', 'Inference metrics unreachable', { unavailable: true });
    setTelemetry('tele-latency', UNAVAILABLE, { unavailable: true });
    setTelemetry('tele-queue', 'Queue unavailable', { unavailable: true });
  }

  if (boards) {
    const boardsTitle = boards.generatedAt
      ? `Open public taskboard · snapshot ${boards.generatedAt}`
      : 'Open public taskboard';
    setTelemetry('tele-boards', `${boards.open} open`, { title: boardsTitle });
    const parts = [
      `${boards.inProgress} active`,
      `${boards.needsReview} review`,
      `${boards.blocked} blocked`
    ];
    if (boards.ready > 0) parts.push(`${boards.ready} ready`);
    if (boards.untriaged > 0) parts.push(`${boards.untriaged} untriaged`);
    const boardsSub = parts.join(' · ');
    setTelemetry('tele-boards-sub', boardsSub, { title: boardsSub });
  } else {
    setTelemetry('tele-boards', UNAVAILABLE, { unavailable: true });
    setTelemetry('tele-boards-sub', 'Board snapshot unreachable', { unavailable: true });
  }
  setTelemetry('tele-checked', `Checked ${shortTime(checkedAt)}`);
}

let telemetryPending = null;
function refreshTelemetry() {
  if (telemetryPending) return telemetryPending;
  const strip = document.getElementById('telemetry-strip');
  strip?.setAttribute('aria-busy', 'true');
  setTelemetry('tele-checked', 'Refreshing…');
  telemetryPending = loadTelemetry({ metricsUrl: INFERENCE_METRICS_ENDPOINT })
    .then(renderTelemetry)
    .catch(() => setTelemetry('tele-checked', 'Telemetry unavailable', { unavailable: true }))
    .finally(() => {
      strip?.setAttribute('aria-busy', 'false');
      telemetryPending = null;
    });
  return telemetryPending;
}

function applyPlanStream(planPayload, isLive) {
  if (!planPayload || planPayload.schema !== 'sev1.studio-plan-stream.v1') return;
  const changed = state.planStream?.generated_at !== planPayload.generated_at;
  state.planStream = planPayload;
  state.planLiveMode = isLive;
  if (changed) timeline?.notify();
  updatePlanPulseBadge();
  if (state.activeView === 'liveplan') renderWorkspace();
}

function updatePlanPulseBadge() {
  const el = document.getElementById('plan-pulse-text');
  if (!el) return;
  const ps = state.planStream;
  if (!ps) {
    el.textContent = 'Plan Stream · 20s';
    return;
  }
  const intervalSec = ps.snapshot_interval_sec || 20;
  const nextAt = Date.parse(ps.next_snapshot_at || '');
  const rem = Number.isFinite(nextAt)
    ? Math.max(0, Math.ceil((nextAt - Date.now()) / 1000))
    : intervalSec;
  const modePrefix = state.planLiveMode ? 'LIVE' : 'POLL';
  el.textContent = `${modePrefix} Plan · #${ps.snapshots.at(-1)?.seq || 0} · ${rem ? `${rem}s` : 'Awaiting snapshot'}`;
}

async function fetchPlanStreamNow() {
  try {
    if (state.liveMode) applyPlanStream(await loadJson('/api/plan'), true);
  } catch (err) {
    document.getElementById('plan-pulse-text').textContent = err.message;
  }
}

let events;
function closeWorkspace() {
  events?.close();
  state.agentsHub.abortController?.abort();
  document.getElementById('studio-workspace').replaceChildren();
  window.location.reload();
}

async function lockStudio() {
  try {
    const response = await fetch('/api/session', { method: 'DELETE' });
    if (!response.ok && response.status !== 403) throw new Error('Lock failed.');
    sentinelChannel?.postMessage({ type: 'lock' });
    closeWorkspace();
  } catch {
    window.alert('Could not confirm sign-out. Close this tab and stop the local server.');
  }
}

export async function startStudio({ owner, copilot, tab, askCopilot, gpu }) {
  const hub = state.agentsHub;
  if (!owner && tab === 'liveplan') tab = 'history';
  state.activeView = Array.from(document.querySelectorAll('.view-tab')).some(button => button.dataset.view === tab)
    && (owner || ['agents', 'factory', 'history'].includes(tab)) ? tab : 'agents';
  syncViewTabs();
  refreshTelemetry();
  if (!owner) {
    hub.localCustomAgents = loadLocalCustomAgents().filter(a => a.id !== 'sentinel-monitor');
    hub.threads = loadAgentThreads();
    const skillsPromise = loadJson('./data/skills-catalog.json').catch(() => ({ skills: [] }));
    try {
      await loadAgentsCatalog('./data/agents-catalog.json');
      document.getElementById('live-status-text').textContent = 'Public catalog';
      document.getElementById('live-indicator')?.classList.remove('static');
    } catch (error) {
      hub.catalogError = catalogUnavailableMessage(error);
      syncMergedAgentCatalog();
      document.getElementById('live-status-text').textContent = 'Catalog unavailable';
      document.getElementById('live-indicator')?.classList.add('static');
    }
    applySkillsCatalog(await skillsPromise);
    const badge = document.getElementById('production-check');
    badge.hidden = false;
    const check = async () => {
      try {
        const { head, checked, deployed } = await checkProduction();
        document.getElementById('run-id-pill').textContent = `Build ${head.slice(0, 8)}${deployed ? ` · Release ${new Date(deployed).toLocaleString()}` : ''}`;
        badge.textContent = `Checked ${shortTime(checked)} · every 20s`;
      } catch {
        badge.textContent = 'Check failed · retrying in 20s';
      }
      timeline?.notify();
    };
    await check();
    setInterval(check, 20000);
    document.getElementById('footer-commit').textContent = 'Live plans and Copilot require owner access.';
    renderWorkspace();
    return;
  }

  const [snapshot, catalog, skillsCatalog, history] = await Promise.all([
    loadJson('/api/live'),
    loadJson('/api/agents'),
    loadJson('/api/skills').catch(() => ({ skills: [] })),
    copilot ? loadJson('/api/copilot') : null
  ]);
  applySkillsCatalog(skillsCatalog);
  hub.copilotAvailable = copilot;
  hub.useCopilot = copilot && askCopilot;
  if (gpu) state.sentinel.subpage = 'cloud';
  hub.copilotThreads = history?.threads || {};
  state.sentinel.unlocked = true;
  state.sentinel.adminActor = 'Verified GitHub owner';
  logSentinelAudit('SUPER_ADMIN_UNLOCKED', 'Local approval and GitHub owner verified.');
  applySnapshot(snapshot, true);
  applyAgentsCatalog(catalog);
  await fetchPlanStreamNow();
  document.getElementById('owner-lock').addEventListener('click', lockStudio);
  setInterval(updatePlanPulseBadge, 1000);
  events = new EventSource('/api/events');
  events.addEventListener('snapshot', event => applySnapshot(JSON.parse(event.data), true));
  events.addEventListener('plan', event => applyPlanStream(JSON.parse(event.data), true));
  events.addEventListener('agents', event => applyAgentsCatalog(JSON.parse(event.data)));
  events.addEventListener('locked', closeWorkspace);
  events.onerror = closeWorkspace;
  if (typeof BroadcastChannel !== 'undefined') {
    sentinelChannel = new BroadcastChannel('fogsplit-sentinel-telemetry');
    sentinelChannel.onmessage = ({ data }) => {
      if (data?.type === 'lock') return closeWorkspace();
      if (data?.type !== 'telemetry' || !data.payload) return;
      state.sentinel.liveWorldTelemetry = data.payload;
      if (state.activeView === 'sentinel' && state.sentinel.subpage === 'diagnostics') renderWorkspace();
    };
  }
}

// Wire topbar & modal controls
document.getElementById('sentinel-top-btn')?.addEventListener('click', () => {
  state.activeView = 'sentinel';
  syncViewTabs();
  renderWorkspace();
  document.querySelector('.workspace-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

document.getElementById('agent-hub-btn')?.addEventListener('click', () => {
  state.activeView = 'agents';
  syncViewTabs();
  renderWorkspace();
  document.querySelector('.workspace-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

document.getElementById('plan-pulse-btn')?.addEventListener('click', () => {
  state.activeView = 'liveplan';
  syncViewTabs();
  renderWorkspace();
  document.querySelector('.workspace-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// Create Custom Agent Modal Wiring
const nameInput = document.getElementById('new-agent-name');
const idInput = document.getElementById('new-agent-id');
let idEditedManually = false;
idInput?.addEventListener('input', () => { idEditedManually = true; });
nameInput?.addEventListener('input', () => {
  if (!idEditedManually && idInput) idInput.value = slugifyClient(nameInput.value);
});

document.getElementById('new-agent-add-factory')?.addEventListener('change', e => {
  const opts = document.getElementById('new-agent-factory-opts');
  if (opts) opts.style.display = e.target.checked ? 'grid' : 'none';
});

document.querySelectorAll('#agent-template-pills [data-template]').forEach(btn => {
  btn.addEventListener('click', () => {
    const tpl = AGENT_TEMPLATES[btn.dataset.template];
    if (!tpl) return;
    idEditedManually = false;
    document.getElementById('new-agent-name').value = tpl.name;
    document.getElementById('new-agent-id').value = slugifyClient(tpl.name);
    document.getElementById('new-agent-category').value = tpl.category;
    document.getElementById('new-agent-stages').value = tpl.stages;
    document.getElementById('new-agent-lens').value = tpl.lens;
    document.getElementById('new-agent-prompt').value = tpl.prompt;
    document.getElementById('new-agent-layer').value = String(tpl.layer);
    document.getElementById('new-agent-cost').value = String(tpl.cost);
  });
});

document.getElementById('create-agent-form')?.addEventListener('submit', async e => {
  e.preventDefault();
  const errEl = document.getElementById('create-agent-error');
  const showErr = msg => {
    if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
  };

  const name = document.getElementById('new-agent-name').value.trim();
  const id = slugifyClient(document.getElementById('new-agent-id').value || name);
  const category = document.getElementById('new-agent-category').value;
  const stages = document.getElementById('new-agent-stages').value.trim() || 'Custom';
  const lens = document.getElementById('new-agent-lens').value.trim();
  const systemPrompt = document.getElementById('new-agent-prompt').value.trim();
  const addFactory = document.getElementById('new-agent-add-factory').checked;
  const factoryLayer = addFactory ? Number(document.getElementById('new-agent-layer').value) : null;
  const factoryCost = addFactory ? Number(document.getElementById('new-agent-cost').value) || 18 : null;

  if (!name || !id || !lens || !systemPrompt) {
    showErr('Please fill in Agent Name, Role ID, Lens, and System Prompt.');
    return;
  }
  const builtInConflict = state.agentsHub.catalog.find(a => a.id === id && a.builtIn);
  if (builtInConflict || id === 'sentinel-monitor' || Object.hasOwn(Object.prototype, id)) {
    showErr(`Role ID "${id}" belongs to a built-in studio agent. Please pick a unique slug.`);
    return;
  }

  const newAgent = {
    id,
    name,
    tagline: lens.slice(0, 90),
    category,
    builtIn: false,
    stages,
    lens,
    mission: systemPrompt.slice(0, 320),
    systemPrompt,
    starterPrompts: [
      `Introduce your strategy as ${name} and propose one bold experiment.`,
      'Critique our active Studio finalists from your specialist perspective.'
    ],
    factoryLayer,
    factoryCost
  };

  const hub = state.agentsHub;
  if (state.liveMode) {
    try {
      const resp = await fetch(`${state.liveOrigin}/api/agents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newAgent)
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not save agent.');
      applyAgentsCatalog(data.catalog);
    } catch (error) {
      showErr(error.message);
      return;
    }
  } else {
    hub.localCustomAgents = [newAgent, ...hub.localCustomAgents.filter(a => a.id !== id)];
    saveLocalCustomAgents(hub.localCustomAgents);
  }

  syncMergedAgentCatalog();
  hub.selectedId = id;
  hub.categoryFilter = 'all';
  state.activeView = 'agents';
  idEditedManually = false;
  e.target.reset();
  closeCreateAgentModal();
  syncViewTabs();
  renderWorkspace();
});

document.getElementById('create-agent-close')?.addEventListener('click', closeCreateAgentModal);
document.getElementById('create-agent-cancel')?.addEventListener('click', closeCreateAgentModal);
document.getElementById('create-agent-backdrop')?.addEventListener('click', e => {
  if (e.target.id === 'create-agent-backdrop') closeCreateAgentModal();
});

// BYOK Modal Wiring
document.getElementById('byok-close')?.addEventListener('click', closeByokModal);
document.getElementById('byok-backdrop')?.addEventListener('click', e => {
  if (e.target.id === 'byok-backdrop') closeByokModal();
});
document.getElementById('byok-save')?.addEventListener('click', () => {
  setSavedByokKey(document.getElementById('byok-key-input')?.value || '');
  closeByokModal();
  if (state.activeView === 'agents') renderWorkspace();
});
document.getElementById('byok-clear')?.addEventListener('click', () => {
  setSavedByokKey('');
  const input = document.getElementById('byok-key-input');
  if (input) input.value = '';
  closeByokModal();
  if (state.activeView === 'agents') renderWorkspace();
});

document.getElementById('blind-mode-toggle').addEventListener('change', event => {
  state.blindMode = event.target.checked;
  renderAll();
});

document.getElementById('refresh-btn').addEventListener('click', async () => {
  const telemetry = refreshTelemetry();
  let liveError = null;
  if (state.liveMode) {
    try {
      applySnapshot(await loadJson('/api/live'), true);
    } catch (error) {
      liveError = error;
    }
  }
  const skillsPromise = loadJson(state.liveMode ? '/api/skills' : './data/skills-catalog.json').catch(() => ({ skills: [] }));
  try {
    await loadAgentsCatalog(state.liveMode ? '/api/agents' : './data/agents-catalog.json');
    applySkillsCatalog(await skillsPromise);
    if (!state.liveMode) {
      document.getElementById('live-status-text').textContent = 'Public catalog';
      document.getElementById('live-indicator')?.classList.remove('static');
    }
  } catch (error) {
    applySkillsCatalog(await skillsPromise);
    state.agentsHub.catalogError = catalogUnavailableMessage(error);
    syncMergedAgentCatalog();
    document.getElementById('live-status-text').textContent = state.liveMode ? error.message : 'Catalog unavailable';
    if (!state.liveMode) document.getElementById('live-indicator')?.classList.add('static');
    if (state.activeView === 'agents' && !state.agentsHub.streaming) renderWorkspace();
  }
  if (liveError) document.getElementById('live-status-text').textContent = liveError.message;
  await fetchPlanStreamNow();
  await telemetry;
});

document.getElementById('telemetry-refresh')?.addEventListener('click', () => refreshTelemetry());

document.querySelectorAll('.mini-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    state.activeAnalytics = btn.dataset.analytics;
    document.querySelectorAll('.mini-tab').forEach(b => {
      const on = b === btn;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    renderAnalytics();
  });
});

document.querySelectorAll('.view-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    state.activeView = btn.dataset.view;
    const url = new URL(location.href);
    url.searchParams.set('tab', state.activeView);
    window.history.replaceState(null, '', url);
    syncViewTabs();
    renderWorkspace();
  });
});

document.querySelectorAll('.filter-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    state.filterStatus = btn.dataset.filter;
    document.querySelectorAll('.filter-pill').forEach(b => b.classList.toggle('active', b === btn));
    renderWorkspace();
  });
});

document.getElementById('search-input').addEventListener('input', event => {
  state.searchQuery = event.target.value;
  renderWorkspace();
});

document.getElementById('drawer-close').addEventListener('click', closeDrawer);
document.getElementById('drawer-backdrop').addEventListener('click', event => {
  if (event.target.id === 'drawer-backdrop') closeDrawer();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (state.selectedCandidateId) closeDrawer();
    if (!document.getElementById('create-agent-backdrop')?.hidden) closeCreateAgentModal();
    if (!document.getElementById('byok-backdrop')?.hidden) closeByokModal();
  }
});
