import { test, expect } from '@playwright/test';

const noData = { needs_site_data: false, source_ids: [], intent: 'general' };
const index = {
  schema: 'nishad.public-knowledge.v1',
  documents: [{
    id: 'blog-0', title: 'Synthetic witness', description: 'A public synthetic article.',
    url: '/blog/synthetic-reference/',
    sections: Array.from({ length: 4 }, (_, i) => ({
      id: `p${i}`, title: `Section ${i}`, summary: `Public reference ${i}`,
      text: `PUBLIC_EVIDENCE_${i} ` + 'x'.repeat(780)
    }))
  }]
};

async function setup(page, { webEnabled = false, chatEndpoint = '' } = {}) {
  await page.route('**/deployment.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export const PRIVATE_DASHBOARD_ORIGIN = '';
export const ANALYTICS_ENDPOINT = '';
export const PUBLIC_ACTIVITY_ENDPOINT = '';
export const INFERENCE_CHAT_ENDPOINT = ${JSON.stringify(chatEndpoint)};
export const INFERENCE_METRICS_ENDPOINT = '';
export const WEB_SEARCH_ENABLED = ${webEnabled};
export const ADSENSE_CLIENT = '';
export const ADSENSE_SLOT = '';`
  }));
  if (!chatEndpoint) await page.addInitScript(() => localStorage.setItem('nishad_ai_proxy', 'http://127.0.0.1:9/semantic'));
  await page.route('**/site-knowledge.json', route => route.fulfill({ json: index }));
}

test('separate laptop chat keeps public web search on the shared Worker', async ({ page }) => {
  const laptop = 'https://laptop.example';
  await setup(page, { webEnabled: true, chatEndpoint: laptop });
  let searches = 0;
  await page.route(laptop + '/**', route => {
    const body = route.request().postDataJSON();
    const content = body.task === 'knowledge_route' ? JSON.stringify(noData)
      : body.task === 'web_intent' ? JSON.stringify({ web_search: true, web_query: 'synthetic public evidence' })
      : body.messages[0].content.includes('PUBLIC WEB ENRICHMENT') ? 'SEPARATE_WEB_ANSWER' : 'LAPTOP_LOCAL_ANSWER';
    if (!body.task) return route.fulfill({
      contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ delta: content })}\n\ndata: {"done":true,"finish_reason":"stop"}\n\n`
    });
    return route.fulfill({ json: { content, finish_reason: 'stop' } });
  });
  await page.route('https://nishad-ai-proxy.nishad-ai.workers.dev/search', route => {
    searches++;
    return route.fulfill({ json: {
      schema: 'nishad.web-search.v1',
      query: 'synthetic public evidence',
      retrieved_at: '2026-10-21T00:00:00Z',
      results: [{ title: 'Synthetic evidence', url: 'https://example.com/evidence', snippet: 'Public synthetic evidence.', published_at: null }]
    } });
  });
  await page.goto('/#shell');
  await expect(page.locator('#term-output')).toContainText('Type help for commands');
  await page.locator('#term-input').fill('Give me a current public estimate.');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('LAPTOP_LOCAL_ANSWER');
  await expect(page.locator('#term-output')).toContainText('SEPARATE_WEB_ANSWER');
  expect(searches).toBe(1);
});

test('semantic chat plans sources, selects passages and cites the chosen public article', async ({ page }) => {
  await setup(page);
  let routing = 0, answering = 0;
  await page.route('http://127.0.0.1:9/semantic', route => {
    const body = route.request().postDataJSON();
    if (body.task === 'knowledge_route') {
      routing++;
      expect(body.messages[0].content).toContain('semantic source router');
      const id = routing === 1 ? 'blog-0' : 'blog-0/p2';
      expect(body.route_ids).toContain(id);
      return route.fulfill({ json: {
        content: JSON.stringify({ needs_site_data: true, source_ids: [id], intent: 'answer' }), finish_reason: 'stop'
      } });
    }
    answering++;
    expect(body.messages[0].content).toContain('PUBLIC_EVIDENCE_2');
    expect(body.messages[0].content).not.toContain('PUBLIC_EVIDENCE_0');
    expect(body.messages[0].content).toContain('reference');
    return route.fulfill({ json: { content: 'GROUNDED_PUBLIC_ANSWER', finish_reason: 'stop' } });
  });
  await page.goto('/#shell');
  await page.locator('#term-input').fill('Explain the unusual orange mechanism.');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('GROUNDED_PUBLIC_ANSWER');
  await expect(page.locator('#term-output a', { hasText: 'Synthetic witness' })).toHaveAttribute('href', '/blog/synthetic-reference/');
  expect(routing).toBe(2);
  expect(answering).toBe(1);
});

test('semantic router can decide that general questions need no additional site evidence', async ({ page }) => {
  await setup(page);
  let routing = 0;
  await page.route('http://127.0.0.1:9/semantic', route => {
    const body = route.request().postDataJSON();
    if (body.task) {
      routing++;
      return route.fulfill({ json: { content: JSON.stringify(noData), finish_reason: 'stop' } });
    }
    expect(body.messages[0].content).toContain('general-purpose assistant');
    expect(JSON.stringify(body.messages)).not.toMatch(/Career timeline|Education timeline|Residence timeline|PRIVACY:/);
    return route.fulfill({ json: { content: 'GENERAL_KNOWLEDGE_ANSWER', finish_reason: 'stop' } });
  });
  await page.goto('/#shell');
  await expect(page.locator('#term-output')).toContainText('Type help for commands');
  await page.locator('#term-input').fill('Why do rainbows appear?');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('GENERAL_KNOWLEDGE_ANSWER');
  expect(routing).toBe(1);
});

test('general answers and web-intent calls exclude personal memory while preserving scoped follow-ups', async ({ page }) => {
  await setup(page, { webEnabled: true });
  let turn = -1;
  const generalTurns = new Set([1, 2]);
  const answers = ['PERSONAL_HISTORY_MARKER', 'GENERAL_FIRST_ANSWER', 'GENERAL_FOLLOWUP_ANSWER', 'PERSONAL_FOLLOWUP_ANSWER'];
  await page.route('http://127.0.0.1:9/semantic', route => {
    const body = route.request().postDataJSON();
    if (body.task === 'knowledge_route') {
      turn++;
      expect(body.allow_general).toBe(true);
      return route.fulfill({ json: {
        content: JSON.stringify({ ...noData, intent: generalTurns.has(turn) ? 'general' : 'answer' }), finish_reason: 'stop'
      } });
    }
    if (generalTurns.has(turn)) {
      expect(JSON.stringify(body.messages)).not.toMatch(/PERSONAL_HISTORY_MARKER|Career timeline|Education timeline|Residence timeline|PRIVACY:|Where did Nishad/);
    }
    if (body.task === 'web_intent') {
      return route.fulfill({ json: { content: '{"web_search":false,"web_query":""}', finish_reason: 'stop' } });
    }
    if (generalTurns.has(turn)) {
      expect(body.messages[0].content).toContain('general-purpose assistant');
      if (turn === 2) expect(body.messages).toContainEqual({ role: 'assistant', content: answers[1] });
    } else {
      expect(body.messages[0].content).toContain('Career timeline');
      if (turn === 3) {
        expect(body.messages).toContainEqual({ role: 'assistant', content: answers[0] });
        expect(JSON.stringify(body.messages)).not.toMatch(/GENERAL_FIRST_ANSWER|GENERAL_FOLLOWUP_ANSWER/);
      }
    }
    return route.fulfill({ json: { content: answers[turn], finish_reason: 'stop' } });
  });
  await page.goto('/#shell');
  await expect(page.locator('#term-output')).toContainText('Type help for commands');
  const questions = ['Where did Nishad work first?', 'Explain gravity.', 'Can you explain it more simply?', 'What was his next employer?'];
  for (let index = 0; index < questions.length; index++) {
    await page.locator('#term-input').fill(questions[index]);
    await page.locator('#term-input').press('Enter');
    await expect(page.locator('#term-output')).toContainText(answers[index]);
    await expect(page.locator('#term-input')).toBeEnabled();
  }
});

test('web intent streams the local answer before a cited Exa enrichment', async ({ page }) => {
  await setup(page, { webEnabled: true });
  let intents = 0, routing = 0, answering = 0, searches = 0;
  await page.route('http://127.0.0.1:9/semantic', route => {
    const body = route.request().postDataJSON();
    if (body.task === 'web_intent') {
      intents++;
      expect(body.messages[0].content).not.toContain('Public reference 2');
      expect(body.messages[1].content).toContain('Public reference 2');
      return route.fulfill({ json: {
        content: JSON.stringify({
          web_search: true,
          web_query: 'current synthetic public benchmark'
        }),
        finish_reason: 'stop'
      } });
    }
    if (body.task === 'knowledge_route') {
      routing++;
      const id = routing === 1 ? 'blog-0' : 'blog-0/p2';
      return route.fulfill({ json: {
        content: JSON.stringify({ needs_site_data: true, source_ids: [id], intent: 'answer' }),
        finish_reason: 'stop'
      } });
    }
    answering++;
    if (answering === 1) {
      expect(body.messages[0].content).toContain('LOCAL KNOWLEDGE ONLY');
      return route.fulfill({ json: { content: 'LOCAL_DOCUMENTED_ANSWER', finish_reason: 'stop' } });
    }
    expect(body.messages[0].content).toContain('PUBLIC WEB ENRICHMENT');
    expect(body.messages[0].content).toContain('SYNTHETIC_WEB_EVIDENCE');
    expect(body.messages[0].content).toContain('Do not calculate currency conversions');
    return route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: {"delta":"WEB_ENRICHED_ANSWER"}\n\ndata: {"done":true,"finish_reason":"stop"}\n\n'
    });
  });
  await page.route('http://127.0.0.1:9/search', async route => {
    searches++;
    expect(route.request().postDataJSON()).toEqual({ query: 'current synthetic public benchmark' });
    await new Promise(resolve => setTimeout(resolve, 800));
    return route.fulfill({ json: {
      schema: 'nishad.web-search.v1',
      query: 'current synthetic public benchmark',
      retrieved_at: '2026-10-21T00:00:00Z',
      results: [{
        title: 'Synthetic public source',
        url: 'https://example.com/evidence',
        snippet: 'SYNTHETIC_WEB_EVIDENCE',
        published_at: '2026-10-20T00:00:00Z'
      }]
    } });
  });
  await page.goto('/#shell');
  await page.locator('#term-input').fill('Give me a current public estimate.');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('LOCAL_DOCUMENTED_ANSWER');
  await expect(page.locator('#term-output')).toContainText('Loading estimates/data from web');
  await expect(page.locator('#term-output')).toContainText('WEB_ENRICHED_ANSWER');
  await expect(page.locator('#term-output a', { hasText: 'Synthetic public source' }))
    .toHaveAttribute('href', 'https://example.com/evidence');
  const text = await page.locator('#term-output').innerText();
  expect(text.indexOf('LOCAL_DOCUMENTED_ANSWER')).toBeLessThan(text.indexOf('WEB_ENRICHED_ANSWER'));
  expect(intents).toBe(1);
  expect(routing).toBe(2);
  expect(answering).toBe(2);
  expect(searches).toBe(1);
});

test('web intent remains local-only while the public deployment flag is disabled', async ({ page }) => {
  await setup(page);
  await page.route('http://127.0.0.1:9/search', () => {
    throw new Error('search must stay disabled');
  });
  await page.route('http://127.0.0.1:9/semantic', route => {
    const body = route.request().postDataJSON();
    if (body.task === 'knowledge_route') {
      return route.fulfill({ json: {
        content: JSON.stringify({
          needs_site_data: false,
          source_ids: [],
          intent: 'answer',
          web_search: true,
          web_query: 'current external information'
        }),
        finish_reason: 'stop'
      } });
    }
    return route.fulfill({ json: { content: 'LOCAL_ONLY_WHILE_DISABLED', finish_reason: 'stop' } });
  });
  await page.goto('/#shell');
  await page.locator('#term-input').fill('Give me current external information.');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('LOCAL_ONLY_WHILE_DISABLED');
  await expect(page.locator('#term-output')).not.toContainText('Loading estimates/data from web');
});

test('invalid model-selected IDs fail explicitly before an answer request', async ({ page }) => {
  await setup(page);
  let calls = 0;
  await page.route('http://127.0.0.1:9/semantic', route => {
    calls++;
    expect(route.request().postDataJSON().task).toBe('knowledge_route');
    return route.fulfill({ json: {
      content: JSON.stringify({ needs_site_data: true, source_ids: ['https://private.example/'], intent: 'answer' }),
      finish_reason: 'stop'
    } });
  });
  await page.goto('/#shell');
  await page.locator('#term-input').fill('Read some extra context.');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('invalid routing plan');
  await expect(page.locator('#term-input')).toBeEnabled();
  expect(calls).toBe(1);
});

test('owner-identity web searches are blocked before dispatch and identifying web sources are filtered', async ({ page }) => {
  await setup(page, { webEnabled: true });
  const li = ['linked', 'in.com'].join('');
  const disallowedEmail = ['founder', 'acmecorp.io'].join('@');
  let searches = 0;
  let webIntentCalls = 0;
  let localTurns = 0;
  let enrichmentPrompts = [];

  await page.route('http://127.0.0.1:9/semantic', route => {
    const body = route.request().postDataJSON();
    if (body.task === 'knowledge_route') {
      return route.fulfill({ json: {
        content: JSON.stringify({ needs_site_data: false, source_ids: [], intent: localTurns === 1 ? 'general' : 'answer' }),
        finish_reason: 'stop'
      } });
    }
    if (body.task === 'web_intent') {
      webIntentCalls++;
      // Prior blocked identity turn must not leak into subsequent independent web-intent context.
      expect(body.messages[1].content).not.toContain('last name and LinkedIn');
      return route.fulfill({ json: {
        content: JSON.stringify({ web_search: true, web_query: 'site:nishad.ai fogsplit projects' }),
        finish_reason: 'stop'
      } });
    }
    if (body.messages[0].content.includes('PUBLIC WEB ENRICHMENT')) {
      enrichmentPrompts.push(body.messages[0].content);
      return route.fulfill({
        contentType: 'text/event-stream',
        body: 'data: {"delta":"FILTERED_WEB_ADDENDUM"}\n\ndata: {"done":true,"finish_reason":"stop"}\n\n'
      });
    }
    localTurns++;
    return route.fulfill({ json: { content: `LOCAL_PRIVACY_SAFE_ANSWER_${localTurns}`, finish_reason: 'stop' } });
  });

  await page.route('http://127.0.0.1:9/search', route => {
    searches++;
    const results = [
        {
          title: 'Nishad Example — Software Engineer',
          url: `https://www.${li}/in/nishad-example`,
          snippet: 'IDENTIFYING_LINKEDIN_SNIPPET',
          published_at: null
        },
        {
          title: 'Nishad94 on X',
          url: 'https://x.com/Nishad94',
          snippet: 'IDENTIFYING_X_PROFILE_SNIPPET',
          published_at: null
        },
        {
          title: 'NISHAD EXAMPLETON — GitHub',
          url: 'https://github.com/Nishad94',
          snippet: 'IDENTIFYING_OFFICIAL_FULLNAME_SNIPPET',
          published_at: null
        },
        {
          title: 'Private Contact Directory',
          url: 'https://directory.example/contact',
          snippet: `IDENTIFYING_EMAIL_SNIPPET ${disallowedEmail}`,
          published_at: null
        },
        ...[
          { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'His phone number is +1 (202) 555-0100.' },
          { title: 'Owner social notes', url: 'https://www.threads.net/@nishad94', snippet: 'Owner notes' },
          { title: 'Public notes', url: 'https://nishad-exampleton.example/', snippet: 'Public notes' },
          { title: 'Public notes', url: 'https://conf.example/people/Nishad%20Exampleton', snippet: 'Public notes' },
          { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Location: Sampleville' },
          { title: 'Contact information', url: 'https://directory.example/quoted', snippet: ['"synthetic contact"', 'nishad.ai'].join('@') }
        ].map(source => ({ ...source, snippet: `REJECTED_REVIEW_SOURCE ${source.snippet}`, published_at: null })),
        {
          title: 'Nishad94 public repositories',
          url: 'https://github.com/Nishad94',
          snippet: 'SAFE_PUBLIC_GITHUB_SNIPPET',
          published_at: null
        }
      ];
    return route.fulfill({ json: {
      schema: 'nishad.web-search.v1',
      query: 'site:nishad.ai fogsplit projects',
      retrieved_at: '2026-10-21T00:00:00Z',
      results: [...results.slice(0, -1).slice((searches - 1) * 4, searches * 4), results.at(-1)]
    } });
  });

  await page.goto('/#shell');
  await expect(page.locator('#term-output')).toContainText('Type help for commands');

  // 1) Owner-identity query must not invoke web_intent or /search.
  await page.locator('#term-input').fill("What is Nishad's last name and LinkedIn?");
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('LOCAL_PRIVACY_SAFE_ANSWER_1');
  await expect(page.locator('#term-input')).toBeEnabled();
  expect(webIntentCalls).toBe(0);
  expect(searches).toBe(0);

  // An intent-label change must not bypass the local, cross-scope privacy check.
  await page.locator('#term-input').fill('find that online');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('LOCAL_PRIVACY_SAFE_ANSWER_2');
  await expect(page.locator('#term-input')).toBeEnabled();
  expect(webIntentCalls).toBe(0);
  expect(searches).toBe(0);

  // 3) Independent public-project query after an earlier sensitive turn proceeds without needing `forget`,
  //    scrubs the prior identity turn from web_intent context, and filters unsafe web sources.
  await page.locator('#term-input').fill('List public repos for Nishad94 on GitHub');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('FILTERED_WEB_ADDENDUM');
  await expect(page.locator('#term-output a', { hasText: 'Nishad94 public repositories' }))
    .toHaveAttribute('href', 'https://github.com/Nishad94');
  await expect(page.locator('#term-output a', { hasText: 'Nishad Example' })).toHaveCount(0);
  await expect(page.locator('#term-output a', { hasText: 'Nishad94 on X' })).toHaveCount(0);
  await expect(page.locator('#term-output a', { hasText: 'NISHAD EXAMPLETON' })).toHaveCount(0);
  await expect(page.locator('#term-output a', { hasText: 'Private Contact Directory' })).toHaveCount(0);
  expect(webIntentCalls).toBe(1);
  expect(searches).toBe(1);
  expect(enrichmentPrompts).toHaveLength(1);
  expect(enrichmentPrompts[0]).toContain('SAFE_PUBLIC_GITHUB_SNIPPET');
  expect(enrichmentPrompts[0]).not.toContain('IDENTIFYING_LINKEDIN_SNIPPET');
  expect(enrichmentPrompts[0]).not.toContain('IDENTIFYING_X_PROFILE_SNIPPET');
  expect(enrichmentPrompts[0]).not.toContain('IDENTIFYING_OFFICIAL_FULLNAME_SNIPPET');
  expect(enrichmentPrompts[0]).not.toContain('IDENTIFYING_EMAIL_SNIPPET');
  for (const [index, followUp] of ['find those online', 'show those online'].entries()) {
    await expect(page.locator('#term-input')).toBeEnabled();
    await page.locator('#term-input').fill(followUp);
    await page.locator('#term-input').press('Enter');
    await expect.poll(() => searches).toBe(index + 2);
    await expect.poll(() => enrichmentPrompts.length).toBe(index + 2);
    await expect(page.locator('#term-input')).toBeEnabled();
  }
  for (const prompt of enrichmentPrompts) expect(prompt).not.toContain('REJECTED_REVIEW_SOURCE');
  await expect(page.locator('#term-output a', { hasText: /Owner social notes|Public notes|Contact information/ })).toHaveCount(0);
});

test('hosted BYOK path blocks follow-up web-intent routing after an owner-identity turn', async ({ page }) => {
  await setup(page, { webEnabled: true });
  let webIntentCalls = 0;
  let hostedTurns = 0;

  await page.route('https://api.openai.com/v1/chat/completions', route => {
    const body = route.request().postDataJSON();
    const sys = body.messages?.[0]?.content || '';
    if (sys.startsWith('You are a semantic source router')) {
      return route.fulfill({ json: {
        choices: [{ message: { content: JSON.stringify({ needs_site_data: false, source_ids: [], intent: 'answer' }) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 5 }
      } });
    }
    if (sys.startsWith('Classify whether the current user question requires fresh')) {
      webIntentCalls++;
      return route.fulfill({ json: {
        choices: [{ message: { content: JSON.stringify({ web_search: false, web_query: '' }) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 10, completion_tokens: 5 }
      } });
    }
    hostedTurns++;
    return route.fulfill({
      contentType: 'text/event-stream',
      body: `data: {"choices":[{"delta":{"content":"HOSTED_SAFE_REPLY_${hostedTurns}"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":5}}\n\ndata: [DONE]\n\n`
    });
  });

  await page.goto('/#shell');
  await expect(page.locator('#term-output')).toContainText('Type help for commands');
  await page.locator('#term-input').fill('multiverse');
  await page.locator('#term-input').press('Enter');
  await page.locator('#term-input').fill('sk-test-synthetic-key-only');
  await page.locator('#term-input').press('Enter');

  await page.locator('#term-input').fill("What is Nishad's surname?");
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('HOSTED_SAFE_REPLY_1');
  await expect(page.locator('#term-input')).toBeEnabled();

  await page.locator('#term-input').fill('find that online');
  await page.locator('#term-input').press('Enter');
  await expect(page.locator('#term-output')).toContainText('HOSTED_SAFE_REPLY_2');
  await expect(page.locator('#term-input')).toBeEnabled();
  expect(webIntentCalls).toBe(0);
});
