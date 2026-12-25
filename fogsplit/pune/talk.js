// Talking to Pune's people. Pure logic (no DOM): prompt assembly, bounded history, SSE streaming from the self-hosted gateway,
// and a deterministic offline fallback so the conversation never dead-ends. Humans are other players in a multiplayer room
// (the panel hands off to the existing room chat); everyone you can tap in the street is an AI persona and is labelled so.
import { PROFILE, LORE } from '../../ontology.js';

export const MAX_HISTORY_TURNS = 4;   // user+assistant pairs kept per conversation (the gateway accepts at most 10 messages: system + 8 history + 1 prompt)
export const MAX_USER_CHARS = 280;
export const MAX_REPLY_CHARS = 520;

export function personaSystemPrompt(person, { place, setting = 'Pune' } = {}) {
  const base = [
    `You are ${person.name}, ${person.role}.`,
    place ? `You are standing near ${place} in the game's ${setting} map.` : '',
    `Voice: ${person.voice}.`,
    [
      `You are a FICTIONAL character in a game simulation of ${setting === 'Pune' ? 'Pune, India' : setting}, played by an AI. Never claim to be a real person or to have real-world access.`,
      'Stay in character, friendly and culturally respectful. Keep replies to 1-3 short sentences unless asked for more.',
      'Do not share private data, contact numbers or addresses. Do not give medical, legal or financial advice. Decline unsafe requests politely in character.',
      `If you are unsure of a ${setting} fact, say so lightly instead of inventing specifics.`
    ].join(' ')
  ];
  if (setting === 'San Francisco') base.push('This chat is only for conversation. Never invent quests, hints, rewards, or claim to change a quest. Refer quest questions to the story log.');
  if (person.kind === 'owner') {
    base.push(`You are an AI persona of the site owner, built only from public facts: ${PROFILE.headline}; languages ${PROFILE.languages.join(', ')}; site ${PROFILE.site}. Always say you are an AI persona if asked who you are. Do not reveal where the real person is right now.`);
  }
  if (person.kind === 'pet') {
    base.push(`${LORE.toffee} You cannot speak human words: reply only as a cat (meows, purrs, tiny *actions*), with a wink of humour. Never write more than two short sentences.`);
  }
  return base.filter(Boolean).join('\n');
}

export const clamp = (text, max) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, max);

export function boundedHistory(history) {
  const kept = [];
  for (const turn of history || []) {
    if (!turn || (turn.role !== 'user' && turn.role !== 'assistant') || !turn.content) continue;
    kept.push({ role: turn.role, content: clamp(turn.content, turn.role === 'user' ? MAX_USER_CHARS : MAX_REPLY_CHARS) });
  }
  return kept.slice(-MAX_HISTORY_TURNS * 2);
}

export function buildMessages(person, history, userText, opts) {
  return [
    { role: 'system', content: personaSystemPrompt(person, opts) },
    ...boundedHistory(history),
    { role: 'user', content: clamp(userText, MAX_USER_CHARS) }
  ];
}

const CAT_LINES = ['*Purrs and bumps your hand with her head.*', 'Mrrp? *blinks slowly, the universal cat sign for trust.*', '*Knocks a pager off the ledge and watches it fall. Incident created.*', '*Rolls over. This is a standing meeting and she is chairing it.*'];

// Offline reply: deterministic from (person, text) so tests and replays are stable; mentions what the person is likely to know.
export function offlineReply(person, userText) {
  const text = String(userText || '').toLowerCase();
  const h = [...text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, person.id.length * 7);
  if (person.kind === 'pet') return CAT_LINES[h % CAT_LINES.length];
  if (person.offlineLine) return person.offlineLine;
  if (/\b(hi|hello|hey|namaste|namaskar)\b/.test(text) || !text.trim()) return person.greeting;
  const topic = (person.topics || []).find(t => text.includes(t));
  if (topic) return `${person.name.split(' ')[0]} lights up: "${topic[0].toUpperCase()}${topic.slice(1)}? Ah, ask me anything - that is my part of Pune." (The live AI is offline, so this is a canned reply.)`;
  const canned = [
    'Good question! I only have a short answer at the moment: Pune is best understood on foot.',
    'Hmm, let me think... Ask me about the place around me, I know that best.',
    'Pune changes every year, but the chai tapri never does.'
  ];
  return `${canned[h % canned.length]} (The live AI is offline, so this is a canned reply.)`;
}

async function readSse(resp, onDelta) {
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '', full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const raw = t.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      try {
        const parsed = JSON.parse(raw);
        const chunk = typeof parsed.delta === 'string' ? parsed.delta : typeof parsed.content === 'string' ? parsed.content : '';
        if (chunk) { full += chunk; onDelta?.(full); }
      } catch { /* ignore keep-alives */ }
    }
  }
  return full;
}

// Resolves { text, source: 'ai' | 'offline', error? }. Never rejects except on abort.
export async function askPerson({ endpoint, person, history, text, signal, onDelta, place, setting, fetchImpl = globalThis.fetch, timeoutMs = 25000 }) {
  const messages = buildMessages(person, history, text, { place, setting });
  if (!endpoint || typeof fetchImpl !== 'function') return { text: offlineReply(person, text), source: 'offline', error: 'no-endpoint' };
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', cache: 'no-store',
      body: JSON.stringify({ mode: 'chat', messages }), signal: ctrl.signal
    });
    if (!resp.ok) throw new Error(`gateway HTTP ${resp.status}`);
    let reply;
    if ((resp.headers.get('content-type') || '').includes('text/event-stream') && resp.body) reply = await readSse(resp, t => onDelta?.(clamp(t, MAX_REPLY_CHARS)));
    else {
      const json = await resp.json();
      reply = String(json?.content || json?.reply || json?.choices?.[0]?.message?.content || '');
      if (reply) onDelta?.(clamp(reply, MAX_REPLY_CHARS));
    }
    reply = clamp(reply, MAX_REPLY_CHARS);
    if (!reply) throw new Error('empty reply');
    return { text: reply, source: 'ai' };
  } catch (err) {
    if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    return { text: offlineReply(person, text), source: 'offline', error: String(err?.message || err) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
