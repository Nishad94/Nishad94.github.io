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

function makeComment(id, issueNumber, body, updatedAt = '2026-12-18T02:00:00Z', createdAt = updatedAt) {
  return {
    id,
    issue_url: `https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/${issueNumber}`,
    html_url: `https://github.com/Nishad94/Nishad94.github.io/issues/${issueNumber}#issuecomment-${id}`,
    user: { login: 'Nishad94' },
    body,
    created_at: createdAt,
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
  const commentUrls = [];
  const fetchImpl = async url => {
    const parsedUrl = new URL(url);
    const pageNum = parsedUrl.searchParams.get('page') || '1';
    if (url.includes('/issues/comments')) {
      commentUrls.push(url);
      if (pageNum === '1') {
        assert.equal(parsedUrl.searchParams.get('sort'), 'updated', 'REST comments scan must sort by updated');
        assert.equal(parsedUrl.searchParams.get('direction'), 'desc', 'REST comments scan must request descending order');
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=updated&direction=desc&per_page=2&page=2>; rel="next"'
          }),
          // Older comment (id 401) edited more recently than newer comment (id 501) must win for ETA & latest_update even when page 2 fails
          json: async () => [
            makeComment(401, 11, '### Edited Update\n**ETA:** Dec 29 (edited older comment)', '2026-12-18T02:45:00Z', '2026-12-15T09:00:00Z'),
            makeComment(501, 11, '### Newer Created\n**ETA:** Dec 28 (stale)', '2026-12-18T02:00:00Z', '2026-12-18T02:00:00Z')
          ]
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

  assert.equal(commentUrls.length, 2);
  assert.equal(snap.source, 'github-api');
  assert.equal(snap.summary.open_total, 2);
  assert.equal(snap.summary.total_upvotes, 5);
  assert.equal(snap.comments_partial, true);
  assert.match(snap.notice, /partial/i);
  assert.match(snap.notice, /HTTP 500/);
  assert.ok(!snap.notice.includes('secret-synthetic-token'), 'notice must never leak tokens');

  const issue11 = snap.issues.find(i => i.number === 11);
  assert.equal(issue11?.eta, 'Dec 29 (edited older comment)');
  assert.equal(issue11?.latest_update?.kind, 'comment');
  assert.match(issue11?.latest_update?.summary || '', /Dec 29 \(edited older comment\)/);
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
          Link: `<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=updated&direction=desc&per_page=1&page=${pageNum + 1}>; rel="next"`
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
    if (args.at(-1).includes('/pulls')) return { stdout: ghHttpResponse([]) };
    calls.push({ cmd, args, opts });
    const route = args.at(-1);
    const parsedRoute = new URL(route, 'https://api.github.com/');
    const pageNum = parsedRoute.searchParams.get('page') || '1';
    if (route.includes('/issues/comments')) {
      if (pageNum === '1') {
        assert.equal(parsedRoute.searchParams.get('sort'), 'updated', 'gh CLI comments scan must sort by updated');
        assert.equal(parsedRoute.searchParams.get('direction'), 'desc', 'gh CLI comments scan must request descending order');
        return {
          stdout: ghHttpResponse(
            [
              makeComment(650, 51, 'Edited older CLI comment\n**ETA:** Jan 6 (edited)', '2026-12-18T02:30:00Z', '2026-12-14T10:00:00Z'),
              makeComment(701, 51, 'Older-updated newer CLI comment\n**ETA:** Jan 5', '2026-12-18T02:00:00Z', '2026-12-18T02:00:00Z')
            ],
            { link: '<https://api.github.com/repositories/68372027/issues/comments?sort=updated&direction=desc&per_page=1&page=2&after=cur2>; rel="next"' }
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
  assert.equal(partialSnap.issues.find(i => i.number === 51)?.eta, 'Jan 6 (edited)');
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

  // Part C: advertised-but-rejected rel="next" rejects strict issue scans (without requesting the rejected URL) and falls back cleanly
  const untrustedIssueRoutes = [];
  const untrustedIssueExec = async (_cmd, args) => {
    const route = args.at(-1);
    untrustedIssueRoutes.push(route);
    return {
      stdout: ghHttpResponse(
        [makeIssue(91, { upvotes: 4 })],
        { link: '<https://evil.example/repos/Nishad94/Nishad94.github.io/issues?page=2>; rel="next"' }
      )
    };
  };
  const rejectedGhSnap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl: untrustedIssueExec,
    perPage: 1,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(rejectedGhSnap.source, 'unavailable');
  assert.equal(rejectedGhSnap.summary.open_total, 0);
  assert.match(rejectedGhSnap.notice, /invalid continuation link/i);
  assert.equal(untrustedIssueRoutes.length, 1, 'must never request rejected rel="next" URL');
  assert.ok(untrustedIssueRoutes.every(r => !r.includes('evil.example')));

  // Part D: gh CLI falls back to public REST when gh CLI issue scan gets a rejected rel="next"
  const ghToRestFallback = await fetchBoardsSnapshot({
    env: {},
    execImpl: untrustedIssueExec,
    fetchImpl: async url => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => (url.includes('/issues/comments') ? [] : [makeIssue(92, { upvotes: 7 })])
    }),
    perPage: 5,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(ghToRestFallback.source, 'github-api');
  assert.equal(ghToRestFallback.summary.open_total, 1);
  assert.equal(ghToRestFallback.issues[0].number, 92);

  // Part E: gh CLI comment scan with rejected rel="next" preserves collected comments and marks comments_partial: true
  const untrustedCommentRoutes = [];
  const untrustedCommentExec = async (_cmd, args) => {
    const route = args.at(-1);
    if (route.includes('/pulls')) return { stdout: ghHttpResponse([]) };
    untrustedCommentRoutes.push(route);
    if (route.includes('/issues/comments')) {
      return {
        stdout: ghHttpResponse(
          [makeComment(801, 93, '**ETA:** Jan 9 from gh page 1')],
          { link: '<https://evil.example/repos/Nishad94/Nishad94.github.io/issues/comments?page=2>; rel="next"' }
        )
      };
    }
    return {
      stdout: ghHttpResponse(
        [makeIssue(93, { upvotes: 2 })],
        { link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?page=1>; rel="prev"' }
      )
    };
  };
  const partialGhLinkSnap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl: untrustedCommentExec,
    perPage: 1,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(partialGhLinkSnap.source, 'gh-cli');
  assert.equal(partialGhLinkSnap.summary.open_total, 1);
  assert.equal(partialGhLinkSnap.comments_partial, true);
  assert.equal(partialGhLinkSnap.issues[0].eta, 'Jan 9 from gh page 1');
  assert.match(partialGhLinkSnap.notice, /invalid continuation link after 1 page/i);
  assert.equal(untrustedCommentRoutes.length, 2);
  assert.ok(untrustedCommentRoutes.every(r => !r.includes('evil.example')));
});

test('REST rejects advertised-but-invalid rel="next" on issues (with fallback) and marks comments partial without requesting rejected URL', async () => {
  // Part A: REST issues with untrusted rel="next" fails strict scan and never fetches rejected URL
  const requestedIssueUrls = [];
  const untrustedRestIssueFetch = async url => {
    requestedIssueUrls.push(url);
    return {
      ok: true,
      status: 200,
      headers: new Headers({
        Link: '<https://evil.example/repos/Nishad94/Nishad94.github.io/issues?page=2>; rel="next"'
      }),
      json: async () => [makeIssue(95, { upvotes: 3 })]
    };
  };

  const rejectedRestSnap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: untrustedRestIssueFetch,
    execImpl: null,
    perPage: 1,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(rejectedRestSnap.source, 'unavailable');
  assert.equal(rejectedRestSnap.summary.open_total, 0);
  assert.match(rejectedRestSnap.notice, /invalid continuation link/i);
  assert.equal(requestedIssueUrls.length, 1);
  assert.ok(requestedIssueUrls.every(u => !u.includes('evil.example')));

  // Part B: authenticated REST with untrusted rel="next" falls back to gh CLI
  const restToGhFallback = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'synthetic-token' },
    fetchImpl: untrustedRestIssueFetch,
    execImpl: async (_cmd, args) => ({
      stdout: ghHttpResponse(args.at(-1).includes('/issues/comments') ? [] : [makeIssue(96, { upvotes: 5 })])
    }),
    perPage: 5,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(restToGhFallback.source, 'gh-cli');
  assert.equal(restToGhFallback.summary.open_total, 1);
  assert.equal(restToGhFallback.issues[0].number, 96);

  // Part C: REST comments with untrusted rel="next" preserves collected comments and marks comments_partial: true
  const requestedCommentUrls = [];
  const untrustedRestCommentFetch = async url => {
    if (url.includes('/pulls')) return { ok: true, status: 200, headers: new Headers(), json: async () => [] };
    requestedCommentUrls.push(url);
    if (url.includes('/issues/comments')) {
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          Link: '<https://evil.example/repos/Nishad94/Nishad94.github.io/issues/comments?page=2>; rel="next"'
        }),
        json: async () => [makeComment(802, 97, '**ETA:** Jan 12 from REST page 1')]
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({
        Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?page=1>; rel="prev"'
      }),
      json: async () => [makeIssue(97, { upvotes: 8 })]
    };
  };

  const partialRestLinkSnap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'synthetic-token' },
    fetchImpl: untrustedRestCommentFetch,
    execImpl: null,
    perPage: 1,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(partialRestLinkSnap.source, 'github-api');
  assert.equal(partialRestLinkSnap.summary.open_total, 1);
  assert.equal(partialRestLinkSnap.comments_partial, true);
  assert.equal(partialRestLinkSnap.issues[0].eta, 'Jan 12 from REST page 1');
  assert.match(partialRestLinkSnap.notice, /invalid continuation link after 1 page/i);
  assert.equal(requestedCommentUrls.length, 2);
  assert.ok(requestedCommentUrls.every(u => !u.includes('evil.example')));
});

test('REST and gh CLI mark comment enrichment partial when overlapping comment IDs shift across pages', async () => {
  // Part A: REST comment pagination sees repeated comment ID across pages (concurrent edit shifted offset)
  const restFetch = async url => {
    const pageNum = new URL(url).searchParams.get('page') || '1';
    if (url.includes('/issues/comments')) {
      if (pageNum === '1') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=updated&direction=desc&per_page=2&page=2>; rel="next"'
          }),
          json: async () => [
            makeComment(901, 61, '**ETA:** Feb 1', '2026-12-18T02:20:00Z'),
            makeComment(902, 62, '**ETA:** Feb 2 (v1)', '2026-12-18T02:10:00Z')
          ]
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=updated&direction=desc&per_page=2&page=1>; rel="prev"'
        }),
        json: async () => [
          makeComment(902, 62, '**ETA:** Feb 3 (v2)', '2026-12-18T02:25:00Z'),
          makeComment(903, 63, '**ETA:** Feb 4', '2026-12-18T02:00:00Z')
        ]
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({
        Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=1>; rel="prev"'
      }),
      json: async () => [makeIssue(61), makeIssue(62), makeIssue(63)]
    };
  };

  const restSnap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'synthetic-token' },
    fetchImpl: restFetch,
    execImpl: null,
    perPage: 2,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.equal(restSnap.source, 'github-api');
  assert.equal(restSnap.summary.open_total, 3);
  assert.equal(restSnap.comments_partial, true);
  assert.match(restSnap.notice, /concurrent page shift after 2 pages/i);
  assert.equal(restSnap.issues.find(i => i.number === 61)?.eta, 'Feb 1');
  assert.equal(restSnap.issues.find(i => i.number === 62)?.eta, 'Feb 3 (v2)');
  assert.equal(restSnap.issues.find(i => i.number === 63)?.eta, 'Feb 4');

  // Part B: gh CLI comment pagination sees repeated comment ID across pages
  const cliExec = async (_cmd, args) => {
    const route = args.at(-1);
    const pageNum = new URL(route, 'https://api.github.com/').searchParams.get('page') || '1';
    if (route.includes('/issues/comments')) {
      if (pageNum === '1') {
        return {
          stdout: ghHttpResponse(
            [
              makeComment(911, 71, '**ETA:** Mar 1', '2026-12-18T02:20:00Z'),
              makeComment(912, 72, '**ETA:** Mar 2', '2026-12-18T02:10:00Z')
            ],
            { link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=updated&direction=desc&per_page=2&page=2>; rel="next"' }
          )
        };
      }
      return {
        stdout: ghHttpResponse(
          [
            makeComment(912, 72, '**ETA:** Mar 2', '2026-12-18T02:10:00Z'),
            makeComment(913, 73, '**ETA:** Mar 3', '2026-12-18T02:00:00Z')
          ],
          { link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=updated&direction=desc&per_page=2&page=1>; rel="prev"' }
        )
      };
    }
    return {
      stdout: ghHttpResponse(
        [makeIssue(71), makeIssue(72), makeIssue(73)],
        { link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=1>; rel="prev"' }
      )
    };
  };

  const cliSnap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl: cliExec,
    perPage: 2,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.equal(cliSnap.source, 'gh-cli');
  assert.equal(cliSnap.summary.open_total, 3);
  assert.equal(cliSnap.comments_partial, true);
  assert.match(cliSnap.notice, /concurrent page shift after 2 pages/i);
  assert.equal(cliSnap.issues.find(i => i.number === 71)?.eta, 'Mar 1');
  assert.equal(cliSnap.issues.find(i => i.number === 72)?.eta, 'Mar 2');
  assert.equal(cliSnap.issues.find(i => i.number === 73)?.eta, 'Mar 3');
});

test('strict issue scans reject overlapping issue IDs across pages (PAGE_SHIFT) and trigger fallback or unavailable on REST and gh CLI', async () => {
  // Part A: authenticated REST issue shift throws PAGE_SHIFT and falls back to gh CLI
  const shiftedRestFetch = async url => {
    const pageNum = new URL(url).searchParams.get('page') || '1';
    if (pageNum === '1') {
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=2>; rel="next"'
        }),
        json: async () => [makeIssue(111, { upvotes: 2 }), makeIssue(112, { upvotes: 3 })]
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({
        Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=1>; rel="prev"'
      }),
      json: async () => [makeIssue(112, { upvotes: 3 }), makeIssue(113, { upvotes: 4 })]
    };
  };

  const restFallbackSnap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'synthetic-token' },
    fetchImpl: shiftedRestFetch,
    execImpl: async (_cmd, args) => ({
      stdout: ghHttpResponse(
        args.at(-1).includes('/issues/comments') ? [] : [makeIssue(111, { upvotes: 2 }), makeIssue(112, { upvotes: 3 }), makeIssue(113, { upvotes: 4 }), makeIssue(114, { upvotes: 5 })],
        { link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?page=1>; rel="prev"' }
      )
    }),
    perPage: 2,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(restFallbackSnap.source, 'gh-cli');
  assert.equal(restFallbackSnap.summary.open_total, 4);
  assert.equal(restFallbackSnap.summary.total_upvotes, 14);

  // Part B: gh CLI issue shift throws PAGE_SHIFT and reports unavailable when no fallback exists
  const shiftedCliExec = async (_cmd, args) => {
    const route = args.at(-1);
    const pageNum = new URL(route, 'https://api.github.com/').searchParams.get('page') || '1';
    if (pageNum === '1') {
      return {
        stdout: ghHttpResponse(
          [makeIssue(121, { upvotes: 1 }), makeIssue(122, { upvotes: 2 })],
          { link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=2>; rel="next"' }
        )
      };
    }
    return {
      stdout: ghHttpResponse(
        [makeIssue(122, { upvotes: 2 }), makeIssue(123, { upvotes: 3 })],
        { link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=1>; rel="prev"' }
      )
    };
  };

  const shiftedCliUnavailable = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl: shiftedCliExec,
    perPage: 2,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(shiftedCliUnavailable.source, 'unavailable');
  assert.equal(shiftedCliUnavailable.summary.open_total, 0);
  assert.equal(shiftedCliUnavailable.summary.total_upvotes, 0);
  assert.match(shiftedCliUnavailable.notice, /gh CLI: concurrent page shift/i);

  // Part C: gh CLI issue shift falls back cleanly to public REST when available
  const cliToRestFallback = await fetchBoardsSnapshot({
    env: {},
    execImpl: shiftedCliExec,
    fetchImpl: async url => ({
      ok: true,
      status: 200,
      headers: new Headers({
        Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?page=1>; rel="prev"'
      }),
      json: async () => (url.includes('/issues/comments') ? [] : [makeIssue(121, { upvotes: 1 }), makeIssue(122, { upvotes: 2 }), makeIssue(123, { upvotes: 3 }), makeIssue(124, { upvotes: 6 })])
    }),
    perPage: 2,
    maxPages: 5,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(cliToRestFallback.source, 'github-api');
  assert.equal(cliToRestFallback.summary.open_total, 4);
  assert.equal(cliToRestFallback.summary.total_upvotes, 12);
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
