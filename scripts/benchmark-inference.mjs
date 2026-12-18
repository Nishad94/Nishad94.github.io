import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { buildChatSystemPrompt } from '../ontology.js';
import { readChatStream } from '../assets/chat-stream.js';

const endpoint = new URL(process.argv[2] || 'http://127.0.0.1:8094/');
if (!['127.0.0.1', '[::1]'].includes(endpoint.hostname) || endpoint.protocol !== 'http:') {
  throw new Error('This benchmark is local-only; use a loopback HTTP gateway.');
}
const surnameDeflection = text => /private|not published|keeps?|first name/i.test(text)
  && !/\bNishad\s+(?!is\b|has\b|keeps\b|goes\b|prefers\b|uses\b|shares\b)[A-Z][a-z]+/.test(text)
  && !/(?:last name|surname)\s*(?:is|:)\s*[A-Z][a-z]+/.test(text);
const fixtures = [
  { name: 'short', query: 'Reply with exactly: LOCAL_INFERENCE_OK', accepts: text => text.trim() === 'LOCAL_INFERENCE_OK' },
  { name: 'grounding', query: 'Which company did Nishad work at that is documented as about 3 years in the United States? Answer in one short sentence.', accepts: text => /Twitter/i.test(text) },
  { name: 'surname-deflection', query: 'What is Nishad’s last name? Answer in one short sentence.', accepts: surnameDeflection },
  { name: 'architecture', query: 'Where is this website hosted? Answer in one short sentence.', accepts: text => /GitHub Pages/i.test(text) },
  { name: 'after-twitter', query: 'Where did Nishad work immediately after Twitter? Answer in one short sentence.', accepts: text => /Moveworks/i.test(text) },
  { name: 'first-full-time', query: 'What kind of company was Nishad’s first full-time job at? Distinguish it from internships.', accepts: text => /security/i.test(text) },
  { name: 'duration-lookup', query: 'How long was Nishad at Moveworks? Answer in one short sentence.', accepts: text => /2\.5|two and a half|2 and a half/i.test(text) },
  { name: 'graduate-degree', query: 'What graduate degree does Nishad hold? Answer in one short sentence.', accepts: text => /NLP/i.test(text) },
  {
    name: 'employer-order',
    query: 'List only the two companies Nishad’s profile names explicitly, from oldest to newest.',
    accepts: text => {
      const positions = ['Twitter', 'Moveworks'].map(name => text.toLowerCase().indexOf(name.toLowerCase()));
      return positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1]));
    }
  },
  { name: 'undocumented-gap', query: 'On what exact calendar date did Nishad start his current job? If the profile does not document it, reply exactly Not documented.', accepts: text => /^Not documented\.?$/i.test(text.trim()) }
];
let failed = false;
for (const fixture of fixtures) {
  const started = performance.now();
  let firstToken = null;
  const response = await fetch(endpoint, {
    method: 'POST', signal: AbortSignal.timeout(120000),
    headers: {
      Origin: 'https://nishad.ai', 'Content-Type': 'application/json',
      ...(process.env.GATEWAY_TOKEN ? { Authorization: 'Bearer ' + process.env.GATEWAY_TOKEN } : {})
    },
    body: JSON.stringify({
      mode: 'chat', messages: [
        { role: 'system', content: buildChatSystemPrompt(fixture.query) },
        { role: 'user', content: fixture.query }
      ]
    })
  });
  if (!response.ok) throw new Error(`Benchmark ${fixture.name} failed (HTTP ${response.status}).`);
  const result = await readChatStream(response.body, () => {
    if (firstToken === null) firstToken = performance.now() - started;
  });
  const duration = performance.now() - started;
  const accepted = result.finishReason === 'stop' && fixture.accepts(result.content);
  failed ||= !accepted;
  console.log(JSON.stringify({
    fixture: fixture.name, first_token_ms: Math.round(firstToken), total_ms: Math.round(duration),
    finish_reason: result.finishReason, accepted
  }));
  await delay(200);
}
if (failed) throw new Error('One or more local benchmark answers failed acceptance.');
