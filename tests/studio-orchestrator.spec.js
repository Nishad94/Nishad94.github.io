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

  // Test interactive team chip override + re-run
  await page.locator('#orch-add-agent-select').selectOption('social-linkedin');
  await page.locator('#btn-orch-rerun').click();
  await expect(page.locator('.orch-trace').last()).toContainText('Custom Team Override', { timeout: 15000 });
  await expect(page.locator('.orch-trace').last()).toContainText('social-linkedin');

  // Phase 2: Switch to Node Factory and test Prompt-to-Graph Auto-Wirer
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
});
