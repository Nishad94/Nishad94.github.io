import test from 'node:test';
import assert from 'node:assert/strict';
import { collectAgentCatalog, collectSkillCatalog } from '../scripts/studio-server.mjs';
import {
  AUTO_AGENT_ID,
  OrchestratorPlanError,
  buildCompactCatalogManifest,
  buildRouterMessages,
  scheduleWaves,
  validateRoutingPlan,
  fallbackRoutePrompt,
  compactStepOutput,
  runOrchestration,
  compilePromptToFactoryGraph
} from '../studio/orchestrator.js';

test('collectSkillCatalog indexes .github/skills/*/SKILL.md with frontmatter and body', async () => {
  const catalog = await collectSkillCatalog();
  assert.equal(catalog.schema, 'sev1.studio-skills.v1');
  assert.ok(catalog.count >= 1, 'expected at least 1 repo skill');
  const issueSkill = catalog.skills.find(s => s.id === 'issue-tracking');
  assert.ok(issueSkill, 'must include issue-tracking skill');
  assert.match(issueSkill.description, /GitHub Issues/i);
  assert.match(issueSkill.body, /status:in-progress/);
});

test('buildCompactCatalogManifest stays tightly bounded for progressive disclosure', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const manifest = buildCompactCatalogManifest(agentCat.agents, skillCat.skills);
  assert.ok(manifest.includes('social-tiktok'));
  assert.ok(manifest.includes('issue-tracking'));
  // 50+ agents + skills must stay well under ~10K chars (~2.5K tokens) for Qwen's 8K context
  assert.ok(manifest.length < 10000, `manifest too large: ${manifest.length} chars`);
  const routerMessages = buildRouterMessages('Launch viral TikTok and Reddit videos', agentCat.agents, skillCat.skills);
  assert.equal(routerMessages.length, 2);
  assert.equal(routerMessages[0].role, 'system');
  assert.match(routerMessages[1].content, /CURRENT USER PROMPT:/);
});

test('validateRoutingPlan enforces allowlists, DAG acyclicity, specialist cap, and 1-pass Critic Gate', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  const fencedJson = '```json\n' + JSON.stringify({
    mode: 'parallel',
    skills: ['issue-tracking'],
    steps: [
      { id: 's1', agent: 'social-tiktok', task: 'Pitch TikTok 9:16 viral hook', depends_on: [] },
      { id: 's2', agent: 'social-reddit', task: 'Draft r/threejs honest breakdown', depends_on: [] }
    ],
    rationale: 'TikTok and Reddit need distinct video hooks plus GitHub epic tracking.'
  }) + '\n```';

  const planWithCritic = validateRoutingPlan(fencedJson, agentCat.agents, skillCat.skills, {
    criticGate: true,
    prompt: 'Launch FOGSPLIT on TikTok and Reddit and track an epic'
  });
  assert.equal(planWithCritic.mode, 'parallel');
  assert.deepEqual(planWithCritic.skills, ['issue-tracking']);
  assert.deepEqual(planWithCritic.specialistIds, ['social-tiktok', 'social-reddit']);
  assert.equal(planWithCritic.criticAgent, 'growth-strategist');
  assert.equal(planWithCritic.synthesizerAgent, 'synthesizer');
  assert.equal(planWithCritic.waves.length, 3);
  assert.deepEqual(planWithCritic.waves[0].map(s => s.agent), ['social-tiktok', 'social-reddit']);
  assert.deepEqual(planWithCritic.waves[1].map(s => s.agent), ['growth-strategist']);
  assert.deepEqual(planWithCritic.waves[2].map(s => s.agent), ['synthesizer']);

  const planNoCritic = validateRoutingPlan(fencedJson, agentCat.agents, skillCat.skills, {
    criticGate: false,
    prompt: 'Launch FOGSPLIT on TikTok and Reddit'
  });
  assert.equal(planNoCritic.criticAgent, null);
  assert.equal(planNoCritic.waves.length, 2);
  assert.deepEqual(planNoCritic.waves[1].map(s => s.agent), ['synthesizer']);

  // Rejects hallucinated agent ID
  assert.throws(() => validateRoutingPlan({
    mode: 'single',
    skills: [],
    steps: [{ id: 's1', agent: 'nonexistent-hallucinated-agent', task: 'x', depends_on: [] }]
  }, agentCat.agents, skillCat.skills), OrchestratorPlanError);

  // Rejects hallucinated skill ID
  assert.throws(() => validateRoutingPlan({
    mode: 'single',
    skills: ['fake-skill'],
    steps: [{ id: 's1', agent: 'social-twitter', task: 'x', depends_on: [] }]
  }, agentCat.agents, skillCat.skills), OrchestratorPlanError);

  // Rejects cyclic dependencies
  assert.throws(() => scheduleWaves([
    { id: 'a', agent: 'social-twitter', depends_on: ['b'] },
    { id: 'b', agent: 'social-reddit', depends_on: ['a'] }
  ]), OrchestratorPlanError);
});

test('fallbackRoutePrompt routes multi-channel social & issue-tracking prompts accurately', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  const socialPlan = fallbackRoutePrompt(
    'Design viral gameplay videos for TikTok, Instagram Reels, and LinkedIn and create a GitHub epic issue',
    agentCat.agents,
    skillCat.skills,
    { criticGate: true }
  );
  assert.equal(socialPlan.routerSource, 'local-bm25');
  assert.ok(socialPlan.skills.includes('issue-tracking'), 'expected issue-tracking skill');
  assert.ok(socialPlan.specialistIds.includes('social-tiktok'), 'expected social-tiktok');
  assert.ok(socialPlan.specialistIds.includes('social-instagram'), 'expected social-instagram');
  assert.ok(socialPlan.specialistIds.includes('social-linkedin'), 'expected social-linkedin');
  assert.ok(socialPlan.criticAgent, 'expected critic gate on multi-agent plan');

  const overridePlan = fallbackRoutePrompt(
    'Anything',
    agentCat.agents,
    skillCat.skills,
    { forcedAgentIds: ['social-telegram', 'social-twitter'], forcedSkillIds: [] }
  );
  assert.equal(overridePlan.routerSource, 'user-override');
  assert.deepEqual(overridePlan.specialistIds, ['social-telegram', 'social-twitter']);
  assert.deepEqual(overridePlan.skills, []);
});

test('runOrchestration executes waves in topological order, injects matched skills, compacts upstream outputs, and degrades cleanly offline', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const executionOrder = [];
  const seenSystemPrompts = new Map();
  let activeInFlight = 0;
  let peakInFlight = 0;

  const result = await runOrchestration({
    prompt: 'Launch FOGSPLIT on TikTok and Reddit with GitHub issue tracking',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxConcurrency: 1,
    invokeLlm: async ({ kind, step, messages }) => {
      if (kind === 'route') {
        return {
          text: JSON.stringify({
            mode: 'parallel',
            skills: ['issue-tracking'],
            steps: [
              { id: 's1', agent: 'social-tiktok', task: 'Create 9:16 TikTok POV hook', depends_on: [] },
              { id: 's2', agent: 'social-reddit', task: 'Write r/threejs engineering post', depends_on: [] }
            ],
            rationale: 'Dual-channel launch plan with backlog tracking.'
          })
        };
      }
      activeInFlight++;
      peakInFlight = Math.max(peakInFlight, activeInFlight);
      await new Promise(resolve => setTimeout(resolve, 10));
      activeInFlight--;
      executionOrder.push(step.id);
      seenSystemPrompts.set(step.id, messages[0].content);
      const longOutput = `${step.agent} deliverable: ` + 'Concrete gameplay beat. '.repeat(90);
      return { text: longOutput, provider: 'Mock-LLM' };
    }
  });

  assert.equal(AUTO_AGENT_ID, '__auto__');
  assert.equal(peakInFlight, 1, 'maxConcurrency=1 must serialize steps for local Qwen');
  assert.deepEqual(executionOrder, ['s1', 's2', 'critic', 'synth']);
  assert.match(seenSystemPrompts.get('s1'), /\[Loaded Repo Skill: issue-tracking/, 'progressive disclosure must inject matched SKILL.md');
  assert.ok(compactStepOutput('a '.repeat(1200), 1100).includes('[compacted]'));
  assert.equal(result.plan.routerSource, 'llm');
  assert.equal(result.outputs.length, 4);
  assert.match(result.finalText, /synthesizer deliverable:/);

  // Offline degradation test (router + steps all fail -> honest labeled offline blueprint)
  const offline = await runOrchestration({
    prompt: 'Build a Telegram and Twitter/X trailer for Monsoon Lake',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    invokeLlm: async () => { throw new Error('gateway down'); }
  });
  assert.equal(offline.plan.routerSource, 'local-bm25');
  assert.match(offline.provider, /Offline/i);
  assert.match(offline.finalText, /Offline Orchestrated Draft/i);
});

test('compilePromptToFactoryGraph lights up matched L1-L4 nodes and respects Super-Admin RBAC on Sentinel', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const layers = [
    {
      layer: 1,
      nodes: [
        { id: 'sb-manhattan', name: 'Succession Manhattan Storyboarder', tag: 'Urban', desc: 'NYC' },
        { id: 'sb-monsoon', name: 'Nilaward Monsoon Storyboarder', tag: 'India', desc: 'Monsoon UPI' }
      ]
    },
    {
      layer: 2,
      nodes: [
        { id: 'sim-quadtree', name: 'Quadtree Dispatch', tag: 'Sim', desc: 'Spatial' },
        { id: 'sim-microgrid', name: 'Microgrid & UPI', tag: 'Civic', desc: 'UPI payments' },
        { id: 'ren-ue5-cesium', name: 'RTX PC UE5', tag: 'PC', desc: 'RTX' }
      ]
    },
    {
      layer: 3,
      nodes: [
        { id: 'st-story-creative', name: 'Story Creative', tag: 'Story', desc: 'Viral storylines' },
        { id: 'st-onboarding', name: 'Zero-Confusion Onboarding', tag: 'Playability', desc: 'Easy casual' }
      ]
    },
    {
      layer: 4,
      nodes: [
        { id: 'cr-sentinel', name: 'Sentinel Monitor', tag: 'ADMIN', adminOnly: true, desc: 'Root sentinel' },
        { id: 'cr-difficulty', name: 'Difficulty Gauge', tag: 'Retention', desc: 'Casual onboarding' },
        { id: 'cr-g7', name: 'Economy Gate G7', tag: 'Economy', desc: 'UPI ledger' }
      ]
    }
  ];

  const compiled = compilePromptToFactoryGraph(
    'Design a Pune monsoon UPI civic world with easy onboarding and sentinel monitoring',
    layers,
    agentCat.agents,
    skillCat.skills,
    { sentinelUnlocked: false }
  );
  assert.ok(compiled.nodeIds.includes('sb-monsoon'), 'expected L1 monsoon node');
  assert.ok(compiled.nodeIds.includes('sim-microgrid'), 'expected L2 microgrid/UPI node');
  assert.ok(compiled.nodeIds.includes('st-onboarding'), 'expected L3 onboarding node');
  assert.ok(!compiled.nodeIds.includes('cr-sentinel'), 'must NEVER auto-wire adminOnly Sentinel while locked');
  assert.ok(compiled.specialistIds.length >= 1);
});
