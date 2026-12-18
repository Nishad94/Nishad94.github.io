// Game AI Studio — Automatic Multi-Agent & Skill Orchestrator
// Pure ES module (zero runtime dependencies):
// 1. Progressive Disclosure manifest (compact metadata for routing; full prompts/SKILL.md lazy-loaded only for selected nodes)
// 2. Strict JSON semantic router + allowlist validator + topological DAG wave scheduler
// 3. Deterministic BM25 + intent-affinity fallback router when live LLM is unavailable or rate-limited
// 4. Optional bounded 1-pass Critic Gate + final Synthesizer
// 5. Phase 2 Prompt-to-Graph compiler for the 4-layer Node Factory DAG

import {
  buildCopilotOrchestrationSystemPrompt,
  COPILOT_MAX_PROMPT_CHARS,
  COPILOT_MAX_SYSTEM_CHARS,
  formatSkillInstructions,
  getOrchestrationRoleInstruction
} from './agent-chat.js';

export const AUTO_AGENT_ID = '__auto__';
export const DEFAULT_MAX_SPECIALISTS = 3;
export const DEFAULT_KEYLESS_MAX_REQUESTS = 4;
export const DEFAULT_SERIAL_MAX_REQUESTS = 5;
export const DEFAULT_GATEWAY_MAX_REQUESTS = 5;
export const DEFAULT_GATEWAY_MAX_REQUEST_BYTES = 32768;
export const DEFAULT_GATEWAY_MAX_MESSAGE_CHARS = 20000;
export const COPILOT_MAX_USER_CHARS = COPILOT_MAX_PROMPT_CHARS;

const UTF8_ENCODER = new TextEncoder();
const VALID_TRANSPORTS = new Set(['keyless', 'byok', 'copilot']);

const RATE_LIMIT_ERROR_CODES = new Set([
  'queue_full',
  'visitor_limit',
  'rate_limited',
  'rate_limit_exceeded',
  'too_many_requests',
  'quota_exceeded'
]);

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
  return candidates.find(id => agentMap.has(id) && !used.has(id))
    || candidates.find(id => agentMap.has(id))
    || null;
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
      if (typeof dep !== 'string' || !dep || !byId.has(dep) || dep === step.id) {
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

  // Feed every specialist deliverable into critic and synthesis while keeping original specialist dependencies intact.
  const allSpecialistIds = specialistSteps.map(s => s.id);

  let upstreamForSynthesis = [...allSpecialistIds];
  let criticAgent = null;

  if (criticGate) {
    criticAgent = pickCriticAgent(allSteps, agentMap);
    if (criticAgent) {
      allSteps.push({
        id: 'critic',
        agent: criticAgent,
        role: 'critic',
        task: `Run a 1-pass blind critique on the specialist proposals for "${cleanText(prompt, 120)}". Flag the sharpest objection, blind spot, or inconsistency and give one concrete repair.`,
        depends_on: [...allSpecialistIds]
      });
      upstreamForSynthesis = [...allSpecialistIds, 'critic'];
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
  maxSpecialists = DEFAULT_MAX_SPECIALISTS,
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
    if (item.depends_on !== undefined && item.depends_on !== null && !Array.isArray(item.depends_on)) {
      throw new OrchestratorPlanError(`Invalid depends_on on step "${stepId}".`);
    }
    specialistSteps.push({
      id: stepId,
      agent: agentId,
      task: cleanText(item.task || prompt || `Apply ${agentId} specialty to the request.`, 280),
      depends_on: Array.isArray(item.depends_on)
        ? item.depends_on.map(d => (typeof d === 'string' ? d.trim() : d))
        : []
    });
  }

  if (specialistSteps.length === 0) {
    throw new OrchestratorPlanError('Routing plan had no valid specialist steps.');
  }

  // Deduplicate edges without stripping empty/null/unknown/self IDs so scheduleWaves rejects malformed DAGs.
  for (const step of specialistSteps) {
    step.depends_on = [...new Set(step.depends_on)];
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
  maxSpecialists = DEFAULT_MAX_SPECIALISTS,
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

export function utf8ByteLength(text) {
  return UTF8_ENCODER.encode(String(text || '')).length;
}

export function measureGatewayPayloadBytes(messages) {
  return utf8ByteLength(JSON.stringify({ mode: 'chat', messages }));
}

function sliceSafeChars(text, maxLen) {
  const str = String(text || '');
  const limit = Math.max(0, Math.floor(maxLen));
  if (str.length <= limit) return str;
  let end = limit;
  if (end > 0) {
    const code = str.charCodeAt(end - 1);
    if (code >= 0xD800 && code <= 0xDBFF) end -= 1;
  }
  return str.slice(0, Math.max(0, end));
}

export function compactStepOutput(text, maxChars = 1100) {
  const clean = String(text || '').trim();
  const limit = Math.max(0, Math.floor(maxChars));
  if (clean.length <= limit) return clean;
  const suffix = '\n…[compacted]';
  if (limit <= suffix.length) return sliceSafeChars(clean, limit).trim();
  const innerLimit = limit - suffix.length;
  const slice = sliceSafeChars(clean, innerLimit);
  const lastBreak = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf('. '));
  const body = (lastBreak > innerLimit * 0.55 ? slice.slice(0, lastBreak + 1) : slice).trim();
  return `${body}${suffix}`;
}

export function boundConversationHistory(history = [], {
  maxMessages = 8,
  maxPerMessage = 1200,
  maxTotalChars = 5000
} = {}) {
  const valid = (Array.isArray(history) ? history : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-maxMessages)
    .map(m => ({ role: m.role, content: compactStepOutput(m.content, maxPerMessage) }));

  if (!valid.length || maxTotalChars <= 0) return [];

  // Keep the most recent turns within the total character budget so full gateway payloads stay under 32 KB.
  const keptReversed = [];
  let totalChars = 0;
  for (let i = valid.length - 1; i >= 0; i--) {
    const entry = valid[i];
    const len = entry.content.length;
    if (keptReversed.length > 0 && totalChars + len > maxTotalChars) break;
    if (keptReversed.length === 0 && len > maxTotalChars) {
      keptReversed.push({ role: entry.role, content: compactStepOutput(entry.content, maxTotalChars) });
      break;
    }
    keptReversed.push(entry);
    totalChars += len;
  }
  return keptReversed.reverse();
}

function normalizeBudgetLimit(value, fallback) {
  if (value === undefined) return fallback;
  if (value === null || value === Infinity) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function normalizeTransportOption(transport, maxConcurrency = 1) {
  if (typeof transport === 'string') {
    const cleaned = transport.trim().toLowerCase();
    if (VALID_TRANSPORTS.has(cleaned)) return { transport: cleaned, explicit: true };
  }
  return { transport: maxConcurrency > 1 ? 'byok' : 'keyless', explicit: false };
}

function isKeylessGatewayProvider(provider) {
  return /\b(?:qwen|self-hosted|local studio(?:\s+llm)?\s+proxy)\b/i.test(String(provider || ''));
}

function isByokOrCopilotProvider(provider) {
  return /\b(?:openai|byok|copilot)\b/i.test(String(provider || ''));
}

function isCopilotRouterSkipError(err) {
  if (!err) return false;
  if (err.skipped === true || err.localSkip === true) return true;
  return /using fast local bm25 router for copilot|copilot text bridge/i.test(String(err.message || ''));
}

function trimMessageContentToPayloadBytes(messages, index, maxRequestBytes) {
  if (measureGatewayPayloadBytes(messages) <= maxRequestBytes) return;
  const original = messages[index].content;
  const suffix = '\n…[compacted]';
  let lo = 0;
  let hi = original.length;
  let best = '';
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const candidate = mid === original.length
      ? original
      : (mid > suffix.length ? `${sliceSafeChars(original, mid - suffix.length).trimEnd()}${suffix}` : sliceSafeChars(original, mid));
    messages[index].content = candidate;
    if (measureGatewayPayloadBytes(messages) <= maxRequestBytes) {
      best = candidate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  messages[index].content = best;
}

export function buildOrchestratedStepMessages({
  step,
  agent,
  matchedSkills = [],
  upstreamOutputs = [],
  userPrompt = '',
  studioContextText = '',
  history = [],
  transport = 'keyless',
  maxRequestBytes,
  maxMessageChars,
  maxUserChars
}) {
  const effectiveTransport = normalizeTransportOption(transport, 1).transport;
  const effectiveMaxUserChars = normalizeBudgetLimit(
    maxUserChars,
    effectiveTransport === 'copilot' ? COPILOT_MAX_USER_CHARS : null
  );
  const effectiveMaxMessageChars = normalizeBudgetLimit(
    maxMessageChars,
    effectiveTransport === 'copilot' ? COPILOT_MAX_SYSTEM_CHARS : DEFAULT_GATEWAY_MAX_MESSAGE_CHARS
  );
  const effectiveMaxRequestBytes = normalizeBudgetLimit(
    maxRequestBytes,
    effectiveTransport === 'copilot' ? null : DEFAULT_GATEWAY_MAX_REQUEST_BYTES
  );

  const identityLine = `You are "${agent.name}" (role_id: ${agent.id}, category: ${agent.category}).`;
  const lensLine = agent.lens ? `Lens: ${agent.lens}` : '';
  const personaBody = String(agent.systemPrompt || agent.mission || 'Respond concretely in your specialist voice.').trim();

  const skillBlock = formatSkillInstructions(matchedSkills);
  const roleInstruction = getOrchestrationRoleInstruction(step.role);

  let includeContext = Boolean(studioContextText);
  const buildSystemContent = () => (
    effectiveTransport === 'copilot'
      ? [
          buildCopilotOrchestrationSystemPrompt(agent, { matchedSkills, role: step.role }),
          includeContext ? studioContextText : ''
        ].filter(Boolean).join('\n\n')
      : [
          identityLine,
          lensLine,
          personaBody,
          skillBlock,
          includeContext ? studioContextText : '',
          roleInstruction
        ].filter(Boolean).join('\n\n')
  );

  let promptText = String(userPrompt || '').trim();
  let taskText = String(step.task || '').trim();
  let upstreamPerItem = 1100;
  let historyEntries = boundConversationHistory(history);

  const formatHistoryBlock = entries => (
    entries.length
      ? 'Recent Conversation History:\n' + entries.map(m =>
          `${m.role === 'user' ? 'Creative Director' : 'Orchestrator'}:\n${m.content}`
        ).join('\n\n')
      : ''
  );

  const formatUpstreamBlock = perItem => (
    upstreamOutputs.length
      ? 'Upstream Outputs (compacted):\n' + upstreamOutputs.map(up =>
          `### ${up.agentName} (${up.agentId} · ${up.role})\n${compactStepOutput(up.text, perItem)}`
        ).join('\n\n')
      : ''
  );

  const buildUserContent = (entries = historyEntries, perItem = upstreamPerItem, pText = promptText, tText = taskText) => {
    const parts = [];
    const hBlock = formatHistoryBlock(entries);
    if (hBlock) parts.push(hBlock);
    parts.push(
      `Original Creative Director Prompt:\n${pText}`,
      `Your Assigned Sub-Task:\n${tText}`
    );
    const uBlock = formatUpstreamBlock(perItem);
    if (uBlock) parts.push(uBlock);
    return parts.join('\n\n');
  };

  // Enforce per-user-message character budget (e.g. 4,000 chars for Copilot bridge or 20,000 chars for gateway).
  // Always reserve room for the current task, prompt, and upstream outputs before adding optional history.
  const userCharLimit = (effectiveMaxUserChars !== null && effectiveMaxMessageChars !== null)
    ? Math.min(effectiveMaxUserChars, effectiveMaxMessageChars)
    : (effectiveMaxUserChars ?? effectiveMaxMessageChars);

  if (userCharLimit !== null) {
    const requiredWithoutHistory = buildUserContent([], upstreamPerItem, promptText, taskText);
    if (requiredWithoutHistory.length > userCharLimit) {
      historyEntries = [];
      if (upstreamOutputs.length > 0) {
        const taskCap = Math.min(taskText.length, Math.max(120, Math.floor(userCharLimit * 0.2)));
        taskText = compactStepOutput(taskText, taskCap);
        const skeletonLen = buildUserContent([], 0, '', taskText).length;
        const available = Math.max(0, userCharLimit - skeletonLen);
        const minPromptShare = Math.min(promptText.length, Math.max(160, Math.floor(available * 0.25)));
        const maxPromptShare = Math.min(promptText.length, Math.max(minPromptShare, Math.floor(available * 0.45)));
        const fullUpstreamChars = upstreamOutputs.reduce((acc, up) => acc + Math.min(String(up.text || '').trim().length, upstreamPerItem), 0);
        const promptBudget = fullUpstreamChars + maxPromptShare <= available
          ? maxPromptShare
          : Math.min(promptText.length, Math.max(minPromptShare, available - fullUpstreamChars));
        promptText = compactStepOutput(promptText, Math.max(80, promptBudget));
        const remainingForUpstream = Math.max(0, userCharLimit - buildUserContent([], 0, promptText, taskText).length);
        upstreamPerItem = Math.max(40, Math.floor(remainingForUpstream / upstreamOutputs.length));
        while (buildUserContent([], upstreamPerItem, promptText, taskText).length > userCharLimit && upstreamPerItem > 24) {
          upstreamPerItem = Math.max(24, upstreamPerItem - 24);
        }
      }
      if (buildUserContent([], upstreamPerItem, promptText, taskText).length > userCharLimit) {
        const overflow = buildUserContent([], upstreamPerItem, promptText, taskText).length - userCharLimit;
        promptText = compactStepOutput(promptText, Math.max(40, promptText.length - overflow));
      }
      if (buildUserContent([], upstreamPerItem, promptText, taskText).length > userCharLimit) {
        const overflow = buildUserContent([], upstreamPerItem, promptText, taskText).length - userCharLimit;
        taskText = compactStepOutput(taskText, Math.max(40, taskText.length - overflow));
      }
    } else if (historyEntries.length > 0) {
      const remainingForHistory = userCharLimit - requiredWithoutHistory.length - 'Recent Conversation History:\n'.length - 2;
      if (remainingForHistory < 80) {
        historyEntries = [];
      } else {
        historyEntries = boundConversationHistory(history, {
          maxTotalChars: remainingForHistory,
          maxPerMessage: Math.min(1200, remainingForHistory)
        });
        while (historyEntries.length > 0 && buildUserContent(historyEntries).length > userCharLimit) {
          if (historyEntries.length > 1) {
            historyEntries.shift();
          } else {
            const overflow = buildUserContent(historyEntries).length - userCharLimit;
            const nextCap = historyEntries[0].content.length - overflow;
            if (nextCap < 40) historyEntries = [];
            else historyEntries[0] = { role: historyEntries[0].role, content: compactStepOutput(historyEntries[0].content, nextCap) };
          }
        }
      }
    }
  }

  let sysContent = buildSystemContent();
  let userContent = buildUserContent();

  if (userCharLimit !== null && userContent.length > userCharLimit) {
    userContent = compactStepOutput(userContent, userCharLimit);
  }

  const skillNames = matchedSkills.map(sk => sk.id || sk.name).filter(Boolean).join(', ');
  const buildSystemOverflowError = reason => new OrchestratorPlanError(
    skillNames
      ? `Selected skill instruction payload (${skillNames}) exceeds ${reason}; refusing to truncate skill or orchestration role instructions.`
      : `Required system prompt for "${agent.id}" exceeds ${reason}; refusing to truncate orchestration role instructions.`
  );

  // Enforce per-message char cap on system message; trim only optional context and never truncate skills or role text.
  if (effectiveMaxMessageChars !== null && sysContent.length > effectiveMaxMessageChars) {
    if (includeContext) {
      includeContext = false;
      sysContent = buildSystemContent();
    }
    if (sysContent.length > effectiveMaxMessageChars) {
      throw buildSystemOverflowError(
        `per-message limit (${sysContent.length} > ${effectiveMaxMessageChars} chars)`
      );
    }
  }

  const messages = [
    { role: 'system', content: sysContent },
    { role: 'user', content: userContent }
  ];

  // Enforce exact serialized UTF-8 byte ceiling (32,768 bytes on the self-hosted gateway).
  // Trim optional studio context, conversation history, and upstream compaction first; never truncate skills or role text.
  if (effectiveMaxRequestBytes !== null && measureGatewayPayloadBytes(messages) > effectiveMaxRequestBytes) {
    if (includeContext) {
      includeContext = false;
      messages[0].content = buildSystemContent();
    }

    while (historyEntries.length > 0 && measureGatewayPayloadBytes(messages) > effectiveMaxRequestBytes) {
      if (historyEntries.length > 1) {
        historyEntries.shift();
      } else if (historyEntries[0].content.length > 320) {
        historyEntries[0] = {
          role: historyEntries[0].role,
          content: compactStepOutput(historyEntries[0].content, Math.floor(historyEntries[0].content.length / 2))
        };
      } else {
        historyEntries = [];
      }
      messages[1].content = buildUserContent();
    }

    while (upstreamOutputs.length > 0 && upstreamPerItem > 140 && measureGatewayPayloadBytes(messages) > effectiveMaxRequestBytes) {
      upstreamPerItem = Math.max(140, Math.floor(upstreamPerItem * 0.65));
      messages[1].content = buildUserContent();
    }

    while (promptText.length > 240 && measureGatewayPayloadBytes(messages) > effectiveMaxRequestBytes) {
      promptText = compactStepOutput(promptText, Math.max(240, Math.floor(promptText.length * 0.65)));
      messages[1].content = buildUserContent();
    }

    if (measureGatewayPayloadBytes(messages) > effectiveMaxRequestBytes) {
      // Verify the required system message (persona + complete skills + orchestration role) leaves room for the user message.
      const systemOnlyBytes = measureGatewayPayloadBytes([
        { role: 'system', content: messages[0].content },
        { role: 'user', content: '' }
      ]);
      const minUserReserveBytes = Math.min(256, Math.max(64, Math.floor(effectiveMaxRequestBytes * 0.05)));
      if (systemOnlyBytes + minUserReserveBytes > effectiveMaxRequestBytes) {
        throw buildSystemOverflowError(
          `request byte limit (${systemOnlyBytes} system bytes vs ${effectiveMaxRequestBytes}-byte max)`
        );
      }
      trimMessageContentToPayloadBytes(messages, 1, effectiveMaxRequestBytes);
      if (measureGatewayPayloadBytes(messages) > effectiveMaxRequestBytes) {
        throw buildSystemOverflowError(
          `request byte limit (${measureGatewayPayloadBytes(messages)} > ${effectiveMaxRequestBytes} bytes)`
        );
      }
    }
  }

  return messages;
}

function extractRateLimitInfo(err) {
  if (!err) return null;
  const status = Number(err.status ?? err.statusCode ?? 0);
  const rawCode = typeof err.code === 'string' ? err.code.trim() : '';
  const msg = String(err.message || '');
  const inferredCode = rawCode
    || (msg.match(/\b(queue_full|visitor_limit|rate_limit_exceeded|rate_limited|too_many_requests|quota_exceeded)\b/i)?.[1]?.toLowerCase())
    || (status === 429 || /\bHTTP\s*429\b/i.test(msg) ? 'rate_limited' : '');

  const isRateLimited = status === 429
    || RATE_LIMIT_ERROR_CODES.has(inferredCode.toLowerCase())
    || /\bHTTP\s*429\b/i.test(msg);

  if (!isRateLimited) return null;

  let retryAfter = (err.retryAfter !== undefined && err.retryAfter !== null && Number.isFinite(Number(err.retryAfter)) && Number(err.retryAfter) >= 0)
    ? Math.ceil(Number(err.retryAfter))
    : null;
  if (retryAfter === null) {
    const match = msg.match(/retry\s+after\s+(?:~?\d+\s+(?:hours?|minutes?)\s*\()?(\d+)\s*s/i);
    if (match) retryAfter = Number(match[1]);
  }

  const code = inferredCode || 'rate_limited';
  let guidance;
  if (retryAfter !== null && retryAfter > 0) {
    if (retryAfter >= 3600) {
      const hours = Math.ceil(retryAfter / 3600);
      guidance = `Wait ~${hours} hour${hours === 1 ? '' : 's'} (${retryAfter}s) before retrying, or set an optional BYOK OpenAI key in the Agent Hub header.`;
    } else if (retryAfter >= 60) {
      const mins = Math.ceil(retryAfter / 60);
      guidance = `Wait ~${mins} minute${mins === 1 ? '' : 's'} (${retryAfter}s) before retrying.`;
    } else {
      guidance = `Wait ${retryAfter}s before retrying.`;
    }
  } else {
    guidance = 'Wait a moment before retrying, or set an optional BYOK OpenAI key in the Agent Hub header.';
  }

  return {
    status: 429,
    code,
    retryAfter,
    message: msg || `HTTP 429 (${code})`,
    guidance
  };
}

function resolveRequestBudget({ transport, maxRequests, keylessBudget, maxConcurrency }) {
  if (maxRequests !== undefined && maxRequests !== null) {
    if (maxRequests === Infinity) return null;
    const n = Number(maxRequests);
    if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  }
  if (keylessBudget === false) return null;
  if (keylessBudget === true) return DEFAULT_KEYLESS_MAX_REQUESTS;
  if (typeof keylessBudget === 'number' && Number.isFinite(keylessBudget) && keylessBudget >= 0) {
    return Math.floor(keylessBudget);
  }
  if (keylessBudget && typeof keylessBudget === 'object' && keylessBudget.maxRequests !== undefined) {
    const n = Number(keylessBudget.maxRequests);
    if (n === Infinity) return null;
    if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  }
  const { transport: effectiveTransport } = normalizeTransportOption(transport, maxConcurrency);
  if (effectiveTransport === 'copilot' || effectiveTransport === 'byok') return null;
  return DEFAULT_GATEWAY_MAX_REQUESTS;
}

function fitPlanToRequestBudget(plan, remainingBudget, agentMap, { prompt = '', totalBudget = remainingBudget } = {}) {
  if (remainingBudget === null || plan.steps.length <= remainingBudget || remainingBudget <= 0) {
    return plan;
  }

  const specialistSteps = plan.steps
    .filter(s => s.role === 'specialist')
    .map(s => ({ id: s.id, agent: s.agent, task: s.task, depends_on: [...(s.depends_on || [])] }));

  // 1. First try dropping the optional Critic Gate while preserving all specialists + synthesis.
  if (plan.criticAgent) {
    const withoutCritic = decorateWithCriticAndSynthesis(specialistSteps, agentMap, {
      criticGate: false,
      prompt
    });
    if (withoutCritic.steps.length <= remainingBudget) {
      const note = `Skipped Critic Gate to stay within ${totalBudget}-request budget.`;
      return {
        ...plan,
        criticAgent: null,
        synthesizerAgent: withoutCritic.synthesizerAgent,
        steps: withoutCritic.steps,
        waves: scheduleWaves(withoutCritic.steps),
        budgetAdjusted: true,
        budgetNote: plan.budgetNote ? `${plan.budgetNote} ${note}` : note,
        rationale: cleanText(`${plan.rationale} (${note})`, 240)
      };
    }
  }

  // 2. Otherwise keep the topologically earliest specialist prefix that fits within budget (+ synthesizer when >=2).
  const hasSynth = Boolean(pickSynthesizerAgent(specialistSteps, agentMap));
  const maxKept = hasSynth
    ? (remainingBudget <= 2 ? 1 : Math.min(specialistSteps.length, remainingBudget - 1))
    : Math.min(specialistSteps.length, remainingBudget);
  const orderedSpecialists = scheduleWaves(specialistSteps).flat().slice(0, maxKept);
  const decorated = decorateWithCriticAndSynthesis(orderedSpecialists, agentMap, {
    criticGate: false,
    prompt
  });
  const mode = orderedSpecialists.length === 1
    ? 'single'
    : (orderedSpecialists.some(s => s.depends_on.length > 0) ? 'sequential' : 'parallel');
  const note = `Capped plan to ${decorated.steps.length} step${decorated.steps.length === 1 ? '' : 's'} to stay within ${totalBudget}-request budget.`;

  return {
    ...plan,
    mode,
    specialistIds: orderedSpecialists.map(s => s.agent),
    criticAgent: null,
    synthesizerAgent: decorated.synthesizerAgent,
    steps: decorated.steps,
    waves: scheduleWaves(decorated.steps),
    budgetAdjusted: true,
    budgetNote: plan.budgetNote ? `${plan.budgetNote} ${note}` : note,
    rationale: cleanText(`${plan.rationale} (${note})`, 240)
  };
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

function buildRateLimitSummaryText(rateLimit, orderedOutputs) {
  const completed = orderedOutputs.filter(o => !o.offline && !o.rateLimited && !o.deferred);
  const partialOutputs = orderedOutputs.filter(o => o.partial && !o.deferred);
  const deferred = orderedOutputs.filter(o => o.deferred);
  const lines = [
    `### Rate Limit Reached — HTTP ${rateLimit.status} (\`${rateLimit.code}\`)`,
    '',
    `- **Retry Guidance:** ${rateLimit.guidance}`,
    `- **Progress:** ${completed.length}/${orderedOutputs.length} step(s) completed before stopping${partialOutputs.length ? ` (${partialOutputs.length} partial)` : ''}${deferred.length ? `; deferred ${deferred.map(d => `\`${d.stepId}\``).join(', ')} to avoid hammering the rate-limited gateway` : ''}.`
  ];
  if (completed.length || partialOutputs.length) {
    lines.push('', '#### Completed Partial Outputs');
    for (const rec of [...completed, ...partialOutputs]) {
      lines.push(`**${rec.agentName}** (\`${rec.agentId}\`):\n${compactStepOutput(rec.text, 700)}`);
    }
  }
  return lines.join('\n');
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
  maxSpecialists = DEFAULT_MAX_SPECIALISTS,
  maxConcurrency = 1,
  transport,
  maxRequests,
  keylessBudget,
  maxRequestBytes,
  maxMessageChars,
  maxUserChars,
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
  const normalizedTransport = normalizeTransportOption(transport, maxConcurrency);
  let effectiveTransport = normalizedTransport.transport;
  const explicitTransport = normalizedTransport.explicit;
  const hasExplicitBudget = (maxRequests !== undefined && maxRequests !== null)
    || (keylessBudget !== undefined && keylessBudget !== null);
  const explicitUncapped = maxRequests === Infinity
    || keylessBudget === false
    || (keylessBudget && typeof keylessBudget === 'object' && keylessBudget.maxRequests === Infinity);

  let requestBudget = resolveRequestBudget({
    transport: effectiveTransport,
    maxRequests,
    keylessBudget,
    maxConcurrency
  });
  let effectiveConcurrency = maxConcurrency;
  let requestsUsed = 0;
  let keylessRequestsUsed = 0;
  let routerRanWithoutByokProvider = false;
  let keylessFallbackActivated = false;
  let rateLimitState = null;

  const activateKeylessFallbackBudget = (targetPlan = null) => {
    if (explicitUncapped) return false;
    effectiveTransport = 'keyless';
    effectiveConcurrency = 1;
    keylessFallbackActivated = true;
    if (requestBudget === null) requestBudget = DEFAULT_GATEWAY_MAX_REQUESTS;
    if (routerRanWithoutByokProvider) {
      keylessRequestsUsed++;
      routerRanWithoutByokProvider = false;
    }
    if (targetPlan) {
      targetPlan.transport = effectiveTransport;
      targetPlan.requestBudget = requestBudget;
      targetPlan.budgetAdjusted = true;
    }
    return true;
  };

  // Stage 1: Route prompt -> validated DAG plan
  let plan;
  if (Array.isArray(forcedAgentIds) && forcedAgentIds.length > 0) {
    plan = fallbackRoutePrompt(cleanPrompt, agents, skills, {
      maxSpecialists,
      criticGate,
      forcedAgentIds,
      forcedSkillIds
    });
  } else if (effectiveTransport === 'copilot') {
    plan = fallbackRoutePrompt(cleanPrompt, agents, skills, {
      maxSpecialists,
      criticGate
    });
  } else if (typeof invokeLlm === 'function' && (requestBudget === null || requestBudget > 4)) {
    let routerCounted = false;
    try {
      const routerMessages = buildRouterMessages(cleanPrompt, agents, skills, { history, criticGate });
      const routed = await invokeLlm({
        kind: 'route',
        messages: routerMessages,
        signal
      });
      requestsUsed++;
      routerCounted = true;
      if (effectiveTransport === 'keyless') {
        keylessRequestsUsed++;
      } else if (isKeylessGatewayProvider(routed?.provider)) {
        keylessRequestsUsed++;
        activateKeylessFallbackBudget();
      } else if (!isByokOrCopilotProvider(routed?.provider)) {
        routerRanWithoutByokProvider = true;
      }
      plan = validateRoutingPlan(routed?.text ?? routed, agents, skills, {
        maxSpecialists,
        criticGate,
        prompt: cleanPrompt,
        routerSource: 'llm'
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      if (!routerCounted && !explicitTransport && isCopilotRouterSkipError(err)) {
        // Legacy callers (e.g. Copilot text bridge) skip LLM routing locally without hitting a gateway.
        effectiveTransport = 'copilot';
        if (!hasExplicitBudget) requestBudget = null;
        plan = fallbackRoutePrompt(cleanPrompt, agents, skills, {
          maxSpecialists,
          criticGate
        });
        plan.routerFallbackReason = cleanText(err?.message || 'Using local BM25 router', 140);
      } else {
        if (!routerCounted) {
          requestsUsed++;
          routerCounted = true;
          if (effectiveTransport === 'keyless') {
            keylessRequestsUsed++;
          } else if (isKeylessGatewayProvider(err?.provider)) {
            keylessRequestsUsed++;
            activateKeylessFallbackBudget();
          } else if (!isByokOrCopilotProvider(err?.provider)) {
            routerRanWithoutByokProvider = true;
          }
        }
        const rl = extractRateLimitInfo(err);
        if (rl) rateLimitState = rl;
        plan = fallbackRoutePrompt(cleanPrompt, agents, skills, {
          maxSpecialists,
          criticGate
        });
        plan.routerFallbackReason = cleanText(rl ? `HTTP 429 (${rl.code}): ${rl.guidance}` : (err?.message || 'Router unavailable'), 140);
      }
    }
  } else {
    plan = fallbackRoutePrompt(cleanPrompt, agents, skills, {
      maxSpecialists,
      criticGate
    });
    if (typeof invokeLlm === 'function' && requestBudget !== null && requestBudget <= 4) {
      const note = `Used local BM25 router to preserve ${requestBudget}-request budget.`;
      plan.budgetAdjusted = true;
      plan.budgetNote = note;
      plan.rationale = cleanText(`${plan.rationale} (${note})`, 240);
    }
  }

  plan.transport = effectiveTransport;
  if (requestBudget !== null) {
    plan.requestBudget = requestBudget;
    if (!rateLimitState) {
      const usedForBudget = keylessFallbackActivated ? keylessRequestsUsed : requestsUsed;
      const remaining = Math.max(0, requestBudget - usedForBudget);
      plan = fitPlanToRequestBudget(plan, remaining, agentMap, {
        prompt: cleanPrompt,
        totalBudget: requestBudget
      });
      plan.transport = effectiveTransport;
      plan.requestBudget = requestBudget;
    }
  }

  const matchedSkills = plan.skills.map(id => skillMap.get(id)).filter(Boolean);
  if (typeof invokeLlm === 'function' && !rateLimitState) {
    // Reject oversized skills or required system prompts before invoking any model step.
    for (const step of plan.steps) {
      const agent = agentMap.get(step.agent);
      buildOrchestratedStepMessages({
        step,
        agent,
        matchedSkills,
        upstreamOutputs: [],
        userPrompt: cleanPrompt,
        studioContextText: '',
        history: [],
        transport: effectiveTransport,
        maxRequestBytes,
        maxMessageChars,
        maxUserChars
      });
    }
  }
  onEvent?.({ type: 'plan', plan, matchedSkills });

  // Stage 2: Execute topological waves with bounded context compaction & hardware-aware concurrency
  const stepResults = new Map();
  let lastProvider = '';
  let offlineCount = 0;

  for (let waveIndex = 0; waveIndex < plan.waves.length; waveIndex++) {
    const wave = plan.waves[waveIndex];
    onEvent?.({ type: 'wave_start', waveIndex, totalWaves: plan.waves.length, stepIds: wave.map(s => s.id) });

    await runPool(wave, effectiveConcurrency, async step => {
      if (signal?.aborted) {
        const abortErr = new Error('Orchestration aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      const agent = agentMap.get(step.agent);
      const upstreamOutputs = (step.depends_on || [])
        .map(depId => stepResults.get(depId))
        .filter(rec => rec && !rec.budgetDeferred);

      onEvent?.({ type: 'step_start', step, agent, waveIndex });

      let text = '';
      let provider = '';
      let offline = false;
      let partial = false;
      let rateLimited = false;
      let deferred = false;
      let budgetDeferred = false;
      let errorStatus = null;
      let errorCode = null;
      let retryAfter = null;

      const usedForBudget = keylessFallbackActivated ? keylessRequestsUsed : requestsUsed;
      const remainingBudget = requestBudget === null ? Infinity : Math.max(0, requestBudget - usedForBudget);
      const remainingStepsFromHere = plan.waves
        .slice(waveIndex)
        .reduce((sum, w) => sum + w.length, 0);
      const shouldSkipCriticForBudget = step.role === 'critic'
        && Boolean(plan.synthesizerAgent)
        && requestBudget !== null
        && remainingStepsFromHere > remainingBudget;

      if (rateLimitState) {
        offline = true;
        rateLimited = true;
        deferred = true;
        offlineCount++;
        errorStatus = rateLimitState.status;
        errorCode = rateLimitState.code;
        retryAfter = rateLimitState.retryAfter;
        provider = `Deferred (HTTP 429 · ${rateLimitState.code})`;
        text = `Deferred after upstream HTTP 429 (\`${rateLimitState.code}\`). ${rateLimitState.guidance}`;
      } else if (typeof invokeLlm === 'function' && (remainingBudget <= 0 || shouldSkipCriticForBudget)) {
        offline = true;
        deferred = true;
        budgetDeferred = true;
        offlineCount++;
        provider = shouldSkipCriticForBudget
          ? `Skipped (${requestBudget}-Request Keyless Budget)`
          : `Deferred (${requestBudget}-Request Budget Reached)`;
        text = shouldSkipCriticForBudget
          ? `Skipped Critic Gate to reserve the final request in the ${requestBudget}-request keyless budget for synthesis.`
          : `Deferred to stay within the ${requestBudget}-request keyless budget.`;
      } else if (typeof invokeLlm === 'function') {
        const messages = buildOrchestratedStepMessages({
          step,
          agent,
          matchedSkills,
          upstreamOutputs,
          userPrompt: cleanPrompt,
          studioContextText,
          history,
          transport: effectiveTransport,
          maxRequestBytes,
          maxMessageChars,
          maxUserChars
        });
        const countedKeylessBeforeCall = effectiveTransport === 'keyless';
        requestsUsed++;
        if (countedKeylessBeforeCall) keylessRequestsUsed++;
        try {
          const resp = await invokeLlm({
            kind: 'step',
            step,
            agent,
            skillIds: [...plan.skills],
            matchedSkills,
            messages,
            signal,
            onDelta: partial => onEvent?.({ type: 'step_delta', step, agent, text: partial })
          });
          text = String(resp?.text ?? resp ?? '').trim();
          provider = resp?.provider || 'Studio LLM';
          if (!text) {
            const emptyErr = new Error('Empty specialist reply');
            if (resp?.provider) emptyErr.provider = resp.provider;
            throw emptyErr;
          }
          lastProvider = provider;
          if (!countedKeylessBeforeCall && isKeylessGatewayProvider(provider)) {
            keylessRequestsUsed++;
            if (effectiveTransport !== 'keyless') {
              activateKeylessFallbackBudget(plan);
            }
          }
        } catch (err) {
          if (err?.name === 'AbortError' || err instanceof OrchestratorPlanError) throw err;
          if (!countedKeylessBeforeCall && isKeylessGatewayProvider(err?.provider)) {
            keylessRequestsUsed++;
            if (effectiveTransport !== 'keyless') {
              activateKeylessFallbackBudget(plan);
            }
          }
          const rl = extractRateLimitInfo(err);
          const partialText = typeof err?.partialText === 'string' ? err.partialText.trim() : '';
          offline = true;
          offlineCount++;
          if (rl) {
            rateLimitState = rl;
            rateLimited = true;
            errorStatus = rl.status;
            errorCode = rl.code;
            retryAfter = rl.retryAfter;
            provider = rl.retryAfter !== null
              ? `Rate Limited (HTTP 429 · ${rl.code} · Retry ${rl.retryAfter}s)`
              : `Rate Limited (HTTP 429 · ${rl.code})`;
            if (partialText) {
              partial = true;
              text = `${partialText}\n\n*(Stream interrupted: HTTP 429 · \`${rl.code}\`. ${rl.guidance} Stopped remaining orchestration steps.)*`;
            } else {
              text = `Rate limited (HTTP 429 · \`${rl.code}\`). ${rl.guidance} Stopped remaining orchestration steps.`;
            }
            onEvent?.({
              type: 'step_error',
              step,
              agent,
              error: rl.message,
              status: rl.status,
              code: rl.code,
              retryAfter: rl.retryAfter,
              rateLimited: true,
              ...(partialText ? { partial: true, partialText } : {})
            });
          } else if (partialText) {
            partial = true;
            errorCode = typeof err?.code === 'string' && err.code.trim() ? err.code.trim() : 'stream_interrupted';
            const reason = err?.code
              ? `${err.code}${err.message && !String(err.message).includes(err.code) ? ` — ${cleanText(err.message, 120)}` : ''}`
              : cleanText(err?.message || 'stream interrupted', 120);
            const providerBase = err?.provider || lastProvider || 'Studio LLM';
            provider = `${providerBase} (Partial · ${errorCode})`;
            text = `${partialText}\n\n*(Stream interrupted: ${reason}. Partial reply preserved.)*`;
            onEvent?.({
              type: 'step_error',
              step,
              agent,
              error: err.message,
              code: errorCode,
              partial: true,
              partialText
            });
          } else {
            provider = 'Offline Persona Draft (Live LLM Paused)';
            text = buildOfflineStepDraft(step, agent, matchedSkills, cleanPrompt, upstreamOutputs);
            onEvent?.({ type: 'step_error', step, agent, error: err.message });
          }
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
        offline,
        ...(partial ? { partial: true, errorCode } : {}),
        ...(rateLimited ? { rateLimited: true, errorStatus, errorCode, retryAfter } : {}),
        ...(deferred ? { deferred: true } : {}),
        ...(budgetDeferred ? { budgetDeferred: true } : {})
      };
      stepResults.set(step.id, record);
      onEvent?.({ type: 'step_done', step, agent, record });
      return record;
    });
  }

  const orderedOutputs = plan.steps.map(s => stepResults.get(s.id)).filter(Boolean);
  const deferredStepIds = orderedOutputs.filter(o => o.deferred).map(o => o.stepId);

  let finalText;
  let summaryProvider;
  if (rateLimitState) {
    finalText = buildRateLimitSummaryText(rateLimitState, orderedOutputs);
    summaryProvider = rateLimitState.retryAfter !== null
      ? `Rate Limited (HTTP 429 · ${rateLimitState.code} · Retry ${rateLimitState.retryAfter}s)`
      : `Rate Limited (HTTP 429 · ${rateLimitState.code})`;
    onEvent?.({ type: 'rate_limited', rateLimit: rateLimitState, deferredStepIds });
  } else {
    const finalStep = orderedOutputs.find(o => o.role === 'synthesizer') || orderedOutputs.at(-1);
    finalText = finalStep?.text || '';
    const allBudgetDeferred = orderedOutputs.length > 0 && orderedOutputs.every(o => o.budgetDeferred);
    const anyPartial = orderedOutputs.some(o => o.partial);
    summaryProvider = allBudgetDeferred
      ? `Deferred (${requestBudget}-Request Budget Reached)`
      : finalStep?.partial
        ? finalStep.provider
        : (offlineCount === orderedOutputs.length && !anyPartial)
          ? 'Offline Orchestrated Draft (Live LLM Paused)'
          : (lastProvider || (anyPartial ? orderedOutputs.find(o => o.partial)?.provider : '') || 'Studio Auto-Orchestrator');
  }

  const result = {
    plan,
    matchedSkills,
    outputs: orderedOutputs,
    finalText,
    provider: summaryProvider,
    transport: effectiveTransport,
    requestsUsed,
    requestBudget,
    rateLimited: Boolean(rateLimitState),
    rateLimit: rateLimitState,
    deferredStepIds
  };
  onEvent?.({ type: 'complete', result });
  return result;
}

const FACTORY_NODE_RULES = [
  {
    id: 'sb-manhattan',
    pattern: /\b(?:nyc|new york|manhattan|subways?|succession|wall street|brooklyn|financ(?:e|es|ial|ing))\b/i,
    explicitPattern: /\b(?:nyc|new york|manhattan|wall street|brooklyn|succession|subways?)\b/i
  },
  {
    id: 'sb-monsoon',
    pattern: /\b(?:india|indian|pune|monsoons?|mumbai|upi|chai|khata|deccan|civic|floods?|flooding)\b/i,
    explicitPattern: /\b(?:pune|monsoons?|mumbai|nilaward|deccan|india|indian)\b/i
  },
  {
    id: 'sb-parallax',
    pattern: /\b(?:space|sci[- ]?fi|orbit(?:al|s)?|stations?|rings?|habitats?|mars|cyberpunk)\b/i,
    explicitPattern: /\b(?:parallax|orbit(?:al|s)?|l5|mars|cyberpunk|sci[- ]?fi)\b/i
  },
  {
    id: 'sb-tidebell',
    pattern: /\b(?:myster(?:y|ies)|caves?|caverns?|acoustics?|sounds?|bells?|oceans?|tides?|tidal|music(?:al)?|concerts?)\b/i,
    explicitPattern: /\b(?:tidebell|karst|limestone|caves?|caverns?|bells?|acoustics?)\b/i
  },
  {
    id: 'sim-quadtree',
    pattern: /\b(?:dispatch(?:er|es|ing)?|taxis?|cabs?|rides?|quadtrees?|traffic|spatial|rout(?:e|es|ing)|maps?|fogsplit|cit(?:y|ies))\b/i,
    explicitPattern: /\b(?:quadtrees?|dispatch(?:er|es|ing)?|fogsplit|hungarian)\b/i
  },
  {
    id: 'sim-stock',
    pattern: /\b(?:stocks?|markets?|auctions?|trad(?:e|es|ing|ers?)|bids?|bidding|crypto|tokens?|econom(?:y|ies|ic|ics)|money)\b/i,
    explicitPattern: /\b(?:stocks?|auctions?|vickrey|trad(?:e|es|ing|ers?)|crypto)\b/i
  },
  {
    id: 'sim-microgrid',
    pattern: /\b(?:grids?|power|microgrids?|upi|khata|merchants?|payments?|revolut|rate[- ]?limits?|clearinghouses?)\b/i,
    explicitPattern: /\b(?:microgrids?|upi|khata|clearinghouses?|revolut|rate[- ]?limits?)\b/i
  },
  {
    id: 'ren-ue5-cesium',
    pattern: /\b(?:rtx|ue5(?:\.\d+)?|unreal(?:\s+engine)?|cesium|4k|photoreal(?:istic|ism)?|nanite|lumen|gta|flight simulators?|high[- ]?end pc)\b/i,
    explicitPattern: /\b(?:rtx|ue5(?:\.\d+)?|unreal(?:\s+engine)?|cesium|nanite|lumen|high[- ]?end pc)\b/i,
    explicitBoost: 18
  },
  {
    id: 'st-story-creative',
    pattern: /\b(?:stor(?:y|ies)|storylines?|plots?|narratives?|viral|videos?|trailers?|teasers?|social|tiktok|instagram|reels?|linkedin|reddit|twitter)\b/i,
    explicitPattern: /\b(?:storylines?|narratives?|trailers?|tiktok|instagram|reels?|linkedin|reddit|twitter)\b/i
  },
  {
    id: 'st-commissions',
    pattern: /\b(?:agent[- ]to[- ]agent|commissions?|commissioned|commissioning|hir(?:e|es|ing)|autonomous|econom(?:y|ies|ic)|multi[- ]?agents?|crucible)\b/i,
    explicitPattern: /\b(?:agent[- ]to[- ]agent|commissions?|commissioned|commissioning|multi[- ]?agents?|crucible)\b/i
  },
  {
    id: 'st-cast',
    pattern: /\b(?:characters?|npcs?|humans?|people|talk(?:ing)?|dialogues?|dat(?:e|es|ing)|concerts?|casts?|personas?|factions?|memor(?:y|ies))\b/i,
    explicitPattern: /\b(?:characters?|npcs?|dialogues?|casts?|personas?|factions?)\b/i
  },
  {
    id: 'st-onboarding',
    pattern: /\b(?:easy|casual|simple|onboard(?:ing|ed|s)?|tutorials?|hints?|beginners?|clear|linear|graspab(?:le|ility))\b/i,
    explicitPattern: /\b(?:onboard(?:ing|ed|s)?|tutorials?|beginners?)\b/i
  },
  {
    id: 'cr-fantasy',
    pattern: /\b(?:viral|fun|immers(?:ive|ion)|magnetic|aesthetics?|vibes?|worlds?|realis(?:tic|m)|fame|fantas(?:y|ies))\b/i,
    explicitPattern: /\b(?:fantas(?:y|ies)|immers(?:ive|ion)|aesthetics?|gu1)\b/i
  },
  {
    id: 'cr-difficulty',
    pattern: /\b(?:difficult(?:y|ies)|retention|60[- ]?sec(?:onds?)?|engage(?:ment|ability|d|s)?|engaging|casual|18[- ]?40|interviews?|learning|replay(?:ability)?)\b/i,
    explicitPattern: /\b(?:difficult(?:y|ies)|retention|60[- ]?sec(?:onds?)?|engage(?:ment|ability|d|s)?|engaging|gu3)\b/i
  },
  {
    id: 'cr-g7',
    pattern: /\b(?:econom(?:y|ies|ic)|tokens?|payments?|stripe|upi|crypto|ledgers?|markets?|bids?|bidding|stocks?|monetiz(?:e|es|ed|ing|ation))\b/i,
    explicitPattern: /\b(?:g7|ledgers?|stripe|upi|multi[- ]?rail|payments?|tokens?)\b/i
  }
];

function countDistinctPatternMatches(text, pattern) {
  if (!pattern) return 0;
  const matches = String(text || '').match(new RegExp(pattern.source, 'gi'));
  if (!matches) return 0;
  return new Set(matches.map(m => m.toLowerCase())).size;
}

/**
 * Phase 2: Compiles a natural-language prompt directly onto the 4-layer Node Factory DAG,
 * respecting non-biddable Super-Admin RBAC on adminOnly nodes.
 */
export function compilePromptToFactoryGraph(prompt, factoryLayers = [], agents = [], skills = [], {
  sentinelUnlocked = false,
  criticGate = true
} = {}) {
  const cleanPrompt = String(prompt || '').trim();
  const promptTokens = tokenize(cleanPrompt);
  const plan = fallbackRoutePrompt(cleanPrompt, agents, skills, { maxSpecialists: DEFAULT_MAX_SPECIALISTS, criticGate });

  const matchedNodeIds = new Set();
  const omittedNodeIds = [];
  const layerSelections = new Map();

  for (const layerObj of factoryLayers) {
    const candidates = [];
    const nodes = layerObj.nodes || [];
    for (let idx = 0; idx < nodes.length; idx++) {
      const node = nodes[idx];
      if (node.adminOnly && !sentinelUnlocked) continue;
      const rule = FACTORY_NODE_RULES.find(r => r.id === node.id);
      const patternHits = rule ? countDistinctPatternMatches(cleanPrompt, rule.pattern) : 0;
      const explicitHits = rule ? countDistinctPatternMatches(cleanPrompt, rule.explicitPattern) : 0;

      // Also score custom factory nodes by lexical overlap
      const nodeTokens = new Set(tokenize(`${node.name} ${node.tag || ''} ${node.desc || ''}`));
      const lexicalHits = new Set(promptTokens.filter(t => nodeTokens.has(t))).size;

      if (patternHits > 0 || explicitHits > 0) {
        const score = (patternHits * 3)
          + (explicitHits * 4)
          + (explicitHits > 0 ? (rule?.explicitBoost || 0) : 0)
          + Math.min(lexicalHits, 2);
        candidates.push({ id: node.id, score, explicitHits, patternHits, idx });
      } else if (lexicalHits >= 2) {
        candidates.push({ id: node.id, score: lexicalHits * 2, explicitHits: 0, patternHits: 0, idx });
      }
    }

    // Rank explicit and multi-keyword matches ahead of weaker matches before capping at 2 nodes per layer.
    candidates.sort((a, b) =>
      b.score - a.score
      || b.explicitHits - a.explicitHits
      || b.patternHits - a.patternHits
      || a.idx - b.idx
    );

    const picked = candidates.map(c => c.id);

    // Guarantee every layer has at least one sensible non-admin node wired
    if (picked.length === 0) {
      const defaultsByLayer = {
        1: 'sb-manhattan',
        2: 'sim-quadtree',
        3: 'st-story-creative',
        4: 'cr-g7'
      };
      const fallback = nodes.find(n => n.id === defaultsByLayer[layerObj.layer] && (!n.adminOnly || sentinelUnlocked))
        || nodes.find(n => !n.adminOnly || sentinelUnlocked);
      if (fallback) picked.push(fallback.id);
    }

    // Cap to 2 nodes per layer so the graph stays sharp and readable
    const capped = picked.slice(0, 2);
    for (const droppedId of picked.slice(2)) omittedNodeIds.push(droppedId);
    layerSelections.set(layerObj.layer, capped);
    for (const id of capped) matchedNodeIds.add(id);
  }

  return {
    prompt: cleanPrompt,
    nodeIds: [...matchedNodeIds],
    omittedNodeIds,
    byLayer: Object.fromEntries(layerSelections),
    skills: plan.skills,
    specialistIds: plan.specialistIds,
    criticAgent: plan.criticAgent,
    rationale: `Auto-wired ${matchedNodeIds.size} DAG nodes across L1–L4 + specialists (${plan.specialistIds.join(', ')})${plan.skills.length ? ` · skills: ${plan.skills.join(', ')}` : ''}.`
  };
}

export function doesAutoWireMatchActiveGraph(lastAutoWire, activeIds) {
  if (!lastAutoWire || !Array.isArray(lastAutoWire.nodeIds)) return false;
  const compiledSet = new Set(lastAutoWire.nodeIds);
  const activeSet = activeIds instanceof Set ? activeIds : new Set(activeIds || []);
  if (compiledSet.size !== activeSet.size) return false;
  for (const id of compiledSet) {
    if (!activeSet.has(id)) return false;
  }
  return true;
}
