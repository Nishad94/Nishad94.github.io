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
    'epic',
    'uber-feature'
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
  assert.match(body, /What this change is meant for/i);
  assert.match(body, /What it will achieve/i);
  assert.match(body, /owner-approval-only/i);
});

test('chronicle-harness skill codifies non-interactive session_store_sql workflow, privacy, and honest merge policy', () => {
  const raw = readFileSync('.github/skills/chronicle-harness/SKILL.md', 'utf8');
  const { fields, body } = parseFrontmatter(raw);

  assert.equal(fields.name, 'chronicle-harness');
  assert.ok(fields.description && fields.description.length > 40, 'description must be descriptive');
  assert.match(fields.description, /chronicle/i);
  assert.match(fields.description, /uber-feature/);

  assert.match(body, /session_store_sql/);
  assert.match(body, /INTERVAL '24 hours'/);
  assert.match(body, /INTERVAL '7 days'/);
  assert.match(body, /julianday\(created_at\)\s*>=\s*julianday\('now',\s*'-24 hours'\)/);
  assert.match(body, /julianday\('now',\s*'-7 days'\)/);
  assert.doesNotMatch(body, /substr\(created_at,\s*1,\s*10\)/, 'must use rolling full-timestamp comparisons rather than calendar-date prefixes');
  assert.match(body, /\/chronicle tips/);
  assert.match(body, /\/chronicle improve/);
  assert.match(body, /interactive-only/i);
  assert.match(body, /uber-feature/);
  assert.match(body, /status:needs-review/);
  assert.match(body, /What this change is meant for/i);
  assert.match(body, /What it will achieve/i);
  assert.match(body, /NEVER merge/i);
  assert.match(body, /agent workflow policy/i);
  assert.match(body, /server-side/i);
  assert.match(body, /required_approving_review_count:\s*0/);
  assert.match(body, /shell\(gh pr\)/);
  assert.match(body, /gh api/);
  assert.match(body, /gh api --paginate "repos\/Nishad94\/Nishad94\.github\.io\/issues\?state=open&per_page=100"/);
  assert.match(body, /both open issues and open PRs/i);
  assert.doesNotMatch(body, /gh (?:issue|pr) list\b/, 'deduplication must paginate all open issues and PRs instead of using 30-item list commands');
  assert.match(body, /git push origin HEAD:master/);
  assert.match(body, /NOT approved or supported for unattended issue\/PR/i);
  assert.match(body, /--deny-tool shell --deny-tool write/);
  assert.match(body, /09:00/);
  assert.doesNotMatch(body, /--allow-all(?:-tools)?\b/, 'must not recommend unattended --allow-all in headless CLI');
  assert.doesNotMatch(body, /AGENCY_GITHUB_TOKEN/, 'must not document passing a GitHub write token to unattended headless shell CLI');
  assert.doesNotMatch(body, /--deny-tool\s+"shell\(git push --force\)"/, 'must not rely on force-push-only deny rule');
  assert.doesNotMatch(body, /C:\\Users\\[a-zA-Z0-9._-]+/, 'must not leak local user paths into public repo skill');
});

test('AGENTS.md, copilot-instructions.md, MEMORY.md, and issue-tracking SKILL.md distinguish agent policy from server-side enforcement', () => {
  for (const file of [
    'AGENTS.md',
    '.github/copilot-instructions.md',
    'MEMORY.md',
    '.github/skills/issue-tracking/SKILL.md'
  ]) {
    const content = readFileSync(file, 'utf8');
    assert.match(content, /uber-feature/, `${file} missing uber-feature merge policy`);
    assert.match(content, /\.github\/skills\/chronicle-harness\/SKILL\.md/, `${file} missing chronicle-harness skill reference`);
    assert.match(content, /status:needs-review/, `${file} missing status:needs-review hold requirement`);
    assert.match(content, /agent workflow\s+policy/i, `${file} must clearly scope policy as agent workflow policy`);
    assert.match(content, /server-side/i, `${file} must explain server-side enforcement requires owner ruleset/Actions setup`);
  }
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

test('issue-tracking skill status transitions remove all competing status:* labels', () => {
  const raw = readFileSync('.github/skills/issue-tracking/SKILL.md', 'utf8');
  const statusLabels = ['status:ready', 'status:in-progress', 'status:blocked', 'status:needs-review'];
  const editLines = raw
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.startsWith('gh issue edit ') && line.includes('--add-label'));

  assert.ok(editLines.length >= statusLabels.length, 'expected gh issue edit transition commands for each status label');

  const covered = new Set();
  for (const line of editLines) {
    const addMatch = line.match(/--add-label\s+"([^"]+)"/);
    assert.ok(addMatch, `expected quoted --add-label in: ${line}`);
    const addedStatuses = addMatch[1].split(',').map(s => s.trim()).filter(s => statusLabels.includes(s));
    if (addedStatuses.length === 0) continue;
    assert.equal(addedStatuses.length, 1, `transition must add exactly one status:* label: ${line}`);

    const target = addedStatuses[0];
    covered.add(target);

    const removeMatch = line.match(/--remove-label\s+"([^"]+)"/);
    assert.ok(removeMatch, `transition to ${target} must remove competing status:* labels: ${line}`);
    const removed = new Set(removeMatch[1].split(',').map(s => s.trim()));
    for (const competing of statusLabels.filter(label => label !== target)) {
      assert.ok(removed.has(competing), `transition to ${target} must remove ${competing}: ${line}`);
    }
    assert.ok(!removed.has(target), `transition to ${target} must not remove itself: ${line}`);
  }

  for (const status of statusLabels) {
    assert.ok(covered.has(status), `SKILL.md missing gh issue edit transition command for ${status}`);
  }
});
