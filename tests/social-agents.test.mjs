import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectAgentCatalog } from '../scripts/studio-server.mjs';

const CHANNELS = [
  ['social-twitter', /twitter|x\b/i],
  ['social-reddit', /reddit/i],
  ['social-instagram', /instagram|reels/i],
  ['social-tiktok', /tiktok/i],
  ['social-telegram', /telegram/i],
  ['social-linkedin', /linkedin/i]
];

function parseAgentFrontmatter(source, file) {
  const match = source.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  assert.ok(match, `${file} must begin with valid YAML frontmatter`);
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const entry = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
    assert.ok(entry, `${file}: unexpected frontmatter line: ${line}`);
    fields[entry[1]] = entry[2].trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
  return { fields, body: match[2] };
}

test('repository MCP config registers Playwright MCP server cleanly', () => {
  const config = JSON.parse(readFileSync('.github/mcp.json', 'utf8'));
  assert.ok(config?.mcpServers?.playwright, '.github/mcp.json must define mcpServers.playwright');
  const pw = config.mcpServers.playwright;
  assert.equal(pw.type, 'stdio');
  assert.equal(pw.command, 'npx');
  assert.ok(Array.isArray(pw.args) && pw.args.includes('@playwright/mcp@latest'));
});

test('all 6 social-media viral video Copilot agents have valid frontmatter and platform guidance', () => {
  for (const [slug, channelRe] of CHANNELS) {
    const file = `.github/agents/${slug}.agent.md`;
    const raw = readFileSync(file, 'utf8');
    const { fields, body } = parseAgentFrontmatter(raw, file);
    assert.equal(fields.name, slug);
    assert.ok(fields.description && fields.description.length > 40, `${file} needs a clear description`);
    assert.match(fields.description, channelRe);
    assert.match(body, /closed-loop/i);
    assert.match(body, /H\.264/i);
    assert.match(body, /nishad\.ai/i);
  }
});

test('collectAgentCatalog discovers all 6 social-media viral video agents for Game AI Studio', async () => {
  const catalog = await collectAgentCatalog();
  const byId = new Map(catalog.agents.map(agent => [agent.id, agent]));
  for (const [slug] of CHANNELS) {
    const agent = byId.get(slug);
    assert.ok(agent, `Studio catalog missing ${slug}`);
    assert.equal(agent.builtIn, true);
    assert.equal(agent.category, 'review');
    assert.ok(agent.systemPrompt.length > 100);
  }
});

test('copilot-instructions.md covers Windows setup, cache-busting, 3D guardrails, video tips, and PR merge policy', () => {
  const md = readFileSync('.github/copilot-instructions.md', 'utf8');
  assert.match(md, /nishad-ai\\python\\python\.exe/);
  assert.match(md, /node-v22\.23\.3-win-x64/);
  assert.match(md, /max-age=600/);
  assert.match(md, /10,000 free Neurons\/day/i);
  assert.match(md, /Social Media Gameplay Video Generation/i);
  assert.match(md, /libx264/);
  for (const [slug] of CHANNELS) {
    assert.ok(md.includes(slug), `.github/copilot-instructions.md missing reference to ${slug}`);
  }
  assert.match(md, /Merging verified, passing PRs into `master` is permitted/i);
});
