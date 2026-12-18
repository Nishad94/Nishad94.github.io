import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { IDENTITY_CUTOVER, findIdentityViolations, isSafeIdentity } from '../scripts/check-commit-identity.mjs';

const script = resolve(fileURLToPath(new URL('../scripts/check-commit-identity.mjs', import.meta.url)));
// Assembled at runtime so this file never contains a consumer email literal.
const personalEmail = ['someone', ['gmail', 'com'].join('.')].join('@');
const noreply = '3217807+Nishad94@users.noreply.github.com';
const before = '2026-01-01T00:00:00Z';
const after = '2027-01-01T00:00:00Z';

function commit(overrides = {}) {
  return {
    sha: 'a'.repeat(40),
    authorName: 'Nishad94', authorEmail: noreply, authorDate: after,
    committerName: 'GitHub', committerEmail: 'noreply@github.com', committerDate: after,
    ...overrides
  };
}

test('noreply and GitHub web-flow identities are safe; personal emails are not', () => {
  assert.equal(isSafeIdentity('Nishad94', noreply), true);
  assert.equal(isSafeIdentity('Nishad', '1+someone@users.noreply.github.com'), true);
  assert.equal(isSafeIdentity('GitHub', 'noreply@github.com'), true);
  assert.equal(isSafeIdentity('Nishad94', personalEmail), false);
  assert.equal(isSafeIdentity('Someone', 'someone@example.org'), false);
});

test('names that match the privacy guard fail even with a noreply email', () => {
  const saved = process.env.PRIVACY_GUARD_EXTRA_TOKENS;
  process.env.PRIVACY_GUARD_EXTRA_TOKENS = 'zyxwvuts';
  try {
    assert.equal(isSafeIdentity('Alex Zyxwvuts', noreply), false);
    assert.equal(isSafeIdentity('Alex', noreply), true);
  } finally {
    if (saved === undefined) delete process.env.PRIVACY_GUARD_EXTRA_TOKENS; else process.env.PRIVACY_GUARD_EXTRA_TOKENS = saved;
  }
});

test('commits before the cutover are grandfathered, newer ones are checked per field', () => {
  assert.equal(findIdentityViolations([commit({ authorEmail: personalEmail, authorDate: before, committerEmail: personalEmail, committerDate: before })]).length, 0);
  assert.deepEqual(findIdentityViolations([commit({ authorEmail: personalEmail })]).map(v => v.field), ['author']);
  assert.deepEqual(findIdentityViolations([commit({ committerEmail: personalEmail })]).map(v => v.field), ['committer']);
  // An old commit that someone rebased later is judged by the rebaser's committer identity only.
  assert.deepEqual(
    findIdentityViolations([commit({ authorEmail: personalEmail, authorDate: before, committerEmail: personalEmail })]).map(v => v.field),
    ['committer']
  );
  assert.ok(Date.parse(IDENTITY_CUTOVER) > Date.parse(before));
});

function git(cwd, args, env = {}) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } }).trim();
}

function makeCommit(cwd, name, email, date) {
  const env = {
    GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_COMMITTER_DATE: date
  };
  git(cwd, ['-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-q', '-m', 'x'], env);
  return git(cwd, ['rev-parse', 'HEAD']);
}

test('CLI passes clean pull request ranges, fails leaking ones without echoing identities, and skips without a range', () => {
  const dir = mkdtempSync(join(tmpdir(), 'identity-check-'));
  try {
    git(dir, ['init', '-q']);
    const base = makeCommit(dir, 'Nishad94', noreply, before);
    const clean = makeCommit(dir, 'Nishad94', noreply, after);
    const leaky = makeCommit(dir, 'Someone', personalEmail, after);
    const run = env => spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });

    const ok = run({ BASE_SHA: base, HEAD_SHA: clean });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /passed for 1 commit/);

    const bad = run({ BASE_SHA: base, HEAD_SHA: leaky });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /author identity is not a GitHub noreply identity/);
    assert.ok(!bad.stderr.includes(personalEmail) && !bad.stderr.includes('Someone'));

    const skipped = run({ BASE_SHA: '', HEAD_SHA: '' });
    assert.equal(skipped.status, 0);
    assert.match(skipped.stdout, /skipped/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
