// Map loading overlay: overall bar + honest ETA text + per-phase bars. Renders whatever loader.js snapshots say; it never
// invents an ETA (indeterminate snapshots get a shimmer bar and "Estimating time left…").
import { describeSnapshot } from './loader.js';

const pct = f => `${Math.round(Math.max(0, Math.min(1, f)) * 100)}%`;

export function createLoadingOverlay({ title = 'Loading Pune', subtitle = '', onCancel, onRetry } = {}) {
  const root = document.createElement('div');
  root.className = 'pune-loading';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'false');
  root.setAttribute('aria-label', `${title} progress`);
  root.innerHTML = `
    <div class="pune-loading-card">
      <p class="pune-loading-kicker">Real-world map</p>
      <h2 class="pune-loading-title"></h2>
      <p class="pune-loading-sub"></p>
      <div class="pune-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Overall loading progress">
        <div class="pune-bar-fill"></div>
      </div>
      <div class="pune-loading-meta">
        <span class="pune-loading-pct">0%</span>
        <span class="pune-loading-eta" role="status" aria-live="polite">Estimating time left…</span>
      </div>
      <ul class="pune-phases"></ul>
      <div class="pune-loading-actions">
        <button type="button" class="pune-loading-cancel">Back to maps</button>
        <button type="button" class="pune-loading-retry" hidden>Retry</button>
      </div>
    </div>`;
  const q = sel => root.querySelector(sel);
  q('.pune-loading-title').textContent = title;
  q('.pune-loading-sub').textContent = subtitle;
  const bar = q('.pune-bar');
  const fill = q('.pune-bar-fill');
  const pctEl = q('.pune-loading-pct');
  const etaEl = q('.pune-loading-eta');
  const phasesEl = q('.pune-phases');
  const retryBtn = q('.pune-loading-retry');
  q('.pune-loading-cancel').addEventListener('click', () => onCancel?.());
  retryBtn.addEventListener('click', () => onRetry?.());
  let builtPhases = false;

  function buildPhases(snap) {
    // The idle/failed-before-manifest snapshot has no phases yet; clear any stale rows and wait for real manifest phases.
    if (!snap.phases.length) { phasesEl.textContent = ''; return; }
    phasesEl.textContent = '';
    for (const p of snap.phases) {
      const li = document.createElement('li');
      li.dataset.phase = p.id;
      li.innerHTML = '<span class="pune-phase-label"></span><span class="pune-phase-bar"><i></i></span><span class="pune-phase-state"></span>';
      li.querySelector('.pune-phase-label').textContent = p.label;
      phasesEl.appendChild(li);
    }
    builtPhases = true;
  }

  function update(snap) {
    if (!builtPhases) buildPhases(snap);
    const indeterminate = snap.mode === 'indeterminate' && snap.reason !== 'failed' && snap.fraction === 0;
    bar.classList.toggle('indeterminate', indeterminate);
    bar.classList.toggle('failed', Boolean(snap.failed));
    fill.style.width = indeterminate ? '' : pct(snap.fraction);
    bar.setAttribute('aria-valuenow', String(Math.round(snap.fraction * 100)));
    pctEl.textContent = indeterminate ? '…' : pct(snap.fraction);
    etaEl.textContent = describeSnapshot(snap);
    for (const p of snap.phases) {
      const li = phasesEl.querySelector(`[data-phase="${p.id}"]`);
      if (!li) continue;
      li.dataset.status = p.status;
      li.querySelector('i').style.width = p.indeterminate ? '' : pct(p.fraction);
      li.querySelector('.pune-phase-bar').classList.toggle('indeterminate', p.indeterminate);
      li.querySelector('.pune-phase-state').textContent = p.status === 'done' ? 'done' : p.status === 'active' ? (p.indeterminate ? '…' : pct(p.fraction)) : p.status === 'failed' ? 'failed' : 'queued';
    }
    retryBtn.hidden = !snap.failed;
  }

  return {
    el: root,
    show(host = document.body) {
      if (!root.isConnected) host.appendChild(root);
      root.hidden = false;
      document.body.classList.add('pune-loading-open');
    },
    hide() {
      root.hidden = true;
      document.body.classList.remove('pune-loading-open');
    },
    update,
    reset() {
      builtPhases = false;
      phasesEl.textContent = '';
      retryBtn.hidden = true;
    }
  };
}
