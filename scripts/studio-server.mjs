import http from 'node:http';
import fs from 'node:fs';
import { readdir, readFile, stat, writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { createOwnerGate } from './studio-owner.mjs';
import { createCopilotBridge } from './studio-copilot.mjs';
import { createRenderPool } from './studio-render.mjs';
import { createHistory } from './studio-history.mjs';
import { fetchBoardsSnapshot } from './studio-boards.mjs';
import { serveOpsMetrics } from './studio-ops.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const STUDIO_DIR = path.join(REPO_ROOT, 'studio');
const AGENTS_ROOT = path.join(REPO_ROOT, 'sev1', 'agent-harness', 'agents');
const SKILLS_ROOT = path.join(REPO_ROOT, '.github', 'skills');
const PLAN_STREAM_OUT = path.join(STUDIO_DIR, 'data', 'plan-stream.json');
const AGENTS_CATALOG_OUT = path.join(STUDIO_DIR, 'data', 'agents-catalog.json');
const SKILLS_CATALOG_OUT = path.join(STUDIO_DIR, 'data', 'skills-catalog.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8'
};

async function safeReadJson(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function safeReadText(filePath) {
  try {
    return await readFile(filePath, 'utf8');
  } catch {
    return null;
  }
}

async function readJsonDir(dirPath) {
  const results = [];
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        const nested = await readJsonDir(full);
        results.push(...nested);
      } else if (entry.isFile() && entry.name.endsWith('.json')) {
        const parsed = await safeReadJson(full);
        if (parsed) {
          const info = await stat(full);
          results.push({ file: entry.name, relPath: full, mtimeMs: info.mtimeMs, data: parsed });
        }
      }
    }
  } catch {
    // Directory may not exist yet
  }
  return results;
}

async function readMarkdownDir(dirPath) {
  const results = [];
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        const full = path.join(dirPath, entry.name);
        const content = await safeReadText(full);
        const info = await stat(full);
        if (content !== null) {
          results.push({ file: entry.name, slug: entry.name.replace(/\.md$/, ''), mtimeMs: info.mtimeMs, content });
        }
      }
    }
  } catch {
    // Directory may not exist yet
  }
  return results;
}

async function readDecisionsLog(filePath) {
  const raw = await safeReadText(filePath);
  if (!raw) return [];
  const entries = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      entries.push(JSON.parse(trimmed));
    } catch {
      // Ignore partial line while being written
    }
  }
  return entries;
}

export async function collectRunSnapshot(runDir) {
  const manifest = await safeReadJson(path.join(runDir, 'manifest.json'));
  const briefMd = await safeReadText(path.join(runDir, 'brief.md'));
  const summaries = (await safeReadJson(path.join(runDir, 'summaries.json'))) || {};
  const decisions = await readDecisionsLog(path.join(runDir, 'decisions.jsonl'));

  const stage1Raw = await readJsonDir(path.join(runDir, 'stages', '1'));
  const stage2Raw = await readJsonDir(path.join(runDir, 'stages', '2'));
  const stage3Raw = await readJsonDir(path.join(runDir, 'stages', '3'));
  const stage4Raw = await readJsonDir(path.join(runDir, 'stages', '4'));
  const stage5Raw = await readJsonDir(path.join(runDir, 'stages', '5'));
  const stage6Raw = await readJsonDir(path.join(runDir, 'stages', '6'));
  const stage7Raw = await readJsonDir(path.join(runDir, 'stages', '7'));
  const finalDossiers = await readMarkdownDir(path.join(runDir, 'final'));

  const ideas = stage1Raw
    .filter(item => item.data && item.data.kind === 'idea')
    .map(item => ({ ...item.data, _mtimeMs: item.mtimeMs }));

  const stage2Reviews = stage2Raw
    .filter(item => !item.file.startsWith('anon') && item.data)
    .flatMap(item => {
      if (Array.isArray(item.data.reviews)) {
        return item.data.reviews.map(r => ({ ...r, _file: item.file, _mtimeMs: item.mtimeMs }));
      }
      if (item.data.kind === 'review') {
        return [{ ...item.data, _file: item.file, _mtimeMs: item.mtimeMs }];
      }
      return [];
    });

  const shortlist = stage3Raw.find(item => item.file === 'shortlist.json')?.data
    || stage2Raw.find(item => item.file === 'shortlist.json')?.data
    || null;

  const craftPatches = stage4Raw
    .filter(item => item.data && (item.data.kind === 'specialist_patch' || item.data.payload?.discipline))
    .map(item => ({ ...item.data, _file: item.file, _mtimeMs: item.mtimeMs }));

  const syntheses = stage5Raw
    .filter(item => item.data && (item.data.kind === 'synthesis' || item.data.payload?.accepted_patch_ids))
    .map(item => ({ ...item.data, _file: item.file, _mtimeMs: item.mtimeMs }));

  const stage6Reviews = stage6Raw
    .flatMap(item => {
      const list = Array.isArray(item.data?.reviews)
        ? item.data.reviews
        : Array.isArray(item.data?.payload?.reviews)
          ? item.data.payload.reviews
          : null;
      if (list) {
        return list.map(r => ({
          ...r,
          role_id: r.role_id || item.data?.role_id || item.data?.reviewer_id,
          _file: item.file,
          _mtimeMs: item.mtimeMs
        }));
      }
      if (item.data?.kind === 'review') {
        return [{ ...item.data, _file: item.file, _mtimeMs: item.mtimeMs }];
      }
      return [];
    });

  const ranking = stage7Raw.find(item => item.file === 'ranking.json')?.data || null;
  const repairHistory = stage7Raw
    .filter(item => item.file !== 'ranking.json')
    .map(item => ({ file: item.file, mtimeMs: item.mtimeMs, data: item.data }));

  // Build chronological activity feed from file mtimes + decisions
  const feed = [];
  for (const idea of ideas) {
    feed.push({
      ts: idea._mtimeMs,
      stage: 1,
      substage: idea.role_id,
      candidate_id: idea.candidate_id,
      label: `Seed submitted: ${idea.payload?.title || idea.candidate_id}`,
      detail: idea.payload?.one_sentence_pitch || ''
    });
  }
  for (const r of stage2Reviews) {
    const cid = r.candidate_id || r.payload?.candidate_id;
    const rev = r.role_id || r.payload?.reviewer_id || 'critic';
    feed.push({
      ts: r._mtimeMs,
      stage: 2,
      substage: rev,
      candidate_id: cid,
      label: `Blind screen by ${rev} on ${cid}`,
      detail: `Decision: ${r.payload?.decision || 'reviewed'}`
    });
  }
  if (shortlist) {
    feed.push({
      ts: Date.parse(shortlist.created_at || '') || Date.now(),
      stage: 3,
      substage: 'producer',
      candidate_id: (shortlist.selected_ids || []).join(', '),
      label: `Shortlist locked (${(shortlist.selected_ids || []).length} survivors)`,
      detail: shortlist.rationale || ''
    });
  }
  for (const p of craftPatches) {
    feed.push({
      ts: p._mtimeMs,
      stage: 4,
      substage: p.role_id || p.payload?.discipline || 'craft',
      candidate_id: p.candidate_id || p.payload?.candidate_id,
      label: `Craft patch (${p.payload?.discipline || p.role_id})`,
      detail: `Est. effort: ${p.payload?.effort_range_hours || 'n/a'}`
    });
  }
  for (const s of syntheses) {
    feed.push({
      ts: s._mtimeMs,
      stage: 5,
      substage: 'synthesizer',
      candidate_id: s.candidate_id,
      label: `Synthesis rev ${s.revision || 2}: ${s.payload?.title || s.candidate_id}`,
      detail: `Merged ${(s.payload?.accepted_patch_ids || []).length} patches`
    });
  }
  for (const r of stage6Reviews) {
    const cid = r.candidate_id || r.payload?.candidate_id;
    const rev = r.role_id || r.payload?.reviewer_id || 'reviewer';
    feed.push({
      ts: r._mtimeMs,
      stage: 6,
      substage: rev,
      candidate_id: cid,
      label: `Blind Stage-6 review by ${rev} on ${cid}`,
      detail: `Decision: ${r.payload?.decision || 'scored'} (${r.payload?.confidence || 'n/a'})`
    });
  }
  if (ranking) {
    feed.push({
      ts: Date.parse(ranking.computed_at || '') || Date.now(),
      stage: 7,
      substage: 'producer',
      candidate_id: 'all',
      label: `Deterministic gate & rubric scores computed`,
      detail: `${(ranking.eligible || []).length} eligible, ${(ranking.repairable || []).length} repairable, ${(ranking.rejected || []).length} rejected`
    });
  }
  for (const d of finalDossiers) {
    feed.push({
      ts: d.mtimeMs,
      stage: 8,
      substage: 'producer',
      candidate_id: d.slug,
      label: `Final dossier ready: ${d.file}`,
      detail: `${d.content.length} chars`
    });
  }
  feed.sort((a, b) => (b.ts || 0) - (a.ts || 0));

  // Derive stage statuses dynamically from artifacts if manifest lags
  const stageStatus = [
    { id: 0, key: 'brief', name: 'Brief & Snapshot', count: briefMd ? 1 : 0, expected: 1, status: briefMd ? 'done' : 'pending' },
    { id: 1, key: 'studios', name: '9 Creative Studios', count: ideas.length, expected: 9, status: ideas.length >= 9 ? 'done' : ideas.length > 0 ? 'running' : 'pending' },
    { id: 2, key: 'screen', name: 'Blind Critics + Gauge', count: stage2Reviews.length, expected: 27, status: stage2Reviews.length >= 27 ? 'done' : stage2Reviews.length > 0 ? 'running' : 'pending' },
    { id: 3, key: 'shortlist', name: 'Shortlist (Top 3)', count: shortlist ? (shortlist.selected_ids || []).length : 0, expected: 3, status: shortlist ? 'done' : 'pending' },
    { id: 4, key: 'craft', name: 'Craft & Sim Lab', count: craftPatches.length, expected: 9, status: craftPatches.length >= 9 ? 'done' : craftPatches.length > 0 ? 'running' : 'pending' },
    { id: 5, key: 'synthesis', name: 'Synthesis (Rev 2)', count: syntheses.length, expected: 3, status: syntheses.length >= 3 ? 'done' : syntheses.length > 0 ? 'running' : 'pending' },
    { id: 6, key: 'panel', name: 'Independent Panel', count: stage6Reviews.length, expected: 33, status: stage6Reviews.length >= 30 ? 'done' : stage6Reviews.length > 0 ? 'running' : 'pending' },
    { id: 7, key: 'gates', name: 'Gates & Ranking', count: ranking ? (ranking.ranked || []).length : 0, expected: 3, status: ranking ? 'done' : 'pending' },
    { id: 8, key: 'dossiers', name: 'Final Dossiers', count: finalDossiers.length, expected: 3, status: finalDossiers.length >= 2 ? 'done' : finalDossiers.length > 0 ? 'running' : 'pending' }
  ];

  const completedStages = stageStatus.filter(s => s.status === 'done').length;

  return {
    schema: 'sev1.studio-snapshot.v1',
    generated_at: new Date().toISOString(),
    run_id: manifest?.run_id || path.basename(runDir),
    mode: manifest?.mode || 'lean',
    source_revision: manifest?.source_revision || 'unknown',
    manifest,
    brief_md: briefMd,
    summaries,
    decisions,
    stages: stageStatus,
    stats: {
      completed_stages: completedStages,
      total_stages: stageStatus.length,
      ideas_count: ideas.length,
      stage2_reviews_count: stage2Reviews.length,
      shortlisted_count: shortlist ? (shortlist.selected_ids || []).length : 0,
      craft_patches_count: craftPatches.length,
      syntheses_count: syntheses.length,
      stage6_reviews_count: stage6Reviews.length,
      dossiers_count: finalDossiers.length,
      top_score: ranking?.ranked?.[0]?.weighted_score ?? null,
      disagreement_count: ranking?.disagreements?.length ?? 0
    },
    ideas,
    stage2_reviews: stage2Reviews,
    shortlist,
    craft_patches: craftPatches,
    syntheses,
    stage6_reviews: stage6Reviews,
    ranking,
    repair_history: repairHistory,
    final_dossiers: finalDossiers,
    activity_feed: feed.slice(0, 60)
  };
}

function quickHash(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function parsePlanMarkdown(md) {
  const lines = String(md || '').split(/\r?\n/);
  let title = 'Live Engineering Plan';
  const sections = [];
  const extractedTodos = [];
  let current = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('# ') && title === 'Live Engineering Plan') {
      title = line.slice(2).trim();
      continue;
    }
    if (line.startsWith('## ')) {
      if (current) sections.push(current);
      current = { heading: line.slice(3).trim(), lines: [] };
      continue;
    }
    if (current && line) {
      current.lines.push(line);
    }
    const todoMatch = line.match(/^\d+\.\s+\*\*`([^`]+)`(?:\s*\([^)]+\))?\*\*\s*[—–-]\s*(.+)$/);
    if (todoMatch) {
      extractedTodos.push({
        id: todoMatch[1],
        title: todoMatch[1].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        description: todoMatch[2].trim(),
        status: 'pending'
      });
    }
  }
  if (current) sections.push(current);

  return {
    title,
    sections: sections.map(s => ({
      heading: s.heading,
      line_count: s.lines.length,
      excerpt: s.lines.slice(0, 2).join(' ').slice(0, 220)
    })),
    extractedTodos
  };
}

async function getGitTelemetry() {
  try {
    const [{ stdout: branchOut }, { stdout: headOut }, { stdout: statusOut }] = await Promise.all([
      execFileAsync('git', ['-C', REPO_ROOT, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }),
      execFileAsync('git', ['-C', REPO_ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }),
      execFileAsync('git', ['-C', REPO_ROOT, 'status', '--short'], { encoding: 'utf8' })
    ]);
    const changedFiles = statusOut
      .split(/\r?\n/)
      .map(l => l.trimEnd())
      .filter(Boolean)
      .slice(0, 30)
      .map(l => ({ code: l.slice(0, 2).trim() || 'M', path: l.slice(3).trim() }));
    return {
      branch: branchOut.trim(),
      head: headOut.trim(),
      changed_files: changedFiles
    };
  } catch {
    return { branch: 'unknown', head: 'unknown', changed_files: [] };
  }
}

export async function collectPlanStream({ planFile, statusFile, intervalSec = 20, snapshotHistory = [], reason = 'interval' }) {
  const existing = planFile ? null : await safeReadJson(PLAN_STREAM_OUT);
  const baseHistory = snapshotHistory.length
    ? snapshotHistory
    : (Array.isArray(existing?.snapshots) ? existing.snapshots.slice(-59) : []);

  const planMd = planFile ? (await safeReadText(planFile)) : (existing?.plan_markdown || '');
  const parsed = parsePlanMarkdown(planMd);
  const statusOverride = statusFile ? await safeReadJson(statusFile) : null;
  const git = await getGitTelemetry();

  const todos = Array.isArray(statusOverride?.todos) && statusOverride.todos.length
    ? statusOverride.todos
    : parsed.extractedTodos.map(t => {
        const override = statusOverride?.todo_states?.[t.id];
        return override ? { ...t, status: override } : t;
      });

  const now = Date.now();
  const planHash = quickHash(planMd);
  const todosDone = todos.filter(t => t.status === 'done').length;
  const todosActive = todos.filter(t => t.status === 'in_progress').length;
  const nextSeq = (baseHistory.at(-1)?.seq || 0) + 1;

  const entry = {
    seq: nextSeq,
    captured_at: new Date(now).toISOString(),
    reason,
    plan_hash: planHash,
    plan_chars: (planMd || '').length,
    todos_done: todosDone,
    todos_in_progress: todosActive,
    todos_total: todos.length,
    changed_files_count: git.changed_files.length,
    head: git.head,
    note: statusOverride?.live_note || (git.changed_files.length
      ? `${git.changed_files.length} working-tree files active · ${todosDone}/${todos.length} todos done`
      : `Working tree clean at ${git.head} · ${todosDone}/${todos.length} todos done`)
  };

  const nextHistory = [...baseHistory, entry].slice(-60);

  return {
    schema: 'sev1.studio-plan-stream.v1',
    generated_at: entry.captured_at,
    snapshot_interval_sec: intervalSec,
    next_snapshot_at: new Date(now + intervalSec * 1000).toISOString(),
    plan_title: parsed.title,
    plan_hash: planHash,
    plan_markdown: planMd || '',
    sections: parsed.sections,
    todos,
    git,
    live_note: entry.note,
    snapshot_count: nextHistory.length,
    snapshots: nextHistory
  };
}

const AGENT_CATEGORIES = ['studios', 'universe', 'craft', 'review', 'coordination', 'custom'];

const DEFAULT_STARTERS_BY_CATEGORY = {
  studios: [
    'Pitch one bold 60-second viral mechanic in your world palette.',
    'How would AI agents play and pay inside your world?',
    'Give me 3 unforgettable story beats for players aged 18-40.'
  ],
  universe: [
    'Design a 5-minute playable gateway into a 5-hour persistent world.',
    'How do 4 subsystems couple together so player actions ripple across hours?',
    'Who is the most memorable recurring character in this universe and why?'
  ],
  craft: [
    'Critique the current prototype visual/audio craft and suggest 3 high-impact upgrades.',
    'What is the cheapest deterministic invariant we should verify in unit tests?',
    'How do we hit photorealistic high-craft fidelity without bloating payload?'
  ],
  review: [
    'Give your sharpest blind objection to our top finalist and a concrete repair.',
    'Audit our active Node Factory graph for exploits, pacing flaws, or retention drops.',
    'Design a falsifiable 5-player test to validate our core bet.'
  ],
  coordination: [
    'Synthesize our current ideas into a single crisp executive roadmap.',
    'Which conflicting patches or scope cuts should we make right now?'
  ],
  custom: [
    'Introduce yourself and propose your signature contribution to this studio.',
    'Evaluate our active world idea through your specialist lens.'
  ]
};

export function sanitizeAgentSlug(raw) {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function parseAgentMarkdown(md, { category = 'custom', filename = 'agent.md', builtIn = true } = {}) {
  const text = String(md || '').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const fallbackSlug = sanitizeAgentSlug(filename.replace(/\.md$/i, '')) || 'agent';

  let heading = fallbackSlug;
  let tagline = '';
  let roleId = '';
  let stages = '';
  let lens = '';
  let customCategory = '';
  let factoryLayer = null;
  let factoryCost = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('# ') && heading === fallbackSlug) {
      const full = line.slice(2).trim();
      const split = full.split(/\s+[—–-]\s+/);
      heading = split[0].trim();
      if (split.length > 1) tagline = split.slice(1).join(' — ').trim();
      continue;
    }
    const roleMatch = line.match(/^-\s*Role ID:\s*(.+)$/i);
    if (roleMatch && !roleId) { roleId = sanitizeAgentSlug(roleMatch[1]); continue; }
    const stageMatch = line.match(/^-\s*(?:Track:.*·\s*)?Stage\(s\):\s*(.+)$/i);
    if (stageMatch && !stages) { stages = stageMatch[1].trim(); continue; }
    const lensMatch = line.match(/^-\s*Lens:\s*(.+)$/i);
    if (lensMatch && !lens) { lens = lensMatch[1].trim(); continue; }
    const catMatch = line.match(/^-\s*Category:\s*(.+)$/i);
    if (catMatch && !customCategory) { customCategory = catMatch[1].trim().toLowerCase(); continue; }
    const layerMatch = line.match(/^-\s*Factory Layer:\s*(\d+)/i);
    if (layerMatch) { factoryLayer = Number(layerMatch[1]); continue; }
    const costMatch = line.match(/^-\s*Factory Cost:\s*(\d+(?:\.\d+)?)/i);
    if (costMatch) { factoryCost = Number(costMatch[1]); continue; }
  }

  // Extract ## Mission section (or first body paragraph)
  let mission = '';
  const missionMatch = text.match(/##\s+(?:Mission|System Prompt|Persona)\s*\r?\n([\s\S]*?)(?=\r?\n##\s+|$)/i);
  if (missionMatch) {
    mission = missionMatch[1].trim().replace(/\s+/g, ' ').slice(0, 420);
  }
  if (!mission) {
    const bodyLines = lines.filter(l => l.trim() && !l.trim().startsWith('#') && !l.trim().startsWith('- '));
    mission = bodyLines.slice(0, 3).join(' ').replace(/\s+/g, ' ').slice(0, 360);
  }

  const effectiveCat = AGENT_CATEGORIES.includes(customCategory)
    ? customCategory
    : (AGENT_CATEGORIES.includes(category) ? category : 'custom');

  // Compact system prompt preserving the agent's real Markdown specification within ~1800 chars
  const systemPrompt = text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim()
    .slice(0, 1850);

  const roleStarters = (roleId || fallbackSlug) === 'story-creative'
    ? [
        'Pitch a midnight Manhattan surge heist where Kestrel & Vulture agents bet against each other.',
        'Turn a monsoon power-grid blackout in Pune into a 3-beat heist & community trust storyline.',
        'Invent a stock-market riddle that forces Steward and Vulture to cooperate.'
      ]
    : (DEFAULT_STARTERS_BY_CATEGORY[effectiveCat] || DEFAULT_STARTERS_BY_CATEGORY.custom);

  return {
    id: roleId || fallbackSlug,
    name: heading,
    tagline: tagline || lens.slice(0, 90),
    category: effectiveCat,
    builtIn,
    stages: stages || (builtIn ? 'All' : 'Custom'),
    lens: lens || tagline || 'Specialist studio agent',
    mission,
    systemPrompt,
    starterPrompts: roleStarters,
    factoryLayer: factoryLayer && factoryLayer >= 1 && factoryLayer <= 4 ? factoryLayer : null,
    factoryCost: Number.isFinite(factoryCost) ? factoryCost : null
  };
}

export function formatCustomAgentMarkdown(spec) {
  const id = sanitizeAgentSlug(spec.id || spec.name);
  if (!id || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(id)) {
    throw new Error('Invalid agent slug: use lowercase letters, numbers, and hyphens.');
  }
  const name = String(spec.name || '').trim().slice(0, 80);
  if (!name) throw new Error('Agent name is required.');
  const category = AGENT_CATEGORIES.includes(spec.category) ? spec.category : 'custom';
  const lens = String(spec.lens || '').trim().slice(0, 260) || 'Custom Creative Intelligence Specialist';
  const stages = String(spec.stages || 'Custom').trim().slice(0, 40);
  const tagline = String(spec.tagline || lens.slice(0, 80)).trim().slice(0, 120);
  const systemPrompt = String(spec.systemPrompt || spec.mission || '').trim().slice(0, 4000);
  if (!systemPrompt) throw new Error('System prompt / instructions are required.');

  const meta = [
    `# ${name} — ${tagline}`,
    `- Role ID: ${id}`,
    `- Category: ${category}`,
    `- Stage(s): ${stages}`,
    `- Lens: ${lens}`
  ];
  if (spec.factoryLayer >= 1 && spec.factoryLayer <= 4) {
    meta.push(`- Factory Layer: ${Number(spec.factoryLayer)}`);
    meta.push(`- Factory Cost: ${Math.max(1, Number(spec.factoryCost) || 15)}`);
  }

  return `${meta.join('\n')}\n\n## Mission\n${systemPrompt}\n`;
}

export async function collectAgentCatalog(agentsRoot = AGENTS_ROOT, customDir = null) {
  const agents = [];
  for (const cat of AGENT_CATEGORIES) {
    if (cat === 'custom' && !customDir) continue;
    const dir = cat === 'custom' ? customDir : path.join(agentsRoot, cat);
    let entries = [];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const content = await safeReadText(path.join(dir, entry.name));
      if (!content) continue;
      agents.push(parseAgentMarkdown(content, {
        category: cat,
        filename: entry.name,
        builtIn: cat !== 'custom'
      }));
    }
  }
  return {
    schema: 'sev1.studio-agents.v1',
    generated_at: new Date().toISOString(),
    count: agents.length,
    categories: AGENT_CATEGORIES,
    agents
  };
}

export function parseSkillMarkdown(md, { slug = 'skill' } = {}) {
  const text = String(md || '').replace(/^\uFEFF/, '');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  const fields = {};
  let body = text.trim();
  if (match) {
    for (const rawLine of match[1].split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const entry = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
      if (entry) {
        fields[entry[1]] = entry[2].trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
      }
    }
    body = match[2].trim();
  }
  const id = sanitizeAgentSlug(fields.name || slug) || 'skill';
  const headingMatch = body.match(/^#\s+(.+)$/m);
  const title = headingMatch ? headingMatch[1].trim() : id;
  const description = String(fields.description || title).trim().slice(0, 420);
  return {
    id,
    name: fields.name || id,
    title,
    description,
    path: `.github/skills/${id}/SKILL.md`,
    body
  };
}

export async function collectSkillCatalog(skillsRoot = SKILLS_ROOT) {
  const skills = [];
  let entries = [];
  try {
    entries = await readdir(skillsRoot, { withFileTypes: true });
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const content = await safeReadText(path.join(skillsRoot, entry.name, 'SKILL.md'));
    if (!content) continue;
    skills.push(parseSkillMarkdown(content, { slug: entry.name }));
  }
  return {
    schema: 'sev1.studio-skills.v1',
    generated_at: new Date().toISOString(),
    count: skills.length,
    skills
  };
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Request body too large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

const LOCAL_BOARDS_REDIRECTS = new Map([
  ['/', '/studio/'],
  ['/studio', '/studio/'],
  ['/studio/boards', '/studio/boards/'],
  ['/studio/ops', '/studio/ops/'],
  ['/fogsplit', '/fogsplit/']
]);

function createProxyAbortError() {
  const err = new Error('Proxy request aborted');
  err.name = 'AbortError';
  return err;
}

export async function proxyAgentChat(messages, {
  fetchImpl = fetch,
  signal,
  targets = [
    { url: 'http://127.0.0.1:8082/v1/chat/completions', headers: { 'Content-Type': 'application/json' }, payload: { messages, stream: true, temperature: 0.7 } },
    { url: 'http://127.0.0.1:8095/chat', headers: { 'Content-Type': 'application/json', 'Origin': 'https://nishad.ai' }, payload: { mode: 'chat', messages } },
    { url: 'https://nishad-ai-laptop.nishad-dawkhar94.workers.dev', headers: { 'Content-Type': 'application/json', 'Origin': 'https://nishad.ai' }, payload: { mode: 'chat', messages } }
  ]
} = {}) {
  for (const t of targets) {
    if (signal?.aborted) throw createProxyAbortError();
    try {
      const resp = await fetchImpl(t.url, {
        method: 'POST',
        headers: t.headers,
        body: JSON.stringify(t.payload),
        ...(signal ? { signal } : {})
      });
      if (signal?.aborted) {
        await resp.body?.cancel?.().catch(() => {});
        throw createProxyAbortError();
      }
      if (resp.ok && resp.body) {
        return {
          status: 200,
          contentType: resp.headers.get('content-type') || 'text/event-stream; charset=utf-8',
          body: resp.body
        };
      }
      if (resp.status === 429) {
        const rawBody = await resp.text().catch(() => '');
        if (signal?.aborted) throw createProxyAbortError();
        const retryAfter = resp.headers.get('retry-after');
        const contentType = rawBody
          ? (resp.headers.get('content-type') || 'application/json; charset=utf-8')
          : 'application/json; charset=utf-8';
        return {
          status: 429,
          contentType,
          retryAfter,
          textBody: rawBody || JSON.stringify({ error: 'rate_limited' })
        };
      }
      await resp.body?.cancel?.().catch(() => {});
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') {
        throw err?.name === 'AbortError' ? err : createProxyAbortError();
      }
      // Try next target
    }
  }
  return {
    status: 503,
    contentType: 'application/json; charset=utf-8',
    textBody: JSON.stringify({ error: 'Local loopback LLM (8082/8095) is not running.' })
  };
}

export async function handleAgentChatProxy(req, res, {
  readJson = readJsonBody,
  proxy = proxyAgentChat,
  ownerSignal
} = {}) {
  const closed = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) closed.abort();
  };
  res.on('close', onClose);
  const signal = ownerSignal ? AbortSignal.any([ownerSignal, closed.signal]) : closed.signal;

  try {
    if (signal.aborted) return;
    const body = await readJson(req, 128 * 1024);
    if (signal.aborted) return;
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (!messages.length) throw new Error('messages array required');

    const proxied = await proxy(messages, { signal });
    if (signal.aborted) {
      await proxied.body?.cancel?.().catch(() => {});
      return;
    }
    if (proxied.status !== 200) {
      const headers = {
        'Content-Type': proxied.contentType,
        'Cache-Control': 'no-store'
      };
      if (proxied.retryAfter) {
        headers['Retry-After'] = proxied.retryAfter;
        headers['Access-Control-Expose-Headers'] = 'Retry-After';
      }
      res.writeHead(proxied.status, headers);
      res.end(proxied.textBody);
      return;
    }
    res.writeHead(200, {
      'Content-Type': proxied.contentType,
      'Cache-Control': 'no-cache, no-transform'
    });
    if (typeof proxied.body?.getReader === 'function') {
      const reader = proxied.body.getReader();
      const onAbort = () => {
        reader.cancel().catch(() => {});
      };
      signal.addEventListener('abort', onAbort, { once: true });
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done || signal.aborted || res.destroyed) break;
          res.write(value);
        }
      } finally {
        signal.removeEventListener('abort', onAbort);
        reader.releaseLock();
      }
    } else {
      for await (const chunk of proxied.body) {
        if (signal.aborted || res.destroyed) break;
        res.write(chunk);
      }
    }
    if (!signal.aborted && !res.destroyed) res.end();
  } catch (err) {
    if (signal.aborted || err?.name === 'AbortError' || res.destroyed || res.writableEnded) {
      if (!res.destroyed && !res.writableEnded) res.destroy();
      return;
    }
    if (res.headersSent) return res.destroy();
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: err.message }));
  } finally {
    res.off('close', onClose);
    if (signal.aborted && !res.writableEnded && !res.destroyed) {
      res.destroy();
    }
  }
}

export function resolveLocalStudioAsset(pathname) {
  if (typeof pathname !== 'string') return null;
  if (LOCAL_BOARDS_REDIRECTS.has(pathname)) {
    return { redirect: LOCAL_BOARDS_REDIRECTS.get(pathname) };
  }
  if (pathname === '/studio/data/boards.json') {
    return { boardsSnapshot: true };
  }
  // Like Studio itself the shell has no data. The owner cookie is scoped to /api/.
  if (pathname === '/studio/ops/') return { asset: '/scripts/studio-ops.html' };
  if (pathname === '/studio/ops/ops.js') return { asset: '/scripts/studio-ops.js' };
  const asset = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  const allowed = asset === '/deployment.js'
    || /^\/(studio|fogsplit)\/[\w-]+\.(html|js|css)$/.test(asset)
    || /^\/studio\/boards\/(index\.html|boards\.js|boards\.css)$/.test(asset)
    || /^\/sev1\/assets\/(models|hdri|textures)\/[\w-]+\.(glb|hdr|jpg|png)$/.test(asset);
  return allowed ? { asset } : null;
}

export async function loadLocalBoardsSnapshot({
  repoRoot = REPO_ROOT,
  fetchSnapshot = fetchBoardsSnapshot
} = {}) {
  // Only read usable built public Pages artifacts under _site/; skip unavailable snapshots so local Studio retries live fetch.
  const builtPath = path.join(repoRoot, '_site', 'studio', 'data', 'boards.json');
  const built = await safeReadJson(builtPath);
  if (built && built.schema === 'nishad.studio-boards.v1' && built.source && built.source !== 'unavailable') {
    return built;
  }
  return fetchSnapshot();
}

export function createLocalBoardsCache({
  loadSnapshot = loadLocalBoardsSnapshot,
  ttlMs = 60000,
  now = () => Date.now()
} = {}) {
  let cached = null;
  let cachedAt = 0;
  let inFlight = null;

  return async function getCachedLocalBoardsSnapshot() {
    if (cached && now() - cachedAt < ttlMs) {
      return cached;
    }
    if (!inFlight) {
      let pending;
      try {
        pending = Promise.resolve(loadSnapshot());
      } catch (error) {
        return Promise.reject(error);
      }
      inFlight = pending.then(
        snapshot => {
          cached = snapshot;
          cachedAt = now();
          inFlight = null;
          return snapshot;
        },
        error => {
          inFlight = null;
          throw error;
        }
      );
    }
    return inFlight;
  };
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = flag => {
    const idx = args.indexOf(flag);
    return (idx !== -1 && args[idx + 1]) ? args[idx + 1] : null;
  };

  const runDirArg = getArg('--run-dir') || process.env.STUDIO_RUN_DIR || null;
  const runDir = runDirArg ? path.resolve(runDirArg) : null;
  const planFileArg = getArg('--plan-file') || process.env.STUDIO_PLAN_FILE || null;
  const planFile = planFileArg ? path.resolve(planFileArg) : null;
  const statusFileArg = getArg('--plan-status') || process.env.STUDIO_PLAN_STATUS || null;
  const statusFile = statusFileArg ? path.resolve(statusFileArg) : null;
  const intervalSec = Math.max(5, Number(getArg('--snapshot-interval') || process.env.STUDIO_SNAPSHOT_INTERVAL || 20));

  if (args.includes('--export-agents')) {
    const catalog = await collectAgentCatalog();
    await mkdir(path.dirname(AGENTS_CATALOG_OUT), { recursive: true });
    await writeFile(AGENTS_CATALOG_OUT, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
    console.log(`Exported agent catalog to ${AGENTS_CATALOG_OUT} (${catalog.count} agents)`);
    if (!runDir && !planFile) return;
  }

  const exportIndex = args.indexOf('--export');
  if (exportIndex !== -1 && runDir) {
    const outPath = args[exportIndex + 1] && !args[exportIndex + 1].startsWith('--')
      ? path.resolve(args[exportIndex + 1])
      : path.join(STUDIO_DIR, 'data', 'run-snapshot.json');
    const snapshot = await collectRunSnapshot(runDir);
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    console.log(`Exported static snapshot to ${outPath} (${snapshot.stats.ideas_count} ideas, ${snapshot.stats.completed_stages}/${snapshot.stats.total_stages} stages complete)`);
    if (!args.includes('--export-plan')) return;
  }

  const exportPlanIndex = args.indexOf('--export-plan');
  if (exportPlanIndex !== -1) {
    const outPath = args[exportPlanIndex + 1] && !args[exportPlanIndex + 1].startsWith('--')
      ? path.resolve(args[exportPlanIndex + 1])
      : PLAN_STREAM_OUT;
    const planPayload = await collectPlanStream({ planFile, statusFile, intervalSec, reason: 'export' });
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, JSON.stringify(planPayload, null, 2) + '\n', 'utf8');
    console.log(`Exported live plan stream to ${outPath} (${planPayload.snapshot_count} snapshots, ${planPayload.todos.length} todos)`);
    return;
  }

  const port = Number(getArg('--port') || process.env.PORT || 8787);
  const ownerId = process.env.STUDIO_OWNER_ID;
  if (!/^[1-9]\d+$/.test(ownerId)) throw new Error('Set STUDIO_OWNER_ID to the trusted numeric GitHub owner ID.');
  const directory = path.join(process.env.LOCALAPPDATA || homedir(), '.nishad-studio', ownerId);
  const customDir = path.join(directory, 'agents');
  const copilot = args.includes('--copilot');
  const authorize = createOwnerGate({ port, ownerId, copilot });
  const copilotChat = copilot && createCopilotBridge(directory);
  const history = createHistory(directory, { copilot });
  const renderPool = createRenderPool({
    enabled: args.includes('--gpu'), fleet: process.env.STUDIO_GPU_FLEET,
    stack: process.env.STUDIO_GPU_STACK, region: process.env.STUDIO_GPU_REGION,
    hourly: process.env.STUDIO_GPU_HOURLY_USD, idle: process.env.STUDIO_GPU_IDLE_USD, fees: process.env.STUDIO_GPU_FEES_USD
  });

  const clients = new Set();
  let lastHash = '';
  let planHistory = [];
  let latestPlanPayload = null;
  let latestAgentsCatalog = null;
  let latestSkillsCatalog = null;

  async function refreshSkillsCatalog() {
    try {
      latestSkillsCatalog = await collectSkillCatalog();
    } catch (err) {
      console.error('Skills catalog refresh error:', err.message);
    }
    return latestSkillsCatalog || { schema: 'sev1.studio-skills.v1', count: 0, skills: [] };
  }

  async function refreshAndBroadcastAgents() {
    try {
      const catalog = await collectAgentCatalog(AGENTS_ROOT, customDir);
      latestAgentsCatalog = catalog;
      const body = JSON.stringify(catalog);
      const sse = `event: agents\ndata: ${body}\n\n`;
      for (const res of clients) {
        try {
          res.write(sse);
        } catch {
          clients.delete(res);
        }
      }
      return catalog;
    } catch (err) {
      console.error('Agent catalog refresh error:', err.message);
      return latestAgentsCatalog;
    }
  }

  async function broadcastIfChanged(force = false) {
    if (!runDir) return;
    try {
      const snapshot = await collectRunSnapshot(runDir);
      const body = JSON.stringify(snapshot);
      const fingerprint = body.replace(/"generated_at":"[^"]+"/, '');
      if (!force && fingerprint === lastHash) return;
      lastHash = fingerprint;
      const payload = `event: snapshot\ndata: ${body}\n\n`;
      for (const res of clients) {
        try {
          res.write(payload);
        } catch {
          clients.delete(res);
        }
      }
    } catch (err) {
      console.error('Snapshot broadcast error:', err.message);
    }
  }

  async function broadcastPlanSnapshot(reason = 'interval') {
    try {
      const planPayload = await collectPlanStream({
        planFile,
        statusFile,
        intervalSec,
        snapshotHistory: planHistory,
        reason
      });
      planHistory = planPayload.snapshots;
      latestPlanPayload = planPayload;
      await history.record(planPayload);
      const body = JSON.stringify(planPayload);
      const sse = `event: plan\ndata: ${body}\n\n`;
      for (const res of clients) {
        try {
          res.write(sse);
        } catch {
          clients.delete(res);
        }
      }
    } catch (err) {
      console.error('Plan snapshot broadcast error:', err.message);
    }
  }

  if (runDir) {
    try {
      fs.watch(runDir, { recursive: true }, () => {
        broadcastIfChanged(false);
      });
    } catch {
      // Fallback to polling only
    }
  }
  if (planFile) {
    try {
      fs.watch(path.dirname(planFile), (_ev, filename) => {
        if (!filename || filename === path.basename(planFile) || (statusFile && filename === path.basename(statusFile))) {
          broadcastPlanSnapshot('file-change');
        }
      });
    } catch {
      // Interval ticker still runs every 20s
    }
  }

  const pollTimer = setInterval(() => broadcastIfChanged(false), 1500);
  const planTicker = setInterval(() => broadcastPlanSnapshot('20s-snapshot'), intervalSec * 1000);
  const keepAliveTimer = setInterval(() => {
    for (const res of clients) {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clients.delete(res);
      }
    }
  }, 15000);

  await broadcastIfChanged(true);
  await broadcastPlanSnapshot('startup');
  await refreshAndBroadcastAgents();
  await refreshSkillsCatalog();

  const getLocalBoardsSnapshot = createLocalBoardsCache();

  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const pathname = (req.url || '/').split('?')[0];
    let ownerSignal;
    if (pathname.startsWith('/api/')) {
      ownerSignal = await authorize(req, res, pathname, readJsonBody);
      if (!ownerSignal) return;
      if (pathname === '/api/ops') return serveOpsMetrics(req, res, ownerSignal);
      const historyRoute = {
        'GET /api/history': 'feed', 'GET /api/history/commit': 'commit', 'POST /api/history/summary': 'summary'
      }[`${req.method} ${pathname}`];
      if (historyRoute) {
        try {
          const params = req.method === 'POST' ? await readJsonBody(req, 512) :
            Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams);
          const result = await history.request(historyRoute, params, ownerSignal);
          if (ownerSignal.aborted) return res.writeHead(401).end();
          res.writeHead(result.status, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify(result.body));
        } catch {
          return res.writeHead(400, { 'Content-Type': 'application/json' }).end('{"error":"Invalid history request."}');
        }
      }
      if (pathname === '/api/render-pool' && req.method === 'POST') {
        try {
          const result = await renderPool(await readJsonBody(req, 1024), ownerSignal);
          res.writeHead(result.status, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify(result.body));
        } catch {
          return res.writeHead(400).end('Invalid render request.');
        }
      }
      if (pathname === '/api/copilot') {
        if (!copilotChat) return res.writeHead(503).end('Copilot disabled');
        const skillsCatalog = req.method === 'POST' ? await refreshSkillsCatalog() : (latestSkillsCatalog || await refreshSkillsCatalog());
        return copilotChat(req, res, {
          readJson: readJsonBody,
          agents: latestAgentsCatalog.agents,
          skills: skillsCatalog.skills,
          ownerSignal
        });
      }
    }

    if (pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        ok: true,
        clients: clients.size,
        runDir: runDir ? path.basename(runDir) : null,
        planStreaming: Boolean(planFile),
        snapshotIntervalSec: intervalSec,
        planSnapshots: planHistory.length,
        agentCount: latestAgentsCatalog?.count || 0
      }));
      return;
    }

    if (pathname === '/api/agents' && req.method === 'GET') {
      const catalog = await refreshAndBroadcastAgents();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(catalog));
      return;
    }

    if (pathname === '/api/skills' && req.method === 'GET') {
      const skillsCatalog = await refreshSkillsCatalog();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(skillsCatalog));
      return;
    }

    if (pathname === '/api/agents' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const slug = sanitizeAgentSlug(body.id || body.name);
        if (!slug) throw new Error('Agent name or valid slug is required.');
        const existing = latestAgentsCatalog || await collectAgentCatalog();
        const conflict = existing.agents.find(a => a.id === slug && a.builtIn);
        if (conflict) {
          res.writeHead(409, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: `Cannot overwrite built-in studio agent "${slug}". Choose a distinct ID.` }));
          return;
        }
        const md = formatCustomAgentMarkdown({ ...body, id: slug });
        await mkdir(customDir, { recursive: true, mode: 0o700 });
        await writeFile(path.join(customDir, `${slug}.md`), md, { mode: 0o600 });
        const catalog = await refreshAndBroadcastAgents();
        const created = catalog.agents.find(a => a.id === slug);
        res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, agent: created, catalog }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }

    if (pathname.startsWith('/api/agents/') && req.method === 'DELETE') {
      try {
        const slug = sanitizeAgentSlug(pathname.slice('/api/agents/'.length));
        if (!slug) throw new Error('Missing agent ID');
        const target = path.join(customDir, `${slug}.md`);
        await unlink(target);
        const catalog = await refreshAndBroadcastAgents();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, deleted: slug, catalog }));
      } catch (err) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Custom agent not found or protected.' }));
      }
      return;
    }

    if (pathname === '/api/agent-chat' && req.method === 'POST') {
      await handleAgentChatProxy(req, res, { readJson: readJsonBody, proxy: proxyAgentChat, ownerSignal });
      return;
    }

    if (pathname === '/api/plan') {
      if (!latestPlanPayload) await broadcastPlanSnapshot('on-demand');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(JSON.stringify(latestPlanPayload));
      return;
    }

    if (pathname === '/api/live') {
      const snapshot = runDir ? await collectRunSnapshot(runDir)
        : await safeReadJson(path.join(STUDIO_DIR, 'data', 'run-snapshot.json')) || await collectRunSnapshot(directory);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(JSON.stringify(snapshot));
      return;
    }

    if (pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      clients.add(res);
      const close = () => {
        clients.delete(res);
        res.end('event: locked\ndata: {}\n\n');
      };
      ownerSignal.addEventListener('abort', close, { once: true });
      res.on('close', () => {
        clients.delete(res);
        ownerSignal.removeEventListener('abort', close);
      });
      if (runDir) {
        const snapshot = await collectRunSnapshot(runDir);
        res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
      }
      if (latestPlanPayload) {
        res.write(`event: plan\ndata: ${JSON.stringify(latestPlanPayload)}\n\n`);
      }
      if (latestAgentsCatalog) {
        res.write(`event: agents\ndata: ${JSON.stringify(latestAgentsCatalog)}\n\n`);
      }
      return;
    }

    // Never serve the working tree, live snapshots, or any private checkpoint as a static file.
    const route = resolveLocalStudioAsset(pathname);
    if (!route) {
      return res.writeHead(404).end('Not found');
    }
    if (route.redirect) {
      return res.writeHead(302, { Location: route.redirect }).end();
    }
    if (pathname.startsWith('/studio/ops/')) {
      if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
      res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    }
    if (route.boardsSnapshot) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return res.writeHead(405).end('Method Not Allowed');
      }
      const snapshot = await getLocalBoardsSnapshot();
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(req.method === 'HEAD' ? '' : JSON.stringify(snapshot));
      return;
    }
    try {
      const ext = path.extname(route.asset).toLowerCase();
      const content = await readFile(path.join(REPO_ROOT, route.asset));
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`Game AI Studio live server listening at http://127.0.0.1:${port}/studio/`);
    if (runDir) console.log(`Streaming run directory: ${runDir}`);
    if (planFile) console.log(`Streaming private plan snapshots every ${intervalSec}s.`);
    console.log(`Owner approval required in this terminal. Copilot: ${copilot ? 'text only' : 'off'}.`);
  });

  process.on('SIGINT', () => {
    clearInterval(pollTimer);
    clearInterval(planTicker);
    clearInterval(keepAliveTimer);
    server.close(() => process.exit(0));
  });
}

if (process.argv[1] && path.toNamespacedPath(path.resolve(process.argv[1])) === path.toNamespacedPath(fileURLToPath(import.meta.url))) {
  await main();
}
