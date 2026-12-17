import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

const files = (await readdir('tests')).filter(file => /^(fogsplit-|studio-|sev1-ai-worker|blog).*\.test\.mjs$/.test(file));
const workers = Math.max(1, Math.min(availableParallelism() - 1, files.length));
const checks = [
  ['tests/check-syntax.mjs'],
  ['--test', `--test-concurrency=${workers}`, ...files.map(file => join('tests', file))]
];
for (const args of checks) {
  const child = spawn(process.execPath, args, { stdio: 'inherit' });
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', code => { if (code !== 0) process.exitCode = 1; });
}
