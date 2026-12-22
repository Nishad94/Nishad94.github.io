import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWebIntent, createSiteKnowledge, parseRoutingPlan, parseWebIntent, validateKnowledgeIndex, webIntentMessages
} from '../assets/site-knowledge.js';
import { parsePost, renderBlog } from '../scripts/build-site.mjs';
import { source } from './blog-fixture.mjs';
import { PROFILE } from '../ontology.js';

const plan = (ids = [], intent = 'answer') => JSON.stringify({
  needs_site_data: ids.length > 0,
  source_ids: ids,
  intent
});
const index = {
  schema: 'nishad.public-knowledge.v1', documents: [{
    id: 'blog-0', title: 'An opaque synthetic title', description: 'Synthetic public reference.',
    url: '/blog/synthetic-reference/',
    sections: Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`, title: `Section ${i}`, summary: `Synthetic reference ${i}`, text: `EVIDENCE_${i} ` + 'x'.repeat(780)
    }))
  }]
};
const fetchImpl = async () => Response.json(index);

test('model selects semantic sources and passages with no keyword or lexical filter', async () => {
  const stages = [];
  const calls = [];
  const result = await createSiteKnowledge({ fetchImpl }).prepare('Explain the unusual orange mechanism.', async messages => {
    calls.push(messages);
    return plan(calls.length === 1 ? ['blog-0'] : ['blog-0/p2']);
  }, stage => stages.push(stage));
  assert.equal(calls.length, 2);
  assert.match(calls[0][0].content, /Choose by meaning, not literal word matching/);
  assert.match(result.systemPrompt, /EVIDENCE_2/);
  assert.doesNotMatch(result.systemPrompt, /EVIDENCE_[013]/);
  assert.deepEqual(result.sources, [{ title: 'An opaque synthetic title', url: '/blog/synthetic-reference/' }]);
  assert.equal(stages.length, 2);
});

test('the model can choose no additional data for general queries', async () => {
  let calls = 0;
  const result = await createSiteKnowledge({ fetchImpl }).prepare('Explain gravity.', async () => { calls++; return plan([], 'general'); });
  assert.equal(calls, 1);
  assert.equal(result.sources.length, 0);
  assert.equal(result.intent, 'general');
  assert.equal(result.search_context, '');
  assert.match(result.systemPrompt, /general-purpose assistant/);
  for (const personal of [PROFILE.name, PROFILE.contact, 'Career timeline', 'Education (oldest to newest)', 'Residence timeline', 'Twitter', 'PRIVACY:']) {
    assert.ok(!result.systemPrompt.includes(personal), personal);
  }
});

test('personal chronology keeps complete grounding even without additional source retrieval', async () => {
  const result = await createSiteKnowledge({ fetchImpl }).prepare('Where did Nishad work before Twitter?', async () => plan());
  assert.equal(result.intent, 'answer');
  assert.equal(result.sources.length, 0);
  assert.match(result.systemPrompt, /Career timeline \(complete documented employment, oldest to newest; durations only\)/);
  assert.match(result.systemPrompt, /Education \(oldest to newest\)/);
  assert.match(result.systemPrompt, /Residence timeline/);
  assert.ok(result.systemPrompt.includes(PROFILE.name));
});

test('routing plans cannot introduce unknown IDs, URLs, oversized selections or malformed JSON', () => {
  for (const invalid of [
    'not JSON', plan(['https://private.example/']), plan(['a', 'a']),
    plan(['a', 'b', 'c', 'd']), plan(['a'], 'general'),
    '{"needs_site_data":false,"source_ids":[],"intent":"career_scenarios"}',
    '{"needs_site_data":true,"source_ids":[],"intent":"career_scenarios"}'
  ]) assert.throws(() => parseRoutingPlan(invalid, new Set(['a', 'b', 'c', 'd'])));
});

test('routing derives the redundant needs_site_data flag from validated source IDs', () => {
  assert.deepEqual(
    parseRoutingPlan('{"needs_site_data":false,"source_ids":["a"],"intent":"answer"}', new Set(['a'])),
    { needs_site_data: true, source_ids: ['a'], intent: 'answer' }
  );
  assert.deepEqual(
    parseRoutingPlan('{"needs_site_data":true,"source_ids":[],"intent":"answer"}', new Set(['a'])),
    { needs_site_data: false, source_ids: [], intent: 'answer' }
  );
});

test('web intent uses ontology-selected evidence and then augments the local prompt', async () => {
  const grounding = await createSiteKnowledge({ fetchImpl }).prepare(
    'Estimate the market value of the unusual orange mechanism.',
    async messages => plan(messages[0].content.includes('these public passages') ? ['blog-0/p2'] : ['blog-0'])
  );
  assert.match(grounding.search_context, /Synthetic reference 2/);
  const messages = webIntentMessages('Estimate Nishad current market value.', grounding.search_context, grounding.intent);
  assert.doesNotMatch(messages[0].content, /Synthetic reference 2/);
  assert.match(messages[1].content, /Distilled local context/);
  assert.match(messages[1].content, /Synthetic reference 2/);
  assert.doesNotMatch(messages[1].content, /\bNishad\b/);
  assert.match(messages[1].content, /the subject/);
  assert.match(messages[0].content, /do not include a personal name in web_query/);
  assert.match(messages[0].content, /search for companies, roles, teams, or opportunities matching/);
  assert.match(messages[0].content, /intersection between documented transferable capabilities and the target domain/);
  const intent = parseWebIntent('{"web_search":true,"web_query":"current market value unusual orange mechanism"}');
  const enriched = applyWebIntent(grounding, intent);
  assert.equal(enriched.web_search, true);
  assert.equal(enriched.web_query, 'current market value unusual orange mechanism');
  assert.match(enriched.systemPrompt, /LOCAL KNOWLEDGE ONLY/);
  assert.match(enriched.systemPrompt, /do not produce any numeric estimate in this local phase/);
});

test('webIntentMessages preserves Nishad94 and nishad.ai while normalizing standalone first-name mentions and isolating general intent', () => {
  const messages = webIntentMessages('Compare Nishad work with Nishad94 repos on nishad.ai and nishad://multiverse.', '', 'answer');
  assert.match(messages[1].content, /Compare the subject work with Nishad94 repos on nishad\.ai and nishad:\/\/multiverse\./);
  assert.doesNotMatch(messages[1].content, /the subject94|the subject\.ai|the subject:\/\//);
  assert.match(messages[0].content, /For questions about the site owner, never set web_search=true to search for private identity details/);

  // General-intent prompts stay strictly isolated from owner handles, domains, and owner-specific allowlists.
  const generalMessages = webIntentMessages('Latest Apache Kafka news and Nishad swara notes', '', 'general');
  assert.doesNotMatch(generalMessages[0].content, /Nishad94|nishad\.ai|site owner/i);
  assert.match(generalMessages[1].content, /Nishad swara notes/);
  assert.doesNotMatch(generalMessages[1].content, /the subject/);
});

test('applyWebIntent blocks owner-identity searches before dispatch while allowing independent public project queries', async () => {
  const grounding = await createSiteKnowledge({ fetchImpl }).prepare('Question', async () => plan());
  const blockedByUser = applyWebIntent(
    grounding,
    parseWebIntent('{"web_search":true,"web_query":"public profile lookup"}'),
    "What is Nishad's last name?"
  );
  assert.equal(blockedByUser.web_search, false);
  assert.equal(blockedByUser.web_query, '');
  assert.doesNotMatch(blockedByUser.systemPrompt, /LOCAL KNOWLEDGE ONLY/);

  const blockedByQuery = applyWebIntent(
    grounding,
    parseWebIntent('{"web_search":true,"web_query":"Nishad Twitter software engineer"}'),
    'Tell me about his background'
  );
  assert.equal(blockedByQuery.web_search, false);
  assert.equal(blockedByQuery.web_query, '');

  const blockedByHandleQuery = applyWebIntent(
    grounding,
    parseWebIntent('{"web_search":true,"web_query":"Nishad94 Twitter software engineer India"}'),
    'Find the person behind Nishad94'
  );
  assert.equal(blockedByHandleQuery.web_search, false);
  assert.equal(blockedByHandleQuery.web_query, '');

  const blockedByHistory = applyWebIntent(
    grounding,
    parseWebIntent('{"web_search":true,"web_query":"public profile lookup"}'),
    'find that online',
    { history: ["What is Nishad's last name?"] }
  );
  assert.equal(blockedByHistory.web_search, false);
  assert.equal(blockedByHistory.web_query, '');

  // An independent public-project query after an earlier sensitive turn must remain permitted.
  const allowedAfterSensitiveTurn = applyWebIntent(
    grounding,
    parseWebIntent('{"web_search":true,"web_query":"github.com/Nishad94 public repositories"}'),
    'List public repos for Nishad94 on GitHub',
    { history: ["What is Nishad's last name?"] }
  );
  assert.equal(allowedAfterSensitiveTurn.web_search, true);
  assert.equal(allowedAfterSensitiveTurn.web_query, 'github.com/Nishad94 public repositories');

  const allowedPublic = applyWebIntent(
    grounding,
    parseWebIntent('{"web_search":true,"web_query":"github.com/Nishad94 public repositories"}'),
    'What public repos has Nishad94 published?'
  );
  assert.equal(allowedPublic.web_search, true);
  assert.equal(allowedPublic.web_query, 'github.com/Nishad94 public repositories');

  const allowedDeveloperDocs = applyWebIntent(
    grounding,
    parseWebIntent('{"web_search":true,"web_query":"site:github.com/Nishad94/Nishad94.github.io developer docs"}'),
    'Check site developer docs'
  );
  assert.equal(allowedDeveloperDocs.web_search, true);
});

test('buildless pages explicitly disclose an unavailable article index; malformed sources fail', async () => {
  const bare = await createSiteKnowledge({ fetchImpl: async () => new Response('', { status: 404 }) })
    .prepare('Question', async () => plan());
  assert.match(bare.notice, /index is unavailable/);
  assert.match(bare.systemPrompt, /complete documented employment/);
  await assert.rejects(createSiteKnowledge({ fetchImpl: async () => new Response('', { status: 503 }) })
    .prepare('Question', async () => plan()), /knowledge is unavailable/);
  assert.throws(() => validateKnowledgeIndex({ ...index, documents: [{ ...index.documents[0], url: 'https://private.example/' }] }));
  const invalid = structuredClone(index);
  invalid.documents[0].sections[0].text = 'x'.repeat(901);
  assert.throws(() => validateKnowledgeIndex(invalid));
});

test('published knowledge excludes drafts and every published passage has a stable public source', () => {
  const published = parsePost(source({}, '## Public evidence\nVisible fact.'), 'published-example.md');
  const draft = parsePost(source({ draft: true }, 'SECRET_DRAFT_MARKER'), 'private-draft.md');
  const raw = renderBlog([published, draft]).get('site-knowledge.json');
  assert.doesNotMatch(raw, /SECRET_DRAFT_MARKER|private-draft/);
  const data = validateKnowledgeIndex(JSON.parse(raw));
  assert.equal(data.length, 1);
  assert.equal(data[0].url, '/blog/published-example/');
  assert.ok(data[0].sections.some(section => section.text.includes('Visible fact.')));
});

test('semantic intent enables scenario guidance without a keyword trigger', async () => {
  const result = await createSiteKnowledge({ fetchImpl }).prepare('What doors might his background open?', async messages =>
    plan(messages[0].content.includes('these public passages') ? ['career/p0'] : ['career'], 'career_scenarios'));
  assert.equal(result.intent, 'career_scenarios');
  assert.match(result.systemPrompt, /Scenarios, not predictions/);
});

test('broad future-company scenarios can combine career, skills and projects', async () => {
  let sourceSchema;
  const result = await createSiteKnowledge({ fetchImpl }).prepare(
    'What companies might fit Nishad next?',
    async (messages, schema) => {
      sourceSchema ||= schema;
      const ids = schema.properties.source_ids.items.enum;
      if (ids.includes('career')) return plan(['career', 'skills', 'projects'], 'career_scenarios');
      return plan(['career/', 'skills/', 'projects/']
        .map(prefix => ids.find(id => id.startsWith(prefix)))
        .filter(Boolean), 'career_scenarios');
    }
  );
  assert.equal(sourceSchema.properties.source_ids.maxItems, 3);
  assert.equal(result.intent, 'career_scenarios');
  assert.match(result.search_context, /Twitter|Moveworks/);
  assert.match(result.search_context, /Languages|Backend|Kafka|nishad/);
  assert.match(result.search_context, /Published technical writing/);
  assert.match(result.search_context, /LLM|Qwen|inference|AI/);
  assert.match(result.systemPrompt, /Scenario portfolio context/);
});

test('conversation context influences routing without contaminating query-specific prompt evidence', async () => {
  let routedQuery = '';
  const result = await createSiteKnowledge({ fetchImpl }).prepare(
    'Which documented employers came after Twitter?',
    async (messages, schema) => {
      routedQuery = messages[1].content;
      const ids = schema.properties.source_ids.items.enum;
      return plan(ids.includes('career') ? ['career'] : [ids[0]]);
    },
    () => {},
    { routingQuery: 'Earlier: Which employer came immediately after Twitter? Current: Which documented employers came after Twitter?' }
  );
  assert.match(routedQuery, /immediately after Twitter/);
  assert.match(result.systemPrompt, /All documented employers after Twitter: Moveworks .*; Current employer \(undisclosed\) /);
  assert.doesNotMatch(result.systemPrompt, /Immediately after Twitter: Moveworks/);
});
