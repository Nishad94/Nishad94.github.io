// Privacy guard for the public site.
//
// The owner builds nishad.ai in public under a first name only. This module
// fails the build (and a unit test over every tracked file) when identifiers
// that would lead a stranger to the owner's real identity reach the public
// output. The surname is stored only as a salted SHA-256 digest so the
// repository itself does not spell it out; hashing is obfuscation, not secrecy.
//
// Add more private tokens without committing them by setting
// PRIVACY_GUARD_EXTRA_TOKENS (comma-separated; matched case-insensitively per
// line after stripping punctuation) in the environment or as a CI secret.
//
// CLI: node scripts/privacy-guard.mjs [--tracked] [dir ...]   (default: _site)
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeHTML } from 'entities';

const execFileAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const SALT = 'nishad.ai/privacy-guard/v1';

export function digestToken(token) {
  return createHash('sha256').update(`${SALT}:${token.toLowerCase()}`).digest('hex');
}

// Normalized (lowercase alphanumeric) tokens, matched anywhere inside a run of
// letters and digits, so handles, email local parts and hostnames are caught.
export const BLOCKED_TOKENS = [
  { label: 'owner surname', length: 7, digest: '6cb3bd4c534f6e941dbe60c32f012ea01020127310c5256c2cf1b6da0ffc7808' }
];

// Cloudflare account subdomains that are temporarily tolerated (as SHA-256 digests)
// while a rename is rolled out. Keep this empty so any use of a private
// workers.dev subdomain fails the build.
export const DEFERRED_WORKERS_SUBDOMAINS = [];

const LINKEDIN_PROFILE = /(?:linkedin\.com\/(?:in|pub)\/|lnkd\.in\/)/gi;
const LINKEDIN_URL_REDACT = /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/(?:in|pub)\/[^\s<>'"()[\]{},;]+|lnkd\.in\/[^\s<>'"()[\]{},;]+)/gi;
const EMAIL = /(?:"(?:[^"\\\r\n]|\\[^\r\n])*"|[\p{L}\p{M}\p{N}.!#$%&'*+\/=?^_`{|}~-]+)@([\p{L}\p{M}\p{N}-]+(?:\.[\p{L}\p{M}\p{N}-]+)*\.(?:(?:\p{L}\p{M}*){2,}|xn--[a-z0-9-]+))(?![\p{L}\p{M}\p{N}-])/giu;
const EMAIL_WITH_MAILTO = new RegExp(`(mailto:)?(${EMAIL.source})`, 'giu');

// Email addresses are rejected by default across arbitrary domains. Narrow
// exemptions cover only the site's shell prompt, GitHub noreply commit
// identities, the repository's two exact systemd template unit names, RFC
// 2606/6761 synthetic test domains, and synthetic URL userinfo fixtures
// (e.g. https://user:pass@github.com/...).
const ALLOWED_EXACT_EMAILS = new Set([
  'guest@nishad.ai',
  'noreply@github.com',
  'nishad-metrics@collect.service',
  'nishad-metrics@report.service'
]);
const ALLOWED_SYNTHETIC_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net'
]);
const ALLOWED_SYNTHETIC_TLDS = new Set([
  'example', 'test', 'invalid', 'localhost'
]);
const GITHUB_NOREPLY_EMAIL = /^(?:\d+\+)?[a-z0-9-]+@users\.noreply\.github\.com$/i;
const SYNTHETIC_URL_CREDENTIAL_PREFIX = /:\/\/(?:user|synthetic):$/i;
const SYNTHETIC_URL_PASSWORDS = new Set(['pass', 'password', 'synthetic-test-only']);

const INVISIBLE_CHARS = /[\u00ad\u200b-\u200f\u2060\ufeff]/g;
const HTML_INLINE_TAG_NAMES = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'font', 'i', 'ins',
  'kbd', 'mark', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup',
  'time', 'u', 'var', 'wbr'
]);
const HTML_MARKUP_TOKEN = /<!--[\s\S]*?-->|<\/?([a-z][a-z0-9-]*)(?:\s+(?:"[^"]*"|'[^']*'|[^'"<>])*)?\/?>/gi;
const HTML_OPEN_TAG_WITH_ATTRS = /<[a-z][a-z0-9-]*\s+(?:"[^"]*"|'[^']*'|[^'"<>])*>/gi;
const HTML_ATTR_VALUE = /(\s[a-z][a-z0-9:_-]*\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
const HTML_MARKUP_SPAN = /(?:[^\s<>]*)(?:(?:<!--[\s\S]*?-->|<\/?[a-z][a-z0-9-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'"<>])*)?\/?>)[^\s<>]*)+/gi;
const INTRA_WORD_PUNCT_SPACES = /\s*([._\-/\\·•|])\s*/g;
const SHORT_TOKEN_RUN = /(?:^|\s)((?:[a-z0-9]{1,6}\s+)+[a-z0-9]{1,6})(?=\s|$)/gi;

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.hdr', '.glb', '.gltf', '.bin', '.woff', '.woff2', '.ttf',
  '.otf', '.mp3', '.mp4', '.wav', '.ogg', '.webm', '.pdf', '.zip', '.gz', '.wasm', '.psd', '.exr'
]);
const SKIPPED_FILES = new Set(['package-lock.json', 'metrics/d3.min.js']);

function extraTokens(env = process.env) {
  return (env.PRIVACY_GUARD_EXTRA_TOKENS || '').split(',').map(token => token.trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(token => token.length >= 4);
}

function lineOf(text, index) {
  let line = 1;
  for (let i = text.indexOf('\n'); i !== -1 && i < index; i = text.indexOf('\n', i + 1)) line++;
  return line;
}

export function isAllowedEmail(fullMatch, domain, text = '', matchIndex = 0) {
  let fullLower = String(fullMatch).toLowerCase();
  // Ignore paired source delimiters around otherwise exact exemptions, including
  // the public shell prompt when its string literal continues after the address.
  const delimiter = fullLower[0];
  const after = text.slice(matchIndex + fullMatch.length);
  if ((delimiter === "'" || delimiter === '`') &&
      (after.startsWith(delimiter) ||
       (fullLower.slice(1) === 'guest@nishad.ai' && after.startsWith(':~$ ') && after.slice(4).includes(delimiter)))) {
    fullLower = fullLower.slice(1);
  }
  // In JSON/JS string literals, an escape like "\nguest@nishad.ai" leaves a
  // leading n/r/t glued onto the local part; strip only that escape letter.
  if (text && matchIndex > 0 && text[matchIndex - 1] === '\\' && /^[nrt]/.test(fullLower)) {
    fullLower = fullLower.slice(1);
  }
  const domainLower = String(domain).toLowerCase();
  if (ALLOWED_EXACT_EMAILS.has(fullLower)) return true;
  if (GITHUB_NOREPLY_EMAIL.test(fullLower)) return true;
  if (ALLOWED_SYNTHETIC_DOMAINS.has(domainLower) ||
      [...ALLOWED_SYNTHETIC_DOMAINS].some(allowed => domainLower.endsWith(`.${allowed}`))) {
    return true;
  }
  const tld = domainLower.slice(domainLower.lastIndexOf('.') + 1);
  if (ALLOWED_SYNTHETIC_TLDS.has(tld)) return true;
  if (text && matchIndex > 0) {
    const prefix = text.slice(Math.max(0, matchIndex - 20), matchIndex);
    const localPart = fullLower.slice(0, fullLower.indexOf('@'));
    if (SYNTHETIC_URL_CREDENTIAL_PREFIX.test(prefix) && SYNTHETIC_URL_PASSWORDS.has(localPart)) {
      return true;
    }
  }
  return false;
}

function maskDeferredWorkers(text, deferred) {
  if (!deferred.size || !text.includes('workers.dev')) return text;
  return text.replace(/([a-z0-9-]+)\.workers\.dev/gi,
    (match, label) => deferred.has(digestToken(label)) ? 'deferred.workers.dev' : match);
}

function countNewlines(text) {
  let count = 0;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) count++;
  return count;
}

// Removes HTML comments and tags without retaining markup-internal line breaks
// so multiline tags/comments like "zyx<span\n>wvuts</span>" or
// "zyx<!--\nsplit\n-->wvuts" collapse into one rendered line while lineNumbers
// maps every output line back to its true 1-based source line.
function stripHtmlMarkupWithLineMap(text, baseLineNumbers = null) {
  if (!text.includes('<')) return { text, lineNumbers: baseLineNumbers };
  const resolveLine = line => (baseLineNumbers ? (baseLineNumbers[line - 1] ?? line) : line);
  const parts = [];
  const lineNumbers = [resolveLine(1)];
  let srcLine = 1;
  let lastIndex = 0;
  let currentLineHasContent = false;
  const inlineTagStates = new Map();

  HTML_MARKUP_TOKEN.lastIndex = 0;
  let match;
  while ((match = HTML_MARKUP_TOKEN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const slice = text.slice(lastIndex, match.index);
      parts.push(slice);
      let nl = slice.indexOf('\n');
      if (nl === -1) {
        if (slice.trim()) currentLineHasContent = true;
      } else {
        while (nl !== -1) {
          srcLine++;
          lineNumbers.push(resolveLine(srcLine));
          const nextNl = slice.indexOf('\n', nl + 1);
          if (nextNl === -1) currentLineHasContent = Boolean(slice.slice(nl + 1).trim());
          nl = nextNl;
        }
      }
    }
    const raw = match[0];
    const tagName = match[1] ? match[1].toLowerCase() : null;
    let isInline = tagName && HTML_INLINE_TAG_NAMES.has(tagName);
    if (tagName) {
      const states = inlineTagStates.get(tagName) || [];
      if (raw.startsWith('</')) {
        isInline = states.pop() ?? isInline;
      } else {
        const style = [...raw.matchAll(HTML_ATTR_VALUE)].find(attr => /^\sstyle\s*=/i.test(attr[1]));
        const display = (style?.[2] ?? style?.[3] ?? style?.[4] ?? '')
          .match(/(?:^|;)\s*display\s*:\s*([a-z-]+)\b/i)?.[1]?.toLowerCase();
        if (display) isInline = /^(?:inline(?:-block|-flex|-grid|-table)?|contents)$/.test(display);
        if (!raw.endsWith('/>')) states.push(isInline);
      }
      inlineTagStates.set(tagName, states);
    }
    const isCommentOrInline = raw.startsWith('<!--') || isInline;
    const skippedNewlines = countNewlines(raw);
    srcLine += skippedNewlines;
    if (!currentLineHasContent && skippedNewlines > 0) {
      lineNumbers[lineNumbers.length - 1] = resolveLine(srcLine);
    }
    if (!isCommentOrInline) parts.push(' ');
    lastIndex = match.index + raw.length;
  }

  if (lastIndex === 0) return { text, lineNumbers: baseLineNumbers };
  if (lastIndex < text.length) {
    const tail = text.slice(lastIndex);
    parts.push(tail);
    for (let nl = tail.indexOf('\n'); nl !== -1; nl = tail.indexOf('\n', nl + 1)) {
      srcLine++;
      lineNumbers.push(resolveLine(srcLine));
    }
  }
  return { text: parts.join(''), lineNumbers };
}

// Decodes full HTML5 named entities (e.g. &lowbar;, &commat;) and numeric
// character references including semicolonless decimal/hex forms (e.g. &#122,
// &#x7a) per line so decoded line breaks never shift source line numbers.
function decodeHtmlEntities(text) {
  if (!text.includes('&')) return text;
  return text.split('\n').map(line => (
    line.includes('&') ? decodeHTML(line).replace(/[\r\n\u00a0]/g, ' ') : line
  )).join('\n');
}

const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true });

function sanitizePercentDecoded(value) {
  return value.replace(/[\r\n]/g, ' ').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}

// Decodes contiguous percent-escape runs as UTF-8 (supporting percent-encoded
// internationalized domains and local parts) without throwing on malformed
// byte sequences or introducing line breaks.
function decodePercentRun(run) {
  const byteCount = run.length / 3;
  const bytes = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i++) {
    bytes[i] = Number.parseInt(run.slice(i * 3 + 1, i * 3 + 3), 16);
  }
  try {
    return sanitizePercentDecoded(utf8FatalDecoder.decode(bytes));
  } catch {
    let out = '';
    for (let i = 0; i < byteCount;) {
      let decoded = null;
      let width = 1;
      const first = bytes[i];
      if (first < 0x80) {
        decoded = first === 0x0a || first === 0x0d
          ? ' '
          : (first >= 0x20 && first <= 0x7e ? String.fromCharCode(first) : null);
      } else {
        const maxLen = Math.min(4, byteCount - i);
        for (let len = 2; len <= maxLen; len++) {
          try {
            decoded = sanitizePercentDecoded(utf8FatalDecoder.decode(bytes.subarray(i, i + len)));
            width = len;
            break;
          } catch { /* try next length */ }
        }
      }
      out += decoded !== null ? decoded : run.slice(i * 3, (i + width) * 3);
      i += width;
    }
    return out;
  }
}

function decodePercentEscapes(text) {
  if (!text.includes('%')) return text;
  return text.replace(/(?:%[0-9a-f]{2})+/gi, decodePercentRun);
}

// Decodes HTML entities, percent-escapes, accents, and invisible characters
// while preserving HTML tags and attributes so encoded identifiers in href,
// mailto:, title, alt, or data-* attributes are scanned.
export function decodePreservingMarkup(text) {
  let out = decodeHtmlEntities(decodeHtmlEntities(text));
  out = decodePercentEscapes(out);
  return out.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(INVISIBLE_CHARS, '');
}

function normalizeVisibleWithLineMap(text) {
  const firstStrip = stripHtmlMarkupWithLineMap(text);
  const decoded = decodePreservingMarkup(firstStrip.text);
  return stripHtmlMarkupWithLineMap(decoded, firstStrip.lineNumbers);
}

export function normalizeForScan(text) {
  return normalizeVisibleWithLineMap(text).text;
}

function lookupBlockedInToken(token, blocked, lengths, cache, requireLetter = false) {
  for (const length of lengths) {
    if (token.length < length) continue;
    for (let start = 0; start + length <= token.length; start++) {
      const candidate = token.slice(start, start + length);
      if (requireLetter && !/[a-z]/.test(candidate)) continue;
      const key = `${length}:${candidate}`;
      if (!cache.has(key)) {
        const digest = digestToken(candidate);
        cache.set(key, blocked.find(item => item.length === length && item.digest === digest) || null);
      }
      const entry = cache.get(key);
      if (entry) return { entry, start };
    }
  }
  return null;
}

function scanView(viewText, { blocked, lengths, cache, addFinding, scanCollapsed, scanDirect = true, lineNumbers = null }) {
  const mapLine = line => (lineNumbers ? (lineNumbers[line - 1] ?? line) : line);
  if (scanDirect) {
    for (const match of viewText.matchAll(LINKEDIN_PROFILE)) {
      addFinding(mapLine(lineOf(viewText, match.index)), 'linkedin profile link');
    }
    for (const match of viewText.matchAll(EMAIL)) {
      if (!isAllowedEmail(match[0], match[1], viewText, match.index)) {
        addFinding(mapLine(lineOf(viewText, match.index)), 'email address');
      }
    }

    if (blocked.length) {
      for (const run of viewText.matchAll(/[a-z0-9]+/gi)) {
        const token = run[0].toLowerCase();
        for (const length of lengths) {
          for (let start = 0; start + length <= token.length; start++) {
            const candidate = token.slice(start, start + length);
            const key = `${length}:${candidate}`;
            if (!cache.has(key)) {
              const digest = digestToken(candidate);
              cache.set(key, blocked.find(item => item.length === length && item.digest === digest) || null);
            }
            const entry = cache.get(key);
            if (entry) addFinding(mapLine(lineOf(viewText, run.index + start)), entry.label);
          }
        }
      }
    }
  }

  if (blocked.length && scanCollapsed) {
    const lines = viewText.split('\n');
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      if (!/[a-z]/i.test(line)) continue;
      // 1) Collapse punctuation inside whitespace-delimited tokens (including spaced separators like "a - b" or "a . b").
      const tightLine = line.replace(INTRA_WORD_PUNCT_SPACES, '$1');
      let foundOnLine = false;
      for (const chunk of tightLine.split(/\s+/)) {
        if (!/[a-z]/i.test(chunk) || /^[a-z0-9]+$/i.test(chunk)) continue;
        const collapsed = chunk.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!collapsed) continue;
        const hit = lookupBlockedInToken(collapsed, blocked, lengths, cache, true);
        if (hit) {
          addFinding(mapLine(index + 1), hit.entry.label);
          foundOnLine = true;
          break;
        }
      }
      if (foundOnLine) continue;
      // 2) Catch space-separated short fragments or spaced-out letters (e.g. "z y x w v u t s" or "zyx-wvu ts").
      const punctStripped = tightLine.replace(/[^a-z0-9\s]/gi, '');
      for (const match of punctStripped.matchAll(SHORT_TOKEN_RUN)) {
        const collapsed = match[1].toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!collapsed) continue;
        const hit = lookupBlockedInToken(collapsed, blocked, lengths, cache, true);
        if (hit) {
          addFinding(mapLine(index + 1), hit.entry.label);
          break;
        }
      }
    }
  }
}

// Returns findings as { file, line, rule }. It never echoes the matched text.
export function scanText(text, file = '', options = {}) {
  const blocked = options.blocked || BLOCKED_TOKENS;
  const deferred = new Set(options.deferredWorkersSubdomains || DEFERRED_WORKERS_SUBDOMAINS);
  const extras = options.extraTokens || extraTokens();
  const lengths = [...new Set(blocked.map(entry => entry.length))];
  const cache = new Map();
  const findings = [];
  const seen = new Set();
  const addFinding = (line, rule) => {
    const key = `${line}\0${rule}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ file, line, rule });
  };

  const masked = maskDeferredWorkers(text, deferred);
  scanView(masked, { blocked, lengths, cache, addFinding, scanCollapsed: false, scanDirect: true });

  // Scan decoded attribute-preserving view so encoded identifiers inside HTML
  // attributes (e.g. entity-encoded mailto: hrefs, alt, or title, including
  // entity-escaped tags like &lt;span title="..."&gt;) are caught.
  const decodedRaw = maskDeferredWorkers(decodePreservingMarkup(masked), deferred);
  const decodedRawChanged = decodedRaw !== masked;
  const hasMarkup = masked.includes('<') || decodedRaw.includes('<');
  if (decodedRawChanged || hasMarkup) {
    scanView(decodedRaw, {
      blocked,
      lengths,
      cache,
      addFinding,
      scanCollapsed: hasMarkup,
      scanDirect: decodedRawChanged
    });
  }

  // Scan stripped visible-text view (with markup-internal newlines removed and
  // mapped back to true source lines) so tag/comment-split tokens are caught.
  const visible = normalizeVisibleWithLineMap(masked);
  const normalized = maskDeferredWorkers(visible.text, deferred);
  const visibleDistinct = normalized !== decodedRaw && normalized !== masked;
  scanView(normalized, {
    blocked,
    lengths,
    cache,
    addFinding,
    scanCollapsed: true,
    scanDirect: visibleDistinct || (normalized !== masked && !decodedRawChanged),
    lineNumbers: visible.lineNumbers
  });

  if (extras.length) {
    const extraViews = [
      { text: masked, lineNumbers: null },
      ...(decodedRawChanged ? [{ text: decodedRaw, lineNumbers: null }] : []),
      ...(visibleDistinct ? [{ text: normalized, lineNumbers: visible.lineNumbers }] : [])
    ];
    for (const view of extraViews) {
      view.text.split('\n').forEach((content, index) => {
        const collapsed = content.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (extras.some(extra => collapsed.includes(extra))) {
          const line = view.lineNumbers ? (view.lineNumbers[index] ?? index + 1) : index + 1;
          addFinding(line, 'extra private token');
        }
      });
    }
  }

  findings.sort((a, b) => a.line - b.line);
  return findings;
}

// Redacts privacy-guard matches in externally sourced text (such as live public
// GitHub issues/comments copied into studio/data/boards.json) so third-party
// input cannot break unrelated builds while still guaranteeing zero findings.
export function redactText(text, options = {}) {
  if (typeof text !== 'string' || !text) return text;
  if (scanText(text, '', options).length === 0) return text;

  const blocked = options.blocked || BLOCKED_TOKENS;
  const deferred = new Set(options.deferredWorkersSubdomains || DEFERRED_WORKERS_SUBDOMAINS);
  const extras = options.extraTokens || extraTokens();
  const lengths = [...new Set(blocked.map(entry => entry.length))];
  const cache = new Map();

  let result = text;

  // Redact encoded or raw identifiers inside HTML attribute values first so
  // surrounding markup and visible anchor text stay intact.
  if (result.includes('<') && result.includes('=')) {
    result = result.replace(HTML_OPEN_TAG_WITH_ATTRS, tag => tag.replace(
      HTML_ATTR_VALUE,
      (match, prefix, dquote, squote, bare) => {
        const value = dquote ?? squote ?? bare ?? '';
        return value && scanText(value, '', options).length > 0 ? `${prefix}"[redacted]"` : match;
      }
    ));
  }

  result = result
    .replace(LINKEDIN_URL_REDACT, '[redacted]')
    .replace(LINKEDIN_PROFILE, '[redacted]')
    .replace(EMAIL_WITH_MAILTO, (match, mailtoPrefix, email, domain, offset, input) => {
      const emailOffset = offset + (mailtoPrefix ? mailtoPrefix.length : 0);
      return isAllowedEmail(email, domain, input, emailOffset) ? match : '[redacted]';
    });

  if (blocked.length || extras.length) {
    result = result.replace(/[a-z0-9]+/gi, (run, offset, input) => {
      if (deferred.size) {
        const after = input.slice(offset + run.length, offset + run.length + 12).toLowerCase();
        if (after.startsWith('.workers.dev') && deferred.has(digestToken(run.toLowerCase()))) return run;
      }
      const lower = run.toLowerCase();
      if (blocked.length && lookupBlockedInToken(lower, blocked, lengths, cache)) return '[redacted]';
      if (extras.length && extras.some(extra => lower.includes(extra))) return '[redacted]';
      return run;
    });
  }

  if (scanText(result, '', options).length === 0) return result;

  // Redact HTML tag/comment spans (including multiline tags/comments like
  // "zyx<span\n>wvuts</span>" or "zyx<!--\nsplit\n-->wvuts") that reassemble
  // a blocked identifier across markup boundaries.
  if (result.includes('<')) {
    result = result.replace(HTML_MARKUP_SPAN, span => (
      scanText(span, '', options).length > 0 ? '[redacted]' : span
    ));
    if (scanText(result, '', options).length === 0) return result;
  }

  // Fallback for obfuscated, entity-encoded, or punctuation-split matches.
  result = result.split('\n').map(line => {
    if (scanText(line, '', options).length === 0) return line;
    const tokenRedacted = line.replace(/\S+/g, piece => (
      scanText(piece, '', options).length > 0 ? '[redacted]' : piece
    ));
    return scanText(tokenRedacted, '', options).length === 0 ? tokenRedacted : '[redacted]';
  }).join('\n');

  return scanText(result, '', options).length === 0 ? result : '[redacted]';
}

function isScannable(path, buffer) {
  if (BINARY_EXTENSIONS.has(extname(path).toLowerCase())) return false;
  return !buffer.subarray(0, 8000).includes(0);
}

export async function scanFiles(rootDirectory, paths, options = {}) {
  const findings = [];
  for (const path of paths) {
    const normalized = path.split('\\').join('/');
    if (SKIPPED_FILES.has(normalized)) continue;
    let buffer;
    try { buffer = await readFile(join(rootDirectory, path)); } catch { continue; }
    if (!isScannable(path, buffer)) continue;
    findings.push(...scanText(buffer.toString('utf8'), normalized, options));
  }
  return findings;
}

async function listFiles(directory, base = directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(full, base));
    else if (entry.isFile()) files.push(relative(base, full));
  }
  return files;
}

export async function scanDirectory(directory, options = {}) {
  return scanFiles(directory, await listFiles(directory), options);
}

export async function scanTrackedFiles(directory = root, options = {}) {
  const { stdout } = await execFileAsync('git', ['-C', directory, 'ls-files', '-z'], { maxBuffer: 16 * 1024 * 1024 });
  return scanFiles(directory, stdout.split('\0').filter(Boolean), options);
}

export function formatFindings(findings) {
  const byFile = new Map();
  for (const finding of findings) {
    if (!byFile.has(finding.file)) byFile.set(finding.file, []);
    byFile.get(finding.file).push(`line ${finding.line}: ${finding.rule}`);
  }
  return [...byFile].map(([file, items]) => `  ${file} — ${[...new Set(items)].join('; ')}`).join('\n');
}

export async function assertDirectoryIsPrivate(directory, options = {}) {
  const findings = await scanDirectory(directory, options);
  if (findings.length) {
    throw new Error(`Privacy guard: ${findings.length} identifier(s) found in ${directory}. The matched text is not printed; see AGENTS.md "Anonymity" rule.\n${formatFindings(findings)}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const tracked = args.includes('--tracked');
  const directories = args.filter(arg => !arg.startsWith('--'));
  const findings = tracked
    ? await scanTrackedFiles()
    : (await Promise.all((directories.length ? directories : [join(root, '_site')]).map(directory => scanDirectory(directory)))).flat();
  if (findings.length) {
    console.error(`Privacy guard: ${findings.length} finding(s)\n${formatFindings(findings)}`);
    process.exitCode = 1;
  } else {
    console.log('Privacy guard: clean');
  }
}
