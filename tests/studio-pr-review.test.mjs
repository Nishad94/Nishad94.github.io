import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReview } from '../scripts/studio-pr-review.mjs';
import { checkReview as checkGate, linkedIssues, ownerHeld } from '../worker/review-gate.js';

const repo = 'Nishad94/Nishad94.github.io';
const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const page = (...nodes) => ({ nodes, pageInfo: { hasNextPage: false } });
const closing = (number, title, labels = page()) => ({ number, title, body: '', repository: { nameWithOwner: repo }, labels });

function fixture() {
  const review = {
    id: 'review', state: 'COMMENTED', isCopilotCodeReview: true, isMinimized: false,
    submittedAt: '2026-01-01T00:00:00Z', commit: { oid: head }
  };
  const build = {
    name: 'build', status: 'COMPLETED', conclusion: 'SUCCESS',
    checkSuite: { app: { slug: 'github-actions' }, workflowRun: { databaseId: 23 } }
  };
  const pr = {
    number: 7, title: 'Repair renderer', body: '', state: 'OPEN', isDraft: false, headRefOid: head,
    headRepository: { nameWithOwner: repo },
    baseRefName: 'master', baseRef: { target: { oid: base } },
    labels: page(), closingIssuesReferences: page(),
    mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: null,
    reviewRequests: { totalCount: 0 }, latestOpinionatedReviews: page(),
    reviews: page(review), comments: page(), reviewThreads: page(),
    commits: page({ commit: { oid: head, statusCheckRollup: { state: 'SUCCESS', contexts: page(build) } } })
  };
  const run = {
    event: 'pull_request', path: '.github/workflows/pages.yml', conclusion: 'success', head_sha: head,
    pull_requests: [{ number: 7, head: { sha: head }, base: { sha: base } }]
  };
  async function api(endpoint) {
    if (endpoint === 'graphql') return { data: { repository: { pullRequest: pr } } };
    assert.equal(endpoint, 'repos/Nishad94/Nishad94.github.io/actions/runs/23');
    return run;
  }
  return { pr, review, build, run, check: snapshot => checkReview(7, head, snapshot, api) };
}

test('green checks and a COMMENTED review do not clear an unresolved thread even when outdated', async () => {
  const { pr, check } = fixture();
  const thread = { id: 'thread', isResolved: false, isOutdated: true,
    comments: page({ id: 'root', author: { login: 'copilot-pull-request-reviewer[bot]' } }) };
  pr.reviewThreads = page(thread);
  const before = await check();
  assert.deepEqual(before.openThreads, ['thread']);
  assert.deepEqual((await check(before.snapshot)).blockers, ['unresolved feedback']);
  thread.isResolved = true;
  assert.equal((await check(before.snapshot)).ready, false);
  const after = await check();
  assert.equal((await check(after.snapshot)).ready, true);
  thread.comments.nodes.push({ id: 'new reply' });
  assert.equal((await check(after.snapshot)).ready, false);
});

test('only the thread starter controls whether a thread is actionable or held for inspection', async () => {
  const { pr, check } = fixture();
  const comments = page({ id: 'root', author: { login: 'Nishad94' } });
  pr.reviewThreads = page({ id: 'thread', isResolved: false, comments });
  for (const [author, expected] of [
    [{ login: 'contributor' }, 'untrusted-thread'],
    [{ login: 'Nishad94' }, 'unresolved feedback'],
    [{ login: 'copilot-pull-request-reviewer', __typename: 'Bot' }, 'unresolved feedback'],
    [{ login: 'copilot-pull-request-reviewer', __typename: 'User' }, 'untrusted-thread'],
    [null, 'untrusted-thread']
  ]) {
    comments.nodes = [{ id: 'root', author }, { id: 'reply', author: { login: 'Nishad94' } }];
    const { snapshot } = await check();
    assert.deepEqual((await check(snapshot)).blockers, [expected]);
  }
});

test('the Worker accepts the CLI snapshot and verifies the PR head even if master advanced', async () => {
  const { pr, run, check } = fixture();
  pr.baseRef.target.oid = 'c'.repeat(40);
  const { snapshot } = await check();
  assert.match(snapshot, /^[a-f0-9]{64}$/);
  const result = await checkGate(7, head, snapshot, async (path, body) => {
    if (path === 'graphql') {
      assert.deepEqual(body.variables, { number: 7 });
      assert.match(body.query, /reviewThreads[^}]+comments[^}]+author\s*\{[^}]*login/);
      return { data: { repository: { pullRequest: pr } } };
    }
    assert.equal(path, 'actions/runs/23');
    return run;
  });
  assert.equal(result.ready, true);
  assert.deepEqual(result, await check(snapshot));
});

test('new or edited PR discussion invalidates the inspected snapshot without a push', async () => {
  const { pr, review, check } = fixture();
  const initial = await check();
  assert.equal(initial.ready, false);
  pr.comments = page({ id: 'discussion', updatedAt: '2026-01-01T00:00:00Z' });
  const added = await check(initial.snapshot);
  assert.equal(added.ready, false);
  pr.comments.nodes[0].updatedAt = '2026-01-01T00:01:00Z';
  const edited = await check(added.snapshot);
  assert.equal(edited.ready, false);
  review.updatedAt = '2026-01-01T00:02:00Z';
  assert.equal((await check(edited.snapshot)).ready, false);
});

test('a title or body edit invalidates a previously inspected head; the gate only accepts master', async () => {
  const { pr, check } = fixture();
  const initial = await check();
  pr.title = 'Updated scope';
  const edited = await check(initial.snapshot);
  assert.deepEqual(edited.blockers, ['inspect feedback for this snapshot']);
  pr.body = 'Acceptance criteria changed';
  assert.deepEqual((await check(edited.snapshot)).blockers, ['inspect feedback for this snapshot']);
  pr.baseRefName = 'feature';
  await assert.rejects(check(), /against master/);
});

test('closing and non-closing issues are normalized, deduplicated and checked for owner holds', async () => {
  const { pr } = fixture();
  pr.closingIssuesReferences = page(closing(8, 'Original'));
  pr.body = `Relates to #8, #9 and #10\nhttps://github.com/${repo}/issues/9#issuecomment-1`;
  const paths = [];
  const issues = await linkedIssues(pr, async (path, { query }) => {
    paths.push(path);
    assert.deepEqual([...query.matchAll(/:issue\(number:(\d+)\)/g)].map(m => m[1]), ['9', '10']);
    const related = n => closing(n, 'Related', page({ name: 'testing', color: 'abc' }));
    return { data: { repository: { i9: related(9), i10: related(10) } } };
  });
  assert.deepEqual(paths, ['graphql']);
  assert.deepEqual(issues, [
    { number: 8, title: 'Original', body: '', labels: [] },
    { number: 9, title: 'Related', body: '', labels: [{ name: 'testing' }] },
    { number: 10, title: 'Related', body: '', labels: [{ name: 'testing' }] }
  ]);
  pr.closingIssuesReferences = page(closing(8, 'Chronicle AI harness'));
  pr.body = '';
  const gate = await checkGate(7, head, undefined, async () => ({ data: { repository: { pullRequest: pr } } }));
  assert.ok(gate.blockers.includes('owner-only review'));
});

test('CLI and Worker hold on a related issue title or label, even without closing links', async () => {
  for (const body of ['Relates to #9', 'Refs #9', 'Part of #9', 'See #9',
    `See [context](https://github.com/${repo}/issues/9)`]) {
    const { pr, run } = fixture();
    pr.body = body;
    const issue = { number: 9, title: 'Ordinary issue', body: '', labels: [] };
    const graph = { data: { repository: { pullRequest: pr } } };
    const cli = path => {
      if (path === 'graphql') return graph;
      if (path === `repos/${repo}/actions/runs/23`) return run;
      assert.equal(path, `repos/${repo}/issues/9`);
      return issue;
    };
    const worker = path => path === 'graphql' ? graph : cli(`repos/${repo}/${path}`);
    const { snapshot } = await checkReview(7, head, undefined, cli);
    assert.equal((await checkGate(7, head, snapshot, worker)).ready, true);
    issue.title = 'Another ordinary issue';
    assert.deepEqual((await checkGate(7, head, snapshot, worker)).blockers, ['inspect feedback for this snapshot']);
    for (const hold of [{ title: 'Owner approval required' }, { title: 'Task', labels: [{ name: 'uber-feature' }] }]) {
      Object.assign(issue, hold);
      const current = await checkReview(7, head, undefined, cli);
      assert.ok(current.blockers.includes('owner-only review'));
      assert.deepEqual((await checkGate(7, head, current.snapshot, worker)).blockers, ['owner-only review']);
    }
  }
});

test('closing and related issue body edits invalidate inspection and body-only owner holds block merge', async () => {
  for (const isClosing of [true, false]) {
    const { pr, run } = fixture();
    const issue = isClosing ? closing(8, 'Task') : { number: 8, title: 'Task', body: null, labels: [] };
    if (isClosing) pr.closingIssuesReferences = page(issue);
    else pr.body = 'Refs #8';
    const check = snapshot => checkGate(7, head, snapshot, async (path, request) => {
      if (path === 'graphql') {
        assert.match(request.query, /closingIssuesReferences[^}]+\bbody\b/);
        return { data: { repository: { pullRequest: pr } } };
      }
      if (path === 'actions/runs/23') return run;
      assert.equal(path, 'issues/8');
      return issue;
    });
    const initial = await check();
    assert.equal((await check(initial.snapshot)).ready, true);
    issue.body = 'Revised acceptance criteria.';
    const edited = await check(initial.snapshot);
    assert.deepEqual(edited.blockers, ['inspect feedback for this snapshot']);
    assert.equal((await check(edited.snapshot)).ready, true);
    issue.body = 'Do not merge until confirmed.';
    const held = await check(edited.snapshot);
    assert.notEqual(held.snapshot, edited.snapshot);
    assert.deepEqual((await check(held.snapshot)).blockers, ['owner-only review']);
    delete issue.body;
    await assert.rejects(check(held.snapshot), /Incomplete/);
    issue.body = isClosing ? null : false;
    await assert.rejects(check(held.snapshot), /Incomplete/);
  }
});

test('explicit references include qualified names and lists, but not generated prose or example numbers', async () => {
  const { pr } = fixture();
  pr.body = [
    '**REFS:** #8 #9, and #10', `Part of epic ${repo.toLowerCase()}#11`,
    `See also: [issue](https://github.com/${repo}/issues/12) & #13`,
    'Related issues: #14; issue #15', 'References: issue #16', 'Related to (#17)',
    'Review follow-up for #62. See PR #63, issue #64 and build #65.',
    `#66\nSee [#67](https://github.com/${repo}/pull/67)`,
    '<!-- Refs #68 -->', 'Usage: `See #69`', '```text\nPart of #70\n```'
  ].join('\n');
  const calls = [];
  const result = await linkedIssues(pr, async (path, { query }) => {
    assert.equal(path, 'graphql');
    const repository = {};
    for (const [, id] of query.matchAll(/:issue\(number:(\d+)\)/g)) {
      calls.push(Number(id));
      repository[`i${id}`] = closing(Number(id), 'Related');
    }
    return { data: { repository } };
  });

  assert.deepEqual(calls.sort((a, b) => a - b), [8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  assert.equal(result.length, calls.length);
});

test('a parenthesized first reference cannot hide a hold on the next issue', async () => {
  const { pr, run } = fixture();
  pr.body = 'Relates to (#8), #9';
  const gate = await checkGate(7, head, undefined, async (path, request) => {
    if (path === 'actions/runs/23') return run;
    if (request.query.includes('DispatchIssues')) {
      assert.match(request.query, /i9:issue\(number:9\)/);
      return { data: { repository: { i8: closing(8, 'Task'), i9: { ...closing(9, 'Task'), body: 'Do not merge.' } } } };
    }
    return { data: { repository: { pullRequest: pr } } };
  });
  assert.ok(gate.blockers.includes('owner-only review'));
});

test('the CLI and Worker inspect the same batched issue snapshot without a spurious number variable', async () => {
  const { pr, run } = fixture();
  pr.body = 'Refs #8, #9';
  const repository = { i8: closing(8, 'First'), i9: closing(9, 'Second') };
  const { snapshot } = await checkReview(7, head, undefined, async (path, ...args) => {
    if (path !== 'graphql') return run;
    if (args[1].includes('DispatchIssues')) {
      assert.deepEqual(args, ['-f', args[1]]);
      return { data: { repository } };
    }
    assert.deepEqual(args.slice(2), ['-F', 'number=7']);
    return { data: { repository: { pullRequest: pr } } };
  });
  const result = await checkGate(7, head, snapshot, async (path, request) => {
    if (path !== 'graphql') return run;
    return { data: { repository: request.variables ? { pullRequest: pr } : repository } };
  });
  assert.equal(result.ready, true);
});

test('unknown ownership or too many unique non-closing refs hold before any API request', async () => {
  const { pr } = fixture();
  for (const body of ['See #8, other/repo#9', 'Refs: other/repo#9', 'Part of #94', 'References #0']) {
    await assert.rejects(linkedIssues({ ...pr, body }, assert.fail), /Unknown/);
  }
  pr.body = 'Refs: ' + Array.from({ length: 21 }, (_, i) => `#${i + 1}`).join(', ');
  await assert.rejects(linkedIssues(pr, assert.fail), /Too many/);
});

test('unknown, truncated or mismatched issue provenance cannot clear inspection', async () => {
  const { pr } = fixture();
  const partial = { nodes: [], pageInfo: { hasNextPage: true } };
  for (const refs of [
    partial, page(closing(8, 'Task', partial)), page({ ...closing(8, 'Task'), repository: null }),
    page({ ...closing(8, 'Task'), repository: { nameWithOwner: 'another/repo' } })
  ]) {
    await assert.rejects(linkedIssues({ ...pr, closingIssuesReferences: refs }, assert.fail), /Incomplete|Unknown/);
  }
  pr.body = 'Relates to #8';
  const issue = { number: 8, title: 'Task', body: '', labels: [] };
  for (const bad of [null, { ...issue, number: 9 }, { ...issue, title: null }, { ...issue, labels: [{}] },
    { ...issue, pull_request: {} }, { ...issue, repository_url: null },
    { ...issue, repository_url: 'https://api.github.com/repos/another/repo' }]) {
    await assert.rejects(linkedIssues(pr, async () => bad), /Incomplete|Unexpected/);
  }
  await assert.rejects(linkedIssues(pr, async () => { throw new Error('unavailable'); }), /unavailable/);
  pr.body = 'Relates to https://github.com/another/repo/issues/8';
  await assert.rejects(linkedIssues(pr, assert.fail), /Unknown/);
  pr.body = Array.from({ length: 21 }, (_, i) => `Relates to #${i + 1}`).join('\n');
  await assert.rejects(linkedIssues(pr, assert.fail), /Too many/);
});

test('requires a submitted current-head Copilot review, completed requests and no outstanding objections', async () => {
  for (const change of [
    ({ review }) => { review.commit.oid = base; },
    ({ review }) => { review.isCopilotCodeReview = false; },
    ({ review }) => { review.state = 'DISMISSED'; },
    ({ pr }) => { pr.reviewRequests.totalCount = 1; },
    ({ pr }) => { pr.latestOpinionatedReviews = page({ state: 'CHANGES_REQUESTED' }); },
    ({ pr }) => { pr.reviewDecision = 'CHANGES_REQUESTED'; },
    ({ pr }) => { pr.isDraft = true; },
    ({ pr }) => { pr.mergeable = 'CONFLICTING'; },
    ({ build }) => { build.conclusion = 'SKIPPED'; },
    ({ run }) => { run.path = '.github/workflows/other.yml'; },
    ({ run }) => { run.event = 'push'; },
    ({ run }) => { run.head_sha = base; },
    ({ run }) => { run.pull_requests[0].number = 8; },
    ({ run }) => { run.pull_requests[0].head.sha = base; }
  ]) {
    const data = fixture();
    change(data);
    const { snapshot } = await data.check();
    assert.equal((await data.check(snapshot)).ready, false, String(change));
  }
});

test('REST intake and GraphQL gate share the protected PRs and explicit owner holds', async () => {
  assert.equal(ownerHeld({ number: 7, title: 'Pune chronicle', labels: [] }), false);
  for (const hold of [
    { number: 94 }, { title: 'Chronicle daily AI-harness' }, { body: 'Requires owner approval' },
    { head: { ref: 'feature/chronicle-harness' } }, { labels: [{ name: 'owner-hold' }] },
    { labels: [{ name: 'needs-owner-review' }] },
    { labels: [{ name: 'uber-feature' }] }
  ]) {
    assert.equal(ownerHeld(hold), true);
    const { pr } = fixture();
    Object.assign(pr, hold, { labels: page(...(hold.labels ?? [])), headRefName: hold.head?.ref });
    const result = await checkGate(pr.number, head, undefined, async path => {
      assert.equal(path, 'graphql');
      return { data: { repository: { pullRequest: pr } } };
    });
    assert.ok(result.blockers.includes('owner-only review'));
  }
});

test('an owner-only label on the PR or its linked issue still holds a fully reviewed build', async () => {
  for (const onIssue of [false, true]) {
    const { pr, check } = fixture();
    const labels = page({ name: 'Uber-Feature' });
    if (onIssue) pr.closingIssuesReferences = page(closing(8, 'Related', labels));
    else pr.labels = labels;
    const { snapshot } = await check();
    assert.deepEqual((await check(snapshot)).blockers, ['owner-only review']);
  }
});

test('a different head, fork, partial discussion or failed API read cannot authorize a merge', async () => {
  const { pr, check } = fixture();
  pr.headRefOid = base;
  await assert.rejects(check(), /tested head/);
  pr.headRefOid = head;
  pr.headRepository.nameWithOwner = 'someone/fork';
  await assert.rejects(check(), /same-repository/);
  const partial = fixture();
  partial.pr.reviewThreads = page({ isResolved: true, comments: { ...page(), pageInfo: { hasNextPage: true } } });
  await assert.rejects(partial.check(), /Incomplete/);
  await assert.rejects(checkReview(7, head, undefined, async () => ({ errors: [{ message: 'unavailable' }] })), /Expected/);
});
