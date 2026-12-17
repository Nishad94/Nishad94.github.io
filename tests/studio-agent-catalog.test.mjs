import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectAgentCatalog,
  parseAgentMarkdown,
  formatCustomAgentMarkdown,
  sanitizeAgentSlug
} from '../scripts/studio-server.mjs';

test('collectAgentCatalog discovers all built-in studio agents across all 5 harness categories', async () => {
  const catalog = await collectAgentCatalog();
  assert.equal(catalog.schema, 'sev1.studio-agents.v1');
  assert.ok(catalog.count >= 42, `expected >= 42 agents, got ${catalog.count}`);

  const byId = new Map(catalog.agents.map(a => [a.id, a]));
  assert.ok(byId.has('story-creative'), 'must include permanent orchestration story-creative agent');
  assert.ok(byId.has('agent-economy-architect'), 'must include G7 agent-economy-architect');
  assert.ok(byId.has('studio-deccan'), 'must include studio-deccan');
  assert.ok(byId.has('universe-architect'), 'must include universe-architect');
  assert.ok(byId.has('producer'), 'must include producer');

  for (const agent of catalog.agents) {
    assert.ok(agent.id && agent.name && agent.systemPrompt, `agent ${agent.id} missing core fields`);
    assert.ok(Array.isArray(agent.starterPrompts) && agent.starterPrompts.length >= 1);
  }
});

test('formatCustomAgentMarkdown and parseAgentMarkdown round-trip custom agents and Node Factory metadata', () => {
  assert.equal(sanitizeAgentSlug('  Cyberpunk!! Storyboarder #2 '), 'cyberpunk-storyboarder-2');

  const md = formatCustomAgentMarkdown({
    name: 'Cyberpunk Storyboarder',
    id: 'cyberpunk-storyboarder',
    category: 'custom',
    stages: '1, 4',
    lens: 'Neon megacities and emergent faction politics',
    systemPrompt: 'Pitch bold neon megacity scenes with playable systemic stakes.',
    factoryLayer: 1,
    factoryCost: 22
  });

  const parsed = parseAgentMarkdown(md, { category: 'custom', filename: 'cyberpunk-storyboarder.md', builtIn: false });
  assert.equal(parsed.id, 'cyberpunk-storyboarder');
  assert.equal(parsed.name, 'Cyberpunk Storyboarder');
  assert.equal(parsed.builtIn, false);
  assert.equal(parsed.factoryLayer, 1);
  assert.equal(parsed.factoryCost, 22);
  assert.ok(parsed.systemPrompt.includes('Pitch bold neon megacity scenes'));

  assert.throws(() => formatCustomAgentMarkdown({ name: '', systemPrompt: 'x' }));
  assert.throws(() => formatCustomAgentMarkdown({ name: 'Valid Name', systemPrompt: '' }));
});
