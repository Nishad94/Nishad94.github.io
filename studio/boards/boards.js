export const DEFAULT_REPO = 'Nishad94/Nishad94.github.io';
export const DEFAULT_ISSUES_URL = `https://github.com/${DEFAULT_REPO}/issues`;

export const COLUMN_META = [
  { id: 'in-progress', label: 'In Progress', tagClass: 'tag-blue' },
  { id: 'ready', label: 'Ready', tagClass: 'tag-mint' },
  { id: 'needs-review', label: 'Needs Review', tagClass: 'tag-yellow' },
  { id: 'blocked', label: 'Blocked', tagClass: 'tag-pink' },
  { id: 'untriaged', label: 'Untriaged', tagClass: 'tag-purple' }
];

const COLUMN_BY_ID = new Map(COLUMN_META.map(col => [col.id, col]));
const HEX_COLOR_RE = /^[0-9a-f]{6}$/i;

export function isSafeGitHubUrl(rawUrl, repo = DEFAULT_REPO) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u0020\u007f\\]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') return false;
    if (parsed.username || parsed.password) return false;
    const prefix = `/${String(repo || DEFAULT_REPO).toLowerCase()}`;
    const pathLower = parsed.pathname.toLowerCase();
    return pathLower === prefix || pathLower.startsWith(`${prefix}/`);
  } catch {
    return false;
  }
}

export function safeUrlOrFallback(rawUrl, fallback, repo = DEFAULT_REPO) {
  if (isSafeGitHubUrl(rawUrl, repo)) return rawUrl.trim();
  return isSafeGitHubUrl(fallback, repo) ? fallback : DEFAULT_ISSUES_URL;
}

export function formatRelativeTime(isoString, nowMs = Date.now()) {
  if (!isoString) return 'unknown time';
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return 'unknown time';
  const diffSec = Math.round((nowMs - ts) / 1000);
  if (diffSec < -60) return new Date(ts).toISOString().slice(0, 10);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d ago`;
  return new Date(ts).toISOString().slice(0, 10);
}

export const MAX_QUERY_LENGTH = 200;

export function normalizeBoardQuery(raw) {
  const sliced = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, MAX_QUERY_LENGTH);
  const last = sliced.charCodeAt(sliced.length - 1);
  return last >= 0xD800 && last <= 0xDBFF ? sliced.slice(0, -1) : sliced;
}

export const PRIORITY_FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'p0', label: 'P0' },
  { id: 'p1', label: 'P1' },
  { id: 'p2', label: 'P2' },
  { id: 'p3', label: 'P3' }
];
const PRIORITY_FILTER_IDS = new Set(PRIORITY_FILTER_OPTIONS.map(opt => opt.id));

function normalizePriorityValue(raw) {
  const value = String(raw ?? '').trim().toLowerCase();
  return value !== 'all' && PRIORITY_FILTER_IDS.has(value) ? value : null;
}

export function countPriorityIssues(issues) {
  const counts = { p0: 0, p1: 0, p2: 0, p3: 0 };
  for (const issue of Array.isArray(issues) ? issues : []) {
    if (!issue || typeof issue !== 'object') continue;
    const priority = normalizePriorityValue(issue.priority);
    if (priority) counts[priority] += 1;
  }
  return counts;
}

export const PR_FILTER_OPTIONS = [
  { id: 'all', label: 'All PRs' },
  { id: 'open', label: 'Has Open PR' },
  { id: 'owner-gate', label: 'Owner Gate' }
];
const PR_FILTER_IDS = new Set(PR_FILTER_OPTIONS.map(opt => opt.id));

export function countLinkedPrIssues(issues, repo = DEFAULT_REPO) {
  let open = 0;
  let ownerGate = 0;
  for (const issue of Array.isArray(issues) ? issues : []) {
    const linked = safeLinkedPrs(issue?.linked_prs, repo);
    if (linked.length === 0) continue;
    open += 1;
    if (linked.some(item => item.is_uber_feature === true)) ownerGate += 1;
  }
  return { open, ownerGate };
}

export function normalizeEpicNumber(raw) {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  const text = String(raw ?? '').trim().replace(/^#/, '');
  if (!/^[1-9]\d{0,8}$/.test(text)) return null;
  return Number(text);
}

export function openEpicNumbers(epics) {
  const numbers = new Set();
  for (const epic of Array.isArray(epics) ? epics : []) {
    const value = epic && typeof epic === 'object' ? epic.number : epic;
    const state = epic && typeof epic === 'object' ? epic.state : 'open';
    const number = normalizeEpicNumber(value);
    if (number !== null && (state === undefined || state === null || state === 'open')) numbers.add(number);
  }
  return numbers;
}

export function epicSubIssueNumbers(epics, epic) {
  const number = normalizeEpicNumber(epic);
  const members = new Set();
  if (number === null) return members;
  const match = (Array.isArray(epics) ? epics : []).find(item => normalizeEpicNumber(item?.number) === number);
  for (const sub of Array.isArray(match?.sub_issues) ? match.sub_issues : []) {
    const subNumber = normalizeEpicNumber(sub?.number);
    if (subNumber !== null && sub.state !== 'closed' && sub.status !== 'done') members.add(subNumber);
  }
  return members;
}

export function issueBelongsToEpic(issue, epic, subIssueNumbers = null) {
  const number = normalizeEpicNumber(epic);
  if (number === null || !issue || typeof issue !== 'object') return false;
  return issue.number === number ||
    normalizeEpicNumber(issue.parent_issue) === number ||
    Boolean(subIssueNumbers?.has(issue.number));
}

export function countEpicIssues(issues, epics) {
  const counts = {};
  for (const number of openEpicNumbers(epics)) {
    const members = epicSubIssueNumbers(epics, number);
    counts[number] = (Array.isArray(issues) ? issues : []).filter(issue => issueBelongsToEpic(issue, number, members)).length;
  }
  return counts;
}

export function filterIssues(issues, { status = 'all', priority = 'all', area = 'all', query = '', pr = 'all', epic = 'all', epics = [], repo = DEFAULT_REPO } = {}) {
  const normalizedEpic = epic === 'all' ? null : normalizeEpicNumber(epic);
  const epicMembers = epicSubIssueNumbers(epics, normalizedEpic);
  const needle = normalizeBoardQuery(query).trim().toLowerCase();
  const normalizedArea = String(area || 'all').toLowerCase();
  const normalizedStatus = String(status || 'all').toLowerCase();
  const rawPriority = String(priority || 'all').trim().toLowerCase();
  const normalizedPriority = PRIORITY_FILTER_IDS.has(rawPriority) ? rawPriority : 'all';
  const rawPr = String(pr || 'all').trim().toLowerCase();
  const normalizedPr = PR_FILTER_IDS.has(rawPr) ? rawPr : 'all';

  return (Array.isArray(issues) ? issues : []).filter(issue => {
    if (!issue || typeof issue !== 'object') return false;
    if (normalizedStatus !== 'all' && issue.status !== normalizedStatus) return false;
    if (normalizedPriority !== 'all' && normalizePriorityValue(issue.priority) !== normalizedPriority) return false;
    if (normalizedEpic !== null && !issueBelongsToEpic(issue, normalizedEpic, epicMembers)) return false;
    if (normalizedArea !== 'all') {
      const hasArea = Array.isArray(issue.area_labels) &&
        issue.area_labels.some(label => String(label).toLowerCase() === normalizedArea);
      if (!hasArea) return false;
    }
    if (normalizedPr !== 'all') {
      const linked = safeLinkedPrs(issue.linked_prs, repo);
      if (linked.length === 0) return false;
      if (normalizedPr === 'owner-gate' && !linked.some(item => item.is_uber_feature === true)) return false;
    }
    if (!needle) return true;
    const haystack = [
      `#${issue.number}`,
      issue.title,
      issue.eta || '',
      issue.latest_update?.summary || '',
      ...(Array.isArray(issue.labels) ? issue.labels.map(l => l.name) : []),
      ...(Array.isArray(issue.assignees) ? issue.assignees : []),
      ...(Array.isArray(issue.linked_prs)
        ? issue.linked_prs.filter(item => item && Number.isInteger(item.number)).map(item => `#${item.number} PR #${item.number}`)
        : [])
    ].join(' ').toLowerCase();
    return haystack.includes(needle);
  });
}

export const SORT_OPTIONS = [
  { id: 'priority', label: 'Priority (P0 → P3)' },
  { id: 'upvotes', label: 'Most upvoted (👍)' },
  { id: 'updated', label: 'Recently updated' }
];
export const DEFAULT_VIEW = Object.freeze({ status: 'all', priority: 'all', area: 'all', pr: 'all', epic: 'all', query: '', sort: 'priority' });
const SORT_IDS = new Set(SORT_OPTIONS.map(opt => opt.id));

function readParams(raw) {
  const text = String(raw || '').replace(/^[?#]/, '');
  try {
    return new URLSearchParams(text);
  } catch {
    return new URLSearchParams();
  }
}

export function parseBoardViewParams(search = '', hash = '', { areas = [], epics = [] } = {}) {
  const view = { ...DEFAULT_VIEW };
  const fromSearch = readParams(search);
  const fromHash = readParams(hash);
  const pick = key => (fromSearch.has(key) ? fromSearch.get(key) : fromHash.get(key));

  const status = String(pick('status') ?? '').trim().toLowerCase();
  if (status === 'all' || COLUMN_BY_ID.has(status)) view.status = status;

  const priority = String(pick('priority') ?? '').trim().toLowerCase();
  if (PRIORITY_FILTER_IDS.has(priority)) view.priority = priority;

  const area = String(pick('area') ?? '').trim().toLowerCase();
  if (area && area !== 'all') {
    const match = (Array.isArray(areas) ? areas : []).find(a => String(a).toLowerCase() === area);
    if (match !== undefined) view.area = String(match);
  }

  const pr = String(pick('pr') ?? '').trim().toLowerCase();
  if (PR_FILTER_IDS.has(pr)) view.pr = pr;

  const epic = normalizeEpicNumber(pick('epic'));
  if (epic !== null && openEpicNumbers(epics).has(epic)) view.epic = epic;

  const query = pick('q');
  if (typeof query === 'string') view.query = normalizeBoardQuery(query);

  const sort = String(pick('sort') ?? '').trim().toLowerCase();
  if (SORT_IDS.has(sort)) view.sort = sort;

  return view;
}

export function serializeBoardViewParams(view = {}) {
  const params = new URLSearchParams();
  if (view.status && view.status !== DEFAULT_VIEW.status) params.set('status', view.status);
  const priority = String(view.priority ?? '').trim().toLowerCase();
  if (priority && priority !== DEFAULT_VIEW.priority && PRIORITY_FILTER_IDS.has(priority)) params.set('priority', priority);
  if (view.area && view.area !== DEFAULT_VIEW.area) params.set('area', view.area);
  const pr = String(view.pr ?? '').trim().toLowerCase();
  if (pr && pr !== DEFAULT_VIEW.pr && PR_FILTER_IDS.has(pr)) params.set('pr', pr);
  const epic = view.epic === 'all' ? null : normalizeEpicNumber(view.epic);
  if (epic !== null) params.set('epic', String(epic));
  const query = normalizeBoardQuery(view.query).trim();
  if (query) params.set('q', query);
  if (view.sort && view.sort !== DEFAULT_VIEW.sort && SORT_IDS.has(view.sort)) params.set('sort', view.sort);
  const text = params.toString();
  return text ? `?${text}` : '';
}

const PRIORITY_RANK = { p0: 0, p1: 1, p2: 2, p3: 3 };

function priorityRank(issue) {
  const rank = PRIORITY_RANK[String(issue?.priority || '').toLowerCase()];
  return rank === undefined ? 4 : rank;
}

function upvoteCount(issue) {
  const n = Number(issue?.upvotes);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function updatedMs(issue) {
  const ts = Date.parse(issue?.updated_at || '');
  return Number.isFinite(ts) ? ts : -Infinity;
}

function issueNumber(issue) {
  const n = Number(issue?.number);
  return Number.isFinite(n) ? n : Infinity;
}

export function sortIssues(issues, sort = DEFAULT_VIEW.sort) {
  const list = Array.isArray(issues) ? [...issues] : [];
  const mode = SORT_IDS.has(sort) ? sort : DEFAULT_VIEW.sort;
  const byNumber = (a, b) => issueNumber(a) - issueNumber(b);
  const byPriority = (a, b) => priorityRank(a) - priorityRank(b);
  const byUpvotes = (a, b) => upvoteCount(b) - upvoteCount(a);
  const byUpdated = (a, b) => {
    const ua = updatedMs(a);
    const ub = updatedMs(b);
    return ua === ub ? 0 : ub > ua ? 1 : -1;
  };
  const chains = {
    priority: [byPriority, byUpvotes, byNumber],
    upvotes: [byUpvotes, byPriority, byNumber],
    updated: [byUpdated, byPriority, byNumber]
  };
  return list.sort((a, b) => {
    for (const cmp of chains[mode]) {
      const diff = cmp(a, b);
      if (diff) return diff;
    }
    return 0;
  });
}

export function groupIssuesByStatus(issues) {
  const groups = Object.fromEntries(COLUMN_META.map(col => [col.id, []]));
  for (const issue of Array.isArray(issues) ? issues : []) {
    const bucket = Object.hasOwn(groups, issue.status) ? issue.status : 'untriaged';
    groups[bucket].push(issue);
  }
  return groups;
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'className') node.className = value;
    else if (key === 'textContent') node.textContent = value;
    else if (key.startsWith('data-')) node.setAttribute(key, String(value));
    else if (key.startsWith('aria-') || key === 'role' || key === 'title' || key === 'datetime' || key === 'target' || key === 'rel' || key === 'type') {
      node.setAttribute(key, String(value));
    } else if (key === 'href') {
      node.setAttribute('href', String(value));
    } else {
      node[key] = value;
    }
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function createSafeLink(url, text, { className = '', title = '', repo = DEFAULT_REPO, fallback = DEFAULT_ISSUES_URL } = {}) {
  return el('a', {
    className,
    href: safeUrlOrFallback(url, fallback, repo),
    target: '_blank',
    rel: 'noopener noreferrer',
    title: title || undefined,
    textContent: text
  });
}

function createPriorityTag(priority) {
  if (!priority) return null;
  const p = String(priority).toLowerCase();
  const cls = p === 'p0' ? 'tag tag-danger' : p === 'p1' ? 'tag tag-yellow' : 'tag';
  return el('span', { className: cls, textContent: p.toUpperCase() });
}

function createStatusTag(status) {
  const meta = COLUMN_BY_ID.get(status) || COLUMN_BY_ID.get('untriaged');
  return el('span', { className: `tag ${meta.tagClass}`, textContent: meta.label });
}

function createUpvoteBadge(upvotes) {
  const count = Number.isFinite(Number(upvotes)) && Number(upvotes) > 0 ? Math.trunc(Number(upvotes)) : 0;
  return el('span', {
    className: count > 0 ? 'upvote-badge has-votes' : 'upvote-badge',
    title: `${count} 👍 GitHub reaction${count === 1 ? '' : 's'}`,
    textContent: `👍 ${count}`
  });
}

function createLabelChip(label) {
  const chip = el('span', { className: 'tag', textContent: label.name });
  if (label.color && HEX_COLOR_RE.test(label.color)) {
    const r = parseInt(label.color.slice(0, 2), 16);
    const g = parseInt(label.color.slice(2, 4), 16);
    const b = parseInt(label.color.slice(4, 6), 16);
    chip.style.borderColor = `rgba(${r}, ${g}, ${b}, 0.55)`;
    chip.style.backgroundColor = `rgba(${r}, ${g}, ${b}, 0.14)`;
  }
  return chip;
}

function createProgressBar(progress, breakdown, label = 'Sub-issue progress') {
  if (!progress || !(progress.total > 0)) return null;
  const percent = Math.min(100, Math.max(0, Math.round(progress.percent || 0)));
  const activeCount = breakdown?.['in-progress'] || 0;
  const activePercent = progress.total > 0
    ? Math.min(100, Math.round(((progress.completed + activeCount) / progress.total) * 100))
    : 0;

  const track = el('div', {
    className: 'progress-track',
    role: 'progressbar',
    'aria-label': `${label}: ${progress.completed} of ${progress.total} completed (${percent}%)`,
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': String(percent)
  });

  if (activePercent > percent) {
    const activeBar = el('div', { className: 'progress-fill-active' });
    activeBar.style.width = `${activePercent}%`;
    track.append(activeBar);
  }
  const doneBar = el('div', { className: 'progress-fill' });
  doneBar.style.width = `${percent}%`;
  track.append(doneBar);

  return el('div', { className: 'progress-block' }, [
    el('div', { className: 'progress-meta' }, [
      el('span', { className: 'progress-label', textContent: label }),
      el('span', { className: 'progress-stat', textContent: `${progress.completed} / ${progress.total} done (${percent}%)` })
    ]),
    track
  ]);
}

function createUpdateBox(update, repo, issueUrl) {
  if (!update || !update.summary) return null;
  const tsLabel = formatRelativeTime(update.updated_at);
  const timeEl = el('time', {
    datetime: update.updated_at || '',
    title: update.updated_at || '',
    textContent: update.updated_at ? `${tsLabel} · ${update.updated_at.slice(0, 10)}` : tsLabel
  });
  const sourceLabel = update.kind === 'comment'
    ? (update.author ? `Latest comment by @${update.author}` : 'Latest comment')
    : 'Issue summary';

  return el('div', { className: 'update-box' }, [
    el('p', { className: 'update-text', textContent: update.summary }),
    el('div', { className: 'update-meta' }, [
      el('span', { textContent: sourceLabel }),
      el('span', {}, [
        timeEl,
        ' · ',
        createSafeLink(update.url, 'Open ↗', { repo, fallback: issueUrl })
      ])
    ])
  ]);
}

export function safeLinkedPrs(linkedPrs, repo = DEFAULT_REPO) {
  const seen = new Set();
  const result = [];
  for (const pr of Array.isArray(linkedPrs) ? linkedPrs : []) {
    if (!pr || typeof pr !== 'object') continue;
    const number = Number(pr.number);
    if (!Number.isInteger(number) || number <= 0 || seen.has(number)) continue;
    if (!isSafeGitHubUrl(pr.url, repo)) continue;
    const path = new URL(pr.url.trim()).pathname.toLowerCase();
    if (path !== `/${String(repo || DEFAULT_REPO).toLowerCase()}/pull/${number}`) continue;
    seen.add(number);
    result.push({
      number,
      url: pr.url.trim(),
      title: typeof pr.title === 'string' ? pr.title.slice(0, 160) : '',
      is_draft: pr.is_draft === true,
      is_uber_feature: pr.is_uber_feature === true
    });
  }
  return result;
}

function createPrRow(linkedPrs, repo) {
  const prs = safeLinkedPrs(linkedPrs, repo);
  if (!prs.length) return null;
  return el('div', { className: 'pr-row', role: 'list', 'aria-label': 'Linked open pull requests' }, prs.map(pr => {
    const flags = [pr.is_draft ? 'Draft' : null, pr.is_uber_feature ? 'Owner Gate' : null].filter(Boolean);
    const link = el('a', {
      className: 'pr-pill',
      href: pr.url,
      target: '_blank',
      rel: 'noopener noreferrer',
      title: pr.title ? `PR #${pr.number}: ${pr.title}` : `PR #${pr.number}`,
      'aria-label': `Open pull request #${pr.number}${flags.length ? ` (${flags.join(', ')})` : ''}${pr.title ? `: ${pr.title}` : ''}`,
      textContent: `PR #${pr.number}`
    });
    return el('span', { className: 'pr-item', role: 'listitem' }, [
      link,
      pr.is_draft ? el('span', { className: 'tag pr-flag pr-flag-draft', textContent: 'Draft' }) : null,
      pr.is_uber_feature ? el('span', { className: 'tag pr-flag pr-flag-gate', textContent: 'Owner Gate' }) : null
    ]);
  }));
}

function renderEpicCard(epic, repo) {
  const issueUrl = safeUrlOrFallback(epic.url, `https://github.com/${repo}/issues/${epic.number}`, repo);
  const card = el('article', { className: 'epic-card', 'data-issue-number': epic.number });

  const badges = el('div', { className: 'epic-badges' }, [
    el('span', { className: 'issue-number', textContent: `#${epic.number}` }),
    el('span', { className: 'tag tag-purple', textContent: 'EPIC' }),
    createStatusTag(epic.status),
    createPriorityTag(epic.priority)
  ]);

  card.append(
    el('div', { className: 'epic-head' }, [badges, createUpvoteBadge(epic.upvotes)]),
    el('h3', { className: 'epic-title' }, [createSafeLink(issueUrl, epic.title, { repo })])
  );

  const epicNumber = normalizeEpicNumber(epic.number);
  if (epicNumber !== null) {
    card.append(el('button', {
      type: 'button',
      className: 'btn-ghost epic-focus-btn',
      'aria-pressed': 'false',
      'data-epic-focus': String(epicNumber),
      title: `Show epic #${epicNumber} and its open sub-issues on the taskboard`,
      textContent: `🎯 Filter board to #${epicNumber}`
    }));
  }

  const epicPrRow = createPrRow(epic.linked_prs, repo);
  if (epicPrRow) card.append(epicPrRow);

  const progressEl = createProgressBar(epic.progress, epic.breakdown, 'Sub-issue progress');
  if (progressEl) card.append(progressEl);

  if (epic.breakdown && epic.progress?.total > 0) {
    const breakdownChips = [];
    if (epic.breakdown.done > 0) breakdownChips.push(el('span', { className: 'tag tag-mint', textContent: `${epic.breakdown.done} done` }));
    if (epic.breakdown['in-progress'] > 0) breakdownChips.push(el('span', { className: 'tag tag-blue', textContent: `${epic.breakdown['in-progress']} in progress` }));
    if (epic.breakdown.ready > 0) breakdownChips.push(el('span', { className: 'tag tag-mint', textContent: `${epic.breakdown.ready} ready` }));
    if (epic.breakdown['needs-review'] > 0) breakdownChips.push(el('span', { className: 'tag tag-yellow', textContent: `${epic.breakdown['needs-review']} needs review` }));
    if (epic.breakdown.blocked > 0) breakdownChips.push(el('span', { className: 'tag tag-pink', textContent: `${epic.breakdown.blocked} blocked` }));
    if (epic.breakdown.untriaged > 0) breakdownChips.push(el('span', { className: 'tag tag-purple', textContent: `${epic.breakdown.untriaged} untriaged` }));
    if (breakdownChips.length) card.append(el('div', { className: 'breakdown-row' }, breakdownChips));
  }

  const etaText = epic.eta || 'Not yet posted on issue';
  card.append(el('div', { className: 'eta-box' }, [
    el('strong', { textContent: 'ETA' }),
    document.createTextNode(etaText)
  ]));

  const updateEl = createUpdateBox(epic.latest_update, repo, issueUrl);
  if (updateEl) card.append(updateEl);

  if (Array.isArray(epic.sub_issues) && epic.sub_issues.length > 0) {
    const details = el('details', { className: 'epic-subissues' });
    details.append(el('summary', {
      textContent: `View ${epic.sub_issues.length} linked sub-issue${epic.sub_issues.length === 1 ? '' : 's'}`
    }));
    const list = el('ul', { className: 'subissue-list' });
    for (const sub of epic.sub_issues) {
      const done = sub.state === 'closed' || sub.status === 'done';
      const icon = el('span', {
        className: done ? 'accent-mint' : 'muted',
        'aria-hidden': 'true',
        textContent: done ? '☑' : '☐'
      });
      const labelNode = sub.url
        ? createSafeLink(sub.url, sub.number ? `#${sub.number} ${sub.title}` : sub.title, {
            className: 'subissue-link', repo, fallback: issueUrl
          })
        : el('span', { className: 'subissue-link', textContent: sub.title });
      const statusBadge = done
        ? el('span', { className: 'tag tag-mint', textContent: 'Done' })
        : (COLUMN_BY_ID.has(sub.status) ? createStatusTag(sub.status) : null);

      list.append(el('li', { className: 'subissue-row' }, [
        el('span', { className: 'subissue-main' }, [icon, labelNode]),
        statusBadge
      ]));
    }
    details.append(list);
    card.append(details);
  }

  return card;
}

function renderIssueCard(issue, repo) {
  const issueUrl = safeUrlOrFallback(issue.url, `https://github.com/${repo}/issues/${issue.number}`, repo);
  const card = el('article', {
    className: issue.is_epic ? 'issue-card is-epic' : 'issue-card',
    'data-issue-number': issue.number
  });

  const idGroup = el('div', { className: 'issue-id-group' }, [
    el('span', { className: 'issue-number', textContent: `#${issue.number}` }),
    issue.is_epic ? el('span', { className: 'tag tag-purple', textContent: 'EPIC' }) : null,
    createPriorityTag(issue.priority),
    issue.parent_issue ? el('span', { className: 'tag', textContent: `Epic #${issue.parent_issue}` }) : null
  ]);

  card.append(
    el('div', { className: 'issue-card-top' }, [idGroup, createUpvoteBadge(issue.upvotes)]),
    el('h3', { className: 'issue-title' }, [createSafeLink(issueUrl, issue.title, { repo })])
  );

  const prRow = createPrRow(issue.linked_prs, repo);
  if (prRow) card.append(prRow);

  if (issue.progress && issue.progress.total > 0) {
    card.append(createProgressBar(issue.progress, null, 'Sub-issues'));
  }

  if (issue.eta) {
    card.append(el('div', { className: 'card-eta', textContent: `ETA: ${issue.eta}` }));
  }

  const visibleLabels = (Array.isArray(issue.labels) ? issue.labels : [])
    .map(l => (typeof l === 'string' ? { name: l, color: null } : l))
    .filter(l => l && l.name && !/^status:/i.test(l.name) && !/^priority:/i.test(l.name));
  if (visibleLabels.length) {
    card.append(el('div', { className: 'tag-row' }, visibleLabels.map(createLabelChip)));
  }

  const updateEl = createUpdateBox(issue.latest_update, repo, issueUrl);
  if (updateEl) card.append(updateEl);

  const assigneesText = Array.isArray(issue.assignees) && issue.assignees.length
    ? issue.assignees.map(a => `@${a}`).join(', ')
    : 'Unassigned';
  const updatedTime = el('time', {
    datetime: issue.updated_at || '',
    title: issue.updated_at || '',
    textContent: `Updated ${formatRelativeTime(issue.updated_at)}`
  });

  card.append(el('div', { className: 'issue-card-footer' }, [
    el('span', { textContent: `${assigneesText} · 💬 ${issue.comments_count || 0}` }),
    updatedTime
  ]));

  return card;
}

export function renderBoardsApp(snapshot, root = document) {
  const repo = snapshot?.repo || DEFAULT_REPO;
  const issuesUrl = safeUrlOrFallback(snapshot?.issues_url, `https://github.com/${repo}/issues`, repo);
  const issues = Array.isArray(snapshot?.issues) ? snapshot.issues : [];
  const epics = Array.isArray(snapshot?.epics) ? snapshot.epics : [];
  const areas = Array.isArray(snapshot?.areas) ? snapshot.areas : [];
  const summary = snapshot?.summary || {};
  const byStatus = summary.by_status || {};
  const isUnavailable = snapshot?.source === 'unavailable';

  for (const id of ['github-issues-link', 'footer-github-link']) {
    const link = root.getElementById(id);
    if (link) link.setAttribute('href', issuesUrl);
  }

  const freshnessPill = root.getElementById('snapshot-freshness');
  const freshnessText = root.getElementById('snapshot-freshness-text');
  if (freshnessPill && freshnessText) {
    freshnessPill.classList.toggle('is-degraded', isUnavailable);
    if (isUnavailable) {
      freshnessText.textContent = 'Snapshot unavailable';
    } else if (snapshot?.generated_at) {
      freshnessText.textContent = `Snapshot · ${formatRelativeTime(snapshot.generated_at)}`;
      freshnessPill.setAttribute('title', `Generated at ${snapshot.generated_at} (${snapshot.source})`);
    } else {
      freshnessText.textContent = 'Static snapshot';
    }
  }

  const noticeEl = root.getElementById('board-notice');
  if (noticeEl) {
    if (snapshot?.notice || isUnavailable) {
      noticeEl.hidden = false;
      noticeEl.replaceChildren(
        el('span', { textContent: snapshot?.notice || 'Live GitHub issue snapshot was unavailable during this build.' }),
        createSafeLink(issuesUrl, 'Open live GitHub Issues ↗', { repo })
      );
    } else {
      noticeEl.hidden = true;
      noticeEl.replaceChildren();
    }
  }

  const setText = (id, text) => {
    const node = root.getElementById(id);
    if (node) node.textContent = String(text);
  };

  setText('kpi-open', summary.open_total ?? issues.length);
  const untriagedCount = byStatus.untriaged || 0;
  setText(
    'kpi-open-sub',
    isUnavailable
      ? 'Snapshot degraded (read-only)'
      : `${summary.epics ?? epics.length} epic${(summary.epics ?? epics.length) === 1 ? '' : 's'}${untriagedCount ? ` · ${untriagedCount} untriaged` : ''}`
  );
  setText('kpi-in-progress', byStatus['in-progress'] ?? 0);
  setText('kpi-ready', byStatus.ready ?? 0);
  setText('kpi-needs-review', byStatus['needs-review'] ?? 0);
  setText('kpi-blocked', byStatus.blocked ?? 0);
  setText('kpi-upvotes', summary.total_upvotes ?? 0);

  const epicsSection = root.getElementById('epics-section');
  const epicsGrid = root.getElementById('epics-grid');
  if (epicsSection && epicsGrid) {
    if (epics.length > 0) {
      epicsSection.hidden = false;
      setText('epics-count-stamp', `${epics.length} active epic${epics.length === 1 ? '' : 's'}`);
      epicsGrid.replaceChildren(...epics.map(epic => renderEpicCard(epic, repo)));
    } else {
      epicsSection.hidden = true;
      epicsGrid.replaceChildren();
    }
  }

  const win = root.defaultView || (typeof window !== 'undefined' ? window : null);
  const state = win?.location
    ? parseBoardViewParams(win.location.search, win.location.hash, { areas, epics })
    : { ...DEFAULT_VIEW };
  const searchInput = root.getElementById('board-search');
  const sortSelect = root.getElementById('board-sort');
  const copyBtn = root.getElementById('copy-view-link-btn');
  const copyStatus = root.getElementById('copy-link-status');
  const statusContainer = root.getElementById('status-filters');
  const priorityContainer = root.getElementById('priority-filters');
  const prContainer = root.getElementById('pr-filters');
  const areaContainer = root.getElementById('area-filters');
  const epicContainer = root.getElementById('epic-filters');
  const clearBtn = root.getElementById('clear-filters-btn');
  const columnsContainer = root.getElementById('board-columns');
  const emptyContainer = root.getElementById('board-empty');
  const resultsSummary = root.getElementById('results-summary');
  const kpiStatusButtons = typeof root.querySelectorAll === 'function'
    ? [...root.querySelectorAll('[data-kpi-status]')]
    : [];
  const kpiSortButtons = typeof root.querySelectorAll === 'function'
    ? [...root.querySelectorAll('[data-kpi-sort]')]
    : [];

  const statusButtons = new Map();
  const priorityButtons = new Map();
  const prButtons = new Map();
  const areaButtons = new Map();
  const epicButtons = new Map();
  const epicFocusButtons = typeof root.querySelectorAll === 'function'
    ? [...root.querySelectorAll('[data-epic-focus]')]
    : [];

  function setEpic(next) {
    const number = next === 'all' ? null : normalizeEpicNumber(next);
    state.epic = number === null || number === state.epic ? 'all' : number;
    syncFilterControls();
    renderColumns();
  }

  function hasActiveFilters() {
    return (
      state.status !== 'all' ||
      state.priority !== 'all' ||
      state.area !== 'all' ||
      state.pr !== 'all' ||
      state.epic !== 'all' ||
      Boolean(state.query.trim())
    );
  }

  function currentViewUrl() {
    if (!win?.location) return '';
    if (isUnavailable) return win.location.href;
    const { origin, pathname } = win.location;
    return `${origin}${pathname}${serializeBoardViewParams(state)}`;
  }

  function syncUrl() {
    // Without a loaded snapshot the area list is empty; keep the shared link intact.
    if (isUnavailable || !win?.location || !win.history?.replaceState) return;
    const hash = win.location.hash && !win.location.hash.includes('=') ? win.location.hash : '';
    const next = `${win.location.pathname}${serializeBoardViewParams(state)}${hash}`;
    if (next !== `${win.location.pathname}${win.location.search}${win.location.hash}`) {
      try {
        win.history.replaceState(win.history.state, '', next);
      } catch {
        // URL sync is a progressive enhancement; the board still works without it.
      }
    }
  }

  function setCopyStatus(text, ok) {
    if (!copyStatus) return;
    copyStatus.textContent = text;
    copyStatus.classList.toggle('is-error', !ok);
  }

  function syncPriorityCounts() {
    if (priorityButtons.size === 0) return;
    const priorityScope = filterIssues(issues, { ...state, priority: 'all', epics, repo });
    const priorityCounts = countPriorityIssues(priorityScope);
    for (const opt of PRIORITY_FILTER_OPTIONS) {
      const btn = priorityButtons.get(opt.id);
      if (!btn) continue;
      const nextLabel = opt.id === 'all' ? opt.label : `${opt.label} (${priorityCounts[opt.id] || 0})`;
      if (btn.textContent !== nextLabel) btn.textContent = nextLabel;
    }
  }

  function syncFilterControls() {
    for (const [id, btn] of statusButtons) {
      btn.setAttribute('aria-pressed', String(state.status === id));
    }
    for (const btn of kpiStatusButtons) {
      const targetStatus = btn.getAttribute('data-kpi-status');
      btn.setAttribute('aria-pressed', String(state.status === targetStatus));
    }
    for (const btn of kpiSortButtons) {
      const targetSort = btn.getAttribute('data-kpi-sort');
      btn.setAttribute('aria-pressed', String(state.sort === targetSort));
    }
    for (const [id, btn] of priorityButtons) {
      btn.setAttribute('aria-pressed', String(state.priority === id));
    }
    for (const [id, btn] of prButtons) {
      btn.setAttribute('aria-pressed', String(state.pr === id));
    }
    for (const [area, btn] of areaButtons) {
      btn.setAttribute('aria-pressed', String(state.area === area));
    }
    for (const [epic, btn] of epicButtons) {
      btn.setAttribute('aria-pressed', String(state.epic === epic));
    }
    for (const btn of epicFocusButtons) {
      btn.setAttribute('aria-pressed', String(state.epic === normalizeEpicNumber(btn.getAttribute('data-epic-focus'))));
    }
    if (clearBtn) {
      clearBtn.hidden = !hasActiveFilters();
    }
    if (sortSelect) sortSelect.value = state.sort;
  }

  function initFilterControls() {
    if (statusContainer) {
      const options = [
        { id: 'all', label: `All (${issues.length})` },
        ...COLUMN_META.map(col => ({ id: col.id, label: `${col.label} (${byStatus[col.id] || 0})` }))
      ];
      statusContainer.replaceChildren(...options.map(opt => {
        const btn = el('button', {
          type: 'button',
          className: 'filter-pill',
          'aria-pressed': String(state.status === opt.id),
          'data-status-filter': opt.id,
          textContent: opt.label
        });
        btn.addEventListener('click', () => {
          state.status = opt.id;
          syncFilterControls();
          renderColumns();
        });
        statusButtons.set(opt.id, btn);
        return btn;
      }));
    }

    if (priorityContainer) {
      priorityContainer.replaceChildren(...PRIORITY_FILTER_OPTIONS.map(opt => {
        const btn = el('button', {
          type: 'button',
          className: opt.id === 'all' ? 'filter-pill is-priority' : `filter-pill is-priority is-priority-${opt.id}`,
          'aria-pressed': String(state.priority === opt.id),
          'data-priority-filter': opt.id,
          textContent: opt.label
        });
        btn.addEventListener('click', () => {
          state.priority = opt.id;
          syncFilterControls();
          renderColumns();
        });
        priorityButtons.set(opt.id, btn);
        return btn;
      }));
    }

    if (prContainer) {
      const prCounts = countLinkedPrIssues(issues, repo);
      const prOptions = [
        { id: 'all', label: 'All PRs', className: 'filter-pill is-pr' },
        { id: 'open', label: `Has Open PR (${prCounts.open})`, className: 'filter-pill is-pr' },
        { id: 'owner-gate', label: `Owner Gate (${prCounts.ownerGate})`, className: 'filter-pill is-pr is-owner-gate' }
      ];
      prContainer.replaceChildren(...prOptions.map(opt => {
        const btn = el('button', {
          type: 'button',
          className: opt.className,
          'aria-pressed': String(state.pr === opt.id),
          'data-pr-filter': opt.id,
          textContent: opt.label
        });
        btn.addEventListener('click', () => {
          state.pr = opt.id;
          syncFilterControls();
          renderColumns();
        });
        prButtons.set(opt.id, btn);
        return btn;
      }));
    }

    if (areaContainer) {
      const areaOptions = ['all', ...areas];
      areaContainer.replaceChildren(...areaOptions.map(area => {
        const btn = el('button', {
          type: 'button',
          className: 'filter-pill is-area',
          'aria-pressed': String(state.area === area),
          'data-area-filter': area,
          textContent: area === 'all' ? 'All labels' : area
        });
        btn.addEventListener('click', () => {
          state.area = area;
          syncFilterControls();
          renderColumns();
        });
        areaButtons.set(area, btn);
        return btn;
      }));
    }

    if (epicContainer) {
      const epicCounts = countEpicIssues(issues, epics);
      const openEpics = epics.filter(epic => {
        const number = normalizeEpicNumber(epic?.number);
        return number !== null && Object.hasOwn(epicCounts, number);
      });
      const epicRow = epicContainer.closest?.('.epic-filter-row');
      if (epicRow) epicRow.hidden = openEpics.length === 0;
      const epicOptions = [
        { id: 'all', label: 'All Epics', title: 'Show issues from every epic' },
        ...openEpics.map(epic => {
          const number = normalizeEpicNumber(epic.number);
          const fullTitle = String(epic.title ?? '').replace(/^epic:\s*/i, '').trim();
          const shortTitle = fullTitle.length > 32 ? `${fullTitle.slice(0, 31).trimEnd()}…` : fullTitle;
          return {
            id: number,
            label: `#${number}${shortTitle ? ` ${shortTitle}` : ''} (${epicCounts[number]})`,
            title: `Epic #${number}${fullTitle ? `: ${fullTitle}` : ''} and its open sub-issues`
          };
        })
      ];
      epicContainer.replaceChildren(...epicOptions.map(opt => {
        const btn = el('button', {
          type: 'button',
          className: 'filter-pill is-epic',
          'aria-pressed': String(state.epic === opt.id),
          'data-epic-filter': String(opt.id),
          title: opt.title,
          textContent: opt.label
        });
        btn.addEventListener('click', () => setEpic(opt.id));
        epicButtons.set(opt.id, btn);
        return btn;
      }));
    }

    for (const btn of epicFocusButtons) {
      btn.addEventListener('click', () => {
        setEpic(btn.getAttribute('data-epic-focus'));
        const boardSection = root.getElementById('board-section');
        if (state.epic !== 'all' && typeof boardSection?.scrollIntoView === 'function') {
          boardSection.scrollIntoView({ block: 'start' });
        }
      });
    }

    for (const btn of kpiStatusButtons) {
      const targetStatus = btn.getAttribute('data-kpi-status');
      if (targetStatus !== 'all' && !COLUMN_BY_ID.has(targetStatus)) continue;
      btn.addEventListener('click', () => {
        state.status = targetStatus;
        syncFilterControls();
        renderColumns();
      });
    }

    for (const btn of kpiSortButtons) {
      const targetSort = btn.getAttribute('data-kpi-sort');
      if (!SORT_IDS.has(targetSort)) continue;
      btn.addEventListener('click', () => {
        state.sort = targetSort;
        syncFilterControls();
        renderColumns();
      });
    }

    syncFilterControls();
  }

  function renderColumns() {
    syncUrl();
    syncPriorityCounts();
    const filtered = sortIssues(filterIssues(issues, { ...state, epics, repo }), state.sort);
    if (resultsSummary) {
      resultsSummary.textContent = isUnavailable
        ? 'Snapshot unavailable'
        : `Showing ${filtered.length} of ${issues.length} open issue${issues.length === 1 ? '' : 's'}`;
    }

    if (!columnsContainer || !emptyContainer) return;

    if (isUnavailable && issues.length === 0) {
      columnsContainer.replaceChildren();
      emptyContainer.hidden = false;
      emptyContainer.replaceChildren(
        el('h3', { textContent: 'No cached issue snapshot available' }),
        el('p', {}, [
          'The static build could not reach GitHub Issues. ',
          createSafeLink(issuesUrl, 'Browse open issues directly on GitHub ↗', { repo })
        ])
      );
      return;
    }

    if (filtered.length === 0) {
      columnsContainer.replaceChildren();
      emptyContainer.hidden = false;
      emptyContainer.replaceChildren(
        el('h3', { textContent: issues.length === 0 ? 'No open issues' : 'No matching issues' }),
        el('p', {
          textContent: issues.length === 0
            ? 'All public backlog issues are currently closed.'
            : 'Try clearing the search box or choosing another status, priority, PR, epic, or area filter.'
        })
      );
      return;
    }

    emptyContainer.hidden = true;
    emptyContainer.replaceChildren();

    const grouped = groupIssuesByStatus(filtered);
    const visibleColumns = state.status === 'all'
      ? COLUMN_META.filter(col => col.id !== 'untriaged' || (byStatus.untriaged || 0) > 0)
      : COLUMN_META.filter(col => col.id === state.status);

    columnsContainer.classList.toggle('single-column', visibleColumns.length === 1);
    columnsContainer.replaceChildren(...visibleColumns.map(col => {
      const colIssues = grouped[col.id] || [];
      const cardsWrap = el('div', { className: 'column-cards' });
      if (colIssues.length > 0) {
        cardsWrap.append(...colIssues.map(issue => renderIssueCard(issue, repo)));
      } else {
        cardsWrap.append(el('p', { className: 'column-empty', textContent: 'No matching issues in this column' }));
      }
      return el('section', {
        className: 'board-column',
        'data-status': col.id,
        'aria-label': `${col.label} column`
      }, [
        el('header', { className: 'column-head' }, [
          el('h3', { className: 'column-title', textContent: col.label }),
          el('span', { className: 'column-count', textContent: String(colIssues.length) })
        ]),
        cardsWrap
      ]);
    }));
  }

  if (searchInput) {
    searchInput.maxLength = MAX_QUERY_LENGTH;
    searchInput.value = normalizeBoardQuery(state.query);
    searchInput.addEventListener('input', event => {
      const nextQuery = normalizeBoardQuery(event.target.value);
      if (event.target.value !== nextQuery) event.target.value = nextQuery;
      state.query = nextQuery;
      if (clearBtn) {
        clearBtn.hidden = !hasActiveFilters();
      }
      renderColumns();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      state.status = 'all';
      state.priority = 'all';
      state.area = 'all';
      state.pr = 'all';
      state.epic = 'all';
      state.query = '';
      if (searchInput) searchInput.value = '';
      syncFilterControls();
      renderColumns();
    });
  }

  if (sortSelect) {
    sortSelect.replaceChildren(...SORT_OPTIONS.map(opt => el('option', { value: opt.id, textContent: opt.label })));
    sortSelect.value = state.sort;
    sortSelect.addEventListener('change', event => {
      const next = event.target.value;
      state.sort = SORT_OPTIONS.some(opt => opt.id === next) ? next : DEFAULT_VIEW.sort;
      syncFilterControls();
      renderColumns();
    });
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const url = currentViewUrl();
      const clipboard = win?.navigator?.clipboard;
      if (!url || !clipboard || typeof clipboard.writeText !== 'function') {
        setCopyStatus(`Clipboard unavailable — copy this link manually: ${url || 'address bar URL'}`, false);
        return;
      }
      try {
        await clipboard.writeText(url);
        setCopyStatus('View link copied ✓', true);
      } catch {
        setCopyStatus(`Copy blocked — copy this link manually: ${url}`, false);
      }
    });
  }

  initFilterControls();
  renderColumns();
}

export async function initBoards(dataUrl = '../data/boards.json') {
  try {
    const response = await fetch(dataUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const snapshot = await response.json();
    renderBoardsApp(snapshot);
  } catch {
    renderBoardsApp({
      repo: DEFAULT_REPO,
      issues_url: DEFAULT_ISSUES_URL,
      source: 'unavailable',
      notice: 'Could not load the static boards snapshot. View live issues directly on GitHub.',
      generated_at: null,
      summary: { open_total: 0, epics: 0, total_upvotes: 0, by_status: {} },
      epics: [],
      issues: [],
      areas: []
    });
  }
}

if (typeof document !== 'undefined' && document.getElementById('board-columns')) {
  initBoards();
}
