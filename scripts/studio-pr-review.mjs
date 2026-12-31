import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkReview as checkGate } from '../worker/review-gate.js';

const exec = promisify(execFile);

async function github(...args) {
  const { stdout } = await exec('gh', ['api', '--hostname', 'github.com', ...args],
    { timeout: 20000, maxBuffer: 4 * 1024 * 1024 });
  return JSON.parse(stdout);
}

export async function checkReview(number, head, reviewed, api = github) {
  return checkGate(number, head, reviewed, (endpoint, body) => {
    if (endpoint === 'graphql') {
      const variables = body.variables ? ['-F', `number=${body.variables.number}`] : [];
      return api('graphql', '-f', `query=${body.query}`, ...variables);
    }
    return api(`repos/Nishad94/Nishad94.github.io/${endpoint}`);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , number, head, reviewed] = process.argv;
  const result = await checkReview(Number(number), head, reviewed);
  console.log(JSON.stringify(result));
  if (!result.ready) process.exitCode = 2;
}
