import {
  SF_FUNDS, SF_WALLET_KEY, earnSfFog, loadSfWallet, postSfWallet, settleSfGameReward
} from './sf-wallet.js';

const PHONE_KEY = 'fogsplit-breakwater-v1';
const DAY_MS = 240_000;
const formatter = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fog = cents => `${formatter.format(cents / 100)} FOG`;
export const el = (tag, text, style) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (style) node.className = style;
  return node;
};
export const button = (text, action) => {
  const control = el('button', text, 'util-btn');
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
};
export const card = (title, ...children) => {
  const node = el('article', undefined, 'sf-phone-card');
  node.append(el('h4', title), ...children);
  return node;
};
export const actions = (...controls) => {
  const node = el('div', undefined, 'sf-phone-actions');
  node.append(...controls);
  return node;
};

function storageError(error) {
  if (!['SecurityError', 'QuotaExceededError', 'SyntaxError'].includes(error.name)) throw error;
}

export function attachSfPhone({ getStory, onOpen, focusSpot, openStory }) {
  const launcher = document.querySelector('#btn-sf-phone');
  const counter = document.querySelector('#btn-sf-counter');
  const panel = document.querySelector('#sf-phone-panel');
  const heading = document.querySelector('#sf-phone-heading');
  const closeButton = document.querySelector('#btn-close-sf-phone');
  const nav = panel.querySelector('.sf-phone-apps');
  const content = panel.querySelector('.sf-phone-content');
  const notice = panel.querySelector('.sf-phone-status');
  let raw;
  let save;
  let badSave = false;
  try {
    raw = localStorage.getItem(PHONE_KEY);
    save = raw === null ? null : JSON.parse(raw);
    if (raw !== null && (!save || typeof save !== 'object' || typeof save.wallet !== 'string' ||
        !save.data || typeof save.data !== 'object' || Array.isArray(save.data))) {
      badSave = true;
      save = null;
    }
  } catch (error) {
    storageError(error);
    badSave = true;
  }
  let oldWallet;
  if (raw === null) {
    try { oldWallet = localStorage.getItem(SF_WALLET_KEY); }
    catch (error) { storageError(error); badSave = true; }
  }
  const { wallet, recovered } = loadSfWallet(save?.wallet ?? oldWallet);
  if (badSave || recovered) notice.textContent = 'Local save could not be read. A fresh phone session is open.';
  const data = recovered ? {} : { ...save?.data };
  let elapsed = Number.isSafeInteger(data.elapsed) && data.elapsed >= 0 ? data.elapsed : 0;
  let lastFrame;
  let lastUpdate;
  let available = false;
  let page = 'Wallet';
  const activities = [];
  let refresh = () => {};
  const day = () => Math.floor(elapsed / DAY_MS);
  const status = text => { notice.textContent = text; };
  function persist() {
    data.elapsed = Math.floor(elapsed);
    try { localStorage.setItem(PHONE_KEY, JSON.stringify({ wallet: JSON.stringify(wallet), data })); }
    catch (error) {
      storageError(error);
      status('Local storage is unavailable. Changes will last only until you leave.');
    }
  }
  function finish(result, message, { redraw = true } = {}) {
    if (!result.ok) { status(result.error); return false; }
    if (result.duplicate) { status('Already settled.'); return false; }
    status(message ?? `Receipt: ${fog(result.receipt.cashChange)}.`);
    persist();
    if (redraw) render();
    return true;
  }
  function go(name) {
    if (!Object.hasOwn(apps, name)) return;
    page = name;
    render();
    content.scrollTop = 0;
  }
  function close({ restoreFocus = true } = {}) {
    if (panel.hidden) return;
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    if (restoreFocus && !launcher.hidden) launcher.focus();
  }
  function open() {
    onOpen();
    counter.hidden = true;
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    render();
    heading.focus();
  }
  function jump(spot, next, title = 'Open nearby counter') {
    close();
    focusSpot(spot);
    counter.hidden = !next;
    counter.textContent = title;
    counter.onclick = next ? () => { next(); open(); } : null;
    if (next) counter.focus();
  }
  function runDaily(activity) {
    finish(earnSfFog(wallet, activity, day()), `${fog(SF_FUNDS[activity])} posted to Wallet.`);
  }
  function renderWallet() {
    return [
      card('Spendable balance', el('p', fog(wallet.balances.cash), 'sf-phone-money'),
        el('small', 'Closed-loop city credits. No real money, purchases or cash-out. This wallet stays on this device.')),
      card('Street work', el('p', 'Earn credits from story quests or a daily city shift.'),
        actions(button(`Courier shift +${fog(SF_FUNDS.courier)}`, () => runDaily('courier')),
          button('Dispatch challenge', () => go('Quests')))),
      card('City services', el('p', 'Muni fares are paid to the city.'),
        button(`Pay Muni fare (${fog(SF_FUNDS.muni)})`, () => finish(postSfWallet(wallet, `muni:${wallet.receipts.length}:${Object.keys(wallet.keys).length}`,
          [{ from: 'cash', to: 'sink', amount: SF_FUNDS.muni }]), 'Muni fare paid.'))),
      card('Receipts', ...wallet.receipts.slice(0, 12).map(item => el('p', `${item.key.replaceAll(':', ' / ')}  ·  ${fog(item.cashChange)}`)))
    ];
  }
  function renderQuests() {
    const story = getStory();
    const correct = day() % 3;
    return [card('Story log', el('p', story.tracked ?? 'Meet Lark to pick up a city story.'),
      el('small', `${story.completed.length} completed. Completed quests pay directly into Wallet.`),
      actions(button('Open SF Story', () => { close(); openStory(); }))),
    card('Dispatch challenge', el('p', 'Send the only available driver to the request with the least time left.'),
      actions(...['Ferry', 'Sutro', 'Marina'].map((place, i) => button(`${place} · ${i === correct ? 12 : i === (correct + 1) % 3 ? 24 : 43}s`, () => {
        if (i === correct) runDaily('dispatch');
        else status('That rider can wait. Look for the shortest remaining time.');
      }))))];
  }
  const apps = { Wallet: renderWallet, Quests: renderQuests };
  const order = ['Wallet', 'Market', 'Messages', 'Map', 'Quests', 'News', 'Shops', 'Garage'];
  function navButtons() {
    nav.replaceChildren(...order.filter(name => Object.hasOwn(apps, name)).map(name => button(name, () => go(name))));
  }
  function render() {
    const active = document.activeElement;
    const previous = content.contains(active) ? {
      tag: active.tagName, name: active.getAttribute('aria-label') ?? active.textContent,
      field: active.getAttribute('data-phone-field'), scroll: content.scrollTop
    } : null;
    const fields = new Map([...content.querySelectorAll('[data-phone-field]')].map(field =>
      [field.dataset.phoneField, { value: field.value, open: field.closest('details')?.open }]));
    for (const child of nav.children) {
      if (child.textContent === page) child.setAttribute('aria-current', 'page');
      else child.removeAttribute('aria-current');
    }
    refresh = () => {};
    content.replaceChildren(el('h3', page), ...apps[page]());
    for (const field of content.querySelectorAll('[data-phone-field]')) {
      const savedField = fields.get(field.dataset.phoneField);
      if (!savedField) continue;
      field.value = savedField.value;
      if (savedField.open) field.closest('details').open = true;
    }
    if (previous) {
      const match = [...content.querySelectorAll(previous.tag)].find(node =>
        previous.field ? node.dataset.phoneField === previous.field :
          (node.getAttribute('aria-label') ?? node.textContent) === previous.name);
      (match ?? content).focus({ preventScroll: true });
      content.scrollTop = previous.scroll;
    }
  }
  content.tabIndex = -1;
  launcher.addEventListener('click', () => {
    if (!panel.hidden) { close(); return; }
    open();
  });
  closeButton.addEventListener('click', () => close());
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
  });
  window.addEventListener('pagehide', () => { if (lastUpdate !== undefined) persist(); });
  window.addEventListener('fogsplit:reward', event => {
    if (available) finish(settleSfGameReward(wallet, event.detail, day()), undefined, { redraw: !panel.hidden });
  });
  navButtons();
  return {
    close,
    isOpen: () => !panel.hidden,
    setAvailable(flag) {
      available = flag;
      launcher.hidden = !flag;
      lastFrame = undefined;
      if (!flag) { close({ restoreFocus: false }); counter.hidden = true; }
    },
    register(create) {
      const extension = create({ wallet, data, day, getStory, persist, status, render, finish, go, jump,
        isOpen: () => !panel.hidden, isViewing: (...names) => !panel.hidden && names.includes(page),
        setRefresh: fn => { refresh = fn; } });
      Object.assign(apps, extension.apps);
      if (extension.tick) activities.push(extension.tick);
      navButtons();
    },
    tick(now) {
      if (!available || document.hidden) { lastFrame = undefined; return; }
      if (lastFrame !== undefined) elapsed += Math.max(0, Math.min(1000, now - lastFrame));
      lastFrame = now;
      if (lastUpdate !== undefined && now - lastUpdate < 1000) return;
      lastUpdate = now;
      for (const id of getStory().completed) {
        if (Object.hasOwn(wallet.keys, `earn:quest:${id}`)) continue;
        finish(earnSfFog(wallet, 'quest', id), `Story payout: ${fog(SF_FUNDS.quest)}.`, { redraw: !panel.hidden });
      }
      for (const tick of activities) tick();
      if (!panel.hidden) refresh();
    }
  };
}
