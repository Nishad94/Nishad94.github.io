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
