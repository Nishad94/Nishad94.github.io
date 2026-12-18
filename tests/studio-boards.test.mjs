import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SCHEMA_VERSION,
  STATUS_COLUMNS,
  buildBoardsSnapshot,
  buildLinkedPrsByIssue,
  buildUnavailableSnapshot,
  computeSubIssueProgress,
  extractEta,
  extractReferencedIssueNumbers,
  fetchBoardsSnapshot,
  normalizePullRequest,
  parseChecklistSubIssues,
  parseNextLink,
  parsePaginatedJsonPages,
  sanitizeGitHubUrl,
  stripFencedCodeBlocks,
  summarizeMarkdown
} from '../scripts/studio-boards.mjs';
import {
  loadLocalBoardsSnapshot,
  resolveLocalStudioAsset
} from '../scripts/studio-server.mjs';
import {
  DEFAULT_VIEW,
  MAX_QUERY_LENGTH,
  PRIORITY_FILTER_OPTIONS,
  countEpicIssues,
  countLinkedPrIssues,
  countPriorityIssues,
  filterIssues,
  formatRelativeTime,
  groupIssuesByStatus,
  isSafeGitHubUrl,
  normalizeBoardQuery,
  parseBoardViewParams,
  safeLinkedPrs,
  serializeBoardViewParams,
  sortIssues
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

test('extractEta parses whole-phrase bold/italic and bounded inline ETA phrases without false positives', () => {
  assert.equal(extractEta('**ETA: Unknown.**', ''), 'Unknown.');
  assert.equal(extractEta('**ETA: 2–3 hours**', ''), '2–3 hours');
  assert.equal(extractEta('- **ETA: Unknown.**', ''), 'Unknown.');
  assert.equal(extractEta('*ETA: 2–3 hours*', ''), '2–3 hours');
  assert.equal(
    extractEta('**ETA: Unknown.** Full-fidelity acceptance (#35) stays open.', ''),
    'Unknown.'
  );
  assert.equal(
    extractEta('**ETA: after `#21` bake** (trailing note)', ''),
    'after #21 bake'
  );

  // Exact inline formats (including #20 comment #17 with an earlier inline code bar)
  assert.equal(
    extractEta('**Progress:** ~60% build. **ETA: Unknown.** Full-fidelity acceptance (#35) stays open.', ''),
    'Unknown.'
  );
  assert.equal(
    extractEta(
      '**Progress:** `▓▓▓▓▓▓░░░░` ~60% build (unchanged; this is rework on #27/#30/#32, not a new feature). **ETA: Unknown.** Full-fidelity acceptance (#35) stays open.',
      ''
    ),
    'Unknown.'
  );
  assert.equal(
    extractEta('**Progress:** ~60% build. *ETA: 2–3 hours* Full-fidelity acceptance (#35) stays open.', ''),
    '2–3 hours'
  );

  // Label-only bold start-of-line fields containing nested bold must stay intact
  assert.equal(
    extractEta('**ETA:** Next Tuesday (**pending** bake)', ''),
    'Next Tuesday (pending bake)'
  );
  assert.equal(
    extractEta('**ETA:** **Unknown.** First range after #21', ''),
    'Unknown. First range after #21'
  );

  // Newer inline ETA comment supersedes an older stale **ETA:** comment
  assert.equal(
    extractEta(
      [
        '**Progress:** `▓▓▓▓▓▓░░░░` ~60% build. **ETA: Unknown.** Full-fidelity acceptance (#35) stays open.',
        '**ETA:** First evidence-backed ETA range after #21/#22'
      ],
      '| **ETA** | Old table ETA |'
    ),
    'Unknown.'
  );

  const snapshot = buildBoardsSnapshot({
    generatedAt: '2026-12-18T04:00:00Z',
    source: 'github-api',
    issues: [{
      number: 20,
      title: 'Epic: Pune world',
      html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20',
      state: 'open',
      labels: [{ name: 'epic' }, { name: 'status:in-progress' }],
      body: '| **ETA** | Old table ETA |',
      created_at: '2026-12-17T10:00:00Z',
      updated_at: '2026-12-18T03:20:20Z'
    }],
    comments: [
      {
        id: 1,
        issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/20',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20#issuecomment-1',
        user: { login: 'Nishad94' },
        body: '**ETA:** Stale 5-hour-old range',
        created_at: '2026-12-17T22:00:00Z',
        updated_at: '2026-12-17T22:00:00Z'
      },
      {
        id: 17,
        issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/20',
        html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20#issuecomment-17',
        user: { login: 'Nishad94' },
        body: '**Progress:** `▓▓▓▓▓▓░░░░` ~60% build. **ETA: Unknown.** Full-fidelity acceptance (#35) stays open.',
        created_at: '2026-12-18T03:20:20Z',
        updated_at: '2026-12-18T03:20:20Z'
      }
    ]
  });
  assert.equal(snapshot.epics[0].eta, 'Unknown.');

  // Negative / false-positive guards
  for (const nonEta of [
    'META: foo',
    'BETA: bar',
    'THETA: baz',
    '**META: foo**',
    '**BETA: bar**',
    '*THETA: baz*',
    'Progress/ETA are reported on #20.',
    '**ETA** parser fixed for #67.',
    'Use `**ETA: Unknown.**` or `ETA: fake` in status updates.',
    '<!-- **ETA: hidden** -->',
    '```\n**ETA: fake**\n```',
    '~~~\nETA: fake\n~~~',
    'Inline prose mentioning ETA: not a structured field'
  ]) {
    assert.equal(extractEta(nonEta, ''), null, `expected null for: ${nonEta}`);
  }
});

test('extractEta handles CommonMark line-aware fences and multiline inline code spans', () => {
  // Inline tilde runs and line-start inline triple-backtick spans must not drop real ETAs
  assert.equal(
    extractEta('Use `~~~` fences. **ETA: real** See `~~~` syntax.', ''),
    'real'
  );
  assert.equal(
    extractEta('Use ~~~ in prose. **ETA: real** More ~~~ text.', ''),
    'real'
  );
  assert.equal(
    extractEta('```foo``` **ETA: real**', ''),
    'real'
  );

  // Unclosed fenced blocks must mask through EOF and never override a real fallback ETA
  assert.equal(extractEta('```md\n**ETA: fake**\n', '**ETA:** Real fallback'), 'Real fallback');
  assert.equal(extractEta('~~~\n**ETA: fake**', ''), null);

  // Inline/invalid closing markers inside fenced blocks must not end the block early
  assert.equal(extractEta('~~~\nExample ~~~ inline\n**ETA: fake**\n~~~', ''), null);
  assert.equal(extractEta('~~~\n~~~ not a close\n**ETA: fake**\n~~~', ''), null);
  assert.equal(extractEta('~~~~\n~~~\n**ETA: fake**\n~~~~', ''), null);
  assert.equal(extractEta('~~~\n```\n**ETA: fake**\n~~~', ''), null);
  assert.equal(
    extractEta('~~~\nExample ~~~ inline\n**ETA: fake**\n~~~\n**ETA: real**', ''),
    'real'
  );

  // Multiline inline code spans must not leak fake ETAs or override an older real ETA
  assert.equal(
    extractEta(['Use `**ETA: fake**\nexample` in updates.', '**ETA:** Older real ETA'], ''),
    'Older real ETA'
  );
  assert.equal(
    extractEta(['Use `**ETA: fake**\r\nexample` in updates.', '**ETA:** Older real ETA'], ''),
    'Older real ETA'
  );

  // Multiline code span with leading spaces on closing line preserves 1:1 slice offsets for a real ETA on that line
  assert.equal(
    extractEta('Use `\n  **ETA: fake**\n  ` **ETA: Real**', ''),
    'Real'
  );

  // Unmatched backtick in an earlier paragraph must not mask a real ETA after a blank line
  assert.equal(
    extractEta('Typo `unclosed\n\n**ETA: Real**\n\nAnother `typo', ''),
    'Real'
  );

  // Container fences (blockquotes and list items) must be ignored by both extractEta and stripFencedCodeBlocks
  const quotedFence = '> ~~~md\n> **ETA: example only**\n> ~~~\n\n**ETA: Friday**';
  assert.equal(extractEta(quotedFence, ''), 'Friday');
  assert.ok(!stripFencedCodeBlocks(quotedFence).includes('example only'));

  const listIndentedFence = '- item\n  ~~~md\n  **ETA: example only**\n  ~~~\n\n**ETA: Saturday**';
  assert.equal(extractEta(listIndentedFence, ''), 'Saturday');
  assert.ok(!stripFencedCodeBlocks(listIndentedFence).includes('example only'));

  const orderedListFence = '1. item\n   ```md\n   **ETA: list indented**\n   ```\n\n**ETA: Sunday**';
  assert.equal(extractEta(orderedListFence, ''), 'Sunday');

  // Escaped opening backticks must not open a code span and mask a visible ETA
  assert.equal(
    extractEta('Literal \\` marker. **ETA: real** plus `build`', ''),
    'real'
  );
  assert.equal(
    extractEta('Literal \\\\`**ETA: fake**` **ETA: real**', ''),
    'real'
  );

  // HTML comments must not leak fences/backticks into visible Markdown, while code-span comment text stays literal
  assert.equal(extractEta('<!--\n~~~\n-->\n**ETA: visible**', ''), 'visible');
  assert.equal(extractEta('<!-- ` --> **ETA: visible** <!-- ` -->', ''), 'visible');
  assert.equal(extractEta('Text <!-- ` --> **ETA: visible** <!-- ` -->', ''), 'visible');
  assert.equal(extractEta('Use `<!--` **ETA: visible**', ''), 'visible');
  assert.equal(extractEta('<!-- ` --> `<!--` **ETA: visible** <!-- ` -->', ''), 'visible');
  assert.equal(extractEta('<!-- unclosed\n**ETA: hidden**', ''), null);

  // Full GFM table rows, nested emphasis boundaries, escaped emphasis, strikethrough, and mid-word emphasis
  assert.equal(
    extractEta('***ETA: Unknown.** Full-fidelity acceptance stays open.*', ''),
    'Unknown.'
  );
  assert.equal(
    extractEta('**_ETA: Unknown._ Trailing note.**', ''),
    'Unknown.'
  );
  assert.equal(
    extractEta('***ETA: 2–3 hours***', ''),
    '2–3 hours'
  );
  assert.equal(
    extractEta('***ETA:** Unknown*', ''),
    'Unknown'
  );
  assert.equal(
    extractEta('***ETA**: Unknown*', ''),
    'Unknown'
  );
  // Deeply nested non-ETA emphasis (34+ nested emphasis tokens) must complete in linear time without exponential blowup
  const deepNested = '*_'.repeat(25) + 'no eta inside deeply nested emphasis' + '_*'.repeat(25);
  const startMs = performance.now();
  assert.equal(extractEta(deepNested, ''), null);
  assert.equal(extractEta(`${deepNested} **ETA: Friday**`, ''), 'Friday');
  assert.ok(performance.now() - startMs < 500, 'deeply nested emphasis must finish in O(N) time');
  assert.equal(
    extractEta('| Field | Value |\n| --- | --- |\n| **ETA** | **Unknown.** First range after #21 |', ''),
    'Unknown. First range after #21'
  );
  assert.equal(
    extractEta('| Field | Value |\n| --- | --- |\n| `ETA` | fake |', ''),
    null
  );
  assert.equal(extractEta('\\*\\*ETA: escaped\\*\\*', ''), null);
  assert.equal(extractEta('foo**ETA: bar**', ''), null);
  assert.equal(extractEta('~~**ETA: struck**~~', ''), null);
});

test('extractEta parses mid-line emphasized ETA labels, stops cleanly at field boundaries, and preserves guards', () => {
  // Real Epic #20 Status Update #30/#31 mid-line format (including trailing softbreak <sub> pulse line)
  assert.equal(
    extractEta(
      '- **Next step:** Ship PR #93. **ETA:** Unknown (pending #35 real-phone acceptance).',
      ''
    ),
    'Unknown (pending #35 real-phone acceptance).'
  );
  assert.equal(
    extractEta(
      [
        [
          '- **Next step:** Verify & merge PR #93. **ETA:** Unknown (pending `#35` real-phone acceptance & owner approvals).',
          '<sub>📡 **Live pulse**</sub>'
        ].join('\n'),
        '- **ETA:** Unknown (pending #78/#76/#86 landing and #35 real-phone acceptance).'
      ],
      '| **ETA** | Old table ETA |'
    ),
    'Unknown (pending #35 real-phone acceptance & owner approvals).'
  );

  // Mid-line emphasized label variants
  assert.equal(extractEta('Status: ok. *ETA:* 2 days', ''), '2 days');
  assert.equal(extractEta('Status: ok. **ETA**: Friday', ''), 'Friday');
  assert.equal(extractEta('Status: ok. *ETA*: Friday', ''), 'Friday');
  assert.equal(extractEta('Status: ok. ***ETA:*** next week', ''), 'next week');
  assert.equal(extractEta('Status: ok. ***ETA***: next week', ''), 'next week');
  assert.equal(extractEta('Status: ok. **_ETA:_** next week', ''), 'next week');
  assert.equal(extractEta('Status: ok. _**ETA**:_ next week', ''), 'next week');
  assert.equal(extractEta('Status: ok. ***ETA**: Value* Trailing.', ''), 'Value');
  assert.equal(extractEta('Status: ok. ***ETA:** Value* Trailing.', ''), 'Value');
  assert.equal(extractEta('*Status: ok. **ETA:** 2 days* Trailing prose.', ''), '2 days');

  // Multi-field boundaries and prose preservation
  assert.equal(extractEta('- **State:** in-progress · **ETA:** 2 days · **Owner:** @Nishad94', ''), '2 days');
  assert.equal(extractEta('- **State:** in-progress | **ETA:** 2 days | **Owner:** @Nishad94', ''), '2 days');
  assert.equal(extractEta('- **Next step:** Ship PR. **ETA:** 2 days — **Blocker:** None', ''), '2 days');
  assert.equal(extractEta('- **Next step:** Ship PR. **ETA:** 2 days. **Blocker:** None', ''), '2 days.');
  assert.equal(extractEta('Status: ok. **ETA:** *2 days **Owner:** @Nishad94*', ''), '2 days');
  assert.equal(extractEta('Status: ok. **ETA:** *2 days — **Owner**: @Nishad94*', ''), '2 days');
  assert.equal(extractEta('Status: ok. **ETA:** 2 days. ***Owner:** @Nishad94*', ''), '2 days.');
  assert.equal(extractEta('**ETA:** *2 days **Owner:** @Nishad94*', ''), '2 days');
  assert.equal(
    extractEta('- **Next step:** Ship PR. **ETA:** **Unknown** — pending #21 bake', ''),
    'Unknown — pending #21 bake'
  );
  assert.equal(
    extractEta('- **Next step:** Ship PR. **ETA:** Next Tuesday (**pending** bake)', ''),
    'Next Tuesday (pending bake)'
  );
  assert.equal(
    extractEta('- **Next step:** Ship PR. **ETA:** **Unknown.** First range after #21', ''),
    'Unknown. First range after #21'
  );
  // Leading emphasized ETA state/value prefixes are preserved while subsequent metadata labels still stop the ETA
  assert.equal(extractEta('**ETA:** **Unknown:** waiting on #35', ''), 'Unknown: waiting on #35');
  assert.equal(extractEta('- **ETA:** **TBD:** pending #35', ''), 'TBD: pending #35');
  assert.equal(
    extractEta('- **Next step:** Ship PR. **ETA:** **Unknown:** waiting on #35', ''),
    'Unknown: waiting on #35'
  );
  assert.equal(
    extractEta('- **Next step:** Ship PR. **ETA:** **TBD:** pending #35', ''),
    'TBD: pending #35'
  );
  assert.equal(
    extractEta('**ETA:** **Unknown:** waiting on #35 · **Owner:** @Nishad94', ''),
    'Unknown: waiting on #35'
  );
  assert.equal(
    extractEta('Status: ok. **ETA:** **Unknown:** waiting on #35. **Owner:** @Nishad94', ''),
    'Unknown: waiting on #35.'
  );
  assert.equal(extractEta('**ETA:** **Blocked:** waiting on #35', ''), 'Blocked: waiting on #35');
  assert.equal(extractEta('**ETA:** **At risk:** pending CI', ''), 'At risk: pending CI');
  assert.equal(extractEta('**ETA:** **Owner:** @Nishad94', ''), null);
  assert.equal(extractEta('Status: ok. **ETA:** **Next step:** Ship PR', ''), null);
  assert.equal(extractEta('Status: ok. **ETA:** **Blocker:** None', ''), null);
  assert.equal(
    extractEta('- **Next step:** Ship PR. **ETA:** after `a | b` passes · **Owner:** @Nishad94', ''),
    'after a | b passes'
  );
  assert.equal(
    extractEta(
      '- **Next step:** Ship PR. **ETA:** pending [PR #93 · Credits](https://github.com/Nishad94/Nishad94.github.io/pull/93) · **Owner:** @Nishad94',
      ''
    ),
    'pending PR #93 · Credits'
  );
  assert.equal(
    extractEta('- **Next step:** Ship PR. **ETA:** Unknown (pending #35; **Note:** phone test)', ''),
    'Unknown (pending #35; Note: phone test)'
  );
  assert.equal(extractEta('Status: ok. **ETA:** ~~old~~ 2 days', ''), '2 days');
  assert.equal(extractEta('Status: ok. ~~old~~ **ETA:** Friday', ''), 'Friday');
  assert.equal(extractEta('Status: ok. **ETA:** --- · **ETA:** Friday', ''), 'Friday');

  // Bounded emphasized ETA phrases must still stop at their span boundary
  assert.equal(extractEta('Status: ok. **ETA: 2 days.** Trailing prose.', ''), '2 days.');

  // Negative & edge-case guards
  for (const nonEta of [
    'Status: ok. ~~**ETA:** old~~',
    '~~line 1\n**ETA:** struck~~',
    'foo**ETA:** bar',
    'B*ETA:* bar',
    'foo**ETA**: bar',
    'foo***ETA:*** bar',
    '**B***ETA:* bar',
    'Status: ok. `**ETA:** fake`',
    'Status: ok. **ETA:**',
    'Status: ok. **ETA:** ---',
    'Status: ok. **ETA:** ~~old~~',
    'Status: ok. **ETA:** **Owner:** @Nishad94',
    'Status: ok. **ETA:**\nNext line text',
    'Status: ok. **ETA** is TBD',
    'Status: ok. **ETA: ---** Trailing prose.',
    'Status: ok. **ETA: ~~old~~** Trailing prose.'
  ]) {
    assert.equal(extractEta(nonEta, ''), null, `expected null for: ${nonEta}`);
  }

  // Adversarial linear-time / ReDoS guard on repeated mid-line ETA labels, deeply nested emphasis, and long separator runs
  const startMs = performance.now();
  assert.equal(
    extractEta(`Status: ${'**ETA:** '.repeat(1500)}**ETA:** Friday`, ''),
    'Friday'
  );
  assert.equal(
    extractEta(`Status: **ETA:** ${'—'.repeat(5000)} **Owner:** @Nishad94`, ''),
    null
  );
  const deepWrapped = `${'*'.repeat(600)}2 days **Owner:** @Nishad94${'*'.repeat(600)}`;
  assert.equal(extractEta(`Status: ok. **ETA:** ${deepWrapped}`, ''), '2 days');
  const deepNonLabel = `${'*'.repeat(600)}no label here${'*'.repeat(600)}`;
  assert.equal(extractEta(`Status: ok. **ETA:** ${deepNonLabel} **Owner:** @Nishad94`, ''), 'no label here');
  assert.ok(performance.now() - startMs < 500, 'adversarial mid-line ETA patterns must finish in O(N) time');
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

test('REST path paginates both issues and comments across multiple pages and rejects untrusted Link hosts', async () => {
  assert.equal(
    parseNextLink('<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?page=2>; rel="next", <https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?page=3>; rel="last"'),
    'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?page=2'
  );
  assert.equal(parseNextLink('<https://evil.example/issues?page=2>; rel="next"'), null);

  const requestedUrls = [];
  const fetchImpl = async url => {
    if (url.includes('/pulls')) return { ok: true, status: 200, headers: new Headers(), json: async () => [] };
    requestedUrls.push(url);
    const pageNum = new URL(url).searchParams.get('page') || '1';
    if (url.includes('/issues/comments')) {
      if (pageNum === '1') {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=created&direction=desc&per_page=2&page=2>; rel="next"'
          }),
          json: async () => ([
            {
              id: 201,
              issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/1',
              html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/1#issuecomment-201',
              user: { login: 'Nishad94' },
              body: 'Page 1 comment',
              updated_at: '2026-12-18T02:00:00Z'
            }
          ])
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ([
          {
            id: 202,
            issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/3',
            html_url: 'https://github.com/Nishad94/Nishad94.github.io/issues/3#issuecomment-202',
            user: { login: 'Nishad94' },
            body: '**ETA:** Dec 24 from page 2 comment',
            updated_at: '2026-12-18T01:00:00Z'
          }
        ])
      };
    }

    if (pageNum === '1') {
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=2>; rel="next"'
        }),
        json: async () => ([
          { id: 1, number: 1, title: 'Issue 1', state: 'open', labels: [{ name: 'status:in-progress' }], reactions: { '+1': 2 } },
          { id: 2, number: 2, title: 'Issue 2', state: 'open', labels: [{ name: 'status:ready' }], reactions: { '+1': 1 } }
        ])
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({
        Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=1>; rel="prev"'
      }),
      json: async () => ([
        { id: 3, number: 3, title: 'Older Issue 3 on page 2', state: 'open', labels: [{ name: 'status:blocked' }], reactions: { '+1': 4 } }
      ])
    };
  };

  const snap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'test-token' },
    fetchImpl,
    execImpl: null,
    perPage: 2,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.equal(snap.source, 'github-api');
  assert.equal(snap.summary.open_total, 3);
  assert.equal(snap.summary.total_upvotes, 7);
  assert.equal(snap.issues.find(i => i.number === 3)?.eta, 'Dec 24 from page 2 comment');
  assert.equal(requestedUrls.filter(u => u.includes('/issues?')).length, 2);
  assert.equal(requestedUrls.filter(u => u.includes('/issues/comments')).length, 2);

  // Overlapping issue ID across pages (concurrent page shift) must fail strict issue scan instead of publishing understated totals
  const shiftedFetch = async url => {
    const pageNum = new URL(url).searchParams.get('page') || '1';
    if (pageNum === '1') {
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=2>; rel="next"'
        }),
        json: async () => ([
          { id: 1, number: 1, title: 'Issue 1', state: 'open', labels: [{ name: 'status:in-progress' }], reactions: { '+1': 2 } },
          { id: 2, number: 2, title: 'Issue 2', state: 'open', labels: [{ name: 'status:ready' }], reactions: { '+1': 1 } }
        ])
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({
        Link: '<https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=2&sort=updated&direction=desc&page=1>; rel="prev"'
      }),
      json: async () => ([
        { id: 2, number: 2, title: 'Issue 2 duplicate across page shift', state: 'open', labels: [{ name: 'status:ready' }], reactions: { '+1': 1 } },
        { id: 3, number: 3, title: 'Older Issue 3 on page 2', state: 'open', labels: [{ name: 'status:blocked' }], reactions: { '+1': 4 } }
      ])
    };
  };

  const shiftedSnap = await fetchBoardsSnapshot({
    env: { GH_TOKEN: 'test-token' },
    fetchImpl: shiftedFetch,
    execImpl: null,
    perPage: 2,
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.equal(shiftedSnap.source, 'unavailable');
  assert.equal(shiftedSnap.summary.open_total, 0);
  assert.match(shiftedSnap.notice, /concurrent page shift/i);
});

test('gh CLI fallback uses bounded per-page requests and aggregates multi-page issues and comments', async () => {
  assert.deepEqual(parsePaginatedJsonPages('[[1,2],[3]]'), [1, 2, 3]);
  assert.deepEqual(parsePaginatedJsonPages('[1,2]'), [1, 2]);

  const calls = [];
  const execImpl = async (cmd, args) => {
    if (args.at(-1).includes('/pulls')) return { stdout: 'HTTP/2.0 200 OK\r\n\r\n[]' };
    calls.push({ cmd, args });
    const route = args.at(-1);
    const pageNum = new URL(route, 'https://api.github.com/').searchParams.get('page') || '1';
    if (route.includes('/issues/comments')) {
      if (pageNum === '1') {
        return {
          stdout: [
            'HTTP/2.0 200 OK',
            'Link: <https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=updated&direction=desc&per_page=1&page=2>; rel="next"',
            '',
            JSON.stringify([{ id: 10, issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/101', body: 'First page comment', updated_at: '2026-12-18T01:00:00Z' }])
          ].join('\r\n')
        };
      }
      return {
        stdout: [
          'HTTP/2.0 200 OK',
          'Link: <https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/comments?sort=updated&direction=desc&per_page=1&page=1>; rel="prev"',
          '',
          JSON.stringify([{ id: 11, issue_url: 'https://api.github.com/repos/Nishad94/Nishad94.github.io/issues/102', body: '**ETA:** Jan 2 from CLI page 2', updated_at: '2026-12-18T02:00:00Z' }])
        ].join('\r\n')
      };
    }
    if (pageNum === '1') {
      return {
        stdout: [
          'HTTP/2.0 200 OK',
          'Link: <https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=1&sort=updated&direction=desc&page=2>; rel="next"',
          '',
          JSON.stringify([{ id: 101, number: 101, title: 'CLI Page 1 Issue', state: 'open', labels: [{ name: 'status:ready' }] }])
        ].join('\r\n')
      };
    }
    return {
      stdout: [
        'HTTP/2.0 200 OK',
        'Link: <https://api.github.com/repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=1&sort=updated&direction=desc&page=1>; rel="prev"',
        '',
        JSON.stringify([{ id: 102, number: 102, title: 'CLI Page 2 Issue', state: 'open', labels: [{ name: 'status:in-progress' }] }])
      ].join('\r\n')
    };
  };

  const snap = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl,
    perPage: 1,
    now: () => '2026-12-18T03:00:00Z'
  });

  assert.equal(snap.source, 'gh-cli');
  assert.equal(snap.summary.open_total, 2);
  assert.equal(snap.issues.find(i => i.number === 102)?.eta, 'Jan 2 from CLI page 2');
  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.equal(call.cmd, 'gh');
    assert.ok(call.args.includes('--include'), 'must pass --include for per-page Link headers');
    assert.ok(!call.args.includes('--paginate'), 'must not pass unbounded --paginate');
    assert.ok(!call.args.includes('--slurp'), 'must not pass --slurp');
  }
});

test('local Studio server narrowly allows /studio/boards/ assets and public snapshot without exposing private studio/data/', async () => {
  assert.deepEqual(resolveLocalStudioAsset('/studio/boards'), { redirect: '/studio/boards/' });
  assert.deepEqual(resolveLocalStudioAsset('/studio/boards/'), { asset: '/studio/boards/index.html' });
  assert.deepEqual(resolveLocalStudioAsset('/studio/boards/index.html'), { asset: '/studio/boards/index.html' });
  assert.deepEqual(resolveLocalStudioAsset('/studio/boards/boards.js'), { asset: '/studio/boards/boards.js' });
  assert.deepEqual(resolveLocalStudioAsset('/studio/boards/boards.css'), { asset: '/studio/boards/boards.css' });
  assert.deepEqual(resolveLocalStudioAsset('/studio/data/boards.json'), { boardsSnapshot: true });

  for (const blocked of [
    '/studio/data/plan-stream.json',
    '/studio/data/run-snapshot.json',
    '/studio/data/agents-catalog.json',
    '/studio/boards/../data/plan-stream.json',
    '/studio/boards/secret.json',
    '/studio/boards/sub/index.html'
  ]) {
    assert.equal(resolveLocalStudioAsset(blocked), null, `expected 404 for ${blocked}`);
  }

  const dir = await mkdtemp(join(tmpdir(), 'studio-boards-local-'));
  try {
    // Private studio/data/boards.json must NEVER be read; only _site/studio/data/boards.json or fetchSnapshot.
    await mkdir(join(dir, 'studio', 'data'), { recursive: true });
    await writeFile(join(dir, 'studio', 'data', 'boards.json'), JSON.stringify({ schema: SCHEMA_VERSION, source: 'private-leak' }));

    let fetched = 0;
    const fallbackSnap = await loadLocalBoardsSnapshot({
      repoRoot: dir,
      fetchSnapshot: async () => {
        fetched++;
        return buildUnavailableSnapshot({ reason: 'synthetic-fallback' });
      }
    });
    assert.equal(fetched, 1);
    assert.equal(fallbackSnap.source, 'unavailable');

    await mkdir(join(dir, '_site', 'studio', 'data'), { recursive: true });
    const builtSnap = buildBoardsSnapshot({ issues: [{ number: 34, title: 'Built public snapshot', state: 'open', labels: [] }] });
    await writeFile(join(dir, '_site', 'studio', 'data', 'boards.json'), JSON.stringify(builtSnap));

    const loaded = await loadLocalBoardsSnapshot({
      repoRoot: dir,
      fetchSnapshot: async () => { throw new Error('should use built public artifact'); }
    });
    assert.equal(loaded.summary.open_total, 1);
    assert.equal(loaded.issues[0].title, 'Built public snapshot');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('parseBoardViewParams reads query and hash deep-links and ignores invalid values', () => {
  const areas = ['pune', 'Studio'];
  assert.deepEqual(parseBoardViewParams('', '', { areas }), DEFAULT_VIEW);
  assert.deepEqual(
    parseBoardViewParams('?status=Blocked&area=studio&q=%20bake%20&sort=upvotes', '', { areas }),
    { status: 'blocked', priority: 'all', area: 'Studio', pr: 'all', epic: 'all', query: ' bake ', sort: 'upvotes' }
  );
  assert.deepEqual(
    parseBoardViewParams('', '#status=ready&area=pune&sort=updated', { areas }),
    { status: 'ready', priority: 'all', area: 'pune', pr: 'all', epic: 'all', query: '', sort: 'updated' }
  );
  assert.deepEqual(
    parseBoardViewParams('?priority=p0', '', { areas }),
    { ...DEFAULT_VIEW, priority: 'p0' }
  );
  assert.deepEqual(
    parseBoardViewParams('?priority=P2', '', { areas }),
    { ...DEFAULT_VIEW, priority: 'p2' }
  );
  assert.deepEqual(
    parseBoardViewParams('', '#priority=p3', { areas }),
    { ...DEFAULT_VIEW, priority: 'p3' }
  );
  assert.equal(parseBoardViewParams('?priority=p0', '#priority=p2', { areas }).priority, 'p0');
  assert.deepEqual(
    parseBoardViewParams('?pr=open', '', { areas }),
    { ...DEFAULT_VIEW, pr: 'open' }
  );
  assert.deepEqual(
    parseBoardViewParams('?pr=OWNER-GATE', '', { areas }),
    { ...DEFAULT_VIEW, pr: 'owner-gate' }
  );
  assert.deepEqual(
    parseBoardViewParams('', '#pr=owner-gate', { areas }),
    { ...DEFAULT_VIEW, pr: 'owner-gate' }
  );
  assert.equal(parseBoardViewParams('?pr=open', '#pr=owner-gate', { areas }).pr, 'open');
  assert.equal(parseBoardViewParams('?status=ready', '#status=blocked', { areas }).status, 'ready');
  assert.deepEqual(
    parseBoardViewParams('?status=done&priority=p9&area=secret&pr=merged&sort=random&q=%3Cscript%3E', '', { areas }),
    { ...DEFAULT_VIEW, query: '<script>' }
  );
  assert.equal(parseBoardViewParams('?priority=urgent', '', { areas }).priority, 'all');
  assert.equal(parseBoardViewParams(`?q=${'x'.repeat(500)}`).query.length, 200);
});

test('serializeBoardViewParams omits defaults and round-trips through parse', () => {
  assert.equal(serializeBoardViewParams(DEFAULT_VIEW), '');
  const view = { status: 'needs-review', priority: 'all', area: 'pune', pr: 'all', epic: 'all', query: 'p0 & more', sort: 'updated' };
  const text = serializeBoardViewParams(view);
  assert.equal(text, '?status=needs-review&area=pune&q=p0+%26+more&sort=updated');
  assert.deepEqual(parseBoardViewParams(text, '', { areas: ['pune'] }), view);

  // Backward compatibility when callers omit `pr` and `priority`
  assert.equal(
    serializeBoardViewParams({ status: 'needs-review', area: 'pune', query: 'p0 & more', sort: 'updated' }),
    '?status=needs-review&area=pune&q=p0+%26+more&sort=updated'
  );

  // Round-trip ?priority=p0..p3 (and uppercase canonicalization)
  assert.equal(serializeBoardViewParams({ ...DEFAULT_VIEW, priority: 'p0' }), '?priority=p0');
  assert.equal(serializeBoardViewParams({ ...DEFAULT_VIEW, priority: 'P1' }), '?priority=p1');
  assert.deepEqual(parseBoardViewParams('?priority=p0'), { ...DEFAULT_VIEW, priority: 'p0' });

  // Round-trip ?pr=open and ?pr=owner-gate
  assert.equal(serializeBoardViewParams({ ...DEFAULT_VIEW, pr: 'open' }), '?pr=open');
  assert.deepEqual(parseBoardViewParams('?pr=open'), { ...DEFAULT_VIEW, pr: 'open' });

  const prView = { status: 'needs-review', priority: 'all', area: 'pune', pr: 'owner-gate', epic: 'all', query: 'gate', sort: 'upvotes' };
  const prText = serializeBoardViewParams(prView);
  assert.equal(prText, '?status=needs-review&area=pune&pr=owner-gate&q=gate&sort=upvotes');
  assert.deepEqual(parseBoardViewParams(prText, '', { areas: ['pune'] }), prView);

  const composedView = { status: 'blocked', priority: 'p0', area: 'pune', pr: 'open', epic: 'all', query: 'blocker', sort: 'updated' };
  const composedText = serializeBoardViewParams(composedView);
  assert.equal(composedText, '?status=blocked&priority=p0&area=pune&pr=open&q=blocker&sort=updated');
  assert.deepEqual(parseBoardViewParams(composedText, '', { areas: ['pune'] }), composedView);

  assert.equal(serializeBoardViewParams({ ...DEFAULT_VIEW, priority: 'p9', pr: 'bogus', sort: 'bogus', query: '   ' }), '');
});

test('epic filter keeps the epic and its sub-issues, composes with other filters, and deep-links round-trip', () => {
  const issues = [
    { number: 20, title: 'Epic Pune', status: 'in-progress', priority: 'p1', is_epic: true, parent_issue: null, area_labels: ['pune'] },
    { number: 25, title: 'Calm HUD', status: 'ready', priority: 'p2', parent_issue: 20, area_labels: ['fogsplit'] },
    { number: 35, title: 'Verification', status: 'blocked', priority: 'p2', parent_issue: 20, area_labels: ['testing'] },
    { number: 98, title: 'Dispatcher epic', status: 'in-progress', priority: 'p1', is_epic: true, parent_issue: null, area_labels: ['studio'] },
    { number: 104, title: 'Unrelated', status: 'ready', priority: 'p2', parent_issue: null, area_labels: ['studio'] }
  ];
  const epics = [{ number: 20, state: 'open' }, { number: 98, state: 'open' }, { number: 7, state: 'closed' }];

  assert.deepEqual(filterIssues(issues, { epic: 20 }).map(i => i.number), [20, 25, 35]);
  assert.deepEqual(filterIssues(issues, { epic: '98' }).map(i => i.number), [98]);
  assert.deepEqual(filterIssues(issues, { epic: 20, status: 'blocked' }).map(i => i.number), [35]);
  assert.equal(filterIssues(issues, { epic: 'all' }).length, 5);
  assert.equal(filterIssues(issues, { epic: 'nope' }).length, 5);
  assert.deepEqual(countEpicIssues(issues, epics), { 20: 3, 98: 1 });

  // Checklist-only sub-issues (no native parent link) still belong to the epic; closed ones do not.
  const checklistEpics = [{ number: 98, state: 'open', sub_issues: [{ number: 104, state: 'open', status: 'ready' }, { number: 35, state: 'closed', status: 'done' }] }];
  assert.deepEqual(filterIssues(issues, { epic: 98, epics: checklistEpics }).map(i => i.number), [98, 104]);
  assert.deepEqual(countEpicIssues(issues, checklistEpics), { 98: 2 });

  assert.deepEqual(parseBoardViewParams('?epic=20', '', { epics }), { ...DEFAULT_VIEW, epic: 20 });
  assert.equal(parseBoardViewParams('', '#epic=98', { epics }).epic, 98);
  assert.equal(parseBoardViewParams('?epic=20', '#epic=98', { epics }).epic, 20);
  for (const bad of ['7', '999', '0', '-20', '20abc', '1e3', '%3Cscript%3E', '']) {
    assert.equal(parseBoardViewParams(`?epic=${bad}`, '', { epics }).epic, 'all', `epic=${bad}`);
  }
  assert.equal(parseBoardViewParams('?epic=20').epic, 'all');

  assert.equal(serializeBoardViewParams({ ...DEFAULT_VIEW, epic: 20 }), '?epic=20');
  assert.equal(serializeBoardViewParams({ ...DEFAULT_VIEW, epic: 'bogus' }), '');
  const view = { status: 'blocked', priority: 'p2', area: 'testing', pr: 'open', epic: 20, query: 'verify', sort: 'updated' };
  const text = serializeBoardViewParams(view);
  assert.equal(text, '?status=blocked&priority=p2&area=testing&pr=open&epic=20&q=verify&sort=updated');
  assert.deepEqual(parseBoardViewParams(text, '', { areas: ['testing'], epics }), view);
});

test('overlong search queries clamp consistently across input normalization, filtering, and URL round-trips', async () => {
  assert.equal(MAX_QUERY_LENGTH, 200);
  const matchingPrefix = `pune-deep-link-${'a'.repeat(MAX_QUERY_LENGTH - 'pune-deep-link-'.length)}`;
  assert.equal(matchingPrefix.length, MAX_QUERY_LENGTH);
  const overlongQuery = `${matchingPrefix}-unmatched-suffix`;

  assert.equal(normalizeBoardQuery(overlongQuery), matchingPrefix);
  assert.equal(normalizeBoardQuery(`abc\u0000\u001f\u007fdef`), 'abcdef');

  const issues = [
    { number: 20, title: `Epic ${matchingPrefix}`, status: 'in-progress', area_labels: ['pune'], labels: [], assignees: [] },
    { number: 25, title: 'Other unrelated ticket', status: 'ready', area_labels: ['studio'], labels: [], assignees: [] }
  ];

  const liveMatches = filterIssues(issues, { query: overlongQuery });
  const serialized = serializeBoardViewParams({ ...DEFAULT_VIEW, query: overlongQuery });
  const restored = parseBoardViewParams(serialized);
  const restoredMatches = filterIssues(issues, restored);

  assert.equal(restored.query, matchingPrefix);
  assert.deepEqual(liveMatches.map(i => i.number), [20]);
  assert.deepEqual(restoredMatches.map(i => i.number), liveMatches.map(i => i.number));

  const html = await readFile(new URL('../studio/boards/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="board-search"[^>]*maxlength="200"/);

  // Surrogate-pair boundary: 199 ASCII chars + 👍 (UTF-16 length 201) must drop the split high surrogate instead of turning into U+FFFD.
  const emojiPrefix = 'a'.repeat(MAX_QUERY_LENGTH - 1);
  const emojiBoundaryQuery = `${emojiPrefix}👍`;
  assert.equal(normalizeBoardQuery(emojiBoundaryQuery), emojiPrefix);
  assert.equal(normalizeBoardQuery(`${'a'.repeat(MAX_QUERY_LENGTH - 2)}👍`), `${'a'.repeat(MAX_QUERY_LENGTH - 2)}👍`);

  const emojiIssues = [
    { number: 30, title: emojiBoundaryQuery, status: 'ready', area_labels: ['pune'], labels: [], assignees: [] }
  ];
  const emojiSerialized = serializeBoardViewParams({ ...DEFAULT_VIEW, query: emojiBoundaryQuery });
  const emojiParsed = parseBoardViewParams(`?q=${encodeURIComponent(emojiBoundaryQuery)}`);
  const emojiRoundTripped = parseBoardViewParams(emojiSerialized);

  assert.equal(emojiParsed.query, emojiPrefix);
  assert.equal(emojiRoundTripped.query, emojiPrefix);
  assert.ok(!emojiRoundTripped.query.includes('\uFFFD'));
  assert.ok(!emojiSerialized.includes('%EF%BF%BD'));
  assert.deepEqual(
    filterIssues(emojiIssues, { query: emojiBoundaryQuery }).map(i => i.number),
    filterIssues(emojiIssues, emojiRoundTripped).map(i => i.number)
  );
  assert.deepEqual(filterIssues(emojiIssues, emojiRoundTripped).map(i => i.number), [30]);
});

test('sortIssues orders by priority, upvotes, and recency with stable tie-breaks', () => {
  const issues = [
    { number: 5, priority: 'p2', upvotes: 9, updated_at: '2026-12-17T10:00:00Z' },
    { number: 3, priority: null, upvotes: 1, updated_at: 'not-a-date' },
    { number: 4, priority: 'p0', upvotes: 0, updated_at: '2026-12-16T10:00:00Z' },
    { number: 2, priority: 'P1', upvotes: 9, updated_at: '2026-12-18T10:00:00Z' },
    { number: 1, priority: 'p1', upvotes: 9, updated_at: '2026-12-18T10:00:00Z' }
  ];
  const nums = list => list.map(i => i.number);
  assert.deepEqual(nums(sortIssues(issues, 'priority')), [4, 1, 2, 5, 3]);
  assert.deepEqual(nums(sortIssues(issues, 'upvotes')), [1, 2, 5, 3, 4]);
  assert.deepEqual(nums(sortIssues(issues, 'updated')), [1, 2, 5, 4, 3]);
  assert.deepEqual(nums(sortIssues(issues, 'unknown')), [4, 1, 2, 5, 3]);
  assert.deepEqual(nums(issues), [5, 3, 4, 2, 1], 'input is not mutated');
  assert.deepEqual(sortIssues(null), []);
});

const REPO_BASE = 'https://github.com/Nishad94/Nishad94.github.io';

test('linked PR enrichment matches closing/reference keywords, sanitizes URLs, and flags draft/uber-feature PRs', () => {
  assert.deepEqual(
    extractReferencedIssueNumbers(
      `Fixes #79, closes #12 and relates to #5.\nRefs ${REPO_BASE}/issues/40\nSee ${REPO_BASE}/issues/41 and see #13\n&#39; a#7 x/#8\n\`\`\`\nFixes #99\n\`\`\``
    ),
    [5, 12, 40, 79]
  );

  assert.equal(normalizePullRequest({ number: 3, html_url: 'javascript:alert(1)' }), null);
  assert.equal(normalizePullRequest({ number: 3, html_url: 'https://evil.example/Nishad94/Nishad94.github.io/pull/3' }), null);
  assert.equal(normalizePullRequest({ number: 3, html_url: `${REPO_BASE}/issues/3` }), null);
  assert.equal(normalizePullRequest({ number: 3, html_url: `${REPO_BASE}/pull/4` }), null);
  assert.equal(normalizePullRequest({ number: 3, state: 'closed', html_url: `${REPO_BASE}/pull/3` }), null);

  const pulls = [
    { number: 80, html_url: `${REPO_BASE}/pull/80`, title: 'Board PR badges', body: 'Closes #79', draft: true, labels: [{ name: 'uber-feature' }] },
    { number: 81, html_url: `${REPO_BASE}/pull/81`, title: 'Follow-up for #79 and #20', body: 'Resolves #80', draft: false, labels: [] },
    { number: 82, html_url: 'https://evil.example/pull/82', title: 'Fixes #79', body: '' }
  ];
  const byIssue = buildLinkedPrsByIssue(pulls);
  assert.deepEqual(byIssue.get(79), [
    { number: 80, url: `${REPO_BASE}/pull/80`, title: 'Board PR badges', is_draft: true, is_uber_feature: true },
    { number: 81, url: `${REPO_BASE}/pull/81`, title: 'Follow-up for #79 and #20', is_draft: false, is_uber_feature: false }
  ]);
  assert.equal(byIssue.get(80)?.[0].number, 81);

  const snap = buildBoardsSnapshot({
    issues: [
      { number: 79, title: 'Studio PR badges', state: 'open', labels: [{ name: 'status:in-progress' }] },
      { number: 20, title: 'Epic', state: 'open', labels: [{ name: 'epic' }] },
      { number: 33, title: 'Unlinked', state: 'open', labels: [] }
    ],
    pullRequests: pulls
  });
  assert.deepEqual(snap.issues.find(i => i.number === 79).linked_prs.map(pr => pr.number), [80, 81]);
  assert.deepEqual(snap.epics.find(e => e.number === 20).linked_prs.map(pr => pr.number), [81]);
  assert.deepEqual(snap.issues.find(i => i.number === 33).linked_prs, []);
  assert.deepEqual(buildBoardsSnapshot({ issues: [{ number: 1, title: 'x', state: 'open' }] }).issues[0].linked_prs, []);
});

test('PR-to-issue linking accepts explicit closing/relation syntax and titles while ignoring incidental prose #N mentions (#86)', () => {
  // Closing keywords, multi-issue lists, optional colons, repo-qualified refs, and full repo issue URLs.
  assert.deepEqual(
    extractReferencedIssueNumbers([
      'Close #1, closes: #2, closed #3',
      'Fix #4, fixes #5, #6, and #7',
      'Fixed (#8), resolve #9 & #10, resolves issue #11, resolved: Nishad94/Nishad94.github.io#12',
      `Closes ${REPO_BASE}/issues/13#issuecomment-42 and [#14](${REPO_BASE}/issues/14)`,
      `[Fixes #15](${REPO_BASE}/issues/15)`
    ].join('\n')),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
  );

  // Tracking and relation phrases (including Markdown emphasis and space-separated Refs lists).
  assert.deepEqual(
    extractReferencedIssueNumbers([
      'Relates to #21 and #22',
      'Related to: #23',
      '**Related epic:** #24',
      'Related issue: #25, #26',
      'Refs #27 #28',
      'References: #29',
      'Addresses #30',
      'Part of #31',
      'Part of epic #32',
      'Implements #33',
      'Tracks #34',
      `Requested in ${REPO_BASE}/issues/35`
    ].join('\n')),
    [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35]
  );

  // Incidental prose, negations, code spans, strikethrough, HTML comments, PR refs, and cross-repo links must NOT link.
  assert.deepEqual(
    extractReferencedIssueNumbers([
      'Leaves terrain shaders untouched (scoped cleanly away from parallel #78).',
      'Unlike #55, this is a follow-up from #66; see #12 and unrelated failure tracked in #46.',
      'Fixes the 11 concrete defects from the post-merge Copilot Code Review of #66.',
      'Fixes PR #65 review comments.',
      'Does not close #20. Also does not fix #78 and is not related to #55.',
      'Inline code `Fixes #91` and Fixes `#92`, plus ~~Fixes #93~~ and <!-- Fixes #94 -->.',
      `See ${REPO_BASE}/issues/95 or Fixes [#96](https://github.com/other/repo/issues/96) or Fixes [#97](${REPO_BASE}/pull/97).`,
      'Fixes other/repo#98.',
      '| Fixes #74 | #99 |'
    ].join('\n')),
    [74]
  );

  // PR title mode extracts explicit title refs while rejecting PR #N, negated mentions, inline code, and cross-repo prefixes.
  assert.deepEqual(
    extractReferencedIssueNumbers('feat(fogsplit): fix `#78` review findings from PR #65 (not #99) (#77)', undefined, { allowBareRefs: true }),
    [77]
  );
  assert.deepEqual(
    extractReferencedIssueNumbers('Fix other-Nishad94/Nishad94.github.io#77 and Nishad94/Nishad94.github.io#86', undefined, { allowBareRefs: true }),
    [86]
  );

  // Exact open-PR regression matrix from Issue #86.
  const openPulls = [
    {
      number: 63,
      html_url: `${REPO_BASE}/pull/63`,
      title: 'Add uber-feature owner-only merge gate and Chronicle daily AI-harness skill',
      body: 'Implements the policy requested in #61 ("Chronicle daily dev sessions").\n\nRelates to #61',
      labels: [{ name: 'uber-feature' }]
    },
    {
      number: 76,
      html_url: `${REPO_BASE}/pull/76`,
      title: 'feat(fogsplit): free-roam world, oddities, 3D interiors, Pune visuals & #74 review fixes',
      body: 'Closes #74. Fixes the 11 concrete defects from the post-merge Copilot Code Review of #66, consolidated in #74. Related epic: #20 (stays open).',
      labels: []
    },
    {
      number: 83,
      html_url: `${REPO_BASE}/pull/83`,
      title: 'feat(fogsplit): device-tier & zoom-adaptive scale/LOD engine for Pune and shared cities (#77)',
      body: 'Fixes #77\n\n- Leaves terrain/ground/foliage shaders untouched (scoped cleanly away from parallel #78).\n\nThis PR addresses an `uber-feature` issue (#77).',
      labels: [{ name: 'uber-feature' }]
    },
    {
      number: 84,
      html_url: `${REPO_BASE}/pull/84`,
      title: 'feat(fogsplit): zoom-adaptive grass/foliage detail and base resize anti-aliasing (#78)',
      body: '## Summary\nFixes #78\n\nAdds reusable surface detail.',
      labels: []
    }
  ];

  const linked = buildLinkedPrsByIssue(openPulls);
  assert.deepEqual(linked.get(61)?.map(p => p.number), [63]);
  assert.deepEqual(linked.get(74)?.map(p => p.number), [76]);
  assert.deepEqual(linked.get(20)?.map(p => p.number), [76]);
  assert.equal(linked.get(66), undefined);
  assert.deepEqual(linked.get(77)?.map(p => p.number), [83]);
  assert.deepEqual(linked.get(78)?.map(p => p.number), [84]);
  assert.equal(linked.get(78)?.some(p => p.is_uber_feature), false);
});

test('PR-to-issue linking handles HTML anchors, CommonMark softbreaks, parenthesized lists, and foreign-repo refs in lists', () => {
  // 1. HTML <a> anchors enforce the same same-repo issue validation as Markdown links.
  assert.deepEqual(
    extractReferencedIssueNumbers([
      'Fixes <a href="https://github.com/other/repo/issues/96">#96</a>',
      `Fixes <a href="${REPO_BASE}/pull/97">#97</a>`,
      'Fixes <a href="https://evil.example/issues/98">#98</a>',
      `Fixes <a data-href="${REPO_BASE}/issues/99">#99</a>`,
      'Fixes <a href="https://github.com/other/repo/issues/95"><b>#95</b></a>',
      `Closes <a href="${REPO_BASE}/issues/78">#78</a>`,
      `<a href='${REPO_BASE}/issues/79'>Fixes #79</a>`,
      `Relates to <a target="_blank" href="${REPO_BASE}/issues/80">spoofed #11</a>`
    ].join('\n\n')),
    [78, 79, 80]
  );

  // 2. CommonMark softbreaks normalize to spaces while hardbreaks, <br>, and block boundaries stay isolated.
  assert.deepEqual(extractReferencedIssueNumbers('Fixes\n#77'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('Refs #74,\n#20'), [20, 74]);
  assert.deepEqual(extractReferencedIssueNumbers('Relates\nto\n#61'), [61]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes #74  \n#78 is untouched'), [74]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes #74\\\n#78 is untouched'), [74]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes #74<br>#78 is untouched'), [74]);
  assert.deepEqual(extractReferencedIssueNumbers('### Fixes\n#78 is untouched'), []);
  assert.deepEqual(extractReferencedIssueNumbers('| Col A | Col B |\n|---|---|\n| Fixes #74 | #78 |'), [74]);

  // 3. Parenthesized multi-issue lists link every same-repo ref while rejecting non-list prose inside parens.
  assert.deepEqual(extractReferencedIssueNumbers('Fixes (#20, #21)'), [20, 21]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes (#20, #21, and #22)'), [20, 21, 22]);
  assert.deepEqual(extractReferencedIssueNumbers('Related epic: (#20,\n#21)'), [20, 21]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes (#78 is separate)'), []);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes (#20, unlike #78)'), []);
  assert.deepEqual(extractReferencedIssueNumbers('Does not close (#20, #21)'), []);

  // 4. Foreign-repository refs in lists are consumed and skipped without dropping subsequent same-repo refs.
  assert.deepEqual(extractReferencedIssueNumbers('Refs #74, other/repo#66, #20'), [20, 74]);
  assert.deepEqual(extractReferencedIssueNumbers('Refs other/repo#66, #20'), [20]);
  assert.deepEqual(
    extractReferencedIssueNumbers(`Refs https://github.com/other/repo/issues/66 and ${REPO_BASE}/issues/20`),
    [20]
  );
  assert.deepEqual(
    extractReferencedIssueNumbers('Refs #74, <a href="https://github.com/other/repo/issues/66">#66</a>, #20'),
    [20, 74]
  );
  assert.deepEqual(
    extractReferencedIssueNumbers('Refs (#74, [#66](https://github.com/other/repo/issues/66), #20)'),
    [20, 74]
  );
});

test('PR-to-issue linking handles uppercase conjunctions, compound negations, inline HTML comments, and block HTML prose', () => {
  // 1. Case-insensitive conjunctions in issue reference lists (including Oxford commas and negated lists).
  assert.deepEqual(extractReferencedIssueNumbers('FIXES #20 AND #21'), [20, 21]);
  assert.deepEqual(extractReferencedIssueNumbers('FIXES #20, #21, AND #22'), [20, 21, 22]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes (#20, #21, And #22)'), [20, 21, 22]);
  assert.deepEqual(extractReferencedIssueNumbers('Does not close #20 AND #21'), []);
  assert.deepEqual(extractReferencedIssueNumbers('Does not close #20 AND #21', undefined, { allowBareRefs: true }), []);

  // 2. Compound negation ("no longer", "not yet") suppresses linking in bodies and PR titles.
  assert.deepEqual(extractReferencedIssueNumbers('No longer fixes #78'), []);
  assert.deepEqual(extractReferencedIssueNumbers('This PR no longer closes #20 and no longer relates to #21.'), []);
  assert.deepEqual(extractReferencedIssueNumbers('**No longer** fixes #20, #21, AND #22'), []);
  assert.deepEqual(extractReferencedIssueNumbers('No\nlonger\nfixes #78'), []);
  assert.deepEqual(extractReferencedIssueNumbers('Does not yet fix #78'), []);
  assert.deepEqual(extractReferencedIssueNumbers('No longer fixes #78', undefined, { allowBareRefs: true }), []);
  assert.deepEqual(extractReferencedIssueNumbers('No longer fixes #78 (#77)', undefined, { allowBareRefs: true }), [77]);

  // 3. Invisible HTML comments are skipped without breaking linking or negation.
  assert.deepEqual(extractReferencedIssueNumbers('Fixes <!-- note --> #77'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes <!--\nnote\n--> #77'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes <!-- Fixes #94 --> #77'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes #20 <!-- note --> AND #21'), [20, 21]);
  assert.deepEqual(extractReferencedIssueNumbers('Does not <!-- note --> close #20'), []);
  assert.deepEqual(extractReferencedIssueNumbers('Does not <!-- note --> close #20', undefined, { allowBareRefs: true }), []);
  assert.deepEqual(extractReferencedIssueNumbers('No <!-- note --> longer fixes #78'), []);
  assert.deepEqual(extractReferencedIssueNumbers('<!-- Fixes #94 -->'), []);
  assert.deepEqual(extractReferencedIssueNumbers('Fixes <!-- #94 -->'), []);

  // 4. Visible prose inside block HTML links normally while comments, code, strikethrough, hidden tags, and foreign links stay excluded.
  assert.deepEqual(extractReferencedIssueNumbers('<div>Fixes #77</div>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<div>\nFixes #77\n</div>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<!-- banner --><div>Fixes #77</div>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<details><summary>Linked</summary>\nFIXES #20 AND #21\n</details>'), [20, 21]);
  assert.deepEqual(extractReferencedIssueNumbers('<div>Fixes <!-- note --> #77</div>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<div>Does not <!-- note --> close #20</div>'), []);
  assert.deepEqual(extractReferencedIssueNumbers('<div>No longer fixes #78</div>'), []);
  assert.deepEqual(extractReferencedIssueNumbers('<div>Fixes #77 &amp; #78</div>'), [77, 78]);
  assert.deepEqual(extractReferencedIssueNumbers('<div>Doesn&#39;t fix #78</div>'), []);
  assert.deepEqual(extractReferencedIssueNumbers('<p>Fixes <code>#99</code> and <del>Fixes #98</del> and Fixes #77</p>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<pre>Fixes #99</pre>'), []);
  assert.deepEqual(extractReferencedIssueNumbers('<pre><code>Fixes #99</code></pre> Fixes #77'), [77]);
  assert.deepEqual(
    extractReferencedIssueNumbers('<script>Fixes #99</script>\n<style>/* Fixes #98 */</style>\n<textarea>Fixes #97</textarea>'),
    []
  );
  // Raw-text suppressed elements resume scanning immediately after their closing tag.
  assert.deepEqual(extractReferencedIssueNumbers('<div><textarea>example</textarea>Fixes #77</div>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<div><script>Fixes #99</script>Fixes #77</div>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<div><style>/* Fixes #99 */</style>Fixes #77</div>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<div hidden>Fixes #99</div>'), []);
  assert.deepEqual(extractReferencedIssueNumbers('<div title="a > b" data-note="Fixes #99">Fixes #77</div>'), [77]);
  assert.deepEqual(extractReferencedIssueNumbers('<div>Fixes #74<br>#78 is untouched</div>'), [74]);
  assert.deepEqual(extractReferencedIssueNumbers('<table><tr><td>Fixes #74</td><td>#78</td></tr></table>'), [74]);
  assert.deepEqual(extractReferencedIssueNumbers('<div>Fixes #74</div>\n#78 is untouched'), [74]);
  assert.deepEqual(
    extractReferencedIssueNumbers(
      `<div>Fixes <a href="${REPO_BASE}/issues/77">#77</a>, <a href="https://github.com/other/repo/issues/96">#96</a>, <a href="${REPO_BASE}/pull/97">#97</a></div>`
    ),
    [77]
  );
  assert.deepEqual(
    extractReferencedIssueNumbers(`<div><a href="${REPO_BASE}/issues/79"><b>Fixes #79</b></a></div>`),
    [79]
  );
  // Multi-block HTML anchors spanning blank lines preserve their destination filter until </a>.
  assert.deepEqual(
    extractReferencedIssueNumbers('<a href="https://github.com/other/repo/issues/96">\n\nFixes #96\n\n</a>'),
    []
  );
  assert.deepEqual(
    extractReferencedIssueNumbers(`<a href="${REPO_BASE}/pull/97">\n\nFixes #97\n\n</a>`),
    []
  );
  assert.deepEqual(
    extractReferencedIssueNumbers(`<a href="${REPO_BASE}/issues/77">\n\nFixes #77\n\n</a>`),
    [77]
  );
  assert.deepEqual(
    extractReferencedIssueNumbers(`<a href="${REPO_BASE}/issues/80">\n\nFixes #11\n\n</a>`),
    [80]
  );
  assert.deepEqual(
    extractReferencedIssueNumbers('<a href="https://github.com/other/repo/issues/96">\n\nFixes #96 </a> Fixes #77'),
    [77]
  );
  assert.deepEqual(
    extractReferencedIssueNumbers('Intro <a href="https://github.com/other/repo/issues/96">\n\nFixes #96\n\n</a>'),
    []
  );
  assert.deepEqual(
    extractReferencedIssueNumbers('<div>\n<a href="https://github.com/other/repo/issues/96">\n\nFixes #96\n\n</div>\n\nFixes #77'),
    [77]
  );
  assert.deepEqual(extractReferencedIssueNumbers('<del>\n\nFixes #99\n\n</del>\n\nFixes #77'), [77]);
});

test('linked PR fetch failure falls back to empty linked_prs without breaking the snapshot', async () => {
  const execImpl = async (_cmd, args) => {
    const route = args.at(-1);
    if (route.includes('/pulls')) throw new Error('rate limited');
    const payload = route.includes('/issues/comments')
      ? []
      : [{ id: 79, number: 79, title: 'Studio PR badges', state: 'open', labels: [{ name: 'status:ready' }] }];
    return { stdout: ['HTTP/2.0 200 OK', '', JSON.stringify(payload)].join('\r\n') };
  };
  const snap = await fetchBoardsSnapshot({ env: {}, fetchImpl: null, execImpl, now: () => '2026-12-18T03:00:00Z' });
  assert.equal(snap.source, 'gh-cli');
  assert.equal(snap.summary.open_total, 1);
  assert.deepEqual(snap.issues[0].linked_prs, []);

  const withPulls = await fetchBoardsSnapshot({
    env: {},
    fetchImpl: null,
    execImpl: async (cmd, args) => {
      if (args.at(-1).includes('/pulls')) {
        const pulls = [{ id: 900, number: 80, html_url: `${REPO_BASE}/pull/80`, title: 'Closes #79', body: '', draft: false, labels: [] }];
        return { stdout: ['HTTP/2.0 200 OK', '', JSON.stringify(pulls)].join('\r\n') };
      }
      return execImpl(cmd, args);
    },
    now: () => '2026-12-18T03:00:00Z'
  });
  assert.deepEqual(withPulls.issues[0].linked_prs.map(pr => pr.number), [80]);
});

test('client PR pills only accept same-repo pull URLs and PR numbers are searchable', () => {
  const safe = safeLinkedPrs([
    { number: 76, url: `${REPO_BASE}/pull/76`, title: 'Ok', is_draft: true, is_uber_feature: 'yes' },
    { number: 76, url: `${REPO_BASE}/pull/76`, title: 'dup' },
    { number: 5, url: 'javascript:alert(1)' },
    { number: 6, url: `${REPO_BASE}/issues/6` },
    { number: 7, url: `${REPO_BASE}/pull/8` },
    { number: -1, url: `${REPO_BASE}/pull/-1` },
    null
  ]);
  assert.deepEqual(safe, [{ number: 76, url: `${REPO_BASE}/pull/76`, title: 'Ok', is_draft: true, is_uber_feature: false }]);

  const issues = [
    { number: 34, title: 'Boards', status: 'needs-review', linked_prs: [{ number: 76 }] },
    { number: 35, title: 'Other', status: 'ready', linked_prs: [] }
  ];
  assert.deepEqual(filterIssues(issues, { query: 'PR #76' }).map(i => i.number), [34]);
  assert.deepEqual(filterIssues(issues, { query: '#76' }).map(i => i.number), [34]);
  assert.deepEqual(filterIssues(issues, { query: 'Other' }).map(i => i.number), [35]);
});

test('filterIssues and countLinkedPrIssues support pr=open and pr=owner-gate while ignoring malformed/unsafe linked_prs', () => {
  const issues = [
    {
      number: 61,
      title: 'Pune epic slice',
      status: 'needs-review',
      area_labels: ['pune'],
      linked_prs: [
        { number: 63, url: `${REPO_BASE}/pull/63`, title: 'Uber feature PR', is_draft: false, is_uber_feature: true },
        { number: 63, url: `${REPO_BASE}/pull/63`, title: 'Duplicate ignored', is_draft: false, is_uber_feature: true }
      ]
    },
    {
      number: 79,
      title: 'Standard linked PR',
      status: 'in-progress',
      area_labels: ['studio'],
      linked_prs: [
        { number: 80, url: `${REPO_BASE}/pull/80`, title: 'Regular PR', is_draft: true, is_uber_feature: 'yes' }
      ]
    },
    {
      number: 82,
      title: 'Only unsafe linked PRs',
      status: 'ready',
      area_labels: ['studio'],
      linked_prs: [
        { number: 5, url: 'javascript:alert(1)', is_uber_feature: true },
        { number: 6, url: 'https://evil.example/Nishad94/Nishad94.github.io/pull/6', is_uber_feature: true },
        { number: 7, url: `${REPO_BASE}/issues/7`, is_uber_feature: true },
        { number: 8, url: `${REPO_BASE}/pull/9`, is_uber_feature: true },
        { number: 10, is_uber_feature: true },
        null
      ]
    },
    {
      number: 85,
      title: 'No linked PRs',
      status: 'blocked',
      area_labels: ['testing'],
      linked_prs: []
    }
  ];

  assert.deepEqual(countLinkedPrIssues(issues), { open: 2, ownerGate: 1 });
  assert.deepEqual(countLinkedPrIssues(issues, 'OtherOwner/OtherRepo'), { open: 0, ownerGate: 0 });
  assert.deepEqual(countLinkedPrIssues(null), { open: 0, ownerGate: 0 });

  assert.deepEqual(filterIssues(issues, { pr: 'all' }).map(i => i.number), [61, 79, 82, 85]);
  assert.deepEqual(filterIssues(issues, { pr: 'unknown' }).map(i => i.number), [61, 79, 82, 85]);
  assert.deepEqual(filterIssues(issues, { pr: 'open' }).map(i => i.number), [61, 79]);
  assert.deepEqual(filterIssues(issues, { pr: 'OWNER-GATE' }).map(i => i.number), [61]);
  assert.deepEqual(filterIssues(issues, { pr: 'open', area: 'studio' }).map(i => i.number), [79]);
  assert.deepEqual(filterIssues(issues, { pr: 'owner-gate', status: 'needs-review' }).map(i => i.number), [61]);
  assert.deepEqual(filterIssues(issues, { pr: 'open', repo: 'OtherOwner/OtherRepo' }).map(i => i.number), []);
});

test('countPriorityIssues and filterIssues({ priority }) handle case-insensitivity, invalid values, and composed filters', () => {
  assert.deepEqual(PRIORITY_FILTER_OPTIONS.map(opt => opt.id), ['all', 'p0', 'p1', 'p2', 'p3']);

  const issues = [
    {
      number: 10,
      title: 'Critical gateway outage',
      status: 'blocked',
      priority: 'P0',
      area_labels: ['studio', 'ops-tracking'],
      linked_prs: [{ number: 90, url: `${REPO_BASE}/pull/90`, title: 'Hotfix', is_draft: false, is_uber_feature: true }]
    },
    {
      number: 20,
      title: 'Milestone board filter',
      status: 'in-progress',
      priority: ' p1 ',
      area_labels: ['studio'],
      linked_prs: [{ number: 91, url: `${REPO_BASE}/pull/91`, title: 'Feature', is_draft: false, is_uber_feature: false }]
    },
    {
      number: 21,
      title: 'Second P1 item',
      status: 'ready',
      priority: 'p1',
      area_labels: ['pune'],
      linked_prs: []
    },
    {
      number: 30,
      title: 'Standard backlog polish',
      status: 'ready',
      priority: 'p2',
      area_labels: ['pune'],
      linked_prs: []
    },
    {
      number: 40,
      title: 'Low priority cleanup',
      status: 'needs-review',
      priority: 'P3',
      area_labels: ['testing'],
      linked_prs: []
    },
    {
      number: 50,
      title: 'Unprioritized item',
      status: 'untriaged',
      priority: null,
      area_labels: ['studio'],
      linked_prs: []
    },
    {
      number: 51,
      title: 'Invalid priority label',
      status: 'untriaged',
      priority: 'p9',
      area_labels: ['studio'],
      linked_prs: []
    },
    null
  ];

  assert.deepEqual(countPriorityIssues(issues), { p0: 1, p1: 2, p2: 1, p3: 1 });
  assert.deepEqual(countPriorityIssues([]), { p0: 0, p1: 0, p2: 0, p3: 0 });
  assert.deepEqual(countPriorityIssues(null), { p0: 0, p1: 0, p2: 0, p3: 0 });

  assert.deepEqual(filterIssues(issues, { priority: 'all' }).map(i => i.number), [10, 20, 21, 30, 40, 50, 51]);
  assert.deepEqual(filterIssues(issues, { priority: 'bogus' }).map(i => i.number), [10, 20, 21, 30, 40, 50, 51]);
  assert.deepEqual(filterIssues(issues, { priority: 'p4' }).map(i => i.number), [10, 20, 21, 30, 40, 50, 51]);
  assert.deepEqual(filterIssues(issues, { priority: 'p0' }).map(i => i.number), [10]);
  assert.deepEqual(filterIssues(issues, { priority: 'P1' }).map(i => i.number), [20, 21]);
  assert.deepEqual(filterIssues(issues, { priority: ' p2 ' }).map(i => i.number), [30]);
  assert.deepEqual(filterIssues(issues, { priority: 'p3' }).map(i => i.number), [40]);

  // Composed filtering with status, area, pr, and search query
  assert.deepEqual(filterIssues(issues, { priority: 'p1', area: 'studio' }).map(i => i.number), [20]);
  assert.deepEqual(filterIssues(issues, { priority: 'p1', status: 'ready' }).map(i => i.number), [21]);
  assert.deepEqual(filterIssues(issues, { priority: 'p0', pr: 'owner-gate', status: 'blocked' }).map(i => i.number), [10]);
  assert.deepEqual(filterIssues(issues, { priority: 'p1', pr: 'open', epic: 'all', query: 'milestone' }).map(i => i.number), [20]);
  assert.deepEqual(filterIssues(issues, { priority: 'p0', area: 'pune' }).map(i => i.number), []);
});
