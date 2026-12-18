import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SCHEMA_VERSION,
  buildBoardsSnapshot,
  buildUnavailableSnapshot,
  fetchBoardsSnapshot,
  parseGhApiResponse
} from '../scripts/studio-boards.mjs';
import {
  createLocalBoardsCache,
  loadLocalBoardsSnapshot
} from '../scripts/studio-server.mjs';

function makeIssue(number, { upvotes = 1, status = 'ready' } = {}) {
  return {
    id: 1000 + number,
    number,
    title: `Synthetic issue #${number}`,
    html_url: `https://github.com/Nishad94/Nishad94.github.io/issues/${number}`,
    state: 'open',
    labels: [{ name: `status:${status}` }],
    reactions: { '+1': upvotes },
    updated_at: '2026-12-18T01:00:00Z'
  };
}

function makeComment(id, issueNumber, body, updatedAt = '2026-12-18T02:00:00Z') {
  return {
    id,
    issue_url: `https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/${issueNumber}`,
    html_url: `https://github.com/Nishad94/Nishad94.github.io/issues/${issueNumber}#issuecomment-${id}`,
    user: { login: 'Nishad94' },
    body,
    updated_at: updatedAt
  };
}

function ghHttpResponse(payload, { status = '200 OK', link = '' } = {}) {
  const lines = [`HTTP/2.0 ${status}`];
  if (link) lines.push(`Link: ${link}`);
  lines.push('', JSON.stringify(payload));
  return lines.join('\r\n');
}

test('REST preserves already-collected comment pages and marks enrichment partial when a later comments page fails', async () => {
  const fetchImpl = async url => {
    const pageNum = new URL(url).searchParams.get('page') || '1';
    if (url.includes('/issues/comments')) {
      if (pageNum === '1') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=created&direction=desc&per_page=1&page=2>; rel="next"'
          }),
          json: async () => [makeComment(501, 11, '### Update\n**ETA:** Dec 28 from page 1')]
        };
      }
      return { ok: false, status: 500, headers: new Headers() };
    }

    if (pageNum === '1') {
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=1&sort=updated&direction=desc&page=2>; rel="next"'
        }),
        json: async () => [makeIssue(11, { upvotes: 3, status: 'in-progress' })]
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({
        Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=1&sort=updated&direction=desc&page=1>; rel="prev"'
      }),
      json: async () => [makeIssue(12, { upvotes: 2, status: 'ready' })]
    };
  };

  const snap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'secret-synthetic-token' },
    fetchImpl,
    execImpl: null,
    perPage: 1,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.equal(snap.source, 'github-api');
  assert.equal(snap.summary.open_total, 2);
  assert.equal(snap.summary.total_upvotes, 5);
  assert.equal(snap.comments_partial, true);
  assert.match(snap.notice, /partial/i);
  assert.match(snap.notice, /HTTP 500/);
  assert.ok(!snap.notice.includes('secret-synthetic-token'), 'notice must never leak tokens');

  const issue11 = snap.issues.find(i => i.number === 11);
  assert.equal(issue11?.eta, 'Dec 28 from page 1');
  assert.equal(issue11?.latest_update?.kind, 'comment');
  assert.match(issue11?.latest_update?.summary || '', /Dec 28 from page 1/);
});

test('REST keeps issue pagination strict and never accepts incomplete issues when a later issue page fails', async () => {
  const fetchImpl = async url => {
    const pageNum = new URL(url).searchParams.get('page') || '1';
    if (pageNum === '1') {
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=1&sort=updated&direction=desc&page=2>; rel="next"'
        }),
        json: async () => [makeIssue(21, { upvotes: 9 })]
      };
    }
    return { ok: false, status: 502, headers: new Headers() };
  };

  const snap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'synthetic-token' },
    fetchImpl,
    execImpl: null,
    perPage: 1,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.equal(snap.source, 'unavailable');
  assert.equal(snap.summary.open_total, 0);
  assert.equal(snap.summary.total_upvotes, 0);
  assert.deepEqual(snap.issues, []);
  assert.match(snap.notice, /HTTP 502/);
});

test('REST rejects unfinished issue pagination when page maxPages still advertises a next page', async () => {
  const issuePagesRequested = [];
  const fetchImpl = async url => {
    const pageNum = Number(new URL(url).searchParams.get('page') || '1');
    if (url.includes('/issues/comments')) {
      return { ok: true, status: 200, headers: new Headers(), json: async () => [] };
    }
    issuePagesRequested.push(pageNum);
    return {
      ok: true,
      status: 200,
      headers: new Headers({
        Link: `<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=${pageNum + 1}>; rel="next"`
      }),
      json: async () => [
        makeIssue(pageNum * 10 + 1, { upvotes: 4 }),
        makeIssue(pageNum * 10 + 2, { upvotes: 3 })
      ]
    };
  };

  const snap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl,
    execImpl: null,
    perPage: 2,
    maxPages: 2,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.deepEqual(issuePagesRequested, [1, 2], 'must enforce maxPages safety bound without requesting page 3');
  assert.equal(snap.source, 'unavailable');
  assert.equal(snap.summary.open_total, 0);
  assert.equal(snap.summary.total_upvotes, 0);
  assert.match(snap.notice, /pagination limit reached/i);

  // When authenticated REST hits maxPages, fetchBoardsSnapshot falls back to gh CLI before failing
  const fallbackSnap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'synthetic-token' },
    fetchImpl,
    execImpl: async (_cmd, args) => {
      const route = args.at(-1);
      if (route.includes('/issues/comments')) {
        return { stdout: ghHttpResponse([]) };
      }
      return {
        stdout: ghHttpResponse([makeIssue(701, { upvotes: 9 })], {
          link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?page=1>; rel="prev"'
        })
      };
    },
    perPage: 2,
    maxPages: 2,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(fallbackSnap.source, 'gh-cli');
  assert.equal(fallbackSnap.summary.open_total, 1);
  assert.equal(fallbackSnap.summary.total_upvotes, 9);
});

test('REST rejects unfinished issue pagination on full final page without Link header and marks comments partial at maxPages', async () => {
  // Part A: issues with no Link header and full page on page maxPages -> rejected
  const noLinkFetch = async () => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => [makeIssue(1), makeIssue(2)]
  });
  const exhausted = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: noLinkFetch,
    execImpl: null,
    perPage: 2,
    maxPages: 1,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(exhausted.source, 'unavailable');
  assert.equal(exhausted.summary.open_total, 0);

  // Part B: issues finish within maxPages, comments hit maxPages -> partial comments preserved
  const commentPages = [];
  const partialCommentsFetch = async url => {
    const pageNum = Number(new URL(url).searchParams.get('page') || '1');
    if (url.includes('/issues/comments')) {
      commentPages.push(pageNum);
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          Link: `<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=created&direction=desc&per_page=1&page=${pageNum + 1}>; rel="next"`
        }),
        json: async () => [makeComment(600 + pageNum, 40 + pageNum, `**ETA:** Window ${pageNum}`)]
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => [makeIssue(41)]
    };
  };

  const snap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'test' },
    fetchImpl: partialCommentsFetch,
    execImpl: null,
    perPage: 2,
    maxPages: 2,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.deepEqual(commentPages, [1, 2]);
  assert.equal(snap.source, 'github-api');
  assert.equal(snap.comments_partial, true);
  assert.equal(snap.issues[0].eta, 'Window 1');
  assert.match(snap.notice, /page limit \(2\)/i);
});

test('parseGhApiResponse handles HTTP headers, redirects, HTTP/2 without reason phrase, bare JSON, and error statuses', () => {
  const withRedirect = [
    'HTTP/2.0 301 Moved Permanently',
    'Location: https://api.github.com/repositories/123/issues?page=1',
    '',
    'HTTP/2 200',
    'Link: <https://api.github.com/repositories/123/issues?page=2&after=abc>; rel="next"',
    '',
    JSON.stringify([{ id: 1 }])
  ].join('\r\n');
  const parsed = parseGhApiResponse(withRedirect);
  assert.deepEqual(parsed.payload, [{ id: 1 }]);
  assert.match(parsed.linkHeader, /after=abc/);

  const bare = parseGhApiResponse(JSON.stringify([{ id: 2 }]));
  assert.deepEqual(bare.payload, [{ id: 2 }]);
  assert.equal(bare.linkHeader, '');

  assert.throws(
    () => parseGhApiResponse('HTTP/2.0 403 Forbidden\r\n\r\n{"message":"rate limit"}'),
    err => err.status === 403
  );
  assert.throws(
    () => parseGhApiResponse('HTTP/2.0 200 OK\r\n\r\n{"not":"array"}'),
    /Unexpected gh api array payload/
  );
});

test('gh CLI uses bounded per-page requests, follows cursor Link routes, preserves partial comments, and rejects unfinished issues at maxPages', async () => {
  // Part A: bounded per-page requests with per-page timeout/buffer + partial comment timeout preservation
  const calls = [];
  const partialExec = async (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const route = args.at(-1);
    const pageNum = new URL(route, 'https://api.github.com/').searchParams.get('page') || '1';
    if (route.includes('/issues/comments')) {
      if (pageNum === '1') {
        return {
          stdout: ghHttpResponse(
            [makeComment(701, 51, 'Latest CLI comment\n**ETA:** Jan 5')],
            { link: '<https://api.github.com/repositories/68372027/issues/comments?sort=created&direction=desc&per_page=1&page=2&after=cur2>; rel="next"' }
          )
        };
      }
      const timeoutErr = new Error('Command timed out');
      timeoutErr.code = 'ETIMEDOUT';
      timeoutErr.killed = true;
      throw timeoutErr;
    }

    if (pageNum === '1') {
      return {
        stdout: ghHttpResponse(
          [makeIssue(51, { upvotes: 4 })],
          { link: '<https://api.github.com/repositories/68372027/issues?state=open&per_page=1&sort=updated&direction=desc&page=2&after=cur1>; rel="next"' }
        )
      };
    }
    assert.ok(route.startsWith('repositories/68372027/issues?'), 'must follow relative Link route with cursor');
    assert.ok(route.includes('after=cur1'), 'must preserve cursor query params from Link header');
    return {
      stdout: ghHttpResponse(
        [makeIssue(52, { upvotes: 6 })],
        { link: '<https://api.github.com/repositories/68372027/issues?state=open&per_page=1&sort=updated&direction=desc&page=1>; rel="prev"' }
      )
    };
  };

  const partialSnap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl: partialExec,
    timeoutMs: 4500,
    perPage: 1,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.equal(partialSnap.source, 'gh-cli');
  assert.equal(partialSnap.summary.open_total, 2);
  assert.equal(partialSnap.summary.total_upvotes, 10);
  assert.equal(partialSnap.comments_partial, true);
  assert.equal(partialSnap.issues.find(i => i.number === 51)?.eta, 'Jan 5');
  assert.match(partialSnap.notice, /partial/i);
  assert.match(partialSnap.notice, /timed out/i);
  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.equal(call.cmd, 'gh');
    assert.ok(call.args.includes('--include'));
    assert.ok(!call.args.includes('--paginate'));
    assert.ok(!call.args.includes('--slurp'));
    assert.equal(call.opts.timeout, 4500);
  }

  // Part B: gh CLI enforces maxPages strictly on issues and rejects unfinished pagination
  let issueCallCount = 0;
  const boundedExec = async (_cmd, args) => {
    const route = args.at(-1);
    const pageNum = Number(new URL(route, 'https://api.github.com/').searchParams.get('page') || '1');
    issueCallCount++;
    return {
      stdout: ghHttpResponse(
        [makeIssue(80 + pageNum, { upvotes: 5 })],
        { link: `<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=1&sort=updated&direction=desc&page=${pageNum + 1}>; rel="next"` }
      )
    };
  };

  const limitedSnap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl: boundedExec,
    perPage: 1,
    maxPages: 2,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.equal(issueCallCount, 2, 'gh CLI must stop at maxPages and never request page 3');
  assert.equal(limitedSnap.source, 'unavailable');
  assert.equal(limitedSnap.summary.open_total, 0);
  assert.match(limitedSnap.notice, /pagination limit reached/i);

  // Part C: untrusted rel="next" host is ignored by gh CLI pagination
  const untrustedRoutes = [];
  const untrustedExec = async (_cmd, args) => {
    const route = args.at(-1);
    untrustedRoutes.push(route);
    return {
      stdout: ghHttpResponse(
        route.includes('/comments') ? [] : [makeIssue(91)],
        { link: '<https://evil.example/repos/Nishad94/Nishad94.github.io/issues?page=2>; rel="next"' }
      )
    };
  };
  const safeSnap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl: untrustedExec,
    perPage: 1,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(safeSnap.source, 'gh-cli');
  assert.equal(untrustedRoutes.length, 2);
  assert.ok(untrustedRoutes.every(r => !r.includes('evil.example')));
});

test('loadLocalBoardsSnapshot skips unavailable built snapshots so local Studio retries live fetch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-boards-unavailable-'));
  try {
    const builtDir = join(dir, '_site', 'studio', 'data');
    await mkdir(builtDir, { recursive: true });

    const unavailableBuilt = buildUnavailableSnapshot({
      reason: 'offline during build',
      generatedAt: '2026-12-18T00:00:00Z'
    });
    assert.equal(unavailableBuilt.schema, SCHEMA_VERSION);
    assert.equal(unavailableBuilt.source, 'unavailable');
    await writeFile(join(builtDir, 'boards.json'), JSON.stringify(unavailableBuilt));

    let liveFetchCount = 0;
    const recoveredSnap = buildBoardsSnapshot({
      issues: [makeIssue(54, { upvotes: 7, status: 'in-progress' })],
      source: 'github-api',
      generatedAt: '2026-12-18T01:00:00Z'
    });

    const result = await loadLocalBoardsSnapshot({
      repoRoot: dir,
      fetchSnapshot: async () => {
        liveFetchCount++;
        return recoveredSnap;
      }
    });

    assert.equal(liveFetchCount, 1, 'must bypass unavailable built artifact and call fetchSnapshot');
    assert.equal(result.source, 'github-api');
    assert.equal(result.summary.open_total, 1);
    assert.equal(result.issues[0].number, 54);

    // Once a healthy built snapshot exists, loadLocalBoardsSnapshot returns it directly.
    await writeFile(join(builtDir, 'boards.json'), JSON.stringify(recoveredSnap));
    const cachedBuilt = await loadLocalBoardsSnapshot({
      repoRoot: dir,
      fetchSnapshot: async () => {
        throw new Error('should not call live fetch when healthy built artifact exists');
      }
    });
    assert.equal(cachedBuilt.source, 'github-api');
    assert.equal(cachedBuilt.issues[0].number, 54);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('createLocalBoardsCache deduplicates concurrent cold and expired requests behind a single in-flight promise', async () => {
  let clock = 1000;
  let loadCalls = 0;
  let resolveCurrent = null;
  let rejectCurrent = null;

  const getSnapshot = createLocalBoardsCache({
    ttlMs: 60000,
    now: () => clock,
    loadSnapshot: () => {
      loadCalls++;
      return new Promise((resolve, reject) => {
        resolveCurrent = resolve;
        rejectCurrent = reject;
      });
    }
  });

  // 1) Cold cache: 4 concurrent requests trigger only one scan
  const coldPromises = [getSnapshot(), getSnapshot(), getSnapshot(), getSnapshot()];
  assert.equal(loadCalls, 1, 'concurrent cold requests must share one in-flight load');

  const healthyV1 = buildBoardsSnapshot({
    issues: [makeIssue(101, { upvotes: 3 })],
    source: 'github-api',
    generatedAt: '2026-12-18T01:00:00Z'
  });
  clock = 1250;
  resolveCurrent(healthyV1);

  const coldResults = await Promise.all(coldPromises);
  assert.ok(coldResults.every(res => res === healthyV1));

  // 2) Warm cache within TTL: no new scan
  clock = 1250 + 59999;
  const warm = await getSnapshot();
  assert.equal(warm, healthyV1);
  assert.equal(loadCalls, 1);

  // 3) Expired cache: 3 concurrent requests share one refresh promise (no duplicate scans or stale overwrite race)
  clock = 1250 + 60000;
  const refreshPromises = [getSnapshot(), getSnapshot(), getSnapshot()];
  assert.equal(loadCalls, 2, 'concurrent expired requests must share one in-flight refresh');

  const healthyV2 = buildBoardsSnapshot({
    issues: [makeIssue(101, { upvotes: 3 }), makeIssue(102, { upvotes: 5 })],
    source: 'gh-cli',
    generatedAt: '2026-12-18T01:01:00Z'
  });
  clock = 1250 + 60500;
  resolveCurrent(healthyV2);

  const refreshResults = await Promise.all(refreshPromises);
  assert.ok(refreshResults.every(res => res === healthyV2));

  // 4) Failed refresh clears inFlight cleanly without corrupting cache state and allows subsequent retry
  clock = 1250 + 60500 + 60000;
  const failingPromise = getSnapshot();
  assert.equal(loadCalls, 3);
  rejectCurrent(new Error('transient failure'));
  await assert.rejects(failingPromise, /transient failure/);

  const retryPromise = getSnapshot();
  assert.equal(loadCalls, 4, 'must allow retry immediately after an in-flight rejection');
  const healthyV3 = buildBoardsSnapshot({
    issues: [makeIssue(103, { upvotes: 2 })],
    source: 'github-api',
    generatedAt: '2026-12-18T01:02:00Z'
  });
  resolveCurrent(healthyV3);
  assert.equal(await retryPromise, healthyV3);
});
