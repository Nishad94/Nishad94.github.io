import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function parseFrontmatter(source) {
  const match = source.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  assert.ok(match, 'SKILL.md must begin with valid YAML frontmatter delimited by ---');
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const entry = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
    assert.ok(entry, `Unexpected frontmatter line: ${line}`);
    const [, key, rawValue] = entry;
    fields[key] = rawValue.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
  return { fields, body: match[2] };
}

test('issue-tracking skill has valid frontmatter and complete tracking protocol', () => {
  const raw = readFileSync('.github/skills/issue-tracking/SKILL.md', 'utf8');
  const { fields, body } = parseFrontmatter(raw);

  assert.equal(fields.name, 'issue-tracking');
  assert.ok(fields.description && fields.description.length > 40, 'description must be descriptive');
  assert.match(fields.description, /new features/i);
  assert.match(fields.description, /triag/i);
  assert.match(fields.description, /status/i);
  assert.match(fields.description, /nishad\.ai/i);

  for (const label of [
    'status:ready',
    'status:in-progress',
    'status:blocked',
    'status:needs-review',
    'priority:p0',
    'priority:p1',
    'priority:p2',
    'priority:p3',
    'ops-tracking',
    'epic'
  ]) {
    assert.ok(body.includes(label), `SKILL.md missing label ${label}`);
  }

  assert.match(body, /Nishad94/);
  assert.match(body, /gh issue edit/);
  assert.match(body, /gh issue comment/);
  assert.match(body, /private repository/i);
  assert.match(body, /Blocked:/);
  assert.match(body, /Status Update/);
  assert.match(body, /master/);
});

test('AGENTS.md codifies the GitHub Issues & Backlog Tracking Protocol', () => {
  const agents = readFileSync('AGENTS.md', 'utf8');
  assert.match(agents, /^## GitHub Issues & Backlog Tracking Protocol$/m);
  assert.match(agents, /\.github\/skills\/issue-tracking\/SKILL\.md/);
  assert.match(agents, /Nishad94/);
  for (const label of ['status:ready', 'status:in-progress', 'status:blocked', 'status:needs-review']) {
    assert.ok(agents.includes(label), `AGENTS.md missing ${label}`);
  }
  assert.match(agents, /Status\?/);
  assert.match(agents, /private repository/i);
  assert.match(agents, /heartbeat spam/i);
});

test('MEMORY.md preserves inference hosting memory and cross-references the issue-tracking skill', () => {
  const memory = readFileSync('MEMORY.md', 'utf8');
  assert.match(memory, /^# Inference hosting memory$/m);
  assert.match(memory, /Bootstrap-Inference\.ps1/);
  assert.match(memory, /Optional public integration/);
  assert.match(memory, /AGENTS\.md/);
  assert.match(memory, /\.github\/skills\/issue-tracking\/SKILL\.md/);
  assert.match(memory, /Nishad94/);
});
