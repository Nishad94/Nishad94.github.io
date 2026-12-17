import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { buildAgentSystemPrompt } from '../studio/agent-chat.js';

// No shell, CLI switches, file references, session IDs or tools supplied by the browser.
const options = [
  '--sandbox', '--available-tools=none', '--deny-tool=shell', '--deny-tool=read', '--deny-tool=write',
  '--disable-builtin-mcps', '--no-custom-instructions', '--no-ask-user', '--no-auto-update',
  '--sync-session=off', '--log-level=none', '--stream=on', '--output-format=json', '--no-color'
];

export async function runCopilot(input, signal, onDelta) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'studio-turn-'));
  try {
    const env = {
      COPILOT_HOME: path.join(cwd, 'profile'), COPILOT_CACHE_HOME: path.join(cwd, 'cache'),
      COPILOT_ALLOW_PROCESS_SPAWN: '0', COPILOT_PLUGIN_DIR_ONLY: 'true', COPILOT_AUTO_UPDATE: 'false',
      COPILOT_DISABLE_LOGIN_SHELL_ENV: '1', COPILOT_LLM_RESPONSE_MAX_BYTES: '1048576'
    };
    for (const name of ['PATH', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'SystemRoot',
      'TEMP', 'TMP', 'LANG', 'COPILOT_GITHUB_TOKEN', 'GH_TOKEN', 'GITHUB_TOKEN']) {
      if (process.env[name]) env[name] = process.env[name];
    }
    // Keep @file syntax out of the CLI prompt parser, including in prior replies.
    const file = path.join(cwd, 'turn.json');
    await writeFile(file, JSON.stringify(input).replaceAll('@', '\\u0040'), { mode: 0o600 });
    const text = await readFile(file, 'utf8');
    signal.throwIfAborted();
    const child = spawn('copilot', options, { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const exited = new Promise(resolve => {
      child.on('error', () => resolve(-1));
      child.once('close', resolve);
    });
    const stop = () => child.kill('SIGKILL');
    signal.addEventListener('abort', stop, { once: true });
    child.stdin.on('error', stop);
    child.stdin.end(`Answer the final Studio message in the specialist role. Text only, no tools or external actions.\n${text}`);
    let reply = '';
    let final = '';
    try {
      for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
        if (!line.trim()) continue;
        const { type, data } = JSON.parse(line);
        if (type === 'session.error' || type === 'tool.execution_start' || data?.toolRequests?.length) {
          throw new Error('Copilot could not complete a text-only turn.');
        }
        if (type === 'assistant.message_delta' && typeof data.deltaContent === 'string') {
          reply += data.deltaContent;
          if (reply.length > 32000) throw new Error('Response too long.');
          onDelta(data.deltaContent);
        }
        if (type === 'assistant.message' && typeof data.content === 'string') final = data.content;
      }
      const code = await exited;
      signal.throwIfAborted();
      if (code !== 0 || !final.trim() || final.length > 32000) throw new Error('Incomplete Copilot turn.');
      return final;
    } finally {
      signal.removeEventListener('abort', stop);
      if (child.exitCode === null) stop();
      await exited;
    }
  } finally {
    await rm(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}

export function createCopilotBridge(directory, run = runCopilot) {
  const file = path.join(directory, 'threads.json');
  let busy = false;

  async function history() {
    try {
      return JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
  }

  async function checkpoint(threads, signal) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temp = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, JSON.stringify(threads), { mode: 0o600, flag: 'wx', flush: true });
      signal.throwIfAborted();
      await rename(temp, file);
    } finally {
      await rm(temp, { force: true });
    }
  }

  return async function handle(req, res, { readJson, agents, ownerSignal }) {
    const respond = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    if (req.method === 'GET') {
      try {
        return respond(200, { threads: await history() });
      } catch {
        return respond(500, { error: 'Cannot open the private Copilot checkpoint.' });
      }
    }
    if (req.method !== 'POST') return respond(405, { error: 'Use GET or POST.' });
    if (busy) return respond(409, { error: 'Copilot is busy. Wait for the active turn to finish.' });
    busy = true;
    const closed = new AbortController();
    res.on('close', () => closed.abort());
    const signal = AbortSignal.any([ownerSignal, closed.signal, AbortSignal.timeout(120000)]);
    const emit = data => res.write(`data: ${JSON.stringify(data)}\n\n`);
    try {
      const body = await readJson(req, 32 * 1024);
      const agent = agents.find(a => a.id === body?.agentId);
      if (!agent || Object.hasOwn(Object.prototype, agent.id)) return respond(400, { error: 'Unknown Studio agent.' });
      const threads = await history();
      if (body.clear === true) {
        delete threads[agent.id];
        await checkpoint(threads, signal);
        return respond(200, { cleared: true });
      }
      const { prompt, context = '' } = body;
      if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000 ||
          typeof context !== 'string' || context.length > 2000) {
        return respond(400, { error: 'Enter up to 4,000 characters and a short Studio context.' });
      }
      const thread = threads[agent.id] || [];
      const user = { role: 'user', content: prompt.trim(), ts: Date.now() };
      const input = {
        specialist: buildAgentSystemPrompt(agent, { includeContext: false }),
        context, history: thread.slice(-8).map(({ role, content }) => ({ role, content: content.slice(0, 2400) })),
        message: user.content
      };
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform' });
      res.flushHeaders();
      const reply = await run(input, signal, delta => emit({ delta }));
      signal.throwIfAborted();
      threads[agent.id] = [...thread, user, {
        role: 'assistant', content: reply, provider: 'GitHub Copilot', ts: Date.now()
      }].slice(-20);
      await checkpoint(threads, signal);
      emit({ done: true, reply });
      res.end();
    } catch (error) {
      if (res.destroyed) return;
      if (!res.headersSent) {
        return respond(400, { error: error instanceof SyntaxError ? 'Invalid JSON or checkpoint.' : 'Cannot process Copilot request.' });
      }
      emit({ error: signal.aborted ? 'Copilot timed out or access expired.' :
        'Copilot did not complete or save this reply. Check CLI sign-in, sandbox support and local storage.' });
      res.end();
    } finally {
      busy = false;
    }
  };
}
