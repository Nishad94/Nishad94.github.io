import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectAgentCatalog, collectSkillCatalog, parseSkillMarkdown, proxyAgentChat, handleAgentChatProxy } from '../scripts/studio-server.mjs';
import { createCopilotBridge } from '../scripts/studio-copilot.mjs';
import {
  sendRawStudioMessages,
  sendCopilotPrompt,
  clearCopilotThread,
  createSerialLimiter,
  isRateLimitError,
  setSavedByokKey,
  COPILOT_MAX_PROMPT_CHARS,
  COPILOT_MAX_CONTEXT_CHARS,
  COPILOT_MAX_SYSTEM_CHARS
} from '../studio/agent-chat.js';
import { handle as handleAiProxy } from '../worker/ai-proxy.js';
import {
  AUTO_AGENT_ID,
  COPILOT_MAX_USER_CHARS,
  DEFAULT_GATEWAY_MAX_MESSAGE_CHARS,
  DEFAULT_GATEWAY_MAX_REQUEST_BYTES,
  DEFAULT_GATEWAY_MAX_REQUESTS,
  DEFAULT_KEYLESS_MAX_REQUESTS,
  DEFAULT_MAX_SPECIALISTS,
  DEFAULT_SERIAL_MAX_REQUESTS,
  OrchestratorPlanError,
  buildCompactCatalogManifest,
  buildRouterMessages,
  boundConversationHistory,
  buildOrchestratedStepMessages,
  doesAutoWireMatchActiveGraph,
  measureGatewayPayloadBytes,
  utf8ByteLength,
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

test('PR #75 review 1: gateway CORS exposes Retry-After and client parses JSON retry_after fallback', async () => {
  const req = new Request('https://w/', {
    method: 'POST',
    headers: { Origin: 'https://nishad.ai', 'CF-Connecting-IP': '1.1.1.1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'chat', messages: [{ role: 'user', content: 'hi' }] })
  });
  const env = { MAC_UPSTREAM: 'https://mac.example', ALLOWED_ORIGIN: 'https://nishad.ai' };
  const gwResp = await handleAiProxy(req, env, async () =>
    Response.json({ error: 'queue_full' }, { status: 429, headers: { 'Retry-After': '15' } })
  );
  assert.equal(gwResp.status, 429);
  assert.equal(gwResp.headers.get('Retry-After'), '15');
  assert.match(gwResp.headers.get('Access-Control-Expose-Headers') || '', /\bRetry-After\b/i);

  const denied = await handleAiProxy(new Request('https://w/', {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'chat', messages: [{ role: 'user', content: 'hi' }] })
  }), env);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('Access-Control-Expose-Headers'), null);

  // Client falls back to JSON retry_after when browser cannot read Retry-After header
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'queue_full', retry_after: 22 }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' }
    });
    await assert.rejects(
      () => sendRawStudioMessages({ messages: [{ role: 'user', content: 'hello' }] }),
      err => {
        assert.equal(err.status, 429);
        assert.equal(err.code, 'queue_full');
        assert.equal(err.retryAfter, 22);
        assert.match(err.message, /22s/);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('PR #75 review 2: admitted SSE failures after partial deltas do not fall back or overwrite text, and SSE rate-limit frames halt cleanly', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const originalFetch = globalThis.fetch;
  const makeSseResponse = body => new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8' }
  });

  try {
    // 2a. Partial delta followed by upstream_incomplete error frame -> non-retryable, carries partialText, no proxy fallback
    let fetchCalls = 0;
    const streamedDeltas = [];
    globalThis.fetch = async () => {
      fetchCalls++;
      return makeSseResponse(
        'data: {"delta":"Beat 1: Skyline flyover"}\n\n' +
        'data: {"error":"upstream_incomplete"}\n\n'
      );
    };
    await assert.rejects(
      () => sendRawStudioMessages({
        messages: [{ role: 'user', content: 'pitch trailer' }],
        liveMode: true,
        liveOrigin: 'http://127.0.0.1:8787',
        onDelta: txt => streamedDeltas.push(txt)
      }),
      err => {
        assert.equal(err.nonRetryable, true);
        assert.equal(err.code, 'upstream_incomplete');
        assert.equal(err.partialText, 'Beat 1: Skyline flyover');
        return true;
      }
    );
    assert.equal(fetchCalls, 1, 'must NOT fall back to /api/agent-chat after an admitted partial SSE failure');
    assert.deepEqual(streamedDeltas, ['Beat 1: Skyline flyover']);

    // 2b. Partial delta followed by upstream_timeout error frame -> also non-retryable with partialText
    fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls++;
      return makeSseResponse(
        'data: {"delta":"Draft opening"}\n\n' +
        'data: {"error":"upstream_timeout"}\n\n'
      );
    };
    await assert.rejects(
      () => sendRawStudioMessages({
        messages: [{ role: 'user', content: 'pitch trailer' }],
        liveMode: true,
        liveOrigin: 'http://127.0.0.1:8787'
      }),
      err => err.nonRetryable === true && err.code === 'upstream_timeout' && err.partialText === 'Draft opening'
    );
    assert.equal(fetchCalls, 1);

    // 2c. SSE rate-limit error frame -> status 429, nonRetryable, no proxy fallback, halts orchestration
    fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls++;
      return makeSseResponse('data: {"error":"queue_full","retry_after":15}\n\n');
    };
    await assert.rejects(
      () => sendRawStudioMessages({
        messages: [{ role: 'user', content: 'pitch trailer' }],
        liveMode: true,
        liveOrigin: 'http://127.0.0.1:8787'
      }),
      err => {
        assert.equal(err.status, 429);
        assert.equal(err.code, 'queue_full');
        assert.equal(err.retryAfter, 15);
        assert.equal(err.nonRetryable, true);
        return true;
      }
    );
    assert.equal(fetchCalls, 1);

    let stepCalls = 0;
    const orchRes = await runOrchestration({
      prompt: 'Launch FOGSPLIT on TikTok and Reddit',
      agents: agentCat.agents,
      skills: skillCat.skills,
      criticGate: true,
      forcedAgentIds: ['social-tiktok', 'social-reddit'],
      invokeLlm: async ({ messages }) => {
        stepCalls++;
        return sendRawStudioMessages({ messages, liveMode: true, liveOrigin: 'http://127.0.0.1:8787' });
      }
    });
    assert.equal(stepCalls, 1, 'SSE rate-limit error frame must halt remaining orchestration steps');
    assert.equal(orchRes.rateLimited, true);
    assert.equal(orchRes.rateLimit.code, 'queue_full');
    assert.equal(orchRes.rateLimit.retryAfter, 15);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('PR #75 review 3: /api/agent-chat proxy preserves upstream HTTP 429 status, code, and Retry-After', async () => {
  const attemptedUrls = [];
  const proxied = await proxyAgentChat([{ role: 'user', content: 'hello' }], {
    fetchImpl: async url => {
      attemptedUrls.push(url);
      if (url.includes(':8082')) throw new Error('ECONNREFUSED');
      if (url.includes(':8095')) {
        return new Response(JSON.stringify({ error: 'queue_full' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '15' }
        });
      }
      return new Response('should not be reached', { status: 200 });
    }
  });
  assert.equal(proxied.status, 429);
  assert.equal(proxied.retryAfter, '15');
  assert.deepEqual(JSON.parse(proxied.textBody), { error: 'queue_full' });
  assert.equal(attemptedUrls.length, 2, 'must stop trying remaining targets after upstream HTTP 429');

  // Verify sendRawStudioMessages consumes the proxy-forwarded 429 when direct gateway is unreachable
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async url => {
      if (String(url).includes('/api/agent-chat')) {
        return new Response(proxied.textBody, {
          status: proxied.status,
          headers: { 'Content-Type': proxied.contentType, 'Retry-After': proxied.retryAfter }
        });
      }
      throw new Error('direct gateway network failure');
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
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('PR #75 review 4: BYOK HTTP 429 propagates immediately without falling back to self-hosted gateway', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const originalFetch = globalThis.fetch;
  const originalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    }
  });

  try {
    setSavedByokKey('sk-test-rate-limited-key');
    const calledUrls = [];
    globalThis.fetch = async url => {
      calledUrls.push(String(url));
      if (String(url).includes('api.openai.com')) {
        return new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded', message: 'Too many requests' } }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '20' }
        });
      }
      return Response.json({ content: 'Self-hosted fallback that should NOT have been called' });
    };

    await assert.rejects(
      () => sendRawStudioMessages({ messages: [{ role: 'user', content: 'hello' }] }),
      err => {
        assert.equal(err.status, 429);
        assert.equal(err.code, 'rate_limit_exceeded');
        assert.equal(err.retryAfter, 20);
        assert.equal(err.provider, 'OpenAI');
        return true;
      }
    );
    assert.equal(calledUrls.length, 1, 'BYOK 429 must NOT fall through to self-hosted gateway');
    assert.match(calledUrls[0], /api\.openai\.com/);

    // Verify runOrchestration halts immediately on BYOK 429 without hammering the key
    calledUrls.length = 0;
    const result = await runOrchestration({
      prompt: 'Launch FOGSPLIT on TikTok and Reddit',
      agents: agentCat.agents,
      skills: skillCat.skills,
      criticGate: true,
      transport: 'byok',
      forcedAgentIds: ['social-tiktok', 'social-reddit'],
      invokeLlm: async ({ messages }) => sendRawStudioMessages({ messages })
    });
    assert.equal(calledUrls.length, 1, 'remaining orchestration steps must not retry the rate-limited BYOK key');
    assert.equal(result.rateLimited, true);
    assert.equal(result.rateLimit.code, 'rate_limit_exceeded');
    assert.equal(result.rateLimit.retryAfter, 20);
    assert.deepEqual(result.deferredStepIds, ['s2', 'critic', 'synth']);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalStorageDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalStorageDescriptor);
    } else {
      delete globalThis.localStorage;
    }
  }
});

test('PR #75 review 5: validateRoutingPlan rejects empty, whitespace, null, and non-string depends_on entries', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  for (const badDeps of [[''], ['   '], [null], [undefined], [42], ['s1', ''], ['s1', null]]) {
    assert.throws(() => validateRoutingPlan({
      mode: 'sequential',
      skills: [],
      steps: [
        { id: 's1', agent: 'social-tiktok', task: 'Hook', depends_on: [] },
        { id: 's2', agent: 'social-reddit', task: 'Breakdown', depends_on: badDeps }
      ]
    }, agentCat.agents, skillCat.skills), OrchestratorPlanError, `expected rejection for depends_on=${JSON.stringify(badDeps)}`);
  }

  // Malformed router output triggers safe local-bm25 fallback in runOrchestration
  const res = await runOrchestration({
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
              { id: 's2', agent: 'social-reddit', task: 'Breakdown', depends_on: [null] }
            ]
          })
        };
      }
      return { text: `ok ${step.id}`, provider: 'Mock' };
    }
  });
  assert.equal(res.plan.routerSource, 'local-bm25');
  assert.match(res.plan.routerFallbackReason, /Invalid dependency/i);
});

test('PR #75 review 6: buildOrchestratedStepMessages budgets complete serialized UTF-8 request under 32,768 bytes while preserving full skills', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const issueSkill = skillCat.skills.find(s => s.id === 'issue-tracking');
  const producer = agentCat.agents.find(a => a.id === 'producer') || agentCat.agents[0];

  // Multi-byte UTF-8 emojis (4 bytes/glyph) + Devanagari (3 bytes/char) + 4 upstream outputs + optional context
  const heavyMultiByteHistory = Array.from({ length: 8 }, (_, idx) => ({
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `Turn ${idx + 1}: ` + 'पुणे मेट्रो 🚀🔥— '.repeat(120)
  }));
  const heavyUpstream = Array.from({ length: 4 }, (_, idx) => ({
    agentId: `spec-${idx + 1}`,
    agentName: `Specialist ${idx + 1}`,
    role: idx === 3 ? 'critic' : 'specialist',
    text: `UPSTREAM_${idx + 1}: ` + 'पुणे शहर 🌊⚡ '.repeat(130)
  }));
  const largeContext = '[Studio Context]\n' + 'Workspace detail line with unicode — ★ '.repeat(140);

  // Confirm raw unbudgeted components would far exceed 32,768 UTF-8 bytes
  const rawBytes = utf8ByteLength(
    issueSkill.body
    + largeContext
    + heavyMultiByteHistory.map(m => m.content).join('')
    + heavyUpstream.map(u => u.text).join('')
  );
  assert.ok(rawBytes > DEFAULT_GATEWAY_MAX_REQUEST_BYTES, `expected raw test data > 32768 bytes, got ${rawBytes}`);

  const messages = buildOrchestratedStepMessages({
    step: { id: 'synth', role: 'synthesizer', agent: producer.id, task: 'Merge all Pune launch deliverables cleanly' },
    agent: producer,
    matchedSkills: [issueSkill],
    upstreamOutputs: heavyUpstream,
    userPrompt: 'Finalize the Pune epic launch plan and shorten hook 2',
    studioContextText: largeContext,
    history: heavyMultiByteHistory,
    transport: 'keyless'
  });

  const payloadBytes = measureGatewayPayloadBytes(messages);
  assert.ok(payloadBytes <= DEFAULT_GATEWAY_MAX_REQUEST_BYTES, `serialized payload ${payloadBytes} exceeds 32768 bytes`);
  assert.ok(messages[0].content.length <= DEFAULT_GATEWAY_MAX_MESSAGE_CHARS);
  assert.ok(messages[1].content.length <= DEFAULT_GATEWAY_MAX_MESSAGE_CHARS);
  assert.ok(messages[0].content.includes('Privacy & authorization boundaries'), 'full skill privacy rules must survive byte budgeting');
  assert.ok(messages[0].content.includes('Status Update Comment Template'), 'full skill checklist tail must survive byte budgeting');
  assert.ok(messages[1].content.includes('Finalize the Pune epic launch plan'), 'current user prompt must remain intact');
});

test('PR #75 review 7: transport-aware Copilot budget keeps user prompt <= 4,000 chars while reserving room for task and upstream outputs', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const tiktok = agentCat.agents.find(a => a.id === 'social-tiktok') || agentCat.agents[0];
  const synth = agentCat.agents.find(a => a.id === 'synthesizer') || agentCat.agents[0];

  // 7a. Four retained 1,100-char replies + short follow-up -> stays <= 4,000 chars and keeps newest deliverable + prompt
  const fourLongReplies = [
    { role: 'assistant', content: 'REPLY_1_OLDEST ' + 'a'.repeat(1085) },
    { role: 'assistant', content: 'REPLY_2 ' + 'b'.repeat(1090) },
    { role: 'assistant', content: 'REPLY_3 ' + 'c'.repeat(1090) },
    { role: 'assistant', content: 'REPLY_4_NEWEST_HOOK_TARGET ' + 'd'.repeat(1070) }
  ];
  const specialistMsgs = buildOrchestratedStepMessages({
    step: { id: 's1', role: 'specialist', agent: tiktok.id, task: 'Shorten the second hook to under 10 words' },
    agent: tiktok,
    userPrompt: 'Shorten the second hook you wrote',
    history: fourLongReplies,
    transport: 'copilot'
  });
  assert.equal(COPILOT_MAX_USER_CHARS, 4000);
  assert.ok(specialistMsgs[1].content.length <= 4000, `Copilot user prompt exceeded 4000 chars: ${specialistMsgs[1].content.length}`);
  assert.ok(specialistMsgs[1].content.includes('Shorten the second hook you wrote'));
  assert.ok(specialistMsgs[1].content.includes('REPLY_4_NEWEST_HOOK_TARGET'), 'must retain newest history turn');

  // 7b. Synthesizer step with 3 long specialist outputs + critic + 4 long history replies + long prompt -> reserves room for task & upstream outputs
  const fourUpstreams = [
    { agentId: 'social-tiktok', agentName: 'TikTok', role: 'specialist', text: 'TIKTOK_UPSTREAM_MARKER ' + 't'.repeat(1080) },
    { agentId: 'social-reddit', agentName: 'Reddit', role: 'specialist', text: 'REDDIT_UPSTREAM_MARKER ' + 'r'.repeat(1080) },
    { agentId: 'social-twitter', agentName: 'Twitter', role: 'specialist', text: 'TWITTER_UPSTREAM_MARKER ' + 'x'.repeat(1080) },
    { agentId: 'growth-strategist', agentName: 'Growth', role: 'critic', text: 'CRITIC_UPSTREAM_MARKER ' + 'g'.repeat(1080) }
  ];
  const synthMsgs = buildOrchestratedStepMessages({
    step: { id: 'synth', role: 'synthesizer', agent: synth.id, task: 'Synthesize all 3 specialists and critic repair into one launch plan' },
    agent: synth,
    upstreamOutputs: fourUpstreams,
    userPrompt: 'Launch FOGSPLIT across TikTok, Reddit, and Twitter. ' + 'Extra brief context. '.repeat(90),
    history: fourLongReplies,
    transport: 'copilot'
  });
  assert.ok(synthMsgs[1].content.length <= 4000, `Copilot synth user prompt exceeded 4000 chars: ${synthMsgs[1].content.length}`);
  assert.ok(synthMsgs[1].content.includes('Synthesize all 3 specialists'), 'assigned sub-task must be preserved');
  for (const marker of ['TIKTOK_UPSTREAM_MARKER', 'REDDIT_UPSTREAM_MARKER', 'TWITTER_UPSTREAM_MARKER', 'CRITIC_UPSTREAM_MARKER']) {
    assert.ok(synthMsgs[1].content.includes(marker), `Copilot synth prompt must preserve ${marker}`);
  }
});

test('PR #75 review 8: request budgets follow actual transport (exempt Copilot, retain keyless cap on BYOK fallback)', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  // 8a. Explicit transport: 'copilot' with maxConcurrency: 1 keeps Critic Gate on 3-specialist turns and caps user msgs <= 4000 chars
  const copilotSteps = [];
  let copilotRouterCalled = false;
  const copilotResult = await runOrchestration({
    prompt: 'Design viral gameplay videos for TikTok, Instagram Reels, and LinkedIn',
    agents: agentCat.agents,
    skills: skillCat.skills,
    history: Array.from({ length: 4 }, (_, i) => ({ role: 'assistant', content: `Prior_${i} ` + 'h'.repeat(1090) })),
    criticGate: true,
    maxConcurrency: 1,
    transport: 'copilot',
    invokeLlm: async ({ kind, step, messages }) => {
      if (kind === 'route') {
        copilotRouterCalled = true;
        throw new Error('Copilot should skip LLM router');
      }
      assert.ok(messages[1].content.length <= 4000, `Copilot step ${step.id} exceeded 4000 chars: ${messages[1].content.length}`);
      copilotSteps.push(step.id);
      return { text: `Copilot reply for ${step.id}`, provider: 'GitHub Copilot' };
    }
  });
  assert.equal(copilotRouterCalled, false);
  assert.equal(copilotResult.transport, 'copilot');
  assert.equal(copilotResult.requestBudget, null);
  assert.ok(copilotResult.plan.criticAgent, 'Copilot must NOT drop Critic Gate on 3-specialist turns');
  assert.equal(copilotSteps.length, 5, 'expected 3 specialists + critic + synth = 5 Copilot steps');
  assert.ok(copilotSteps.includes('critic'));

  // 8b. Legacy Copilot caller (omitted transport, maxConcurrency: 1, local router stub throw) auto-detects Copilot & keeps Critic Gate
  const legacySteps = [];
  const legacyCopilot = await runOrchestration({
    prompt: 'Design viral gameplay videos for TikTok, Instagram Reels, and LinkedIn',
    agents: agentCat.agents,
    skills: skillCat.skills,
    history: Array.from({ length: 4 }, (_, i) => ({ role: 'assistant', content: `LegacyPrior_${i} ` + 'z'.repeat(1090) })),
    criticGate: true,
    maxConcurrency: 1,
    invokeLlm: async ({ kind, step, messages }) => {
      if (kind === 'route') throw new Error('Using fast local BM25 router for Copilot text bridge');
      assert.ok(messages[1].content.length <= 4000, `Legacy Copilot step ${step.id} exceeded 4000 chars`);
      legacySteps.push(step.id);
      return { text: `Legacy Copilot ${step.id}`, provider: 'GitHub Copilot' };
    }
  });
  assert.equal(legacyCopilot.transport, 'copilot');
  assert.equal(legacyCopilot.requestBudget, null);
  assert.ok(legacyCopilot.plan.criticAgent, 'legacy Copilot bridge stub must not count against keyless cap or drop Critic Gate');
  assert.equal(legacySteps.length, 5);

  // 8c. BYOK falling back to keyless Qwen at router stage retains the 5-request keyless cap (never 6 calls)
  let byokFallbackRouterCalls = 0;
  const byokRouterFallback = await runOrchestration({
    prompt: 'Launch FOGSPLIT across TikTok, Instagram, and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxConcurrency: 3,
    transport: 'byok',
    invokeLlm: async ({ kind, step }) => {
      byokFallbackRouterCalls++;
      if (kind === 'route') {
        return {
          text: JSON.stringify({
            mode: 'parallel',
            skills: [],
            steps: [
              { id: 's1', agent: 'social-tiktok', task: 'TikTok hook', depends_on: [] },
              { id: 's2', agent: 'social-instagram', task: 'Reels cut', depends_on: [] },
              { id: 's3', agent: 'social-reddit', task: 'Reddit post', depends_on: [] }
            ]
          }),
          provider: 'Qwen3.5-9B (Self-Hosted)'
        };
      }
      return { text: `Fallback Qwen reply ${step.id}`, provider: 'Qwen3.5-9B (Self-Hosted)' };
    }
  });
  assert.equal(DEFAULT_GATEWAY_MAX_REQUESTS, 5);
  assert.equal(byokRouterFallback.transport, 'keyless');
  assert.equal(byokRouterFallback.requestBudget, 5);
  assert.ok(byokFallbackRouterCalls <= 5, `BYOK fallback to keyless must stay <= 5 calls, got ${byokFallbackRouterCalls}`);
  assert.match(byokRouterFallback.finalText, /Fallback Qwen reply synth/);

  // 8d. BYOK falling back to keyless Qwen mid-run (during Wave 1) also caps total keyless gateway calls <= 5 and still synthesizes
  let midFallbackCalls = 0;
  const byokMidFallback = await runOrchestration({
    prompt: 'Launch FOGSPLIT across TikTok, Instagram, and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxConcurrency: 3,
    transport: 'byok',
    invokeLlm: async ({ kind, step }) => {
      midFallbackCalls++;
      if (kind === 'route') {
        // Router without BYOK provider tag (e.g. untagged fallback)
        return {
          text: JSON.stringify({
            mode: 'parallel',
            skills: [],
            steps: [
              { id: 's1', agent: 'social-tiktok', task: 'TikTok hook', depends_on: [] },
              { id: 's2', agent: 'social-instagram', task: 'Reels cut', depends_on: [] },
              { id: 's3', agent: 'social-reddit', task: 'Reddit post', depends_on: [] }
            ]
          })
        };
      }
      return { text: `MidFallback ${step.id}`, provider: 'Qwen3.5-9B (Self-Hosted)' };
    }
  });
  assert.equal(byokMidFallback.transport, 'keyless');
  assert.ok(midFallbackCalls <= 5, `mid-run BYOK->keyless fallback must stay <= 5 calls, got ${midFallbackCalls}`);
  assert.match(byokMidFallback.finalText, /MidFallback synth/);
});

test('PR #75 review round 2 (1/3): Copilot Re-run with forcedAgentIds passes transport and enforces 4,000-char bridge budget', async () => {
  const { readFile } = await import('node:fs/promises');
  const appSource = await readFile(new URL('../studio/app.js', import.meta.url), 'utf8');
  assert.match(
    appSource,
    /const transport = copilot \? 'copilot' : getSavedByokKey\(\) \? 'byok' : 'keyless';[\s\S]{0,400}runOrchestration\(\{[\s\S]{0,400}\btransport,/m,
    'studio/app.js handleAutoOrchestratedSend must pass explicit transport for both ordinary sends and forcedAgentIds re-runs'
  );

  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const longHistory = Array.from({ length: 4 }, (_, i) => ({
    role: 'assistant',
    content: `RerunHistory_${i} ` + 'x'.repeat(1090)
  }));
  const seenSteps = [];
  const rerun = await runOrchestration({
    prompt: 'Shorten the second hook for TikTok, Instagram, and LinkedIn',
    agents: agentCat.agents,
    skills: skillCat.skills,
    history: longHistory,
    criticGate: true,
    maxConcurrency: 1,
    transport: 'copilot',
    forcedAgentIds: ['social-tiktok', 'social-instagram', 'social-linkedin'],
    invokeLlm: async ({ kind, step, messages }) => {
      assert.notEqual(kind, 'route');
      assert.ok(
        messages[1].content.length <= 4000,
        `Copilot Re-run step ${step.id} exceeded 4000 chars: ${messages[1].content.length}`
      );
      seenSteps.push(step.id);
      return { text: `Copilot rerun ${step.id} ` + 'y'.repeat(1050), provider: 'GitHub Copilot' };
    }
  });
  assert.equal(rerun.transport, 'copilot');
  assert.equal(rerun.requestBudget, null);
  assert.ok(rerun.plan.criticAgent, 'Copilot Re-run with 3 specialists must retain Critic Gate');
  assert.equal(seenSteps.length, 5, 'expected 3 specialists + critic + synth on Copilot Re-run');
});

test('PR #75 review round 2 (2/3): rejected router JSON/DAG is counted once so 3-specialist fallback keeps all 3 specialists under 5-request budget', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  let totalCalls = 0;
  const executedAgents = [];

  const result = await runOrchestration({
    prompt: 'Design viral gameplay videos for TikTok, Instagram Reels, and LinkedIn',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxConcurrency: 1,
    transport: 'keyless',
    invokeLlm: async ({ kind, step }) => {
      totalCalls++;
      if (kind === 'route') {
        // Valid transport response, but malformed dependency rejected by validateRoutingPlan()
        return {
          text: JSON.stringify({
            mode: 'sequential',
            skills: [],
            steps: [
              { id: 's1', agent: 'social-tiktok', task: 'Hook', depends_on: [] },
              { id: 's2', agent: 'social-instagram', task: 'Reels', depends_on: ['missing_dep'] }
            ]
          })
        };
      }
      executedAgents.push(step.agent);
      return { text: `Step output from ${step.agent}`, provider: 'Qwen3.5-9B (Self-Hosted)' };
    }
  });

  assert.equal(result.plan.routerSource, 'local-bm25');
  assert.equal(result.requestBudget, 5);
  assert.equal(result.requestsUsed, 5, 'router must be counted once (1 router + 3 specialists + 1 synth = 5)');
  assert.equal(totalCalls, 5);
  assert.equal(result.plan.specialistIds.length, 3, 'all 3 specialists must survive fallback without double-counting router');
  assert.equal(result.plan.criticAgent, null, 'only optional Critic Gate should be dropped to fit 5 requests');
  assert.equal(executedAgents.length, 4, 'expected 3 specialists + 1 synthesizer');
});

test('PR #75 review round 2 (3/3): runOrchestration preserves err.partialText after stream interruption instead of overwriting with offline persona draft', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const originalFetch = globalThis.fetch;

  try {
    // 3a. Single-specialist SSE stream interrupted mid-reply with upstream_incomplete -> finalText retains partial text
    globalThis.fetch = async () => new Response(
      'data: {"delta":"Beat 1: Skyline flyover over Manhattan at dusk."}\n\n' +
      'data: {"error":"upstream_incomplete"}\n\n',
      { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } }
    );
    const events = [];
    const singlePartial = await runOrchestration({
      prompt: 'Pitch a TikTok hook for FOGSPLIT',
      agents: agentCat.agents,
      skills: skillCat.skills,
      criticGate: false,
      forcedAgentIds: ['social-tiktok'],
      onEvent: ev => events.push(ev),
      invokeLlm: async ({ messages, onDelta }) =>
        sendRawStudioMessages({ messages, liveMode: true, liveOrigin: 'http://127.0.0.1:8787', onDelta })
    });

    assert.equal(singlePartial.outputs[0].partial, true);
    assert.equal(singlePartial.outputs[0].errorCode, 'upstream_incomplete');
    assert.match(singlePartial.finalText, /Beat 1: Skyline flyover over Manhattan at dusk\./);
    assert.match(singlePartial.finalText, /Stream interrupted:.*upstream_incomplete/i);
    assert.doesNotMatch(singlePartial.finalText, /Offline Draft|live LLM paused/i);
    assert.match(singlePartial.provider, /Partial · upstream_incomplete/);
    assert.doesNotMatch(singlePartial.provider, /Offline Orchestrated Draft/i);
    const stepDone = events.find(e => e.type === 'step_done');
    assert.match(stepDone?.record?.text || '', /Beat 1: Skyline flyover over Manhattan at dusk\./);

    // 3b. Multi-specialist run where s1 streams partial text before upstream_timeout -> synth receives preserved partial text
    let synthUserMsg = '';
    const multiPartial = await runOrchestration({
      prompt: 'Launch FOGSPLIT on TikTok and Reddit',
      agents: agentCat.agents,
      skills: skillCat.skills,
      criticGate: false,
      forcedAgentIds: ['social-tiktok', 'social-reddit'],
      invokeLlm: async ({ step, messages }) => {
        if (step.id === 's1') {
          const err = new Error('Stream error (upstream_timeout)');
          err.code = 'upstream_timeout';
          err.provider = 'Self-hosted gateway';
          err.nonRetryable = true;
          err.partialText = 'TIKTOK_PARTIAL_HOOK_KEPT: Drop 12 AI agents into NYC.';
          throw err;
        }
        if (step.id === 'synth') {
          synthUserMsg = messages[1].content;
          return { text: 'Synthesized plan incorporating partial TikTok hook + Reddit breakdown', provider: 'Qwen3.5-9B (Self-Hosted)' };
        }
        return { text: 'Complete Reddit engineering showcase draft', provider: 'Qwen3.5-9B (Self-Hosted)' };
      }
    });
    const s1Record = multiPartial.outputs.find(o => o.stepId === 's1');
    assert.equal(s1Record.partial, true);
    assert.match(s1Record.text, /TIKTOK_PARTIAL_HOOK_KEPT/);
    assert.match(s1Record.text, /upstream_timeout/);
    assert.doesNotMatch(s1Record.text, /Offline Draft/i);
    assert.ok(synthUserMsg.includes('TIKTOK_PARTIAL_HOOK_KEPT'), 'synthesizer must receive preserved partial specialist text');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('PR #75 review round 3 (r4973361375): BYOK failing over to gateway SSE errors activates 5-request keyless cap and counts admitted gateway calls exactly once', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const originalFetch = globalThis.fetch;
  const originalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    }
  });

  try {
    setSavedByokKey('sk-test-failing-byok-key');

    // Case A: Router BYOK fails -> fallback self-hosted gateway admits SSE stream then emits upstream_timeout
    // Must activate keyless 5-request cap immediately and count the admitted router gateway call exactly once
    // (1 router timeout + 3 specialists + 1 synth = 5 gateway calls total; Critic Gate dropped, never 6 calls)
    let routerCaseGatewayCalls = 0;
    globalThis.fetch = async url => {
      if (String(url).includes('api.openai.com')) {
        return new Response(JSON.stringify({ error: { message: 'OpenAI upstream 500' } }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      routerCaseGatewayCalls++;
      if (routerCaseGatewayCalls === 1) {
        return new Response(
          'data: {"delta":"{\\"mode\\":"}\n\n' +
          'data: {"error":"upstream_timeout"}\n\n',
          { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } }
        );
      }
      return Response.json({ content: `Gateway reply #${routerCaseGatewayCalls}` });
    };

    const routerFallbackRes = await runOrchestration({
      prompt: 'Design viral gameplay videos for TikTok, Instagram Reels, and LinkedIn',
      agents: agentCat.agents,
      skills: skillCat.skills,
      criticGate: true,
      maxConcurrency: 3,
      transport: 'byok',
      invokeLlm: async ({ messages, onDelta }) => sendRawStudioMessages({ messages, onDelta })
    });

    assert.equal(routerFallbackRes.transport, 'keyless');
    assert.equal(routerFallbackRes.requestBudget, 5);
    assert.equal(routerCaseGatewayCalls, 5, `expected exactly 5 gateway calls (1 router SSE timeout + 3 specialists + 1 synth), got ${routerCaseGatewayCalls}`);
    assert.equal(routerFallbackRes.requestsUsed, 5);
    assert.equal(routerFallbackRes.plan.specialistIds.length, 3, 'all 3 specialists must remain intact when router gateway call is counted once');
    assert.equal(routerFallbackRes.plan.criticAgent, null, 'Critic Gate must be dropped to stay within 5 gateway calls');
    assert.match(routerFallbackRes.finalText, /Gateway reply #5/);

    // Case B: Router succeeded on BYOK, then all 3 Wave-1 steps fail BYOK and hit gateway SSE upstream_timeout/upstream_incomplete
    // Every admitted gateway SSE failure must activate the 5-request keyless cap and count exactly once
    // (3 Wave-1 gateway SSE failures + 1 critic + 1 synth = 5 gateway calls total; partial text preserved)
    let byokRouterStepGatewayCalls = 0;
    globalThis.fetch = async url => {
      if (String(url).includes('api.openai.com')) {
        return new Response(JSON.stringify({ error: { message: 'OpenAI 502' } }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      byokRouterStepGatewayCalls++;
      if (byokRouterStepGatewayCalls <= 3) {
        return new Response(
          `data: {"delta":"PARTIAL_W1_${byokRouterStepGatewayCalls}: Manhattan skyline sweep."}\n\n` +
          'data: {"error":"upstream_timeout"}\n\n',
          { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } }
        );
      }
      return Response.json({ content: `Gateway post-W1 reply #${byokRouterStepGatewayCalls}` });
    };

    const byokRouterThenStepErrors = await runOrchestration({
      prompt: 'Launch FOGSPLIT across TikTok, Instagram, and Reddit',
      agents: agentCat.agents,
      skills: skillCat.skills,
      criticGate: true,
      maxConcurrency: 3,
      transport: 'byok',
      invokeLlm: async ({ kind, messages, onDelta }) => {
        if (kind === 'route') {
          return {
            text: JSON.stringify({
              mode: 'parallel',
              skills: [],
              steps: [
                { id: 's1', agent: 'social-tiktok', task: 'TikTok hook', depends_on: [] },
                { id: 's2', agent: 'social-instagram', task: 'Reels cut', depends_on: [] },
                { id: 's3', agent: 'social-reddit', task: 'Reddit post', depends_on: [] }
              ]
            }),
            provider: 'OpenAI gpt-4o-mini (BYOK)'
          };
        }
        return sendRawStudioMessages({ messages, onDelta });
      }
    });

    assert.equal(byokRouterThenStepErrors.transport, 'keyless');
    assert.equal(byokRouterThenStepErrors.requestBudget, 5);
    assert.equal(byokRouterStepGatewayCalls, 5, '3 Wave-1 admitted gateway SSE timeouts + 1 critic + 1 synth = exactly 5 gateway calls');
    assert.equal(byokRouterThenStepErrors.outputs.filter(o => o.partial).length, 3, 'all 3 Wave-1 partial replies preserved');
    assert.match(byokRouterThenStepErrors.finalText, /Gateway post-W1 reply #5/);

    // Case C: Untagged router + Wave-1 s1 gateway SSE upstream_timeout with partial text -> 1 router + 3 Wave-1 + 1 synth = 5 (critic skipped, never 6)
    let caseCGatewayCalls = 0;
    globalThis.fetch = async url => {
      if (String(url).includes('api.openai.com')) {
        return new Response(JSON.stringify({ error: { message: 'OpenAI 502' } }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      caseCGatewayCalls++;
      if (caseCGatewayCalls === 1) {
        return new Response(
          'data: {"delta":"PARTIAL_STEP_SSE: Skyline to Ferris wheel loop."}\n\n' +
          'data: {"error":"upstream_timeout"}\n\n',
          { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } }
        );
      }
      return Response.json({ content: `CaseC gateway #${caseCGatewayCalls}` });
    };

    const caseC = await runOrchestration({
      prompt: 'Launch FOGSPLIT across TikTok, Instagram, and Reddit',
      agents: agentCat.agents,
      skills: skillCat.skills,
      criticGate: true,
      maxConcurrency: 3,
      transport: 'byok',
      invokeLlm: async ({ kind, messages, onDelta }) => {
        if (kind === 'route') {
          return {
            text: JSON.stringify({
              mode: 'parallel',
              skills: [],
              steps: [
                { id: 's1', agent: 'social-tiktok', task: 'TikTok hook', depends_on: [] },
                { id: 's2', agent: 'social-instagram', task: 'Reels cut', depends_on: [] },
                { id: 's3', agent: 'social-reddit', task: 'Reddit post', depends_on: [] }
              ]
            })
          };
        }
        return sendRawStudioMessages({ messages, onDelta });
      }
    });

    assert.equal(caseC.transport, 'keyless');
    assert.equal(caseC.requestBudget, 5);
    assert.equal(caseCGatewayCalls, 4, '1 untagged router + 3 Wave-1 gateway calls (including 1 SSE timeout) + 1 synth = 5 total (4 fetch calls), critic skipped');
    const cS1 = caseC.outputs.find(o => o.stepId === 's1');
    assert.equal(cS1.partial, true);
    assert.equal(cS1.errorCode, 'upstream_timeout');
    assert.match(cS1.text, /PARTIAL_STEP_SSE: Skyline to Ferris wheel loop\./);
    assert.equal(caseC.outputs.find(o => o.stepId === 'critic')?.budgetDeferred, true, 'Critic Gate must be skipped to stay within 5-request keyless cap');
    assert.match(caseC.finalText, /CaseC gateway #4/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalStorageDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalStorageDescriptor);
    } else {
      delete globalThis.localStorage;
    }
  }
});

test('PR #75 review round 4 (r4973427117): oversized skills throw OrchestratorPlanError instead of silently truncating skill or ORCHESTRATION ROLE instructions', async () => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const producer = agentCat.agents.find(a => a.id === 'producer') || agentCat.agents[0];
  const issueSkill = skillCat.skills.find(s => s.id === 'issue-tracking');

  // 1. A 22K-char ASCII skill fits 32KB byte budget but exceeds the 20,000-char per-message limit -> must throw OrchestratorPlanError
  const oversizedAsciiSkill = {
    id: 'giant-ascii-skill',
    name: 'giant-ascii-skill',
    path: '.github/skills/giant-ascii-skill/SKILL.md',
    description: 'Oversized ASCII skill',
    body: 'Rule line.\n'.repeat(2200) + 'PRIVACY_TAIL_SENTINEL: Never expose credentials.'
  };
  assert.ok(oversizedAsciiSkill.body.length > DEFAULT_GATEWAY_MAX_MESSAGE_CHARS);
  assert.ok(utf8ByteLength(oversizedAsciiSkill.body) < DEFAULT_GATEWAY_MAX_REQUEST_BYTES);

  assert.throws(
    () => buildOrchestratedStepMessages({
      step: { id: 'synth', role: 'synthesizer', agent: producer.id, task: 'Synthesize final plan' },
      agent: producer,
      matchedSkills: [oversizedAsciiSkill],
      userPrompt: 'Ship release',
      transport: 'keyless'
    }),
    err => {
      assert.ok(err instanceof OrchestratorPlanError);
      assert.match(err.message, /giant-ascii-skill/);
      assert.match(err.message, /per-message limit/i);
      return true;
    }
  );

  // 2. A multi-byte UTF-8 skill (<20,000 chars, >32,768 UTF-8 bytes) -> must throw OrchestratorPlanError instead of byte-slicing skills
  const oversizedUtf8Skill = {
    id: 'giant-utf8-skill',
    name: 'giant-utf8-skill',
    path: '.github/skills/giant-utf8-skill/SKILL.md',
    description: 'Oversized UTF-8 skill',
    body: 'पुणे नियम 🚀 '.repeat(1200) + 'UTF8_PRIVACY_TAIL'
  };
  assert.ok(oversizedUtf8Skill.body.length < DEFAULT_GATEWAY_MAX_MESSAGE_CHARS);
  assert.ok(utf8ByteLength(oversizedUtf8Skill.body) > DEFAULT_GATEWAY_MAX_REQUEST_BYTES);

  assert.throws(
    () => buildOrchestratedStepMessages({
      step: { id: 's1', role: 'specialist', agent: producer.id, task: 'Apply skill' },
      agent: producer,
      matchedSkills: [oversizedUtf8Skill],
      userPrompt: 'Plan Pune rollout',
      transport: 'keyless'
    }),
    err => {
      assert.ok(err instanceof OrchestratorPlanError);
      assert.match(err.message, /giant-utf8-skill/);
      assert.match(err.message, /request byte limit/i);
      return true;
    }
  );

  // 3. runOrchestration rejects oversized skills BEFORE calling invokeLlm and propagates OrchestratorPlanError (never offline draft)
  let invokeCount = 0;
  await assert.rejects(
    () => runOrchestration({
      prompt: 'Launch FOGSPLIT on TikTok and Reddit',
      agents: agentCat.agents,
      skills: [...skillCat.skills, oversizedAsciiSkill],
      criticGate: true,
      maxConcurrency: 3,
      transport: 'byok',
      forcedAgentIds: ['social-tiktok', 'social-reddit'],
      forcedSkillIds: ['giant-ascii-skill'],
      invokeLlm: async () => {
        invokeCount++;
        return { text: 'should never be invoked', provider: 'Mock' };
      }
    }),
    err => {
      assert.ok(err instanceof OrchestratorPlanError);
      assert.match(err.message, /giant-ascii-skill/);
      return true;
    }
  );
  assert.equal(invokeCount, 0, 'invokeLlm must NEVER be called when selected skill exceeds transport limits');

  // 4. Valid 8.3 KB issue-tracking skill stays 100% intact together with ORCHESTRATION ROLE even under heavy optional context/history
  const validMsgs = buildOrchestratedStepMessages({
    step: { id: 'synth', role: 'synthesizer', agent: producer.id, task: 'Synthesize unified plan' },
    agent: producer,
    matchedSkills: [issueSkill],
    studioContextText: '[Optional Context]\n' + 'Workspace noise. '.repeat(400),
    history: Array.from({ length: 8 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `Turn ${i}: ` + 'पुणे 🚀 '.repeat(120) })),
    userPrompt: 'Open an epic issue for Pune launch',
    transport: 'keyless'
  });
  assert.ok(validMsgs[0].content.includes(issueSkill.body), 'complete issue-tracking skill body must remain 100% intact');
  assert.ok(validMsgs[0].content.includes('ORCHESTRATION ROLE: Final Synthesizer.'), 'ORCHESTRATION ROLE must remain 100% intact');
  assert.ok(measureGatewayPayloadBytes(validMsgs) <= DEFAULT_GATEWAY_MAX_REQUEST_BYTES);
});

test('Issue #71 (Findings 1-3): end-to-end Copilot orchestration forwards roles & skills, stays within 4000/2000-char limits, and clears only orchestration scope', async t => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const dir = await mkdtemp(join(tmpdir(), 'studio-issue71-copilot-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const bridgeInputs = [];
  const handle = createCopilotBridge(dir, async (input, signal, emit) => {
    bridgeInputs.push(structuredClone(input));
    const reply = `Copilot ${input.orchestration?.role || 'direct'} output ` + 'X'.repeat(1300);
    emit(reply);
    return reply;
  });

  const server = createServer((req, res) => handle(req, res, {
    ownerSignal: new AbortController().signal,
    agents: agentCat.agents,
    skills: skillCat.skills,
    readJson: async () => JSON.parse(Buffer.concat(await Array.fromAsync(req)))
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = typeof input === 'string' && input.startsWith('/') ? `${baseUrl}${input}` : input;
    return originalFetch(url, init);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  // Pre-seed a direct chat on social-tiktok so we verify zero cross-contamination
  const tiktokAgent = agentCat.agents.find(a => a.id === 'social-tiktok');
  await sendCopilotPrompt({ agent: tiktokAgent, prompt: 'Direct TikTok chat turn' });

  // 4,000-char composer input + 3 specialists + Critic Gate + Synthesizer + issue-tracking skill + >2,000-char Studio context
  const maxPrompt = 'Plan a viral TikTok, Instagram Reels, and Reddit launch epic with GitHub issue tracking. ' + 'Brief detail. '.repeat(300);
  const fourKPrompt = maxPrompt.slice(0, 4000);
  assert.equal(fourKPrompt.length, 4000);
  const oversizedFactoryNames = Array.from({ length: 120 }, (_, i) => `Custom Super Long Node Factory Module #${i + 1}`);

  const result = await runOrchestration({
    prompt: fourKPrompt,
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxConcurrency: 1,
    transport: 'copilot',
    forcedAgentIds: ['social-tiktok', 'social-instagram', 'social-reddit'],
    forcedSkillIds: ['issue-tracking'],
    invokeLlm: async ({ kind, step, agent, skillIds = [], messages, signal, onDelta }) => {
      assert.notEqual(kind, 'route');
      const userMsg = messages.find(m => m.role === 'user')?.content || fourKPrompt;
      assert.ok(userMsg.length <= COPILOT_MAX_PROMPT_CHARS, `step ${step.id} userMsg exceeded 4000: ${userMsg.length}`);
      return sendCopilotPrompt({
        agent,
        prompt: userMsg,
        orchestration: { scope: 'auto', role: step.role, skillIds },
        includeContext: true,
        factoryActiveNames: oversizedFactoryNames,
        signal,
        onDelta
      });
    }
  });

  // Every step must succeed via Copilot (zero HTTP 400, zero offline fallback)
  assert.equal(result.outputs.length, 5, 'expected 3 specialists + critic + synthesizer');
  assert.ok(result.outputs.every(o => !o.offline && o.provider === 'GitHub Copilot'), 'no step should fall back to offline draft');

  // Verify the 5 orchestrated bridge inputs received canonical roles, full issue-tracking skill, and bounded prompt/context
  const orchInputs = bridgeInputs.slice(1);
  assert.equal(orchInputs.length, 5);
  for (const inp of orchInputs) {
    assert.ok(inp.message.length <= COPILOT_MAX_PROMPT_CHARS);
    assert.ok(inp.context.length <= COPILOT_MAX_CONTEXT_CHARS);
    assert.match(inp.specialist, /\[Loaded Repo Skill: issue-tracking/);
    assert.match(inp.specialist, /Status Update Comment Template/);
  }
  assert.ok(orchInputs.some(i => i.orchestration.role === 'critic' && i.specialist.includes('ORCHESTRATION ROLE: 1-Pass Critic Gate.')));
  assert.ok(orchInputs.some(i => i.orchestration.role === 'synthesizer' && i.specialist.includes('ORCHESTRATION ROLE: Final Synthesizer.')));

  // Verify clearCopilotThread({ scope: 'auto' }) clears all 5 orchestration checkpoints while preserving direct chat
  const before = (await (await originalFetch(`${baseUrl}/api/copilot`)).json()).threads;
  assert.equal(before['social-tiktok'].length, 2, 'direct social-tiktok thread must stay untouched by orchestration');
  assert.ok(Object.keys(before).filter(k => k.startsWith('orchestration:auto:')).length === 5);

  const cleared = await clearCopilotThread({ scope: 'auto' });
  assert.equal(cleared.cleared, true);
  assert.equal(cleared.removed, 5);

  const after = (await (await originalFetch(`${baseUrl}/api/copilot`)).json()).threads;
  assert.deepEqual(Object.keys(after), ['social-tiktok']);
});

test('Issue #71 (Finding 4): doesAutoWireMatchActiveGraph invalidates stale lastAutoWire whenever active node set diverges', () => {
  const autoWire = {
    prompt: 'Pune monsoon UPI civic world',
    nodeIds: ['sb-monsoon', 'sim-microgrid', 'st-story-creative', 'cr-g7'],
    skills: ['issue-tracking'],
    specialistIds: ['social-tiktok']
  };
  assert.equal(doesAutoWireMatchActiveGraph(autoWire, new Set(['cr-g7', 'st-story-creative', 'sim-microgrid', 'sb-monsoon'])), true);
  assert.equal(doesAutoWireMatchActiveGraph(autoWire, new Set(['sb-monsoon', 'sim-microgrid', 'st-story-creative'])), false, 'removing a node must invalidate');
  assert.equal(doesAutoWireMatchActiveGraph(autoWire, new Set([...autoWire.nodeIds, 'sim-stock'])), false, 'adding a node must invalidate');
  assert.equal(doesAutoWireMatchActiveGraph(autoWire, new Set(['sb-manhattan', 'sim-microgrid', 'st-story-creative', 'cr-g7'])), false, 'swapping a node must invalidate');
  assert.equal(doesAutoWireMatchActiveGraph(null, new Set(autoWire.nodeIds)), false);
});

test('Issue #71 (Finding 5): BYOK fallback to Qwen serializes concurrent requests to concurrency 1 while healthy BYOK stays parallel and queued aborts cancel cleanly', async t => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);
  const originalFetch = globalThis.fetch;
  const originalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    }
  });
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalStorageDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalStorageDescriptor);
    } else {
      delete globalThis.localStorage;
    }
  });

  setSavedByokKey('sk-test-byok-concurrency');

  // 1. Failing BYOK falling back to Qwen during a 3-specialist parallel wave MUST serialize Qwen calls (maxInFlight === 1)
  let qwenInFlight = 0;
  let qwenMaxInFlight = 0;
  let qwenTotal = 0;
  let openAiInFlight = 0;
  let openAiMaxInFlight = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('api.openai.com')) {
      openAiInFlight++;
      openAiMaxInFlight = Math.max(openAiMaxInFlight, openAiInFlight);
      await new Promise(r => setTimeout(r, 15));
      openAiInFlight--;
      return new Response(JSON.stringify({ error: { message: 'OpenAI 502' } }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    qwenInFlight++;
    qwenMaxInFlight = Math.max(qwenMaxInFlight, qwenInFlight);
    qwenTotal++;
    const idx = qwenTotal;
    await new Promise(r => setTimeout(r, 25));
    qwenInFlight--;
    return Response.json({ content: `Serialized Qwen reply #${idx}` });
  };

  const fallbackRes = await runOrchestration({
    prompt: 'Launch FOGSPLIT across TikTok, Instagram, and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: false,
    maxConcurrency: 3,
    transport: 'byok',
    forcedAgentIds: ['social-tiktok', 'social-instagram', 'social-reddit'],
    invokeLlm: async ({ messages, signal, onDelta }) => sendRawStudioMessages({ messages, signal, onDelta })
  });

  assert.equal(openAiMaxInFlight, 3, 'BYOK OpenAI attempts should still run concurrently');
  assert.equal(qwenMaxInFlight, 1, `Qwen fallback path must never exceed 1 concurrent request, observed ${qwenMaxInFlight}`);
  assert.equal(qwenTotal, 4, '3 specialists + 1 synthesizer serialized cleanly through Qwen');
  assert.match(fallbackRes.finalText, /Serialized Qwen reply #4/);

  // 2. Queued fallback requests abort immediately without ever hitting Qwen when their AbortSignal fires
  const limiter = createSerialLimiter();
  let releaseFirst;
  let secondCalled = false;
  const firstPromise = limiter(() => new Promise(resolve => { releaseFirst = () => resolve('first-done'); }));
  const ac = new AbortController();
  const secondPromise = limiter(() => {
    secondCalled = true;
    return Promise.resolve('should-not-run');
  }, ac.signal);
  ac.abort();
  await assert.rejects(secondPromise, err => err?.name === 'AbortError');
  releaseFirst();
  assert.equal(await firstPromise, 'first-done');
  assert.equal(secondCalled, false, 'aborted queued waiter must never execute');
});

test('Issue #71 (Finding 6): DEFAULT_MAX_SPECIALISTS is shared (3) and studio/app.js enforces it without .slice(0, 4)', async () => {
  assert.equal(DEFAULT_MAX_SPECIALISTS, 3);
  const { readFile } = await import('node:fs/promises');
  const appSource = await readFile(new URL('../studio/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(appSource, /overrideAgentIds\s*=\s*\[\.\.\.base,\s*aid\]\.slice\(0,\s*4\)/);
  assert.match(appSource, /DEFAULT_MAX_SPECIALISTS/);
});

test('PR #81 review 2 (r4974055733): queued Qwen fallbacks reject immediately with the same 429 error instead of draining to the gateway', async t => {
  const [agentCat, skillCat] = await Promise.all([collectAgentCatalog(), collectSkillCatalog()]);

  // 1. Direct unit check on createSerialLimiter({ failFastOnError: isRateLimitError })
  const limiter = createSerialLimiter({ failFastOnError: isRateLimitError });
  let releaseFirst;
  let notifyFirstStarted;
  const firstStarted = new Promise(resolve => { notifyFirstStarted = resolve; });
  let queuedRan = 0;
  const p1 = limiter(() => new Promise((_, reject) => {
    releaseFirst = () => {
      const err = new Error('Self-hosted gateway HTTP 429 (queue_full)');
      err.status = 429;
      err.code = 'queue_full';
      err.retryAfter = 15;
      reject(err);
    };
    notifyFirstStarted();
  }));
  const p2 = limiter(() => { queuedRan++; return Promise.resolve('should-not-run-2'); });
  const p3 = limiter(() => { queuedRan++; return Promise.resolve('should-not-run-3'); });
  await firstStarted;
  releaseFirst();
  const [r1, r2, r3] = await Promise.allSettled([p1, p2, p3]);
  assert.equal(r1.status, 'rejected');
  assert.equal(r2.status, 'rejected');
  assert.equal(r3.status, 'rejected');
  assert.equal(r2.reason, r1.reason, 'queued waiter 2 must reject with the same rate-limit error');
  assert.equal(r3.reason, r1.reason, 'queued waiter 3 must reject with the same rate-limit error');
  assert.equal(queuedRan, 0, 'queued waiters must never execute after a 429 failure');
  assert.equal(await limiter(() => Promise.resolve('recovered')), 'recovered', 'future requests must still run after the limiter settles');

  // 2. End-to-end 3-specialist BYOK wave failing over to Qwen where the first Qwen call returns HTTP 429
  const originalFetch = globalThis.fetch;
  const originalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    }
  });
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalStorageDescriptor) {
      Object.defineProperty(globalThis, 'localStorage', originalStorageDescriptor);
    } else {
      delete globalThis.localStorage;
    }
  });

  setSavedByokKey('sk-test-byok-429-failfast');
  let openAiCalls = 0;
  let qwenCalls = 0;
  let localProxyCalls = 0;
  globalThis.fetch = async url => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      openAiCalls++;
      return new Response(JSON.stringify({ error: { message: 'OpenAI 502' } }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (u.includes('/api/agent-chat')) {
      localProxyCalls++;
      return Response.json({ content: 'should not hit local proxy after 429' });
    }
    qwenCalls++;
    await new Promise(r => setTimeout(r, 25));
    return new Response(JSON.stringify({ error: 'queue_full', retry_after: 15 }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '15' }
    });
  };

  const result = await runOrchestration({
    prompt: 'Launch FOGSPLIT across TikTok, Instagram, and Reddit',
    agents: agentCat.agents,
    skills: skillCat.skills,
    criticGate: true,
    maxConcurrency: 3,
    transport: 'byok',
    forcedAgentIds: ['social-tiktok', 'social-instagram', 'social-reddit'],
    invokeLlm: async ({ messages, signal, onDelta }) => sendRawStudioMessages({
      messages,
      liveMode: true,
      liveOrigin: 'http://127.0.0.1:8787',
      signal,
      onDelta
    })
  });

  assert.equal(openAiCalls, 3, 'all 3 parallel BYOK specialists attempt OpenAI');
  assert.equal(qwenCalls, 1, `expected exactly 1 Qwen fallback call before failing fast on 429, got ${qwenCalls}`);
  assert.equal(localProxyCalls, 0, '429 from Qwen must not fall through to local studio proxy');
  assert.equal(result.rateLimited, true);
  assert.equal(result.rateLimit.code, 'queue_full');
  assert.equal(result.rateLimit.retryAfter, 15);
});

test('PR #81 review 3 (r4974055795): local /api/agent-chat proxy propagates client disconnect to upstream fetch and stops failover on abort', async t => {
  // 1. proxyAgentChat stops failover immediately on AbortSignal and passes signal to fetchImpl
  const attempted = [];
  const ac = new AbortController();
  let seenSignal = null;
  await assert.rejects(
    () => proxyAgentChat([{ role: 'user', content: 'hello' }], {
      signal: ac.signal,
      fetchImpl: (url, init) => {
        attempted.push(url);
        seenSignal = init.signal;
        return new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          }, { once: true });
          setTimeout(() => ac.abort(), 10);
        });
      }
    }),
    err => err?.name === 'AbortError'
  );
  assert.equal(attempted.length, 1, 'proxyAgentChat must not fail over to remaining targets after abort');
  assert.equal(seenSignal?.aborted, true, 'upstream fetch must receive aborted signal');

  // 2. Real HTTP server: client disconnect while awaiting upstream headers cancels upstream fetch with zero failover
  let headerMode = 'slow-headers';
  let upstreamSignals = [];
  let upstreamUrls = [];
  let upstreamStreamCancelled = false;
  let notifyUpstreamStarted;
  let upstreamStartedPromise = new Promise(resolve => { notifyUpstreamStarted = resolve; });

  const server = createServer((req, res) => handleAgentChatProxy(req, res, {
    proxy: (messages, opts) => proxyAgentChat(messages, {
      ...opts,
      fetchImpl: (url, init) => {
        upstreamUrls.push(url);
        upstreamSignals.push(init.signal);
        if (headerMode === 'slow-headers') {
          notifyUpstreamStarted();
          return new Promise((_, reject) => {
            init.signal.addEventListener('abort', () => {
              const err = new Error('upstream cancelled');
              err.name = 'AbortError';
              reject(err);
            }, { once: true });
          });
        }
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('data: {"delta":"chunk-1"}\n\n'));
            init.signal.addEventListener('abort', () => {
              upstreamStreamCancelled = true;
              try { controller.close(); } catch { /* already closed */ }
            }, { once: true });
          },
          cancel() {
            upstreamStreamCancelled = true;
          }
        });
        notifyUpstreamStarted();
        return Promise.resolve(new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' }
        }));
      }
    })
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/agent-chat`;

  const clientAc1 = new AbortController();
  const req1 = fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'abort before headers' }] }),
    signal: clientAc1.signal
  });
  await upstreamStartedPromise;
  clientAc1.abort();
  await assert.rejects(req1, err => err?.name === 'AbortError');
  await new Promise(r => setTimeout(r, 40));
  assert.equal(upstreamUrls.length, 1, 'server proxy must not fail over after client disconnect');
  assert.equal(upstreamSignals[0]?.aborted, true, 'response close must abort upstream fetch signal');

  // 3. Real HTTP server: client disconnect mid-SSE stream cancels upstream ReadableStream & signal
  headerMode = 'sse-stream';
  upstreamSignals = [];
  upstreamUrls = [];
  upstreamStreamCancelled = false;
  upstreamStartedPromise = new Promise(resolve => { notifyUpstreamStarted = resolve; });

  const clientAc2 = new AbortController();
  const resp2 = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'abort mid stream' }] }),
    signal: clientAc2.signal
  });
  assert.equal(resp2.status, 200);
  const reader = resp2.body.getReader();
  const firstChunk = await reader.read();
  assert.match(new TextDecoder().decode(firstChunk.value), /chunk-1/);
  clientAc2.abort();
  await reader.cancel().catch(() => {});
  await new Promise(r => setTimeout(r, 40));
  assert.equal(upstreamUrls.length, 1);
  assert.equal(upstreamSignals[0]?.aborted, true, 'mid-stream disconnect must abort upstream signal');
  assert.equal(upstreamStreamCancelled, true, 'mid-stream disconnect must cancel upstream ReadableStream');
});

test('PR #81 review round 2 (r4974140608): ownerSignal abort mid-stream and pre-header destroys unfinished /api/agent-chat responses and releases the Qwen permit', async t => {
  let ownerAc = new AbortController();
  let mode = 'mid-stream';
  let serverRes = null;
  let upstreamSignal = null;
  let upstreamCancelled = false;
  let notifyUpstreamReady;
  let upstreamReady = new Promise(resolve => { notifyUpstreamReady = resolve; });

  const server = createServer((req, res) => {
    serverRes = res;
    return handleAgentChatProxy(req, res, {
      ownerSignal: ownerAc.signal,
      proxy: (messages, opts) => proxyAgentChat(messages, {
        ...opts,
        fetchImpl: (_url, init) => {
          upstreamSignal = init.signal;
          if (mode === 'pre-header') {
            notifyUpstreamReady();
            return new Promise((_, reject) => {
              init.signal.addEventListener('abort', () => {
                const err = new Error('owner session expired');
                err.name = 'AbortError';
                reject(err);
              }, { once: true });
            });
          }
          if (mode === 'ok') {
            return Promise.resolve(Response.json({ content: 'Recovered after owner reconnect' }));
          }
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('data: {"delta":"partial-owner-chunk"}\n\n'));
              init.signal.addEventListener('abort', () => {
                upstreamCancelled = true;
                try { controller.close(); } catch { /* already closed */ }
              }, { once: true });
            },
            cancel() {
              upstreamCancelled = true;
            }
          });
          notifyUpstreamReady();
          return Promise.resolve(new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream; charset=utf-8' }
          }));
        }
      })
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;

  // 1. Mid-stream ownerSignal abort: reader cancels and loop ends normally -> finally MUST destroy unfinished res
  const resp = await fetch(`${origin}/api/agent-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'stream then logout' }] })
  });
  assert.equal(resp.status, 200);
  const reader = resp.body.getReader();
  const chunk1 = await reader.read();
  assert.match(new TextDecoder().decode(chunk1.value), /partial-owner-chunk/);

  ownerAc.abort();

  // Client stream must terminate promptly (reject on destroyed chunked stream, never hang)
  const settled = await Promise.race([
    reader.read().then(
      v => ({ state: 'resolved', value: v }),
      err => ({ state: 'rejected', err })
    ),
    new Promise(resolve => setTimeout(() => resolve({ state: 'timeout' }), 1500))
  ]);
  assert.notEqual(settled.state, 'timeout', 'client must not hang when ownerSignal aborts mid-stream');
  assert.equal(settled.state, 'rejected', 'destroyed chunked response must interrupt client reader instead of hanging or faking clean EOF');
  assert.equal(serverRes.destroyed, true, 'server response must be destroyed in finally');
  assert.equal(upstreamSignal?.aborted, true);
  assert.equal(upstreamCancelled, true);

  // 2. Pre-header ownerSignal abort: early return in finally MUST destroy unfinished res instead of hanging client
  ownerAc = new AbortController();
  mode = 'pre-header';
  upstreamReady = new Promise(resolve => { notifyUpstreamReady = resolve; });
  const preHeaderPromise = fetch(`${origin}/api/agent-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: 'abort pre-header' }] })
  });
  await upstreamReady;
  ownerAc.abort();
  const preHeaderOutcome = await Promise.race([
    preHeaderPromise.then(
      () => ({ state: 'resolved' }),
      err => ({ state: 'rejected', err })
    ),
    new Promise(resolve => setTimeout(() => resolve({ state: 'timeout' }), 1500))
  ]);
  assert.equal(preHeaderOutcome.state, 'rejected', 'pre-header ownerSignal abort must destroy response promptly');
  assert.equal(serverRes.destroyed, true);

  // 3. End-to-end sendRawStudioMessages over local proxy: ownerSignal abort releases the shared Qwen permit so next chat succeeds
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    if (!String(input).includes('/api/agent-chat')) {
      return Promise.reject(new Error('direct gateway offline'));
    }
    return originalFetch(input, init);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  ownerAc = new AbortController();
  mode = 'mid-stream';
  upstreamReady = new Promise(resolve => { notifyUpstreamReady = resolve; });

  let sawPartial = false;
  const firstTurn = sendRawStudioMessages({
    messages: [{ role: 'user', content: 'hold qwen permit then expire session' }],
    liveMode: true,
    liveOrigin: origin,
    onDelta: text => {
      if (text.includes('partial-owner-chunk') && !sawPartial) {
        sawPartial = true;
        ownerAc.abort();
      }
    }
  });
  await assert.rejects(firstTurn, err => {
    assert.equal(err.partialText, 'partial-owner-chunk');
    return true;
  });

  ownerAc = new AbortController();
  mode = 'ok';
  const secondTurn = await Promise.race([
    sendRawStudioMessages({
      messages: [{ role: 'user', content: 'next chat after permit released' }],
      liveMode: true,
      liveOrigin: origin
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Qwen permit stayed blocked')), 1500))
  ]);
  assert.equal(secondTurn.text, 'Recovered after owner reconnect');
});

test('PR #81 review 4 (r4974055835): Copilot preflight aligns with COPILOT_MAX_SYSTEM_CHARS (24,000) so 21,000-char skills succeed on Copilot and still fail on 20,000-char gateway', async t => {
  const [agentCat] = await Promise.all([collectAgentCatalog()]);
  const producer = agentCat.agents.find(a => a.id === 'producer') || agentCat.agents[0];
  assert.equal(DEFAULT_GATEWAY_MAX_MESSAGE_CHARS, 20000);
  assert.equal(COPILOT_MAX_SYSTEM_CHARS, 24000);

  const skill21k = {
    id: 'skill-21k',
    name: 'skill-21k',
    path: '.github/skills/skill-21k/SKILL.md',
    description: '21,000-char valid Copilot skill',
    body: 'K'.repeat(20950) + 'TAIL_21K_MARKER'
  };
  const skill24k = {
    id: 'skill-24k',
    name: 'skill-24k',
    path: '.github/skills/skill-24k/SKILL.md',
    description: '24,000-char skill exceeding Copilot bridge ceiling',
    body: 'Z'.repeat(23950) + 'TAIL_24K_MARKER'
  };

  // Gateway transport (20,000-char ceiling) still rejects the 21,000-char skill
  assert.throws(
    () => buildOrchestratedStepMessages({
      step: { id: 's1', role: 'specialist', agent: producer.id, task: 'Run' },
      agent: producer,
      matchedSkills: [skill21k],
      userPrompt: 'Execute with 21k skill',
      transport: 'keyless'
    }),
    OrchestratorPlanError
  );

  // Copilot transport (24,000-char ceiling) accepts the 21,000-char skill end-to-end through preflight AND createCopilotBridge
  const copilotMsgs = buildOrchestratedStepMessages({
    step: { id: 's1', role: 'specialist', agent: producer.id, task: 'Run' },
    agent: producer,
    matchedSkills: [skill21k],
    userPrompt: 'Execute with 21k skill',
    transport: 'copilot'
  });
  assert.ok(copilotMsgs[0].content.length > DEFAULT_GATEWAY_MAX_MESSAGE_CHARS);
  assert.ok(copilotMsgs[0].content.length <= COPILOT_MAX_SYSTEM_CHARS);
  assert.ok(copilotMsgs[0].content.includes('TAIL_21K_MARKER'));

  // Over-24,000-char system prompt is rejected consistently by Copilot preflight before invoking LLM
  let overLimitInvocations = 0;
  await assert.rejects(
    () => runOrchestration({
      prompt: 'Run with oversized 24k skill',
      agents: [producer],
      skills: [skill24k],
      criticGate: false,
      transport: 'copilot',
      forcedAgentIds: [producer.id],
      forcedSkillIds: ['skill-24k'],
      invokeLlm: async () => {
        overLimitInvocations++;
        return { text: 'should not run', provider: 'GitHub Copilot' };
      }
    }),
    OrchestratorPlanError
  );
  assert.equal(overLimitInvocations, 0);

  // End-to-end through createCopilotBridge with the 21,000-char skill
  const dir = await mkdtemp(join(tmpdir(), 'studio-copilot-21k-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let bridgeSystemLen = 0;
  const handle = createCopilotBridge(dir, async (input, _signal, emit) => {
    bridgeSystemLen = input.specialist.length;
    assert.ok(input.specialist.includes('TAIL_21K_MARKER'));
    emit('21k OK');
    return '21k OK';
  });
  const server = createServer((req, res) => handle(req, res, {
    ownerSignal: new AbortController().signal,
    agents: [producer],
    skills: [skill21k],
    readJson: async () => JSON.parse(Buffer.concat(await Array.fromAsync(req)))
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => originalFetch(
    typeof input === 'string' && input.startsWith('/') ? `${baseUrl}${input}` : input,
    init
  );
  t.after(() => { globalThis.fetch = originalFetch; });

  const orchRes = await runOrchestration({
    prompt: 'Execute with 21k skill',
    agents: [producer],
    skills: [skill21k],
    criticGate: false,
    transport: 'copilot',
    forcedAgentIds: [producer.id],
    forcedSkillIds: ['skill-21k'],
    invokeLlm: async ({ step, agent, skillIds = [], messages, signal, onDelta }) => sendCopilotPrompt({
      agent,
      prompt: messages.find(m => m.role === 'user')?.content || 'Execute with 21k skill',
      orchestration: { scope: 'auto', role: step.role, skillIds },
      signal,
      onDelta
    })
  });

  assert.equal(orchRes.finalText, '21k OK');
  assert.equal(bridgeSystemLen, copilotMsgs[0].content.length, 'Copilot preflight and bridge must compute identical system prompt lengths');
});
