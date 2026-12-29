const fromGrid = (gx, gy, name, area) => Object.freeze({
  x: (gx / 1024 - 0.5) * 14,
  z: (gy / 1024 - 0.5) * 14,
  name,
  area
});

// World-space points on the SF 48-unit street grid, near the Ferry Building,
// Transamerica Pyramid, Coit Tower and Nob Hill cable-car corridor.
export const SF_CYCLING_ROUTE = Object.freeze([
  fromGrid(816, 288, 'Ferry Building plaza', 'ferry'),
  fromGrid(672, 288, 'Financial District', 'coit'),
  fromGrid(672, 192, 'Coit Tower approach', 'coit'),
  fromGrid(528, 192, 'North Beach turn', 'coit'),
  fromGrid(528, 336, 'Nob Hill finish', 'ridge')
]);
export const SF_CYCLING_LIMIT_MS = 45_000;

const STEP_MS = 20;
const terrain = [
  { name: 'Flat waterfront streets', grade: 0 },
  { name: 'Telegraph Hill climb', grade: 0.85 },
  { name: 'Steep descent · slow before the turn', grade: -1, turnSpeed: 0.27 },
  { name: 'Rolling climb to Nob Hill', grade: 0.55 }
];
const legs = terrain.map((leg, i) => {
  const { x, z } = SF_CYCLING_ROUTE[i];
  const next = SF_CYCLING_ROUTE[i + 1];
  return { ...leg, length: Math.hypot(next.x - x, next.z - z) };
});

export function createSfCycling() {
  return { status: 'riding', elapsedMs: 0, checkpoint: 0, distance: 0, speed: 0 };
}

// Advance to an absolute time in the current attempt; inputs apply since the last call.
export function advanceSfCycling(state, elapsedMs, { pedal = false, brake = false } = {}) {
  const until = Math.min(SF_CYCLING_LIMIT_MS, elapsedMs);
  if (state.status !== 'riding' || !(until - state.elapsedMs >= STEP_MS)) return state;
  const next = { ...state };
  const dt = STEP_MS / 1000;
  while (next.elapsedMs + STEP_MS <= until) {
    const { length, grade, turnSpeed = Infinity } = legs[next.checkpoint];
    const acceleration = brake ? -0.8 : (pedal ? 0.55 : 0) - 0.18 - grade * 0.12;
    next.elapsedMs += STEP_MS;
    next.speed = Math.max(0, Math.min(0.33 - grade * 0.13, next.speed + acceleration * dt));
    next.distance = Math.min(length, next.distance + next.speed * dt);
    if (next.distance === length && next.speed <= turnSpeed) {
      next.checkpoint++;
      next.distance = 0;
      if (next.checkpoint === legs.length) {
        next.status = 'finished';
        return next;
      }
    }
  }
  if (next.elapsedMs === SF_CYCLING_LIMIT_MS) next.status = 'timed-out';
  return next;
}

export function renderSfCycling(container, { onFinish, onStart, button, text, focusTarget, followTarget }) {
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  const root = text('section', '', 'sf-story-objective');
  const instructions = text('p', 'Reach four checkpoints in 45 seconds. Hold ↑ or Pedal to ride; hold ↓ or Brake to slow. Ease off or brake before the steep turn.');
  const stats = text('p', '', 'sf-story-meta');
  const progress = text('progress', '');
  progress.max = legs.length;
  progress.setAttribute('aria-label', 'Cycling route progress');
  const status = text('p', '');
  status.setAttribute('role', 'status');
  const start = button('Start ride', startRide, true);
  const pedal = button('Hold to pedal', () => {});
  const brake = button('Hold to brake', () => {});
  const controls = text('div', '', 'sf-story-list');
  controls.append(pedal, brake);
  root.append(text('h3', 'SF Cycling · Hill Sprint'), instructions, stats, progress, status, start, controls);
  container.append(root);

  const listeners = new AbortController();
  const held = new Map();
  const captures = new Map();
  let state = null;
  let frame = null;
  let startedAt = 0;
  let lastFollow = 0;
  let disposed = false;

  function paint() {
    const checkpoint = state?.checkpoint ?? 0;
    const leg = legs[checkpoint];
    const riding = state?.status === 'riding';
    const left = (SF_CYCLING_LIMIT_MS - (state?.elapsedMs ?? 0)) / 1000;
    const line = `${checkpoint}/${legs.length} checkpoints · ${left.toFixed(1)} s left`
      + (riding ? ` · Pace ${Math.round(state.speed / 0.46 * 100)}%` : '');
    if (stats.textContent !== line) stats.textContent = line;
    progress.value = checkpoint + (state && leg ? state.distance / leg.length : 0);
    start.hidden = riding;
    controls.hidden = !riding;
    start.textContent = state ? 'Ride again' : 'Start ride';
    const message = !state ? `Start at ${SF_CYCLING_ROUTE[0].name}.`
      : state.status === 'finished' ? `Finished in ${(state.elapsedMs / 1000).toFixed(2)} s.`
      : state.status === 'timed-out' ? 'Time is up. Ride again to try a faster time.'
      : state.distance === leg.length ? 'Too fast for the turn. Release Pedal or hold Brake to clear it.'
      : `Next: ${SF_CYCLING_ROUTE[checkpoint + 1].name} · ${leg.name}`;
    if (status.textContent !== message) status.textContent = message;
  }

  function focusCheckpoint(index) {
    const { x, z, area } = SF_CYCLING_ROUTE[index];
    focusTarget({ x, z, area });
  }

  function stopFrame() {
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
  }

  function clearHeld() {
    held.clear();
    for (const [id, node] of captures) {
      if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
    }
    captures.clear();
  }

  function sync(now) {
    if (state?.status !== 'riding') return;
    if (!root.isConnected || root.closest('[hidden]')) {
      stopFrame();
      clearHeld();
      state = null;
      paint();
      return;
    }
    const before = state;
    const inputs = [...held.values()];
    const next = advanceSfCycling(state, now - startedAt, {
      pedal: inputs.includes('pedal'), brake: inputs.includes('brake')
    });
    if (next === before) return;
    const returnFocus = controls.contains(doc.activeElement);
    state = next;
    paint();
    for (let index = before.checkpoint + 1; index <= next.checkpoint && state === next; index++) {
      focusCheckpoint(index);
    }
    if (next.status === 'riding' && next.checkpoint === before.checkpoint &&
        next.distance > before.distance && next.elapsedMs - lastFollow >= 80) {
      lastFollow = next.elapsedMs;
      const a = SF_CYCLING_ROUTE[next.checkpoint];
      const b = SF_CYCLING_ROUTE[next.checkpoint + 1];
      const t = next.distance / legs[next.checkpoint].length;
      followTarget?.({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, area: 'ride' });
    }
    if (state !== next || next.status === 'riding') return;
    stopFrame();
    clearHeld();
    if (returnFocus) start.focus();
    if (next.status === 'finished') {
      onFinish({ score: next.elapsedMs, label: `${(next.elapsedMs / 1000).toFixed(2)} s` });
    }
  }

  function tick(now) {
    frame = null;
    sync(now);
    if (frame === null && !disposed && state?.status === 'riding') frame = win.requestAnimationFrame(tick);
  }

  function startRide() {
    if (disposed || state?.status === 'riding') return;
    try { onStart?.(); } catch { /* Optional hook; the ride always starts. */ }
    clearHeld();
    startedAt = win.performance.now();
    lastFollow = 0;
    state = createSfCycling();
    paint();
    pedal.focus();
    focusCheckpoint(0);
    if (!disposed) frame = win.requestAnimationFrame(tick);
  }

  function setHeld(id, action) {
    sync(win.performance.now());
    if (state?.status !== 'riding') return false;
    if (action) held.set(id, action);
    else held.delete(id);
    return true;
  }

  const listen = (node, type, handler) => node.addEventListener(type, handler, { signal: listeners.signal });
  for (const [node, action] of [[pedal, 'pedal'], [brake, 'brake']]) {
    node.style.touchAction = 'none';
    listen(node, 'pointerdown', event => {
      if (event.button !== 0 || !setHeld(`pointer:${event.pointerId}`, action)) return;
      node.setPointerCapture(event.pointerId);
      captures.set(event.pointerId, node);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      listen(node, type, event => {
        if (captures.get(event.pointerId) !== node) return;
        captures.delete(event.pointerId);
        setHeld(`pointer:${event.pointerId}`, null);
      });
    }
    listen(node, 'contextmenu', event => event.preventDefault());
  }

  function keyAction(event) {
    if (event.code === 'ArrowUp') return 'pedal';
    if (event.code === 'ArrowDown') return 'brake';
    if (event.code === 'Space' || event.code === 'Enter') return event.target === brake ? 'brake' : 'pedal';
    return null;
  }
  for (const type of ['keydown', 'keyup']) {
    listen(controls, type, event => {
      const action = keyAction(event);
      if (!action || (type === 'keydown' && (event.altKey || event.ctrlKey || event.metaKey))) return;
      event.preventDefault();
      event.stopPropagation();
      const id = `key:${event.code}`;
      if (!event.repeat) setHeld(id, type === 'keydown' ? action : null);
    });
  }

  function releaseInputs() {
    sync(win.performance.now());
    clearHeld();
  }
  listen(controls, 'focusout', event => {
    if (!controls.contains(event.relatedTarget)) releaseInputs();
  });
  listen(win, 'blur', releaseInputs);
  listen(doc, 'visibilitychange', () => { if (doc.hidden) releaseInputs(); });
  paint();

  return () => {
    if (disposed) return;
    disposed = true;
    listeners.abort();
    stopFrame();
    clearHeld();
    state = null;
    root.remove();
  };
}
