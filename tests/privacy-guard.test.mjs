import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BLOCKED_TOKENS, DEFERRED_WORKERS_SUBDOMAINS, assertDirectoryIsPrivate, digestToken, formatFindings,
  redactText, scanDirectory, scanText, scanTrackedFiles
} from '../scripts/privacy-guard.mjs';
import { parseGitActivity, redactBoardsSnapshot } from '../scripts/build-site.mjs';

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

test('LinkedIn profile links and arbitrary email addresses fail by default, narrow exemptions do not', () => {
  // Assembled at runtime so the tracked-file scan never sees a literal profile link or address in this file.
  const li = ['linked', 'in.com'].join('');
  const at = '@';
  const bad = [
    `https://www.${li}/in/someone`, `${li}/pub/someone/1/2/3`, ['https://lnkd', '.in/abc'].join(''),
    `someone${at}gmail.com`, `someone${at}outlook.com`, `someone${at}corp.microsoft.com`,
    `founder${at}acmecorp.io`, `alice${at}startup.ai`, `dev${at}customdomain.dev`,
    `bob${at}my-employer.co.uk`, `contact${at}nishad.ai`, `\\ncontact${at}nishad.ai`, `nguest${at}nishad.ai`, `someone${at}github.com`,
    `alice${at}acme.service`, `support${at}vendor.service`,
    `person${at}例子.com`, `用户${at}例子.中国`, `josé${at}münchen.de`,
    `person${at}example.भारत`, `व्यक्ति${at}उदाहरण.भारत`
  ];
  for (const sample of bad) assert.equal(scanText(sample, 'x', synthetic).length, 1, sample);
  const ok = [
    `https://www.${li}/company/example`, 'a Social Linkedin strategist', `guest${at}nishad.ai`, `\\nguest${at}nishad.ai`,
    `real-email${at}example.com`, `fixture${at}sub.example.org`, `fixture${at}example.net`,
    `fixture${at}demo.example`, `fixture${at}unit.test`, `fixture${at}demo.invalid`,
    `3217807+Nishad94${at}users.noreply.github.com`, `1+someone${at}users.noreply.github.com`,
    `noreply${at}github.com`, `three${at}0.170.0`,
    `nishad-metrics${at}collect.service`, `nishad-metrics${at}report.service`,
    `https://user:pass${at}github.com/Nishad94/Nishad94.github.io/issues/1`,
    'https://learn.microsoft.com/azure'
  ];
  for (const sample of ok) assert.equal(scanText(sample, 'x', synthetic).length, 0, sample);
});

test('complete quoted and punctuation-bearing email locals are scanned and redacted before exemptions', () => {
  for (const local of ['"synthetic contact"', '"synthetic \\"contact\\""', 'ops!guest', 'ops#guest', 'ops/guest', "ops'guest", 'ops`guest']) {
    const address = [local, 'nishad.ai'].join('@');
    assert.equal(scanText(address, 'x', synthetic).length, 1, local);
    assert.equal(redactText(`Keep ${address} safe`, synthetic), 'Keep [redacted] safe', local);
  }
  assert.equal(scanText(['"synthetic contact"', 'example.com'].join('@'), 'x', synthetic).length, 0);
  const shellAddress = ['guest', 'nishad.ai'].join('@');
  for (const text of [`'${shellAddress}'`, `\`${shellAddress}\``, `addLine('${shellAddress}:~$ ' + command)`]) {
    assert.equal(scanText(text, 'x', synthetic).length, 0, text);
  }
});

test('quoted attribute delimiters cannot hide joined identifiers or disrupt source line mapping', () => {
  for (const tag of ['<span title="1 > 0">', "<span title='1 > 0'>", '<span title="1 >\\n 0">']) {
    const markup = `Keep top\nzyx${tag.replace('\\n', '\n')}wvuts</span>\nKeep bottom`;
    assert.deepEqual(scanText(markup, 'x', synthetic).map(item => item.line), [2]);
    assert.equal(redactText(markup, synthetic), 'Keep top\n[redacted]\nKeep bottom');
  }
});

test('inline-styled block tags join email fragments without joining unrelated block content', () => {
  const host = ['synthetic-', 'vendor.io'].join('');
  for (const style of ['display:inline', 'color:green; display: inline-block;', 'display:contents']) {
    const markup = `Keep sender<div style="${style}">@</div>${host} safe`;
    assert.equal(scanText(markup, 'x', synthetic).length, 1, style);
    assert.equal(redactText(markup, synthetic), 'Keep [redacted] safe', style);
  }
  assert.equal(scanText(`sender<div>@</div>${host}`, 'x', synthetic).length, 0);
  assert.equal(scanText(`sender<div style="display:block">@</div>${host}`, 'x', synthetic).length, 0);
});

test('decoded and text-normalized scanning catches HTML, entity, percent, multiline markup, attribute, and punctuation-split identifiers', () => {
  const li = ['linked', 'in.com'].join('');
  const host = ['acme', 'corp.io'].join('');
  const vendor = ['synthetic-', 'vendor.io'].join('');
  const obfuscated = [
    'zyx<span>wvu</span>ts',
    'zyx<span\n>wvuts</span>',
    'zyx<!-- split -->wvuts',
    'zyx<!--\nsplit\n-->wvuts',
    'zyx<wbr>wvuts',
    '&#122;&#121;&#120;wvuts',
    '&#x7a;yxwvuts',
    '&#122yxwvuts',
    '&#x7ayxwvuts',
    'zyx&shy;wvuts',
    'zyx\u200bwvuts',
    'z.y.x.w.v.u.t.s',
    'zyx-wvuts',
    'zyx_wvuts',
    'zyx - wvuts',
    'z y x w v u t s',
    'zyx-wvu ts',
    ['someone', '&#64;', host].join(''),
    ['someone', '&commat;', host].join(''),
    ['alice', '&lowbar;', '&commat;', 'acme', '.io'].join(''),
    ['someone', '<span>@</span>', host].join(''),
    ['<a href="mailto:fixture', '&#64;', vendor, '">Contact</a>'].join(''),
    ['mailto:person', encodeURIComponent(String.fromCharCode(64) + '例子.com')].join(''),
    ['<a href="mailto:person', encodeURIComponent(String.fromCharCode(64) + '例子.com'), '">Contact</a>'].join(''),
    ['<a href="https://www.', li, '%2Fin%2Fsomeone">Profile</a>'].join(''),
    '<span title="&#122;yxwvuts">Safe label</span>',
    '&lt;span title="zyx-wvuts"&gt;Visible&lt;/span&gt;',
    '<img alt="z.y.x.w.v.u.t.s" src="ok.png">',
    `https://www.${li}%2Fin%2Fsomeone`,
    ['https://linked', '<span>in</span>.com/in/someone'].join('')
  ];
  for (const sample of obfuscated) {
    const findings = scanText(sample, 'obf.html', synthetic);
    assert.ok(findings.length >= 1, `expected finding for: ${sample}`);
    assert.doesNotMatch(JSON.stringify(findings), /zyxwvuts|acmecorp|synthetic-vendor/i);
  }

  // Verify source line numbers remain accurate across multiline tags/comments.
  const multi = 'line 1\nzyx<!--\nsplit\n-->wvuts\nline 5\nzyx<span\n>wvuts</span>\nline 8\nzyxwvuts';
  const multiFindings = scanText(multi, 'multi.html', synthetic);
  assert.deepEqual(multiFindings.map(item => item.line), [2, 6, 9]);
});

test('redactText removes disallowed emails, LinkedIn links, multiline markup splits, and encoded HTML attributes while keeping safe text', () => {
  const li = ['linked', 'in.com'].join('');
  const host = ['acme', 'corp.io'].join('');
  const vendor = ['synthetic-', 'vendor.io'].join('');
  const serviceHost = ['acme', '.service'].join('');
  const at = '@';
  const input = `Report from founder${at}${host} and ops${at}${serviceHost} via https://www.${li}/in/someone about zyxwvuts (keep guest${at}nishad.ai and fixture${at}example.com)`;
  const redacted = redactText(input, synthetic);
  assert.equal(scanText(redacted, 'boards.json', synthetic).length, 0);
  assert.match(redacted, /\[redacted\]/);
  assert.ok(redacted.includes(`guest${at}nishad.ai`));
  assert.ok(redacted.includes(`fixture${at}example.com`));
  assert.doesNotMatch(redacted, /acmecorp|acme\.service|zyxwvuts|\/in\/someone/i);

  const obfuscated = ['Ping someone', '&#64;', host, ' or z.y.x.w.v.u.t.s please'].join('');
  const redactedObf = redactText(obfuscated, synthetic);
  assert.equal(scanText(redactedObf, 'boards.json', synthetic).length, 0);
  assert.match(redactedObf, /Ping \[redacted\] or \[redacted\] please/);

  // Multiline HTML tags and comments must be detected and redacted without destroying surrounding lines.
  const multiTag = 'Keep top\nzyx<span\n>wvuts</span>\nKeep bottom';
  const redactedTag = redactText(multiTag, synthetic);
  assert.equal(scanText(redactedTag, 'boards.json', synthetic).length, 0);
  assert.equal(redactedTag, 'Keep top\n[redacted]\nKeep bottom');

  const multiComment = 'Keep top\nzyx<!--\nsplit\n-->wvuts\nKeep bottom';
  const redactedComment = redactText(multiComment, synthetic);
  assert.equal(scanText(redactedComment, 'boards.json', synthetic).length, 0);
  assert.equal(redactedComment, 'Keep top\n[redacted]\nKeep bottom');

  // Encoded identifiers in HTML attributes must be redacted while keeping visible anchor text.
  const encodedLink = ['<a href="mailto:fixture', '&#64;', vendor, '">Contact</a>'].join('');
  const redactedLink = redactText(encodedLink, synthetic);
  assert.equal(scanText(redactedLink, 'boards.json', synthetic).length, 0);
  assert.equal(redactedLink, '<a href="[redacted]">Contact</a>');

  const encodedAttr = '<span title="&#122;yxwvuts">Visible</span>';
  const redactedAttr = redactText(encodedAttr, synthetic);
  assert.equal(scanText(redactedAttr, 'boards.json', synthetic).length, 0);
  assert.equal(redactedAttr, '<span title="[redacted]">Visible</span>');

  // Internationalized email addresses (including IDN TLDs with combining marks),
  // UTF-8 percent-encoded emails, full HTML5 named entities, semicolonless numeric refs, and entity-escaped markup.
  const intlEmail = ['Contact person', '@', '例子.com, 用户', '@', '例子.中国, and person', '@', 'example.भारत'].join('');
  const redactedIntl = redactText(intlEmail, synthetic);
  assert.equal(scanText(redactedIntl, 'boards.json', synthetic).length, 0);
  assert.equal(redactedIntl, 'Contact [redacted], [redacted], and [redacted]');

  const utf8PctMailto = ['Ping mailto:person', encodeURIComponent(String.fromCharCode(64) + '例子.com'), ' now'].join('');
  const redactedUtf8Pct = redactText(utf8PctMailto, synthetic);
  assert.equal(scanText(redactedUtf8Pct, 'boards.json', synthetic).length, 0);
  assert.equal(redactedUtf8Pct, 'Ping [redacted] now');

  const utf8PctAttr = ['<a href="mailto:person', encodeURIComponent(String.fromCharCode(64) + '例子.com'), '">Contact</a>'].join('');
  const redactedUtf8Attr = redactText(utf8PctAttr, synthetic);
  assert.equal(scanText(redactedUtf8Attr, 'boards.json', synthetic).length, 0);
  assert.equal(redactedUtf8Attr, '<a href="[redacted]">Contact</a>');

  // Malformed percent sequences and encoded newlines never throw or shift source line numbers.
  const malformedPct = 'line 1 %FF%E4%BE%0Aok\nline 2 zyxwvuts';
  const malformedFindings = scanText(malformedPct, 'malformed.html', synthetic);
  assert.deepEqual(malformedFindings.map(item => item.line), [2]);

  const namedEntityEmail = ['Ping alice', '&lowbar;', '&commat;', 'acme', '.io now'].join('');
  const redactedNamed = redactText(namedEntityEmail, synthetic);
  assert.equal(scanText(redactedNamed, 'boards.json', synthetic).length, 0);
  assert.equal(redactedNamed, 'Ping [redacted] now');

  const semicolonless = 'Refs &#122yxwvuts and &#x7ayxwvuts here';
  const redactedSemi = redactText(semicolonless, synthetic);
  assert.equal(scanText(redactedSemi, 'boards.json', synthetic).length, 0);
  assert.equal(redactedSemi, 'Refs [redacted] and [redacted] here');

  const escapedTag = '&lt;span title="zyx-wvuts"&gt;Visible&lt;/span&gt;';
  const redactedEscapedTag = redactText(escapedTag, synthetic);
  assert.equal(scanText(redactedEscapedTag, 'boards.json', synthetic).length, 0);
  assert.doesNotMatch(redactedEscapedTag, /zyx-wvuts/i);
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

test('externally sourced boards.json fields are redacted cleanly while repo-authored files still hard-fail', async () => {
  const li = ['linked', 'in.com'].join('');
  const at = '@';
  const snapshot = {
    schema: 'nishad.studio-boards.v1',
    repo: 'Nishad94/Nishad94.github.io',
    notice: `External sync warning from ops${at}vendor.io`,
    areas: ['studio'],
    epics: [{
      number: 10,
      title: `Epic from alice${at}acmecorp.io`,
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/10',
      eta: `Waiting on https://www.${li}/in/external-user`,
      labels: [{ name: 'epic', color: '5319e7' }],
      area_labels: ['studio'],
      assignees: ['Nishad94'],
      linked_prs: [{ number: 11, url: 'https://github.com/Nishad94/Nishad94.github.io/pull/11', title: `PR for bob${at}startup.ai` }],
      latest_update: {
        kind: 'comment',
        summary: `Reach me at zyxwvuts${at}customdomain.dev or https://www.${li}/in/someone`,
        author: 'zyxwvuts-external',
        updated_at: '2026-12-18T00:00:00Z',
        url: 'https://github.com/Nishad94/Nishad94.github.io/issues/10#issuecomment-1'
      },
      sub_issues: [{
        number: 12,
        title: `Follow up with dev${at}company.co.uk`,
        state: 'open',
        status: 'ready',
        url: 'https://github.com/Nishad94/Nishad94.github.io/issues/12'
      }]
    }],
    issues: [{
      number: 12,
      title: `Issue mentioning https://www.${li}/in/someone`,
      url: 'https://github.com/Nishad94/Nishad94.github.io/issues/12',
      eta: `Pending reply from z.y.x.w.v.u.t.s`,
      labels: [{ name: 'bug', color: 'ee0701' }],
      area_labels: ['studio'],
      assignees: ['zyx', 'wvuts'],
      linked_prs: [{ number: 13, url: 'https://github.com/Nishad94/Nishad94.github.io/pull/13', title: `Fix mailto:someone${at}agency.org` }],
      latest_update: {
        kind: 'issue',
        summary: `Contact founder${at}examplecorp.io`,
        author: 'external-user',
        updated_at: '2026-12-18T00:00:00Z',
        url: 'https://github.com/Nishad94/Nishad94.github.io/issues/12'
      }
    }]
  };

  const redacted = redactBoardsSnapshot(snapshot, synthetic);
  const serialized = JSON.stringify(redacted) + '\n';
  assert.equal(scanText(serialized, 'studio/data/boards.json', synthetic).length, 0);
  assert.doesNotMatch(serialized, /acmecorp|startup\.ai|customdomain|company\.co\.uk|agency\.org|examplecorp|zyxwvuts|\/in\//i);
  assert.equal(redacted.epics[0].number, 10);
  assert.equal(redacted.epics[0].url, 'https://github.com/Nishad94/Nishad94.github.io/issues/10');
  assert.equal(redacted.epics[0].assignees[0], 'Nishad94');
  // Cross-field JSON reassembly (['zyx', 'wvuts']) is broken while preserving issue schema.
  assert.equal(redacted.issues[0].number, 12);
  assert.deepEqual(redacted.issues[0].assignees, ['zyx', '[redacted]']);

  const directory = await mkdtemp(join(tmpdir(), 'privacy-boards-'));
  try {
    await mkdir(join(directory, 'studio', 'data'), { recursive: true });
    await writeFile(join(directory, 'studio', 'data', 'boards.json'), serialized);
    await writeFile(join(directory, 'index.html'), '<p>Clean homepage by Nishad.</p>');
    await assertDirectoryIsPrivate(directory, synthetic);

    // Repository-authored files still hard-fail the build guard.
    await writeFile(join(directory, 'index.html'), `<p>Contact founder${at}acmecorp.io</p>`);
    await assert.rejects(assertDirectoryIsPrivate(directory, synthetic), /index\.html/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
