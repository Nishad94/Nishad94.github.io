import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker/studio-webhook.js';
import { enqueue, marker, needsTriage, observe } from '../worker/review-data.js';
import { parallelism, runOne, sweep } from '../worker/review-queue.js';
import { REPO, runtime, TICK } from '../worker/review-runtime.js';
import { readMetrics } from '../scripts/studio-ops.mjs';

const origin = 'https://worker.example';
const owner = 'Nishad94';
const reviewer = 'copilot-pull-request-reviewer';
const [sha, parent, tree, revert] = [...'abcd'].map(c => c.repeat(40));
const page = (...nodes) => ({ nodes, pageInfo: { hasNextPage: false } });
const finding = (id = 17) => ({
  fullDatabaseId: String(id), author: { login: reviewer }, isMinimized: false,
  body: 'Synthetic finding', path: 'studio/list.js', line: 1,
  pullRequestReview: { isCopilotCodeReview: true, state: 'COMMENTED' }
});
const thread = id => ({ id: `thread-${id}`, isResolved: false, isOutdated: false, diffSide: 'RIGHT', comments: page(finding(id)) });
const pr = (number = 7) => ({
  number, title: 'Example', body: '', isDraft: false, state: 'OPEN', headRefOid: sha, headRefName: 'feature',
  baseRefName: 'master', headRepository: { id: 'repo', nameWithOwner: REPO }, additions: 30, deletions: 5,
  latestOpinionatedReviews: page(),
  labels: page(), closingIssuesReferences: page(), reviews: page(), comments: page(), reviewThreads: page(thread(17))
});
const hook = {
  action: 'created', repository: { full_name: REPO, id: 123 },
  pull_request: { number: 7, draft: false, head: { sha, repo: { full_name: REPO } }, base: { repo: { full_name: REPO } } },
  comment: { id: 17, user: { login: `${reviewer}[bot]` }, body: 'Do not persist this finding' }
};
function fixture(t, mode = 'on') {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const name of ['studio-webhook','review-dispatch']) {
    db.exec(readFileSync(new URL(`../worker/${name}.sql`, import.meta.url), 'utf8'));
  }
  const fanout = [], calls = [];
  const env = { DISPATCH_MODE: mode, GITHUB_HOOK_ID: '123', GITHUB_WEBHOOK_SECRET: 'synthetic',
    GITHUB_DISPATCH_TOKEN: 'synthetic', DISPATCHER_METRICS_TOKEN: 'fixture-metrics', SELF: { run: async id => fanout.push(id) },
    RECEIPTS: { batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(statement => statement.all());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }, prepare(sql) {
      const statement = db.prepare(sql);
      const bound = (...args) => ({
        run: () => statement.run(...args),
        first: () => statement.get(...args),
        all: () => ({ success: true, results: statement.all(...args) })
      });
      return { ...bound(), bind: bound };
    } }
  };
  const ctx = runtime(env);
  const source = pr();
  const route = { handler: () => { throw new Error('Unexpected test call'); } };
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const path = url.replace(`https://api.github.com/repos/${REPO}/`, '');
    const body = opts.body && JSON.parse(opts.body);
    calls.push({ path, method: opts.method, body });
    if (body?.query?.startsWith('query DispatchReview') && body.variables.number === source.number) {
      return Response.json({ data: { repository: { pullRequest: source } } });
    }
    if (body?.query?.startsWith('mutation Advance')) {
      const { repositoryId, clientMutationId, refUpdates: [update] } = body.variables.input;
      assert.equal(repositoryId, 'repo');
      if (update.name === `refs/heads/${source.headRefName}`) {
        assert.equal(update.beforeOid, source.headRefOid);
        source.headRefOid = update.afterOid;
      }
      return Response.json({ data: { updateRefs: { clientMutationId } } });
    }
    const data = await route.handler(path, opts.method, body);
    return data instanceof Response ? data : Response.json(data);
  });
  const get = path => worker.fetch(new Request(origin + path, {
    headers: { authorization: `Bearer ${env.DISPATCHER_METRICS_TOKEN}` }
  }), env);
  const send = (payload, event = 'pull_request_review_comment', delivery = randomUUID()) => {
    const body = JSON.stringify(payload);
    const signature = createHmac('sha256', env.GITHUB_WEBHOOK_SECRET).update(body).digest('hex');
    return worker.fetch(new Request(`${origin}/studio/webhook_gh`, { method: 'POST', body, headers: {
      'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${signature}`, 'X-GitHub-Hook-ID': '123',
      'X-GitHub-Delivery': delivery, 'X-GitHub-Event': event
    } }), env);
  };
  const id = '7:inline:17';
  async function seed(stage = 'new', progress = {}) {
    await enqueue(ctx, 7, 'inline:17');
    await observe(ctx, 7, sha);
    db.prepare('UPDATE dispatch_heads SET observed=?').run(ctx.now - 4 * TICK);
    db.prepare(`UPDATE dispatch_jobs SET stage=?,progress=?,state='queued',due=? WHERE id=?`)
      .run(stage, JSON.stringify(progress), ctx.now, id);
  }
  const job = () => db.prepare('SELECT * FROM dispatch_jobs WHERE id=?').get(id);
  const run = () => runOne(env, id, Math.max(Date.now(), job().due));
  return { db, env, ctx, source, route, calls, fanout, get, send, job, seed, run, id };
}

test('signed trusted intake is idempotent, filters untrusted, held and forked PRs and never stores bodies', async t => {
  const { db, send, calls } = fixture(t);
  const delivery = randomUUID();
  for (const guid of [delivery, delivery, randomUUID()]) assert.equal((await send(hook, undefined, guid)).status, 204);
  const blocked = [
    { repository: { full_name: 'fork/repo' } }, { comment: { id: 18, user: { login: 'guest' } } },
    { comment: { id: 19, user: { login: owner }, body: marker('job') } },
    ...[{ number: 94 }, { draft: true }, { labels: [{ name: 'uber-feature' }] },
      { head: { repo: { full_name: 'other/repo' } } }].map(change => ({
      pull_request: { ...hook.pull_request, ...change }, comment: { ...hook.comment, id: 20 }
    }))
  ];
  for (const change of blocked) assert.equal((await send({ ...hook, ...change })).status, 204);
  assert.equal((await send({ ...hook, comment: { id: 21, user: { login: owner }, body: 'a'.repeat(2 ** 21) } })).status, 204);
  assert.equal((await send({ ...hook, comment: { id: 22, user: { login: owner }, body: 'Another finding' } })).status, 204);
  const jobs = db.prepare('SELECT * FROM dispatch_jobs ORDER BY id').all();
  assert.deepEqual(jobs.map(j => j.id), ['7:inline:17','7:inline:22']);
  assert.doesNotMatch(JSON.stringify(jobs), /persist|Another finding/);
  assert.equal(calls.length, 0);
});

test('an edited trusted review refreshes a completed scan, unlike an untrusted edit', async t => {
  const { send, db, ctx } = fixture(t);
  await enqueue(ctx, 7);
  db.exec(`UPDATE dispatch_jobs SET state='done'`);
  const edit = login => send({ ...hook, action: 'edited', review: { user: { login }, body: 'Revised summary' } },
    'pull_request_review');
  const state = () => db.prepare(`SELECT state FROM dispatch_jobs WHERE id='7:scan'`).get().state;
  await edit('guest');
  assert.equal(state(), 'done');
  await edit(`${reviewer}[bot]`);
  assert.equal(state(), 'queued');
});

test('read-only scan filters live PRs, verifies the reviewer and discovers missed root comments once', async t => {
  const { env, ctx, db, source } = fixture(t);
  const scan = async () => {
    await enqueue(ctx, 7, 'scan', true);
    await runOne(env, '7:scan');
  };
  source.isDraft = true;
  await scan();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM dispatch_jobs').get().n, 1);
  source.isDraft = false;
  const fake = thread(18);
  fake.comments.nodes[0].pullRequestReview.isCopilotCodeReview = false;
  source.reviewThreads.nodes.push(fake, { ...thread(20), isResolved: true });
  source.reviews.nodes.push({ ...finding(22), comments: { totalCount: 0 }, isCopilotCodeReview: true,
    submittedAt: '2026-01-01', state: 'COMMENTED', body: '<!-- ccr-overview-v2 -->\nNo findings' });
  source.comments.nodes.push({ ...finding(21), author: { login: owner } });
  source.reviews.nodes.push({ ...finding(23), author: { login: owner }, isCopilotCodeReview: false,
    submittedAt: '2026-01-01', state: 'APPROVED', body: 'LGTM', comments: { totalCount: 1 } });
  await scan();
  await scan();
  assert.deepEqual(db.prepare('SELECT id FROM dispatch_jobs ORDER BY id').all().map(j => j.id),
    ['7:inline:17','7:review:23','7:scan','7:talk:21']);
});

test('duplicate synchronize cannot move the observed head; failed intake rolls back the receipt and all writes', async t => {
  const { send, db } = fixture(t);
  const update = head => ({ ...hook, action: 'synchronize', pull_request: {
    ...hook.pull_request, head: { ...hook.pull_request.head, sha: head }
  } });
  const original = randomUUID(), newer = randomUUID();
  assert.equal((await send(update(parent), 'pull_request', original)).status, 204);
  db.exec(`CREATE TRIGGER fail_job BEFORE INSERT ON dispatch_jobs BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
  assert.equal((await send(update(sha), 'pull_request', newer)).status, 503);
  assert.equal(db.prepare('SELECT sha FROM dispatch_heads').get().sha, parent);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM github_receipts').get().n, 1);
  db.exec('DROP TRIGGER fail_job');
  assert.equal((await send(update(sha), 'pull_request', newer)).status, 204);
  assert.equal((await send(update(parent), 'pull_request', original)).status, 204);
  assert.equal(db.prepare('SELECT sha FROM dispatch_heads').get().sha, sha);
  assert.equal(db.prepare(`SELECT SUM(value) AS n FROM dispatch_metrics WHERE key='accepted'`).get().n, 2);
});

test('late review comments use merged_at even without the merged flag', async t => {
  const { send, job } = fixture(t);
  const pr = { ...hook.pull_request, state: 'closed' };
  await send({ ...hook, pull_request: pr });
  assert.equal(job(), undefined);
  await send({ ...hook, pull_request: { ...pr, merged_at: '2026-01-01T00:00:00Z' } });
  assert.equal(job().state, 'queued');
});

test('a hold preserves CI progress, and rescanning only requeues new revisions or reopened findings', async t => {
  const { seed, source, run, job, ctx, db, env, route } = fixture(t);
  await seed('ci', { sha, parent });
  source.body = 'Relates to #10';
  route.handler = () => ({ number: 10, title: 'Protected work', body: 'Do not merge', labels: [] });
  await run();
  assert.equal(job().state, 'queued');
  assert.equal(job().stage, 'ci');
  assert.deepEqual(JSON.parse(job().progress), { sha, parent });
  source.body = '';
  source.reviewThreads.nodes[0].comments.nodes[0].updatedAt = 'revision-one';
  const scan = async () => {
    await enqueue(ctx, 7, 'scan', true);
    await runOne(env, '7:scan');
  };
  db.exec(`UPDATE dispatch_jobs SET state='done',stage='accounted',revision='revision-one'`);
  await scan();
  assert.equal(job().state, 'done');
  source.reviewThreads.nodes[0].comments.nodes[0].updatedAt = 'revision-two';
  await scan();
  await scan();
  assert.equal(job().generation, 1);
  assert.equal(job().state, 'queued');
  db.exec(`UPDATE dispatch_jobs SET state='done',stage='resolved' WHERE pr=7 AND id='7:inline:17'`);
  await scan();
  assert.equal(job().generation, 2);
  assert.equal(job().stage, 'new');
});

test('dry-run records decisions without a write and sweep requeues previews only after activation', async t => {
  const { env, seed, run, job, route, calls, db } = fixture(t, 'dry-run');
  await seed();
  await run();
  assert.equal(job().state, 'preview');
  assert.equal(db.prepare('SELECT action FROM dispatch_actions').get().action, 'preview-copilot');
  assert.equal(calls.length, 1);
  env.DISPATCH_MODE = 'on';
  route.handler = () => [];
  await sweep(env);
  assert.equal(job().state, 'queued');
});

test('both overview formats exempt only non-actionable summaries, not owner or independent feedback', () => {
  const review = { state: 'COMMENTED', isCopilotCodeReview: true, submittedAt: '2026-01-01', comments: { totalCount: 1 } };
  for (const prefix of ['<!-- ccr-overview-v2 -->','## Pull request overview']) {
    assert.equal(needsTriage({ ...review, body: `${prefix}\nNo comments.` }), false);
    assert.equal(needsTriage({ ...review, body: `${prefix}\nNo comments.\nBut check the failure case.` }), true);
  }
  assert.equal(needsTriage({ ...review, isCopilotCodeReview: false, state: 'APPROVED', body: 'LGTM' }), true);
  const approved = '<!-- ccr-overview-v2 -->\n### 🟢 Approval recommended\nNo active review issues block the workflow changes.\n**No open issues** 🎉\n<details>\n<summary><strong>1 resolved since last review</strong></summary>\n- <picture></picture> [Done](https://github.com/Nishad94/Nishad94.github.io/pull/7#discussion_r17)\n</details>';
  assert.equal(needsTriage({ ...review, body: approved }), false);
  assert.equal(needsTriage({ ...review, body: `${approved}\nPlease fix the retry.` }), true);
});

test('ordinary Copilot workflow overview prose is classified without sending a long file inventory', async t => {
  const { env, ctx, db, source } = fixture(t);
  source.reviews.nodes.push({ ...finding(31), state: 'COMMENTED', submittedAt: '2026-01-01', isCopilotCodeReview: true,
    body: `## Pull request overview\nThis PR updates the workflow.\n| File | Description |\n${'| a.js | workflow |\n'.repeat(150)}` });
  let request;
  env.AI = { run: async (_, input) => {
    request = JSON.parse(input.messages[1].content);
    return { response: { decision: 'none', lines: 0 } };
  } };
  await enqueue(ctx, 7, 'review:31');
  await observe(ctx, 7, sha);
  await runOne(env, '7:review:31', ctx.now + 4 * TICK);
  assert.equal(request.body, 'This PR updates the automation.');
  assert.equal(db.prepare(`SELECT stage FROM dispatch_jobs WHERE id='7:review:31'`).get().stage, 'accounted');
});

test('an owner reply before planning can stop the original request without a model call', async t => {
  const { seed, run, job, source, route, env, calls } = fixture(t);
  await seed();
  source.reviewThreads.nodes[0].comments.nodes.push({ ...finding(27), author: { login: owner },
    updatedAt: 'revision', body: 'Keep the existing behavior' });
  let ai = 0;
  env.AI = { run: async () => { ai++; } };
  route.handler = () => ({});
  await run();
  assert.equal(ai, 0);
  assert.equal(job().stage, 'handoff');
  assert.match(calls.at(-1).body.body, /conflicts/);
  assert.match(job().revision, /revision/);
});

test('generation-specific top-level clarifications are tracked on the originating job, never dispatched twice', async t => {
  const { seed, source, env, ctx, db } = fixture(t);
  await seed();
  const root = { ...finding(10), author: { login: owner }, updatedAt: 'v1', body: 'Please fix the count.' };
  source.comments.nodes.push(root,
    { ...root, fullDatabaseId: '11', body: marker('ask:7:talk:10:r1') },
    { ...root, fullDatabaseId: '12', body: '7:talk:10:r1 count from zero', updatedAt: 'answer1' });
  await enqueue(ctx, 7, 'talk:10');
  db.exec(`UPDATE dispatch_jobs SET stage='ask',generation=1,revision='v1' WHERE id='7:talk:10'`);
  await enqueue(ctx, 7, 'scan');
  await runOne(env, '7:scan');
  assert.deepEqual(db.prepare(`SELECT id FROM dispatch_jobs WHERE id LIKE '%:talk:%'`).all().map(j => j.id), ['7:talk:10']);
  env.AI = { run: async () => ({ response: { decision: 'none', lines: 0 } }) };
  await runOne(env, '7:talk:10');
  const job = db.prepare(`SELECT * FROM dispatch_jobs WHERE id='7:talk:10'`).get();
  assert.equal(job.generation, 1);
  assert.equal(job.stage, 'accounted');
  assert.match(job.revision, /answer1/);
  source.comments.nodes.at(-1).updatedAt = 'answer2';
  await enqueue(ctx, 7, 'scan', true);
  await runOne(env, '7:scan');
  await runOne(env, '7:talk:10');
  await enqueue(ctx, 7, 'scan', true);
  await runOne(env, '7:scan');
  const revised = db.prepare(`SELECT * FROM dispatch_jobs WHERE id LIKE '%:talk:%'`).all();
  assert.equal(revised.length, 1);
  assert.equal(revised[0].generation, 2);
  assert.equal(revised[0].stage, 'accounted');
  assert.match(revised[0].revision, /answer2/);
});

test('a webhook refresh while leased requeues a scan immediately and a closed draft is terminal', async t => {
  const { source, ctx, db, env } = fixture(t);
  await enqueue(ctx, 7, 'scan');
  const prepare = env.RECEIPTS.prepare;
  let injected = false;
  env.RECEIPTS.prepare = sql => {
    if (sql.startsWith('SELECT id,generation FROM dispatch_jobs') && !injected) {
      injected = true;
      void enqueue(ctx, 7, 'scan', true);
    }
    return prepare(sql);
  };
  await runOne(env, '7:scan');
  const scan = db.prepare(`SELECT state FROM dispatch_jobs WHERE id='7:scan'`);
  assert.equal(scan.get().state, 'queued');
  source.isDraft = true;
  source.state = 'CLOSED';
  await runOne(env, '7:scan');
  assert.equal(scan.get().state, 'done');
});

test('a mid-generation draft transition defers the write and preserves remaining retry budget', async t => {
  const { seed, run, source, env, job, calls } = fixture(t);
  await seed();
  env.AI = { run: async () => {
    source.isDraft = true;
    return { response: { decision: 'ambiguous', lines: 0 } };
  } };
  await run();
  assert.equal(job().state, 'queued');
  assert.equal(job().attempts, 0);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(c => c.body.query.startsWith('query ')));
});

test('an active stacked repair prevents a second job from advancing the parent', async t => {
  const { seed, run, ctx, db, env, job } = fixture(t);
  await seed();
  await enqueue(ctx, 7, 'inline:18');
  db.exec(`UPDATE dispatch_jobs SET stage='agent' WHERE id='7:inline:18'`);
  let ai = 0;
  env.AI = { run: async () => { ai++; } };
  await run();
  assert.equal(ai, 0);
  assert.equal(job().state, 'queued');
});

test('protected or ambiguous references remain resumable; failed issue reads still retry', async t => {
  const { seed, source, job, run, route, calls, env, id } = fixture(t);
  await seed('ask', { saved: true });
  for (const body of ['Refs #94', 'Refs other/repo#9', `Refs ${Array.from({ length: 21 }, (_, i) => `#${i + 1}`).join(', ')}`]) {
    source.body = body;
    await run();
    assert.equal(job().state, 'queued');
    assert.equal(job().attempts, 0);
    assert.deepEqual(JSON.parse(job().progress), { saved: true });
  }
  source.body = '';
  source.closingIssuesReferences.pageInfo.hasNextPage = true;
  await run();
  assert.equal(job().attempts, 0);
  assert.equal(job().stage, 'ask');
  source.closingIssuesReferences.pageInfo.hasNextPage = false;
  assert.ok(calls.every(c => c.body?.query?.startsWith('query DispatchReview')));
  for (const fail of [
    () => new Response(null, { status: 503 }),
    () => { throw new TypeError('Synthetic network failure'); }
  ]) {
    source.body = 'Refs #9';
    route.handler = fail;
    await run();
    assert.equal(job().attempts, 1);
    source.body = '';
    await runOne(env, id, job().due + TICK);
    assert.equal(job().attempts, 0);
    assert.equal(job().stage, 'ask');
  }
});

for (const batched of [false, true]) {
  test(`a missing linked issue holds a finding until a fresh scan sees the corrected reference (batched=${batched})`, async t => {
    const { seed, source, job, run, route, calls, env, ctx, db, id } = fixture(t);
    await seed('ask', { saved: true });
    // In a batched lookup a PR number fails the same way as a missing issue.
    source.body = batched ? 'Refs #9, #123456, #7' : 'Refs #123456';
    const related = n => ({ number: n, title: 'Related work', body: '', labels: batched ? page() : [] });
    let failure = null;
    route.handler = (path, method, body) => {
      if (body?.query?.startsWith('query DispatchIssues')) {
        if (failure) return failure();
        const repository = {}, errors = [];
        for (const [, n] of body.query.matchAll(/i(\d+):issue/g)) {
          if (['123456', '7'].includes(n)) {
            repository[`i${n}`] = null;
            errors.push({ type: 'NOT_FOUND', path: ['repository', `i${n}`], message: `Could not resolve to an Issue with the number of ${n}.` });
          } else repository[`i${n}`] = related(Number(n));
        }
        return errors.length ? { data: { repository }, errors } : { data: { repository } };
      }
      if (path === 'issues/123456') return new Response(null, { status: 404 });
      assert.equal(path, 'issues/9');
      return related(9);
    };
    for (let i = 0; i < 5; i++) {
      await run();
      assert.equal(job().state, 'queued');
      assert.equal(job().stage, 'ask');
      assert.deepEqual(JSON.parse(job().progress), { saved: true });
      assert.equal(job().attempts, 0);
    }
    const lookups = () => calls.filter(c => batched ? c.body?.query?.startsWith('query DispatchIssues') : c.path === 'issues/123456');
    assert.equal(lookups().length, 5);
    if (batched) {
      // Other GraphQL errors and rate limits still consume a retry.
      const held = job().due;
      for (const error of [{ type: 'FORBIDDEN', path: ['repository', 'i9'] }, { type: 'RATE_LIMITED' }]) {
        failure = () => ({ data: null, errors: [error] });
        await runOne(env, id, Math.max(job().due, ctx.now) + TICK);
        assert.equal(job().attempts, 1);
        db.prepare(`UPDATE dispatch_jobs SET attempts=0,due=? WHERE id=?`).run(held, id);
        db.exec(`DELETE FROM dispatch_control`);
      }
      failure = null;
    }

    const heldDue = job().due;
    source.body = batched ? 'Refs #9, #10' : 'Refs #9';
    if (batched) route.handler = (path, method, body) => {
      assert.ok(body?.query?.startsWith('query DispatchIssues'));
      return { data: { repository: { i9: related(9), i10: related(10) } } };
    };
    await enqueue(ctx, 7, 'scan', true);
    await runOne(env, '7:scan', ctx.now);
    assert.equal(db.prepare("SELECT state FROM dispatch_jobs WHERE id='7:scan'").get().state, 'done');
    assert.ok(job().due < heldDue);
    await run();
    assert.equal(job().state, 'queued');
    assert.equal(job().stage, 'ask');
    assert.deepEqual(JSON.parse(job().progress), {});
    assert.equal(job().attempts, 0);
  });
}
test('a linked issue hold set during classification blocks the write without a failed attempt', async t => {
  const { seed, run, source, env, route, job, calls } = fixture(t);
  await seed();
  source.body = 'Part of #10';
  const issue = { number: 10, title: 'Related work', body: '', labels: [] };
  route.handler = () => issue;
  env.AI = { run: async () => {
    issue.labels.push({ name: 'uber-feature' });
    return { response: { decision: 'ambiguous', lines: 0 } };
  } };
  await run();
  assert.equal(job().state, 'queued');
  assert.equal(job().attempts, 0);
  assert.equal(calls.filter(c => c.path === 'issues/10').length, 2);
  assert.ok(!calls.some(c => c.path.endsWith('/replies')));
});

for (const lateHold of [false, true]) {
  test(`20 linked issues fit the free request budget with a final authorization refresh (hold=${lateHold})`, async t => {
    const { seed, source, env, run, route, calls, job } = fixture(t);
    source.body = 'Refs ' + Array.from({ length: 20 }, (_, i) => `#${i + 10}`).join(', ');
    source.reviewThreads.nodes[0].comments.nodes[0].path = 'tests/list.test.js';
    await seed();
    let ai = 0, reads = 0, created = false;
    env.AI = { run: async model => {
      ai++;
      return { response: model.includes('coder') ? { before: 'return n;', after: 'return n + 1;' } :
        { decision: 'clear', lines: 2 } };
    } };
    route.handler = (path, method, body) => {
      if (body?.query?.startsWith('query DispatchIssues')) {
        reads++;
        const refs = [...body.query.matchAll(/:issue\(number:(\d+)\)/g)];
        assert.equal(refs.length, 20);
        const repository = {};
        for (const [, n] of refs) repository[`i${n}`] = { number: Number(n), title: 'Task', labels: page(),
          body: n === '29' && created && lateHold ? 'Do not merge' : '' };
        return { data: { repository } };
      }
      if (path === `git/commits/${sha}`) return { tree: { sha: tree }, message: 'base' };
      if (path === `git/trees/${tree}`) return { tree: [{ type: 'tree', path: 'tests', sha, mode: '040000' }] };
      if (path === `git/trees/${sha}`) return { tree: [{ type: 'blob', path: 'list.test.js', mode: '100644', size: 9, sha }] };
      if (path === `git/blobs/${sha}`) return { encoding: 'base64', content: Buffer.from('return n;').toString('base64') };
      if (path === 'git/ref/heads/feature') return { object: { sha } };
      if (path === 'git/trees') return { sha: parent };
      if (path === 'git/commits') { created = true; return { sha: revert }; }
      throw new Error('Unexpected request');
    };
    await run();
    assert.equal(reads, 4);
    t.diagnostic(`${calls.length} GitHub requests and ${ai} model requests for a 20-reference patch`);
    assert.ok(calls.length + ai <= 50, `${calls.length + ai} upstream requests`);
    assert.equal(source.headRefOid, lateHold ? sha : revert);
    assert.equal(job().stage, lateHold ? 'apply' : 'ci');
    assert.equal(job().attempts, 0);
  });
}

test('late shared safety pause and resolved-thread edits each independently stop a pending mutation', async t => {
  const { seed, run, source, env, job, db, calls } = fixture(t);
  const resolved = { ...thread(55), isResolved: true };
  source.reviewThreads.nodes.push(resolved);
  for (const change of [
    () => db.prepare(`INSERT INTO dispatch_control VALUES ('safe_until', ?)`).run(String(Date.now() + 10 * TICK)),
    () => { resolved.comments.nodes[0].updatedAt = 'new revision'; },
    () => resolved.comments.nodes.push({ ...finding(56), author: { login: owner } })
  ]) {
    await seed();
    env.AI = { run: async () => { change(); return { response: { decision: 'ambiguous', lines: 0 } }; } };
    await run();
    assert.equal(job().attempts, 0);
    assert.equal(job().state, 'queued');
    assert.equal(job().stage, 'new');
    assert.ok(!calls.some(c => c.path.endsWith('/replies')));
    db.exec(`DELETE FROM dispatch_control WHERE key='safe_until'`);
  }
});

test('an edited root with no clarification answer restarts classification', async t => {
  const { seed, run, source, env, job, db } = fixture(t);
  await seed('ask');
  db.exec(`UPDATE dispatch_jobs SET revision='v1'`);
  source.reviewThreads.nodes[0].comments.nodes[0].updatedAt = 'v2';
  env.AI = { run: async () => ({ response: { decision: 'clear', lines: 100 } }) };
  await run();
  assert.equal(job().stage, 'new');
  assert.equal(job().generation, 1);
  await run();
  assert.equal(job().stage, 'batch');
});

test('clarification uses a marked thread reply, waits and resumes from the owner only', async t => {
  const { env, seed, run, job, source, route } = fixture(t);
  await seed();
  const replies = source.reviewThreads.nodes[0].comments.nodes;
  env.AI = { run: async (_, input) => ({ response: JSON.parse(input.messages[1].content).answer ?
    { decision: 'clear', lines: 80 } : { decision: 'ambiguous', lines: 0 } }) };
  route.handler = (path, method, payload) => {
    assert.equal(path, 'pulls/7/comments/17/replies');
    replies.push({ ...finding(88), body: payload.body, author: { login: owner } });
    return {};
  };
  await run();
  assert.equal(job().stage, 'ask');
  assert.match(replies[1].body, /^🤖 Review dispatcher.*@Nishad94/s);
  replies.push({ ...finding(89), author: { login: 'other' } });
  await run();
  assert.equal(job().stage, 'ask');
  replies.push({ ...finding(90), author: { login: owner }, body: 'Count all items' });
  await run();
  assert.equal(job().stage, 'batch');
  assert.equal(replies.length, 4);
});

test('quota exhaustion uses one Copilot request per round, never repeats a marked write', async t => {
  const { env, ctx, seed, run, job, source, route, db } = fixture(t);
  await seed();
  ctx.count('neurons', 9100);
  await ctx.flush();
  let ai = 0;
  env.AI = { run: async () => { ai++; } };
  await run();
  assert.equal(job().stage, 'batch');
  assert.equal(ai, 0);
  source.reviewThreads.nodes.push(thread(18));
  await enqueue(ctx, 7, 'inline:18');
  db.exec(`UPDATE dispatch_jobs SET stage='batch'`);
  route.handler = (path, method, payload) => {
    assert.equal(path, 'issues/7/comments');
    source.comments.nodes.push({ author: { login: owner }, body: payload.body });
    return {};
  };
  await run();
  assert.equal(job().stage, 'agent');
  db.exec(`UPDATE dispatch_jobs SET stage='batch'`);
  await run();
  assert.equal(source.comments.nodes.length, 1);
  assert.match(source.comments.nodes[0].body, /@copilot.*discussion_r17.*discussion_r18.*review-dispatch:v1/s);
  assert.match(source.comments.nodes[0].body, /Open a new stacked pull request targeting the branch `feature`\. Do not push commits directly/);
  assert.doesNotMatch(source.comments.nodes[0].body, /Synthetic finding/);
});

test('the leased member and queued peers share complete recovery data before lease finalization', async t => {
  const { env, ctx, seed, run, job, source, route, db } = fixture(t);
  await seed('batch');
  source.reviewThreads.nodes.push(thread(18));
  await enqueue(ctx, 7, 'inline:18');
  db.exec(`UPDATE dispatch_jobs SET stage='batch'`);
  const snapshot = () => db.prepare(`SELECT state,stage,progress FROM dispatch_jobs WHERE pr=7 ORDER BY id`).all();
  const prepare = env.RECEIPTS.prepare;
  let dispatched, beforeRelease;
  route.handler = () => { dispatched = snapshot(); return {}; };
  env.RECEIPTS.prepare = query => {
    if (query.startsWith('UPDATE dispatch_jobs SET state=CASE WHEN dirty')) beforeRelease = snapshot();
    return prepare(query);
  };
  await run();
  assert.equal(job().stage, 'agent');
  for (const [rows, stage] of [[dispatched, 'batch'], [beforeRelease, 'agent']]) {
    assert.deepEqual(rows.map(row => row.state), ['leased', 'queued']);
    assert.deepEqual(rows.map(row => row.stage), [stage, stage]);
    assert.equal(rows[0].progress, rows[1].progress);
    assert.deepEqual(JSON.parse(rows[0].progress).items, ['7:inline:17', '7:inline:18']);
  }
});

test('a merged in-place repair waits for its saved build and verifies the merged blob without another agent', async t => {
  const { seed, run, source, route, job, calls } = fixture(t);
  await seed('ci', { sha, parent });
  source.state = 'MERGED';
  source.mergeCommit = { oid: revert };
  source.reviewThreads.nodes[0].comments.nodes[0].path = 'tests/list.test.js';
  let green = false;
  route.handler = (path, method, body) => {
    if (path.startsWith('actions/')) return { workflow_runs: green ? [{ head_sha: sha, event: 'pull_request',
      status: 'completed', conclusion: 'success', path: '.github/workflows/pages.yml', pull_requests: [{ number: 7 }] }] : [] };
    if (path.startsWith('git/commits/')) return { tree: { sha: tree } };
    if (path === `git/trees/${tree}`) return { tree: [{ type: 'tree', path: 'tests', mode: '040000', sha }] };
    if (path === `git/trees/${sha}`) return { tree: [{ type: 'blob', path: 'list.test.js', mode: '100644', size: 8, sha }] };
    if (body?.query?.startsWith('mutation')) return { data: { resolveReviewThread: { thread: { isResolved: true } } } };
    return {};
  };
  await run();
  assert.equal(job().stage, 'ci');
  assert.ok(JSON.parse(job().progress).at);
  green = true;
  await run();
  assert.equal(job().stage, 'resolved');
  assert.ok(calls.some(c => c.path === `git/commits/${revert}`));
  assert.ok(!calls.some(c => c.path.startsWith('issues')));
});

test('a failed build reverts only the dispatcher tip after a passing parent and routes to Copilot', async t => {
  const { seed, run, job, route, calls, source } = fixture(t);
  await seed('ci', { sha, parent });
  route.handler = (path, method, body) => {
    if (path.startsWith('actions/')) {
      const head = new URLSearchParams(path.split('?')[1]).get('head_sha');
      return { workflow_runs: [{ status: 'completed', conclusion: head === sha ? 'failure' : 'success',
        head_sha: head, event: 'pull_request', path: '.github/workflows/pages.yml',
        pull_requests: [{ number: 7, head: { sha } }] }] };
    }
    if (path === `git/commits/${parent}`) return { tree: { sha: tree } };
    if (path === `git/commits/${sha}`) return { message: marker('patch:7:inline:17'), tree: { sha }, parents: [{ sha: parent }] };
    if (path === 'git/ref/heads/feature') return { object: { sha } };
    if (path === 'git/commits') {
      assert.deepEqual(body.parents, [sha]);
      assert.equal(body.tree, tree);
      assert.match(body.message, /revert:7:inline:17/);
      return { sha: revert };
    }
    return {};
  };
  await run();
  assert.equal(job().stage, 'batch');
  assert.deepEqual(calls.find(c => c.body?.query?.startsWith('mutation Advance')).body.variables.input.refUpdates,
    [{ name: 'refs/heads/feature', beforeOid: sha, afterOid: revert, force: false }]);
  assert.match(calls.at(-1).body.body, /Reverted .*Copilot/);
});

test('retired feedback still recovers and reverts an accepted failing patch without touching the thread', async t => {
  const { seed, run, source, route, job, calls } = fixture(t);
  await seed('apply', { parent });
  source.reviewThreads.nodes[0].isResolved = true;
  route.handler = (path, method, body) => {
    if (path.startsWith('actions/')) {
      const head = new URLSearchParams(path.split('?')[1]).get('head_sha');
      return { workflow_runs: [{ status: 'completed', conclusion: head === sha ? 'failure' : 'success',
        head_sha: head, event: 'pull_request', path: '.github/workflows/pages.yml', pull_requests: [{ number: 7 }] }] };
    }
    if (path === `git/commits/${parent}`) return { tree: { sha: tree } };
    if (path === `git/commits/${sha}`) return { message: marker('patch:7:inline:17'), tree: { sha }, parents: [{ sha: parent }] };
    if (path === 'git/ref/heads/feature') return { object: { sha } };
    if (path === 'git/commits') return { sha: revert };
    return {};
  };
  await run();
  assert.equal(job().stage, 'ci');
  source.reviewThreads.nodes[0].isResolved = false;
  source.reviewThreads.nodes[0].comments.nodes[0].isMinimized = true;
  await run();
  assert.equal(job().stage, 'gone');
  assert.equal(source.headRefOid, revert);
  assert.ok(!calls.some(c => c.path.endsWith('/replies') || c.body?.query?.includes('resolveReviewThread')));
});

test('passing CI replies with the exact SHA and resolves the original thread', async t => {
  const { seed, run, job, route, calls, source } = fixture(t);
  source.reviewThreads.nodes[0].comments.nodes[0].path = 'tests/list.test.mjs';
  await seed('ci', { sha, parent });
  route.handler = path => path.startsWith('actions/') ? { workflow_runs: [{ status: 'completed', conclusion: 'success',
    head_sha: sha, event: 'pull_request', path: '.github/workflows/pages.yml',
    pull_requests: [{ number: 7, head: { sha } }] }] } :
    { data: { resolveReviewThread: { thread: { isResolved: true } } } };
  await run();
  assert.equal(job().state, 'done');
  assert.ok(calls.find(c => c.path.endsWith('/replies')).body.body.includes(sha));
  assert.equal(calls.at(-1).body.variables.thread, 'thread-17');
});

test('an edited finding retains pending CI recovery and starts a fresh generation only after verified success', async t => {
  const { seed, run, route, source, job, calls, db } = fixture(t);
  await seed('ci', { sha, parent });
  db.exec(`UPDATE dispatch_jobs SET revision='first'`);
  source.reviewThreads.nodes[0].comments.nodes[0].updatedAt = 'second';
  route.handler = () => ({ workflow_runs: [] });
  await run();
  assert.equal(job().stage, 'ci');
  assert.equal(JSON.parse(job().progress).parent, parent);
  route.handler = () => ({ workflow_runs: [{ head_sha: sha, event: 'pull_request', path: '.github/workflows/pages.yml',
    status: 'completed', conclusion: 'success', pull_requests: [{ number: 7 }] }] });
  await run();
  assert.equal(job().stage, 'new');
  assert.equal(job().generation, 1);
  assert.equal(job().revision, 'second');
  assert.ok(!calls.some(c => c.body?.query?.startsWith('mutation')));
});

test('an edited request recovers the already accepted ref write before replanning', async t => {
  const { seed, run, route, job, db, source } = fixture(t);
  await seed('apply', { parent });
  db.exec(`UPDATE dispatch_jobs SET revision='original'`);
  source.reviewThreads.nodes[0].comments.nodes[0].updatedAt = 'edited';
  route.handler = path => path === `git/commits/${sha}` ?
    { message: marker('patch:7:inline:17'), parents: [{ sha: parent }] } : {};
  await run();
  assert.equal(job().stage, 'ci');
  assert.deepEqual(JSON.parse(job().progress), { parent, sha });
  assert.equal(job().revision, 'original');
});

test('a successful build alone never resolves an unverified visual fix', async t => {
  const { seed, run, route, job, calls } = fixture(t);
  await seed('ci', { sha, parent });
  route.handler = () => ({ workflow_runs: [{ head_sha: sha, event: 'pull_request', path: '.github/workflows/pages.yml',
    status: 'completed', conclusion: 'success', pull_requests: [{ number: 7 }] }] });
  await run();
  assert.equal(job().stage, 'handoff');
  assert.match(calls.at(-1).body.body, /rendered desktop and phone/);
});

test('a small application defect goes to a tested repair, never a one-file application commit', async t => {
  const { env, seed, run, job, route, calls } = fixture(t);
  await seed();
  env.AI = { run: async () => ({ response: { decision: 'clear', lines: 2 } }) };
  route.handler = () => ({});
  await run();
  assert.equal(job().stage, 'batch');
  await run();
  assert.equal(job().stage, 'agent');
  assert.match(calls.at(-1).body.body, /focused regression test.*Regression FINDING_ID: TEST_PATH/);
  assert.ok(!calls.some(c => c.path.startsWith('git/')));
});

test('interrupted branch creation cannot dead-letter a batch or recreate a missing branch', async t => {
  const { source, seed, run, db, job, calls, route } = fixture(t);
  source.state = 'MERGED';
  await seed('batch');
  db.prepare('UPDATE dispatch_heads SET fix_base=?').run(parent);
  route.handler = path => path.startsWith('git/ref/') ? new Response(null, { status: 404 }) : {};
  await run();
  assert.equal(job().stage, 'handoff');
  assert.match(calls.at(-1).body.body, /branch is missing/);
  assert.ok(!calls.some(c => c.path === 'git/refs' || c.path === 'issues'));
});

test('merged-source test edit creates a dedicated fix branch at master and never patches master', async t => {
  const { env, seed, run, job, source, route, calls } = fixture(t);
  source.state = 'MERGED';
  source.reviewThreads.nodes[0].comments.nodes[0].path = 'tests/list.test.js';
  await seed();
  env.AI = { run: async model => ({ response: model.includes('coder') ?
    { before: 'return n;', after: 'return n + 1;' } : { decision: 'clear', lines: 2 } }) };
  const path = 'review-dispatch/fix-7';
  let created = false;
  route.handler = (url, method, body) => {
    if (url === `git/ref/heads/${path}`) return created ? { object: { sha: parent } } : new Response(null, { status: 404 });
    if (url === 'git/ref/heads/master') return { object: { sha: parent } };
    if (url === `git/commits/${parent}` || url === `git/commits/${sha}`) return { tree: { sha: tree }, message: 'initial' };
    if (url === `git/trees/${tree}`) return { tree: [{ type: 'tree', path: 'tests', sha, mode: '040000' }] };
    if (url === `git/trees/${sha}`) return { tree: [{ type: 'blob', path: 'list.test.js', mode: '100644', size: 9, sha }] };
    if (url === `git/blobs/${sha}`) return { encoding: 'base64', content: Buffer.from('return n;').toString('base64') };
    if (url === 'git/refs') {
      assert.deepEqual(body, { ref: `refs/heads/${path}`, sha: parent });
      created = true;
      return {};
    }
    if (url === 'git/trees') return { sha };
    if (url === 'git/commits') return { sha: revert };
    if (url.startsWith('pulls?')) return [];
    if (url === 'pulls') return { number: 8 };
    return {};
  };
  await run();
  assert.equal(job().stage, 'fix');
  assert.deepEqual(calls.find(c => c.body?.query?.startsWith('mutation Advance')).body.variables.input.refUpdates,
    [{ name: `refs/heads/${path}`, beforeOid: parent, afterOid: revert, force: false }]);
  assert.equal(calls.at(-1).body.base, 'master');
  assert.match(calls.at(-1).body.body, /review-dispatch:v1 fix:7/);
});

test('merged-source escalation reuses a marked issue on retry and assigns the agent at master', async t => {
  const { seed, run, job, source, route, calls, env } = fixture(t);
  env.DISPATCH_AGENT_ASSIGNMENT = 'on';
  source.state = 'MERGED';
  source.mergedAt = '2026-03-01T10:00:00Z';
  await seed('batch');
  let issue;
  route.handler = (path, method, body) => {
    if (path === 'git/ref/heads/master') return { object: { sha: parent } };
    if (path.startsWith('issues?')) return issue ? [issue] : Array(50).fill({ created_at: '2026-01-01T00:00:00Z' });
    if (path === 'issues/81') return issue;
    if (path === 'issues') {
      issue = { number: 81, ...body, state: 'open', user: { login: owner }, assignees: [], labels: body.labels.map(name => ({ name })) };
      return issue;
    }
    if (path === 'issues/81/assignees') {
      assert.equal(body.agent_assignment.base_branch, 'master');
      assert.equal(body.agent_assignment.target_repo, REPO);
      issue.assignees = [{ login: 'copilot-swe-agent[bot]' }];
      return issue;
    }
    throw new Error('Unexpected request');
  };
  await run();
  assert.equal(job().stage, 'agent');
  await seed('batch');
  await run();
  assert.equal(job().stage, 'agent');
  assert.equal(calls.filter(c => c.path === 'issues').length, 1);
  assert.equal(calls.filter(c => c.path.endsWith('/assignees')).length, 1);
  assert.ok(calls.find(c => c.path === 'issues').body.assignees.includes(owner));
  assert.deepEqual(issue.labels.map(l => l.name).filter(l => l.startsWith('status:')), ['status:in-progress']);
});

function ownedIssue(t) {
  const f = fixture(t);
  f.source.state = 'MERGED';
  const key = 'agent:7:1';
  const issue = { number: 81, state: 'open', user: { login: owner }, assignees: [],
    body: `${marker(key)} 7:inline:17 https://github.com/${REPO}/pull/7#discussion_r17`,
    labels: ['review-followup','status:in-progress','priority:p2','status:ready'].map(name => ({ name })) };
  const comments = [];
  f.route.handler = (path, method, body) => {
    if (path === 'git/ref/heads/master') return { object: { sha: parent } };
    if (path.startsWith('issues?')) return [issue];
    if (path === 'issues/81') {
      if (method === 'PATCH') issue.labels = body.labels.map(name => ({ name }));
      return issue;
    }
    if (path === 'issues/81/comments?per_page=100') return comments;
    if (path === 'issues/81/comments') { comments.push({ ...body, user: { login: owner } }); return {}; }
    if (path === 'issues/81/assignees') return new Response(null, { status: 403 });
    if (path.endsWith('/replies')) {
      // GitHub shows an accepted reply on the next read, even if its response is lost.
      f.source.reviewThreads.nodes[0].comments.nodes.push({ author: { login: owner }, body: body.body, isMinimized: false });
      return {};
    }
          if (path.startsWith('pulls?')) return new Response('{');
    return [];
  };
  return { ...f, issue, comments, data: { key, base: 'master', issue: 81, started: f.ctx.now } };
}

for (const optIn of [false, true]) {
  test(`missing or denied assignment blocks the owned issue with one marked note (opt-in=${optIn})`, async t => {
    const { seed, run, job, issue, comments, calls, env } = ownedIssue(t);
    if (optIn) env.DISPATCH_AGENT_ASSIGNMENT = 'on';
    await seed('batch');
    await run();
    assert.equal(job().stage, 'handoff');
    assert.equal(calls.filter(c => c.path.endsWith('/assignees')).length, Number(optIn));
    assert.deepEqual(issue.labels.map(l => l.name), ['review-followup','priority:p2','status:blocked']);
    assert.equal(comments.length, 1);
    assert.ok(comments[0].body.includes(marker('blocked:agent:7:1')));
    assert.equal((await runtime(env).load()).control.github_until, undefined);
  });
}

for (const secondary of [false, true]) {
test(`rate-limited assignment retains its exact issue and cannot resume after an operator blocks it (secondary=${secondary})`, async t => {
  const { env, seed, run, job, issue, calls, route, id } = ownedIssue(t);
  env.DISPATCH_AGENT_ASSIGNMENT = 'on';
  const handler = route.handler;
  // A secondary limit can be a 403 with remaining primary quota and no Retry-After.
  const limited = () => secondary ? Response.json({ message: 'You have exceeded a secondary rate limit. Please wait.' },
    { status: 403, headers: { 'x-ratelimit-remaining': '4000' } }) : new Response(null, { status: 403, headers: { 'retry-after': '600' } });
  route.handler = (path, ...args) => path.endsWith('/assignees') ? limited() : handler(path, ...args);
  await seed('batch');
  await run();
  const { github_until } = (await runtime(env).load()).control;
  assert.ok(github_until >= job().due);
  assert.equal(job().state, 'queued');
  assert.equal(job().attempts, 1);
  assert.equal(JSON.parse(job().progress).issue, issue.number);
  issue.labels = [{ name: 'review-followup' }, { name: 'status:blocked' }];
  await runOne(env, id, github_until + 1);
  assert.equal(job().stage, 'handoff');
  assert.equal(calls.filter(c => c.path.startsWith('issues?')).length, 1);
  assert.equal(calls.filter(c => c.path.endsWith('/assignees')).length, 1);
  assert.ok(!calls.some(c => c.path === 'issues' || c.method === 'PATCH'));
});
}

test('a label change on the last read prevents assignment; a removed ownership marker prevents cleanup', async t => {
  const { env, seed, run, job, issue, calls, comments, route } = ownedIssue(t);
  env.DISPATCH_AGENT_ASSIGNMENT = 'on';
  const handler = route.handler;
  route.handler = (path, ...args) => {
    if (path === 'issues/81') issue.labels.push({ name: 'status:blocked' });
    return handler(path, ...args);
  };
  await seed('batch');
  await run();
  assert.equal(job().state, 'queued');
  assert.equal(job().attempts, 0);
  issue.body = 'No longer managed';
  route.handler = handler;
  await run();
  assert.equal(job().stage, 'handoff');
  assert.equal(comments.length, 0);
  assert.ok(!calls.some(c => c.path.endsWith('/assignees') || c.path === 'issues' || c.method === 'PATCH'));
});

test('a late finding sharing an unchanged-master batch key never adopts or blocks that batch issue', async t => {
  const { seed, run, job, issue, comments, calls } = ownedIssue(t);
  // The earlier batch owns this key and issue, but lists only its own finding.
  issue.body = `${marker('agent:7:1')}\n7:inline:18 https://github.com/${REPO}/pull/7#discussion_r18`;
  await seed('batch');
  await run();
  assert.equal(job().stage, 'handoff');
  assert.equal(JSON.parse(job().progress).issue, undefined);
  assert.ok(calls.filter(c => c.path.startsWith('issues?')).length >= 1);
  assert.equal(comments.length, 0);
  assert.ok(!calls.some(c => c.method === 'PATCH' || c.path === 'issues'));
  assert.deepEqual(issue.labels.map(l => l.name), ['review-followup','status:in-progress','priority:p2','status:ready']);
});

for (const merged of [false, true]) {
  test(`edited feedback during patch recovery restarts without a destination handoff (merged=${merged})`, async t => {
    const { seed, run, job, source, route, calls, db } = fixture(t);
    if (merged) source.state = 'MERGED';
    await seed('apply', { parent });
    db.exec(`UPDATE dispatch_jobs SET revision='edited-before'`);
    if (merged) db.prepare('UPDATE dispatch_heads SET fix_base=? WHERE pr=7').run(parent);
    route.handler = (path, method) => {
      if (method !== 'GET') return {};
      if (path === `git/commits/${sha}`) return { message: 'unrelated', parents: [{ sha: revert }] };
      if (path.startsWith('git/ref/')) return new Response(null, { status: 404 });
      throw new Error(`Unexpected request ${path}`);
    };
    await run();
    assert.equal(job().stage, 'new');
    assert.equal(job().state, 'queued');
    assert.equal(job().generation, 1);
    assert.ok(!calls.some(c => c.path.endsWith('/replies') || c.path.endsWith('/comments')));
  });
}

test('a merged-source retry keeps its saved master destination; the owned fix branch must stay put', async t => {
  const { seed, run, job, route, issue, calls, env, db, data } = ownedIssue(t);
  env.DISPATCH_AGENT_ASSIGNMENT = 'on';
  const handler = route.handler;
  let master = revert;
  route.handler = (path, method, body) => {
    if (path === 'git/ref/heads/master') return { object: { sha: master } };
    if (path === 'issues/81/assignees') {
      issue.assignees = [{ login: 'copilot-swe-agent[bot]' }];
      return issue;
    }
    if (path === 'git/ref/heads/review-dispatch/fix-7') return { object: { sha: master } };
    return handler(path, method, body);
  };
  const saved = { ...data, destination: parent, tag: 'dispatch-7-1', parent: sha, items: ['7:inline:17'],
    revisions: { '7:inline:17': '' } };
  db.prepare('INSERT INTO dispatch_rounds VALUES(?,?,?)').run(7, parent, 1);
  await seed('batch', saved);
  await run();
  assert.equal(job().stage, 'agent');
  assert.equal(JSON.parse(job().progress).destination, parent);
  assert.ok(!calls.some(c => c.path === 'git/ref/heads/master'));
  db.prepare('UPDATE dispatch_heads SET fix_base=? WHERE pr=7').run(parent);
  await seed('batch', saved);
  await run();
  assert.equal(job().stage, 'handoff');
  assert.match(calls.filter(c => c.path.endsWith('/replies')).at(-1).body.body, /missing or changed/);
});

test('timeout handoff marks an owned issue once, retaining unrelated labels and respecting holds', async t => {
  const { seed, run, issue, comments, calls, data } = ownedIssue(t);
  data.started -= 86_400_000;
  issue.title = 'Owner hold';
  await seed('agent', data);
  await run();
  assert.equal(comments.length, 0);
  issue.title = 'Ordinary repair';
  for (let i = 0; i < 2; i++) {
    await seed('agent', data);
    await run();
  }
  assert.equal(comments.length, 1);
  assert.equal(calls.filter(c => c.method === 'PATCH').length, 1);
  assert.deepEqual(issue.labels.map(l => l.name), ['review-followup','priority:p2','status:blocked']);
  // The blocked note names the exact blocker and the owner decision required.
  assert.match(comments[0].body,
    /Blocker: The repair has not cleared verification within 24 hours\. Decision needed: inspect/);
});

test('a membership change on the final issue read prevents the blocked note and label', async t => {
  const { seed, run, job, issue, comments, calls, route, data } = ownedIssue(t);
  data.started -= 86_400_000;
  await seed('agent', { ...data, items: ['7:inline:17'] });
  const handler = route.handler;
  let reads = 0;
  route.handler = (path, method, body) => {
    // The final pre-write GET sees the finding line removed after the ownership read.
    if (path === 'issues/81' && method === 'GET' && ++reads > 1) issue.body = marker('agent:7:1');
    return handler(path, method, body);
  };
  await run();
  assert.equal(job().stage, 'reconcile');
  assert.equal(job().state, 'queued');
  assert.equal(comments.length, 0);
  assert.ok(!calls.some(c => c.method === 'PATCH'));
});

for (const peerState of ['queued', 'preview']) {
  test(`a stop fences every ${peerState} batch peer before announcing, so no peer can land the repair`, async t => {
  const { seed, run, job, issue, comments, calls, route, data, db, ctx, source } = ownedIssue(t);
  source.reviewThreads.nodes.push(thread(18));
  const items = ['7:inline:17', '7:inline:18'];
  issue.body += `\n7:inline:18 https://github.com/${REPO}/pull/7#discussion_r18`;
  const progress = { ...data, items, revisions: { '7:inline:17': '', '7:inline:18': '' } };
  await seed('agent', progress);
  await enqueue(ctx, 7, 'inline:18');
  db.prepare(`UPDATE dispatch_jobs SET stage='agent',state=?,progress=?,due=? WHERE id='7:inline:18'`)
    .run(peerState, JSON.stringify(progress), ctx.now + 10 * TICK);
  db.exec(`UPDATE dispatch_jobs SET revision='v1' WHERE id='7:inline:17'`);
  source.reviewThreads.nodes[0].comments.nodes[0].updatedAt = 'v2';
  const peer = () => db.prepare(`SELECT stage,progress FROM dispatch_jobs WHERE id='7:inline:18'`).get();
  const handler = route.handler;
  let atAnnouncement;
  route.handler = (path, method, body) => {
    if (path.endsWith('/replies') && !atAnnouncement) atAnnouncement = peer().stage;
    if (path === 'issues/81' && method === 'PATCH') return new Response(null, { status: 422 });
    return handler(path, method, body);
  };
  await run();
  assert.equal(job().stage, 'reconcile');
  assert.equal(atAnnouncement, 'reconcile');
  assert.equal(peer().stage, 'reconcile');
  assert.match(JSON.parse(peer().progress).notice, /^Another finding in this repair batch stopped automatic repair: Feedback changed/);
  assert.equal(comments.length, 1);
  assert.ok(!calls.some(c => c.method === 'PUT'));
  });
}

test('a batch peer that escaped the stop fence cannot land the repair later', async t => {
  const { seed, run, job, issue, calls, data, db, ctx, source } = ownedIssue(t);
  source.reviewThreads.nodes.push(thread(18));
  const items = ['7:inline:17', '7:inline:18'];
  issue.body += `\n7:inline:18 https://github.com/${REPO}/pull/7#discussion_r18`;
  const progress = { ...data, items, revisions: { '7:inline:17': '', '7:inline:18': '' } };
  await seed('agent', progress);
  // A peer stopped while this job was outside the fence, e.g. leased by an earlier invocation.
  await enqueue(ctx, 7, 'inline:18');
  db.prepare(`UPDATE dispatch_jobs SET stage='handoff',state='done',progress=? WHERE id='7:inline:18'`)
    .run(JSON.stringify({ ...progress, outcome: 'handoff' }));
  await run();
  assert.equal(job().stage, 'handoff');
  assert.equal(job().state, 'done');
  assert.match(calls.filter(c => c.path.endsWith('/replies')).at(-1).body.body, /Another finding in this repair batch stopped/);
  assert.ok(!calls.some(c => c.method === 'PUT' || c.path.startsWith('pulls?')));
});

test('a merged batch with a saved key but lost issue response hands off on edit and blocks the rediscovered issue', async t => {
  const { seed, run, job, issue, comments, data, db, source } = ownedIssue(t);
  await seed('batch', { key: data.key, base: 'master', started: data.started, items: ['7:inline:17'],
    revisions: { '7:inline:17': 'v1' } });
  db.exec(`UPDATE dispatch_jobs SET revision='v1'`);
  source.reviewThreads.nodes[0].comments.nodes[0].updatedAt = 'v2';
  await run();
  assert.equal(job().stage, 'handoff');
  assert.equal(comments.length, 1);
  assert.deepEqual(issue.labels.map(l => l.name), ['review-followup','priority:p2','status:blocked']);
});

for (const prior of [0, 4]) {
  test(`a failed blocked-issue update retries only reconciliation, with its own attempt budget (prior=${prior})`, async t => {
  const { seed, run, job, issue, comments, calls, route, data, db, env, id } = ownedIssue(t);
  data.started -= 86_400_000;
  await seed('agent', data);
  db.prepare(`UPDATE dispatch_jobs SET attempts=?`).run(prior);
  const handler = route.handler;
  let failures = 1;
  route.handler = (path, method, body) => {
    if (path === 'issues/81' && method === 'PATCH' && failures-- > 0) return new Response(null, { status: 422 });
    return handler(path, method, body);
  };
  await run();
  assert.equal(job().state, 'queued');
  assert.equal(job().stage, 'reconcile');
  assert.equal(job().attempts, 1);
  assert.equal(JSON.parse(job().progress).outcome, 'handoff');
  const handoffs = calls.filter(c => c.path.endsWith('/replies')).length;
  assert.equal(handoffs, 1);
  await runOne(env, id, job().due);
  assert.equal(job().state, 'done');
  assert.equal(job().stage, 'handoff');
  assert.equal(comments.length, 1);
  assert.deepEqual(issue.labels.map(l => l.name), ['review-followup','priority:p2','status:blocked']);
  assert.equal(calls.filter(c => c.path.endsWith('/replies')).length, handoffs);
  assert.ok(!calls.some(c => c.method === 'PUT' || c.path.startsWith('pulls?')));
  });
}

test('a handoff reply whose response is lost is fenced first, so retries only re-announce and clean up', async t => {
  const { seed, run, job, issue, comments, calls, route, data, env, id, source } = ownedIssue(t);
  data.started -= 86_400_000;
  await seed('agent', data);
  const handler = route.handler;
  let lose = true;
  route.handler = (path, method, body) => {
    const result = handler(path, method, body);
    if (path.endsWith('/replies') && lose) {
      lose = false;
      throw new TypeError('Response lost after GitHub accepted the reply');
    }
    return result;
  };
  await run();
  assert.equal(job().state, 'queued');
  assert.equal(job().stage, 'reconcile');
  assert.equal(JSON.parse(job().progress).notice, 'The repair has not cleared verification within 24 hours.');
  assert.equal(source.reviewThreads.nodes[0].comments.nodes.length, 2);
  await runOne(env, id, Date.now() + 2 * TICK);
  assert.equal(job().state, 'done');
  assert.equal(job().stage, 'handoff');
  assert.equal(calls.filter(c => c.path.endsWith('/replies')).length, 1);
  assert.equal(comments.length, 1);
  assert.deepEqual(issue.labels.map(l => l.name), ['review-followup','priority:p2','status:blocked']);
  assert.ok(!calls.some(c => c.method === 'PUT' || c.path.startsWith('pulls?')));
});

for (const [expired, known] of [[false, true], [true, true], [false, false], [true, false]]) {
  test(`terminal repair failures report the blocked issue before staying dead (expired=${expired}, saved issue=${known})`, async t => {
    const { seed, run, job, db, data, env, issue, comments } = ownedIssue(t);
    // An unsaved number is rediscovered through the marker before cleanup.
    await seed('agent', known ? data : { ...data, issue: undefined });
    if (expired) {
      db.exec(`UPDATE dispatch_jobs SET state='leased',lease=1,attempts=5`);
      await sweep(env);
    } else {
      db.exec(`UPDATE dispatch_jobs SET attempts=4`);
      await run();
    }
    assert.equal(job().stage, 'notify');
    await run();
    assert.equal(job().state, 'dead');
    assert.equal(comments.length, 1);
    assert.deepEqual(issue.labels.map(l => l.name), ['review-followup','priority:p2','status:blocked']);
    assert.match(comments[0].body, /Blocker: Retries were exhausted before the repair could be verified\. Decision needed/);
  });
}

test('only the tagged, ready agent child reaches manual squash handoff; the parent cannot be atomically guarded', async t => {
  const { seed, ctx, run, job, source, route, calls, db } = fixture(t);
  const data = { tag: 'dispatch-7-1', key: 'agent:7:1', parent: sha, base: 'feature', items: ['7:inline:17'],
    revisions: { '7:inline:17': '' } };
  await seed('agent', data);
  source.reviewThreads.nodes[0].comments.nodes[0].path = 'tests/list.test.mjs';
  source.comments.nodes.push({ author: { login: owner }, body: marker(data.key) });
  const fix = { ...pr(8), body: `\`dispatch-7-1\`\nFixed 7:inline:17 at ${sha}`, author: { login: 'copilot-swe-agent' },
    headRefName: 'copilot/repair', baseRefName: 'feature', mergeStateStatus: 'CLEAN', mergeable: 'MERGEABLE',
    reviewThreads: page(), reviewDecision: null, reviewRequests: { totalCount: 0 } };
  const result = { number: 8, body: fix.body, user: { login: owner }, draft: false,
    head: { repo: { full_name: REPO }, ref: fix.headRefName } };
  await observe(ctx, 8, sha);
  db.prepare('UPDATE dispatch_heads SET observed=?').run(ctx.now - 4 * TICK);
  route.handler = (path, method, body) => {
    if (path.startsWith('pulls?')) return [result];
    if (path.startsWith('pulls/8/files')) return [{ filename: 'tests/list.test.mjs', changes: 2 }];
    if (body?.variables?.number === 8) return { data: { repository: { pullRequest: fix } } };
    if (path.endsWith('/replies') || path === 'issues/7/comments') return {};
    if (method === 'PUT') return { merged: true };
    throw new Error('Unexpected request');
  };
  await run();
  assert.equal(job().state, 'queued');
  result.user.login = 'copilot-swe-agent[bot]';
  result.draft = true;
  await run();
  assert.equal(calls.filter(c => c.method === 'PUT').length, 0);
  result.draft = false;
  await seed('agent', { ...data, items: [...data.items, '7:inline:19'] });
  await run();
  assert.equal(job().stage, 'handoff');
  assert.equal(calls.filter(c => c.method === 'PUT').length, 0);
  await seed('agent', data);
  fix.comments.nodes.push({ ...finding(36), author: { login: 'other-bot' }, body: 'Agent status' });
  await run();
  assert.equal(job().stage, 'handoff');
  assert.match(calls.at(-1).body.body, /cannot be automatically accounted/);
  fix.comments.nodes = [];
  await seed('agent', data);
  fix.comments.nodes.push({ ...finding(33), author: { login: owner }, body: 'This needs another change' });
  await run();
  assert.equal(calls.filter(c => c.method === 'PUT').length, 0);
  fix.comments.nodes = [];
  fix.reviews.nodes.push({ ...finding(30), author: { login: owner }, submittedAt: '2026-01-01',
    state: 'COMMENTED', body: 'Please wait.' });
  await run();
  assert.equal(calls.filter(c => c.method === 'PUT').length, 0);
  fix.reviews.nodes = [];
  const root = { ...finding(41), author: { login: owner }, updatedAt: 'v1' };
  fix.comments.nodes = [root, { ...root, fullDatabaseId: '42', body: `🤖 Review dispatcher ${marker('ask:8:talk:41')}` },
    { ...root, fullDatabaseId: '43', updatedAt: 'v2', body: '8:talk:41 as described' }];
  await enqueue(ctx, 8, 'talk:41');
  const account = db.prepare(`UPDATE dispatch_jobs SET state='done',stage='accounted',revision=? WHERE id='8:talk:41'`);
  account.run('v1');
  await run();
  assert.equal(calls.filter(c => c.method === 'PUT').length, 0);
  account.run(JSON.stringify(['v1', ['43', 'v2']]));
  await run();
  assert.equal(job().state, 'queued');
  assert.equal(calls.at(-1).path, 'issues/7/comments');
  assert.match(calls.at(-1).body.body, /cannot guard both heads.*squash manually/);
  assert.ok(!calls.some(c => c.method === 'PUT'));
});

async function stackedRepair(t) {
  const f = fixture(t);
  const data = { tag: 'dispatch-7-1', key: 'agent:7:1', parent: sha, base: 'feature', items: [f.id],
    revisions: { [f.id]: '' } };
  f.source.comments.nodes.push({ author: { login: owner }, body: marker(data.key) });
  f.source.reviewThreads.nodes[0].comments.nodes[0].path = 'tests/list.test.mjs';
  const fix = { ...pr(8), body: `\`${data.tag}\`\nFixed ${f.id} at ${sha}`, author: { login: 'copilot-swe-agent' },
    headRefName: 'copilot/repair', baseRefName: 'feature', mergeStateStatus: 'CLEAN', mergeable: 'MERGEABLE',
    reviewThreads: page(), reviewDecision: null, reviewRequests: { totalCount: 0 } };
  const files = [{ filename: 'tests/list.test.mjs', changes: 2, additions: 1 }];
  await observe(f.ctx, 8, sha);
  f.route.handler = (path, method, body) => {
    if (path.startsWith('pulls?')) return [{ number: 8, body: fix.body, user: { login: 'copilot-swe-agent[bot]' },
      head: { repo: { full_name: REPO }, ref: fix.headRefName } }];
    if (path.startsWith('pulls/8/files')) return files;
    if (body?.variables?.number === 8) return { data: { repository: { pullRequest: fix } } };
    if (path.endsWith('/comments') || path.endsWith('/replies')) return {};
    throw new Error('Unexpected request');
  };
  const check = async () => {
    await f.seed('agent', data);
    await f.run();
    assert.ok(!f.calls.some(c => c.method === 'PUT'));
    return f.job().stage;
  };
  return { ...f, data, fix, files, check };
}

test('regression evidence is required per application finding and accepts Python and PowerShell suites', async t => {
  const { data, fix, files, source, check, calls } = await stackedRepair(t);
  const app = { ...thread(18) };
  app.comments.nodes[0].path = 'inference/gateway.py';
  source.reviewThreads.nodes.push(app);
  data.items.push('7:inline:18');
  data.revisions['7:inline:18'] = '';
  files.push({ filename: 'inference/gateway.py', changes: 2, additions: 1 },
    { filename: 'tests/gateway_test.py', changes: 3, additions: 3 });
  fix.body += `\nFixed 7:inline:18 at ${sha}`;
  assert.equal(await check(), 'handoff');
  assert.match(calls.at(-1).body.body, /missing verified outcomes/);
  // The test-only finding needs no regression line even beside an application fix.
  fix.body += '\nRegression 7:inline:18: tests/gateway_test.py';
  assert.equal(await check(), 'agent');
  assert.match(calls.at(-1).body.body, /squash manually/);
  files[2].filename = 'tests/tunnel-health.test.ps1';
  fix.body = fix.body.replace('tests/gateway_test.py', 'tests/tunnel-health.test.ps1');
  assert.equal(await check(), 'agent');
});

test('an executable helper under tests/ needs regression evidence from a recognised test file', async t => {
  const { data, fix, files, source, check, calls } = await stackedRepair(t);
  const app = { ...thread(18) };
  app.comments.nodes[0].path = 'tests/serve.py';
  source.reviewThreads.nodes.push(app);
  data.items.push('7:inline:18');
  data.revisions['7:inline:18'] = '';
  files.push({ filename: 'tests/serve.py', changes: 2, additions: 1 });
  fix.body += `\nFixed 7:inline:18 at ${sha}`;
  assert.equal(await check(), 'handoff');
  assert.match(calls.at(-1).body.body, /missing verified outcomes/);
  files.push({ filename: 'tests/serve_test.py', changes: 3, additions: 3 });
  fix.body += '\nRegression 7:inline:18: tests/serve_test.py';
  assert.equal(await check(), 'agent');
});

for (const conclusion of ['cancelled', 'timed_out']) {
  test(`an edited merged-source finding whose CI was ${conclusion} stays handed off instead of restarting`, async t => {
    const { seed, run, source, route, job, db, calls } = fixture(t);
    await seed('ci', { sha, parent });
    source.state = 'MERGED';
    db.exec(`UPDATE dispatch_jobs SET revision='v1'`);
    source.reviewThreads.nodes[0].comments.nodes[0].updatedAt = 'v2';
    route.handler = path => {
      if (path.startsWith('actions/')) return { workflow_runs: [{ head_sha: sha, event: 'pull_request', status: 'completed',
        conclusion, path: '.github/workflows/pages.yml', pull_requests: [{ number: 7 }] }] };
      if (path.endsWith('/replies')) return {};
      throw new Error(`Unexpected request ${path}`);
    };
    await run();
    assert.equal(job().stage, 'handoff');
    assert.equal(job().state, 'done');
    assert.equal(job().generation, 0);
    assert.match(job().revision, /v2/);
    assert.match(calls.filter(c => c.path.endsWith('/replies')).at(-1).body.body, /merged repair needs verification/);
  });
}

test('a modified application file named like a test is not its own regression evidence', async t => {
  const { data, fix, files, source, check, calls } = await stackedRepair(t);
  const app = { ...thread(18) };
  app.comments.nodes[0].path = 'inference/test_threads_post.py';
  source.reviewThreads.nodes.push(app);
  data.items.push('7:inline:18');
  data.revisions['7:inline:18'] = '';
  files.push({ filename: 'inference/test_threads_post.py', changes: 2, additions: 1 });
  fix.body += `\nFixed 7:inline:18 at ${sha}\nRegression 7:inline:18: inference/test_threads_post.py`;
  assert.equal(await check(), 'handoff');
  assert.match(calls.at(-1).body.body, /missing verified outcomes/);
  files.push({ filename: 'tests/test_threads_post.py', changes: 3, additions: 3 });
  fix.body = fix.body.replace('Regression 7:inline:18: inference/', 'Regression 7:inline:18: tests/');
  assert.equal(await check(), 'agent');
});

test('stacked inspection shares the inspected child head with matching batch members before inviting a squash', async t => {
  const { data, fix, source, ctx, db, route, check, calls } = await stackedRepair(t);
  source.reviewThreads.nodes.push({ ...thread(18), comments: page({ ...finding(18), path: 'tests/list.test.mjs' }) });
  data.items.push('7:inline:18:r1');
  data.revisions['7:inline:18:r1'] = '';
  fix.body += `\nFixed 7:inline:18:r1 at ${sha}`;
  for (const [id, progress] of [['inline:18', data], ['inline:19', { ...data, key: 'agent:7:2' }]]) {
    await enqueue(ctx, 7, id);
    db.prepare(`UPDATE dispatch_jobs SET stage='agent',progress=? WHERE id=?`).run(JSON.stringify(progress), `7:${id}`);
  }
  // A restarted peer keeps its row ID, while batch progress uses its generation-qualified key.
  db.exec(`UPDATE dispatch_jobs SET generation=1 WHERE id='7:inline:18'`);
  const peer = id => JSON.parse(db.prepare('SELECT progress FROM dispatch_jobs WHERE id=?').get(id).progress);
  const handler = route.handler;
  let invited;
  route.handler = (path, method, body) => {
    if (path === 'issues/7/comments' && method === 'POST') invited = peer('7:inline:18').repairHead;
    return handler(path, method, body);
  };
  assert.equal(await check(), 'agent');
  assert.match(calls.at(-1).body.body, /squash manually/);
  assert.equal(invited, fix.headRefOid);
  assert.equal(peer('7:inline:18').repairHead, fix.headRefOid);
  assert.equal(peer('7:inline:19').repairHead, undefined);
});

test('resolved owner replies are independently revisioned; an edit can stop landing without reopening a thread', async t => {
  const { fix, db, check, calls } = await stackedRepair(t);
  const reply = { ...finding(43), author: { login: owner }, body: 'LGTM', updatedAt: 'v1' };
  const resolved = { ...thread(40), isResolved: true };
  resolved.comments.nodes.push(reply);
  fix.reviewThreads.nodes.push(resolved);
  const read = db.prepare(`SELECT revision,stage FROM dispatch_jobs WHERE id='8:reply:43'`);
  assert.equal(await check(), 'agent');
  assert.deepEqual({ ...read.get() }, { revision: 'v1', stage: 'accounted' });
  reply.updatedAt = 'v2';
  reply.body = 'Still broken; do not merge.';
  fix.reviewThreads.nodes.push(thread(44));
  assert.equal(await check(), 'handoff');
  assert.deepEqual({ ...read.get() }, { revision: 'v2', stage: 'handoff' });
  assert.ok(!calls.some(c => c.body?.query?.startsWith('mutation')));
});

test('a truncated opinionated review list cannot clear the child even without reviewDecision', async t => {
  const { fix, check, job, calls } = await stackedRepair(t);
  fix.latestOpinionatedReviews.pageInfo.hasNextPage = true;
  await check();
  assert.equal(job().attempts, 1);
  assert.ok(!calls.some(c => c.path.endsWith('/comments') || c.body?.query?.startsWith('mutation')));
});

test('an empty changes-requested review and terminal unresolved child jobs cause immediate handoff', async t => {
  const { fix, db, ctx, check, calls } = await stackedRepair(t);
  fix.latestOpinionatedReviews = page({ id: 'review-42', state: 'CHANGES_REQUESTED' });
  assert.equal(await check(), 'handoff');
  assert.ok(calls.some(c => c.body?.query?.includes('latestOpinionatedReviews')));
  fix.latestOpinionatedReviews = page();
  fix.reviewThreads.nodes.push(thread(42));
  await enqueue(ctx, 8, 'inline:42');
  for (const state of ['done','dead']) {
    db.prepare(`UPDATE dispatch_jobs SET state=?, stage=? WHERE id='8:inline:42'`).run(state, state === 'done' ? 'handoff' : 'new');
    assert.equal(await check(), 'handoff');
    assert.match(calls.at(-1).body.body, /cannot be automatically accounted/);
  }
});

test('only current owner visual sign-off and added regression evidence permit application repair handoff for squash', async t => {
  const { fix, source, files, check, calls } = await stackedRepair(t);
  source.reviewThreads.nodes[0].comments.nodes[0].path = 'studio/list.js';
  files.push({ filename: 'studio/list.js', changes: 2, additions: 1 });
  const sign = oid => ({ author: { login: owner }, body: `Visual verification passed ${oid}`, isMinimized: false });
  fix.comments.nodes.push(sign(parent));
  assert.equal(await check(), 'handoff');
  assert.match(calls.at(-1).body.body, /rendered/);
  fix.comments.nodes.push(sign(sha));
  assert.equal(await check(), 'handoff');
  assert.match(calls.at(-1).body.body, /missing verified outcomes/);
  fix.body += '\nRegression 7:inline:17: tests/list.test.mjs';
  files[0].additions = 0;
  assert.equal(await check(), 'handoff');
  files[0].additions = 1;
  assert.equal(await check(), 'agent');
  assert.match(calls.at(-1).body.body, /squash manually/);
});

test('only the active marked child may triage acknowledgments; it cannot start its own repair', async t => {
  const { seed, ctx, source, env, route, db, calls } = fixture(t);
  const data = { tag: 'dispatch-7-1', key: 'agent:7:1', parent: sha, base: 'feature' };
  await seed('agent', data);
  const fix = { ...pr(8), body: '`dispatch-7-1`', author: { login: 'copilot-swe-agent' },
    headRefName: 'copilot/repair', baseRefName: 'feature', reviewThreads: page(),
    comments: page({ ...finding(34), author: { login: owner }, body: 'LGTM', updatedAt: 'v1' },
      { ...finding(35), author: { login: owner }, body: 'Please fix this', updatedAt: 'v2' }) };
  route.handler = () => ({ data: { repository: { pullRequest: fix } } });
  const scan = async () => {
    await enqueue(ctx, 8, 'scan', true);
    await runOne(env, '8:scan');
  };
  await scan();
  const children = db.prepare(`SELECT stage FROM dispatch_jobs WHERE pr=8 AND id LIKE '%:talk:%' ORDER BY id`);
  assert.equal(children.all().length, 0);
  source.comments.nodes.push({ author: { login: owner }, body: marker(data.key) });
  await scan();
  await runOne(env, '8:talk:34');
  await runOne(env, '8:talk:35');
  assert.deepEqual(children.all().map(row => row.stage), ['accounted', 'handoff']);
  assert.ok(calls.every(c => c.body?.query?.startsWith('query DispatchReview')));
});

test('an altered small patch blocks both landing and post-merge resolution', async t => {
  const { seed, run, source, route, job, calls, ctx, db } = fixture(t);
  source.state = 'MERGED';
  const fix = { ...pr(8), headRefName: 'review-dispatch/fix-7', author: { login: owner },
    body: marker('fix:7'), mergeCommit: { oid: sha } };
  await observe(ctx, 8, sha);
  route.handler = (path, method, body) => {
    if (body?.variables?.number === 8) return { data: { repository: { pullRequest: fix } } };
    if (path === `git/commits/${parent}`) return { tree: { sha: tree } };
    if (path === `git/commits/${sha}`) return { tree: { sha: revert } };
    if (path === `git/trees/${tree}` || path === `git/trees/${revert}`) return { tree: [
      { path: 'studio', mode: '040000', type: 'tree', sha: path.endsWith(tree) ? parent : sha }] };
    if (path.startsWith('git/trees/')) return { tree: [
      { path: 'list.test.js', mode: '100644', type: 'blob', size: 15, sha: path.endsWith(parent) ? tree : revert }] };
    return {};
  };
  for (const state of ['OPEN','MERGED']) {
    fix.state = state;
    await seed('fix', { number: 8, sha: parent });
    db.prepare('UPDATE dispatch_heads SET observed=?').run(ctx.now - 4 * TICK);
    await run();
    assert.equal(job().stage, 'handoff');
    assert.match(calls.at(-1).body.body, /no longer matches/);
    assert.ok(!calls.some(c => c.method === 'PUT' || c.body?.query?.startsWith('mutation')));
  }
});

test('a managed fix into master uses squash and the reviewed SHA only after gate inspection', async t => {
  const { seed, ctx, run, source, route, calls, db, job } = fixture(t);
  source.state = 'MERGED';
  source.reviewThreads.nodes[0].comments.nodes[0].path = 'tests/list.test.js';
  const review = { id: 'review', state: 'COMMENTED', isCopilotCodeReview: true, isMinimized: false,
    submittedAt: '2026-01-01', commit: { oid: sha }, body: '' };
  const build = { name: 'build', status: 'COMPLETED', conclusion: 'SUCCESS',
    checkSuite: { app: { slug: 'github-actions' }, workflowRun: { databaseId: 23 } } };
  const fix = { ...pr(8), headRefName: 'review-dispatch/fix-7', author: { login: owner },
    body: marker('fix:7'), baseRef: { target: { oid: parent } }, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
    reviewRequests: { totalCount: 0 }, reviewDecision: null, latestOpinionatedReviews: page(),
    reviews: page(review), reviewThreads: page(), commits: page({ commit: { oid: sha,
      statusCheckRollup: { state: 'SUCCESS', contexts: page(build) } } }) };
  await seed('fix', { number: 8, sha });
  await observe(ctx, 8, sha);
  db.prepare('UPDATE dispatch_heads SET observed=?').run(ctx.now - 4 * TICK);
  route.handler = (path, method, body) => {
    if (body?.variables?.number === 8) return { data: { repository: { pullRequest: fix } } };
    if (path === `git/commits/${sha}`) return { tree: { sha: tree } };
    if (path === `git/trees/${tree}`) return { tree: [{ type: 'tree', path: 'tests', mode: '040000', sha }] };
    if (path === `git/trees/${sha}`) return { tree: [{ type: 'blob', path: 'list.test.js', mode: '100644', size: 8, sha }] };
    if (path === 'actions/runs/23') return { path: '.github/workflows/pages.yml', event: 'pull_request',
      conclusion: 'success', head_sha: sha, pull_requests: [{ number: 8, head: { sha } }] };
    if (path === 'pulls/8/merge') return { merged: true, sha: revert };
    throw new Error('Unexpected fix PR request');
  };
  await run();
  assert.ok(JSON.parse(job().progress).inspected);
  assert.ok(!calls.some(c => c.method === 'PUT'));
  await run();
  assert.deepEqual(calls.filter(c => c.method === 'PUT'), [{ path: 'pulls/8/merge', method: 'PUT',
    body: { sha, merge_method: 'squash', commit_message: marker('merge:8') } }]);
  // An external merge before the dispatcher observed a green gate must also be verified.
  await seed('fix', { number: 8, sha });
  fix.state = 'MERGED';
  fix.mergeCommit = { oid: revert };
  fix.reviews = page();
  let green = false;
  const initial = route.handler;
  route.handler = (path, method, body) => {
    if (path === `git/commits/${revert}`) return { tree: { sha: tree } };
    if (path.startsWith('actions/workflows/')) return { workflow_runs: green ? [{ head_sha: sha, event: 'pull_request',
      status: 'completed', conclusion: 'success', path: '.github/workflows/pages.yml', pull_requests: [{ number: 8 }] }] : [] };
    if (path.endsWith('/comments') || path.endsWith('/replies')) return {};
    if (body?.query?.startsWith('mutation')) return { data: { resolveReviewThread: { thread: { isResolved: true } } } };
    return initial(path, method, body);
  };
  await run();
  assert.equal(job().state, 'queued');
  green = true;
  await run();
  assert.equal(job().state, 'queued');
  assert.ok(!calls.some(c => c.body?.query?.startsWith('mutation')));
  fix.reviews = page(review);
  await run();
  assert.equal(job().stage, 'resolved');
});

test('fourth head is held and posts a single escalation across all paths', async t => {
  const { seed, run, source, route, db, job } = fixture(t);
  await seed('batch');
  db.exec(`INSERT INTO dispatch_rounds VALUES (7,'one',1),(7,'two',2),(7,'three',3)`);
  route.handler = (path, method, payload) => {
    source.comments.nodes.push({ author: { login: owner }, body: payload.body });
    return {};
  };
  await run();
  await seed('batch');
  await run();
  assert.equal(job().state, 'done');
  assert.equal(source.comments.nodes.length, 1);
  assert.match(source.comments.nodes[0].body, /three repair rounds/);
});

test('merged sources count distinct destination heads and hand off an unavailable repair instead of losing it', async t => {
  const { seed, run, source, route, db, job, calls } = fixture(t);
  source.state = 'MERGED';
  await seed('batch');
  db.prepare('INSERT INTO dispatch_rounds VALUES(?,?,?)').run(7, sha, 1);
  db.exec(`INSERT INTO dispatch_rounds VALUES (7,'two',2),(7,'three',3)`);
  route.handler = path => path === 'git/ref/heads/master' ? { object: { sha: parent } } : {};
  await run();
  assert.equal(job().stage, 'handoff');
  assert.match(calls.at(-1).body.body, /three repair rounds/);
  await seed();
  db.prepare('UPDATE dispatch_heads SET fix_base=?,fix_pr=8 WHERE pr=7').run(parent);
  route.handler = path => path === 'https://api.github.com/graphql' ?
    { data: { repository: { pullRequest: { ...pr(8), state: 'CLOSED' } } } } : {};
  await run();
  assert.equal(job().stage, 'handoff');
  assert.match(calls.at(-1).body.body, /no longer available/);
});

test('agent wait reaches a marked owner handoff even without a matching repair', async t => {
  const { seed, run, job, calls, ctx, route } = fixture(t);
  route.handler = () => ({});
  await seed('agent', { started: ctx.now - 86_400_000 });
  await run();
  assert.equal(job().stage, 'handoff');
  assert.equal(job().state, 'done');
  assert.match(calls.at(-1).body.body, /24 hours.*review-dispatch:v1 handoff/s);
});

test('stacked outcomes require the actual squash build, fresh parent review and evidence per finding', async t => {
  const { seed, run, source, route, job, calls } = fixture(t);
  const data = { key: 'agent:7:1', tag: 'dispatch-7-1', parent, base: 'feature', squash: sha, items: ['7:inline:17'],
    revisions: { '7:inline:17': '' }, repairHead: tree };
  await seed('agent', data);
  source.reviewThreads.nodes[0].comments.nodes[0].path = 'tests/list.test.mjs';
  source.comments.nodes.push({ author: { login: owner }, body: marker(data.key) });
  const fix = { ...pr(8), state: 'MERGED', body: '`dispatch-7-1`', author: { login: 'copilot-swe-agent' },
    headRefName: 'copilot/repair', headRefOid: tree, baseRefName: 'feature', reviewThreads: page(), mergeCommit: { oid: sha } };
  let green = false;
  route.handler = (path, method, body) => {
    if (path.startsWith('pulls?')) return [{ number: 8, body: fix.body, user: { login: 'copilot-swe-agent[bot]' },
      head: { repo: { full_name: REPO }, ref: fix.headRefName } }];
    if (body?.variables?.number === 8) return { data: { repository: { pullRequest: fix } } };
    if (path.startsWith('git/ref/')) return new Response(null, { status: 404 });
    if (path === `git/commits/${sha}`) return { parents: [{ sha: parent }] };
    if (path.startsWith('actions/')) return { workflow_runs: green ? [{ head_sha: sha, event: 'pull_request',
      status: 'completed', conclusion: 'success', path: '.github/workflows/pages.yml', pull_requests: [{ number: 7 }] }] : [] };
    if (path.startsWith('pulls/8/files')) return [{ filename: 'tests/list.test.mjs', changes: 2 }];
    if (body?.query?.startsWith('mutation')) return { data: { resolveReviewThread: { thread: { isResolved: true } } } };
    return {};
  };
  await run();
  assert.equal(job().state, 'queued');
  green = true;
  await run();
  assert.equal(job().state, 'queued');
  source.reviews.nodes.push({ isCopilotCodeReview: true, isMinimized: false, state: 'COMMENTED',
    submittedAt: '2026-03-01', commit: { oid: sha }, body: '', comments: { totalCount: 0 } });
  await run();
  assert.equal(job().stage, 'handoff');
  assert.equal(calls.filter(c => c.body?.query?.startsWith('mutation')).length, 0);
  fix.body += `\nFixed 7:inline:17 at ${tree}`;
  await seed('agent', { ...data, parent: revert });
  await run();
  assert.equal(job().stage, 'handoff');
  assert.match(calls.at(-1).body.body, /uninspected parent/);
  // A child squashed before its inspected head was saved cannot be trusted.
  await seed('agent', { ...data, repairHead: undefined });
  await run();
  assert.equal(job().stage, 'handoff');
  assert.match(calls.at(-1).body.body, /uninspected parent or child/);
  await seed('agent', data);
  await run();
  assert.equal(job().stage, 'resolved');
  assert.equal(calls.at(-1).body.variables.thread, 'thread-17');
  assert.ok(!calls.some(c => c.method === 'DELETE' || c.path.startsWith('git/ref/')));
});

test('cron backfills eligible PRs and replays only unacknowledged failed deliveries once', async t => {
  const { env, db, calls, route } = fixture(t);
  db.exec(`INSERT INTO github_receipts(delivery_id,event_type) VALUES ('seen1','push'),('seen2','push')`);
  route.handler = (path, method) => {
    if (path.startsWith('pulls?')) return [7,94].map(number => ({ number, draft: false,
      head: { repo: { full_name: REPO } }, base: { ref: 'master' }, state: 'open' }));
    if (method === 'POST') return {};
    return [{ guid: 'seen1', id: 1, status: 'failed' }, { guid: 'seen2', id: 2, status: 'failed' },
      { guid: 'a', id: 5, status: 'failed' }, { guid: 'b', id: 6, status: 'failed' },
      { guid: 'b', id: 7, status: 'OK', redelivery: true }];
  };
  await sweep(env);
  assert.deepEqual(db.prepare('SELECT id FROM dispatch_jobs').all().map(r => r.id), ['7:scan']);
  assert.deepEqual(calls.filter(c => c.method === 'POST').map(c => c.path), ['hooks/123/deliveries/5/attempts']);
});

test('old open PRs remain eligible after an old full page and missing Webhooks permissions do not pause jobs', async t => {
  const { env, db, calls, route, ctx } = fixture(t);
  const item = { head: { repo: { full_name: REPO } }, base: { ref: 'master' }, draft: false,
    updated_at: '2020-01-01T00:00:00Z', state: 'closed' };
  route.handler = path => path.startsWith('hooks/') ? new Response(null, { status: 403 }) :
    path.endsWith('page=1') ? Array(30).fill({ ...item, number: 1 }) : [{ ...item, number: 9, state: 'open' }];
  await sweep(env, ctx.now);
  await sweep(env, ctx.now + TICK);
  assert.equal(db.prepare('SELECT id FROM dispatch_jobs').get().id, '9:scan');
  assert.equal(calls.filter(c => c.path.startsWith('hooks/')).length, 1);
  assert.equal((await runtime(env).load()).control.github_until, undefined);
});

test('expired leases recover; failures back off and dead-letter on the fifth attempt', async t => {
  const { env, db, seed, job, route, ctx, id, fanout } = fixture(t);
  await seed();
  db.exec(`UPDATE dispatch_jobs SET state='leased',lease=1,attempts=1`);
  route.handler = () => [];
  await sweep(env, ctx.now);
  assert.deepEqual(fanout, [id]);
  assert.equal(job().state, 'queued');
  route.handler = () => new Response(null, { status: 500 });
  db.exec(`UPDATE dispatch_jobs SET stage='ci',progress='{"sha":"invalid"}'`);
  for (let i = 2; i <= 5; i++) {
    const now = Math.max(job().due, ctx.now + i * TICK);
    await runOne(env, id, now);
    assert.equal(job().attempts, i);
    assert.ok(job().due >= now + 2 ** (i - 1) * 60000);
  }
  assert.equal(job().state, 'dead');
});

test('429, 5xx and AI quota errors open circuits and prevent further calls during cooldown', async t => {
  const { env, ctx, route, calls } = fixture(t);
  for (const status of [429, 503]) {
    const dep = runtime(env);
    route.handler = () => new Response(null, { status, headers: { 'retry-after': '600' } });
    await assert.rejects(dep.api('test'), { status });
    assert.equal(dep.control.github_until, dep.now + 600000);
    await assert.rejects(dep.api('test'), /circuit/);
  }
  assert.equal(calls.length, 2);
  env.AI = { run: async () => { throw new Error('4006'); } };
  await assert.rejects(ctx.runAI('test', {}), /4006/);
  await assert.rejects(ctx.runAI('test', {}), /unavailable/);
  await ctx.flush();
  assert.ok((await runtime(env).load()).control.ai_until > ctx.now);
});

test('sweep bounds service fan-out by distinct PRs, pressure, errors and remaining rate limit', async t => {
  const { env, ctx, fanout, route } = fixture(t);
  for (let i = 1; i <= 26; i++) {
    await enqueue(ctx, i, 'inline:17');
    await enqueue(ctx, i, 'inline:18');
  }
  route.handler = () => [];
  await sweep(env);
  assert.equal(fanout.length, 6);
  assert.equal(new Set(fanout.map(id => id.split(':')[0])).size, 6);
  assert.equal(parallelism(2, 0, 0, {}), 2);
  assert.equal(parallelism(24, .7, 0, {}), 1);
  assert.equal(parallelism(24, 0, .05, {}), 1);
  assert.equal(parallelism(24, 0, 0, { remaining: 19, limit: 100 }), 1);
});

test('metrics expose bounded aggregates, CPU failures cause dry-run, and readiness checks liveness and D1', async t => {
  const { env, ctx, get, route } = fixture(t);
  assert.equal((await get('/healthz')).status, 200);
  assert.equal((await get('/readyz')).status, 503);
  env.CF_ANALYTICS_TOKEN = 'synthetic';
  env.CF_ACCOUNT_ID = 'account';
  route.handler = path => path.includes('cloudflare.com') ? { data: { viewer: { accounts: [{
    total: [{ sum: { requests: 10, errors: 3 }, quantiles: { cpuTimeP50: 1200, cpuTimeP99: 9000, wallTimeP99: 35000 } }],
    outcomes: [{ dimensions: { status: 'exceededCpu' }, sum: { requests: 3 } }]
  }] } } } : [];
  await sweep(env, ctx.now);
  assert.equal((await get('/readyz')).status, 200);
  const data = await readMetrics(origin, { token: env.DISPATCHER_METRICS_TOKEN,
    fetchImpl: url => get(new URL(url).pathname), panel: true });
  assert.equal(data.analytics.cpuP99, 9);
  assert.equal(data.analytics.cpuExceeded, 3);
  assert.equal(data.errorRate, .3);
  assert.doesNotMatch(JSON.stringify(data), /synthetic|github\.com|account/);
  await sweep(env, ctx.now + TICK);
  assert.equal((await runtime(env, ctx.now + TICK).load()).mode, 'dry-run');
  delete env.CF_ANALYTICS_TOKEN;
  await sweep(env, ctx.now + 4 * TICK);
  assert.equal((await runtime(env, ctx.now + 7 * TICK).load()).mode, 'on');
  ctx.set('heartbeat', ctx.now - 4 * TICK);
  await ctx.flush();
  assert.equal((await get('/readyz')).status, 503);
  delete env.RECEIPTS;
  assert.equal((await get('/healthz')).status, 200);
  assert.equal((await get('/readyz')).status, 503);
  assert.equal((await get('/metrics')).status, 503);
});

test('runOne publishes first D1 recovery even when it must return before leasing', async t => {
  const { env, db, seed, run, job, ctx } = fixture(t);
  await seed();
  const clock = t.mock.method(Date, 'now', () => ctx.now);
  const broken = t.mock.method(env.RECEIPTS, 'prepare', () => { throw new Error('Unavailable'); });
  await assert.rejects(run(), /Unavailable/);
  broken.mock.restore();
  clock.mock.mockImplementation(() => ctx.now + 31_000);
  await run();
  assert.equal(job().attempts, 0);
  assert.equal((await runtime(env).load()).control.d1_until, Date.now() + TICK);
  assert.equal(db.prepare(`SELECT SUM(value) AS n FROM dispatch_metrics WHERE key='d1.failures'`).get().n, 1);
});

test('the shared write pause is visible before even the first sweep network request', async t => {
  const { env, ctx, route } = fixture(t);
  env.CF_ANALYTICS_TOKEN = 'synthetic';
  env.CF_ACCOUNT_ID = 'synthetic';
  ctx.count('github.attempts');
  ctx.count('github.failures');
  await ctx.flush();
  const observed = [];
  route.handler = async () => {
    observed.push((await runtime(env, ctx.now).load()).mode);
    return [];
  };
  await sweep(env, ctx.now);
  assert.ok(observed.length > 0);
  assert.ok(observed.every(mode => mode === 'dry-run'));
});

test('successful SQL calls cannot dilute the safety pause from a failed external dependency', async t => {
  const { ctx, env, get, route } = fixture(t);
  ctx.count('d1.attempts', 500);
  ctx.count('github.attempts', 100);
  ctx.count('ai.attempts', 3);
  ctx.count('ai.failures', 2);
  await ctx.flush();
  route.handler = () => [];
  await sweep(env, ctx.now);
  const metrics = await (await get('/metrics')).json();
  assert.equal(metrics.errorRate, 2 / 3);
  assert.equal(metrics.mode, 'dry-run');
  assert.equal((await runtime(env).load()).control.safe_until, ctx.now + 6 * TICK);
});
