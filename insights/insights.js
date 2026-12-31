// Owner-only Insights dashboard. Renders nishad.insights-report.v1 aggregates
// with DOM APIs only (textContent), never innerHTML. No tracker is loaded here.
import * as deployment from '/deployment.js';
import { CTAS, GAMES, READ_DEPTHS, REPORT_SCHEMA, STORAGE_KEYS } from '/assets/insights-catalog.js';

// Namespace import: a cached older deployment.js without this export must not stop the page.
const INSIGHTS_ENDPOINT = typeof deployment.INSIGHTS_ENDPOINT === 'string' ? deployment.INSIGHTS_ENDPOINT : '';

const KEY_STORAGE = 'nishad_insights_key';
const OWNER_STORAGE = STORAGE_KEYS.owner;
const RANGES = [
  ['1d', 'Today'], ['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days'], ['all', 'All time']
];
const DEFAULT_RANGE = '7d';

const SOURCE_LABELS = {
  direct: 'Direct', search: 'Search', instagram: 'Instagram', x: 'X', threads: 'Threads',
  linkedin: 'LinkedIn', github: 'GitHub', reddit: 'Reddit', hn: 'Hacker News', facebook: 'Facebook',
  youtube: 'YouTube', other: 'Other sites'
};
const SECTION_LABELS = {
  home: 'Home', story: 'Story', lore: 'Lore', music: 'Music', work: 'Work', activity: 'Activity',
  shell: 'Terminal', blog: 'Blog index', article: 'Blog posts', game: 'Games', studio: 'Studio'
};
const DEVICE_LABELS = { phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' };
const OS_LABELS = {
  ios: 'iOS', ipados: 'iPadOS', android: 'Android', windows: 'Windows', macos: 'macOS',
  linux: 'Linux', chromeos: 'ChromeOS', other: 'Other OS'
};
const IN_APP_LABELS = {
  instagram: 'Instagram in-app', facebook: 'Facebook in-app', linkedin: 'LinkedIn in-app',
  other: 'Other in-app', none: 'Regular browser'
};
const END_LABELS = { complete: 'Completed', quit: 'Quit', fail: 'Failed', restart: 'Restarted' };
const BEFORE_FIRST_STEP = 'before first step';

const $ = id => document.getElementById(id);
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const label = (map, id) => (hasOwn(map, id) ? map[id] : id || 'unknown');

// ---------- storage ----------
let memoryKey = '';
// A key that could not be saved stays in memory and wins over whatever storage still holds.
function readKey() {
  if (memoryKey) return memoryKey;
  try { return sessionStorage.getItem(KEY_STORAGE) || ''; } catch { return ''; }
}
function writeKey(key) {
  memoryKey = key;
  try { sessionStorage.setItem(KEY_STORAGE, key); memoryKey = ''; } catch { /* in-memory for this page only */ }
}
function clearKey() {
  memoryKey = '';
  try { sessionStorage.removeItem(KEY_STORAGE); } catch { /* unavailable */ }
}
function ownerExcluded() {
  try { return localStorage.getItem(OWNER_STORAGE) === '1'; } catch { return false; }
}
function setOwnerExcluded(on) {
  try {
    if (on) localStorage.setItem(OWNER_STORAGE, '1');
    else localStorage.removeItem(OWNER_STORAGE);
    return true;
  } catch { return false; }
}

// ---------- formatting ----------
const intFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const pctFormat = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
let regionNames = null;
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { regionNames = null; }

const fmtInt = value => intFormat.format(value);
const fmtPct = rate => (typeof rate === 'number' && Number.isFinite(rate) ? pctFormat.format(rate) : '—');
const share = (part, whole) => (whole > 0 ? part / whole : null);
function fmtDuration(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '—';
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${fmtInt(hours)}h ${minutes}m`;
  return `${minutes}m ${total % 60}s`;
}
function countryName(code) {
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX') return 'Unknown';
  try { return `${regionNames?.of(code) || code} (${code})`; } catch { return code; }
}
const gameLabel = id => (hasOwn(GAMES, id) ? GAMES[id].label : id);
const stepLabel = step => step || BEFORE_FIRST_STEP;
const terminalLabel = command => (command === 'ai_prompt' ? 'free-text AI prompt' : command);

// ---------- validation ----------
const isCount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isRate = value => value === null || (isCount(value) && value <= 1);
// Windowed ratios (completions ÷ starts in the range) can exceed 1: a play started before the range may end in it.
const isRatio = value => value === null || isCount(value);
const isOptCount = value => value === null || isCount(value);
const isStr = value => typeof value === 'string';
const isOptStr = value => value === null || isStr(value);
const isObj = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const CHECKS = { n: isCount, r: isRate, 'r+': isRatio, 'n?': isOptCount, s: isStr, 's?': isOptStr };

function matches(value, shape) {
  return isObj(value) && Object.entries(shape).every(([key, type]) => CHECKS[type](value[key]));
}
function rowsMatch(value, shape, extra) {
  return Array.isArray(value) && value.every(row => matches(row, shape) && (!extra || extra(row)));
}
const validDepth = row => isObj(row.depth) && READ_DEPTHS.every(depth => isCount(row.depth[depth]));
function validGame(row) {
  return matches(row, {
    game: 's', starts: 'n', sessions: 'n', resumed: 'n', completions: 'n', completion_rate: 'r+',
    median_seconds: 'n?', avg_seconds: 'n?', played_sessions: 'n'
  }) &&
    rowsMatch(row.modes, { mode: 's', starts: 'n' }) &&
    rowsMatch(row.funnel, { step: 's', sessions: 'n' }) &&
    rowsMatch(row.features, { feature: 's', sessions: 'n' }) &&
    rowsMatch(row.quits, { last: 's', count: 'n' }) &&
    rowsMatch(row.ends, { reason: 's', count: 'n' });
}

export function validReport(data, range) {
  return isObj(data) && data.schema === REPORT_SCHEMA && data.range === range &&
    typeof data.visitors_are_daily === 'boolean' && isStr(data.generated_at) &&
    isOptStr(data.from) && isOptStr(data.to) && isStr(data.source) &&
    matches(data.totals, {
      visitors: 'n', visits: 'n', pageviews: 'n', engaged_seconds: 'n', bounces: 'n', bounce_rate: 'r',
      new_visitors: 'n', returning_visitors: 'n', identified_visitors: 'n', returning_rate: 'r'
    }) &&
    matches(data.all_time, { since: 's?', days: 'n', visits: 'n', pageviews: 'n', visitor_days: 'n' }) &&
    rowsMatch(data.daily, { day: 's', visitors: 'n', visits: 'n', pageviews: 'n' }) &&
    rowsMatch(data.pages, { page: 's', pageviews: 'n', visits: 'n', engaged_seconds: 'n' }) &&
    rowsMatch(data.sections, { section: 's', visits: 'n', views: 'n', engaged_seconds: 'n' }) &&
    rowsMatch(data.sources, { source: 's', visits: 'n' }) &&
    rowsMatch(data.referrers, { domain: 's', visits: 'n' }) &&
    rowsMatch(data.countries, { country: 's', visits: 'n' }) &&
    rowsMatch(data.devices, { device: 's', os: 's', visits: 'n' }) &&
    matches(data.phone_os, { ios: 'n', android: 'n', other: 'n' }) &&
    rowsMatch(data.in_app, { app: 's', visits: 'n' }) &&
    rowsMatch(data.ctas, { id: 's', clicks: 'n' }) &&
    rowsMatch(data.terminal, { command: 's', count: 'n' }) &&
    rowsMatch(data.blog, { page: 's', reads: 'n', readers: 'n', engaged_seconds: 'n' }, validDepth) &&
    rowsMatch(data.exits, { page: 's', section: 's', item: 's', last: 's', sessions: 'n' }) &&
    Array.isArray(data.games) && data.games.every(validGame);
}

// ---------- DOM helpers (text only) ----------
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}
const empty = message => el('p', { class: 'empty', text: message });
let panelSeq = 0;
function panel(title, { wide = false, id } = {}, ...body) {
  const headingId = `panel-${++panelSeq}`;
  return el('section', { class: wide ? 'panel wide' : 'panel', 'aria-labelledby': headingId, id },
    el('h2', { id: headingId, text: title }), ...body);
}
function subhead(text, level = 3) {
  return el(`h${level}`, { class: 'subhead', text });
}
function stat(name, value, note) {
  return el('div', { class: 'stat' },
    el('dt', { text: name }), el('dd', {}, el('span', { class: 'stat-value', text: value }), note ? el('span', { class: 'stat-note', text: note }) : null));
}
function stats(...items) {
  return el('dl', { class: 'stats' }, ...items);
}
function bar(fraction, tone) {
  const fill = el('span', { class: tone ? `bar-fill ${tone}` : 'bar-fill' });
  fill.style.width = `${Math.max(0, Math.min(1, fraction || 0)) * 100}%`;
  return el('span', { class: 'bar', 'aria-hidden': 'true' }, fill);
}
// A ranked list: label, value text and a proportional bar.
function barList(items, { emptyText, tone, label: listLabel } = {}) {
  if (!items.length) return empty(emptyText);
  const max = Math.max(...items.map(item => item.value), 0);
  return el('ol', { class: 'bars', 'aria-label': listLabel },
    items.map(item => el('li', { class: 'bar-row' },
      el('span', { class: 'bar-label', text: item.label }),
      el('span', { class: 'bar-value', text: item.text ?? fmtInt(item.value) }),
      bar(max > 0 ? item.value / max : 0, tone))));
}
function table(caption, headers, rows, { numeric = [] } = {}) {
  return el('div', { class: 'table-wrap', role: 'region', 'aria-label': caption, tabindex: '0' },
    el('table', {},
      el('caption', { class: 'sr-only', text: caption }),
      el('thead', {}, el('tr', {}, headers.map((header, index) =>
        el('th', { scope: 'col', class: numeric.includes(index) ? 'num' : null, text: header })))),
      el('tbody', {}, rows.map(row => el('tr', {}, row.map((cell, index) =>
        index === 0 ? el('th', { scope: 'row', text: cell }) : el('td', { class: numeric.includes(index) ? 'num' : null, text: cell })))))));
}
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

// ---------- panels ----------
function trafficPanel(report) {
  const { totals, all_time: allTime, daily } = report;
  const daysOnly = report.visitors_are_daily;
  const visitorsName = daysOnly ? 'Visitor-days' : 'Visitors';
  const body = [];
  if (totals.visits === 0 && totals.pageviews === 0) body.push(empty('No visits recorded in this range yet.'));
  body.push(stats(
    stat(visitorsName, fmtInt(totals.visitors), daysOnly ? 'unique per day, summed' : `${fmtInt(totals.new_visitors)} new`),
    stat('Visits', fmtInt(totals.visits), daysOnly ? 'per UTC day, summed' : null),
    stat('Pageviews', fmtInt(totals.pageviews)),
    stat('Returning', fmtPct(totals.returning_rate), `${fmtInt(totals.returning_visitors)} of ${fmtInt(totals.identified_visitors)} identified`),
    stat('Bounce rate', fmtPct(totals.bounce_rate), `${fmtInt(totals.bounces)} bounces`),
    stat('Engaged time', fmtDuration(totals.engaged_seconds), totals.visits > 0 ? `${fmtDuration(totals.engaged_seconds / totals.visits)} per visit` : null)
  ));

  body.push(subhead('Daily trend'));
  if (!daily.length) {
    body.push(empty('No daily data in this range yet.'));
  } else {
    const max = Math.max(...daily.map(day => day.visits), 0);
    const peak = daily.reduce((best, day) => (day.visits > best.visits ? day : best), daily[0]);
    const chart = el('div', {
      class: 'trend', role: 'img',
      'aria-label': `Daily visits over ${daily.length} day${daily.length === 1 ? '' : 's'}; peak ${fmtInt(peak.visits)} on ${peak.day}.`
    }, daily.map(day => {
      const column = el('span', { class: 'trend-bar', title: `${day.day}: ${fmtInt(day.visits)} visits` });
      column.style.height = `${max > 0 ? Math.max(2, (day.visits / max) * 100) : 2}%`;
      return column;
    }));
    const axis = el('p', { class: 'trend-axis muted' }, el('span', { text: daily[0].day }), el('span', { text: daily[daily.length - 1].day }));
    body.push(chart, axis, el('details', { class: 'fallback' },
      el('summary', { text: 'Daily table' }),
      table('Daily traffic', ['Day', visitorsName, 'Visits', 'Pageviews'],
        daily.map(day => [day.day, fmtInt(day.visitors), fmtInt(day.visits), fmtInt(day.pageviews)]), { numeric: [1, 2, 3] })));
  }

  body.push(subhead('All time'));
  if (!allTime.days && !allTime.visits) {
    body.push(empty('No all-time rollups yet.'));
  } else {
    body.push(stats(
      stat('Since', allTime.since || '—', `${fmtInt(allTime.days)} days of rollups`),
      stat('Visits', fmtInt(allTime.visits), 'per UTC day, summed'),
      stat('Pageviews', fmtInt(allTime.pageviews)),
      stat('Visitor-days', fmtInt(allTime.visitor_days))
    ));
  }
  return panel('Traction', { wide: true, id: 'traction' }, ...body);
}

function sourcesPanel(report) {
  const total = sum(report.sources, 'visits');
  return panel('Sources', { id: 'sources' },
    barList(report.sources.map(row => ({
      label: label(SOURCE_LABELS, row.source), value: row.visits,
      text: `${fmtInt(row.visits)} · ${fmtPct(share(row.visits, total))}`
    })), { emptyText: 'No source data yet.', label: 'Visits by source' }),
    subhead('Top referrer domains'),
    barList(report.referrers.map(row => ({ label: row.domain, value: row.visits })),
      { emptyText: 'No referrer domains yet.', tone: 'purple', label: 'Visits by referrer domain' }));
}

function sectionsPanel(report) {
  const sections = report.sections;
  return panel('Sections', { id: 'sections' },
    subhead('Reach (visits)'),
    barList(sections.map(row => ({ label: label(SECTION_LABELS, row.section), value: row.visits })),
      { emptyText: 'No section views yet.', label: 'Visits per section' }),
    subhead('Engaged time'),
    barList(sections.map(row => ({
      label: label(SECTION_LABELS, row.section), value: row.engaged_seconds,
      text: `${fmtDuration(row.engaged_seconds)}${row.visits > 0 ? ` · ${fmtDuration(row.engaged_seconds / row.visits)}/visit` : ''}`
    })), { emptyText: 'No engaged time yet.', tone: 'yellow', label: 'Engaged time per section' }),
    subhead('Pages'),
    report.pages.length
      ? table('Pages', ['Page', 'Pageviews', 'Visits', 'Engaged'],
        report.pages.map(row => [row.page, fmtInt(row.pageviews), fmtInt(row.visits), fmtDuration(row.engaged_seconds)]), { numeric: [1, 2, 3] })
      : empty('No pageviews yet.'));
}

function gameCard(id, row, report) {
  const catalog = GAMES[id];
  const heading = el('h3', { text: catalog.label });
  const card = el('article', { class: 'game-card', 'data-game': id }, heading);
  // Plays started before the range can still have play time, milestones or endings inside it.
  const active = row && (row.starts > 0 || row.played_sessions > 0 || row.completions > 0 || row.ends.length > 0 ||
    row.funnel.some(step => step.sessions > 0) || row.features.some(feature => feature.sessions > 0));
  if (!active) {
    card.append(empty('No plays yet.'));
    return card;
  }
  const useAverage = report.range === 'all' || row.median_seconds === null;
  card.append(stats(
    stat('Starts', fmtInt(row.starts), `${fmtInt(row.sessions)} sessions`),
    stat('Resumed', fmtPct(share(row.resumed, row.starts)), `${fmtInt(row.resumed)} resumed starts`),
    stat(useAverage ? 'Average played time' : 'Median played time', fmtDuration(useAverage ? row.avg_seconds : row.median_seconds),
      `${fmtInt(row.played_sessions)} played sessions`),
    stat('Completion rate', fmtPct(row.completion_rate), `${fmtInt(row.completions)} completions ÷ ${fmtInt(row.starts)} starts in range`)
  ));

  card.append(subhead('Starts by mode', 4),
    barList(row.modes.map(mode => ({ label: mode.mode, value: mode.starts })), { emptyText: 'No mode data.', label: `${catalog.label} starts by mode` }));

  const bySteps = new Map(row.funnel.map(step => [step.step, step.sessions]));
  const steps = catalog.funnel.map(step => ({ step, sessions: bySteps.get(step) ?? 0 }));
  const first = steps.length ? steps[0].sessions : 0;
  card.append(subhead('Funnel', 4), steps.length
    ? el('ol', { class: 'bars funnel', 'aria-label': `${catalog.label} funnel` }, steps.map(step => {
      const rate = share(step.sessions, first);
      return el('li', { class: 'bar-row', 'data-step': step.step },
        el('span', { class: 'bar-label', text: step.step }),
        el('span', { class: 'bar-value', text: `${fmtInt(step.sessions)} · ${fmtPct(rate)}` }),
        bar(rate ?? 0, 'mint'));
    }))
    : empty('No funnel steps defined.'));

  card.append(subhead('Loved features', 4),
    barList(row.features.map(feature => ({ label: feature.feature, value: feature.sessions, text: `${fmtInt(feature.sessions)} sessions` })),
      { emptyText: 'No feature milestones yet.', tone: 'pink', label: `${catalog.label} features` }));

  card.append(subhead('Quit points', 4),
    barList(row.quits.map(quit => ({ label: stepLabel(quit.last), value: quit.count })),
      { emptyText: 'No quits recorded.', tone: 'pink', label: `${catalog.label} quit points` }));

  if (row.ends.length) {
    card.append(el('p', { class: 'muted ends', text: `Endings: ${row.ends.map(end => `${label(END_LABELS, end.reason)} ${fmtInt(end.count)}`).join(' · ')}` }));
  }
  return card;
}

function gamesPanel(report) {
  const byId = new Map(report.games.map(row => [row.game, row]));
  return panel('Games', { wide: true, id: 'games' },
    el('div', { class: 'game-grid' }, Object.keys(GAMES).map(id => gameCard(id, byId.get(id), report))));
}

function exitLabel(row) {
  const parts = [row.page || '—', label(SECTION_LABELS, row.section)];
  if (row.item) parts.push(`${gameLabel(row.item)}: ${stepLabel(row.last)}`);
  return parts.join(' · ');
}

function dropOffPanel(report) {
  const totalExits = sum(report.exits, 'sessions');
  const quits = [];
  for (const id of Object.keys(GAMES)) {
    const row = report.games.find(game => game.game === id);
    for (const quit of row ? row.quits : []) quits.push({ label: `${GAMES[id].label} · ${stepLabel(quit.last)}`, value: quit.count });
  }
  return panel('Drop-off', { id: 'dropoff' },
    stats(stat('Bounce rate', fmtPct(report.totals.bounce_rate), `${fmtInt(report.totals.bounces)} of ${fmtInt(report.totals.visits)} visits`)),
    subhead('Exit points (page · section · game step)'),
    barList(report.exits.map(row => ({
      label: exitLabel(row), value: row.sessions, text: `${fmtInt(row.sessions)} · ${fmtPct(share(row.sessions, totalExits))}`
    })), { emptyText: 'No exits recorded yet.', tone: 'pink', label: 'Exit points' }),
    subhead('Game quit points'),
    barList(quits, { emptyText: 'No game quits recorded.', tone: 'pink', label: 'Game quit points' }));
}

function blogPanel(report) {
  return panel('Blog', { wide: true, id: 'blog' }, report.blog.length
    ? table('Blog reads and depth', ['Post', 'Reads', 'Readers', 'Engaged', ...READ_DEPTHS.map(depth => `${depth}%`)],
      report.blog.map(row => [row.page, fmtInt(row.reads), fmtInt(row.readers), fmtDuration(row.engaged_seconds),
        ...READ_DEPTHS.map(depth => `${fmtInt(row.depth[depth])} · ${fmtPct(share(row.depth[depth], row.readers))}`)]),
      { numeric: [1, 2, 3, ...READ_DEPTHS.map((_, index) => index + 4)] })
    : empty('No blog reads yet.'),
  el('p', { class: 'muted', text: 'Depth columns: readers reaching 25/50/75/100% of the article, and their share of all readers.' }));
}

function terminalPanel(report) {
  return panel('Terminal', { id: 'terminal' },
    barList(report.terminal.map(row => ({ label: terminalLabel(row.command), value: row.count })),
      { emptyText: 'No terminal commands yet.', tone: 'mint', label: 'Top terminal commands' }),
    el('p', { class: 'muted', text: 'Command names only; typed text is never collected.' }));
}

function audiencePanel(report) {
  const phone = report.phone_os;
  const phoneTotal = phone.ios + phone.android + phone.other;
  let split;
  if (phoneTotal === 0) {
    split = empty('No phone visits yet.');
  } else {
    const iosShare = share(phone.ios, phoneTotal);
    const androidShare = share(phone.android, phoneTotal);
    const meter = el('div', { class: 'split', 'aria-hidden': 'true' });
    const ios = el('span', { class: 'split-ios' });
    ios.style.width = `${iosShare * 100}%`;
    const android = el('span', { class: 'split-android' });
    android.style.width = `${androidShare * 100}%`;
    meter.append(ios, android);
    split = el('div', { class: 'phone-split' }, meter,
      el('ul', { class: 'legend' },
        el('li', { class: 'legend-ios', 'data-os': 'ios', text: `iPhone: ${fmtInt(phone.ios)} · ${fmtPct(iosShare)} of phone visits` }),
        el('li', { class: 'legend-android', 'data-os': 'android', text: `Android: ${fmtInt(phone.android)} · ${fmtPct(androidShare)} of phone visits` }),
        phone.other ? el('li', { class: 'legend-other', text: `Other phones: ${fmtInt(phone.other)} · ${fmtPct(share(phone.other, phoneTotal))}` }) : null));
  }
  return panel('Audience', { id: 'audience' },
    subhead('Phone OS: iPhone vs Android'), split,
    subhead('Countries'),
    barList(report.countries.map(row => ({ label: countryName(row.country), value: row.visits })),
      { emptyText: 'No country data yet.', label: 'Visits by country' }),
    subhead('Devices'),
    barList(report.devices.map(row => ({ label: `${label(DEVICE_LABELS, row.device)} · ${label(OS_LABELS, row.os)}`, value: row.visits })),
      { emptyText: 'No device data yet.', tone: 'purple', label: 'Visits by device and OS' }),
    subhead('In-app browsers'),
    barList(report.in_app.map(row => ({ label: label(IN_APP_LABELS, row.app), value: row.visits })),
      { emptyText: 'No browser data yet.', tone: 'yellow', label: 'Visits by in-app browser' }));
}

function ctaPanel(report) {
  return panel('CTA clicks', { id: 'ctas' },
    barList(report.ctas.map(row => ({ label: hasOwn(CTAS, row.id) ? CTAS[row.id] : row.id, value: row.clicks })),
      { emptyText: 'No CTA clicks yet.', tone: 'yellow', label: 'Clicks per call to action' }));
}

// ---------- state ----------
let currentRange = DEFAULT_RANGE;
let requestSeq = 0;

function setStatus(node, text, tone) {
  node.textContent = text;
  node.className = tone ? `status ${tone}` : 'status';
}

function showLocked(message, tone) {
  requestSeq++;
  $('report').hidden = true;
  $('panels').replaceChildren();
  $('unlock').hidden = false;
  setStatus($('unlock-status'), message || '', tone);
}

function showUnlocked() {
  $('unlock').hidden = true;
  $('report').hidden = false;
}

function showUnavailable(reason) {
  $('panels').replaceChildren();
  $('report').removeAttribute('aria-busy');
  $('report-meta').textContent = '';
  setStatus($('report-status'), `Report unavailable (${reason}). No numbers are shown rather than guessed; try Refresh later.`, 'bad');
}

function render(report) {
  const rangeName = RANGES.find(([id]) => id === report.range)?.[1] || report.range;
  const span = report.from ? `${report.from} → ${report.to || 'now'}` : `up to ${report.to || 'now'}`;
  const sourceName = report.source === 'rollup' ? 'daily rollups' : report.source === 'live' ? 'live events' : report.source;
  $('report-meta').textContent = `${rangeName} · ${span} · ${sourceName} · generated ${report.generated_at}`;
  panelSeq = 0;
  $('panels').replaceChildren(
    trafficPanel(report), sourcesPanel(report), sectionsPanel(report), dropOffPanel(report), gamesPanel(report),
    blogPanel(report), terminalPanel(report), audiencePanel(report), ctaPanel(report));
  $('report').removeAttribute('aria-busy');
  setStatus($('report-status'), report.visitors_are_daily
    ? 'Visitors and visits are counted per UTC day and summed for this range (a visit across midnight counts on both days); play time is an average.' : '');
}

async function load() {
  const key = readKey();
  if (!key) return showLocked();
  const range = currentRange;
  const seq = ++requestSeq;
  showUnlocked();
  $('report').setAttribute('aria-busy', 'true');
  setStatus($('report-status'), 'Loading report…');
  let response;
  try {
    response = await fetch(`${INSIGHTS_ENDPOINT}/v1/report?range=${encodeURIComponent(range)}`, {
      headers: { Authorization: `Bearer ${key}` },
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error'
    });
  } catch {
    if (seq === requestSeq) showUnavailable('network error');
    return;
  }
  if (seq !== requestSeq) return;
  if (response.status === 401) {
    clearKey();
    showLocked('Key rejected. Enter the owner key again.', 'bad');
    $('owner-key').focus();
    return;
  }
  if (!response.ok) return showUnavailable(`HTTP ${response.status}`);
  let data;
  try { data = await response.json(); } catch { data = null; }
  if (seq !== requestSeq) return;
  if (!validReport(data, range)) return showUnavailable('unexpected response format');
  render(data);
}

function buildRanges() {
  const group = $('range-options');
  group.replaceChildren(...RANGES.map(([id, name]) => {
    const input = el('input', { type: 'radio', name: 'range', value: id, id: `range-${id}` });
    input.checked = id === currentRange;
    input.addEventListener('change', () => {
      if (!input.checked) return;
      currentRange = id;
      load();
    });
    return el('span', { class: 'segment' }, input, el('label', { for: `range-${id}`, text: name }));
  }));
}

function init() {
  const toggle = $('exclude-me');
  toggle.checked = ownerExcluded();
  toggle.addEventListener('change', () => {
    if (!setOwnerExcluded(toggle.checked)) {
      toggle.checked = ownerExcluded();
      $('exclude-help').textContent = 'localStorage is unavailable in this browser, so the owner tag cannot be saved.';
    }
  });

  buildRanges();
  $('lock').addEventListener('click', () => {
    clearKey();
    showLocked('Locked. The key was removed from this tab.');
    $('owner-key').focus();
  });
  $('refresh').addEventListener('click', () => load());

  if (!INSIGHTS_ENDPOINT) {
    showLocked('The Insights endpoint is not configured, so no report can be loaded.', 'bad');
    return;
  }
  $('unlock-fields').disabled = false;
  $('unlock-form').addEventListener('submit', event => {
    event.preventDefault();
    const input = $('owner-key');
    const key = input.value.trim();
    input.value = '';
    if (!key) {
      setStatus($('unlock-status'), 'Enter the owner key.', 'bad');
      input.focus();
      return;
    }
    writeKey(key);
    setStatus($('unlock-status'), '');
    load();
    $('report-title').focus();
  });

  if (readKey()) load();
  else showLocked();
}

init();
