import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCHITECTURE_RECEIPTS, BRANCHES, CAREER, EDUCATION, LOCATION_HISTORY, PRIVACY_RULE, PROFILE, buildChatSystemPrompt, buildGeneralChatSystemPrompt, buildSystemPrompt, TECHNICAL_BRIEF } from '../ontology.js';

test('technical brief is deterministic, factual and connected to technical receipts', () => {
  assert.match(TECHNICAL_BRIEF, /NISHAD \/\/ BUILDER NOTES/);
  assert.match(TECHNICAL_BRIEF, /MS in AI\/NLP; 8\+ years of backend and platform engineering/);
  assert.match(TECHNICAL_BRIEF, /Twitter Kafka platform -> cloud\/edge platforms/);
  assert.match(TECHNICAL_BRIEF, /Qwen\/llama\.cpp gateway, WebGPU fallback, Cloudflare Insights analytics/);
  assert.match(TECHNICAL_BRIEF, /Type 'projects'/);
  assert.match(TECHNICAL_BRIEF, /Type 'contact' for the public GitHub project/);
  assert.doesNotMatch(TECHNICAL_BRIEF, /LinkedIn|@|Microsoft|Carnegie/i);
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
  assert.doesNotMatch(everything, /\b(?:Microsoft|Cisco|Symantec|Autodesk|Lecida|Twilio|eBay|Carnegie|PICT|Pune|Seattle|Bengaluru|Pittsburgh|Berkeley)\b/);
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
