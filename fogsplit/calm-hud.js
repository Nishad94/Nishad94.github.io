// Calm HUD: the dock keeps four everyday buttons; everything else lives in a "More" menu and a Ctrl/⌘+K command palette.
// Every original button keeps its id and handler (the menu only changes where it sits), so no game logic moves.
import { attachCreditsUi } from './pune/credits-ui.js';
import { CONTRAST_CONNECTORS } from './pune/connectors.js';

const creditsUi = attachCreditsUi();
const dock = document.querySelector('.hud-dock');
const moreBtn = document.getElementById('btn-more');
const moreMenu = document.getElementById('dock-more');
if (dock && moreBtn && moreMenu) {
  // Pune-only Sahyadri Gateway Flyover trigger inside "More" menu (cycles through the 3 Contrast Connectors).
  let gatewayBtn = document.getElementById('btn-gateway-flyover');
  if (!gatewayBtn) {
    gatewayBtn = document.createElement('button');
    gatewayBtn.type = 'button';
    gatewayBtn.id = 'btn-gateway-flyover';
    gatewayBtn.className = 'util-btn';
    gatewayBtn.textContent = '🌄 Gateway Flyover';
    gatewayBtn.title = 'Fly from Pune across a Sahyadri Ghat Gateway to the Western Ghats reservoirs';
    gatewayBtn.hidden = window.__FOGSPLIT__?.getState?.()?.mapId !== 'pune';
    gatewayBtn.addEventListener('click', () => window.__FOGSPLIT__?.flyGateway?.());
    const creditsBtn = document.getElementById('btn-credits');
    if (creditsBtn && creditsBtn.parentElement === moreMenu) moreMenu.insertBefore(gatewayBtn, creditsBtn);
    else moreMenu.appendChild(gatewayBtn);
  }

  const syncGatewayVisibility = () => {
    const isPune = window.__FOGSPLIT__?.getState?.()?.mapId === 'pune';
    gatewayBtn.hidden = !isPune;
  };
  const setOpen = open => {
    if (open) syncGatewayVisibility();
    moreMenu.hidden = !open;
    moreBtn.setAttribute('aria-expanded', String(open));
    if (open) moreMenu.querySelector('button:not([hidden])')?.focus();
  };
  moreBtn.addEventListener('click', () => setOpen(moreMenu.hidden));
  document.addEventListener('pointerdown', e => {
    if (!moreMenu.hidden && !moreMenu.contains(e.target) && e.target !== moreBtn) setOpen(false);
  });
  // Selecting a tool closes the menu; toggles (aria-pressed) stay reachable in the palette too.
  moreMenu.addEventListener('click', e => { if (e.target.closest('button')) setOpen(false); });

  const palette = document.createElement('div');
  palette.className = 'cmd-palette';
  palette.hidden = true;
  palette.innerHTML = `
    <div class="cmd-card" role="dialog" aria-modal="true" aria-label="Command palette">
      <input type="text" class="cmd-input" placeholder="Type a command… (map, camera, gateway, credits, sound, room, economy)" aria-label="Command" autocomplete="off" spellcheck="false">
      <ul class="cmd-list" role="listbox" aria-label="Commands"></ul>
      <p class="cmd-hint">↑↓ choose · Enter run · Esc close</p>
    </div>`;
  document.body.appendChild(palette);
  const input = palette.querySelector('.cmd-input');
  const list = palette.querySelector('.cmd-list');
  let items = [], shown = [], active = 0, returnFocusEl = null;

  const label = btn => (btn.textContent || btn.title || btn.id).trim().replace(/\s+/g, ' ');
  function collect() {
    syncGatewayVisibility();
    const out = [];
    for (const btn of dock.querySelectorAll('.util-btn[id]')) {
      if (btn.id === 'btn-more' || btn.id === 'btn-credits' || btn.id === 'btn-gateway-flyover' || btn.hidden) continue;
      out.push({ text: label(btn), hint: btn.title || '', run: () => btn.click() });
    }
    for (const [id, name] of [['sf', 'San Francisco'], ['pune', 'Pune'], ['nyc', 'Rainy NYC'], ['stadium', 'Stadium Arena']]) {
      out.push({ text: `Switch city: ${name}`, hint: 'Loads the city (Pune shows a progress bar)', run: () => window.__FOGSPLIT__?.loadMap?.(id) });
    }
    for (const conn of CONTRAST_CONNECTORS) {
      out.push({
        text: `🌄 Gateway Flyover: ${conn.name}`,
        hint: `Sahyadri Contrast Connector · ${conn.from.biome} → ${conn.to.biome}`,
        run: () => window.__FOGSPLIT__?.flyGateway?.(conn.id)
      });
    }
    out.push({ text: 'Explore Shaniwar Wada Interior (Peshwai & Maratha history)', hint: 'Swoop into Shaniwar Wada', run: () => window.__FOGSPLIT__?.enterInterior?.('shaniwar-wada') });
    out.push({ text: 'Explore Golden Gate Bridge Interior (1937 Observatory)', hint: 'Swoop into Golden Gate Bridge', run: () => window.__FOGSPLIT__?.enterInterior?.('golden-gate-bridge') });
    out.push({ text: 'Spot a nearby street oddity', hint: 'Glide camera to a live city oddity', run: () => document.getElementById('btn-spot-oddity')?.click() });
    out.push({ text: 'Open City Field Journal', hint: 'Optional discovery list', run: () => document.getElementById('btn-journal')?.click() });
    out.push({
      text: '📜 Data Credits & Licenses (Pune fidelity legend)',
      hint: 'OpenStreetMap, Copernicus Sentinel-2, AWS Terrarium, Measured / Derived / Artistic licences & attribution',
      keepCredits: true,
      run: () => creditsUi.open(moreBtn)
    });
    return out;
  }
  function render() {
    const q = input.value.trim().toLowerCase();
    shown = items.filter(i => !q || i.text.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q));
    if (q) {
      shown.sort((a, b) => Number(b.text.toLowerCase().includes(q)) - Number(a.text.toLowerCase().includes(q)));
    }
    active = Math.min(active, Math.max(0, shown.length - 1));
    list.textContent = '';
    shown.forEach((item, i) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      li.textContent = item.text;
      li.addEventListener('click', () => run(item));
      list.appendChild(li);
    });
  }
  function run(item) {
    close({ restoreFocus: false });
    if (creditsUi.isOpen() && !item.keepCredits) creditsUi.close({ restoreFocus: false });
    item.run();
  }
  function open() {
    returnFocusEl = document.activeElement;
    items = collect(); active = 0; input.value = ''; render();
    palette.hidden = false; input.focus();
  }
  function close({ restoreFocus = true } = {}) {
    if (palette.hidden) return;
    palette.hidden = true;
    const prev = returnFocusEl;
    returnFocusEl = null;
    if (!restoreFocus) return;
    if (prev && prev.isConnected && !prev.hidden && !prev.closest?.('[hidden]')) {
      prev.focus?.();
    } else if (creditsUi.isOpen()) {
      creditsUi.focus?.();
    }
  }
  input.addEventListener('input', () => { active = 0; render(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { active = Math.min(shown.length - 1, active + 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); render(); e.preventDefault(); }
    else if (e.key === 'Enter' && shown[active]) { run(shown[active]); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); e.preventDefault(); e.stopPropagation(); }
  });
  palette.addEventListener('pointerdown', e => { if (e.target === palette) { e.preventDefault(); close(); } });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette.hidden ? open() : close(); }
    else if (e.key === 'Escape' && !palette.hidden) { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Escape' && !moreMenu.hidden) setOpen(false);
  });
}
