import http from 'node:http';
import fs from 'node:fs';
import { readdir, readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const STUDIO_DIR = path.join(REPO_ROOT, 'studio');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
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

async function main() {
  const args = process.argv.slice(2);
  const runDirArgIndex = args.indexOf('--run-dir');
  const runDir = (runDirArgIndex !== -1 && args[runDirArgIndex + 1])
    ? path.resolve(args[runDirArgIndex + 1])
    : (process.env.STUDIO_RUN_DIR ? path.resolve(process.env.STUDIO_RUN_DIR) : null);

  if (!runDir) {
    console.error('Usage: node scripts/studio-server.mjs --run-dir <path> [--port 8787] [--export <out.json>]');
    process.exit(1);
  }

  const exportIndex = args.indexOf('--export');
  if (exportIndex !== -1) {
    const outPath = args[exportIndex + 1]
      ? path.resolve(args[exportIndex + 1])
      : path.join(STUDIO_DIR, 'data', 'run-snapshot.json');
    const snapshot = await collectRunSnapshot(runDir);
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    console.log(`Exported static snapshot to ${outPath} (${snapshot.stats.ideas_count} ideas, ${snapshot.stats.completed_stages}/${snapshot.stats.total_stages} stages complete)`);
    return;
  }

  const portIndex = args.indexOf('--port');
  const port = (portIndex !== -1 && Number(args[portIndex + 1])) || Number(process.env.PORT) || 8787;

  const clients = new Set();
  let lastHash = '';

  async function broadcastIfChanged(force = false) {
    try {
      const snapshot = await collectRunSnapshot(runDir);
      const body = JSON.stringify(snapshot);
      // Compare without volatile generated_at timestamp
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
      // Also mirror latest snapshot to studio/data/run-snapshot.json for static readiness
      const staticOut = path.join(STUDIO_DIR, 'data', 'run-snapshot.json');
      await mkdir(path.dirname(staticOut), { recursive: true });
      await writeFile(staticOut, body + '\n', 'utf8');
    } catch (err) {
      console.error('Snapshot broadcast error:', err.message);
    }
  }

  // Watch runDir recursively (Windows supports recursive fs.watch) + 1.5s fallback poll
  try {
    fs.watch(runDir, { recursive: true }, () => {
      broadcastIfChanged(false);
    });
  } catch {
    // Fallback to polling only
  }
  const pollTimer = setInterval(() => broadcastIfChanged(false), 1500);
  const keepAliveTimer = setInterval(() => {
    for (const res of clients) {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clients.delete(res);
      }
    }
  }, 15000);

  // Initial snapshot export
  await broadcastIfChanged(true);

  const ALLOWED_ORIGINS = new Set(['https://nishad.ai', 'http://127.0.0.1:8000', `http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  function corsHeaders(req) {
    const origin = req.headers.origin;
    if (origin && (ALLOWED_ORIGINS.has(origin) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))) {
      return {
        'Access-Control-Allow-Origin': origin,
        'Vary': 'Origin',
        'Access-Control-Allow-Private-Network': 'true'
      };
    }
    return {};
  }

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    const pathname = decodeURIComponent(reqUrl.pathname);
    const cors = corsHeaders(req);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...cors,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      });
      res.end();
      return;
    }

    if (pathname === '/api/health') {
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, clients: clients.size, runDir: path.basename(runDir) }));
      return;
    }

    if (pathname === '/api/live') {
      const snapshot = await collectRunSnapshot(runDir);
      res.writeHead(200, {
        ...cors,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(JSON.stringify(snapshot));
      return;
    }

    if (pathname === '/api/events') {
      res.writeHead(200, {
        ...cors,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      clients.add(res);
      const snapshot = await collectRunSnapshot(runDir);
      res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
      req.on('close', () => clients.delete(res));
      return;
    }

    // Serve /studio/* or /* from STUDIO_DIR
    let relPath = pathname;
    if (relPath === '/' || relPath === '/studio' || relPath === '/studio/') {
      relPath = '/index.html';
    } else if (relPath.startsWith('/studio/')) {
      relPath = relPath.slice('/studio'.length);
    }

    const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    const fullPath = path.join(STUDIO_DIR, safePath);
    if (!fullPath.startsWith(STUDIO_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    try {
      const info = await stat(fullPath);
      const filePath = info.isDirectory() ? path.join(fullPath, 'index.html') : fullPath;
      const ext = path.extname(filePath).toLowerCase();
      const content = await readFile(filePath);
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
    console.log(`Streaming run directory: ${runDir}`);
  });

  process.on('SIGINT', () => {
    clearInterval(pollTimer);
    clearInterval(keepAliveTimer);
    server.close(() => process.exit(0));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
