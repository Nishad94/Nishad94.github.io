import { publicHistory } from './timeline.js';

const repository = 'https://github.com/Nishad94/Nishad94.github.io';
let publicFeed = false;
const windows = [[30, '30 min'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [720, '12 hours'], [8640, '6 days']];
const HOUR_MS = 60 * 60000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const CADENCE_WINDOW_MINUTES = '10080';
const UNAVAILABLE = 'Unavailable';
const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const localTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const clock = ts => localTime.format(ts);
const stamp = ts => `${date.format(ts)} · ${clock(ts)}`;
const count = (n, noun) => `${n.toLocaleString()} ${noun}${n === 1 ? '' : 's'}`;

function formatDuration(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return null;
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) return remMinutes ? `${totalHours}h ${remMinutes}m` : `${totalHours}h`;
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours ? `${days}d ${remHours}h` : `${days}d`;
}

function unavailableCadence() {
  return {
    available: false,
    totalProd: 0,
    releases24h: null,
    releases7d: null,
    latestTs: null,
    latestIso: null,
    latestAgeMs: null,
    latestAgeLabel: UNAVAILABLE,
    freshness: UNAVAILABLE,
    medianIntervalMs: null,
    medianIntervalLabel: UNAVAILABLE
  };
}

export function summarizeReleaseCadence(events, nowMs = Date.now()) {
  if (!Array.isArray(events) || typeof nowMs !== 'number' || !Number.isFinite(nowMs)) {
    return unavailableCadence();
  }
  const timestamps = [];
  for (const event of events) {
    if (event && typeof event === 'object' && event.type === 'prod' &&
        typeof event.ts === 'number' && Number.isFinite(event.ts) &&
        event.ts > 0 && event.ts <= 8.64e15) {
      timestamps.push(event.ts);
    }
  }
  if (!timestamps.length) return unavailableCadence();
  timestamps.sort((a, b) => a - b);

  const cutoff24h = nowMs - DAY_MS;
  const cutoff7d = nowMs - WEEK_MS;
  let releases24h = 0;
  let releases7d = 0;
  for (const ts of timestamps) {
    if (ts >= cutoff7d) releases7d++;
    if (ts >= cutoff24h) releases24h++;
  }

  const latestTs = timestamps[timestamps.length - 1];
  const rawDelta = nowMs - latestTs;
  const latestAgeMs = Math.max(0, rawDelta);
  const latestAgeLabel = Math.floor(latestAgeMs / 1000) < 1 ? 'just now' : `${formatDuration(latestAgeMs)} ago`;
  const freshness = latestAgeMs <= 2 * HOUR_MS ? 'Fresh'
    : latestAgeMs <= DAY_MS ? 'Steady'
    : 'Quiet';

  let medianIntervalMs = null;
  let medianIntervalLabel = UNAVAILABLE;
  if (timestamps.length >= 2) {
    const intervals = [];
    for (let i = 1; i < timestamps.length; i++) {
      intervals.push(timestamps[i] - timestamps[i - 1]);
    }
    intervals.sort((a, b) => a - b);
    const mid = Math.floor(intervals.length / 2);
    medianIntervalMs = intervals.length % 2 === 1
      ? intervals[mid]
      : Math.round((intervals[mid - 1] + intervals[mid]) / 2);
    medianIntervalLabel = formatDuration(medianIntervalMs) ?? UNAVAILABLE;
  }

  return {
    available: true,
    totalProd: timestamps.length,
    releases24h,
    releases7d,
    latestTs,
    latestIso: new Date(latestTs).toISOString(),
    latestAgeMs,
    latestAgeLabel,
    freshness,
    medianIntervalMs,
    medianIntervalLabel
  };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(text, click) {
  const node = el('button', 'btn-ghost', text);
  node.type = 'button';
  node.addEventListener('click', click);
  return node;
}

function status() {
  const node = el('div', 'hist-status');
  node.setAttribute('role', 'status');
  return node;
}

function link(path, text) {
  const node = el('a', '', text);
  node.href = `${repository}/${path}`;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}

async function request(path, signal, body) {
  if (publicFeed) return publicHistory(path, signal);
  const response = await fetch(`/api/history${path}`, {
    cache: 'no-store', signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || `History unavailable (${response.status})`);
  return data;
}

function copilotPanel(enabled, selection, signal) {
  const panel = el('div', 'hist-ai');
  const result = status();
  const ask = button(`Summarize ${selection.start == null ? 'window' : '15 min'} with Copilot`, async () => {
    if (signal.aborted || !enabled) return;
    ask.disabled = true;
    result.classList.remove('hist-error');
    result.textContent = 'Waiting for GitHub Copilot…';
    try {
      const { summary } = await request('/summary', signal, selection);
      if (signal.aborted) return;
      if (!summary?.trim()) throw new Error('Empty summary');
      result.replaceChildren(el('strong', '', 'AI summary · GitHub Copilot'), el('div', '', summary));
    } catch (error) {
      if (signal.aborted) return;
      result.classList.add('hist-error');
      result.textContent = `Copilot: ${error.message}`;
      ask.disabled = false;
    }
  });
  ask.disabled = !enabled;
  panel.append(ask, el('span', '', enabled
    ? 'Sends commit subjects, plan notes and paths to GitHub Copilot. Usage applies.'
    : 'GitHub Copilot is unavailable. Recorded facts are still shown.'), result);
  return panel;
}

function paths(files) {
  const list = el('ul', 'hist-paths');
  for (const file of files) list.append(el('li', '', file));
  return list;
}

function commitDetails(sha, cache, signal) {
  const box = el('div', 'hist-commit');
  const message = status();
  const retry = button('Retry commit', load);
  box.append(message, retry);
  async function load() {
    retry.hidden = true;
    message.classList.remove('hist-error');
    message.textContent = `Reading commit ${sha}…`;
    try {
      if (!cache.has(sha)) cache.set(sha, request(`/commit?sha=${sha}`, signal));
      const commit = await cache.get(sha);
      if (signal.aborted) return;
      const { head, subject, files, additions, deletions, published } = commit;
      message.replaceChildren(el('strong', '', subject), el('code', '', head));
      box.append(el('span', '', `${count(files.length, 'file')} · +${additions} / −${deletions}`));
      if (published === true && /^[a-f0-9]{40}$/i.test(head) && head.toLowerCase().startsWith(sha)) {
        box.append(link(`commit/${head}`, 'View commit on GitHub ↗'));
      } else if (published === false) {
        box.append(el('span', '', 'Local · unpublished'));
      }
      if (files.length) box.append(paths(files));
    } catch (error) {
      if (signal.aborted) return;
      cache.delete(sha);
      message.classList.add('hist-error');
      message.textContent = `Commit: ${error.message}`;
      retry.hidden = false;
    }
  }
  load();
  return box;
}

function disclosure(className, expand) {
  const details = el('details', className);
  const label = el('summary');
  details.append(label);
  details.addEventListener('toggle', () => {
    if (details.open && details.childElementCount === 1) expand(details);
  });
  return label;
}

function eventRow(event, cache, signal) {
  const prod = event.type === 'prod';
  const sha = /^[a-f0-9]{7,40}$/i.test(event.head) ? event.head.toLowerCase() : '';
  const row = disclosure('hist-event', details => {
    const facts = el('div', 'hist-facts');
    facts.append(el('strong', '', event.note || (prod ? 'Production deployment' : 'Plan snapshot')));
    if (event.total != null && event.done != null) facts.append(el('span', '', `Tasks: ${event.done}/${event.total}`));
    if (event.planHash) facts.append(el('code', '', `Plan: ${event.planHash}`));
    if (prod && Number.isSafeInteger(event.runId) && event.runId > 0) {
      facts.append(link(`actions/runs/${event.runId}`, `View run #${event.runId} ↗`));
    }
    if (event.files?.length) facts.append(el('span', '', 'Recorded paths'), paths(event.files));
    if (sha) facts.append(commitDetails(sha, cache, signal));
    else facts.append(el('span', '', 'No commit recorded.'));
    details.append(facts);
  });
  row.append(el('time', '', clock(event.ts)),
    el('span', prod ? 'hist-prod' : '', prod ? 'PROD' : `Snap${event.seq == null ? '' : ` #${event.seq}`}`),
    el('span', 'hist-note', event.note || 'No note'), el('code', '', sha.slice(0, 8)));
  return row.parentElement;
}

function groupRow(group, selection, cache, signal, copilot) {
  const prod = group.events.filter(event => event.type === 'prod').length;
  const { start } = group;
  const label = disclosure('hist-group', details => {
    details.append(copilotPanel(copilot, { ...selection, start }, signal));
    for (const event of group.events) details.append(eventRow(event, cache, signal));
  });
  const range = `${date.format(start)} · ${clock(start).slice(0, 5)}–${clock(start + 900000).slice(0, 5)}`;
  const counts = el('span', 'hist-count', count(group.count, 'event'));
  if (prod) counts.append(el('span', 'hist-prod', `${prod} prod`));
  label.append(el('time', '', range), el('span', 'hist-note', group.summary), counts);
  return label.parentElement;
}

function cadenceCell(labelText, key, valueTag = 'strong') {
  const cell = el('div', 'hist-cadence-cell');
  const label = el('span', 'hist-cadence-label', labelText);
  const value = el(valueTag, 'hist-cadence-value', 'Checking…');
  value.dataset.cadence = key;
  const sub = el('span', 'hist-cadence-sub', '');
  cell.append(label, value, sub);
  return { cell, value, sub };
}

function createCadenceStrip() {
  const section = el('section', 'hist-cadence');
  section.setAttribute('aria-label', 'Shipping cadence and release freshness');
  section.setAttribute('aria-busy', 'true');
  const head = el('div', 'hist-cadence-head');
  const title = el('h3', 'hist-cadence-title', 'Shipping cadence · Prod');
  const badge = el('span', 'hist-freshness hist-freshness--unavailable', 'Checking…');
  badge.dataset.cadence = 'freshness';
  head.append(title, badge);

  const grid = el('div', 'hist-cadence-grid');
  const c24 = cadenceCell('Prod · 24h', '24h');
  const c7d = cadenceCell('Prod · 7d', '7d');
  const latest = cadenceCell('Latest prod', 'latest', 'time');
  const median = cadenceCell('Median interval', 'median');
  grid.append(c24.cell, c7d.cell, latest.cell, median.cell);
  section.append(head, grid);

  function setCell(target, text, subText, { unavailable = false, dateTime = null, titleText = '' } = {}) {
    target.value.textContent = text;
    target.value.classList.toggle('is-unavailable', unavailable);
    target.value.title = titleText;
    if (target.value.tagName === 'TIME') {
      if (dateTime) target.value.dateTime = dateTime;
      else target.value.removeAttribute('datetime');
    }
    target.sub.textContent = subText;
    target.sub.classList.toggle('is-unavailable', unavailable);
  }

  function render(summary, { error = false } = {}) {
    const tone = summary.freshness.toLowerCase();
    badge.className = `hist-freshness hist-freshness--${tone}`;
    badge.textContent = summary.freshness;

    const emptySub = error ? 'Release record unavailable' : 'No prod release records';
    if (!summary.available) {
      setCell(c24, UNAVAILABLE, emptySub, { unavailable: true });
      setCell(c7d, UNAVAILABLE, emptySub, { unavailable: true });
      setCell(latest, UNAVAILABLE, error ? 'Release record unavailable' : 'No prod timestamp', { unavailable: true });
      setCell(median, UNAVAILABLE, error ? 'Release record unavailable' : 'Needs ≥2 prod releases', { unavailable: true });
      return;
    }

    setCell(c24, summary.releases24h.toLocaleString(), count(summary.releases24h, 'release'));
    setCell(c7d, summary.releases7d.toLocaleString(), count(summary.releases7d, 'release'));
    setCell(latest, summary.latestAgeLabel, stamp(summary.latestTs), {
      dateTime: summary.latestIso,
      titleText: summary.latestIso
    });
    if (summary.medianIntervalMs == null) {
      setCell(median, UNAVAILABLE, 'Needs ≥2 prod releases', { unavailable: true });
    } else {
      setCell(median, summary.medianIntervalLabel, `Across ${count(summary.totalProd, 'prod release')}`);
    }
  }

  return { section, render };
}

export async function fetchOwnerProdEvents(fetchPage, signal) {
  const events = [];
  let before = null;
  let end = null;
  while (!signal?.aborted) {
    const params = new URLSearchParams({ minutes: CADENCE_WINDOW_MINUTES, scope: 'prod' });
    if (before != null) {
      params.set('before', String(before));
      params.set('end', String(end));
    }
    const data = await fetchPage(`?${params}`, signal);
    if (signal?.aborted) break;
    if (!data || typeof data !== 'object') throw new Error('Invalid history response');
    const pageWarning = typeof data.warning === 'string' ? data.warning.trim() : data.warning;
    if (pageWarning) {
      throw new Error(typeof pageWarning === 'string' ? pageWarning : 'Production history may be incomplete');
    }
    if (end == null) end = data.end;
    for (const group of data.groups || []) {
      for (const event of group.events || []) events.push(event);
    }
    const nextBefore = data.nextBefore;
    if (nextBefore == null) break;
    if (typeof nextBefore !== 'number' || !Number.isFinite(nextBefore) ||
        (before != null && nextBefore >= before)) {
      throw new Error('Invalid history pagination cursor');
    }
    before = nextBefore;
  }
  return { events, nowMs: end ?? Date.now() };
}

async function fetchProdEvents(isPublic, signal) {
  if (isPublic) {
    const response = await fetch(`./data/releases.json?check=${Date.now()}`, { cache: 'no-store', signal });
    if (!response.ok) throw new Error(`Releases unavailable (${response.status})`);
    const data = await response.json().catch(() => null);
    if (!data || !Array.isArray(data.releases)) throw new Error('Invalid release record');
    return { events: data.releases, nowMs: Date.now() };
  }
  return fetchOwnerProdEvents(request, signal);
}

export function mountHistory(container, { copilot = false, owner = false } = {}) {
  const isPublic = !owner;
  publicFeed = isPublic;
  const root = el('section', 'studio-history');
  const toolbar = el('div', 'hist-toolbar');
  const minutes = el('select');
  minutes.setAttribute('aria-label', 'History window');
  for (const [value, text] of windows) minutes.add(new Option(text, value));
  const params = new URLSearchParams(location.search);
  minutes.value = windows.some(([value]) => String(value) === params.get('minutes')) ? params.get('minutes') : '60';
  const scope = el('select');
  scope.setAttribute('aria-label', 'Event scope');
  scope.add(new Option('All events', 'all'));
  scope.add(new Option('Production only', 'prod'));
  if (params.get('scope') === 'prod') scope.value = 'prod';
  const refresh = button('Refresh', reset);
  refresh.setAttribute('aria-live', 'polite');
  const cadence = createCadenceStrip();
  const totals = status();
  const warning = el('div', 'hist-warning');
  const brief = el('div');
  const feed = el('div', 'hist-feed');
  const progress = status();
  const more = button('Load more', load);
  toolbar.append(el('h2', '', '20s snapshots & production history'), minutes, scope, refresh);
  root.append(toolbar, cadence.section, totals, warning, brief, feed, progress, more);
  container.replaceChildren(root);

  let controller, selection, before, busy, cache;
  function saveFilter() {
    const url = new URL(location.href);
    url.searchParams.set('tab', 'history');
    url.searchParams.set('minutes', minutes.value);
    url.searchParams.set('scope', scope.value);
    window.history.replaceState(null, '', url);
    reset();
  }
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting) && before != null) load();
  }, { rootMargin: '320px 0px' }) : null;

  async function loadCadence(signal) {
    cadence.section.setAttribute('aria-busy', 'true');
    try {
      const { events, nowMs } = await fetchProdEvents(isPublic, signal);
      if (signal.aborted) return;
      cadence.render(summarizeReleaseCadence(events, nowMs));
    } catch {
      if (signal.aborted) return;
      cadence.render(unavailableCadence(), { error: true });
    } finally {
      if (!signal.aborted) cadence.section.setAttribute('aria-busy', 'false');
    }
  }

  function reset() {
    controller?.abort();
    controller = new AbortController();
    selection = { minutes: Number(minutes.value), scope: scope.value };
    cache = new Map();
    before = null;
    busy = false;
    refresh.textContent = 'Refresh';
    refresh.classList.remove('hist-new');
    totals.textContent = 'Loading history…';
    warning.textContent = '';
    brief.replaceChildren();
    feed.inert = true;
    loadCadence(controller.signal);
    load();
  }

  async function load(click) {
    const { signal } = controller;
    if (busy || signal.aborted) return;
    busy = true;
    observer?.disconnect();
    const first = before == null;
    refresh.disabled = more.disabled = true;
    more.hidden = first;
    progress.classList.remove('hist-error');
    progress.textContent = first ? '' : 'Loading older events…';
    const params = new URLSearchParams({ minutes: selection.minutes, scope: selection.scope });
    if (!first) {
      params.set('before', before);
      params.set('end', selection.end);
    }
    try {
      const data = await request(`?${params}`, signal);
      if (signal.aborted) return;
      if (first) {
        selection.end = data.end;
        totals.textContent = `${count(data.eventCount, 'event')} · ${data.prodCount.toLocaleString()} production · 15 min groups · through ${stamp(data.end)} local time`;
        if (data.eventCount) brief.append(copilotPanel(copilot, selection, signal));
        feed.replaceChildren();
        feed.inert = false;
      }
      if (data.warning) warning.textContent = data.warning;
      const previous = feed.childElementCount;
      for (const group of data.groups) feed.append(groupRow(group, selection, cache, signal, copilot));
      if (click?.detail === 0) feed.children[previous]?.firstElementChild.focus();
      before = data.nextBefore;
      more.hidden = before == null;
      progress.textContent = !more.hidden ? '' : feed.childElementCount ? 'End of selected window' : 'No events in this window. Try a longer window or all events.';
      if (!more.hidden) observer?.observe(more);
    } catch (error) {
      if (signal.aborted) return;
      if (first) {
        totals.textContent = '';
        feed.replaceChildren();
      }
      progress.classList.add('hist-error');
      progress.textContent = `Could not load history: ${error.message}. ${first ? 'Refresh' : 'Select Load more'} to retry.`;
    } finally {
      if (!signal.aborted) busy = refresh.disabled = more.disabled = false;
    }
  }

  minutes.addEventListener('change', saveFilter);
  scope.addEventListener('change', saveFilter);
  reset();
  return {
    notify() {
      if (controller.signal.aborted) return;
      if (!busy && !feed.querySelector('details[open]') && feed.childElementCount <= 10 &&
          !brief.querySelector('.hist-status:not(:empty)') && !feed.contains(document.activeElement)) {
        reset();
        return;
      }
      if (!refresh.classList.contains('hist-new')) refresh.textContent = 'New snapshot · Refresh';
      refresh.classList.add('hist-new');
    },
    destroy() {
      controller.abort();
      observer?.disconnect();
      root.remove();
    }
  };
}
