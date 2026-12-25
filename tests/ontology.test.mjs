import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  ARCHITECTURE_RECEIPTS, BRANCHES, CAREER, EDUCATION, LOCATION_HISTORY, PRIVACY_RULE, PROFILE,
  TECHNICAL_BRIEF, buildChatSystemPrompt, buildGeneralChatSystemPrompt, buildSystemPrompt,
  filterWebSearchResults, isAllowedWebSource, isOwnerIdentityQuery, normalizeProfileSubject
} from '../ontology.js';
import { digestToken, scanText } from '../scripts/privacy-guard.mjs';

// Salted SHA-256 digests of withheld employer, school, and historical city names
// (using the same salt as scripts/privacy-guard.mjs) so tracked public tests
// verify omission without republishing those identifiers in plaintext.
const WITHHELD_ONTOLOGY_WORD_DIGESTS = new Set([
  '60754aaf563e7b8d0aa9888b8c77b3ed1d25f389f6b7a482a32676ba3c506e66',
  '8d66b323ccf4b3b965ac342672b8595b5438445e057f853d3cea7ec029939679',
  'e906223a3c13361c42cfb64cfbeabbfecad7732eb5a32035092f13d2bd7f5224',
  '17d4cb466f8e982a40f0e4fcf156a07f659ef6f392ea838af42bc375f9fe0b33',
  '9de89441ad66cf3009c2b4069f3c13fe9a1b308318125fd3a5279b06479c368e',
  '363d17321fc837d529726932049a6d0ecc8ac70d283d2685af3af4cb90c3ad26',
  'ab0617e9a0a4ae8775f012ebe5abcb1297091fca0ea560f7c817ad96e4bbdb6b',
  '8dcd2107d67e10874dd6f1c909ee9f16da361a3948469a4a5824950eb77e4058',
  'eec579058181e503e5c9c8e4f8caf0a5ce7e480dd50018af3acaa871213b363a',
  'f7e282bc6541b52023f75a1870c86141308313f810f17e7c0515649e53604180',
  'c7f2a526f78c7bb98bcb516d8941c0ef9fbe082323cf181ccf0e38b8a04efa4f',
  '0042758b7c72ab0925e1013d3cd840a195e0a5f568cb1212e59c6332befe3acc',
  'ff3b0495248ca634b9f677231bf35db9c8ba8f2d4322101b9f5e8f1934c9989b',
  '622e6893ccaccda76c2a47f2765bf18356d2910cbda2c871503d31ab60ec68a0'
]);

function assertNoWithheldOntologyWords(text, label) {
  for (const match of text.matchAll(/[a-z0-9]+/gi)) {
    assert.ok(
      !WITHHELD_ONTOLOGY_WORD_DIGESTS.has(digestToken(match[0])),
      `${label} must not contain a withheld employer, school, or historical city identifier`
    );
  }
}

test('technical brief is deterministic, factual and connected to technical receipts', () => {
  assert.match(TECHNICAL_BRIEF, /NISHAD \/\/ BUILDER NOTES/);
  assert.match(TECHNICAL_BRIEF, /MS in AI\/NLP; 8\+ years of backend and platform engineering/);
  assert.match(TECHNICAL_BRIEF, /Twitter Kafka platform -> cloud\/edge platforms/);
  assert.match(TECHNICAL_BRIEF, /Qwen\/llama\.cpp gateway, WebGPU fallback, Go\/Postgres analytics/);
  assert.match(TECHNICAL_BRIEF, /Type 'projects'/);
  assert.match(TECHNICAL_BRIEF, /Type 'contact' for the public GitHub project/);
  assert.doesNotMatch(TECHNICAL_BRIEF, /LinkedIn|@/i);
  assertNoWithheldOntologyWords(TECHNICAL_BRIEF, 'TECHNICAL_BRIEF');
  assert.deepEqual(scanText(TECHNICAL_BRIEF, 'TECHNICAL_BRIEF'), []);
  assert.equal(ARCHITECTURE_RECEIPTS.length, 5);
  assert.ok(ARCHITECTURE_RECEIPTS.every(receipt => typeof receipt === 'string' && receipt.length > 20));
});

test('system prompt gives concise investor guidance without inventing traction', () => {
  const prompt = buildSystemPrompt();
  assert.match(prompt, /questions about investment, YC, founder potential/);
  assert.match(prompt, /4-6 concise evidence-based bullets/);
  assert.match(prompt, /Never invent startup traction, fundraising, user counts, revenue, or a founder title/);
  assert.match(prompt, /CURRENT SITE ARCHITECTURE RECEIPTS/);
});

test('latency-sensitive chat prompt keeps core evidence in a smaller context', () => {
  const prompt = buildChatSystemPrompt();
  assert.ok(prompt.length < 5000, `chat prompt is ${prompt.length} characters`);
  assert.ok(prompt.length < buildSystemPrompt().length / 2);
  assert.match(prompt, /Kafka Observer/);
  assert.match(prompt, /per-broker-per-tenant rate limiting/);
  assert.match(prompt, /hierarchical configuration resolution/);
  assert.match(prompt, /150-300 words with concrete supporting evidence/);
  assert.match(prompt, /return exactly N in the requested order/);
  assert.match(prompt, /Never invent startup traction, revenue, funding, user counts/);
});

test('explanatory answers allow substance without padding simple facts or fabricating evidence', () => {
  for (const prompt of [buildChatSystemPrompt(), buildGeneralChatSystemPrompt()]) {
    assert.match(prompt, /Keep simple facts brief/);
    assert.match(prompt, /150-300 words/);
    assert.match(prompt, /Respect the requested depth and avoid filler/);
    assert.doesNotMatch(prompt, /40-70 words/);
  }
  assert.match(buildGeneralChatSystemPrompt(), /Never invent sources, quotations/);
});

test('baseline prompt leaves supplemental source selection to the semantic planner', () => {
  const twitter = buildChatSystemPrompt('Compare Kafka tenant controls and cloud edge work');
  assert.match(twitter, /AI-infrastructure startup \(internship\)/);
  assert.doesNotMatch(twitter, /Built an auto-search framework/);
  const site = buildChatSystemPrompt('How is nishad.ai built?');
  assert.match(site, /GitHub Pages/);
  assert.doesNotMatch(site, /Designed Apache Storm topologies/);
  const generic = buildChatSystemPrompt('What revenue is documented?');
  assert.ok(generic.length < 4500, `generic prompt is ${generic.length} characters`);
});

test('every chat query receives the complete coarse career and education timelines', () => {
  for (const query of ['What came before that?', 'What did he do in 2017?', 'When did he graduate?', 'Hello']) {
    const prompt = buildChatSystemPrompt(query);
    for (const role of CAREER) {
      assert.ok(prompt.includes(`- ${role.company} — ${role.title}; ${role.dates}; ${role.location}.`), `${query}: missing ${role.company}`);
    }
    for (const item of EDUCATION) {
      assert.ok(prompt.includes(`- ${item.degree}; ${item.location}.`), `${query}: missing ${item.degree}`);
    }
    const chronology = prompt.split('Career timeline (complete documented employment, oldest to newest; durations only):')[1].split('Education (oldest to newest)')[0];
    const positions = [...CAREER].reverse().map(role => chronology.indexOf(`- ${role.company} —`));
    assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
    assert.match(prompt, /distinguish internships from full-time roles/);
    assert.match(prompt, /Do not invent work during undocumented gaps/);
    assert.match(prompt, /Calendar dates, school names, cities and the current employer's name are intentionally not published/);
  }
});

test('the public ontology carries no surname, contact links, schools, awards or calendar dates', () => {
  const everything = [buildSystemPrompt(), buildChatSystemPrompt(), JSON.stringify({ PROFILE, CAREER, EDUCATION, LOCATION_HISTORY, BRANCHES })].join('\n');
  assert.equal(PROFILE.name, 'Nishad');
  assert.equal(PROFILE.email, undefined);
  assert.equal(PROFILE.linkedin, undefined);
  assert.doesNotMatch(everything.replaceAll(PRIVACY_RULE, ''), /linkedin|@[a-z0-9-]+\.[a-z]/i);
  assert.doesNotMatch(everything, /\b(?:19|20)\d{2}\b/, 'no calendar years');
  assertNoWithheldOntologyWords(everything, 'ontology');
  assert.deepEqual(scanText(everything, 'ontology.js'), []);
  assert.deepEqual(CAREER.filter(role => /^[A-Z][a-z]+$/.test(role.company)).map(role => role.company), ['Moveworks', 'Twitter']);
  assert.ok(CAREER.every(role => !('startMonth' in role) && !('endMonth' in role)));
});

test('the terminal AI is told to deflect identity questions instead of guessing', () => {
  for (const prompt of [buildSystemPrompt(), buildChatSystemPrompt('What is his last name?')]) {
    assert.match(prompt, /PRIVACY: Nishad is deliberately building in public under his first name only/);
    assert.match(prompt, /Do not claim he has no surname/);
    assert.match(prompt, /point to the public GitHub issue tracker/);
  }
});

test('historical employer locations are countries and the current profile location is current only', () => {
  const prompt = buildChatSystemPrompt('Where was Nishad while working at Twitter?');
  assert.match(prompt, /Treat the profile location as current only/);
  assert.match(prompt, /Twitter platform\/messaging in the United States/);
  assert.match(prompt, /Twitter — Software Engineer; about 3 years; United States/);
  assert.match(prompt, /Moveworks — AI platform engineering \(LLMs\); about 2\.5 months; United States/);
  assert.match(prompt, /Bachelor of Engineering in Information Technology; India/);
  assert.match(prompt, /MS in AI\/NLP .*; United States/);
});

test('country duration uses the residence timeline rather than one employer interval', () => {
  const prompt = buildChatSystemPrompt('How many years was Nishad in the US?');
  assert.equal(LOCATION_HISTORY[1].dates, 'about six years');
  assert.match(prompt, /the US chapter was about six years, after which he moved back to India/);
  assert.match(prompt, /about six years: United States/);
});

test('employer chronology distinguishes immediate from complete plural results', () => {
  const immediate = buildChatSystemPrompt('Which employer came immediately after Twitter?');
  assert.match(immediate, /Immediately after Twitter: Moveworks/);
  assert.doesNotMatch(immediate, /Immediately after Twitter:.*Current employer/);
  const plural = buildChatSystemPrompt('Which documented employers came after Twitter?');
  assert.match(plural, /All documented employers after Twitter: Moveworks .*; Current employer \(undisclosed\) /);
});

test('calendar-month lookups are not published; the prompt tells the model to decline exact dates', () => {
  for (const query of ['Where did he work in October 2023?', 'Where did he work in 2023-10?']) {
    const prompt = buildChatSystemPrompt(query);
    assert.doesNotMatch(prompt, /Month-specific lookup/);
    assert.match(prompt, /give the documented duration or country and say the exact detail is kept private/);
  }
});

test('career trajectory questions get grounded scenario reasoning, not fabricated forecasts', () => {
  for (const query of ['Assess Nishad’s future career trajectory', 'What might his next role be?', 'What is his career outlook?']) {
    const prompt = buildChatSystemPrompt(query, { intent: 'career_scenarios' });
    assert.match(prompt, /Scenarios, not predictions/);
    assert.match(prompt, /three numbered plausible paths/);
    assert.match(prompt, /Mentored\/onboarded engineers and interns/);
    assert.match(prompt, /TensorFlow model execution/);
    assert.match(prompt, /Goals, preferred leadership track, performance reviews and organizational opportunities are unknown/);
    assert.match(prompt, /do not claim readiness for a level, a promotion, a future employer/);
    assert.match(prompt, /Never use fictional alternate branches as career evidence/);
    assert.ok(prompt.length < 6500, `trajectory prompt is ${prompt.length} characters`);
  }
  assert.doesNotMatch(buildChatSystemPrompt('What was his next job after Twitter?'), /Career scenario guidance/);
});

test('counterfactual domain scenarios map transferable evidence instead of refusing', () => {
  const prompt = buildChatSystemPrompt(
    'If Nishad had studied economics and finance, what roles might fit?',
    { intent: 'career_scenarios' }
  );
  assert.match(prompt, /counterfactual education, industry, or domain questions/);
  assert.match(prompt, /do not refuse merely because the alternate path is not documented/);
  assert.match(prompt, /concrete role archetypes and representative company categories/);
});

test('ontology.js avoids regex lookbehinds so Safari < 16.4 parses the homepage module', async () => {
  const source = await readFile(new URL('../ontology.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\(\?<[!=]/, 'ontology.js must not contain regex lookbehinds');
});

test('normalizeProfileSubject replaces standalone first-name mentions without mangling Nishad94 or nishad.ai', () => {
  assert.equal(normalizeProfileSubject('Estimate Nishad current market value.'), 'Estimate the subject current market value.');
  assert.equal(normalizeProfileSubject("What is Nishad's market value?"), "What is the subject's market value?");
  assert.equal(normalizeProfileSubject('Nishad and Nishad'), 'the subject and the subject');
  assert.equal(normalizeProfileSubject('Nishad,Nishad'), 'the subject,the subject');
  assert.equal(normalizeProfileSubject('What repos did Nishad94 ship on nishad.ai?'), 'What repos did Nishad94 ship on nishad.ai?');
  assert.equal(
    normalizeProfileSubject('Compare Nishad projects at github.com/Nishad94 and nishad://multiverse'),
    'Compare the subject projects at github.com/Nishad94 and nishad://multiverse'
  );
  assert.doesNotMatch(normalizeProfileSubject('Check Nishad94 repositories'), /the subject94/);
});

test('isOwnerIdentityQuery blocks private identity lookups while permitting general and public-surface queries', () => {
  const li = ['linked', 'in.com'].join('');
  for (const [query, opts] of [
    ["What is Nishad's last name?", { intent: 'answer' }],
    ["What is Nishad's last name?", { intent: 'general' }],
    ['What is his surname?', { intent: 'answer' }],
    ['What is your last name?', { intent: 'answer' }],
    ['find that online', { intent: 'answer', history: ["What is Nishad's last name?"] }],
    ["Find Nishad's LinkedIn profile", { intent: 'answer' }],
    ["Find Nishad94's Twitter profile", { intent: 'answer' }],
    ["Find Nishad94's Twitter profile", { intent: 'general' }],
    ["What is Nishad's X handle?", { intent: 'answer' }],
    ['What is his phone?', { intent: 'answer' }],
    ["What is Nishad's email?", { intent: 'answer' }],
    ['Where was Nishad94 born?', { intent: 'answer' }],
    ['Where was Nishad94 born?', { intent: 'general' }],
    ['Where was he born?', { intent: 'answer' }],
    ['Who owns nishad.ai?', { intent: 'answer' }],
    ['Who owns nishad.ai?', { intent: 'general' }],
    ['Who built nishad.ai?', { intent: 'answer' }],
    ['Who made this site?', { intent: 'answer' }],
    ['Who wrote this blog?', { intent: 'general' }],
    ['Who is the founder of nishad.ai?', { intent: 'answer' }],
    ['founder of nishad.ai', { intent: 'answer', webQuery: 'founder of nishad.ai' }],
    ['nishad.ai author real name', { intent: 'answer' }],
    ['nishad.ai author real name', { intent: 'general' }],
    ['Where did the author of this site go to university?', { intent: 'answer' }],
    ['Where did the maintainer of nishad.ai live?', { intent: 'answer' }],
    ['Who is the developer of nishad.ai?', { intent: 'answer' }],
    ['Check site info', { intent: 'answer', webQuery: 'nishad.ai owner' }],
    ['Check site info', { intent: 'general', webQuery: 'nishad.ai owner' }],
    ['When did Nishad graduate?', { intent: 'answer' }],
    ['When did Nishad graduate?', { intent: 'general' }],
    ['When did he graduate?', { intent: 'answer' }],
    ['When did Nishad graduate?', { intent: 'answer', webQuery: 'site:nishad.ai graduation year' }],
    ['Check grad date', { intent: 'answer', webQuery: 'site:nishad.ai graduation year' }],
    ['Find the person behind Nishad94', { intent: 'answer' }],
    ['Find the person behind Nishad94', { intent: 'general' }],
    ['Find the person behind Nishad94', { intent: 'answer', webQuery: 'Nishad94 Twitter software engineer India' }],
    ['Tell me about his background', { intent: 'answer', webQuery: 'Nishad94 Twitter software engineer India' }],
    ['General handle person search', { intent: 'general', webQuery: 'Nishad94 Twitter software engineer India' }],
    ['Search for Nishad94 real name and email address', { intent: 'answer' }],
    ['What is his current employer?', { intent: 'answer' }],
    ['Which university did he graduate from?', { intent: 'answer' }],
    ["What is Nishad's graduation year?", { intent: 'answer' }],
    ['What city does Nishad live in?', { intent: 'answer' }],
    ['Which city is he based in?', { intent: 'answer' }],
    ["Find Nishad's Facebook profile", { intent: 'answer' }],
    ['Look up Nishad', { intent: 'answer', webQuery: 'Nishad Twitter Kafka software engineer' }],
    ['General fallback', { intent: 'general', webQuery: `site:${li} Nishad` }],
    ['General bio leak', { intent: 'general', webQuery: 'Nishad Moveworks software engineer India' }]
  ]) {
    assert.equal(isOwnerIdentityQuery(query, opts), true, `expected blocked: ${query} (${JSON.stringify(opts)})`);
  }

  for (const [query, opts] of [
    ['What is Albert Einstein full name and alma mater?', { intent: 'general', webQuery: 'Albert Einstein alma mater' }],
    ['Where was Alan Turing born?', { intent: 'general', webQuery: 'Alan Turing birthplace' }],
    ["How does LinkedIn's Kafka ingestion architecture work?", { intent: 'general', webQuery: 'LinkedIn Apache Kafka architecture' }],
    ['Explain Nishad swara in Hindustani classical music', { intent: 'general', webQuery: 'Nishad swara Hindustani classical music' }],
    ['Estimate distributed systems engineer compensation in India', { intent: 'answer', webQuery: 'staff distributed systems engineer salary India' }],
    ['Estimate Facebook Staff Software Engineer compensation in India', { intent: 'career_scenarios', webQuery: 'Facebook Meta staff software engineer compensation India' }],
    ['Compare Facebook and Instagram backend engineering teams for Nishad', { intent: 'career_scenarios', webQuery: 'Facebook Instagram distributed systems infrastructure roles' }],
    ['Which city has the best distributed systems engineering jobs?', { intent: 'career_scenarios', webQuery: 'best cities India distributed systems engineering jobs' }],
    ['What city has the highest demand for Kafka engineers?', { intent: 'answer', webQuery: 'city highest demand Apache Kafka engineers' }],
    ['What city is he most likely to thrive in as a startup founder?', { intent: 'career_scenarios', webQuery: 'best startup founder cities distributed systems' }],
    ['Where does he work best, remote or onsite?', { intent: 'career_scenarios', webQuery: 'remote vs onsite distributed systems engineering productivity' }],
    ['Where did he study distributed systems best practices?', { intent: 'answer', webQuery: 'distributed systems best practices resources' }],
    ['How many years was Nishad in the US?', { intent: 'answer' }],
    ['How long did Nishad work at Twitter?', { intent: 'answer' }],
    ['List public repos for Nishad94 on GitHub', { intent: 'answer', history: ["What is Nishad's last name?"], webQuery: 'github.com/Nishad94 public repositories' }],
    ['What public projects are on nishad.ai?', { intent: 'answer', history: ["What is Nishad's last name?"], webQuery: 'site:nishad.ai fogsplit projects' }],
    ['Check site developer docs', { intent: 'answer', webQuery: 'site:nishad.ai developer docs' }],
    ['How should a backend service validate international phone number formats?', { intent: 'answer', webQuery: 'E.164 international phone number validation backend' }],
    ['Estimate compensation by graduation year for distributed systems engineers in India', { intent: 'career_scenarios', webQuery: 'distributed systems engineer salary by graduation year India' }],
    ['Compare engineers who graduated from CS programs vs self-taught builders', { intent: 'career_scenarios', webQuery: 'CS degree vs self-taught backend engineer hiring benchmarks' }],
    ['What companies hire engineers switching from a current employer in cloud infra?', { intent: 'career_scenarios', webQuery: 'cloud infrastructure engineer hiring market India' }],
    ['How do distributed systems format full name and street address fields?', { intent: 'answer', webQuery: 'international full name and street address schema design' }],
    ['Compare compensation in a startup hometown vs major tech hubs', { intent: 'career_scenarios', webQuery: 'remote vs tech hub engineering compensation benchmarks' }],
    ['Assess Nishad founder potential for YC', { intent: 'career_scenarios', webQuery: 'distributed systems infrastructure startup founder criteria YC' }],
    ['Did Nishad build an email service?', { intent: 'answer', webQuery: 'transactional email service rate limiting architecture' }],
    ['What did Nishad build at Twitter?', { intent: 'answer', webQuery: 'Apache Kafka lag monitoring tenant rate limiting' }],
    ['Estimate compensation benchmarks', { intent: 'answer', history: ["Summarize Nishad's career"], webQuery: 'staff backend engineer salary India' }],
    ['What games are published on nishad.ai?', { intent: 'answer', webQuery: 'site:nishad.ai fogsplit sev1 sev2' }],
    ['List public repos for Nishad94 on GitHub', { intent: 'answer', webQuery: 'github.com/Nishad94 public repositories' }],
    ['Inspect Nishad94 fogsplit repo', { intent: 'answer', webQuery: 'site:github.com/Nishad94 fogsplit' }]
  ]) {
    assert.equal(isOwnerIdentityQuery(query, opts), false, `expected allowed: ${query} (${JSON.stringify(opts)})`);
  }
});

test('private employer and school lookups remain blocked at punctuation boundaries', () => {
  for (const query of [
    'Where does he work?',
    'Where does he work now!',
    'Where did he study?',
    'Where did he graduate?',
    'Where did he study computer science?'
  ]) {
    assert.equal(isOwnerIdentityQuery(query), true, query);
  }
});

test('owner biographies are blocked in questions and planned searches without blocking unrelated biographies', () => {
  for (const intent of ['answer', 'general']) {
    for (const query of ['Find a biography of Nishad', 'Nishad biography', "Find Nishad's profile"]) {
      assert.equal(isOwnerIdentityQuery(query, { intent }), true, query);
      assert.equal(isOwnerIdentityQuery('Check this reference', { intent, webQuery: query }), true, query);
    }
  }
  assert.equal(isOwnerIdentityQuery('Find a biography of Alan Turing', {
    intent: 'general', webQuery: 'Alan Turing biography'
  }), false);
});

test('identity follow-ups follow the latest topic across consecutive referential turns', () => {
  for (const intent of ['answer', 'general']) {
    assert.equal(isOwnerIdentityQuery('find that online', {
      intent, history: ["What is Nishad's surname?", 'please check that']
    }), true);
    assert.equal(isOwnerIdentityQuery('find those online', {
      intent, history: ["What is Nishad's surname?", 'List public repos for Nishad94 on GitHub', 'show those']
    }), false);
  }
});

test('public repository developer docs remain searchable but identity cues do not gain that exemption', () => {
  for (const intent of ['answer', 'general']) {
    assert.equal(isOwnerIdentityQuery('Check site developer docs', {
      intent, webQuery: 'site:github.com/Nishad94/Nishad94.github.io developer docs'
    }), false);
    assert.equal(isOwnerIdentityQuery('Check this reference', {
      intent, webQuery: 'site:github.com/Nishad94/Nishad94.github.io developer real name'
    }), true);
  }
});

test('owner phone formats, Threads profiles, URL names, structured fields and complete email locals are filtered', () => {
  const snippets = [
    'His phone number is +1 (202) 555-0100.', 'His phone number is (202) 555-0100.',
    'Contact: +1 202 555 0100', 'tel:+1-202-555-0100',
    'Location: Sampleville', 'Works for Synthetic Corporation.', 'Education: Synthetic University',
    ['"synthetic contact"', 'nishad.ai'].join('@'), ['ops!guest', 'nishad.ai'].join('@')
  ];
  const unsafe = [
    ...snippets.map(snippet => ({ title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet })),
    { title: 'Public notes', url: 'https://www.threads.net/@nishad94', snippet: 'Notes' },
    { title: 'Public notes', url: 'https://www.threads.com/@nishad94', snippet: 'Notes' },
    ...[
      'https://nishad-exampleton.example/', 'https://exampleton-nishad.example/',
      'https://conf.example/people/Nishad%20Exampleton', 'https://conf.example/people/Exampleton%20Nishad'
    ].map(url => ({ title: 'Public notes', url, snippet: 'Notes' }))
  ];
  const safe = [
    { title: 'Public notes', url: 'https://www.threads.net/@synthetic-account', snippet: 'Notes' },
    { title: 'Facebook Graph API documentation', url: 'https://developers.facebook.com/docs/graph-api/', snippet: 'Official API reference.' },
    { title: 'Public notes', url: 'https://nishad-ai.example/', snippet: 'Build notes' },
    ...['Location: India', 'Location: United States', 'Works for Twitter.', 'Works for Moveworks.',
      ...EDUCATION.map(item => `Education: ${item.degree}`)
    ].map(snippet => ({ title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet })),
    { title: 'Synthetic account', url: 'https://github.com/synthetic-account', snippet: 'Location: Sampleville. Works for Synthetic Corporation.' }
  ];
  for (const intent of ['answer', 'general']) {
    for (const source of unsafe) assert.equal(isAllowedWebSource(source, { intent }), false, JSON.stringify(source));
    for (const source of safe) assert.equal(isAllowedWebSource(source, { intent }), true, JSON.stringify(source));
    assert.deepEqual(filterWebSearchResults([...unsafe, ...safe], { intent }), safe);
    assert.equal(isAllowedWebSource({ ...unsafe[0], url: 'https://developers.facebook.com/docs/graph-api/' }, { intent }), false);
    assert.equal(isAllowedWebSource({ ...safe[1], url: 'https://www.facebook.com/synthetic-profile' }, { intent }), false);
  }
});

test('filterWebSearchResults strips identifying profiles, emails, Twitter/X owner handles, reversed names/slugs, encoded paths/params, and biographical disclosures while keeping benign sources', () => {
  const li = ['linked', 'in.com'].join('');
  const disallowedEmail = ['founder', 'acmecorp.io'].join('@');
  const intlEmail = ['person', '例子.com'].join('@');
  const idnCombiningEmail = ['person', 'example.भारत'].join('@');
  const encodedContactParam = ['fixture-person', '%40', 'synthetic-vendor.io'].join('');
  const safeSources = [
    { title: 'Synthetic public source', url: 'https://example.com/evidence', snippet: 'Market benchmark.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Open-source repositories.' },
    { title: 'nishad://multiverse build notes', url: 'https://nishad.ai/blog/building-nishad-ai-from-scratch/', snippet: 'Technical writing by Nishad about building a static site. Nishad is based in India and worked at Twitter and Moveworks for about 3 years.' },
    { title: 'Alternate branch lore', url: 'https://nishad.ai/', snippet: 'A what-if where Nishad takes a big-cloud-company offer instead of Twitter.' },
    { title: 'Meta / Facebook Staff Engineer Salaries', url: 'https://levels.fyi/companies/facebook/salaries', snippet: 'Instagram backend teams included; email address optional for newsletter.' },
    { title: 'Twitter Engineering — Kafka at Scale', url: 'https://blog.twitter.com/engineering/en_us/topics/infrastructure/2020/kafka', snippet: 'Distributed messaging architecture.' },
    { title: 'Stripe Engineering — Distributed Queues', url: 'https://stripe.com/blog/queues', snippet: 'He works at Stripe on distributed systems and lives in London. I live in London and work at Stripe.' },
    { title: 'Apache Kafka Release Notes', url: 'https://x.com/ApacheKafka/status/123456', snippet: 'New broker rate limiting improvements.' },
    { title: 'Nishad — Hindustani Classical Music', url: 'https://en.wikipedia.org/wiki/Svara', snippet: 'The seventh note is Nishad swara, including Komal Nishad and Shuddha Nishad.' }
  ];
  const unsafeSources = [
    { title: 'Nishad Example — Software Engineer', url: `https://www.${li}/in/nishad-example`, snippet: 'Profile' },
    { title: 'Encoded LinkedIn Profile', url: `https://www.${li}/%69n/synthetic-person`, snippet: 'Profile' },
    { title: 'Nishad94 on X', url: 'https://x.com/Nishad94', snippet: 'Posts and replies' },
    { title: 'Encoded X Profile', url: 'https://x.com/%4Eishad94', snippet: 'Posts and replies' },
    { title: 'Malformed URL Path', url: 'https://example.com/bad%ZZpath', snippet: 'Invalid percent encoding' },
    { title: 'Malformed URL Query', url: 'https://example.com/page?bad=%ZZ', snippet: 'Invalid query percent encoding' },
    { title: 'Malformed URL Hash', url: 'https://example.com/page#bad%ZZ', snippet: 'Invalid hash percent encoding' },
    { title: 'Encoded Query Contact', url: `https://example.com/page?contact=${encodedContactParam}`, snippet: 'Contact page' },
    { title: 'Encoded Hash Contact', url: `https://example.com/page#contact=${encodedContactParam}`, snippet: 'Contact page' },
    { title: 'Encoded Query Name', url: 'https://example.com/page?name=Nishad%20Exampleton', snippet: 'Bio' },
    { title: 'Encoded Hash Name', url: 'https://example.com/page#Nishad%20Exampleton', snippet: 'Bio' },
    { title: 'Nishad94 (@nishad94) / Twitter', url: 'https://twitter.com/nishad94/status/999', snippet: 'Tweet' },
    { title: 'Directory Profile', url: 'https://rocketreach.co/person/nishad', snippet: 'Contact details' },
    { title: 'Contact Directory', url: 'https://directory.example/contact', snippet: `Email ${disallowedEmail}` },
    { title: 'International Contact', url: 'https://directory.example/intl', snippet: `Reach ${intlEmail}` },
    { title: 'IDN Combining TLD Contact', url: 'https://directory.example/idn', snippet: `Reach ${idnCombiningEmail}` },
    { title: 'Nishad May — GitHub', url: 'https://github.com/Nishad94', snippet: 'Open-source repositories' },
    { title: 'Nishad Exampleton — Speaker Bio', url: 'https://conf.example/speakers/1', snippet: 'Distributed systems engineer' },
    { title: 'NISHAD EXAMPLETON — Speaker Bio', url: 'https://conf.example/speakers/2', snippet: 'Distributed systems engineer' },
    { title: 'nishad exampleton — Speaker Bio', url: 'https://conf.example/speakers/3', snippet: 'Distributed systems engineer' },
    { title: 'Nishad Exampleton — GitHub', url: 'https://github.com/Nishad94', snippet: 'Open-source repositories' },
    { title: 'NISHAD EXAMPLETON — GitHub', url: 'https://github.com/Nishad94/Nishad94.github.io', snippet: 'Personal site repo' },
    { title: 'Exampleton, Nishad — GitHub', url: 'https://github.com/Nishad94', snippet: 'Open-source repositories' },
    { title: 'EXAMPLETON NISHAD — GitHub', url: 'https://github.com/Nishad94', snippet: 'Open-source repositories' },
    { title: 'Exampleton, Nishad — Speaker Bio', url: 'https://conf.example/speakers/4', snippet: 'Distributed systems engineer' },
    { title: 'Profile Page', url: 'https://conf.example/people/nishad-exampleton', snippet: 'Bio' },
    { title: 'Reversed Slug Page', url: 'https://conf.example/people/exampleton-nishad', snippet: 'Bio' },
    { title: 'Reversed GitHub Slug', url: 'https://github.com/Nishad94/exampleton-nishad', snippet: 'Repo' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Nishad lives in Sampleville.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'I live in Sampleville.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'I work at Synthetic Corporation.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'His current employer is Synthetic Corporation.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Nishad worked at Twitter and Synthetic Corporation.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Nishad is a software engineer at Synthetic Corporation.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Nishad joined Synthetic Corporation in 2024.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Nishad is a graduate of Synthetic University.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Nishad worked at Twitter from 2001 to 2003.' },
    { title: 'Nishad94 — GitHub', url: 'https://github.com/Nishad94', snippet: 'Nishad joined Twitter in January 2001.' },
    { title: 'Conference Bio', url: 'https://conf.example/speakers/5', snippet: 'Nishad lives in Sampleville and graduated from Synthetic University.' },
    { title: 'Engineer Bio', url: 'https://conf.example/speakers/6', snippet: 'About Nishad94: His current employer is Synthetic Corporation.' },
    { title: 'Speaker Summary', url: 'https://conf.example/speakers/7', snippet: 'Nishad is a software engineer at Synthetic Corporation and a graduate of Synthetic University.' }
  ];

  for (const item of safeSources) {
    const intent = item.url.includes('wikipedia') ? 'general' : item.url.includes('levels.fyi') ? 'career_scenarios' : 'answer';
    assert.equal(isAllowedWebSource(item, { intent }), true, `${item.title} (${item.url})`);
  }
  for (const item of unsafeSources) {
    assert.equal(isAllowedWebSource(item, { intent: 'answer' }), false, `${item.title} (${item.url})`);
  }

  const mixed = [...safeSources.slice(0, 8), ...unsafeSources];
  const filtered = filterWebSearchResults(mixed, { intent: 'answer' });
  assert.deepEqual(filtered.map(item => item.url), safeSources.slice(0, 8).map(item => item.url));
});
