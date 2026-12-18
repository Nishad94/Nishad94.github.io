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

// The owner chose to keep the Cloudflare account subdomain for now. Delete this
// entry after renaming the account subdomain so any remaining use fails.
export const DEFERRED_WORKERS_SUBDOMAINS = [
  '23d81df7cbe29e64dfc2eb9b2bf687e2bc3bf2c2a6a5a0725e3636279c6970fb'
];

const LINKEDIN_PROFILE = /(?:linkedin\.com\/(?:in|pub)\/|lnkd\.in\/)/gi;
const EMAIL = /[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
const PRIVATE_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'icloud.com',
  'me.com', 'proton.me', 'protonmail.com', 'microsoft.com'
]);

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

// Returns findings as { file, line, rule }. It never echoes the matched text.
export function scanText(text, file = '', options = {}) {
  const blocked = options.blocked || BLOCKED_TOKENS;
  const deferred = new Set(options.deferredWorkersSubdomains || DEFERRED_WORKERS_SUBDOMAINS);
  const extras = options.extraTokens || extraTokens();
  const findings = [];
  const masked = text.replace(/([a-z0-9-]+)\.workers\.dev/gi,
    (match, label) => deferred.has(digestToken(label)) ? 'deferred.workers.dev' : match);

  for (const match of masked.matchAll(LINKEDIN_PROFILE)) {
    findings.push({ file, line: lineOf(masked, match.index), rule: 'linkedin profile link' });
  }
  for (const match of masked.matchAll(EMAIL)) {
    const domain = match[1].toLowerCase();
    if (PRIVATE_EMAIL_DOMAINS.has(domain) || [...PRIVATE_EMAIL_DOMAINS].some(blockedDomain => domain.endsWith(`.${blockedDomain}`))) {
      findings.push({ file, line: lineOf(masked, match.index), rule: 'personal or corporate email address' });
    }
  }

  const lengths = [...new Set(blocked.map(entry => entry.length))];
  const cache = new Map();
  for (const run of masked.matchAll(/[a-z0-9]+/gi)) {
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
        if (entry) findings.push({ file, line: lineOf(masked, run.index + start), rule: entry.label });
      }
    }
  }
  if (extras.length) {
    masked.split('\n').forEach((content, index) => {
      const collapsed = content.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (extras.some(extra => collapsed.includes(extra))) findings.push({ file, line: index + 1, rule: 'extra private token' });
    });
  }
  return findings;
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
