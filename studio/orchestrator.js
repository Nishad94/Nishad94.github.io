// Game AI Studio — Automatic Multi-Agent & Skill Orchestrator
// Pure ES module (zero runtime dependencies):
// 1. Progressive Disclosure manifest (compact metadata for routing; full prompts/SKILL.md lazy-loaded only for selected nodes)
// 2. Strict JSON semantic router + allowlist validator + topological DAG wave scheduler
// 3. Deterministic BM25 + intent-affinity fallback router when live LLM is unavailable or rate-limited
// 4. Optional bounded 1-pass Critic Gate + final Synthesizer
// 5. Phase 2 Prompt-to-Graph compiler for the 4-layer Node Factory DAG

export const AUTO_AGENT_ID = '__auto__';

export class OrchestratorPlanError extends Error {
  constructor(message) {
    super(message);
    this.name = 'OrchestratorPlanError';
  }
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'for', 'from',
  'get', 'have', 'how', 'i', 'in', 'into', 'is', 'it', 'its', 'like', 'make',
  'me', 'my', 'of', 'on', 'or', 'our', 'out', 'so', 'that', 'the', 'their',
  'them', 'this', 'to', 'us', 'use', 'via', 'want', 'we', 'what', 'when',
  'which', 'who', 'why', 'will', 'with', 'you', 'your'
]);

const AGENT_AFFINITY_RULES = [
  { pattern: /\b(twitter|tweet|tweets|x\.com|tech twitter|on x)\b/i, ids: ['social-twitter'], boost: 12 },
  { pattern: /\b(reddit|subreddit|r\/[a-z0-9_]+|showoff saturday)\b/i, ids: ['social-reddit'], boost: 12 },
  { pattern: /\b(instagram|insta|ig\b|reels?|4:5)\b/i, ids: ['social-instagram'], boost: 12 },
  { pattern: /\b(tiktok|tik\s*tok|9:16|scroll[- ]?stop|pov)\b/i, ids: ['social-tiktok'], boost: 12 },
  { pattern: /\b(telegram|tg\b|channel drop|micro[- ]?clip)\b/i, ids: ['social-telegram'], boost: 12 },
  { pattern: /\b(linkedin|vc|vcs|founders?|recruiter|hiring)\b/i, ids: ['social-linkedin'], boost: 12 },
  { pattern: /\b(viral|video|videos|trailer|teaser|promo|gameplay capture|social media|marketing|fame|players)\b/i, ids: ['growth-strategist', 'cinematographer', 'social-tiktok', 'social-instagram', 'social-twitter'], boost: 5 },
  { pattern: /\b(story|storyline|plot|narrative|heist|character|dialogue|cast|lore)\b/i, ids: ['story-creative', 'story-designer', 'character-director'], boost: 7 },
  { pattern: /\b(economy|token|tokens|crypto|stripe|upi|payment|payments|bid|bidding|stock|market|auction|monetiz\w*)\b/i, ids: ['agent-economy-architect', 'commercial-analyst', 'cloud-finance-broker'], boost: 7 },
  { pattern: /\b(pune|nyc|manhattan|san francisco|\bsf\b|city|map|world|landmark|subway|metro|waterfront)\b/i, ids: ['world-builder', 'universe-architect', 'art-director'], boost: 6 },
  { pattern: /\b(graphics|3d|shader|lighting|texture|photoreal|visual|rtx|ue5|camera|cutscene)\b/i, ids: ['art-director', 'cinematographer', 'physics-engineer'], boost: 6 },
  { pattern: /\b(sound|audio|music|voice|sfx|soundtrack)\b/i, ids: ['sound-designer'], boost: 9 },
  { pattern: /\b(physics|simulation|quadtree|dispatch|deterministic|kernel|rate limit|distributed|kafka|revolut|interview)\b/i, ids: ['simulation-architect', 'physics-engineer', 'learning-designer'], boost: 6 },
  { pattern: /\b(fun|boring|confus\w*|onboard\w*|difficult\w*|retention|hook|60[- ]?sec|casual|engage\w*)\b/i, ids: ['difficulty-gauge', 'audience-engageability', 'fun-critic', 'playtester'], boost: 7 },
  { pattern: /\b(critic|critique|roast|flaw|objection|risk|review|audit|qa|accessibility|bug)\b/i, ids: ['contrarian-critic', 'qa-accessibility', 'fun-critic'], boost: 6 },
  { pattern: /\b(epic|issue|issues|backlog|triage|status|roadmap|milestone|pr\b|github)\b/i, ids: ['producer', 'synthesizer'], boost: 5 },
  { pattern: /\b(gpu|aws|azure|cloud|offload|cost|budget|spend)\b/i, ids: ['cloud-finance-broker', 'graphics-bid-broker'], boost: 8 }
];

const SKILL_AFFINITY_RULES = [
  {
    pattern: /\b(issue|issues|epic|backlog|triage|ticket|tickets|status|milestone|feature|github|pr\b|roadmap|ship|plan)\b/i,
    ids: ['issue-tracking'],
    boost: 8
  }
];

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9/:-]+/g, ' ')
    .split(/\s+/)
    .filter(tok => tok.length >= 2 && !STOP_WORDS.has(tok));
}

function cleanText(text, maxLen = 140) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Progressive disclosure manifest: passes only compact IDs, categories, and 1-line
 * descriptions to the semantic router (~1.5-2K tokens for 50+ agents & skills).
 */
export function buildCompactCatalogManifest(agents = [], skills = []) {
  const agentLines = agents.map(a =>
    `- ${a.id} [${a.category}] ${cleanText(a.name, 42)}: ${cleanText(a.lens || a.tagline || a.mission, 96)}`
  );
  const skillLines = skills.map(s =>
    `- ${s.id}: ${cleanText(s.description || s.title, 130)}`
  );
  return [
    `AVAILABLE SKILLS (${skills.length}):`,
    skillLines.length ? skillLines.join('\n') : '- (none)',
    '',
    `AVAILABLE AGENTS (${agents.length}):`,
    agentLines.length ? agentLines.join('\n') : '- (none)'
  ].join('\n');
}

export function buildRouterMessages(prompt, agents = [], skills = [], { history = [], criticGate = true } = {}) {
  const manifest = buildCompactCatalogManifest(agents, skills);
  const recentHistory = history
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.content)
    .slice(-4)
    .map(m => `${m.role === 'user' ? 'User' : 'Orchestrator'}: ${cleanText(m.content, 220)}`)
    .join('\n');

  const system = [
    'You are the Game AI Studio Semantic Orchestrator for nishad.ai.',
    'Given a natural-language user prompt, select ONLY from the exact agent IDs and skill IDs listed below.',
    'Return ONLY a valid JSON object (no prose outside JSON) with this exact schema:',
    '{',
    '  "mode": "single" | "parallel" | "sequential",',
    '  "skills": ["<exact-skill-id>"],',
    '  "steps": [',
    '    { "id": "s1", "agent": "<exact-agent-id>", "task": "<specific sub-task>", "depends_on": [] }',
    '  ],',
    '  "rationale": "<one concise sentence explaining why these skills and agents fit>"',
    '}',
    'Rules:',
    '- Pick 1 to 3 specialist steps (never invent agent or skill IDs).',
    '- Choose "single" for a narrow 1-specialist request; "parallel" when independent specialists should contribute distinct angles (e.g. multiple social platforms or craft + economy); "sequential" when a later step builds on an earlier step.',
    '- Include a skill ID in "skills" whenever its description matches the user request (for example "issue-tracking" for new features, epics, GitHub issues, triage, or status planning).',
    criticGate
      ? '- Do NOT manually add a separate final synthesizer or critic step; the harness appends a 1-pass Critic Gate and Synthesizer automatically for multi-agent plans.'
      : '- Do NOT manually add a separate final synthesizer step; the harness synthesizes multi-agent outputs automatically.'
  ].join('\n');

  const user = [
    manifest,
    recentHistory ? `\nRECENT CONVERSATION:\n${recentHistory}` : '',
    `\nCURRENT USER PROMPT:\n${String(prompt || '').trim()}`
  ].filter(Boolean).join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}

function extractJsonObject(raw) {
  if (raw && typeof raw === 'object') return raw;
  const text = String(raw || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new OrchestratorPlanError('Router did not return a JSON object.');
  }
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch (err) {
    throw new OrchestratorPlanError(`Invalid router JSON: ${err.message}`);
  }
}

function pickCriticAgent(steps, agentMap) {
  const used = new Set(steps.map(s => s.agent));
  const isSocial = steps.some(s => s.agent.startsWith('social-'));
  const candidates = isSocial
    ? ['growth-strategist', 'audience-engageability', 'contrarian-critic', 'fun-critic']
    : ['contrarian-critic', 'fun-critic', 'difficulty-gauge', 'growth-strategist'];
  return candidates.find(id => agentMap.has(id) && !used.has(id)) || null;
}

function pickSynthesizerAgent(steps, agentMap) {
  const used = new Set(steps.map(s => s.agent));
  const candidates = ['synthesizer', 'producer'];
  return candidates.find(id => agentMap.has(id) && !used.has(id)) || null;
}

/**
 * Topologically orders DAG steps into execution waves (Kahn's algorithm).
 * Throws OrchestratorPlanError if a cycle or unknown dependency exists.
 */
export function scheduleWaves(steps = []) {
  const byId = new Map();
  const inDegree = new Map();
  const dependents = new Map();

  for (const step of steps) {
    if (!step?.id || byId.has(step.id)) {
      throw new OrchestratorPlanError(`Duplicate or missing step id "${step?.id}".`);
    }
    byId.set(step.id, step);
    inDegree.set(step.id, 0);
    dependents.set(step.id, []);
  }

  for (const step of steps) {
    const deps = Array.isArray(step.depends_on) ? step.depends_on : [];
    for (const dep of deps) {
      if (!byId.has(dep) || dep === step.id) {
        throw new OrchestratorPlanError(`Invalid dependency "${dep}" on step "${step.id}".`);
      }
      inDegree.set(step.id, inDegree.get(step.id) + 1);
      dependents.get(dep).push(step.id);
    }
  }

  const waves = [];
  let remaining = steps.length;
  let frontier = steps.filter(s => inDegree.get(s.id) === 0).map(s => s.id);

  while (frontier.length > 0) {
    waves.push(frontier.map(id => byId.get(id)));
    remaining -= frontier.length;
    const next = [];
    for (const id of frontier) {
      for (const childId of dependents.get(id)) {
        const deg = inDegree.get(childId) - 1;
        inDegree.set(childId, deg);
        if (deg === 0) next.push(childId);
      }
    }
    frontier = next;
  }

  if (remaining !== 0) {
    throw new OrchestratorPlanError('Routing DAG contains a dependency cycle.');
  }
  return waves;
}

function decorateWithCriticAndSynthesis(specialistSteps, agentMap, { criticGate = true, prompt = '' }) {
  const allSteps = specialistSteps.map(s => ({ ...s, role: 'specialist' }));
  if (specialistSteps.length < 2) {
    return { steps: allSteps, criticAgent: null, synthesizerAgent: null };
  }

  const leafIds = specialistSteps
    .filter(s => !specialistSteps.some(other => (other.depends_on || []).includes(s.id)))
    .map(s => s.id);

  let upstreamForSynthesis = leafIds;
  let criticAgent = null;

  if (criticGate) {
    criticAgent = pickCriticAgent(allSteps, agentMap);
    if (criticAgent) {
      allSteps.push({
        id: 'critic',
        agent: criticAgent,
        role: 'critic',
        task: `Run a 1-pass blind critique on the specialist proposals for "${cleanText(prompt, 120)}". Flag the sharpest objection, blind spot, or inconsistency and give one concrete repair.`,
        depends_on: [...leafIds]
      });
      upstreamForSynthesis = [...leafIds, 'critic'];
    }
  }

  const synthesizerAgent = pickSynthesizerAgent(allSteps, agentMap);
  if (synthesizerAgent) {
    allSteps.push({
      id: 'synth',
      agent: synthesizerAgent,
      role: 'synthesizer',
      task: `Synthesize all specialist contributions${criticAgent ? ' and resolve the critic objection' : ''} into one crisp, unified, immediately actionable plan for the user.`,
      depends_on: upstreamForSynthesis
    });
  }

  return { steps: allSteps, criticAgent, synthesizerAgent };
}

/**
 * Validates and normalizes an LLM-produced routing JSON plan against the live allowlist.
 */
export function validateRoutingPlan(raw, agents = [], skills = [], {
  maxSpecialists = 3,
  criticGate = true,
  prompt = '',
  routerSource = 'llm'
} = {}) {
  const parsed = extractJsonObject(raw);
  const agentMap = new Map(agents.map(a => [a.id, a]));
  const skillMap = new Map(skills.map(s => [s.id, s]));

  if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    throw new OrchestratorPlanError('Routing plan must include at least one step.');
  }

  const seenAgents = new Set();
  const specialistSteps = [];
  const rawIdMap = new Map();

  for (const item of parsed.steps) {
    if (specialistSteps.length >= maxSpecialists) break;
    const agentId = typeof item?.agent === 'string' ? item.agent.trim() : '';
    if (!agentMap.has(agentId)) {
      throw new OrchestratorPlanError(`Unknown agent ID "${agentId}" in routing plan.`);
    }
    if (seenAgents.has(agentId)) continue;
    seenAgents.add(agentId);

    const stepId = typeof item.id === 'string' && /^[a-z0-9_-]{1,24}$/i.test(item.id.trim())
      ? item.id.trim()
      : `s${specialistSteps.length + 1}`;
    rawIdMap.set(stepId, stepId);
    specialistSteps.push({
      id: stepId,
      agent: agentId,
      task: cleanText(item.task || prompt || `Apply ${agentId} specialty to the request.`, 280),
      depends_on: Array.isArray(item.depends_on) ? item.depends_on.map(d => String(d).trim()).filter(Boolean) : []
    });
  }

  if (specialistSteps.length === 0) {
    throw new OrchestratorPlanError('Routing plan had no valid specialist steps.');
  }

  // Ensure every depends_on points to a kept specialist step (and verify acyclicity before decorating)
  for (const step of specialistSteps) {
    step.depends_on = [...new Set(step.depends_on.filter(dep => rawIdMap.has(dep) && dep !== step.id))];
  }
  scheduleWaves(specialistSteps);

  const validSkills = [];
  if (Array.isArray(parsed.skills)) {
    for (const sid of parsed.skills) {
      const cleanId = typeof sid === 'string' ? sid.trim() : '';
      if (!cleanId) continue;
      if (!skillMap.has(cleanId)) {
        throw new OrchestratorPlanError(`Unknown skill ID "${cleanId}" in routing plan.`);
      }
      if (!validSkills.includes(cleanId)) validSkills.push(cleanId);
    }
  }

  const mode = ['single', 'parallel', 'sequential'].includes(parsed.mode)
    ? parsed.mode
    : (specialistSteps.length === 1
      ? 'single'
      : specialistSteps.some(s => s.depends_on.length > 0) ? 'sequential' : 'parallel');

  const { steps, criticAgent, synthesizerAgent } = decorateWithCriticAndSynthesis(
    specialistSteps,
    agentMap,
    { criticGate, prompt }
  );
  const waves = scheduleWaves(steps);

  return {
    mode: specialistSteps.length === 1 ? 'single' : mode,
    routerSource,
    skills: validSkills,
    specialistIds: specialistSteps.map(s => s.agent),
    criticAgent,
    synthesizerAgent,
    steps,
    waves,
    rationale: cleanText(parsed.rationale || `Routed to ${specialistSteps.map(s => s.agent).join(', ')}.`, 240)
  };
}

/**
 * Deterministic BM25 + intent-affinity fallback router.
 * Runs in <2ms in browser/Node with zero network calls when LLM routing is offline or rate-limited.
 */
export function fallbackRoutePrompt(prompt, agents = [], skills = [], {
  maxSpecialists = 3,
  criticGate = true,
  forcedAgentIds = null,
  forcedSkillIds = null
} = {}) {
  const cleanPrompt = String(prompt || '').trim();
  const agentMap = new Map(agents.map(a => [a.id, a]));
  const skillMap = new Map(skills.map(s => [s.id, s]));

  // Match skills via affinity + lexical overlap
  let matchedSkills = [];
  if (Array.isArray(forcedSkillIds)) {
    matchedSkills = [...new Set(forcedSkillIds.filter(id => skillMap.has(id)))];
  } else {
    const promptTokens = new Set(tokenize(cleanPrompt));
    for (const skill of skills) {
      let score = 0;
      for (const rule of SKILL_AFFINITY_RULES) {
        if (rule.ids.includes(skill.id) && rule.pattern.test(cleanPrompt)) score += rule.boost;
      }
      const skillTokens = tokenize(`${skill.id} ${skill.name} ${skill.description}`);
      for (const tok of skillTokens) {
        if (promptTokens.has(tok)) score += 1.5;
      }
      if (score >= 4) matchedSkills.push({ id: skill.id, score });
    }
    matchedSkills = matchedSkills
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map(s => s.id);
  }

  // If user explicitly overrode the specialist chip list, honor it directly
  let chosenIds = [];
  if (Array.isArray(forcedAgentIds) && forcedAgentIds.length > 0) {
    chosenIds = [...new Set(forcedAgentIds.filter(id => agentMap.has(id)))].slice(0, maxSpecialists);
  } else {
    const promptTokens = tokenize(cleanPrompt);
    const docs = agents.map(a => ({
      agent: a,
      tokens: tokenize(`${a.id} ${a.name} ${a.tagline || ''} ${a.lens || ''} ${a.mission || ''} ${a.category}`)
    }));

    // Compute IDF across catalog
    const df = new Map();
    for (const doc of docs) {
      for (const tok of new Set(doc.tokens)) {
        df.set(tok, (df.get(tok) || 0) + 1);
      }
    }
    const N = Math.max(1, docs.length);
    const avgLen = docs.reduce((acc, d) => acc + d.tokens.length, 0) / N || 1;
    const k1 = 1.4;
    const b = 0.75;

    const scored = docs.map(doc => {
      const tf = new Map();
      for (const tok of doc.tokens) tf.set(tok, (tf.get(tok) || 0) + 1);
      let score = 0;
      for (const q of promptTokens) {
        const freq = tf.get(q) || 0;
        if (freq > 0) {
          const idf = Math.log(1 + (N - (df.get(q) || 0) + 0.5) / ((df.get(q) || 0) + 0.5));
          score += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (doc.tokens.length / avgLen))));
        }
        if (doc.agent.id.includes(q)) score += 3;
      }

      for (const rule of AGENT_AFFINITY_RULES) {
        if (rule.ids.includes(doc.agent.id) && rule.pattern.test(cleanPrompt)) {
          score += rule.boost;
        }
      }

      // Keep pure meta-coordinators out of Wave-1 unless explicitly asked so specialists lead
      if ((doc.agent.id === 'synthesizer' || doc.agent.id === 'sentinel-monitor') && score < 10) {
        score *= 0.3;
      }
      return { id: doc.agent.id, score };
    }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

    const topScore = scored[0]?.score || 0;
    if (topScore <= 0) {
      const fallbackId = agentMap.has('story-creative') ? 'story-creative' : agents[0]?.id;
      chosenIds = fallbackId ? [fallbackId] : [];
    } else {
      chosenIds.push(scored[0].id);
      const multiCue = /\b(and|plus|across|compare|both|multi|launch|campaign|plan|full|build|epic)\b/i.test(cleanPrompt);
      const threshold = multiCue ? Math.max(3.5, topScore * 0.42) : Math.max(5.5, topScore * 0.62);
      for (let i = 1; i < scored.length && chosenIds.length < maxSpecialists; i++) {
        if (scored[i].score >= threshold) chosenIds.push(scored[i].id);
      }
    }
  }

  const sequentialCue = /\b(first\b.*\bthen\b|step by step|sequentially|before\b.*\bafter\b|critique\s+then)\b/i.test(cleanPrompt);
  const specialistSteps = chosenIds.map((id, idx) => ({
    id: `s${idx + 1}`,
    agent: id,
    task: `Address the user's request through your ${agentMap.get(id)?.name || id} lens: "${cleanText(cleanPrompt, 180)}"`,
    depends_on: sequentialCue && idx > 0 ? [`s${idx}`] : []
  }));

  const mode = specialistSteps.length === 1
    ? 'single'
    : (sequentialCue ? 'sequential' : 'parallel');

  const { steps, criticAgent, synthesizerAgent } = decorateWithCriticAndSynthesis(
    specialistSteps,
    agentMap,
    { criticGate, prompt: cleanPrompt }
  );
  const waves = scheduleWaves(steps);

  const labelNames = specialistSteps.map(s => agentMap.get(s.agent)?.name || s.agent);
  const rationale = Array.isArray(forcedAgentIds) && forcedAgentIds.length
    ? `User-customized DAG targeting ${labelNames.join(', ')}${matchedSkills.length ? ` with skill ${matchedSkills.join(', ')}` : ''}.`
    : `Matched ${labelNames.join(' + ')}${matchedSkills.length ? ` and skill ${matchedSkills.join(', ')}` : ''} via local BM25 + intent scoring.`;

  return {
    mode,
    routerSource: Array.isArray(forcedAgentIds) && forcedAgentIds.length ? 'user-override' : 'local-bm25',
    skills: matchedSkills,
    specialistIds: chosenIds,
    criticAgent,
    synthesizerAgent,
    steps,
    waves,
    rationale: cleanText(rationale, 240)
  };
}

export function compactStepOutput(text, maxChars = 1100) {
  const clean = String(text || '').trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars);
  const lastBreak = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf('. '));
  return (lastBreak > maxChars * 0.55 ? slice.slice(0, lastBreak + 1) : slice).trim() + '\n…[compacted]';
}

export function buildOrchestratedStepMessages({
  step,
  agent,
  matchedSkills = [],
  upstreamOutputs = [],
  userPrompt = '',
  studioContextText = ''
}) {
  const sysParts = [
    `You are "${agent.name}" (role_id: ${agent.id}, category: ${agent.category}).`,
    agent.lens ? `Lens: ${agent.lens}` : '',
    agent.systemPrompt || agent.mission || 'Respond concretely in your specialist voice.'
  ].filter(Boolean);

  if (matchedSkills.length) {
    const skillBlocks = matchedSkills.map(sk =>
      `[Loaded Repo Skill: ${sk.name} (${sk.path})]\n${String(sk.body || sk.description).slice(0, 1800)}`
    );
    sysParts.push(skillBlocks.join('\n\n'));
  }

  if (studioContextText) sysParts.push(studioContextText);

  if (step.role === 'critic') {
    sysParts.push('ORCHESTRATION ROLE: 1-Pass Critic Gate. Review upstream specialist drafts critically. Output concise bullets: (1) Verdict (PASS or PASS WITH REPAIRS), (2) Sharpest Objection / Blind Spot, (3) Concrete Repair to fold into the final plan.');
  } else if (step.role === 'synthesizer') {
    sysParts.push('ORCHESTRATION ROLE: Final Synthesizer. Merge the upstream specialist contributions and critic repairs into ONE cohesive, scannable, concrete execution plan for the Creative Director. Avoid repetition; preserve the best platform/technical specifics and any loaded skill checklists.');
  } else {
    sysParts.push('ORCHESTRATION ROLE: Specialist Contributor. Stay strictly in your lane, be concrete and concise (4-8 sharp bullets or a tight shot-list/spec), and never fabricate live data or claim actions you did not execute.');
  }

  const userParts = [
    `Original Creative Director Prompt:\n${String(userPrompt || '').trim()}`,
    `Your Assigned Sub-Task:\n${step.task}`
  ];
  if (upstreamOutputs.length) {
    userParts.push(
      'Upstream Outputs (compacted):\n' + upstreamOutputs.map(up =>
        `### ${up.agentName} (${up.agentId} · ${up.role})\n${compactStepOutput(up.text, 1100)}`
      ).join('\n\n')
    );
  }

  return [
    { role: 'system', content: sysParts.join('\n\n') },
    { role: 'user', content: userParts.join('\n\n') }
  ];
}

function buildOfflineStepDraft(step, agent, matchedSkills, userPrompt, upstreamOutputs) {
  const snippet = cleanText(userPrompt, 90);
  const skillNote = matchedSkills.length
    ? `\n- **Active Repo Skill(s):** ${matchedSkills.map(s => `\`${s.id}\``).join(', ')} (progressive disclosure loaded)`
    : '';
  if (step.role === 'critic') {
    return [
      `**Verdict:** PASS WITH REPAIRS *(Offline Draft — live LLM paused)*`,
      `- **Sharpest Objection:** Verify that the ${upstreamOutputs.length} specialist drafts stay grounded in live shipped features without over-scoping the first playable/shareable slice.`,
      `- **Concrete Repair:** Time-box execution to one verifiable artifact first, label any speculative concepts explicitly, and confirm tests/frame quality before publishing.`
    ].join('\n');
  }
  if (step.role === 'synthesizer') {
    const contributors = upstreamOutputs.map(u => `**${u.agentName}** (\`${u.agentId}\`)`).join(', ');
    return [
      `### Unified Orchestration Blueprint — "${snippet}"`,
      `*(Offline Orchestrated Draft — live Qwen3.5-9B gateway is paused; start local Qwen or configure BYOK OpenAI for full live prose.)*`,
      '',
      `- **Activated Team:** ${contributors}${skillNote}`,
      `- **Execution Sequence:** Run Wave 1 specialist deliverables first, fold in the Critic Gate repair, then verify cleanly on local loopback staging before shipping.`,
      `- **Next Action:** Click any specialist card above to inspect or adjust the team chips and re-run once your model endpoint is online.`
    ].join('\n');
  }
  return [
    `*(Offline Draft — live LLM paused)*`,
    `- **Lens:** ${cleanText(agent.lens || agent.tagline || 'Specialist', 150)}`,
    `- **Sub-Task:** ${cleanText(step.task, 170)}${skillNote}`,
    `- **Concrete First Move:** Produce one crisp, verifiable deliverable tailored to "${snippet}" following \`${agent.id}\`'s core mandate.`
  ].join('\n');
}

async function runPool(items, concurrency, worker) {
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
  return results;
}

/**
 * Full automatic multi-agent + skill orchestration pipeline.
 */
export async function runOrchestration({
  prompt,
  agents = [],
  skills = [],
  history = [],
  criticGate = true,
  maxSpecialists = 3,
  maxConcurrency = 1,
  forcedAgentIds = null,
  forcedSkillIds = null,
  studioContextText = '',
  invokeLlm,
  signal,
  onEvent
}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new OrchestratorPlanError('Prompt is required.');
  if (!agents.length) throw new OrchestratorPlanError('Agent catalog is empty.');

  const agentMap = new Map(agents.map(a => [a.id, a]));
  const skillMap = new Map(skills.map(s => [s.id, s]));

  // Stage 1: Route prompt -> validated DAG plan
  let plan;
  if (Array.isArray(forcedAgentIds) && forcedAgentIds.length > 0) {
    plan = fallbackRoutePrompt(cleanPrompt, agents, skills, {
      maxSpecialists,
      criticGate,
      forcedAgentIds,
      forcedSkillIds
    });
  } else if (typeof invokeLlm === 'function') {
    try {
      const routerMessages = buildRouterMessages(cleanPrompt, agents, skills, { history, criticGate });
      const routed = await invokeLlm({
        kind: 'route',
        messages: routerMessages,
        signal
      });
      plan = validateRoutingPlan(routed?.text ?? routed, agents, skills, {
        maxSpecialists,
        criticGate,
        prompt: cleanPrompt,
        routerSource: 'llm'
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      plan = fallbackRoutePrompt(cleanPrompt, agents, skills, {
        maxSpecialists,
        criticGate
      });
      plan.routerFallbackReason = cleanText(err?.message || 'Router unavailable', 120);
    }
  } else {
    plan = fallbackRoutePrompt(cleanPrompt, agents, skills, {
      maxSpecialists,
      criticGate
    });
  }

  const matchedSkills = plan.skills.map(id => skillMap.get(id)).filter(Boolean);
  onEvent?.({ type: 'plan', plan, matchedSkills });

  // Stage 2: Execute topological waves with bounded context compaction & hardware-aware concurrency
  const stepResults = new Map();
  let lastProvider = '';
  let offlineCount = 0;

  for (let waveIndex = 0; waveIndex < plan.waves.length; waveIndex++) {
    const wave = plan.waves[waveIndex];
    onEvent?.({ type: 'wave_start', waveIndex, totalWaves: plan.waves.length, stepIds: wave.map(s => s.id) });

    await runPool(wave, maxConcurrency, async step => {
      if (signal?.aborted) {
        const abortErr = new Error('Orchestration aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      const agent = agentMap.get(step.agent);
      const upstreamOutputs = (step.depends_on || [])
        .map(depId => stepResults.get(depId))
        .filter(Boolean);

      onEvent?.({ type: 'step_start', step, agent, waveIndex });

      const messages = buildOrchestratedStepMessages({
        step,
        agent,
        matchedSkills,
        upstreamOutputs,
        userPrompt: cleanPrompt,
        studioContextText
      });

      let text = '';
      let provider = '';
      let offline = false;

      if (typeof invokeLlm === 'function') {
        try {
          const resp = await invokeLlm({
            kind: 'step',
            step,
            agent,
            messages,
            signal,
            onDelta: partial => onEvent?.({ type: 'step_delta', step, agent, text: partial })
          });
          text = String(resp?.text ?? resp ?? '').trim();
          provider = resp?.provider || 'Studio LLM';
          if (!text) throw new Error('Empty specialist reply');
          lastProvider = provider;
        } catch (err) {
          if (err?.name === 'AbortError') throw err;
          offline = true;
          offlineCount++;
          provider = 'Offline Persona Draft (Live LLM Paused)';
          text = buildOfflineStepDraft(step, agent, matchedSkills, cleanPrompt, upstreamOutputs);
          onEvent?.({ type: 'step_error', step, agent, error: err.message });
        }
      } else {
        offline = true;
        offlineCount++;
        provider = 'Offline Persona Draft';
        text = buildOfflineStepDraft(step, agent, matchedSkills, cleanPrompt, upstreamOutputs);
      }

      const record = {
        stepId: step.id,
        role: step.role,
        agentId: agent.id,
        agentName: agent.name,
        category: agent.category,
        task: step.task,
        depends_on: step.depends_on || [],
        waveIndex,
        text,
        provider,
        offline
      };
      stepResults.set(step.id, record);
      onEvent?.({ type: 'step_done', step, agent, record });
      return record;
    });
  }

  const orderedOutputs = plan.steps.map(s => stepResults.get(s.id)).filter(Boolean);
  const finalStep = orderedOutputs.find(o => o.role === 'synthesizer') || orderedOutputs.at(-1);
  const finalText = finalStep?.text || '';
  const summaryProvider = offlineCount === orderedOutputs.length
    ? 'Offline Orchestrated Draft (Live LLM Paused)'
    : (lastProvider || 'Studio Auto-Orchestrator');

  const result = {
    plan,
    matchedSkills,
    outputs: orderedOutputs,
    finalText,
    provider: summaryProvider
  };
  onEvent?.({ type: 'complete', result });
  return result;
}

const FACTORY_NODE_RULES = [
  { id: 'sb-manhattan', pattern: /\b(nyc|new york|manhattan|subway|succession|wall street|brooklyn|finance)\b/i },
  { id: 'sb-monsoon', pattern: /\b(india|pune|monsoon|mumbai|upi|chai|khata|deccan|civic|flood)\b/i },
  { id: 'sb-parallax', pattern: /\b(space|sci[- ]?fi|orbital|station|ring|habitat|mars|cyberpunk)\b/i },
  { id: 'sb-tidebell', pattern: /\b(mystery|cave|acoustic|sound|bell|ocean|tide|music|concert)\b/i },
  { id: 'sim-quadtree', pattern: /\b(dispatch|taxi|ride|quadtree|traffic|spatial|routing|map|fogsplit|city)\b/i },
  { id: 'sim-stock', pattern: /\b(stock|market|auction|trade|trading|bid|bidding|crypto|token|economy|money)\b/i },
  { id: 'sim-microgrid', pattern: /\b(grid|power|microgrid|upi|khata|merchant|payment|revolut|rate limit|clearinghouse)\b/i },
  { id: 'ren-ue5-cesium', pattern: /\b(rtx|ue5|unreal|cesium|4k|photoreal|gta|flight simulator|high[- ]?end pc)\b/i },
  { id: 'st-story-creative', pattern: /\b(story|storyline|plot|narrative|viral|video|trailer|social|tiktok|instagram|linkedin|reddit|twitter)\b/i },
  { id: 'st-commissions', pattern: /\b(agent[- ]to[- ]agent|commission|hire|autonomous|economy|multi[- ]agent|crucible)\b/i },
  { id: 'st-cast', pattern: /\b(character|npc|human|people|talk|dialogue|date|concert|cast|persona)\b/i },
  { id: 'st-onboarding', pattern: /\b(easy|casual|simple|onboard|tutorial|hint|beginner|clear|linear)\b/i },
  { id: 'cr-fantasy', pattern: /\b(viral|fun|immersive|magnetic|aesthetic|vibe|world|realistic|fame)\b/i },
  { id: 'cr-difficulty', pattern: /\b(difficulty|retention|60[- ]?sec|engage|casual|18[- ]?40|interview|learning)\b/i },
  { id: 'cr-g7', pattern: /\b(economy|token|payment|stripe|upi|crypto|ledger|market|bid|stock|monetiz)\b/i }
];

/**
 * Phase 2: Compiles a natural-language prompt directly onto the 4-layer Node Factory DAG,
 * respecting non-biddable Super-Admin RBAC on adminOnly nodes.
 */
export function compilePromptToFactoryGraph(prompt, factoryLayers = [], agents = [], skills = [], {
  sentinelUnlocked = false,
  criticGate = true
} = {}) {
  const cleanPrompt = String(prompt || '').trim();
  const plan = fallbackRoutePrompt(cleanPrompt, agents, skills, { maxSpecialists: 3, criticGate });

  const matchedNodeIds = new Set();
  const layerSelections = new Map();

  for (const layerObj of factoryLayers) {
    const picked = [];
    for (const node of layerObj.nodes || []) {
      if (node.adminOnly && !sentinelUnlocked) continue;
      const rule = FACTORY_NODE_RULES.find(r => r.id === node.id);
      if (rule && rule.pattern.test(cleanPrompt)) {
        picked.push(node.id);
      } else {
        // Also score custom factory nodes by lexical overlap
        const nodeTokens = new Set(tokenize(`${node.name} ${node.tag || ''} ${node.desc || ''}`));
        const hits = tokenize(cleanPrompt).filter(t => nodeTokens.has(t)).length;
        if (hits >= 2) picked.push(node.id);
      }
    }

    // Guarantee every layer has at least one sensible non-admin node wired
    if (picked.length === 0) {
      const defaultsByLayer = {
        1: 'sb-manhattan',
        2: 'sim-quadtree',
        3: 'st-story-creative',
        4: 'cr-g7'
      };
      const fallback = (layerObj.nodes || []).find(n => n.id === defaultsByLayer[layerObj.layer] && (!n.adminOnly || sentinelUnlocked))
        || (layerObj.nodes || []).find(n => !n.adminOnly || sentinelUnlocked);
      if (fallback) picked.push(fallback.id);
    }

    // Cap to 2 nodes per layer so the graph stays sharp and readable
    const capped = picked.slice(0, 2);
    layerSelections.set(layerObj.layer, capped);
    for (const id of capped) matchedNodeIds.add(id);
  }

  return {
    prompt: cleanPrompt,
    nodeIds: [...matchedNodeIds],
    byLayer: Object.fromEntries(layerSelections),
    skills: plan.skills,
    specialistIds: plan.specialistIds,
    criticAgent: plan.criticAgent,
    rationale: `Auto-wired ${matchedNodeIds.size} DAG nodes across L1–L4 + specialists (${plan.specialistIds.join(', ')})${plan.skills.length ? ` · skills: ${plan.skills.join(', ')}` : ''}.`
  };
}
