import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  SCHEMA_VERSION,
  STATUS_COLUMNS,
  buildBoardsSnapshot,
  buildUnavailableSnapshot,
  computeSubIssueProgress,
  extractEta,
  fetchBoardsSnapshot,
  parseChecklistSubIssues,
  sanitizeGitHubUrl,
  summarizeMarkdown
} from '../scripts/studio-boards.mjs';
import {
  filterIssues,
  formatRelativeTime,
  groupIssuesByStatus,
  isSafeGitHubUrl
} from '../studio/boards/boards.js';

test('buildBoardsSnapshot parses open issues, excludes PRs/closed items, and maps status, priority, upvotes, and latest comments', () => {
  const snapshot = buildBoardsSnapshot({
    generatedAt: '2026-12-18T00:00:00Z',
    source: 'github-api',
    issues: [
      {
        number: 20,
        title: 'Epic: Pune world',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20',
        state: 'open',
        labels: [
          { name: 'epic', color: '5319e7' },
          { name: 'status:in-progress', color: '1d76db' },
          { name: 'priority:p1', color: 'e99695' },
          { name: 'pune', color: 'fbca04' }
        ],
        assignees: [{ login: 'Nishad94' }],
        reactions: { '+1': 5 },
        comments: 2,
        sub_issues_summary: { total: 4, completed: 1, percent_completed: 25 },
        body: '| **ETA** | Unknown until #21 |\n- [x] #21 Feasibility\n- [ ] #22 Bake\n- [ ] #25 HUD\n- [ ] #30 Crowd',
        created_at: '2026-12-17T10:00:00Z',
        updated_at: '2026-12-17T22:00:00Z'
      },
      {
        number: 25,
        title: 'Calm HUD',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/25',
        parent_issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/20',
        state: 'open',
        labels: [
          { name: 'status:ready', color: '0e8a16' },
          { name: 'priority:p2', color: 'fbca04' },
          { name: 'pune', color: 'fbca04' }
        ],
        assignees: [{ login: 'Nishad94' }],
        reactions: { '+1': 2 },
        comments: 0,
        body: 'Part of epic #20.\n\nDeclutter HUD controls.\n\nProgress/ETA are reported on #20.',
        created_at: '2026-12-17T11:00:00Z',
        updated_at: '2026-12-17T21:00:00Z'
      },
      {
        number: 41,
        title: 'Untriaged brainstorm',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/41',
        state: 'open',
        labels: [{ name: 'studio', color: '006b75' }],
        assignees: [],
        reactions: { '+1': 1 },
        comments: 0,
        body: 'Explore telemetry strip.',
        created_at: '2026-12-17T12:00:00Z',
        updated_at: '2026-12-17T20:00:00Z'
      },
      {
        number: 39,
        title: 'PR should be excluded',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/pull/39',
        state: 'open',
        pull_request: { url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/pulls/39' },
        labels: [{ name: 'status:needs-review', color: 'fbca04' }]
      },
      {
        number: 19,
        title: 'Closed issue should be excluded',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/19',
        state: 'closed',
        labels: []
      }
    ],
    comments: [
      {
        issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/20',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20#issuecomment-1',
        user: { login: 'Nishad94' },
        body: '### Status #1\n**ETA:** Unknown',
        created_at: '2026-12-17T21:00:00Z',
        updated_at: '2026-12-17T21:00:00Z'
      },
      {
        issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/20',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20#issuecomment-2',
        user: { login: 'Nishad94' },
        body: '### Status #2 — Active slice\n**ETA:** 2026-12-22 after #21/#22\n---\n<sub>telemetry footer</sub>',
        created_at: '2026-12-17T22:30:00Z',
        updated_at: '2026-12-17T22:30:00Z'
      }
    ]
  });

  assert.equal(snapshot.schema, SCHEMA_VERSION);
  assert.equal(snapshot.source, 'github-api');
  assert.equal(snapshot.summary.open_total, 3);
  assert.equal(snapshot.summary.epics, 1);
  assert.equal(snapshot.summary.total_upvotes, 8);
  assert.deepEqual(snapshot.summary.by_status, {
    'in-progress': 1,
    ready: 1,
    'needs-review': 0,
    blocked: 0,
    untriaged: 1
  });
  assert.deepEqual(snapshot.areas, ['epic', 'pune', 'studio']);

  const epic = snapshot.epics[0];
  assert.equal(epic.number, 20);
  assert.equal(epic.eta, '2026-12-22 after #21/#22');
  assert.deepEqual(epic.progress, {
    completed: 1,
    total: 4,
    percent: 25,
    source: 'github-sub-issues'
  });
  assert.equal(epic.breakdown.done, 1);
  assert.equal(epic.breakdown.ready, 1);
  assert.equal(epic.latest_update.kind, 'comment');
  assert.ok(epic.latest_update.summary.includes('Status #2'));
  assert.ok(!epic.latest_update.summary.includes('telemetry footer'));

  const child = snapshot.issues.find(i => i.number === 25);
  assert.equal(child.parent_issue, 20);
  assert.equal(child.eta, null, 'must not falsely treat "Progress/ETA are reported on #20." as an ETA');
  assert.equal(child.latest_update.kind, 'issue');
});

test('sub-issue checklist parsing and progress calculation handle checklists, fenced code blocks, and parent links', () => {
  const body = [
    '### Tasks',
    '- [x] #101 Build parser',
    '- [X] #102 Wire build script',
    '- [ ] #103 Add Playwright test',
    '- [ ] #103 Duplicate reference ignored',
    '```md',
    '- [x] #999 Ignored inside code fence',
    '```'
  ].join('\n');

  const items = parseChecklistSubIssues(body);
  assert.equal(items.length, 3);
  assert.deepEqual(items.map(i => [i.number, i.checked]), [[101, true], [102, true], [103, false]]);

  const checklistProgress = computeSubIssueProgress({ body });
  assert.deepEqual(checklistProgress.progress, {
    completed: 2,
    total: 3,
    percent: 67,
    source: 'checklist'
  });

  const parentOnlyProgress = computeSubIssueProgress(
    { body: 'Epic with native parent links only' },
    {
      linkedChildren: [
        { number: 51, title: 'Child A', state: 'open', status: 'in-progress', url: 'https://github.com/Nishad94/Nishad94.github.io/issues/51' },
        { number: 52, title: 'Child B', state: 'open', status: 'blocked', url: 'https://github.com/Nishad94/Nishad94.github.io/issues/52' }
      ]
    }
  );
  assert.deepEqual(parentOnlyProgress.progress, {
    completed: 0,
    total: 2,
    percent: 0,
    source: 'parent-links'
  });
  assert.equal(parentOnlyProgress.breakdown['in-progress'], 1);
  assert.equal(parentOnlyProgress.breakdown.blocked, 1);
});

test('extractEta prefers newest comment with ETA, supports table and field formats, and ignores prose/code fences', () => {
  assert.equal(
    extractEta('**ETA:** Next Tuesday (pending bake)', '| **ETA** | Unknown |'),
    'Next Tuesday (pending bake)'
  );
  assert.equal(
    extractEta(['Pushed first commit!', '**ETA:** Dec 22 after verification'], '| **ETA** | Unknown |'),
    'Dec 22 after verification'
  );
  assert.equal(
    extractEta('Quick progress check without timeline', '| **ETA** | **Unknown.** First range after #21 |'),
    'Unknown. First range after #21'
  );
  assert.equal(
    extractEta('', 'Progress/ETA are reported on #20.\n```\nETA: fake\n```'),
    null
  );
});

test('URL sanitization and markdown summarization block XSS and unsafe protocols', () => {
  const valid = 'https://github.com/Nishad94/Nishad94.github.io/issues/34#issuecomment-123';
  assert.equal(sanitizeGitHubUrl(valid), valid);
  assert.equal(isSafeGitHubUrl(valid), true);

  for (const unsafe of [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'http://github.com/Nishad94/Nishad94.github.io/issues/34',
    'https://evil.example/Nishad94/Nishad94.github.io/issues/34',
    'https://github.com/other/repo/issues/1',
    'https://user:pass@github.com/Nishad94/Nishad94.github.io/issues/34',
    'https://github.com/Nishad94/Nishad94.github.io/issues/34\ninjected'
  ]) {
    assert.equal(sanitizeGitHubUrl(unsafe), null, `expected null for ${unsafe}`);
    assert.equal(isSafeGitHubUrl(unsafe), false, `expected false for ${unsafe}`);
  }

  const sanitized = summarizeMarkdown(
    '<!-- hidden --><script>alert(1)</script><img src=x onerror=alert(1)>**Hello** [world](javascript:alert(1))<sub>noise</sub>'
  );
  assert.equal(sanitized, 'Hello world');

  const snap = buildBoardsSnapshot({
    issues: [{
      number: 77,
      title: 'Unsafe URL test',
      html_url: 'javascript:alert(1)',
      state: 'open',
      labels: []
    }]
  });
  assert.equal(snap.issues[0].url, 'https://github.com/Nishad94/Nishad94.github.io/issues/77');
});

test('fetchBoardsSnapshot degrades gracefully offline and on rate-limit/errors without inventing data', async () => {
  const offline = await fetchBoardsSnapshot({
    env: { STUDIO_BOARDS_OFFLINE: '1' },
    now: () => '2026-12-18T00:00:00Z'
  });
  assert.equal(offline.schema, SCHEMA_VERSION);
  assert.equal(offline.source, 'unavailable');
  assert.equal(offline.summary.open_total, 0);
  assert.deepEqual(offline.issues, []);
  assert.deepEqual(offline.epics, []);
  assert.match(offline.notice, /unavailable/i);
  for (const col of STATUS_COLUMNS) assert.equal(offline.summary.by_status[col], 0);

  const failed = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'synthetic-token' },
    fetchImpl: async () => ({ ok: false, status: 403 }),
    execImpl: async () => { throw new Error('gh missing'); },
    now: () => '2026-12-18T00:00:00Z'
  });
  assert.equal(failed.source, 'unavailable');
  assert.equal(failed.issues.length, 0);
  assert.ok(!failed.notice.includes('synthetic-token'), 'must never leak tokens into notice');

  // Token failure falls back to public REST API if available
  const recovered = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'bad-scope-token' },
    fetchImpl: async (_url, opts) => {
      if (opts?.headers?.Authorization) return { ok: false, status: 401 };
      return {
        ok: true,
        status: 200,
        json: async () => ([{ number: 34, title: 'Boards', state: 'open', labels: [{ name: 'status:in-progress' }] }])
      };
    },
    execImpl: async () => { throw new Error('no gh'); },
    now: () => '2026-12-18T00:00:00Z'
  });
  assert.equal(recovered.source, 'github-api');
  assert.equal(recovered.summary.open_total, 1);

  const explicitUnavailable = buildUnavailableSnapshot({ reason: 'timeout' });
  assert.equal(explicitUnavailable.source, 'unavailable');
  assert.equal(explicitUnavailable.summary.open_total, 0);
});

test('client board helpers filter, group, format time, and enforce read-only DOM safety', async () => {
  const sample = [
    { number: 20, title: 'Epic Pune', status: 'in-progress', area_labels: ['epic', 'pune'], labels: [{ name: 'pune' }], assignees: ['Nishad94'], eta: 'Dec 22' },
    { number: 34, title: 'Studio Boards', status: 'ready', area_labels: ['studio', 'pune'], labels: [{ name: 'studio' }], assignees: ['Nishad94'], eta: null },
    { number: 35, title: 'Verification', status: 'blocked', area_labels: ['testing'], labels: [{ name: 'testing' }], assignees: [], eta: null }
  ];

  assert.equal(filterIssues(sample, { status: 'ready' }).length, 1);
  assert.equal(filterIssues(sample, { area: 'pune' }).length, 2);
  assert.equal(filterIssues(sample, { query: '#34' })[0].number, 34);
  assert.equal(filterIssues(sample, { query: 'dec 22' })[0].number, 20);

  const grouped = groupIssuesByStatus(sample);
  assert.equal(grouped['in-progress'].length, 1);
  assert.equal(grouped.ready.length, 1);
  assert.equal(grouped.blocked.length, 1);
  assert.equal(grouped['needs-review'].length, 0);

  const nowMs = Date.parse('2026-12-18T12:00:00Z');
  assert.equal(formatRelativeTime('2026-12-18T11:45:00Z', nowMs), '15m ago');
  assert.equal(formatRelativeTime('2026-12-18T09:00:00Z', nowMs), '3h ago');
  assert.equal(formatRelativeTime('2026-12-15T12:00:00Z', nowMs), '3d ago');
  assert.equal(formatRelativeTime('2026-11-01T00:00:00Z', nowMs), '2026-11-01');

  const clientSource = await readFile(new URL('../studio/boards/boards.js', import.meta.url), 'utf8');
  assert.ok(!/\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/.test(clientSource), 'client JS must not use unsafe HTML sinks');
  assert.ok(!/api\.github\.com/i.test(clientSource), 'client JS must not call GitHub API directly');
  assert.ok(!/method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/i.test(clientSource), 'client JS must be strictly read-only');
});
