const entry = document.getElementById('owner-entry');
const workspace = document.getElementById('studio-workspace');
const form = document.getElementById('owner-request');
const status = document.getElementById('owner-status');
const local = document.getElementById('owner-local');
const loopback = ['127.0.0.1', 'localhost'].includes(location.hostname);
local.search = location.search;

function destination(note) {
  if (/\b(releases?|pushes|history|commits?|snapshots?)\b/i.test(note)) return 'history';
  if (/\b(gpu|stream|render|vm)\b/i.test(note)) return 'sentinel';
  if (/\b(copilot|agent|chat|prompt)\b/i.test(note)) return 'agents';
  if (/\b(factory|nodes?|dag)\b/i.test(note)) return 'factory';
  if (/\b(plan|build|progress)\b/i.test(note)) return 'liveplan';
  if (/\b(monitor|sentinel|diagnostics|health|fps)\b/i.test(note)) return 'sentinel';
  return new URLSearchParams(location.search).get('tab') || 'agents';
}

async function openStudio(session, note = '') {
  const owner = session.authenticated === true && session.role === 'super_admin';
  if (owner) {
    const remaining = session.expiresAt - Date.now();
    if (!(remaining > 0)) throw new Error('Session expired.');
    setTimeout(() => location.reload(), remaining);
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  } else {
    document.body.classList.add('studio-guest');
    document.getElementById('owner-lock').hidden = true;
    document.getElementById('sentinel-top-btn').replaceWith(local);
    local.hidden = false;
    local.textContent = 'Owner Studio →';
  }
  const { startStudio } = await import('./app.js');
  const tab = destination(note);
  await startStudio({ owner, copilot: owner && session.copilot, tab,
    askCopilot: /\bcopilot\b/i.test(note), gpu: /\b(gpu|stream|render|vm)\b/i.test(note) });
  entry.hidden = true;
  workspace.hidden = false;
  if (owner && ['agents', 'sentinel', 'factory', 'history'].includes(tab)) {
    document.querySelector('.workspace-panel').scrollIntoView();
  }
}

async function checkSession(note) {
  const response = await fetch('/api/session', { cache: 'no-store' });
  if (response.status === 404 && !note) return openStudio({ authenticated: false });
  if (!response.ok) throw new Error('Local Studio server required.');
  const session = await response.json();
  if (session.authenticated) return openStudio(session, note);
  form.hidden = false;
  status.textContent = 'Owner session · 30 minutes';
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const note = document.getElementById('owner-intent').value.trim();
  const code = crypto.randomUUID().slice(0, 8).toUpperCase();
  form.hidden = true;
  const badge = document.createElement('code');
  badge.textContent = code;
  status.replaceChildren('Match ', badge, ' in the Studio terminal, then press Y and Enter. No code to type.');
  try {
    const response = await fetch('/api/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code })
    });
    if (!response.ok) throw new Error((await response.json()).error);
    await checkSession(note);
  } catch (error) {
    status.textContent = error.message;
    form.hidden = false;
  }
});

if (loopback) {
  checkSession().catch(() => {
    status.textContent = 'Start the Studio server in a terminal. A static preview cannot verify your identity.';
    local.hidden = false;
  });
} else {
  openStudio({ authenticated: false }).catch(() => {
    status.textContent = 'The public catalog is unavailable. Private data requires the local Studio.';
    local.hidden = false;
  });
}
