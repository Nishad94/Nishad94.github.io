import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);

export async function githubOwner(ownerId, signal) {
  if (!/^[1-9]\d+$/.test(ownerId)) return false;
  const { stdout } = await exec('gh', ['api', '--hostname', 'github.com', 'user', '--jq', '.id'], {
    timeout: 10000, windowsHide: true, signal
  });
  return stdout.trim() === ownerId;
}

async function approveInTerminal(code, signal) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await terminal.question(
      `Studio sign-in: does YOUR browser show ${code}? Approve for 30 min [y/N] `, { signal });
    return answer.trim().toLowerCase() === 'y';
  } finally {
    terminal.close();
  }
}

// One browser profile at a time. Approval is given by the local operator, never by an agent.
export function createOwnerGate({ port, ownerId, copilot, approve = approveInTerminal, verify = githubOwner }) {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const cookie = `studio_owner_${port}`;
  const lifetime = 30 * 60 * 1000;
  let pending = false;
  let session;

  function revoke() {
    if (!session) return;
    clearTimeout(session.timer);
    session.controller.abort();
    session = undefined;
  }

  return async function authorize(req, res, pathname, readJson) {
    const { host, origin, cookie: cookies = '' } = req.headers;
    const reply = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
      return null;
    };
    const write = req.method !== 'GET';
    if (!hosts.has(host) || ((write || origin) && origin !== `http://${host}`) ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
      return reply(403, { error: 'Use the local Studio origin.' });
    }
    if (write && req.method === 'POST' && req.headers['content-type']?.split(';')[0] !== 'application/json') {
      return reply(415, { error: 'Expected JSON.' });
    }
    if (session && Date.now() >= session.expiresAt) revoke();
    const active = session && session.host === host && cookies.split(/;\s*/).includes(`${cookie}=${session.id}`);
    if (pathname === '/api/session') {
      if (req.method === 'GET') {
        return reply(200, active
          ? { authenticated: true, role: 'super_admin', expiresAt: session.expiresAt, copilot }
          : { authenticated: false });
      }
      if (req.method === 'DELETE' && active) {
        revoke();
        res.setHeader('Set-Cookie', `${cookie}=; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=0`);
        return reply(200, { authenticated: false });
      }
      if (req.method !== 'POST') return reply(403, { error: 'Owner approval required.' });
      if (!/^[1-9]\d+$/.test(ownerId)) return reply(503, { error: 'Set STUDIO_OWNER_ID in the Studio terminal first.' });
      if (pending) return reply(409, { error: 'A sign-in is already pending in the Studio terminal.' });
      pending = true;
      const cancelled = new AbortController();
      res.once('close', () => cancelled.abort());
      const signal = AbortSignal.any([cancelled.signal, AbortSignal.timeout(90000)]);
      try {
        const { code } = await readJson(req, 256);
        if (typeof code !== 'string' || !/^[A-F0-9]{8}$/.test(code)) return reply(400, { error: 'Invalid request.' });
        if (!(await approve(code, signal)) || !(await verify(ownerId, signal))) {
          return reply(403, { error: 'Approval denied or active GitHub account is not the configured owner.' });
        }
        signal.throwIfAborted();
        revoke();
        session = {
          id: randomBytes(32).toString('hex'), host, expiresAt: Date.now() + lifetime,
          controller: new AbortController(), timer: setTimeout(revoke, lifetime).unref()
        };
        res.setHeader('Set-Cookie', `${cookie}=${session.id}; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=${lifetime / 1000}`);
        return reply(200, { authenticated: true });
      } catch {
        return reply(403, { error: 'Approval expired or GitHub CLI verification failed.' });
      } finally {
        pending = false;
      }
    }
    if (!active) return reply(401, { error: 'Sign in to the local owner workspace.' });
    return session.controller.signal;
  };
}
