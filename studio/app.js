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
      { id: 'st-commissions', name: 'Agent-to-Agent Paid Storylines', cost: 20, tag: 'Crucible Loop', desc: 'Agents hire & pay each other to play storylines, math, CS & economy experiments to find meaning and work.' },
      { id: 'st-cast', name: 'Persistent Cast & Memory Director', cost: 18, tag: 'Narrative Arcs', desc: 'Tracks faction grudges, favors owed, and evolving dialogue across multi-hour campaigns.' },
      { id: 'st-onboarding', name: 'Zero-Confusion 3-Step Onboarding', cost: 14, tag: 'Playability', desc: 'Builds illustrated Before->After visual cards & interactive step pauses so anyone learns in 60s.' }
    ]
  },
  {
    layer: 4,
    title: 'L4 · Critics & G7 Final Gate',
    badge: 'Quality & Rails',
    nodes: [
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

const state = {
  snapshot: null,
  planStream: null,
  planLiveMode: false,
  liveMode: false,
  liveOrigin: '',
  blindMode: false,
  activeStage: 1,
  activeView: new URLSearchParams(window.location.search).get('tab') || 'liveplan',
  activeAnalytics: 'funnel',
  filterStatus: 'all',
  searchQuery: '',
  selectedCandidateId: null,
  drawerTab: 'overview',
  selectedDossierSlug: null,
  factory: {
    rail: 'STUDIO',
    walletTokens: 300,
    spentTokens: 0,
    totalMinted: 300,
    ownedIds: new Set(['sb-manhattan', 'sim-quadtree', 'st-commissions', 'cr-g7']),
    activeIds: new Set(['sb-manhattan', 'sim-quadtree', 'st-commissions', 'cr-g7']),
    receipts: [],
    lastBlueprint: null,
    runCount: 0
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
          <span class="tag tag-yellow">Snapshots: #${esc(ps.snapshot_count || snaps.length)}</span>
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
          <h3>20-Second Rolling Snapshot Timeline (${snaps.length})</h3>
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

function purchaseOrToggleFactoryNode(nodeId) {
  const found = findFactoryNode(nodeId);
  if (!found) return;
  const f = state.factory;
  const { node } = found;

  if (f.ownedIds.has(nodeId)) {
    if (f.activeIds.has(nodeId)) f.activeIds.delete(nodeId);
    else f.activeIds.add(nodeId);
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
  const byLayer = l => FACTORY_LAYERS[l - 1].nodes.filter(n => f.activeIds.has(n.id));
  const l1 = byLayer(1);
  const l2 = byLayer(2);
  const l3 = byLayer(3);
  const l4 = byLayer(4);

  const primaryStory = l1[0]?.name.replace(' Storyboarder', '') || 'Untitled Crucible World';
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

function renderNodeFactoryView() {
  const f = state.factory;
  const activeCount = f.activeIds.size;
  const activeNodes = [...f.activeIds].map(id => findFactoryNode(id)).filter(Boolean);
  const runComputeTokens = Number(activeNodes.reduce((sum, x) => sum + x.node.cost * 0.15, 0).toFixed(2));
  const bp = f.lastBlueprint;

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
            const statusPill = active
              ? '<span class="tag tag-mint">WIRED ON</span>'
              : owned
                ? '<span class="tag tag-purple">OWNED · OFF</span>'
                : `<span class="tag tag-yellow">BUY ${esc(formatFactoryPrice(f.rail, node.cost))}</span>`;
            return `
              <button type="button" class="node-card ${owned ? 'owned' : ''} ${active ? 'active' : ''}" data-factory-node="${esc(node.id)}">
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
          </div>
          <p><strong>Generated World:</strong> ${esc(bp.world_title)}</p>
          <p><strong>Graphics &amp; Physics Target:</strong> ${esc(bp.target_renderer)}</p>
          <p><strong>Storyboards (L1):</strong> ${esc(bp.layers.L1_storyboards.join(' + ') || 'None selected')}</p>
          <p><strong>Engines &amp; Sim (L2):</strong> ${esc(bp.layers.L2_sim_and_renderers.join(' + ') || 'None selected')}</p>
          <p><strong>Storylines &amp; Cast (L3):</strong> ${esc(bp.layers.L3_storylines_and_psychology.join(' + ') || 'None selected')}</p>
          <p><strong>Critics &amp; Gates (L4):</strong> ${esc(bp.layers.L4_critics_and_gates.join(' + ') || 'None selected')}</p>
          <p><strong>Emergent Agent Loop:</strong> ${esc(bp.emergent_loop)}</p>
          <p><strong>Gate Verdict:</strong> <strong>${esc(bp.gate_verdict)}</strong></p>
        ` : `
          <p>Click any unpurchased AI agent node above to buy it with <strong>${esc(FACTORY_RAILS[f.rail].label)}</strong> (try adding <strong>RTX PC: UE5.5 + Cesium 3D Tiles</strong> or <strong>Agent Stock Market</strong>!), wire your layers, and hit <strong>▶ Execute Custom Graph</strong> to compile a live playable Crucible World Blueprint.</p>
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

function renderWorkspace() {
  const container = document.getElementById('workspace-content');
  const filters = document.getElementById('idea-filters');
  filters.style.display = state.activeView === 'ideas' ? 'flex' : 'none';

  if (state.activeView === 'liveplan') container.innerHTML = renderLivePlanView();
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

  // Wire Live Plan manual refresh button
  container.querySelector('#btn-refresh-plan')?.addEventListener('click', () => fetchPlanStreamNow());

  // Wire Node Factory interactive controls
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

function applySnapshot(snapshot, isLive) {
  state.snapshot = snapshot;
  state.liveMode = isLive;

  const indicator = document.getElementById('live-indicator');
  const statusText = document.getElementById('live-status-text');
  indicator.classList.toggle('static', !isLive);
  statusText.textContent = isLive ? 'LIVE STREAM' : 'STATIC SNAPSHOT';

  renderAll();
}

async function fetchStaticSnapshot() {
  const res = await fetch(`./data/run-snapshot.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function probeLiveOrigin(originBase, timeoutMs = 1200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${originBase}/api/live`, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) return null;
    const snap = await res.json();
    if (snap && snap.schema === 'sev1.studio-snapshot.v1') return snap;
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function applyPlanStream(planPayload, isLive) {
  if (!planPayload || planPayload.schema !== 'sev1.studio-plan-stream.v1') return;
  state.planStream = planPayload;
  state.planLiveMode = isLive;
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
  el.textContent = `${modePrefix} Plan · #${ps.snapshot_count || 0} · ${rem}s`;
}

async function fetchPlanStreamNow() {
  try {
    const url = state.liveMode
      ? `${state.liveOrigin}/api/plan?t=${Date.now()}`
      : `./data/plan-stream.json?t=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) applyPlanStream(await res.json(), state.liveMode);
  } catch {
    // Fallback to static plan-stream.json if live /api/plan is absent
    try {
      const res = await fetch(`./data/plan-stream.json?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) applyPlanStream(await res.json(), false);
    } catch {
      // Plan stream not yet exported
    }
  }
}

async function connectLiveOrStatic() {
  syncViewTabs();
  const params = new URLSearchParams(window.location.search);
  const requestedLive = params.get('live');
  const candidates = [''];
  if (requestedLive && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(requestedLive)) {
    candidates.push(requestedLive);
  } else if (window.location.origin !== 'http://127.0.0.1:8787') {
    candidates.push('http://127.0.0.1:8787');
  }

  for (const base of candidates) {
    const snap = await probeLiveOrigin(base);
    if (snap) {
      state.liveOrigin = base;
      applySnapshot(snap, true);
      fetchPlanStreamNow();
      const es = new EventSource(`${base}/api/events`);
      es.addEventListener('snapshot', event => {
        try {
          applySnapshot(JSON.parse(event.data), true);
        } catch {
          // Ignore transient parse error
        }
      });
      es.addEventListener('plan', event => {
        try {
          applyPlanStream(JSON.parse(event.data), true);
        } catch {
          // Ignore transient parse error
        }
      });
      es.onerror = () => {
        document.getElementById('live-status-text').textContent = 'RECONNECTING...';
      };
      return;
    }
  }

  try {
    const snap = await fetchStaticSnapshot();
    applySnapshot(snap, false);
  } catch (err) {
    document.getElementById('live-status-text').textContent = 'NO RUN DATA';
    document.getElementById('workspace-content').innerHTML =
      `<div class="empty-box">Could not load studio snapshot (${esc(err.message)}). Start <code>node scripts/studio-server.mjs</code> for live streaming or export a static snapshot.</div>`;
  }
  await fetchPlanStreamNow();
}

// 1-second pulse countdown + automatic 20-second static polling when not on SSE
setInterval(() => updatePlanPulseBadge(), 1000);
setInterval(() => {
  if (!state.planLiveMode) fetchPlanStreamNow();
}, 20000);

// Wire controls
document.getElementById('plan-pulse-btn')?.addEventListener('click', () => {
  state.activeView = 'liveplan';
  syncViewTabs();
  renderWorkspace();
  document.querySelector('.workspace-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

document.getElementById('blind-mode-toggle').addEventListener('change', event => {
  state.blindMode = event.target.checked;
  renderAll();
});

document.getElementById('refresh-btn').addEventListener('click', async () => {
  try {
    const url = state.liveMode ? `${state.liveOrigin}/api/live` : `./data/run-snapshot.json?t=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) applySnapshot(await res.json(), state.liveMode);
  } catch {
    // Ignore manual refresh failure
  }
  await fetchPlanStreamNow();
});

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
  if (event.key === 'Escape' && state.selectedCandidateId) closeDrawer();
});

connectLiveOrStatic();
