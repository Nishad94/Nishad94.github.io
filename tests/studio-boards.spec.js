import { test, expect } from '@playwright/test';

const SYNTHETIC_SNAPSHOT = {
  schema: 'nishad.studio-boards.v1',
  repo: 'Nishad94/Nishad94.github.io',
  issues_url: 'https://github.com/Nishad94/Nishad94.github.io/issues',
  source: 'github-api',
  notice: null,
  generated_at: '2026-12-18T00:00:00.000Z',
  summary: {
    open_total: 5,
    epics: 1,
    total_upvotes: 11,
    by_status: {
      'in-progress': 1,
      ready: 1,
      'needs-review': 1,
      blocked: 1,
      untriaged: 1
    }
  },
  epics: [
    {
      number: 20,
      title: 'Epic: Pune world for FOGSPLIT',
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20',
      state: 'open',
      status: 'in-progress',
      priority: 'p1',
      is_epic: true,
      parent_issue: null,
      upvotes: 7,
      comments_count: 2,
      labels: [
        { name: 'epic', color: '5319e7' },
        { name: 'pune', color: 'fbca04' },
        { name: 'status:in-progress', color: '1d76db' }
      ],
      area_labels: ['epic', 'pune'],
      assignees: ['Nishad94'],
      eta: 'First evidence-backed range after #21/#22 bake verification',
      progress: { completed: 4, total: 16, percent: 25, source: 'github-sub-issues' },
      breakdown: { done: 4, 'in-progress': 7, ready: 1, 'needs-review': 1, blocked: 3, untriaged: 0 },
      sub_issues: [
        { number: 21, title: 'Data feasibility', state: 'closed', status: 'done', url: 'https://github.com/Nishad94/Nishad94.github.io/issues/21' },
        { number: 34, title: '/studio/boards read-only view', state: 'open', status: 'in-progress', url: 'https://github.com/Nishad94/Nishad94.github.io/issues/34' }
      ],
      latest_update: {
        kind: 'comment',
        summary: 'Status Update #2 — 4 of 16 closed and parallel agents active.',
        author: 'Nishad94',
        updated_at: '2026-12-17T22:42:54.000Z',
        url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20#issuecomment-2'
      },
      created_at: '2026-12-17T21:37:23.000Z',
      updated_at: '2026-12-17T22:42:54.000Z'
    }
  ],
  issues: [
    {
      number: 20,
      title: 'Epic: Pune world for FOGSPLIT',
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20',
      state: 'open',
      status: 'in-progress',
      priority: 'p1',
      is_epic: true,
      parent_issue: null,
      upvotes: 7,
      comments_count: 2,
      labels: [
        { name: 'epic', color: '5319e7' },
        { name: 'pune', color: 'fbca04' },
        { name: 'status:in-progress', color: '1d76db' }
      ],
      area_labels: ['epic', 'pune'],
      assignees: ['Nishad94'],
      eta: 'First evidence-backed range after #21/#22 bake verification',
      progress: { completed: 4, total: 16, percent: 25, source: 'github-sub-issues' },
      latest_update: {
        kind: 'comment',
        summary: 'Status Update #2 — 4 of 16 closed and parallel agents active.',
        author: 'Nishad94',
        updated_at: '2026-12-17T22:42:54.000Z',
        url: 'https://github.com/Nishad94/Nishad94.github.io/issues/20#issuecomment-2'
      },
      created_at: '2026-12-17T21:37:23.000Z',
      updated_at: '2026-12-17T22:42:54.000Z'
    },
    {
      number: 25,
      title: 'Pune 5: Calm HUD',
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/25',
      state: 'open',
      status: 'ready',
      priority: 'p2',
      is_epic: false,
      parent_issue: 20,
      upvotes: 2,
      comments_count: 1,
      labels: [
        { name: 'pune', color: 'fbca04' },
        { name: 'fogsplit', color: '0e8a16' },
        { name: 'status:ready', color: '0e8a16' }
      ],
      area_labels: ['pune', 'fogsplit'],
      assignees: ['Nishad94'],
      eta: null,
      progress: null,
      latest_update: {
        kind: 'comment',
        summary: 'Ready once scene hooks land.',
        author: 'Nishad94',
        updated_at: '2026-12-17T22:43:40.000Z',
        url: 'https://github.com/Nishad94/Nishad94.github.io/issues/25#issuecomment-1'
      },
      created_at: '2026-12-17T21:38:00.000Z',
      updated_at: '2026-12-17T22:43:40.000Z'
    },
    {
      number: 34,
      title: 'Pune 14: /studio/boards read-only view',
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/34',
      state: 'open',
      status: 'needs-review',
      priority: 'p1',
      is_epic: false,
      parent_issue: 20,
      upvotes: 2,
      comments_count: 1,
      labels: [
        { name: 'studio', color: '006b75' },
        { name: 'pune', color: 'fbca04' },
        { name: 'status:needs-review', color: 'fbca04' }
      ],
      area_labels: ['studio', 'pune'],
      assignees: ['Nishad94'],
      eta: 'Ready for review today',
      progress: null,
      latest_update: {
        kind: 'comment',
        summary: 'PR opened with tests passing.',
        author: 'Nishad94',
        updated_at: '2026-12-17T22:45:00.000Z',
        url: 'https://github.com/Nishad94/Nishad94.github.io/issues/34#issuecomment-1'
      },
      created_at: '2026-12-17T21:38:20.000Z',
      updated_at: '2026-12-17T22:45:00.000Z'
    },
    {
      number: 35,
      title: 'Pune 15: Verification (desktop + mobile)',
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/35',
      state: 'open',
      status: 'blocked',
      priority: 'p2',
      is_epic: false,
      parent_issue: 20,
      upvotes: 0,
      comments_count: 1,
      labels: [
        { name: 'testing', color: 'bfd4f2' },
        { name: 'status:blocked', color: 'd93f0b' }
      ],
      area_labels: ['testing'],
      assignees: ['Nishad94'],
      eta: null,
      progress: null,
      latest_update: {
        kind: 'comment',
        summary: 'Blocked by #21-#34 completing.',
        author: 'Nishad94',
        updated_at: '2026-12-17T22:43:57.000Z',
        url: 'https://github.com/Nishad94/Nishad94.github.io/issues/35#issuecomment-1'
      },
      created_at: '2026-12-17T21:38:25.000Z',
      updated_at: '2026-12-17T22:43:57.000Z'
    },
    {
      number: 99,
      title: '<img src=x onerror="window.__xss=1"> Synthetic untriaged check',
      url: 'javascript:alert(1)',
      state: 'open',
      status: 'untriaged',
      priority: null,
      is_epic: false,
      parent_issue: null,
      upvotes: 0,
      comments_count: 0,
      labels: [{ name: 'studio', color: '006b75' }],
      area_labels: ['studio'],
      assignees: [],
      eta: null,
      progress: null,
      latest_update: {
        kind: 'issue',
        summary: '<script>window.__xss=2</script> Plain text only',
        author: 'Nishad94',
        updated_at: '2026-12-17T22:46:00.000Z',
        url: 'javascript:alert(2)'
      },
      created_at: '2026-12-17T22:46:00.000Z',
      updated_at: '2026-12-17T22:46:00.000Z'
    }
  ],
  areas: ['epic', 'fogsplit', 'pune', 'studio', 'testing']
};

const UNAVAILABLE_SNAPSHOT = {
  schema: 'nishad.studio-boards.v1',
  repo: 'Nishad94/Nishad94.github.io',
  issues_url: 'https://github.com/Nishad94/Nishad94.github.io/issues',
  source: 'unavailable',
  notice: 'Public GitHub issue snapshot unavailable during build (offline mode enabled). View live issues directly on GitHub.',
  generated_at: '2026-12-18T00:00:00.000Z',
  summary: {
    open_total: 0,
    epics: 0,
    total_upvotes: 0,
    by_status: {
      'in-progress': 0,
      ready: 0,
      'needs-review': 0,
      blocked: 0,
      untriaged: 0
    }
  },
  epics: [],
  issues: [],
  areas: []
};

test('renders /studio/boards/ cleanly from synthetic snapshot with filters, epic progress, XSS safety, and zero console errors', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));

  await page.route('https://api.github.com/**', () => {
    throw new Error('Client must never call api.github.com directly');
  });
  await page.route('**/studio/data/boards.json', route => {
    expect(route.request().method()).toBe('GET');
    return route.fulfill({ json: SYNTHETIC_SNAPSHOT });
  });

  await page.goto('/studio/boards/');

  // Summary KPIs
  await expect(page.locator('#kpi-open')).toHaveText('5');
  await expect(page.locator('#kpi-in-progress')).toHaveText('1');
  await expect(page.locator('#kpi-ready')).toHaveText('1');
  await expect(page.locator('#kpi-needs-review')).toHaveText('1');
  await expect(page.locator('#kpi-blocked')).toHaveText('1');
  await expect(page.locator('#kpi-upvotes')).toHaveText('11');
  await expect(page.locator('#board-notice')).toBeHidden();

  // Epic spotlight card with progress bar, ETA, upvotes, and linked sub-issues
  const epicCard = page.locator('#epics-grid .epic-card');
  await expect(epicCard).toHaveCount(1);
  await expect(epicCard).toContainText('#20');
  await expect(epicCard).toContainText('4 / 16 done (25%)');
  await expect(epicCard).toContainText('First evidence-backed range');
  await expect(epicCard).toContainText('👍 7');
  await expect(epicCard.locator('[role="progressbar"]')).toHaveAttribute('aria-valuenow', '25');
  await epicCard.locator('summary').click();
  await expect(epicCard.locator('.subissue-row')).toHaveCount(2);

  // All 5 workflow columns rendered
  for (const status of ['in-progress', 'ready', 'needs-review', 'blocked', 'untriaged']) {
    await expect(page.locator(`.board-column[data-status="${status}"]`)).toBeVisible();
  }

  // XSS & unsafe URL neutralization check
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  const untriagedLink = page.locator('.issue-card[data-issue-number="99"] .issue-title a');
  await expect(untriagedLink).toHaveAttribute('href', 'https://github.com/Nishad94/Nishad94.github.io/issues/99');
  await expect(untriagedLink).toContainText('<img src=x');

  // Filtering by area label
  await page.locator('[data-area-filter="studio"]').click();
  await expect(page.locator('#results-summary')).toContainText('Showing 2 of 5');

  // Filtering by status column
  await page.locator('[data-status-filter="needs-review"]').click();
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.board-column')).toHaveCount(1);
  await expect(page.locator('.issue-card')).toHaveCount(1);

  // Search box & clear filters
  await page.locator('#board-search').fill('no-such-ticket-xyz');
  await expect(page.locator('#board-empty')).toBeVisible();
  await page.locator('#clear-filters-btn').click();
  await expect(page.locator('#results-summary')).toContainText('Showing 5 of 5');

  // Keyboard focus preservation across status and area filter selections
  const readyBtn = page.locator('[data-status-filter="ready"]');
  await readyBtn.focus();
  await page.keyboard.press('Enter');
  await expect(readyBtn).toHaveAttribute('aria-pressed', 'true');
  expect(await readyBtn.evaluate(el => document.activeElement === el)).toBe(true);

  const puneBtn = page.locator('[data-area-filter="pune"]');
  await puneBtn.focus();
  await page.keyboard.press('Space');
  await expect(puneBtn).toHaveAttribute('aria-pressed', 'true');
  expect(await puneBtn.evaluate(el => document.activeElement === el)).toBe(true);

  // Mobile 320px single-column card width check (no clipped overflow when status filter is active)
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(page.locator('#board-columns')).toHaveClass(/single-column/);
  const overflowCheck = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.issue-card')].map(card => {
      const rect = card.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width };
    });
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      cards
    };
  });
  expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.innerWidth);
  expect(overflowCheck.cards.length).toBeGreaterThan(0);
  for (const rect of overflowCheck.cards) {
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(overflowCheck.innerWidth);
  }

  expect(errors).toEqual([]);
});

test('renders linked open PR pills with draft/owner-gate flags, drops unsafe PR URLs, and matches PR search', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));

  const snapshot = structuredClone(SYNTHETIC_SNAPSHOT);
  const pr76 = { number: 76, url: 'https://github.com/Nishad94/Nishad94.github.io/pull/76', title: 'Studio boards view', is_draft: true, is_uber_feature: true };
  const pr63 = { number: 63, url: 'https://github.com/Nishad94/Nishad94.github.io/pull/63', title: 'Pune epic slice', is_draft: false, is_uber_feature: false };
  snapshot.epics[0].linked_prs = [pr63];
  snapshot.issues.find(i => i.number === 20).linked_prs = [pr63];
  snapshot.issues.find(i => i.number === 34).linked_prs = [pr76];
  snapshot.issues.find(i => i.number === 25).linked_prs = [
    { number: 5, url: 'javascript:alert(3)', title: 'bad', is_draft: false, is_uber_feature: false },
    { number: 6, url: 'https://evil.example/Nishad94/Nishad94.github.io/pull/6', title: 'bad', is_draft: false, is_uber_feature: false },
    { number: 7, url: 'https://github.com/Nishad94/Nishad94.github.io/issues/7', title: 'not a pr', is_draft: false, is_uber_feature: false }
  ];

  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: snapshot }));
  await page.goto('/studio/boards/');

  const reviewPill = page.locator('.issue-card[data-issue-number="34"] .pr-pill');
  await expect(reviewPill).toHaveText('PR #76');
  await expect(reviewPill).toHaveAttribute('href', pr76.url);
  await expect(reviewPill).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(reviewPill).toHaveAttribute('target', '_blank');
  await expect(page.locator('.issue-card[data-issue-number="34"] .pr-flag-draft')).toHaveText('Draft');
  await expect(page.locator('.issue-card[data-issue-number="34"] .pr-flag-gate')).toHaveText('Owner Gate');

  await expect(page.locator('#epics-grid .epic-card .pr-pill')).toHaveText('PR #63');
  await expect(page.locator('#epics-grid .epic-card .pr-flag')).toHaveCount(0);
  await expect(page.locator('.issue-card[data-issue-number="25"] .pr-row')).toHaveCount(0);
  await expect(page.locator('.issue-card[data-issue-number="35"] .pr-row')).toHaveCount(0);

  await page.locator('#board-search').fill('PR #76');
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.issue-card[data-issue-number="34"]')).toBeVisible();

  expect(errors).toEqual([]);
});

test('renders honest degraded notice when snapshot is unavailable', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));

  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: UNAVAILABLE_SNAPSHOT }));
  await page.goto('/studio/boards/');

  await expect(page.locator('#snapshot-freshness-text')).toHaveText('Snapshot unavailable');
  await expect(page.locator('#board-notice')).toBeVisible();
  await expect(page.locator('#board-notice')).toContainText('unavailable during build');
  await expect(page.locator('#epics-section')).toBeHidden();
  await expect(page.locator('#kpi-open')).toHaveText('0');
  await expect(page.locator('#board-empty')).toBeVisible();
  await expect(page.locator('.issue-card')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('studio entrypoint links to /studio/boards/ and sitemap includes it', async ({ request }) => {
  const studioHtml = await (await request.get('/studio/')).text();
  expect(studioHtml).toContain('href="/studio/boards/"');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/studio/boards/');
});

test('restores deep-linked filters and sort, syncs URL with replaceState, and copies the view link', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: text => { window.__copied.push(text); return Promise.resolve(); } }
    });
  });
  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: SYNTHETIC_SNAPSHOT }));

  await page.goto('/studio/boards/?status=bogus&area=PUNE&sort=upvotes&q=pune');
  await expect(page.locator('#board-sort')).toHaveValue('upvotes');
  await expect(page.locator('[data-area-filter="pune"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-status-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#board-search')).toHaveValue('pune');
  await expect(page.locator('#clear-filters-btn')).toBeVisible();
  // Invalid status dropped and area canonicalized in the synced URL.
  await expect.poll(() => new URL(page.url()).search).toBe('?area=pune&q=pune&sort=upvotes');

  const historyLength = await page.evaluate(() => window.history.length);
  await page.locator('[data-status-filter="in-progress"]').click();
  await page.locator('#board-search').fill('');
  const sort = page.locator('#board-sort');
  await sort.focus();
  await sort.selectOption('updated');
  expect(await sort.evaluate(el => document.activeElement === el)).toBe(true);
  await expect.poll(() => new URL(page.url()).search).toBe('?status=in-progress&area=pune&sort=updated');
  expect(await page.evaluate(() => window.history.length)).toBe(historyLength);

  await page.locator('#copy-view-link-btn').click();
  await expect(page.locator('#copy-link-status')).toHaveText('View link copied ✓');
  const copied = await page.evaluate(() => window.__copied);
  expect(copied).toHaveLength(1);
  expect(new URL(copied[0]).pathname).toBe('/studio/boards/');
  expect(new URL(copied[0]).search).toBe('?status=in-progress&area=pune&sort=updated');

  // Reloading the shared link restores the exact view.
  await page.goto(copied[0]);
  await expect(page.locator('#board-sort')).toHaveValue('updated');
  await expect(page.locator('[data-status-filter="in-progress"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.board-column')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('sort control reorders cards within columns and hash deep-links are honoured', async ({ page }) => {
  const snapshot = structuredClone(SYNTHETIC_SNAPSHOT);
  snapshot.issues.push(
    { ...snapshot.issues[1], number: 26, title: 'Older but loved', priority: 'p3', upvotes: 40, updated_at: '2026-12-10T00:00:00.000Z' },
    { ...snapshot.issues[1], number: 27, title: 'Fresh P2', priority: 'p2', upvotes: 1, updated_at: '2026-12-18T01:00:00.000Z' }
  );
  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: snapshot }));
  await page.goto('/studio/boards/#status=ready');
  const readyCards = page.locator('.board-column[data-status="ready"] .issue-card');
  await expect(page.locator('.board-column')).toHaveCount(1);
  const order = () => readyCards.evaluateAll(cards => cards.map(c => c.dataset.issueNumber));
  await expect.poll(order).toEqual(['25', '27', '26']);
  await page.locator('#board-sort').selectOption('upvotes');
  await expect.poll(order).toEqual(['26', '25', '27']);
  await page.locator('#board-sort').selectOption('updated');
  await expect.poll(order).toEqual(['27', '25', '26']);
  await expect.poll(() => new URL(page.url()).search).toBe('?status=ready&sort=updated');
  expect(new URL(page.url()).hash).toBe('');
});

test('Copy view link shows accessible manual fallback when clipboard is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  });
  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: SYNTHETIC_SNAPSHOT }));
  await page.goto('/studio/boards/?status=blocked');
  await page.locator('#copy-view-link-btn').click();
  const status = page.locator('#copy-link-status');
  await expect(status).toHaveAttribute('role', 'status');
  await expect(status).toContainText('Clipboard unavailable');
  await expect(status).toContainText('/studio/boards/?status=blocked');
  await expect(status).toHaveClass(/is-error/);

  await page.setViewportSize({ width: 320, height: 800 });
  const widths = await page.evaluate(() => ({ inner: window.innerWidth, scroll: document.documentElement.scrollWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
});

test('unavailable snapshot never rewrites a shared deep-link', async ({ page }) => {
  await page.route('**/studio/data/boards.json', route => route.fulfill({ status: 503, body: 'down' }));
  await page.goto('/studio/boards/?area=pune&sort=upvotes');
  await expect(page.locator('#snapshot-freshness-text')).toHaveText('Snapshot unavailable');
  await page.locator('#board-sort').selectOption('updated');
  expect(new URL(page.url()).search).toBe('?area=pune&sort=upvotes');
});

test('clamps overlong (>200 char) search input so live filtering, copied link, and reload stay consistent', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: text => { window.__copied.push(text); return Promise.resolve(); } }
    });
  });

  const prefix200 = `pune-long-search-${'x'.repeat(200 - 'pune-long-search-'.length)}`;
  const overlongQuery = `${prefix200}-extra-suffix-not-in-issue`;
  const snapshot = structuredClone(SYNTHETIC_SNAPSHOT);
  snapshot.issues[1].latest_update.summary = `Matches prefix: ${prefix200}`;

  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: snapshot }));
  await page.goto('/studio/boards/');

  const search = page.locator('#board-search');
  await expect(search).toHaveAttribute('maxlength', '200');

  // Interactive fill respects the 200-char ceiling.
  await search.fill(overlongQuery);
  await expect(search).toHaveValue(prefix200);
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.issue-card[data-issue-number="25"]')).toHaveCount(1);
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(prefix200);

  // Programmatic input bypassing HTML maxlength is also clamped in JS so live results never diverge.
  await search.evaluate((el, text) => {
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, overlongQuery);
  await expect(search).toHaveValue(prefix200);
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.issue-card[data-issue-number="25"]')).toHaveCount(1);

  await page.locator('#copy-view-link-btn').click();
  await expect(page.locator('#copy-link-status')).toHaveText('View link copied ✓');
  const [copiedUrl] = await page.evaluate(() => window.__copied);
  expect(new URL(copiedUrl).searchParams.get('q')).toBe(prefix200);

  // Reloading the copied link renders the exact same clamped search and matching issue.
  await page.goto(copiedUrl);
  await expect(search).toHaveValue(prefix200);
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.issue-card[data-issue-number="25"]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('PR & Owner Gate filter pills ignore unsafe PRs, persist via Copy view link, and reset with Clear filters', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));

  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: text => { window.__copied.push(text); return Promise.resolve(); } }
    });
  });

  const snapshot = structuredClone(SYNTHETIC_SNAPSHOT);
  const pr63 = { number: 63, url: 'https://github.com/Nishad94/Nishad94.github.io/pull/63', title: 'Pune epic slice', is_draft: false, is_uber_feature: false };
  const pr76 = { number: 76, url: 'https://github.com/Nishad94/Nishad94.github.io/pull/76', title: 'Owner gate slice', is_draft: true, is_uber_feature: true };
  snapshot.issues.find(i => i.number === 20).linked_prs = [pr63];
  snapshot.issues.find(i => i.number === 34).linked_prs = [pr76];
  snapshot.issues.find(i => i.number === 25).linked_prs = [
    { number: 5, url: 'javascript:alert(1)', title: 'bad', is_draft: false, is_uber_feature: true },
    { number: 6, url: 'https://evil.example/Nishad94/Nishad94.github.io/pull/6', title: 'bad', is_draft: false, is_uber_feature: true }
  ];

  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: snapshot }));
  await page.goto('/studio/boards/');

  const allPrBtn = page.locator('[data-pr-filter="all"]');
  const openPrBtn = page.locator('[data-pr-filter="open"]');
  const gatePrBtn = page.locator('[data-pr-filter="owner-gate"]');

  await expect(allPrBtn).toHaveText('All PRs');
  await expect(allPrBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(openPrBtn).toHaveText('Has Open PR (2)');
  await expect(gatePrBtn).toHaveText('Owner Gate (1)');

  // Filter to Has Open PR (unsafe PRs on #25 are excluded)
  await openPrBtn.focus();
  await page.keyboard.press('Enter');
  await expect(openPrBtn).toHaveAttribute('aria-pressed', 'true');
  expect(await openPrBtn.evaluate(el => document.activeElement === el)).toBe(true);
  await expect(page.locator('#results-summary')).toContainText('Showing 2 of 5');
  await expect(page.locator('.issue-card[data-issue-number="20"]')).toBeVisible();
  await expect(page.locator('.issue-card[data-issue-number="34"]')).toBeVisible();
  await expect(page.locator('.issue-card[data-issue-number="25"]')).toHaveCount(0);
  await expect(page.locator('#clear-filters-btn')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('?pr=open');

  // Filter to Owner Gate
  await gatePrBtn.click();
  await expect(gatePrBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(openPrBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.issue-card[data-issue-number="34"]')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('?pr=owner-gate');

  // Copy view link persists ?pr=owner-gate across reload
  await page.locator('#copy-view-link-btn').click();
  await expect(page.locator('#copy-link-status')).toHaveText('View link copied ✓');
  const [copiedUrl] = await page.evaluate(() => window.__copied);
  expect(new URL(copiedUrl).search).toBe('?pr=owner-gate');

  await page.goto(copiedUrl);
  await expect(gatePrBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.issue-card[data-issue-number="34"]')).toBeVisible();
  await expect(page.locator('#clear-filters-btn')).toBeVisible();

  // Clear filters resets PR filter and URL
  await page.locator('#clear-filters-btn').click();
  await expect(allPrBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(gatePrBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#results-summary')).toContainText('Showing 5 of 5');
  await expect(page.locator('#clear-filters-btn')).toBeHidden();
  await expect.poll(() => new URL(page.url()).search).toBe('');

  expect(errors).toEqual([]);
});

test('clickable KPI cards filter status via mouse and keyboard, sort by upvotes non-destructively, and stay responsive at 320px', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));

  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: SYNTHETIC_SNAPSHOT }));
  await page.goto('/studio/boards/');

  // Existing KPI IDs and values preserved
  await expect(page.locator('#kpi-open')).toHaveText('5');
  await expect(page.locator('#kpi-in-progress')).toHaveText('1');
  await expect(page.locator('#kpi-ready')).toHaveText('1');
  await expect(page.locator('#kpi-needs-review')).toHaveText('1');
  await expect(page.locator('#kpi-blocked')).toHaveText('1');
  await expect(page.locator('#kpi-upvotes')).toHaveText('11');

  const kpiAll = page.locator('[data-kpi-status="all"]');
  const kpiInProgress = page.locator('[data-kpi-status="in-progress"]');
  const kpiReady = page.locator('[data-kpi-status="ready"]');
  const kpiNeedsReview = page.locator('[data-kpi-status="needs-review"]');
  const kpiBlocked = page.locator('[data-kpi-status="blocked"]');
  const kpiUpvotes = page.locator('[data-kpi-sort="upvotes"]');

  await expect(kpiAll).toHaveAttribute('aria-pressed', 'true');
  await expect(kpiInProgress).toHaveAttribute('aria-pressed', 'false');
  await expect(kpiUpvotes).toHaveAttribute('aria-pressed', 'false');

  // Click Needs Review KPI card
  await kpiNeedsReview.click();
  await expect(kpiNeedsReview).toHaveAttribute('aria-pressed', 'true');
  await expect(kpiAll).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-status-filter="needs-review"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.issue-card[data-issue-number="34"]')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('?status=needs-review');

  // Click Upvotes KPI card: non-destructively switches sort while keeping status filter active
  await kpiUpvotes.click();
  await expect(kpiUpvotes).toHaveAttribute('aria-pressed', 'true');
  await expect(kpiNeedsReview).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#board-sort')).toHaveValue('upvotes');
  await expect.poll(() => new URL(page.url()).search).toBe('?status=needs-review&sort=upvotes');

  // Changing sort dropdown back clears Upvotes KPI pressed state
  await page.locator('#board-sort').selectOption('priority');
  await expect(kpiUpvotes).toHaveAttribute('aria-pressed', 'false');

  // Keyboard Enter on Blocked KPI card preserves focus and filters
  await kpiBlocked.focus();
  await page.keyboard.press('Enter');
  await expect(kpiBlocked).toHaveAttribute('aria-pressed', 'true');
  await expect(kpiNeedsReview).toHaveAttribute('aria-pressed', 'false');
  expect(await kpiBlocked.evaluate(el => document.activeElement === el)).toBe(true);
  await expect(page.locator('.issue-card[data-issue-number="35"]')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('?status=blocked');

  // Keyboard Space on Ready KPI card
  await kpiReady.focus();
  await page.keyboard.press('Space');
  await expect(kpiReady).toHaveAttribute('aria-pressed', 'true');
  expect(await kpiReady.evaluate(el => document.activeElement === el)).toBe(true);
  await expect(page.locator('.issue-card[data-issue-number="25"]')).toBeVisible();

  // Keyboard Space on Open Issues KPI card restores all columns
  await kpiAll.focus();
  await page.keyboard.press('Space');
  await expect(kpiAll).toHaveAttribute('aria-pressed', 'true');
  await expect(kpiReady).toHaveAttribute('aria-pressed', 'false');
  expect(await kpiAll.evaluate(el => document.activeElement === el)).toBe(true);
  await expect(page.locator('#results-summary')).toContainText('Showing 5 of 5');
  await expect.poll(() => new URL(page.url()).search).toBe('');

  // Responsive check at 320px width with KPI cards + PR filter row visible
  await page.setViewportSize({ width: 320, height: 800 });
  const widths = await page.evaluate(() => ({
    inner: window.innerWidth,
    scroll: document.documentElement.scrollWidth
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
  expect(errors).toEqual([]);
});

test('Priority quick-filter pills (P0-P3) filter cards with live counts, URL deep-links, Copy view link, and Clear filters', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));

  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: text => { window.__copied.push(text); return Promise.resolve(); } }
    });
  });

  const snapshot = structuredClone(SYNTHETIC_SNAPSHOT);
  snapshot.issues.push(
    {
      ...snapshot.issues[3],
      number: 10,
      title: 'P0 critical blocker for studio',
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/10',
      status: 'blocked',
      priority: 'p0',
      area_labels: ['studio'],
      labels: [{ name: 'studio', color: '006b75' }, { name: 'status:blocked', color: 'd93f0b' }]
    },
    {
      ...snapshot.issues[1],
      number: 42,
      title: 'P3 low priority wrap-up',
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/42',
      status: 'ready',
      priority: 'p3',
      area_labels: ['pune'],
      labels: [{ name: 'pune', color: 'fbca04' }, { name: 'status:ready', color: '0e8a16' }]
    }
  );
  snapshot.summary.open_total = snapshot.issues.length;
  snapshot.summary.by_status.blocked += 1;
  snapshot.summary.by_status.ready += 1;

  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: snapshot }));
  await page.goto('/studio/boards/');

  const allPriBtn = page.locator('[data-priority-filter="all"]');
  const p0Btn = page.locator('[data-priority-filter="p0"]');
  const p1Btn = page.locator('[data-priority-filter="p1"]');
  const p2Btn = page.locator('[data-priority-filter="p2"]');
  const p3Btn = page.locator('[data-priority-filter="p3"]');

  await expect(allPriBtn).toHaveText('All');
  await expect(allPriBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(p0Btn).toHaveText('P0 (1)');
  await expect(p1Btn).toHaveText('P1 (2)');
  await expect(p2Btn).toHaveText('P2 (2)');
  await expect(p3Btn).toHaveText('P3 (1)');
  await expect(p0Btn).toHaveAttribute('aria-pressed', 'false');

  // Keyboard activation of P0 pill preserves focus, filters cards, and syncs URL via replaceState
  const historyLength = await page.evaluate(() => window.history.length);
  await p0Btn.focus();
  await page.keyboard.press('Enter');
  await expect(p0Btn).toHaveAttribute('aria-pressed', 'true');
  await expect(allPriBtn).toHaveAttribute('aria-pressed', 'false');
  expect(await p0Btn.evaluate(el => document.activeElement === el)).toBe(true);
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 7');
  await expect(page.locator('.issue-card')).toHaveCount(1);
  await expect(page.locator('.issue-card[data-issue-number="10"]')).toBeVisible();
  await expect(page.locator('#clear-filters-btn')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('?priority=p0');
  expect(await page.evaluate(() => window.history.length)).toBe(historyLength);

  // Switch to P1 via Space and compose with Area: studio — live priority counts update in place
  await p1Btn.focus();
  await page.keyboard.press('Space');
  await expect(p1Btn).toHaveAttribute('aria-pressed', 'true');
  await expect(p0Btn).toHaveAttribute('aria-pressed', 'false');
  expect(await p1Btn.evaluate(el => document.activeElement === el)).toBe(true);
  await expect(page.locator('#results-summary')).toContainText('Showing 2 of 7');

  await page.locator('[data-area-filter="studio"]').click();
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 7');
  await expect(page.locator('.issue-card[data-issue-number="34"]')).toBeVisible();
  await expect(p0Btn).toHaveText('P0 (1)');
  await expect(p1Btn).toHaveText('P1 (1)');
  await expect(p2Btn).toHaveText('P2 (0)');
  await expect(p3Btn).toHaveText('P3 (0)');
  await expect.poll(() => new URL(page.url()).search).toBe('?priority=p1&area=studio');

  // Copy view link preserves priority + area across reload
  await page.locator('#copy-view-link-btn').click();
  await expect(page.locator('#copy-link-status')).toHaveText('View link copied ✓');
  const [copiedUrl] = await page.evaluate(() => window.__copied);
  expect(new URL(copiedUrl).search).toBe('?priority=p1&area=studio');

  await page.goto(copiedUrl);
  await expect(p1Btn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-area-filter="studio"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 7');
  await expect(page.locator('.issue-card[data-issue-number="34"]')).toBeVisible();

  // Direct ?priority=p0 deep-link
  await page.goto('/studio/boards/?priority=p0');
  await expect(p0Btn).toHaveAttribute('aria-pressed', 'true');
  await expect(allPriBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 7');
  await expect(page.locator('.issue-card[data-issue-number="10"]')).toBeVisible();
  await expect(page.locator('#clear-filters-btn')).toBeVisible();

  // Clear filters resets priority pill, full counts, cards, and URL
  await page.locator('#clear-filters-btn').click();
  await expect(allPriBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(p0Btn).toHaveAttribute('aria-pressed', 'false');
  await expect(p0Btn).toHaveText('P0 (1)');
  await expect(p1Btn).toHaveText('P1 (2)');
  await expect(p2Btn).toHaveText('P2 (2)');
  await expect(p3Btn).toHaveText('P3 (1)');
  await expect(page.locator('#results-summary')).toContainText('Showing 7 of 7');
  await expect(page.locator('#clear-filters-btn')).toBeHidden();
  await expect.poll(() => new URL(page.url()).search).toBe('');

  // Hash fallback (#priority=P3) on fresh load and invalid value (?priority=p9) safety
  await page.goto('about:blank');
  await page.goto('/studio/boards/#priority=P3');
  await expect(p3Btn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.issue-card')).toHaveCount(1);
  await expect(page.locator('.issue-card[data-issue-number="42"]')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('?priority=p3');
  expect(new URL(page.url()).hash).toBe('');

  await page.goto('/studio/boards/?priority=p9');
  await expect(allPriBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#results-summary')).toContainText('Showing 7 of 7');
  await expect.poll(() => new URL(page.url()).search).toBe('');

  // Responsive check at 320px width with Priority filter row visible
  await page.setViewportSize({ width: 320, height: 800 });
  const widths = await page.evaluate(() => ({
    inner: window.innerWidth,
    scroll: document.documentElement.scrollWidth
  }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
  expect(errors).toEqual([]);
});

test('Epic quick-filter pills and Spotlight action filter epic + sub-issues, deep-link via ?epic=, and reset with Clear filters', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', err => errors.push(String(err)));

  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: text => { window.__copied.push(text); return Promise.resolve(); } }
    });
  });

  await page.route('**/studio/data/boards.json', route => route.fulfill({ json: SYNTHETIC_SNAPSHOT }));
  await page.goto('/studio/boards/');

  const allEpics = page.locator('[data-epic-filter="all"]');
  const epic20 = page.locator('[data-epic-filter="20"]');
  const focusBtn = page.locator('[data-epic-focus="20"]');

  await expect(allEpics).toHaveText('All Epics');
  await expect(allEpics).toHaveAttribute('aria-pressed', 'true');
  await expect(epic20).toHaveText('#20 Pune world for FOGSPLIT (4)');
  await expect(epic20).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#results-summary')).toContainText('Showing 5 of 5');

  // Keyboard activation of the epic pill keeps the epic + its 3 sub-issues
  await epic20.focus();
  await page.keyboard.press('Enter');
  await expect(epic20).toHaveAttribute('aria-pressed', 'true');
  await expect(allEpics).toHaveAttribute('aria-pressed', 'false');
  await expect(focusBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#results-summary')).toContainText('Showing 4 of 5');
  await expect(page.locator('.issue-card[data-issue-number="99"]')).toHaveCount(0);
  for (const n of ['20', '25', '34', '35']) {
    await expect(page.locator(`.issue-card[data-issue-number="${n}"]`)).toBeVisible();
  }
  await expect(page.locator('#clear-filters-btn')).toBeVisible();
  await expect.poll(() => new URL(page.url()).search).toBe('?epic=20');

  // Clicking the active pill toggles the epic filter off
  await epic20.click();
  await expect(allEpics).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#results-summary')).toContainText('Showing 5 of 5');
  await expect.poll(() => new URL(page.url()).search).toBe('');

  // Epic Spotlight action composes with status and persists through Copy view link
  await focusBtn.click();
  await expect(epic20).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-status-filter="blocked"]').click();
  await expect(page.locator('#results-summary')).toContainText('Showing 1 of 5');
  await expect(page.locator('.issue-card[data-issue-number="35"]')).toBeVisible();
  await page.locator('#copy-view-link-btn').click();
  await expect(page.locator('#copy-link-status')).toHaveText('View link copied ✓');
  const [copiedUrl] = await page.evaluate(() => window.__copied);
  expect(new URL(copiedUrl).search).toBe('?status=blocked&epic=20');

  // Hash deep-link restores; invalid/unknown epic numbers are ignored
  await page.goto('/studio/boards/#epic=20');
  await expect(epic20).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#results-summary')).toContainText('Showing 4 of 5');

  await page.goto('/studio/boards/?epic=999');
  await expect(allEpics).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#results-summary')).toContainText('Showing 5 of 5');
  await expect.poll(() => new URL(page.url()).search).toBe('');

  // Clear filters resets the epic filter and URL
  await page.goto('/studio/boards/?epic=20&priority=p1');
  await expect(page.locator('#results-summary')).toContainText('Showing 2 of 5');
  await page.locator('#clear-filters-btn').click();
  await expect(allEpics).toHaveAttribute('aria-pressed', 'true');
  await expect(focusBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#results-summary')).toContainText('Showing 5 of 5');
  await expect(page.locator('#clear-filters-btn')).toBeHidden();
  await expect.poll(() => new URL(page.url()).search).toBe('');

  expect(errors).toEqual([]);
});
