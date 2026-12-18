// Game AI Studio — Live Multi-Route Direct Agent Chat Client
// Streams directly from Nishad's keyless self-hosted Qwen3.5-9B gateway (INFERENCE_CHAT_ENDPOINT),
// with seamless fallback to local studio-server proxy (/api/agent-chat) or optional user BYOK OpenAI key.

let cachedInferenceEndpoint = null;
async function getInferenceChatEndpoint() {
  if (cachedInferenceEndpoint !== null) return cachedInferenceEndpoint;
  try {
    const mod = await import('../deployment.js');
    cachedInferenceEndpoint = mod.INFERENCE_CHAT_ENDPOINT || '';
  } catch {
    cachedInferenceEndpoint = '';
  }
  return cachedInferenceEndpoint;
}

const BYOK_KEY_STORAGE = 'nishad_studio_byok_openai_key';
const BYOK_MODEL = 'gpt-4o-mini';

export function getSavedByokKey() {
  try {
    return localStorage.getItem(BYOK_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setSavedByokKey(key) {
  try {
    const clean = String(key || '').trim();
    if (!clean) localStorage.removeItem(BYOK_KEY_STORAGE);
    else localStorage.setItem(BYOK_KEY_STORAGE, clean);
  } catch {
    // Ignore storage quota errors
  }
}

function studioContext({ includeContext = true, snapshot = null, planStream = null, factoryActiveNames = [] }) {
  const ctxLines = [];
  if (includeContext) {
    if (snapshot) {
      ctxLines.push(`Active Studio Run: ${snapshot.run_id || 'unknown'} (mode: ${snapshot.mode || 'lean'}, ${snapshot.stats?.ideas_count || 0} seeds).`);
      const ranked = (snapshot.ranking?.ranked || []).slice(0, 3);
      if (ranked.length) {
        const names = ranked.map(r => {
          const idea = (snapshot.ideas || []).find(i => i.candidate_id === r.candidate_id);
          return `${idea?.payload?.title || r.candidate_id} (${Number(r.weighted_score || 0).toFixed(1)}/100)`;
        });
        ctxLines.push(`Current Top Finalists: ${names.join(', ')}.`);
      }
    }
    if (planStream?.plan_title) {
      const done = (planStream.todos || []).filter(t => t.status === 'done').length;
      const total = (planStream.todos || []).length;
      ctxLines.push(`Live Engineering Plan: ${planStream.plan_title} (${done}/${total} todos done).`);
    }
    if (factoryActiveNames.length) {
      ctxLines.push(`Active Node Factory DAG: ${factoryActiveNames.join(' -> ')}.`);
    }
  }
  return ctxLines.length ? '\n[Current Game AI Studio Workspace Context]\n' + ctxLines.join('\n') : '';
}

export function buildStudioContextText(options = {}) {
  return studioContext(options);
}

export function buildAgentSystemPrompt(agent, options = {}) {
  const parts = [
    `You are "${agent.name}" (role_id: ${agent.id}, category: ${agent.category}).`,
    agent.tagline ? `Role: ${agent.tagline}` : '',
    agent.lens ? `Lens & Specialty: ${agent.lens}` : '',
    agent.systemPrompt || agent.mission || 'Respond thoughtfully, creatively, and concretely in your specialist voice.'
  ].filter(Boolean);

  const context = studioContext(options);
  if (context) parts.push(context);

  parts.push('\nRespond directly to the Creative Director in character. Be concrete, sharp, and concise (use clear bullet points or structured ideas when helpful). Never fabricate real-money transactions or claim hidden access outside what is provided.');
  return parts.join('\n\n');
}

export async function sendCopilotPrompt({ agent, prompt, signal, onDelta, ...options }) {
  const response = await fetch('/api/copilot', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ agentId: agent.id, prompt, context: studioContext(options) })
  });
  if (!response.ok) throw new Error(`Copilot (${response.status}): ${await response.text()}`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let full = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buffer + value).split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const event = JSON.parse(line.slice(5));
      if (event.error) throw new Error(event.error);
      if (event.done && event.reply) return { text: event.reply, provider: 'GitHub Copilot' };
      if (typeof event.delta === 'string') {
        full += event.delta;
        onDelta?.(full);
      }
    }
  }
  throw new Error('Copilot disconnected before confirming a saved reply.');
}

const RATE_LIMIT_CODES = new Set([
  'queue_full',
  'visitor_limit',
  'rate_limited',
  'rate_limit_exceeded',
  'too_many_requests',
  'quota_exceeded'
]);

function parseRetryAfterSeconds(headerValue) {
  if (headerValue == null) return null;
  const raw = String(headerValue).trim();
  if (!raw) return null;
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const secs = Math.ceil(Number(raw));
    return Number.isFinite(secs) && secs >= 0 ? secs : null;
  }
  const ts = Date.parse(raw);
  if (Number.isFinite(ts)) {
    return Math.max(0, Math.ceil((ts - Date.now()) / 1000));
  }
  return null;
}

function formatRetryGuidance(retryAfter) {
  if (retryAfter == null || !Number.isFinite(retryAfter) || retryAfter <= 0) {
    return 'Wait a moment before retrying.';
  }
  if (retryAfter >= 3600) {
    const hours = Math.ceil(retryAfter / 3600);
    return `Retry after ~${hours} hour${hours === 1 ? '' : 's'} (${retryAfter}s).`;
  }
  if (retryAfter >= 60) {
    const mins = Math.ceil(retryAfter / 60);
    return `Retry after ~${mins} minute${mins === 1 ? '' : 's'} (${retryAfter}s).`;
  }
  return `Retry after ${retryAfter}s.`;
}

export function isRateLimitError(err) {
  if (!err) return false;
  if (Number(err.status) === 429) return true;
  const code = String(err.code || '').toLowerCase();
  if (RATE_LIMIT_CODES.has(code)) return true;
  return /\bHTTP\s*429\b|\bqueue_full\b|\bvisitor_limit\b|\brate_limit(?:ed|_exceeded)?\b/i.test(String(err.message || ''));
}

function extractJsonRetryAfter(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  const candidate = parsed.retry_after
    ?? parsed.retryAfter
    ?? parsed.retry_after_seconds
    ?? parsed.retryAfterSeconds
    ?? parsed.error?.retry_after
    ?? parsed.error?.retryAfter
    ?? parsed.error?.retry_after_seconds
    ?? parsed.error?.retryAfterSeconds
    ?? null;
  return parseRetryAfterSeconds(candidate);
}

async function createHttpError(label, resp) {
  const status = resp.status;
  const retryAfterHeader = resp.headers?.get?.('retry-after') || resp.headers?.get?.('Retry-After') || null;
  let retryAfter = parseRetryAfterSeconds(retryAfterHeader);
  let code = null;
  let detail = '';

  try {
    const rawText = await resp.text();
    const trimmed = String(rawText || '').trim();
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed?.error === 'string') {
          code = parsed.error;
        } else if (parsed?.error && typeof parsed.error === 'object') {
          code = parsed.error.code || parsed.error.type || null;
          detail = parsed.error.message || '';
        } else if (typeof parsed?.code === 'string') {
          code = parsed.code;
        }
        if (!detail && typeof parsed?.message === 'string') detail = parsed.message;
        if (retryAfter === null) {
          retryAfter = extractJsonRetryAfter(parsed);
        }
      } catch {
        detail = trimmed.slice(0, 120);
      }
    }
  } catch {
    // Ignore unreadable error bodies
  }

  if (!code && status === 429) code = 'rate_limited';
  const parts = [];
  if (code) parts.push(code);
  if (detail && detail !== code) parts.push(detail.slice(0, 120));
  if (status === 429) parts.push(formatRetryGuidance(retryAfter));

  const err = new Error(`${label} HTTP ${status}${parts.length ? ` (${parts.join(' — ')})` : ''}`);
  err.status = status;
  if (code) err.code = code;
  if (retryAfter !== null) err.retryAfter = retryAfter;
  if (retryAfterHeader) err.retryAfterHeader = retryAfterHeader;
  err.provider = label;
  return err;
}

function buildRateLimitError(err, errors = []) {
  const code = err.code || 'rate_limited';
  const retryAfter = err.retryAfter ?? null;
  const provider = err.provider || 'AI gateway';
  const guidance = formatRetryGuidance(retryAfter);
  const byokHint = (code === 'visitor_limit' && provider !== 'OpenAI')
    ? ' Or set an optional BYOK OpenAI key in the Agent Hub header.'
    : '';
  const wrapped = new Error(
    `Rate limited by ${provider} (HTTP 429 · ${code}). ${guidance}${byokHint}`
  );
  wrapped.status = 429;
  wrapped.code = code;
  if (retryAfter !== null) wrapped.retryAfter = retryAfter;
  if (err.retryAfterHeader) wrapped.retryAfterHeader = err.retryAfterHeader;
  wrapped.provider = provider;
  wrapped.errors = errors;
  if (err.nonRetryable) wrapped.nonRetryable = true;
  if (typeof err.partialText === 'string' && err.partialText.length > 0) {
    wrapped.partialText = err.partialText;
  }
  return wrapped;
}

async function readSseOrJson(resp, onDelta, providerLabel = 'AI gateway') {
  const ctype = resp.headers.get('content-type') || '';
  if (ctype.includes('text/event-stream') && resp.body) {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    const consumeLines = lines => {
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const raw = trimmed.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch {
          // Ignore partial SSE JSON
          continue;
        }
        if (parsed?.error) {
          const code = typeof parsed.error === 'string'
            ? parsed.error
            : (parsed.error.code || parsed.error.type || 'stream_error');
          const msg = typeof parsed.error === 'string'
            ? `Stream error (${code})`
            : (parsed.error.message || `Stream error (${code})`);
          const err = new Error(msg);
          err.code = code;
          err.provider = providerLabel;
          err.nonRetryable = true;
          err.partialText = full;
          if (RATE_LIMIT_CODES.has(String(code).toLowerCase())) err.status = 429;
          const jsonRetryAfter = extractJsonRetryAfter(parsed);
          if (jsonRetryAfter !== null) err.retryAfter = jsonRetryAfter;
          throw err;
        }
        const chunk = typeof parsed.delta === 'string'
          ? parsed.delta
          : typeof parsed.content === 'string'
            ? parsed.content
            : typeof parsed.choices?.[0]?.delta?.content === 'string'
              ? parsed.choices[0].delta.content
              : '';
        if (chunk) {
          full += chunk;
          onDelta?.(full);
        }
      }
    };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        consumeLines(lines);
      }
      buffer += decoder.decode();
      if (buffer.trim()) consumeLines(buffer.split(/\r?\n/));
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      if (!err.provider) err.provider = providerLabel;
      if (full.length > 0 && !err.nonRetryable) {
        err.nonRetryable = true;
        err.partialText = full;
      }
      throw err;
    }

    const clean = full.trim();
    if (!clean) {
      const err = new Error('Empty SSE reply');
      err.provider = providerLabel;
      err.nonRetryable = true;
      throw err;
    }
    return clean;
  }

  const json = await resp.json();
  const text = String(json?.content || json?.reply || json?.choices?.[0]?.message?.content || '').trim();
  if (!text) {
    const err = new Error('Empty JSON reply');
    err.provider = providerLabel;
    throw err;
  }
  onDelta?.(text);
  return text;
}

async function callSelfHostedGateway(messages, { signal, onDelta }) {
  const endpoint = await getInferenceChatEndpoint();
  if (!endpoint) throw new Error('Self-hosted gateway unconfigured');
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    body: JSON.stringify({ mode: 'chat', messages }),
    signal
  });
  if (!resp.ok) throw await createHttpError('Self-hosted gateway', resp);
  return readSseOrJson(resp, onDelta, 'Self-hosted gateway');
}

async function callLocalStudioProxy(liveOrigin, messages, { signal, onDelta }) {
  const resp = await fetch(`${liveOrigin}/api/agent-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ messages }),
    signal
  });
  if (!resp.ok) throw await createHttpError('Local studio proxy', resp);
  return readSseOrJson(resp, onDelta, 'Local studio proxy');
}

async function callOpenAiByok(apiKey, messages, { signal, onDelta }) {
  const resp = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: BYOK_MODEL,
      stream: true,
      temperature: 0.75,
      messages
    }),
    signal
  });
  if (!resp.ok) throw await createHttpError('OpenAI', resp);
  return readSseOrJson(resp, onDelta, 'OpenAI');
}

export function buildOfflinePersonaDraft(agent, prompt, { syndicateSummary = '' } = {}) {
  const cleanPrompt = String(prompt || '').trim();
  const titleHint = cleanPrompt.replace(/[.?!]+$/, '').slice(0, 68);
  if (agent.id === 'story-creative') {
    return [
      `### 🎭 Storyline Blueprint: "${titleHint}"`,
      `*(Generated in Offline Persona Draft mode — live Qwen3.5-9B gateway is currently paused. Start local Qwen or set a BYOK key for full live LLM prose.)*`,
      '',
      '- **Beat 1 — The Opening Hook (0:00–0:45):** A sudden systemic shock hits the district triggered directly by your premise (`' + titleHint + '`). Autonomous agents detect asymmetric information before humans see the chart move.',
      '- **Beat 2 — The Systemic Twist (0:45–2:00):** Two rival archetypes clash — **Vulture (`VLTR`)** bids up congestion fees to corner the spike while **Steward (`STWD`)** pools reputation collateral with **Kestrel (`KSTL`)** to hold stability.',
      '- **Beat 3 — Playable Climax & Moral Choice:** Players and paying AI agents choose between harvesting short-term surge yield or unlocking a permanent district alliance that reshapes the next shift.',
      '- **Agent-to-Agent Experiment Hook:** Peer agents stake utility tokens to run a 2-minute Nash Equilibrium vs. Fairness Coalition experiment inside this storyline.',
      syndicateSummary ? `\n---\n**${syndicateSummary}**` : ''
    ].filter(Boolean).join('\n');
  }

  return [
    `### ${agent.name} (\`${agent.id}\`) — Specialist Framing`,
    `*(Offline Persona Draft — live Qwen3.5-9B gateway is currently paused. Start local Qwen or set an optional BYOK key for live streaming LLM answers.)*`,
    '',
    `- **Active Lens:** ${agent.lens || agent.tagline || 'Studio Specialist'}`,
    `- **Prompt Received:** "${titleHint}"`,
    `- **Specialist Angle:** Applying \`${agent.id}\`'s mandate (${(agent.mission || 'rigorous design craft').slice(0, 180)}...), prioritize concrete observable mechanics, deterministic verification invariants, and a 60-second playable hook before scaling scope.`,
    `- **Next Concrete Experiment:** Prototype the single riskiest assumption from "${titleHint.slice(0, 42)}" in a 5-minute playable slice and test with 5 unbiased players/agents.`
  ].join('\n');
}

export async function sendRawStudioMessages({
  messages,
  liveMode = false,
  liveOrigin = '',
  signal,
  onDelta
}) {
  const errors = [];
  let lastKeylessProvider = null;

  // 1. If user explicitly supplied a BYOK OpenAI key, honor it first
  const byokKey = getSavedByokKey();
  if (byokKey) {
    try {
      const text = await callOpenAiByok(byokKey, messages, { signal, onDelta });
      return { text, provider: `OpenAI ${BYOK_MODEL} (BYOK)` };
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      errors.push(err.message);
      if (isRateLimitError(err)) throw buildRateLimitError(err, errors);
      if (err?.nonRetryable) throw err;
    }
  }

  // 2. Keyless Default: Nishad's Self-Hosted Qwen3.5-9B Gateway
  try {
    const text = await callSelfHostedGateway(messages, { signal, onDelta });
    return { text, provider: 'Qwen3.5-9B (Self-Hosted)' };
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    errors.push(err.message);
    if (err?.provider) lastKeylessProvider = err.provider;
    if (isRateLimitError(err)) throw buildRateLimitError(err, errors);
    if (err?.nonRetryable) throw err;
  }

  // 3. Local studio-server loopback proxy
  if (liveMode) {
    try {
      const text = await callLocalStudioProxy(liveOrigin, messages, { signal, onDelta });
      return { text, provider: 'Local Studio LLM Proxy' };
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      errors.push(err.message);
      if (err?.provider) lastKeylessProvider = err.provider;
      if (isRateLimitError(err)) throw buildRateLimitError(err, errors);
      if (err?.nonRetryable) throw err;
    }
  }

  const fallbackErr = new Error(`No live AI backend responded (${errors.join(' | ')}). Start your local Qwen inference service or set an optional BYOK OpenAI key in the Agent Hub header.`);
  fallbackErr.errors = errors;
  if (lastKeylessProvider) fallbackErr.provider = lastKeylessProvider;
  throw fallbackErr;
}

export async function sendDirectAgentPrompt({
  agent,
  prompt,
  history = [],
  includeContext = true,
  snapshot = null,
  planStream = null,
  factoryActiveNames = [],
  liveMode = false,
  liveOrigin = '',
  signal,
  onDelta
}) {
  const systemPrompt = buildAgentSystemPrompt(agent, {
    includeContext,
    snapshot,
    planStream,
    factoryActiveNames
  });

  // Bound conversation memory to last 8 messages (4 exchanges) to fit 8K context cleanly
  const boundedHistory = history
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.content)
    .slice(-8)
    .map(m => ({ role: m.role, content: String(m.content).slice(0, 2400) }));

  const messages = [
    { role: 'system', content: systemPrompt },
    ...boundedHistory,
    { role: 'user', content: String(prompt || '').trim() }
  ];

  return sendRawStudioMessages({ messages, liveMode, liveOrigin, signal, onDelta });
}
