import test from 'node:test';
import assert from 'node:assert/strict';
import { collectAgentCatalog, collectSkillCatalog, parseSkillMarkdown } from '../scripts/studio-server.mjs';
import { sendRawStudioMessages, isRateLimitError } from '../studio/agent-chat.js';
import {
  AUTO_AGENT_ID,
  DEFAULT_KEYLESS_MAX_REQUESTS,
  DEFAULT_SERIAL_MAX_REQUESTS,
  OrchestratorPlanError,
  buildCompactCatalogManifest,
  buildRouterMessages,
  boundConversationHistory,
  buildOrchestratedStepMessages,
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

test('Fix 1: synthesis coordinator is reused when both synthesizer and producer are selected as specialists', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  // When only synthesizer is a specialist, prefer the unused producer candidate first
  const singleOverlap = validateRoutingPlan({
    mode: 'parallel',
    skills: [],
    steps: [
      { id: 's1', agent: 'synthesizer', task: 'Draft combined brief', depends_on: [] },
      { id: 's2', agent: 'social-twitter', task: 'Draft X thread', depends_on: [] }
    ]
  }, agentCat.agents, skillCat.skills, { criticGate: true, prompt: 'Ship launch brief' });
  assert.equal(singleOverlap.synthesizerAgent, 'producer');

  // When both synthesizer and producer are specialists, reuse synthesizer so Critic Gate is never the final output
  const bothUsed = validateRoutingPlan({
    mode: 'parallel',
    skills: [],
    steps: [
      { id: 's1', agent: 'producer', task: 'Break down milestone', depends_on: [] },
      { id: 's2', agent: 'synthesizer', task: 'Merge design constraints', depends_on: [] }
    ]
  }, agentCat.agents, skillCat.skills, { criticGate: true, prompt: 'Plan milestone epic' });
  assert.ok(bothUsed.criticAgent, 'expected critic gate to remain active');
  assert.equal(bothUsed.synthesizerAgent, 'synthesizer');
  assert.equal(bothUsed.steps.at(-1).role, 'synthesizer');

  const result = await runOrchestration({
    prompt: 'Plan our next release epic',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    forcedAgentIds: ['producer', 'synthesizer'],
    invokeLlm: async ({ step }) => {
      if (step.role === 'critic') return { text: 'CRITIC OBJECTION ONLY: do not return me as finalText', provider: 'Mock' };
      if (step.role === 'synthesizer') return { text: 'UNIFIED SYNTHESIZED PLAN resolving critic repair', provider: 'Mock' };
      return { text: `Specialist output from ${step.agent}`, provider: 'Mock' };
    }
  });
  assert.match(result.finalText, /UNIFIED SYNTHESIZED PLAN/);
  assert.doesNotMatch(result.finalText, /CRITIC OBJECTION ONLY/);
});

test('Fix 2: sequential plans pass ALL specialist outputs to critic and synthesizer while preserving step order', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const capturedMessages = new Map();
  const executionOrder = [];

  const result = await runOrchestration({
    prompt: 'First draft story beats, then design the economy, then pitch a TikTok teaser',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    keylessBudget: false,
    invokeLlm: async ({ kind, step, messages }) => {
      if (kind === 'route') {
        return {
          text: JSON.stringify({
            mode: 'sequential',
            skills: [],
            steps: [
              { id: 's1', agent: 'story-creative', task: 'Draft story beats', depends_on: [] },
              { id: 's2', agent: 'agent-economy-architect', task: 'Design market mechanics', depends_on: ['s1'] },
              { id: 's3', agent: 'social-tiktok', task: 'Pitch 9:16 teaser', depends_on: ['s2'] }
            ],
            rationale: 'Three-stage sequential pipeline.'
          })
        };
      }
      executionOrder.push(step.id);
      capturedMessages.set(step.id, messages);
      return { text: `DELIVERABLE_${step.id.toUpperCase()} unique marker from ${step.agent}`, provider: 'Mock' };
    }
  });

  assert.deepEqual(executionOrder, ['s1', 's2', 's3', 'critic', 'synth']);
  const criticStep = result.plan.steps.find(s => s.id === 'critic');
  const synthStep = result.plan.steps.find(s => s.id === 'synth');
  assert.deepEqual(criticStep.depends_on, ['s1', 's2', 's3']);
  assert.deepEqual(synthStep.depends_on, ['s1', 's2', 's3', 'critic']);

  const criticUserMsg = capturedMessages.get('critic')[1].content;
  const synthUserMsg = capturedMessages.get('synth')[1].content;
  for (const marker of ['DELIVERABLE_S1', 'DELIVERABLE_S2', 'DELIVERABLE_S3']) {
    assert.ok(criticUserMsg.includes(marker), `critic missing ${marker}`);
    assert.ok(synthUserMsg.includes(marker), `synth missing ${marker}`);
  }
  assert.ok(synthUserMsg.includes('DELIVERABLE_CRITIC'), 'synth must also receive critic output');
});

test('Fix 3: validateRoutingPlan preserves invalid and self depends_on edges so scheduler rejects them and triggers fallback', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  assert.throws(() => validateRoutingPlan({
    mode: 'sequential',
    skills: [],
    steps: [
      { id: 's1', agent: 'social-tiktok', task: 'Hook', depends_on: [] },
      { id: 's2', agent: 'social-reddit', task: 'Breakdown', depends_on: ['missing'] }
    ]
  }, agentCat.agents, skillCat.skills), OrchestratorPlanError);

  assert.throws(() => validateRoutingPlan({
    mode: 'sequential',
    skills: [],
    steps: [
      { id: 's1', agent: 'social-tiktok', task: 'Hook', depends_on: ['s1'] }
    ]
  }, agentCat.agents, skillCat.skills), OrchestratorPlanError);

  // In runOrchestration, invalid depends_on triggers safe local-bm25 fallback
  const fallbackRun = await runOrchestration({
    prompt: 'Launch FOGSPLIT on TikTok and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: false,
    invokeLlm: async ({ kind, step }) => {
      if (kind === 'route') {
        return {
          text: JSON.stringify({
            mode: 'sequential',
            skills: [],
            steps: [
              { id: 's1', agent: 'social-tiktok', task: 'Hook', depends_on: [] },
              { id: 's2', agent: 'social-reddit', task: 'Breakdown', depends_on: ['ghost_step'] }
            ]
          })
        };
      }
      return { text: `ok ${step.id}`, provider: 'Mock' };
    }
  });
  assert.equal(fallbackRun.plan.routerSource, 'local-bm25');
  assert.match(fallbackRun.plan.routerFallbackReason, /Invalid dependency/i);
});

test('Fix 4: skill catalog and orchestrated step messages preserve complete SKILL.md instructions while manifest stays compact', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const issueSkill = skillCat.skills.find(s => s.id === 'issue-tracking');
  assert.ok(issueSkill, 'issue-tracking skill must exist');
  assert.ok(issueSkill.body.length > 4500, `expected untruncated issue-tracking body >4500 chars, got ${issueSkill.body.length}`);
  assert.match(issueSkill.body, /Privacy & authorization boundaries/i);
  assert.match(issueSkill.body, /Execution Checklist/i);
  assert.match(issueSkill.body, /Status Update Comment Template/i);

  // Synthetic 7,000-char skill body must survive parseSkillMarkdown intact
  const tailSentinel = 'END_OF_LONG_SKILL_CHECKLIST_SENTINEL';
  const parsedLong = parseSkillMarkdown(
    `---\nname: long-skill\ndescription: Long test skill\n---\n# Long Skill\n${'Rule line.\n'.repeat(650)}${tailSentinel}`,
    { slug: 'long-skill' }
  );
  assert.ok(parsedLong.body.includes(tailSentinel), 'parseSkillMarkdown must not slice off long skill bodies');

  // Step messages inject complete skill instructions (no 1,800-char cutoff)
  const producer = agentCat.agents.find(a => a.id === 'producer') || agentCat.agents[0];
  const msgs = buildOrchestratedStepMessages({
    step: { id: 's1', role: 'specialist', agent: producer.id, task: 'Track epic' },
    agent: producer,
    matchedSkills: [issueSkill],
    userPrompt: 'Open an epic for Studio Orchestrator'
  });
  assert.ok(msgs[0].content.includes('Privacy & authorization boundaries'), 'system prompt must retain skill privacy rules');
  assert.ok(msgs[0].content.includes('Status Update Comment Template'), 'system prompt must retain end of SKILL.md');

  // Manifest remains compact for routing
  const manifest = buildCompactCatalogManifest(agentCat.agents, skillCat.skills);
  assert.ok(manifest.length < 10000, `compact manifest should remain <10K chars, got ${manifest.length}`);
});

test('Fix 5: keyless request budget caps total LLM invocations across routing, specialists, critic, and synthesis', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  // keylessBudget: true -> DEFAULT_KEYLESS_MAX_REQUESTS (4): skips LLM router, fits 3-specialist turn cleanly in <= 4 calls
  let keylessCalls = 0;
  const keylessRun = await runOrchestration({
    prompt: 'Design viral gameplay videos for TikTok, Instagram Reels, and LinkedIn and create a GitHub epic issue',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    keylessBudget: true,
    invokeLlm: async ({ kind, step }) => {
      keylessCalls++;
      assert.notEqual(kind, 'route', 'keylessBudget: true must skip the extra LLM routing call');
      return { text: `Budgeted reply from ${step.agent}`, provider: 'Mock' };
    }
  });
  assert.equal(DEFAULT_KEYLESS_MAX_REQUESTS, 4);
  assert.equal(keylessRun.requestBudget, 4);
  assert.equal(keylessRun.requestsUsed, keylessCalls);
  assert.ok(keylessCalls <= 4, `expected <=4 calls, got ${keylessCalls}`);
  assert.equal(keylessRun.plan.routerSource, 'local-bm25');
  assert.equal(keylessRun.plan.budgetAdjusted, true);
  assert.match(keylessRun.finalText, /Budgeted reply/);

  // Explicit maxRequests: 3 -> caps to 2 specialists + synth (3 calls total)
  let capped3Calls = 0;
  const run3 = await runOrchestration({
    prompt: 'Design viral videos for TikTok, Instagram, and LinkedIn',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxRequests: 3,
    invokeLlm: async ({ step }) => {
      capped3Calls++;
      return { text: `Capped3 ${step.id}`, provider: 'Mock' };
    }
  });
  assert.ok(capped3Calls <= 3, `expected <=3 calls, got ${capped3Calls}`);
  assert.equal(run3.requestsUsed, capped3Calls);
  assert.equal(run3.plan.criticAgent, null);

  // Explicit maxRequests: 1 -> single specialist (1 call total)
  let capped1Calls = 0;
  const run1 = await runOrchestration({
    prompt: 'Launch FOGSPLIT on TikTok and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxRequests: 1,
    invokeLlm: async ({ step }) => {
      capped1Calls++;
      return { text: `Single ${step.id}`, provider: 'Mock' };
    }
  });
  assert.equal(capped1Calls, 1);
  assert.equal(run1.plan.mode, 'single');

  // Default serial mode (maxConcurrency: 1) bounds a 3-specialist LLM-routed turn to <= DEFAULT_SERIAL_MAX_REQUESTS (5) instead of 6
  let serialCalls = 0;
  const serialRun = await runOrchestration({
    prompt: 'Launch FOGSPLIT across TikTok, Instagram, and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxConcurrency: 1,
    invokeLlm: async ({ kind, step }) => {
      serialCalls++;
      if (kind === 'route') {
        return {
          text: JSON.stringify({
            mode: 'parallel',
            skills: [],
            steps: [
              { id: 's1', agent: 'social-tiktok', task: 'TikTok hook', depends_on: [] },
              { id: 's2', agent: 'social-instagram', task: 'Reels cut', depends_on: [] },
              { id: 's3', agent: 'social-reddit', task: 'Reddit breakdown', depends_on: [] }
            ]
          })
        };
      }
      return { text: `Serial ${step.id}`, provider: 'Mock' };
    }
  });
  assert.equal(DEFAULT_SERIAL_MAX_REQUESTS, 5);
  assert.ok(serialCalls <= 5, `default serial orchestration must not burn 6 gateway requests, got ${serialCalls}`);
  assert.equal(serialRun.plan.budgetAdjusted, true);
});

test('Fix 6: bounded conversation history reaches specialists and synthesizer for multi-turn follow-ups', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  // Verify bounding to last 8 messages (4 exchanges) and per-message/total char caps
  const longHistory = Array.from({ length: 12 }, (_, idx) => ({
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `Turn ${idx + 1}: ` + 'x'.repeat(1600)
  }));
  const bounded = boundConversationHistory(longHistory);
  assert.ok(bounded.length <= 8, `expected <=8 history entries, got ${bounded.length}`);
  assert.ok(bounded.at(-1).content.includes('Turn 12:'), 'must preserve newest turn');
  assert.ok(bounded.reduce((sum, m) => sum + m.content.length, 0) <= 5200, 'total history chars must stay bounded');

  const hookTwoSentinel = 'HOOK_TWO_SENTINEL: Drop 12 autonomous AI agents into Manhattan with fake USD and watch Vulture corner the East River taxi surge.';
  const priorDeliverable = [
    '### Previous Hooks',
    `1. HOOK_ONE: ${'Atmospheric skyline intro beat. '.repeat(12)}`,
    `2. ${hookTwoSentinel}`,
    '3. HOOK_THREE: Live subway-to-Ferris-wheel seamless loop.'
  ].join('\n');
  assert.ok(priorDeliverable.indexOf(hookTwoSentinel) > 220, 'second hook must sit past the router 220-char excerpt');

  const seenUserPrompts = new Map();
  await runOrchestration({
    prompt: 'Shorten the second hook you wrote to under 10 words',
    agents: agentCat.agents,
    skills: skillCat.skills,
    history: [
      { role: 'user', content: 'Write 3 viral TikTok hooks for FOGSPLIT' },
      { role: 'assistant', content: priorDeliverable }
    ],
    criticGate: false,
    forcedAgentIds: ['social-tiktok', 'social-twitter'],
    invokeLlm: async ({ step, messages }) => {
      seenUserPrompts.set(step.id, messages[1].content);
      return { text: `Shortened reply from ${step.agent}`, provider: 'Mock' };
    }
  });

  assert.ok(seenUserPrompts.get('s1').includes(hookTwoSentinel), 'specialist s1 must receive full prior second hook');
  assert.ok(seenUserPrompts.get('s2').includes(hookTwoSentinel), 'specialist s2 must receive full prior second hook');
  assert.ok(seenUserPrompts.get('synth').includes(hookTwoSentinel), 'synthesizer must receive full prior second hook');
});

test('Fix 7: HTTP 429 rate-limit metadata is preserved in agent-chat transport and halts remaining orchestration steps', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  // 7a. Verify sendRawStudioMessages preserves status=429, code, retryAfter, and skips /api/agent-chat retry on gateway 429
  const originalFetch = globalThis.fetch;
  try {
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls++;
      return new Response(JSON.stringify({ error: 'queue_full' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '15' }
      });
    };

    await assert.rejects(
      () => sendRawStudioMessages({
        messages: [{ role: 'user', content: 'hello' }],
        liveMode: true,
        liveOrigin: 'http://127.0.0.1:8787'
      }),
      err => {
        assert.equal(err.status, 429);
        assert.equal(err.code, 'queue_full');
        assert.equal(err.retryAfter, 15);
        assert.equal(isRateLimitError(err), true);
        assert.match(err.message, /429/);
        assert.match(err.message, /queue_full/);
        assert.match(err.message, /15s/);
        assert.doesNotMatch(err.message, /No live AI backend responded/);
        return true;
      }
    );
    assert.equal(fetchCalls, 1, 'must not fall through to /api/agent-chat after self-hosted gateway HTTP 429');

    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'visitor_limit' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '3600' }
    });
    await assert.rejects(
      () => sendRawStudioMessages({ messages: [{ role: 'user', content: 'hello' }] }),
      err => {
        assert.equal(err.status, 429);
        assert.equal(err.code, 'visitor_limit');
        assert.equal(err.retryAfter, 3600);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  // 7b. Mid-orchestration 429 halts remaining steps cleanly and preserves completed partial outputs
  const invokedSteps = [];
  const events = [];
  const midResult = await runOrchestration({
    prompt: 'Launch FOGSPLIT on TikTok and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    forcedAgentIds: ['social-tiktok', 'social-reddit'],
    onEvent: ev => events.push(ev),
    invokeLlm: async ({ step }) => {
      invokedSteps.push(step.id);
      if (step.id === 's1') return { text: 'Completed TikTok hook draft', provider: 'Qwen3.5-9B (Self-Hosted)' };
      const err = new Error('Rate limited by Self-hosted gateway (HTTP 429 · queue_full). Retry after 15s.');
      err.status = 429;
      err.code = 'queue_full';
      err.retryAfter = 15;
      throw err;
    }
  });

  assert.deepEqual(invokedSteps, ['s1', 's2'], 'critic and synth must NOT call invokeLlm after s2 hits HTTP 429');
  assert.equal(midResult.rateLimited, true);
  assert.equal(midResult.rateLimit.status, 429);
  assert.equal(midResult.rateLimit.code, 'queue_full');
  assert.equal(midResult.rateLimit.retryAfter, 15);
  assert.deepEqual(midResult.deferredStepIds, ['critic', 'synth']);
  assert.match(midResult.provider, /HTTP 429/);
  assert.match(midResult.finalText, /HTTP 429/);
  assert.match(midResult.finalText, /queue_full/);
  assert.match(midResult.finalText, /15s/);
  assert.match(midResult.finalText, /Completed TikTok hook draft/);
  assert.doesNotMatch(midResult.finalText, /Live LLM Paused/i);
  const errEvent = events.find(e => e.type === 'step_error');
  assert.equal(errEvent?.status, 429);
  assert.equal(errEvent?.code, 'queue_full');
  assert.equal(errEvent?.retryAfter, 15);
  assert.ok(events.some(e => e.type === 'rate_limited'), 'expected rate_limited event');

  // 7c. Router-level 429 halts immediately without issuing any step calls
  let router429Calls = 0;
  const routerResult = await runOrchestration({
    prompt: 'Launch FOGSPLIT on TikTok and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    invokeLlm: async ({ kind }) => {
      router429Calls++;
      assert.equal(kind, 'route', 'must not invoke step calls after router HTTP 429');
      const err = new Error('Self-hosted gateway HTTP 429 (visitor_limit — Retry after ~1 hour (3600s).)');
      err.status = 429;
      err.code = 'visitor_limit';
      err.retryAfter = 3600;
      throw err;
    }
  });
  assert.equal(router429Calls, 1);
  assert.equal(routerResult.rateLimited, true);
  assert.equal(routerResult.rateLimit.code, 'visitor_limit');
  assert.equal(routerResult.rateLimit.retryAfter, 3600);
  assert.equal(routerResult.deferredStepIds.length, routerResult.outputs.length);
});

test('Fix 8: Prompt-to-Graph matches plural/suffix forms with word boundaries and ranks explicit requirements before capping', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const fullLayers = [
    {
      layer: 1,
      nodes: [
        { id: 'sb-manhattan', name: 'Succession Manhattan Storyboarder', tag: 'Urban Prestige', desc: 'NYC financial skylines' },
        { id: 'sb-monsoon', name: 'Nilaward Monsoon Storyboarder', tag: 'Urban India', desc: 'Monsoon flood gates' },
        { id: 'sb-parallax', name: 'Parallax L5 Habitat Storyboarder', tag: 'Hard Sci-Fi', desc: 'Orbital habitats' },
        { id: 'sb-tidebell', name: 'Tidebell Limestone Cove Storyboarder', tag: 'Acoustic Mystery', desc: 'Cave tides and bells' }
      ]
    },
    {
      layer: 2,
      nodes: [
        { id: 'sim-quadtree', name: 'Quadtree & Hungarian Dispatch Kernel', tag: '20Hz Deterministic', desc: 'Spatial routing' },
        { id: 'sim-stock', name: 'Agent Stock Market & Vickrey Auction', tag: 'Markets & Econ', desc: 'Tradeable shares' },
        { id: 'sim-microgrid', name: 'Coupled Microgrid & UPI/Khata Sim', tag: 'Civic Systems', desc: 'Merchant payments' },
        { id: 'ren-ue5-cesium', name: 'RTX PC: UE5.5 + Cesium 3D Tiles', tag: 'High-End PC', desc: 'Unreal Engine 5.5 + Cesium' }
      ]
    },
    {
      layer: 3,
      nodes: [
        { id: 'st-story-creative', name: 'Story Creative · Narrative Broker (SCRV)', tag: 'Paid Prompts', desc: 'Playable storylines' },
        { id: 'st-commissions', name: 'Agent-to-Agent Paid Storylines', tag: 'Crucible Loop', desc: 'Peer commissions' },
        { id: 'st-cast', name: 'Persistent Cast & Memory Director', tag: 'Narrative Arcs', desc: 'Faction grudges' },
        { id: 'st-onboarding', name: 'Zero-Confusion 3-Step Onboarding', tag: 'Playability', desc: 'Interactive step pauses' }
      ]
    },
    {
      layer: 4,
      nodes: [
        { id: 'cr-sentinel', name: 'Sentinel · Super-Admin Monitor', tag: 'SUPER-ADMIN ONLY', adminOnly: true, desc: 'Root diagnostics' },
        { id: 'cr-fantasy', name: 'Player Fantasy Soul Critic (GU1)', tag: 'World Magnetism', desc: 'First 3 minutes' },
        { id: 'cr-difficulty', name: 'Difficulty & Engageability Gauge (GU3)', tag: 'Retention Gate', desc: '60s graspability' },
        { id: 'cr-g7', name: 'Multi-Rail Agent Economy Gate (G7)', tag: 'Final Gate', desc: 'Double-entry parity' }
      ]
    }
  ];

  // 8a. Explicit-requirement ranking: RTX UE5 must NOT be dropped by catalog order in Layer 2
  const rtxGraph = compilePromptToFactoryGraph(
    'NYC taxi stock trading with RTX UE5',
    fullLayers,
    agentCat.agents,
    skillCat.skills
  );
  assert.ok(rtxGraph.byLayer[2].includes('ren-ue5-cesium'), `expected ren-ue5-cesium in L2, got ${rtxGraph.byLayer[2]}`);
  assert.ok(rtxGraph.byLayer[2].includes('sim-stock'), `expected sim-stock in L2, got ${rtxGraph.byLayer[2]}`);
  assert.equal(rtxGraph.byLayer[2].length, 2);
  assert.ok(rtxGraph.omittedNodeIds.includes('sim-quadtree'), 'expected lower-ranked L2 match to be surfaced in omittedNodeIds');

  const multiEngineUe5 = compilePromptToFactoryGraph(
    'NYC quadtree taxi dispatch, stock trading auctions, and UE5',
    fullLayers,
    agentCat.agents,
    skillCat.skills
  );
  assert.ok(multiEngineUe5.byLayer[2].includes('ren-ue5-cesium'), 'explicit UE5 renderer must still win an L2 slot against two multi-keyword sim matches');

  // 8b. Suffix & plural matching: onboarding, commissions, characters, engagement, payments, subways, auctions, stories
  const suffixGraph = compilePromptToFactoryGraph(
    'Build subways and auctions with paid commissions, memorable characters, and player engagement',
    fullLayers,
    agentCat.agents,
    skillCat.skills
  );
  assert.ok(suffixGraph.nodeIds.includes('sb-manhattan'), 'subways should match sb-manhattan');
  assert.ok(suffixGraph.nodeIds.includes('sim-stock'), 'auctions should match sim-stock');
  assert.ok(suffixGraph.nodeIds.includes('st-commissions'), 'commissions should match st-commissions');
  assert.ok(suffixGraph.nodeIds.includes('st-cast'), 'characters should match st-cast');
  assert.ok(suffixGraph.nodeIds.includes('cr-difficulty'), 'engagement should match cr-difficulty');

  const onboardingAndPayments = compilePromptToFactoryGraph(
    'Smooth onboarding for stories with merchant payments and tokens',
    fullLayers,
    agentCat.agents,
    skillCat.skills
  );
  assert.ok(onboardingAndPayments.nodeIds.includes('st-onboarding'), 'onboarding should match st-onboarding');
  assert.ok(onboardingAndPayments.nodeIds.includes('st-story-creative'), 'stories should match st-story-creative');
  assert.ok(onboardingAndPayments.nodeIds.includes('sim-microgrid'), 'payments should match sim-microgrid');
  assert.ok(onboardingAndPayments.nodeIds.includes('cr-g7'), 'tokens/payments should match cr-g7');

  // 8c. Word boundaries: "function" must NOT falsely match "fun" -> cr-fantasy
  const wordBoundaryGraph = compilePromptToFactoryGraph(
    'Write a deterministic pure function with zero side effects',
    fullLayers,
    agentCat.agents,
    skillCat.skills
  );
  assert.ok(!wordBoundaryGraph.nodeIds.includes('cr-fantasy'), '"function" must not falsely trigger cr-fantasy via "fun"');
});
