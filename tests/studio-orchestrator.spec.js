import { test, expect } from '@playwright/test';
import { INFERENCE_CHAT_ENDPOINT, INFERENCE_METRICS_ENDPOINT } from '../deployment.js';
import { metricsFixture } from './inference-metrics-fixture.mjs';

test('Studio Auto Orchestrator routes prompts across skills and agents, supports overrides, and auto-wires Node Factory', async ({ page }) => {
  const head = 'a'.repeat(40);
  await page.route('**/api/session', route => route.fulfill({ status: 404, body: '' }));
  await page.route('**/studio/data/releases.json*', route =>
    route.fulfill({ json: { head, subject: 'Studio Auto Orchestrator', releases: [{ ts: Date.now() - 60000 }] } }));
  await page.route(INFERENCE_METRICS_ENDPOINT, route => route.fulfill({ json: metricsFixture() }));

  const chatRequests = [];
  await page.route(INFERENCE_CHAT_ENDPOINT, async route => {
    const body = route.request().postDataJSON();
    const sys = body?.messages?.[0]?.content || '';
    chatRequests.push(sys);

    let reply;
    if (sys.includes('Semantic Orchestrator')) {
      reply = JSON.stringify({
        mode: 'parallel',
        skills: ['issue-tracking'],
        steps: [
          { id: 's1', agent: 'social-tiktok', task: 'Pitch a 9:16 TikTok POV hook for FOGSPLIT', depends_on: [] },
          { id: 's2', agent: 'social-reddit', task: 'Write an authentic r/threejs showcase breakdown', depends_on: [] }
        ],
        rationale: 'Selected TikTok + Reddit video specialists with GitHub issue-tracking workflow.'
      });
    } else if (sys.includes('1-Pass Critic Gate')) {
      reply = '**Verdict:** PASS WITH REPAIRS\n- **Objection:** Ensure live vs. roadmap features stay explicitly labeled.\n- **Repair:** Add a clean playable link end-card.';
    } else if (sys.includes('Final Synthesizer')) {
      reply = '### Unified Viral Launch Blueprint\n- **TikTok:** 22s 9:16 POV skyline-to-Ferris-wheel loop.\n- **Reddit:** Honest r/threejs 1080p capture + architecture comment.\n- **Tracking:** Open one epic issue per `issue-tracking` skill.';
    } else if (sys.includes('social-tiktok')) {
      reply = '- **0:00-0:02 Hook:** POV you drop AI agents in NYC with fake money.\n- **Format:** 1080x1920 12 Mbps H.264.';
    } else if (sys.includes('social-reddit')) {
      reply = '- **r/threejs:** Raw 1080p 30fps browser capture + mobile DPR optimization notes.';
    } else {
      reply = '- Specialist custom override output delivered cleanly.';
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ content: reply })
    });
  });

  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });

  // Phase 1: Auto Orchestrator is default, loads skills + 50 agents, Critic Gate enabled by default
  await expect(page.locator('#agent-chat-selector')).toHaveValue('__auto__');
  await expect(page.locator('#toggle-critic-gate')).toBeChecked();
  await expect(page.locator('.chat-persona-strip')).toContainText('50 Agents');
  await expect(page.locator('.chat-persona-strip')).toContainText('1 Skills');

  // Submit a natural-language multi-channel prompt
  await page.locator('#agent-prompt-input').fill('Create viral gameplay videos for TikTok and Reddit and track the epic');
  await page.locator('#btn-send-agent-prompt').click();

  const trace = page.locator('.orch-trace').last();
  await expect(trace).toBeVisible({ timeout: 15000 });
  await expect(trace).toContainText('Semantic LLM Router');
  await expect(trace).toContainText('issue-tracking');
  await expect(trace).toContainText('social-tiktok');
  await expect(trace).toContainText('social-reddit');
  await expect(trace).toContainText('Critic: growth-strategist');
  await expect(page.locator('#agent-chat-messages')).toContainText('Unified Viral Launch Blueprint');

  // Verify progressive disclosure injected SKILL.md into specialist step prompt
  const tiktokCall = chatRequests.find(sys => sys.includes('social-tiktok'));
  expect(tiktokCall).toContain('[Loaded Repo Skill: issue-tracking');

  // Test interactive team chip override + 3-specialist cap (Finding 6) + re-run
  await expect(page.locator('#orch-add-agent-select')).toBeEnabled();
  await expect(page.locator('.orch-cap-note')).toHaveCount(0);
  await page.locator('#orch-add-agent-select').selectOption('social-linkedin');
  await expect(page.locator('.orch-chip:not(.is-skill)')).toHaveCount(3);
  await expect(page.locator('#orch-add-agent-select')).toBeDisabled();
  await expect(page.locator('.orch-cap-note')).toBeVisible();
  await expect(page.locator('.orch-cap-note')).toContainText(/remove an existing specialist/i);

  // Removing a specialist re-enables the add selector so the user can swap up to 3 specialists
  await page.locator('[data-orch-remove-agent="social-reddit"]').click();
  await expect(page.locator('.orch-chip:not(.is-skill)')).toHaveCount(2);
  await expect(page.locator('#orch-add-agent-select')).toBeEnabled();
  await expect(page.locator('.orch-cap-note')).toHaveCount(0);
  await page.locator('#orch-add-agent-select').selectOption('social-twitter');
  await expect(page.locator('.orch-chip:not(.is-skill)')).toHaveCount(3);
  await expect(page.locator('#orch-add-agent-select')).toBeDisabled();

  await page.locator('#btn-orch-rerun').click();
  await expect(page.locator('.orch-trace').last()).toContainText('Custom Team Override', { timeout: 15000 });
  await expect(page.locator('.orch-trace').last()).toContainText('social-linkedin');
  await expect(page.locator('.orch-trace').last()).toContainText('social-twitter');

  // Phase 2: Switch to Node Factory and test Prompt-to-Graph Auto-Wirer + stale metadata invalidation (Finding 4)
  await page.locator('.view-tab[data-view="factory"]').click();
  await expect(page.locator('#factory-prompt-input')).toBeVisible();
  await page.locator('#factory-prompt-input').fill('Build a Pune monsoon UPI civic world with easy onboarding and TikTok viral hooks');
  await page.locator('#btn-factory-autowire').click();

  await expect(page.locator('.factory-autowire-trace')).toBeVisible();
  await expect(page.locator('.factory-autowire-trace')).toContainText('social-tiktok');
  await expect(page.locator('.node-card.auto-wired[data-factory-node="sb-monsoon"]')).toBeVisible();
  await expect(page.locator('.node-card.auto-wired[data-factory-node="sim-microgrid"]')).toBeVisible();
  // Non-biddable Super-Admin Sentinel remains locked
  await expect(page.locator('.node-card[data-factory-node="cr-sentinel"]')).not.toHaveClass(/active/);
  await expect(page.locator('.factory-output-grid')).toContainText('Prompt-Compiled');

  // Manually toggling a node invalidates lastAutoWire immediately and removes Prompt-Compiled on re-execute
  await page.locator('.node-card[data-factory-node="sb-monsoon"]').click();
  await expect(page.locator('.factory-autowire-trace')).toHaveCount(0);
  await expect(page.locator('.node-card.auto-wired')).toHaveCount(0);
  await page.locator('#btn-run-dag').click();
  await expect(page.locator('.factory-output-grid')).not.toContainText('Prompt-Compiled');
  await expect(page.locator('.factory-output-grid')).not.toContainText('Creative Prompt:');
  await expect(page.locator('.factory-output-grid')).not.toContainText('Matched Catalog Specialists:');
});

test('Studio Auto Orchestrator Copilot mode forwards roles/skills and clears only orchestration scope', async ({ page }) => {
  const head = 'c'.repeat(40);
  await page.addInitScript(() => {
    window.EventSource = class MockEventSource {
      addEventListener() {}
      close() {}
    };
  });
  await page.route('**/api/session', route => route.fulfill({
    json: { authenticated: true, role: 'super_admin', copilot: true, gpu: false, expiresAt: Date.now() + 600000 }
  }));
  await page.route('**/api/live', route => route.fulfill({
    json: { schema: 'sev1.studio-snapshot.v1', run_id: 'copilot-test', mode: 'lean', stages: [], stats: {}, ideas: [], activity_feed: [] }
  }));
  await page.route('**/api/plan', route => route.fulfill({
    json: { schema: 'sev1.studio-plan-stream.v1', generated_at: new Date().toISOString(), snapshot_interval_sec: 20, plan_title: 'Test Plan', todos: [], snapshots: [], git: { changed_files: [] } }
  }));
  await page.route('**/api/agents', async route => {
    const resp = await page.request.get('/studio/data/agents-catalog.json');
    await route.fulfill({ status: 200, contentType: 'application/json', body: await resp.text() });
  });
  await page.route('**/api/skills', async route => {
    const resp = await page.request.get('/studio/data/skills-catalog.json');
    await route.fulfill({ status: 200, contentType: 'application/json', body: await resp.text() });
  });
  await page.route('**/studio/data/releases.json*', route =>
    route.fulfill({ json: { head, subject: 'Copilot Orchestration Test', releases: [{ ts: Date.now() - 60000 }] } }));
  await page.route(INFERENCE_METRICS_ENDPOINT, route => route.fulfill({ json: metricsFixture() }));

  const copilotPosts = [];
  await page.route('**/api/copilot', async route => {
    if (route.request().method() === 'GET') {
      return route.fulfill({
        json: {
          threads: {
            'social-tiktok': [
              { role: 'user', content: 'Direct TikTok message', ts: Date.now() - 2000 },
              { role: 'assistant', content: 'Direct TikTok reply', provider: 'GitHub Copilot', ts: Date.now() - 1000 }
            ]
          }
        }
      });
    }
    const body = route.request().postDataJSON();
    copilotPosts.push(body);
    if (body.clear === true) {
      return route.fulfill({ json: { cleared: true, scope: body.orchestration?.scope || null, removed: 4 } });
    }
    const reply = `Copilot [${body.orchestration?.role || 'direct'}] (${(body.orchestration?.skillIds || []).join(',')})`;
    return route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body: `data: ${JSON.stringify({ delta: reply })}\n\ndata: ${JSON.stringify({ done: true, reply })}\n\n`
    });
  });

  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });
  await page.locator('#agent-provider').selectOption('copilot');
  await expect(page.locator('#agent-provider')).toHaveValue('copilot');

  await page.locator('#agent-prompt-input').fill('Create viral gameplay videos for TikTok and Reddit and track the epic issue');
  await page.locator('#btn-send-agent-prompt').click();
  await expect(page.locator('#agent-chat-messages')).toContainText('Copilot [synthesizer] (issue-tracking)', { timeout: 15000 });

  const turnPosts = copilotPosts.filter(p => !p.clear);
  expect(turnPosts.length).toBeGreaterThanOrEqual(4);
  for (const post of turnPosts) {
    expect(post.prompt.length).toBeLessThanOrEqual(4000);
    expect(post.orchestration?.scope).toBe('auto');
    expect(post.orchestration?.skillIds).toContain('issue-tracking');
  }
  expect(turnPosts.some(p => p.orchestration?.role === 'specialist')).toBe(true);
  expect(turnPosts.some(p => p.orchestration?.role === 'critic')).toBe(true);
  expect(turnPosts.some(p => p.orchestration?.role === 'synthesizer')).toBe(true);

  // Clear Auto Orchestrator thread -> must call /api/copilot with orchestration scope 'auto' and preserve direct chat
  await page.locator('#btn-clear-agent-thread').click();
  await expect.poll(() => copilotPosts.some(p => p.clear === true && p.orchestration?.scope === 'auto')).toBe(true);
  await expect(page.locator('#agent-chat-messages')).toContainText('Auto Orchestrator Active');

  // Direct social-tiktok thread remains untouched in the UI
  await page.locator('#agent-chat-selector').selectOption('social-tiktok');
  await expect(page.locator('#agent-chat-messages')).toContainText('Direct TikTok reply');
});
