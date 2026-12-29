// People mode + Talk panel UI for the Pune map. Self-contained DOM; world.js hands over the people controller and camera helpers.
import { INFERENCE_CHAT_ENDPOINT } from '../../deployment.js';
import { askPerson } from './talk.js';
import { LANDMARKS, worldOf } from './landmarks.js';
import { isHumanWalker } from './remote-players.js';
import { gameMilestone } from '../milestones.js';

export const BADGE = {
  agent: ['AI agent', 'Fictional character played by AI'],
  owner: ['Owner AI persona', 'AI persona built from public site facts, not the real person'],
  pet: ['Pet', 'Toffee, the site mascot']
};

export function openRoomChat({ doc = globalThis.document, force = false } = {}) {
  if (!doc) return false;
  const chat = doc.getElementById('party-chat');
  const toggle = doc.getElementById('party-toggle');
  const body = doc.getElementById('party-body');
  const input = doc.getElementById('party-input');
  const mpBtn = doc.getElementById('btn-multiplayer');
  const connected = Boolean(mpBtn?.classList?.contains?.('connected') || mpBtn?.className?.split?.(/\s+/).includes('connected'));
  if (chat && (force || connected || !chat.hidden)) {
    chat.hidden = false;
    if (toggle && toggle.getAttribute('aria-expanded') !== 'true') {
      toggle.click();
    } else if (body) {
      body.hidden = false;
    }
    input?.focus?.({ preventScroll: true });
    return true;
  }
  mpBtn?.click?.();
  return false;
}

function nearestPlace(w) {
  let best = null, bd = Infinity;
  for (const l of LANDMARKS) {
    if (l.model === 'bridge') continue;
    const p = worldOf(l);
    const d = Math.hypot(p.x - w.x, p.z - w.z);
    if (d < bd) { bd = d; best = l; }
  }
  return best && bd < 1.4 ? best.name : 'a Pune street';
}

export function attachPeopleUi({ people, endpoint = INFERENCE_CHAT_ENDPOINT, ask = askPerson, openChat = openRoomChat, doc = globalThis.document, win = globalThis.window }) {
  const button = doc.getElementById('btn-people');
  const histories = new Map();
  let activeAbort = null, current = null;

  const panel = doc.createElement('aside');
  panel.className = 'pune-talk';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Talk to a person');
  panel.innerHTML = `
    <header class="talk-head">
      <div class="talk-avatar" aria-hidden="true"></div>
      <div class="talk-who"><strong class="talk-name"></strong><span class="talk-role"></span><span class="talk-badge"></span></div>
      <button type="button" class="talk-close" aria-label="Close conversation">✕</button>
    </header>
    <ol class="talk-log" aria-live="polite"></ol>
    <div class="talk-quick" aria-label="Quick questions"></div>
    <form class="talk-form" autocomplete="off">
      <input class="talk-input" type="text" maxlength="280" placeholder="Say something…" aria-label="Message" />
      <button type="submit" class="talk-send">Send</button>
    </form>
    <p class="talk-foot">AI, Owner AI &amp; Pet locals are AI-played fictional characters. Players badged Human are real people in your room. <button type="button" class="talk-room">Open Room chat</button></p>`;
  doc.body.appendChild(panel);
  const $ = sel => panel.querySelector(sel);
  const log = $('.talk-log'), input = $('.talk-input'), form = $('.talk-form'), quick = $('.talk-quick');

  function bubble(role, text, extra = '') {
    const li = doc.createElement('li');
    li.className = `talk-msg talk-${role} ${extra}`.trim();
    li.textContent = text;
    log.appendChild(li);
    log.scrollTop = log.scrollHeight;
    return li;
  }

  const QUICK = p => p.kind === 'pet' ? ['Hello Toffee', 'Any incidents today?'] : ['Tell me about this place', 'What does your day look like?', 'Any local tip?'];

  async function send(text) {
    text = text.trim();
    if (!text || !current || isHumanWalker(current)) return;
    gameMilestone('fogsplit', 'locals-talk');
    const person = current.person;
    bubble('user', text);
    const hist = histories.get(person.id) || [];
    const pending = bubble('bot', '…', 'is-pending');
    activeAbort?.abort();
    const ctrl = activeAbort = new AbortController();
    input.disabled = true;
    try {
      const res = await ask({ endpoint, person, history: hist, text, signal: ctrl.signal, place: nearestPlace(current), onDelta: t => { pending.textContent = t; log.scrollTop = log.scrollHeight; } });
      pending.classList.remove('is-pending');
      pending.textContent = res.text;
      if (res.source === 'offline') pending.classList.add('is-offline');
      hist.push({ role: 'user', content: text }, { role: 'assistant', content: res.text });
      histories.set(person.id, hist.slice(-12));
    } catch (err) {
      if (err?.name !== 'AbortError') pending.textContent = 'Connection lost. Try again.';
      else pending.remove();
    } finally {
      if (activeAbort === ctrl) { activeAbort = null; input.disabled = false; if (!panel.hidden) input.focus({ preventScroll: true }); }
    }
  }

  function closeTalkPanel() {
    activeAbort?.abort();
    input?.blur?.();
    panel.hidden = true;
    current = null;
  }

  function open(w) {
    if (!w || isHumanWalker(w)) {
      closeTalkPanel();
      if (w) openChat({ doc, force: true, person: w.person });
      return;
    }
    current = w;
    const p = w.person;
    $('.talk-name').textContent = p.name;
    $('.talk-role').textContent = p.role;
    const [label, title] = BADGE[p.kind] || BADGE.agent;
    const badge = $('.talk-badge'); badge.textContent = label; badge.title = title; badge.dataset.kind = p.kind;
    $('.talk-avatar').textContent = p.kind === 'pet' ? '🐈' : p.name.replace(/^Dr\.\s*/, '')[0];
    log.replaceChildren();
    const hist = histories.get(p.id) || [];
    if (!hist.length) bubble('bot', p.greeting);
    else for (const t of hist) bubble(t.role === 'user' ? 'user' : 'bot', t.content);
    quick.replaceChildren(...QUICK(p).map(q => { const b = doc.createElement('button'); b.type = 'button'; b.textContent = q; b.addEventListener('click', () => send(q)); return b; }));
    panel.hidden = false;
    input.disabled = false;
    // Move focus to the field on desktop only; on phones it would pop the keyboard over the scene.
    if (!(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches)) input.focus({ preventScroll: true });
  }
  function close() {
    const hadCurrent = Boolean(current);
    closeTalkPanel();
    if (hadCurrent) people.select(null);
  }
  $('.talk-close').addEventListener('click', close);
  form.addEventListener('submit', e => { e.preventDefault(); const t = input.value; input.value = ''; send(t); });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  $('.talk-room').addEventListener('click', () => openChat({ doc, force: false }));

  function setMode(on) {
    people.setPeopleMode(on);
    if (button) { button.setAttribute('aria-pressed', String(on)); button.classList?.toggle?.('is-on', on); }
    if (!on) close();
    doc.body.classList?.toggle?.('people-mode', on);
  }
  const onButton = () => setMode(!people.peopleMode);
  button?.addEventListener('click', onButton);
  const onKey = e => {
    if (people.suspended || doc.body.classList?.contains?.('interior-active')) return;
    if (e.target?.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'p' || e.key === 'P') { e.preventDefault(); onButton(); }
  };
  win?.addEventListener?.('keydown', onKey);

  return {
    open, close, setMode,
    handleSelect(w) {
      if (w && isHumanWalker(w)) {
        closeTalkPanel();
        openChat({ doc, force: true, person: w.person });
        return;
      }
      if (w) open(w);
      else if (current) closeTalkPanel();
    },
    dispose() {
      button?.removeEventListener('click', onButton);
      win?.removeEventListener?.('keydown', onKey);
      setMode(false);
      panel.remove();
    }
  };
}
