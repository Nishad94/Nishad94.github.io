import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BLOCKED_TOKENS, DEFERRED_WORKERS_SUBDOMAINS, assertDirectoryIsPrivate, digestToken, formatFindings,
  scanDirectory, scanText, scanTrackedFiles
} from '../scripts/privacy-guard.mjs';
import { parseGitActivity } from '../scripts/build-site.mjs';

// Synthetic stand-ins only: the real identifiers are never written in the repository.
const synthetic = { blocked: [{ label: 'synthetic surname', length: 8, digest: digestToken('zyxwvuts') }], deferredWorkersSubdomains: [], extraTokens: [] };

test('built-in configuration stores only salted digests', () => {
  assert.ok(BLOCKED_TOKENS.length >= 1);
  for (const entry of BLOCKED_TOKENS) {
    assert.match(entry.digest, /^[0-9a-f]{64}$/);
    assert.ok(entry.length >= 5);
  }
  for (const digest of DEFERRED_WORKERS_SUBDOMAINS) assert.match(digest, /^[0-9a-f]{64}$/);
});

test('blocked tokens are found inside handles, hosts and emails without echoing the token', () => {
  const text = 'Name Zyxwvuts\nhandle first-zyxwvuts94\nmail a.zyxwvuts@example.org\nhost zyxwvuts-ai.workers.dev';
  const findings = scanText(text, 'page.html', synthetic);
  assert.deepEqual(findings.map(item => item.line), [1, 2, 3, 4]);
  assert.ok(findings.every(item => item.rule === 'synthetic surname'));
  assert.doesNotMatch(JSON.stringify(findings) + formatFindings(findings), /zyxwvuts/i);
  assert.equal(scanText('Nothing identifying here, only Nishad.', 'clean.html', synthetic).length, 0);
});

test('LinkedIn profile links and personal or corporate email addresses fail, public ones do not', () => {
  // Assembled at runtime so the tracked-file scan never sees a literal profile link or address in this file.
  const li = ['linked', 'in.com'].join('');
  const at = '@';
  const bad = [
    `https://www.${li}/in/someone`, `${li}/pub/someone/1/2/3`, ['https://lnkd', '.in/abc'].join(''),
    `someone${at}gmail.com`, `someone${at}outlook.com`, `someone${at}corp.microsoft.com`
  ];
  for (const sample of bad) assert.equal(scanText(sample, 'x', synthetic).length, 1, sample);
  const ok = [
    `https://www.${li}/company/example`, 'a Social Linkedin strategist', `guest${at}nishad.ai`, `real-email${at}example.com`,
    `3217807+Nishad94${at}users.noreply.github.com`, 'https://learn.microsoft.com/azure'
  ];
  for (const sample of ok) assert.equal(scanText(sample, 'x', synthetic).length, 0, sample);
});

test('extra private tokens from the environment match across separators and case', () => {
  const extra = { ...synthetic, extraTokens: ['privatealias'] };
  assert.equal(scanText('My Private-Alias_99', 'x', extra).length, 1);
  assert.equal(scanText('PRIVATEALIAS99', 'x', extra).length, 1);
  assert.equal(scanText('nothing to see', 'x', extra).length, 0);
  assert.doesNotMatch(JSON.stringify(scanText('Private.Alias', 'x', extra)), /alias/i);
});

test('a deferred Cloudflare subdomain is tolerated only when its digest is listed', () => {
  const text = 'https://svc.zyxwvuts-sub.workers.dev/chat';
  assert.equal(scanText(text, 'x', synthetic).length, 1);
  assert.equal(scanText(text, 'x', { ...synthetic, deferredWorkersSubdomains: [digestToken('zyxwvuts-sub')] }).length, 0);
  assert.equal(scanText('https://svc.zyxwvuts-other.workers.dev', 'x', { ...synthetic, deferredWorkersSubdomains: [digestToken('zyxwvuts-sub')] }).length, 1);
});

test('directory scans skip binary files and fail the assertion with file names only', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'privacy-guard-'));
  try {
    await mkdir(join(directory, 'nested'));
    await writeFile(join(directory, 'nested', 'page.html'), '<p>zyxwvuts</p>');
    await writeFile(join(directory, 'image.png'), 'zyxwvuts');
    await writeFile(join(directory, 'blob.dat'), Buffer.from([0, 1, 2, ...Buffer.from('zyxwvuts')]));
    const findings = await scanDirectory(directory, synthetic);
    assert.deepEqual(findings.map(item => item.file), ['nested/page.html']);
    await assert.rejects(assertDirectoryIsPrivate(directory, synthetic), error => {
      assert.match(error.message, /nested\/page\.html/);
      assert.doesNotMatch(error.message, /zyxwvuts/i);
      return true;
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('every tracked source file is free of owner identifiers', async () => {
  const findings = await scanTrackedFiles();
  assert.equal(findings.length, 0, `Privacy guard findings:\n${formatFindings(findings)}`);
});

test('published repository activity never carries author names or emails', () => {
  const activity = parseGitActivity(
    `${'a'.repeat(40)}\x1fabcdef1\x1f2026-01-02T03:04:05Z\x1fFix build\x1e`, '2026-01-03T00:00:00Z');
  assert.deepEqual(Object.keys(activity.commits[0]).sort(), ['date', 'sha', 'short', 'subject', 'url']);
});
