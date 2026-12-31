import { INFERENCE_CHAT_ENDPOINT } from '../deployment.js';
import { askPerson, boundedHistory, MAX_USER_CHARS } from './pune/talk.js';
import { mountSfFogdex } from './sf-fogdex-ui.js';
import { gameMilestone } from '../assets/game-bridge.js';
import {
  advanceSfStory, createSfStory, getSfClock, getSfFriendship, getSfLocalStop, getSfQuestStep, getSfRumors,
  getSfStoryXp, isSfQuestComplete, SF_CLUES, SF_INTRO, SF_LOCALS, SF_QUESTS, SF_STORY_KEY
} from './sf-story.js';

export function attachSfStory({ focusTarget, onOpen, getConditions }) {
  const launcher = document.getElementById('btn-sf-story');
  const panel = document.getElementById('sf-story-panel');
  const heading = document.getElementById('sf-story-heading');
  const eyebrow = document.getElementById('sf-story-eyebrow');
  const body = document.getElementById('sf-story-content');
  const notice = document.getElementById('sf-story-notice');
  const startTime = performance.now();
  let state = createSfStory();
  let available = false;
  let target = null;
  let outcome = null;
  let request = null;
  let returnFocus;
  let lastPhase;
  let viewingFogdex = false;
  let storage;
  try {
    storage = window.localStorage;
    state = createSfStory(JSON.parse(storage.getItem(SF_STORY_KEY)));
  } catch (error) {
    console.warn('Could not restore the SF story', error);
    notice.textContent = 'Could not load saved story progress. Starting a new log.';
  }

  const clock = () => getSfClock((performance.now() - startTime) / 1000);
  const isOpen = () => !panel.hidden;
  const introDone = () => isSfQuestComplete(state, SF_INTRO);
  const text = (tag, value, className) => {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  };
  const button = (label, run, primary = false) => {
    const node = text('button', label, primary ? 'util-btn sf-story-primary' : 'util-btn');
    node.type = 'button';
    node.addEventListener('click', run);
    return node;
  };
  const section = (parent, title, className) => {
    const group = document.createElement('section');
    if (className) group.className = className;
    group.append(text('h3', title));
    parent.append(group);
    return group;
  };
  const routine = (tag, local, status) => {
    const node = text(tag, '', 'sf-story-meta');
    node.dataset.routine = local;
    node.dataset.friendship = status;
    return node;
  };
  function refreshRoutine(now) {
    lastPhase = now.index;
    if (!isOpen() || viewingFogdex) return;
    if (!target) eyebrow.textContent = `${now.phase} in San Francisco · ${getSfStoryXp(state)} XP`;
    for (const node of body.querySelectorAll('[data-routine]')) {
      node.textContent = `${getSfLocalStop(node.dataset.routine, now).activity} · ${node.dataset.friendship}`;
    }
  }
  const stepButton = step => button(SF_LOCALS[step.id] ? `Find ${SF_LOCALS[step.id].name}` : `Look at ${SF_CLUES[step.id].title.toLowerCase()}`,
    () => lookAt(step.id), true);

  function save() {
    if (!storage) {
      notice.textContent = 'Storage is unavailable. Progress lasts only until you leave this page.';
      return;
    }
    try {
      storage.setItem(SF_STORY_KEY, JSON.stringify(state));
      notice.textContent = '';
    } catch (error) {
      console.warn('Could not save the SF story', error);
      notice.textContent = 'Could not save progress. You can keep playing on this page.';
    }
  }

  function canOpen(id) {
    if (Object.hasOwn(SF_LOCALS, id)) return id === 'lark' || introDone();
    return getSfQuestStep(state)?.id === id ||
      Object.entries(state.progress).some(([key, i]) => SF_QUESTS[key].steps.slice(0, i).some(s => s.type === 'inspect' && s.id === id));
  }

  // `view` tells the game whether the story log or the Fogdex opened the shared panel.
  function open(view = 'story') {
    if (!isOpen()) returnFocus = document.activeElement;
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    onOpen?.(view);
  }

  function log() {
    if (!available) return;
    open();
    leaveFogdex();
    target = null;
    outcome = null;
    render();
  }

  function lookAt(id) {
    if (!available || !canOpen(id)) return;
    open();
    leaveFogdex();
    target = id;
    outcome = null;
    const local = SF_LOCALS[id];
    const spot = local ? getSfLocalStop(id, clock()) : SF_CLUES[id];
    focusTarget({ ...spot, area: (local ?? spot).area });
    render();
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    leaveFogdex();
    request?.abort();
    request = null;
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    if (!restoreFocus) return;
    const previous = returnFocus;
    if (previous && previous !== document.body && !previous.closest('[hidden]') && previous.isConnected) previous.focus();
    else launcher.focus();
  }

  // Quest ids and step numbers only, for the insights funnel in app.js; never chat or free text.
  function announce(quest, completed) {
    try {
      window.dispatchEvent(new CustomEvent('fogsplit:story', {
        detail: { quest: quest ?? null, step: state.progress[quest] ?? null, completed: completed ?? null }
      }));
    } catch { /* Story play never depends on listeners. */ }
  }

  function act(action) {
    const stateBefore = state;
    const result = advanceSfStory(state, action);
    if (result.state !== state) {
      state = result.state;
      save();
      announce(['accept', 'track'].includes(action.type) ? action.id : stateBefore.tracked, result.completed);
    }
    if (action.type === 'accept') return log();
    outcome = result.completed
      ? { advanced: true, completed: result.completed, summary: `${SF_QUESTS[result.completed].title} completed`, line: SF_QUESTS[result.completed].ending, reward: `+${SF_QUESTS[result.completed].xp} XP · ${SF_QUESTS[result.completed].reward}` }
      : { advanced: result.state !== stateBefore && ['greet', 'inspect'].includes(action.type), line: result.message ?? (action.type === 'greet' ? SF_LOCALS.lark.greeting : SF_CLUES[action.id]?.evidence) };
    render();
  }

  function renderLog() {
    heading.textContent = 'San Francisco story log';
    const step = getSfQuestStep(state);
    if (step) {
      const current = section(body, SF_QUESTS[state.tracked].title, 'sf-story-objective');
      current.append(text('p', step.objective), stepButton(step));
    } else {
      body.append(text('p', 'Follow a local’s rumour or go back to free roam.'));
    }
    body.append(button('Open Fogdex & city games', openFogdex));
    if (introDone()) {
      const locals = section(body, 'Around the city', 'sf-story-list');
      const rumours = getSfRumors(state);
      for (const local of Object.values(SF_LOCALS)) {
        const status = rumours.some(([, q]) => q.local === local.id) ? 'Rumour heard' : getSfFriendship(state, local.id);
        const item = button(`${local.name} · ${local.place}`, () => lookAt(local.id));
        item.append(routine('small', local.id, status));
        locals.append(item);
      }
    }
    const otherActive = Object.keys(state.progress).filter(id => id !== state.tracked && !isSfQuestComplete(state, id));
    if (otherActive.length) {
      const active = section(body, 'Other accepted quests', 'sf-story-list');
      for (const id of otherActive) active.append(button(`Track ${SF_QUESTS[id].title}`, () => act({ type: 'track', id })));
    }
    const notes = Object.entries(SF_CLUES).filter(([id]) =>
      Object.entries(state.progress).some(([key, i]) => SF_QUESTS[key].steps.slice(0, i).some(s => s.type === 'inspect' && s.id === id)));
    if (notes.length) {
      const evidence = section(body, 'Evidence collected');
      for (const [, clue] of notes) {
        const details = document.createElement('details');
        details.append(text('summary', clue.title), text('p', clue.evidence));
        evidence.append(details);
      }
    }
    const completed = Object.keys(state.progress).filter(id => isSfQuestComplete(state, id));
    if (completed.length) {
      const rewards = section(body, 'Keepsakes');
      const list = document.createElement('ul');
      for (const id of completed) list.append(text('li', `${SF_QUESTS[id].reward} · ${SF_QUESTS[id].xp} XP`));
      rewards.append(list);
    }
  }

  function renderPlace() {
    const clue = SF_CLUES[target];
    heading.textContent = clue.title;
    eyebrow.textContent = clue.place;
    const step = getSfQuestStep(state);
    if (step?.id === target) {
      body.append(text('p', step.objective), button('Inspect clue', () => act({ type: 'inspect', id: target }), true));
    } else {
      body.append(text('p', clue.evidence));
      if (step) body.append(stepButton(step));
    }
  }

  function renderLocal() {
    const local = SF_LOCALS[target];
    heading.textContent = `${local.name} · ${local.role}`;
    eyebrow.textContent = `${local.place} · Fictional AI local`;
    body.append(routine('p', target, getSfFriendship(state, target)));
    const step = getSfQuestStep(state);
    if (step?.id === target) {
      if (step.answers) {
        const choices = section(body, step.question, 'sf-story-list');
        step.answers.forEach((label, answer) => choices.append(button(label, () => act({ type: step.type, id: target, answer }))));
      } else {
        body.append(button(step.type === 'greet' ? 'Ask about the missing fog' : 'Share your findings',
          () => act({ type: step.type, id: target }), true));
      }
    } else if (local.id === 'lark' && !introDone() && step && !outcome?.advanced) {
      body.append(stepButton(step));
    } else if (!state.met.includes(target)) {
      body.append(text('p', local.greeting), button('Listen for a rumour', () => act({ type: 'listen', id: target }), true));
    }
    const rumour = getSfRumors(state).find(([, q]) => q.local === target);
    if (rumour) {
      const [id, quest] = rumour;
      const rumorCard = section(body, quest.title);
      rumorCard.append(text('p', quest.rumor), button('Accept side quest', () => act({ type: 'accept', id }), true));
    }
    const localQuest = Object.entries(SF_QUESTS).find(([id, q]) => q.local === target && getSfQuestStep(state, id));
    if (localQuest && localQuest[0] !== state.tracked) {
      body.append(button(`Track ${localQuest[1].title}`, () => act({ type: 'track', id: localQuest[0] })));
    }
    addChat(local);
  }

  function addChat(local) {
    const details = document.createElement('details');
    const form = document.createElement('form');
    const reply = text('p', '', 'sf-chat-reply');
    const status = text('p', '', 'sf-story-meta');
    status.setAttribute('role', 'status');
    const input = document.createElement('input');
    input.type = 'text';
    input.required = true;
    input.maxLength = MAX_USER_CHARS;
    input.setAttribute('aria-label', `Message for ${local.name}`);
    input.placeholder = 'Ask about the neighborhood';
    const send = text('button', 'Send', 'util-btn');
    send.type = 'submit';
    form.append(input, send);
    details.className = 'sf-story-chat';
    details.append(text('summary', 'Optional live AI chat'), text('p', 'Sending shares this message with the game’s AI service. Chat does not change quests or friendship.'), form, reply, status);
    let history = [];
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const message = input.value.trim();
      if (!message || request) return;
      gameMilestone('fogsplit', 'sf-local-chat');
      const controller = new AbortController();
      request = controller;
      send.disabled = true;
      status.textContent = 'Waiting for a reply…';
      reply.textContent = '';
      try {
        const result = await askPerson({
          endpoint: INFERENCE_CHAT_ENDPOINT, person: local, history, text: message, signal: controller.signal,
          place: local.place, setting: 'San Francisco',
          onDelta: value => { if (!controller.signal.aborted) reply.textContent = value; }
        });
        if (controller.signal.aborted) return;
        reply.textContent = result.text;
        status.textContent = result.source === 'ai' ? 'AI reply' : 'Live AI unavailable · scripted reply';
        if (result.source === 'ai') history = boundedHistory([...history, { role: 'user', content: message }, { role: 'assistant', content: result.text }]);
        input.value = '';
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.warn('SF local chat failed', error);
          status.textContent = 'Chat failed. Story actions still work.';
        }
      } finally {
        if (request === controller) request = null;
        send.disabled = false;
      }
    });
    body.append(details);
  }

  function render() {
    request?.abort();
    request = null;
    launcher.textContent = state.progress[SF_INTRO] === 0 ? 'SF Story · Meet Lark' : 'SF Story Log';
    body.replaceChildren();
    if (target) {
      if (outcome?.line) {
        const feedback = document.createElement('div');
        feedback.className = 'sf-story-feedback';
        if (outcome.summary) feedback.append(text('h3', outcome.summary));
        feedback.append(text('p', outcome.line));
        if (outcome.reward) feedback.append(text('strong', outcome.reward));
        body.append(feedback);
      }
      if (outcome?.advanced) {
        const step = getSfQuestStep(state);
        if (step) body.append(stepButton(step));
      }
      if (SF_LOCALS[target]) renderLocal();
      else if (!outcome?.advanced) renderPlace();
      body.append(button(outcome?.completed === SF_INTRO ? 'Meet more locals' : 'Back to story log', log));
    } else {
      renderLog();
    }
    refreshRoutine(clock());
    body.scrollTop = 0;
    heading.focus();
  }

  launcher.addEventListener('click', () => isOpen() ? close() : log());
  document.getElementById('btn-close-sf-story').addEventListener('click', () => close());
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    close();
  });

  const fogdex = mountSfFogdex({
    body, heading, eyebrow, read: () => ({ fogdex: state.fogdex, introDone: introDone() }),
    write: next => { state = { ...state, fogdex: next }; save(); },
    conditions: () => ({ phase: clock().phase, ...getConditions() }),
    focusTarget, button, text, leave: log
  });

  function leaveFogdex() {
    if (!viewingFogdex) return;
    viewingFogdex = false;
    fogdex.dispose();
    panel.classList.remove('sf-fogdex-panel');
  }

  function openFogdex() {
    if (!available) return;
    gameMilestone('fogsplit', 'fogdex-opened');
    open('fogdex');
    request?.abort();
    request = null;
    viewingFogdex = true;
    panel.classList.add('sf-fogdex-panel');
    fogdex.home();
  }

  return {
    isOpen,
    lookAt,
    close,
    openFogdex,
    getProgress: () => state,
    setAvailable(flag) {
      available = flag;
      launcher.hidden = !flag;
      launcher.textContent = state.progress[SF_INTRO] === 0 ? 'SF Story · Meet Lark' : 'SF Story Log';
      if (!flag) close({ restoreFocus: false });
    },
    getSceneStory() {
      const now = clock();
      if (now.index !== lastPhase) refreshRoutine(now);
      return { showLocals: introDone(), target: getSfQuestStep(state)?.id, clock: now };
    }
  };
}
