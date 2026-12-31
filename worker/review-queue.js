import { blockFollowup, listsItems, processJob } from './review-actions.js';
import { marker, PREFIX, readPR } from './review-data.js';
import { ownerHeld } from './review-gate.js';
import { analytics, cacheMetrics, health } from './review-metrics.js';
import { DAY, enabled, REPO, runtime, TICK } from './review-runtime.js';

const LEASE = 120_000;
// Preserve the failed job's evidence. A bounded final stage can report the
// failure even when the last attempt died or tripped a dependency circuit. A
// merged batch may own a marked issue whose number was never saved.
const notify = `attempts>=5 AND stage IN ('agent','batch') AND (json_extract(progress,'$.issue') IS NOT NULL OR
  (json_extract(progress,'$.key') IS NOT NULL AND json_extract(progress,'$.base')='master'))`;
const recover = `state=CASE WHEN attempts<5 OR (${notify}) THEN 'queued' ELSE 'dead' END,
  stage=CASE WHEN ${notify} THEN 'notify' ELSE stage END,
  attempts=CASE WHEN ${notify} THEN 0 ELSE attempts END,lease=0`;

function authority(pr) {
  const revision = c => [c.fullDatabaseId, c.updatedAt, c.isMinimized, c.state];
  const feedback = c => !(c.author?.login === 'Nishad94' && c.body.startsWith(PREFIX) &&
    c.body.includes('<!-- review-dispatch:v1 '));
  return JSON.stringify([pr.number, pr.state, pr.headRefName, pr.headRefOid, pr.baseRefName, pr.baseRef?.target?.oid, pr.title, pr.body,
    pr.author?.login, pr.labels.nodes, pr.reviewDecision, pr.reviewRequests?.totalCount, pr.opinions, pr.reviews.map(revision),
    pr.comments.filter(feedback).map(revision), pr.linked,
    pr.threads.map(t => [t.id, t.isResolved, t.comments.filter(feedback).map(revision)]),
    [...pr.findings].map(([id, f]) => [id, f.revision])]);
}

export async function runOne(env, id, now = Date.now()) {
  if (!enabled(env) || !env.GITHUB_DISPATCH_TOKEN) return;
  const ctx = await runtime(env, now).load();
  if (ctx.control.github_until > now || ctx.control.d1_until > now) {
    await ctx.flush();
    return;
  }
  const job = await ctx.one(`UPDATE dispatch_jobs SET state='leased',dirty=0,lease=?,attempts=attempts+1
    WHERE id=? AND state='queued' AND due<=? AND NOT EXISTS
      (SELECT 1 FROM dispatch_jobs j WHERE j.pr=dispatch_jobs.pr AND j.state='leased')
    RETURNING *`, now + LEASE, id, now);
  if (!job) return;
  const fence = ` WHERE id=? AND state='leased' AND lease=? RETURNING id`;
  const targets = new Map();
  ctx.watch = pr => targets.set(pr.number, authority(pr));
  ctx.guard = async path => {
    // Generation and Git Data writes can take several network round trips.
    // Refresh the source and any repair PR, including non-closing issue holds.
    for (const [number, initial] of targets) {
      const current = await readPR(ctx, number);
      if (!current?.findings || authority(current) !== initial ||
          (path === `pulls/${number}/merge` && (current.mergeable !== 'MERGEABLE' || current.mergeStateStatus !== 'CLEAN'))) {
        throw Object.assign(new Error('Authorization changed'), { deferred: true });
      }
    }
    const issueNumber = Number(path.match(/^issues\/(\d+)(?:\/|$)/)?.[1]);
    if (issueNumber && !targets.has(issueNumber)) {
      const issue = await ctx.api(`issues/${issueNumber}`);
      if (issue.number !== issueNumber || issue.pull_request || issue.state !== 'open' || ownerHeld(issue) ||
          !issue.labels?.some(l => l.name === 'review-followup') ||
          (ctx.issueLabels && JSON.stringify(issue.labels.map(l => l.name)) !== ctx.issueLabels) ||
          issue.user?.login !== 'Nishad94' || !ctx.issueKey || !issue.body?.includes(marker(ctx.issueKey)) ||
          !listsItems(issue.body, ctx.issueItems)) {
        throw Object.assign(new Error('Follow-up changed'), { deferred: true });
      }
    }
    if (Date.now() >= job.lease || !await ctx.one(`SELECT id FROM dispatch_jobs WHERE id=? AND lease=? AND state='leased'`, id, job.lease)) {
      throw new Error('Expired lease');
    }
  };
  ctx.save = async (stage, progress) => {
    if (!await ctx.one(`UPDATE dispatch_jobs SET stage=?,progress=?${fence}`, stage, JSON.stringify(progress), id, job.lease)) {
      throw new Error('Lost lease');
    }
  };
  ctx.terminal = async (outcome, extra) => {
    if (['reconcile','notify'].includes(job.stage)) return;
    job.progress = { ...job.progress, ...extra, outcome };
    if (!await ctx.one(`UPDATE dispatch_jobs SET stage='reconcile',progress=?,attempts=1${fence}`,
      JSON.stringify(job.progress), id, job.lease)) throw new Error('Lost lease');
    job.stage = 'reconcile';
    job.attempts = 1;
    const { key, items } = job.progress;
    if (!key || !items?.length) return;
    // Stop every queued or previewed member of this repair batch before any stop is announced. One
    // lease per PR means no peer can be leased now; land() also refuses while a batch stop exists.
    const reason = job.progress.notice ?? (outcome === 'gone' ? 'A tracked finding is no longer available.' :
      'Retries were exhausted before the repair could be verified.');
    await ctx.sql(`UPDATE dispatch_jobs SET stage='reconcile',attempts=1,due=?,
      progress=json_set(progress,'$.outcome','handoff','$.notice',?)
      WHERE pr=? AND id<>? AND state IN ('queued','preview') AND stage IN ('agent','batch')
      AND json_extract(progress,'$.key')=?
      AND (CASE WHEN generation THEN id||':r'||generation ELSE id END) IN (SELECT value FROM json_each(?))
      AND EXISTS (SELECT 1 FROM dispatch_jobs WHERE id=? AND state='leased' AND lease=?)`,
    now, `Another finding in this repair batch stopped automatic repair: ${reason}`, job.pr, id, key,
    JSON.stringify(items), id, job.lease);
  };
  // Share inspected child evidence with every still-matching batch member while this lease is held.
  ctx.saveRepairHead = (stage, progress) => ctx.sql(`UPDATE dispatch_jobs
    SET progress=json_set(progress,'$.repairHead',?)
    WHERE pr=? AND id<>? AND stage=? AND state='queued'
    AND (CASE WHEN generation THEN id||':r'||generation ELSE id END) IN (SELECT value FROM json_each(?))
    AND json_extract(progress,'$.key')=? AND json_extract(progress,'$.parent')=?
    AND EXISTS (SELECT 1 FROM dispatch_jobs WHERE id=? AND state='leased' AND lease=?)`,
  progress.repairHead, job.pr, id, stage, JSON.stringify(progress.items ?? []), progress.key ?? null,
  progress.parent ?? null, id, job.lease);
  ctx.saveBatch = async (members, stage, progress) => {
    // Keep the lease until normal completion. Even if this invocation dies
    // after the update, recovery observes the same membership as every peer.
    const saved = await ctx.sql(`UPDATE dispatch_jobs SET stage=?,progress=?,due=?
      WHERE pr=? AND stage='batch' AND id IN (SELECT value FROM json_each(?))
      AND (state='queued' OR (id=? AND state='leased' AND lease=?))
      AND EXISTS (SELECT 1 FROM dispatch_jobs WHERE id=? AND state='leased' AND lease=?)
      RETURNING id`, stage, JSON.stringify(progress), now + TICK, job.pr, JSON.stringify(members),
    id, job.lease, id, job.lease);
    if (saved.length !== members.length) throw new Error('Batch membership changed');
    job.progress = progress;
  };
  try {
    job.progress = JSON.parse(job.progress);
    const next = await processJob(ctx, job);
    if (next?.done && ['handoff','gone','notify'].includes(next.stage) && targets.has(job.pr)) {
      // Commit the terminal outcome before cleanup so a failed note can never resume repair work.
      await ctx.terminal(next.stage, { revision: next.revision ?? null });
      await blockFollowup(ctx, job.progress);
    }
    const state = next?.stage === 'notify' && next.done ? 'dead' :
      next?.preview ? 'preview' : next && !next.done ? 'queued' : 'done';
    await ctx.sql(`UPDATE dispatch_jobs SET state=CASE WHEN dirty THEN 'queued' ELSE ? END,
      due=CASE WHEN dirty THEN ? ELSE ? END,dirty=0,stage=?,progress=?,revision=COALESCE(?,revision),attempts=0,lease=0${fence}`,
      state, now, now + (next?.delay ?? 0), next?.stage ?? job.stage,
      JSON.stringify(next?.progress ?? job.progress), next?.revision ?? null, id, job.lease);
    ctx.count(`jobs.${state}`);
  } catch (error) {
    if (error.deferred) {
      await ctx.sql(`UPDATE dispatch_jobs SET state='queued',due=?,attempts=0,lease=0${fence}`, now + TICK, id, job.lease);
      ctx.count('jobs.deferred');
      return;
    }
    const state = job.attempts >= 5 ? 'dead' : 'queued';
    const backoff = (2 ** (job.attempts - 1) + Math.random()) * 60_000;
    await ctx.sql(`UPDATE dispatch_jobs SET ${recover},due=?${fence}`, Math.ceil(now + backoff), id, job.lease);
    await ctx.action(state === 'dead' ? 'dead-letter' : error.status === 409 ? 'conflict' : 'retry');
  } finally {
    await ctx.flush();
  }
}

export function parallelism(depth, pressure, errors, control) {
  if (!depth) return 0;
  if (pressure >= .7 || errors || (control.limit && control.remaining < control.limit * .2)) return 1;
  return Math.min(6, Math.max(2, Math.ceil(depth / 4)));
}

async function backfill(ctx) {
  const page = ctx.control.page || 1;
  const pulls = await ctx.api(`pulls?state=all&sort=updated&direction=desc&per_page=30&page=${page}`);
  const eligible = pulls.filter(pr => pr.draft === false && pr.head.repo?.full_name === REPO &&
    pr.base.ref === 'master' && !ownerHeld(pr) && (pr.state === 'open' || Date.parse(pr.merged_at) >= ctx.now - 7 * DAY));
  if (eligible.length) {
    await ctx.sql(`INSERT INTO dispatch_jobs(id,pr,created,due)
      SELECT value||':scan',value,?,? FROM json_each(?) WHERE true
      ON CONFLICT(id) DO UPDATE SET state='queued',created=excluded.created,due=excluded.due
        WHERE state='done' AND due<?`, ctx.now, ctx.now, JSON.stringify(eligible.map(p => p.number)), ctx.now - 12 * TICK);
  }
  ctx.set('page', pulls.length < 30 ? 1 : page + 1);
}

async function redeliver(ctx) {
  if (!/^\d+$/.test(ctx.env.GITHUB_HOOK_ID) || ctx.control.replay_after > ctx.now) return;
  const path = `hooks/${ctx.env.GITHUB_HOOK_ID}/deliveries`;
  const list = await ctx.api(`${path}?per_page=100`);
  const failed = list.filter(d => d.status !== 'OK' && d.status !== 'Pending');
  if (list.length) ctx.set('delivery_rate', 1 - failed.length / list.length);
  const receipts = await ctx.sql(`SELECT delivery_id FROM github_receipts WHERE delivery_id IN
    (SELECT value FROM json_each(?))`, JSON.stringify(failed.map(d => d.guid)));
  const seen = new Set([...receipts.map(r => r.delivery_id), ...list.filter(d => d.redelivery).map(d => d.guid)]);
  for (const d of failed.filter(d => !seen.has(d.guid)).slice(0, 2)) {
    if (ctx.mode !== 'on') {
      await ctx.action('preview-redelivery');
      continue;
    }
    await ctx.api(`${path}/${d.id}/attempts`, 'POST');
    await ctx.action('redelivery');
  }
}

export async function sweep(env, now = Date.now()) {
  if (!enabled(env)) return;
  const ctx = await runtime(env, now).load();
  const { control, pressure } = ctx;
  const { errorRate } = await health(ctx);
  if (errorRate > .2) {
    ctx.set('safe_until', now + 6 * TICK);
    ctx.mode = 'dry-run';
    await ctx.flushControl();
  }
  await ctx.sql(`UPDATE dispatch_jobs SET ${recover},due=? WHERE state='leased' AND lease<=?`, now, now);
  if (ctx.mode === 'on') await ctx.sql(`UPDATE dispatch_jobs SET state='queued',due=? WHERE state='preview'`, now);
  if (pressure < .9) {
    await ctx.sql('DELETE FROM dispatch_metrics WHERE bucket<?', now - 8 * DAY);
    await ctx.sql('DELETE FROM dispatch_actions WHERE at<?', now - 7 * DAY);
  }
  try { await analytics(ctx); } catch { ctx.count('analytics.failures'); }
  if (env.GITHUB_DISPATCH_TOKEN && !(control.github_until > now) && !(control.d1_until > now) && pressure < .9) {
    try {
      await backfill(ctx);
      try { await redeliver(ctx); }
      catch (error) {
        if (![403,404].includes(error.status) || control.github_until > now) throw error;
        ctx.set('replay_after', now + DAY);
      }
    } catch { ctx.count('sweep.failures'); }
  }
  const due = await ctx.sql(`SELECT id FROM (
    SELECT id,due,ROW_NUMBER() OVER(PARTITION BY pr ORDER BY due,id) AS position
    FROM dispatch_jobs WHERE state='queued' AND due<=?
    AND (? OR stage IN ('ci','apply','agent','batch','fix','notify','reconcile') OR id LIKE '%:inline:%'))
    WHERE position=1 ORDER BY due,id LIMIT 24`,
    now, Number(pressure < .9));
  const size = parallelism(due.length, pressure, errorRate, control);
  ctx.set('heartbeat', now);
  ctx.count('heartbeat');
  await cacheMetrics(ctx);
  ctx.count('queue.depth', control.metrics_snapshot.states.find(row => row.state === 'queued')?.n ?? 0);
  await ctx.flush();
  if (env.GITHUB_DISPATCH_TOKEN && !(control.github_until > now) && !(control.d1_until > now)) {
    if (!env.SELF) throw new Error('Missing dispatcher service binding');
    const results = await Promise.allSettled(due.slice(0, size).map(j => env.SELF.run(j.id)));
    if (results.some(r => r.status === 'rejected')) throw new Error('A job invocation failed; lease recovery scheduled');
  }
}
