import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const execFileAsync = promisify(execFile);

export const DEFAULT_REPO = 'Nishad94/Nishad94.github.io';
export const SCHEMA_VERSION = 'nishad.studio-boards.v1';
export const STATUS_COLUMNS = ['in-progress', 'ready', 'needs-review', 'blocked', 'untriaged'];

const STATUS_LABEL_MAP = new Map([
  ['status:in-progress', 'in-progress'],
  ['status:ready', 'ready'],
  ['status:needs-review', 'needs-review'],
  ['status:blocked', 'blocked']
]);

const PRIORITY_RANK = { p0: 0, p1: 1, p2: 2, p3: 3 };
const HEX_COLOR_RE = /^[0-9a-f]{6}$/i;

export function sanitizeText(value, maxLen = 280) {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd() + '…';
}

export function sanitizeGitHubUrl(rawUrl, repo = DEFAULT_REPO) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u0020\u007f\\]/.test(trimmed)) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') return null;
  if (parsed.username || parsed.password) return null;
  const repoPrefix = `/${repo.toLowerCase()}`;
  const pathLower = parsed.pathname.toLowerCase();
  if (pathLower !== repoPrefix && !pathLower.startsWith(`${repoPrefix}/`)) return null;
  return parsed.toString();
}

export function safeIsoTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function stripFencedCodeBlocks(markdown) {
  if (typeof markdown !== 'string') return '';
  const lines = markdown.split(/\r?\n/);
  const out = [];
  let fence = null;

  for (const line of lines) {
    if (!fence) {
      const openMatch = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (openMatch) {
        const marker = openMatch[1][0];
        const info = openMatch[2];
        // CommonMark §4.5: backtick fence info strings cannot contain backticks (inline code span instead).
        if (!(marker === '`' && info.includes('`'))) {
          fence = { marker, len: openMatch[1].length };
          out.push('');
          continue;
        }
      }
      out.push(line);
      continue;
    }

    const closeMatch = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
    if (closeMatch && closeMatch[1][0] === fence.marker && closeMatch[1].length >= fence.len) {
      fence = null;
    }
    out.push('');
  }

  return out.join('\n');
}

export function summarizeMarkdown(raw, maxLen = 220) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  let text = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|sub)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\((?:[^()]+|\([^()]*\))*\)/g, '$1')
    .replace(/\[([^\]]+)\]\((?:[^()]+|\([^()]*\))*\)/g, '$1');

  const lines = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^[-*_]{3,}$/.test(trimmed)) continue;
    if (/^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed)) continue;

    let line = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/^>\s*/, '')
      .replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\|(.*)\|$/, '$1')
      .replace(/\s*\|\s*/g, ' · ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,;:!?]|$)/g, '$1$2')
      .replace(/\s+/g, ' ')
      .trim();

    if (!line || line === '·') continue;
    lines.push(line);
    if (lines.join(' · ').length >= maxLen + 40) break;
  }

  return sanitizeText(lines.join(' · ').replace(/(?:\s*·\s*){2,}/g, ' · '), maxLen);
}

export function extractStatus(labels = []) {
  for (const label of labels) {
    const name = (typeof label === 'string' ? label : label?.name || '').trim().toLowerCase();
    if (STATUS_LABEL_MAP.has(name)) return STATUS_LABEL_MAP.get(name);
  }
  return 'untriaged';
}

export function extractPriority(labels = []) {
  for (const label of labels) {
    const name = (typeof label === 'string' ? label : label?.name || '').trim().toLowerCase();
    const match = name.match(/^priority:(p[0-3])$/);
    if (match) return match[1];
  }
  return null;
}

export function normalizeLabels(labels = []) {
  const seen = new Set();
  const normalized = [];
  for (const raw of Array.isArray(labels) ? labels : []) {
    const name = sanitizeText(typeof raw === 'string' ? raw : raw?.name || '', 48);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const rawColor = typeof raw === 'object' && raw ? String(raw.color || '').replace(/^#/, '') : '';
    const color = HEX_COLOR_RE.test(rawColor) ? rawColor.toLowerCase() : null;
    normalized.push({ name, color });
  }
  return normalized;
}

export function extractUpvotes(issue) {
  const raw = issue?.reactions?.['+1'] ?? issue?.reactions?.plus_one ?? 0;
  const count = Number(raw);
  return Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
}

export function parseChecklistSubIssues(body = '') {
  if (typeof body !== 'string' || !body.trim()) return [];
  const items = [];
  const seenNumbers = new Set();
  let inFence = false;

  for (const rawLine of body.split(/\r?\n/)) {
    if (/^\s*```/.test(rawLine)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = rawLine.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (!match) continue;
    const checked = match[1].toLowerCase() === 'x';
    const content = match[2].trim();
    const refMatch = content.match(/(?:^|\s)#(\d+)\b|https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/(\d+)\b/i);
    const number = refMatch ? Number(refMatch[1] || refMatch[2]) : null;
    if (number !== null) {
      if (seenNumbers.has(number)) continue;
      seenNumbers.add(number);
    }
    const cleanedTitle = summarizeMarkdown(
      content
        .replace(/^#\d+\s*[-:—–]?\s*/, '')
        .replace(/https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/\d+\s*/gi, ''),
      140
    );
    items.push({
      number,
      checked,
      title: cleanedTitle || (number !== null ? `Issue #${number}` : 'Checklist task')
    });
  }
  return items;
}

export function extractParentIssueNumber(issue, repo = DEFAULT_REPO) {
  const escapedRepo = repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parentUrl = typeof issue?.parent_issue_url === 'string' ? issue.parent_issue_url.trim() : '';
  if (parentUrl) {
    const apiMatch = parentUrl.match(new RegExp(`^https://api\\.github\\.com/repos/${escapedRepo}/issues/(\\d+)$`, 'i'));
    if (apiMatch) return Number(apiMatch[1]);
    const webMatch = parentUrl.match(new RegExp(`^https://github\\.com/${escapedRepo}/issues/(\\d+)$`, 'i'));
    if (webMatch) return Number(webMatch[1]);
  }
  const body = typeof issue?.body === 'string' ? issue.body : '';
  const bodyMatch = body.match(/\b(?:part of epic|parent epic|parent issue)\s*#(\d+)\b/i);
  if (bodyMatch) return Number(bodyMatch[1]);
  return null;
}

const TABLE_ETA_RE = /^\|\s*(?:(\*{1,2}|_{1,2})ETA\s*:?\1|ETA)\s*:?\s*\|\s*(.+?)\s*\|$/id;
const FIELD_ETA_RE = /^(?:>\s*)?(?:[-*•]\s+)?(?:(\*{1,3}|_{1,3})ETA\s*:\s*\1|(\*{1,3}|_{1,3})ETA\2\s*:|ETA\s*:)\s*(.+)$/id;
const INLINE_EMPHASIZED_ETA_RE =
  /(?<![A-Za-z0-9*])\*\*\*ETA\s*:\s*((?:[^*]|\*(?!\*\*))+?)\*\*\*(?!\*)|(?<![A-Za-z0-9*])\*\*ETA\s*:\s*((?:[^*]|\*(?!\*))+?)\*\*(?!\*)|(?<![A-Za-z0-9*])\*ETA\s*:\s*([^*]+?)\*(?!\*)|(?<![A-Za-z0-9_])__ETA\s*:\s*((?:[^_]|_(?!_))+?)__(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])_ETA\s*:\s*([^_]+?)_(?![A-Za-z0-9_])/gid;

// Replace CommonMark inline code spans (including multiline spans within a paragraph) with same-length
// placeholders while preserving \r and \n so line/column indices map 1:1 to the original text.
function maskInlineCodeSpans(text) {
  if (!text.includes('`')) return text;
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '`') {
      out += text[i++];
      continue;
    }
    let tickEnd = i;
    while (tickEnd < text.length && text[tickEnd] === '`') tickEnd++;
    const tickLen = tickEnd - i;
    let closeStart = -1;
    let j = tickEnd;
    while (j < text.length) {
      if (text[j] === '\n' || text[j] === '\r') {
        let k = j + (text[j] === '\r' && text[j + 1] === '\n' ? 2 : 1);
        while (k < text.length && (text[k] === ' ' || text[k] === '\t')) k++;
        if (k < text.length && (text[k] === '\n' || text[k] === '\r')) break;
        j++;
        continue;
      }
      if (text[j] !== '`') {
        j++;
        continue;
      }
      let runEnd = j;
      while (runEnd < text.length && text[runEnd] === '`') runEnd++;
      if (runEnd - j === tickLen) {
        closeStart = j;
        break;
      }
      j = runEnd;
    }
    if (closeStart !== -1) {
      const spanEnd = closeStart + tickLen;
      out += text.slice(i, spanEnd).replace(/[^\r\n]/g, '\uE000');
      i = spanEnd;
    } else {
      out += text.slice(i, tickEnd);
      i = tickEnd;
    }
  }
  return out;
}

function findEtaInText(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const unfenced = stripFencedCodeBlocks(text);
  const maskedText = maskInlineCodeSpans(unfenced).replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\r\n]/g, ' '));
  const rawLines = unfenced.split(/\r?\n/);
  const maskedLines = maskedText.split(/\r?\n/);

  for (let idx = 0; idx < rawLines.length; idx++) {
    const rawMasked = maskedLines[idx];
    const masked = rawMasked.trim();
    if (!masked) continue;
    const leadWs = rawMasked.length - rawMasked.trimStart().length;
    const line = rawLines[idx].slice(leadWs, leadWs + masked.length);

    const tableMatch = masked.match(TABLE_ETA_RE);
    if (tableMatch?.indices?.[2]) {
      const [start, end] = tableMatch.indices[2];
      const value = summarizeMarkdown(line.slice(start, end), 180);
      if (value) return value;
    }

    const fieldMatch = masked.match(FIELD_ETA_RE);
    if (fieldMatch?.indices?.[3]) {
      const [start, end] = fieldMatch.indices[3];
      const value = summarizeMarkdown(line.slice(start, end), 180);
      if (value) return value;
    }

    for (const inlineMatch of masked.matchAll(INLINE_EMPHASIZED_ETA_RE)) {
      const span = inlineMatch.indices?.slice(1).find(Boolean);
      if (!span) continue;
      const value = summarizeMarkdown(line.slice(span[0], span[1]), 180);
      if (value) return value;
    }
  }
  return null;
}

export function extractEta(commentBodies = [], issueBody = '') {
  const candidates = Array.isArray(commentBodies) ? commentBodies : [commentBodies];
  for (const text of candidates) {
    const found = findEtaInText(text);
    if (found) return found;
  }
  return findEtaInText(issueBody) || null;
}

function parseIssueNumberFromUrl(url) {
  if (typeof url !== 'string') return null;
  const match = url.match(/\/issues\/(\d+)(?:[?#]|$)/);
  return match ? Number(match[1]) : null;
}

export function computeSubIssueProgress(issue, { openIssuesByNumber = new Map(), linkedChildren = [], repo = DEFAULT_REPO } = {}) {
  const checklist = parseChecklistSubIssues(issue?.body || '');
  const summary = issue?.sub_issues_summary;
  const hasNativeSummary = Boolean(
    summary && typeof summary === 'object' && Number.isFinite(Number(summary.total)) && Number(summary.total) > 0
  );

  const mergedByNumber = new Map();
  const nonIssueChecklist = [];

  for (const item of checklist) {
    if (item.number !== null) {
      const openMatch = openIssuesByNumber.get(item.number);
      const done = item.checked;
      mergedByNumber.set(item.number, {
        number: item.number,
        title: openMatch ? openMatch.title : item.title,
        state: done ? 'closed' : (openMatch ? 'open' : 'unknown'),
        status: done ? 'done' : (openMatch ? openMatch.status : 'unknown'),
        url: openMatch ? openMatch.url : `https://github.com/${repo}/issues/${item.number}`
      });
    } else {
      nonIssueChecklist.push({
        number: null,
        title: item.title,
        state: item.checked ? 'closed' : 'open',
        status: item.checked ? 'done' : 'open',
        url: null
      });
    }
  }

  for (const child of linkedChildren) {
    if (!mergedByNumber.has(child.number)) {
      mergedByNumber.set(child.number, {
        number: child.number,
        title: child.title,
        state: child.state === 'closed' ? 'closed' : 'open',
        status: child.state === 'closed' ? 'done' : child.status,
        url: child.url
      });
    }
  }

  const subIssues = [
    ...[...mergedByNumber.values()].sort((a, b) => a.number - b.number),
    ...nonIssueChecklist
  ];

  let progress = null;
  if (hasNativeSummary) {
    const total = Math.max(0, Math.trunc(Number(summary.total)));
    const completed = Math.min(total, Math.max(0, Math.trunc(Number(summary.completed || 0))));
    const percentRaw = Number(summary.percent_completed);
    const percent = Number.isFinite(percentRaw)
      ? Math.min(100, Math.max(0, Math.round(percentRaw)))
      : (total > 0 ? Math.round((completed / total) * 100) : 0);
    progress = { completed, total, percent, source: 'github-sub-issues' };
  } else if (checklist.length > 0) {
    const total = checklist.length;
    const completed = checklist.filter(item => item.checked).length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    progress = { completed, total, percent, source: 'checklist' };
  } else if (linkedChildren.length > 0) {
    const total = linkedChildren.length;
    const completed = linkedChildren.filter(child => child.state === 'closed').length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    progress = { completed, total, percent, source: 'parent-links' };
  }

  if (!progress) return { progress: null, subIssues: [], breakdown: null };

  const breakdown = {
    done: progress.completed,
    'in-progress': 0,
    ready: 0,
    'needs-review': 0,
    blocked: 0,
    untriaged: 0
  };
  for (const child of subIssues) {
    if (child.state === 'open' && Object.hasOwn(breakdown, child.status)) {
      breakdown[child.status]++;
    }
  }

  return { progress, subIssues, breakdown };
}

function comparePriority(a, b) {
  const rankA = a.priority && Object.hasOwn(PRIORITY_RANK, a.priority) ? PRIORITY_RANK[a.priority] : 99;
  const rankB = b.priority && Object.hasOwn(PRIORITY_RANK, b.priority) ? PRIORITY_RANK[b.priority] : 99;
  return rankA - rankB;
}

function compareUpdatedDesc(a, b) {
  const tsA = a.updated_at ? Date.parse(a.updated_at) : 0;
  const tsB = b.updated_at ? Date.parse(b.updated_at) : 0;
  return tsB - tsA;
}

export function buildUnavailableSnapshot({
  repo = DEFAULT_REPO,
  reason = 'GitHub API was unreachable during build.',
  generatedAt = new Date().toISOString()
} = {}) {
  const safeRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ? repo : DEFAULT_REPO;
  const byStatus = Object.fromEntries(STATUS_COLUMNS.map(col => [col, 0]));
  return {
    schema: SCHEMA_VERSION,
    repo: safeRepo,
    issues_url: `https://github.com/${safeRepo}/issues`,
    source: 'unavailable',
    comments_partial: false,
    notice: sanitizeText(
      `Public GitHub issue snapshot unavailable during build (${reason}). View live issues directly on GitHub.`,
      260
    ),
    generated_at: safeIsoTimestamp(generatedAt) || new Date().toISOString(),
    summary: {
      open_total: 0,
      epics: 0,
      total_upvotes: 0,
      by_status: byStatus
    },
    epics: [],
    issues: [],
    areas: []
  };
}

export function buildBoardsSnapshot({
  issues = [],
  comments = [],
  repo = DEFAULT_REPO,
  source = 'github-api',
  notice = null,
  commentsPartial = false,
  generatedAt = new Date().toISOString()
} = {}) {
  const safeRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ? repo : DEFAULT_REPO;
  const commentsByIssue = new Map();

  for (const comment of Array.isArray(comments) ? comments : []) {
    if (!comment || typeof comment !== 'object') continue;
    const issueNum = Number(comment.issue_number) || parseIssueNumberFromUrl(comment.issue_url || comment.html_url);
    if (!Number.isInteger(issueNum) || issueNum <= 0) continue;
    const ts = safeIsoTimestamp(comment.updated_at || comment.created_at);
    const ms = ts ? Date.parse(ts) : 0;
    const list = commentsByIssue.get(issueNum) || [];
    list.push({ comment, ms, ts });
    commentsByIssue.set(issueNum, list);
  }
  for (const list of commentsByIssue.values()) {
    list.sort((a, b) => b.ms - a.ms);
  }

  const rawOpenIssues = (Array.isArray(issues) ? issues : [])
    .filter(item => item && typeof item === 'object' && !item.pull_request && (!item.state || String(item.state).toLowerCase() === 'open'))
    .filter(item => Number.isInteger(Number(item.number)) && Number(item.number) > 0);

  const prelimByNumber = new Map();
  const childrenByParent = new Map();

  for (const raw of rawOpenIssues) {
    const number = Math.trunc(Number(raw.number));
    const labels = normalizeLabels(raw.labels);
    const status = extractStatus(labels);
    const priority = extractPriority(labels);
    const url = sanitizeGitHubUrl(raw.html_url, safeRepo) || `https://github.com/${safeRepo}/issues/${number}`;
    const parentIssue = extractParentIssueNumber(raw, safeRepo);
    const assignees = Array.isArray(raw.assignees)
      ? [...new Set(raw.assignees.map(a => sanitizeText(typeof a === 'string' ? a : a?.login || '', 40)).filter(Boolean))]
      : [];
    const areaLabels = labels
      .map(l => l.name)
      .filter(name => !/^status:/i.test(name) && !/^priority:/i.test(name));

    const issueComments = commentsByIssue.get(number) || [];
    const latestComment = issueComments[0]?.comment || null;
    const commentSummary = latestComment ? summarizeMarkdown(latestComment.body || '', 220) : '';
    const bodySummary = summarizeMarkdown(raw.body || '', 200);

    let latestUpdate = null;
    if (latestComment && commentSummary) {
      latestUpdate = {
        kind: 'comment',
        summary: commentSummary,
        author: sanitizeText(latestComment.user?.login || '', 40) || null,
        updated_at: safeIsoTimestamp(latestComment.updated_at || latestComment.created_at) || safeIsoTimestamp(raw.updated_at),
        url: sanitizeGitHubUrl(latestComment.html_url, safeRepo) || url
      };
    } else if (bodySummary) {
      latestUpdate = {
        kind: 'issue',
        summary: bodySummary,
        author: sanitizeText(raw.user?.login || '', 40) || null,
        updated_at: safeIsoTimestamp(raw.updated_at || raw.created_at),
        url
      };
    }

    const eta = extractEta(issueComments.map(entry => entry.comment?.body || ''), raw.body || '');

    const record = {
      number,
      title: sanitizeText(raw.title || `Issue #${number}`, 200),
      url,
      state: 'open',
      status,
      priority,
      is_epic: labels.some(l => l.name.toLowerCase() === 'epic'),
      parent_issue: parentIssue && parentIssue !== number ? parentIssue : null,
      upvotes: extractUpvotes(raw),
      comments_count: Math.max(0, Math.trunc(Number(raw.comments) || 0)),
      labels,
      area_labels: areaLabels,
      assignees,
      eta,
      latest_update: latestUpdate,
      created_at: safeIsoTimestamp(raw.created_at),
      updated_at: safeIsoTimestamp(raw.updated_at || raw.created_at),
      _raw: raw
    };

    prelimByNumber.set(number, record);
    if (record.parent_issue) {
      const list = childrenByParent.get(record.parent_issue) || [];
      list.push(record);
      childrenByParent.set(record.parent_issue, list);
    }
  }

  const byStatus = Object.fromEntries(STATUS_COLUMNS.map(col => [col, 0]));
  const areaSet = new Set();
  const normalizedIssues = [];
  const epics = [];
  let totalUpvotes = 0;

  for (const record of prelimByNumber.values()) {
    const linkedChildren = childrenByParent.get(record.number) || [];
    const { progress, subIssues, breakdown } = computeSubIssueProgress(record._raw, {
      openIssuesByNumber: prelimByNumber,
      linkedChildren,
      repo: safeRepo
    });

    const isEpic = record.is_epic || linkedChildren.length > 0 || Boolean(
      record._raw?.sub_issues_summary && Number(record._raw.sub_issues_summary.total) > 0
    );

    const cleanIssue = {
      number: record.number,
      title: record.title,
      url: record.url,
      state: record.state,
      status: record.status,
      priority: record.priority,
      is_epic: isEpic,
      parent_issue: record.parent_issue,
      upvotes: record.upvotes,
      comments_count: record.comments_count,
      labels: record.labels,
      area_labels: record.area_labels,
      assignees: record.assignees,
      eta: record.eta,
      progress,
      latest_update: record.latest_update,
      created_at: record.created_at,
      updated_at: record.updated_at
    };

    normalizedIssues.push(cleanIssue);
    byStatus[cleanIssue.status] = (byStatus[cleanIssue.status] || 0) + 1;
    totalUpvotes += cleanIssue.upvotes;
    for (const area of cleanIssue.area_labels) areaSet.add(area);

    if (isEpic) {
      epics.push({
        ...cleanIssue,
        progress: progress || { completed: 0, total: 0, percent: 0, source: 'none' },
        breakdown: breakdown || { done: 0, 'in-progress': 0, ready: 0, 'needs-review': 0, blocked: 0, untriaged: 0 },
        sub_issues: subIssues
      });
    }
  }

  normalizedIssues.sort((a, b) =>
    comparePriority(a, b) ||
    (b.upvotes - a.upvotes) ||
    compareUpdatedDesc(a, b) ||
    (b.number - a.number)
  );

  epics.sort((a, b) =>
    (b.upvotes - a.upvotes) ||
    comparePriority(a, b) ||
    compareUpdatedDesc(a, b) ||
    (a.number - b.number)
  );

  const areas = [...areaSet].sort((a, b) => a.localeCompare(b));

  return {
    schema: SCHEMA_VERSION,
    repo: safeRepo,
    issues_url: `https://github.com/${safeRepo}/issues`,
    source: ['github-api', 'gh-cli', 'unavailable'].includes(source) ? source : 'github-api',
    comments_partial: Boolean(commentsPartial),
    notice: notice ? sanitizeText(notice, 260) : null,
    generated_at: safeIsoTimestamp(generatedAt) || new Date().toISOString(),
    summary: {
      open_total: normalizedIssues.length,
      epics: epics.length,
      total_upvotes: totalUpvotes,
      by_status: byStatus
    },
    epics,
    issues: normalizedIssues,
    areas
  };
}

const DEFAULT_PER_PAGE = 100;
const DEFAULT_MAX_PAGES = 20;
const GH_PAGE_MAX_BUFFER = 16 * 1024 * 1024;

function normalizePerPage(perPage) {
  const num = Math.trunc(Number(perPage));
  return Number.isFinite(num) && num > 0 ? Math.min(100, num) : DEFAULT_PER_PAGE;
}

function normalizeMaxPages(maxPages) {
  const num = Math.trunc(Number(maxPages));
  return Number.isFinite(num) && num > 0 ? num : DEFAULT_MAX_PAGES;
}

function describeFetchError(error) {
  if (!error) return 'request failed';
  if (error.code === 'PAGINATION_LIMIT') return 'pagination limit reached';
  if (error.code === 'INVALID_NEXT_LINK') return 'invalid continuation link';
  if (error.code === 'PAGE_SHIFT') return 'concurrent page shift';
  if (Number.isInteger(error.status) && error.status > 0) return `HTTP ${error.status}`;
  if (error.killed || error.code === 'ETIMEDOUT' || error.name === 'TimeoutError' || error.name === 'AbortError') {
    return 'request timed out';
  }
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'response buffer exceeded';
  if (typeof error.code === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(error.code)) return error.code;
  if (typeof error.name === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(error.name) && error.name !== 'Error') {
    return error.name;
  }
  return 'request failed';
}

function buildPartialCommentsNotice({ partialReason, pagesFetched }) {
  const detail = partialReason || 'request failed';
  if (pagesFetched > 0) {
    return `Comment enrichment is partial (${detail} after ${pagesFetched} page${pagesFetched === 1 ? '' : 's'}); some older updates or ETAs may be missing.`;
  }
  return `Comment enrichment is partial (${detail}); recent comment updates or ETAs may be missing.`;
}

function resolveNextLink(linkHeader) {
  if (typeof linkHeader !== 'string' || !linkHeader.trim()) {
    return { status: 'none', url: null };
  }
  for (const segment of linkHeader.split(/,\s*(?=<)/)) {
    const relMatch = segment.match(/<([^>]*)>\s*;(.*)$/);
    if (!relMatch) continue;
    const hasNextRel = /(?:^|;)\s*rel\s*=\s*(?:"(?:[^"]*\s)?next(?:\s[^"]*)?"|'(?:[^']*\s)?next(?:\s[^']*)?'|next(?=\s*;|\s*$))/i.test(relMatch[2]);
    if (!hasNextRel) continue;
    try {
      const parsed = new URL(relMatch[1].trim());
      if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'api.github.com' && !parsed.username && !parsed.password) {
        return { status: 'ok', url: parsed.toString() };
      }
      return { status: 'invalid', url: null };
    } catch {
      return { status: 'invalid', url: null };
    }
  }
  return { status: 'none', url: null };
}

export function parseNextLink(linkHeader) {
  const resolved = resolveNextLink(linkHeader);
  return resolved.status === 'ok' ? resolved.url : null;
}

export function parsePaginatedJsonPages(raw) {
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Unexpected paginated JSON payload');
  if (parsed.length === 0) return [];
  if (parsed.every(entry => Array.isArray(entry))) return parsed.flat();
  return parsed;
}

export function parseGhApiResponse(raw) {
  const text = typeof raw === 'string' ? raw : '';
  let rest = text;
  let linkHeader = '';
  let lastStatus = 200;

  while (/^HTTP\/\d(?:\.\d)?\s+\d{3}\b/i.test(rest)) {
    const sepMatch = rest.match(/\r?\n\r?\n/);
    if (!sepMatch) throw new Error('Malformed gh api HTTP header block');
    const headerBlock = rest.slice(0, sepMatch.index);
    rest = rest.slice(sepMatch.index + sepMatch[0].length);

    const lines = headerBlock.split(/\r?\n/);
    const statusMatch = lines[0].match(/^HTTP\/\d(?:\.\d)?\s+(\d{3})\b/i);
    lastStatus = statusMatch ? Number(statusMatch[1]) : 200;

    const links = [];
    for (const line of lines.slice(1)) {
      const match = line.match(/^link\s*:\s*(.+)$/i);
      if (match) links.push(match[1].trim());
    }
    linkHeader = links.join(', ');
  }

  if (lastStatus < 200 || lastStatus >= 300) {
    const err = new Error(`gh api HTTP ${lastStatus}`);
    err.status = lastStatus;
    throw err;
  }

  const payload = JSON.parse(rest.trim());
  if (!Array.isArray(payload)) throw new Error('Unexpected gh api array payload');
  return { payload, linkHeader };
}

function toGhApiRoute(urlString) {
  if (typeof urlString !== 'string' || !urlString) return null;
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'api.github.com' || parsed.username || parsed.password) {
      return null;
    }
    const route = `${parsed.pathname.replace(/^\/+/, '')}${parsed.search}`;
    return route && !route.startsWith('-') ? route : null;
  } catch {
    return null;
  }
}

function buildNextGhPageRoute(initialRoute, nextPage) {
  const urlObj = new URL(initialRoute, 'https://api.github.com/');
  urlObj.searchParams.set('page', String(nextPage));
  return `${urlObj.pathname.replace(/^\/+/, '')}${urlObj.search}`;
}

function getItemTimestampMs(item) {
  const ts = safeIsoTimestamp(item?.updated_at || item?.created_at);
  return ts ? Date.parse(ts) : 0;
}

function deduplicateItems(items) {
  const indexByKey = new Map();
  const result = [];
  let hasDuplicates = false;
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const key = item.id != null ? `id:${item.id}` : (item.number != null ? `num:${item.number}` : null);
    if (key) {
      if (indexByKey.has(key)) {
        hasDuplicates = true;
        const prevIdx = indexByKey.get(key);
        if (getItemTimestampMs(item) > getItemTimestampMs(result[prevIdx])) {
          result[prevIdx] = item;
        }
        continue;
      }
      indexByKey.set(key, result.length);
    }
    result.push(item);
  }
  return { items: result, hasDuplicates };
}

function getHeader(headers, name) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || '';
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) return String(value || '');
  }
  return '';
}

async function fetchAllPagesFromGitHubApi(initialUrl, {
  fetchImpl,
  token = '',
  timeoutMs = 8000,
  perPage = DEFAULT_PER_PAGE,
  maxPages = DEFAULT_MAX_PAGES,
  allowPartial = false
}) {
  const safePerPage = normalizePerPage(perPage);
  const safeMaxPages = normalizeMaxPages(maxPages);
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'nishad-ai-studio-boards'
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const collected = [];
  let nextUrl = initialUrl;
  let page = 1;
  let pagesFetched = 0;
  let partial = false;
  let partialReason = null;

  while (nextUrl && page <= safeMaxPages) {
    let response;
    let payload;
    try {
      response = await fetchImpl(nextUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) {
        const err = new Error(`GitHub API HTTP ${response.status}`);
        err.status = response.status;
        throw err;
      }
      payload = await response.json();
      if (!Array.isArray(payload)) throw new Error('Unexpected GitHub API array payload');
    } catch (error) {
      if (!allowPartial) throw error;
      partial = true;
      partialReason = describeFetchError(error);
      break;
    }

    collected.push(...payload);
    pagesFetched++;

    const linkHeader = getHeader(response.headers, 'link');
    if (linkHeader) {
      const nextLink = resolveNextLink(linkHeader);
      if (nextLink.status === 'invalid') {
        if (!allowPartial) {
          const err = new Error('GitHub API returned an invalid rel="next" continuation URL');
          err.code = 'INVALID_NEXT_LINK';
          throw err;
        }
        partial = true;
        partialReason = 'invalid continuation link';
        nextUrl = null;
        break;
      }
      nextUrl = nextLink.url;
    } else if (payload.length >= safePerPage) {
      const urlObj = new URL(initialUrl);
      urlObj.searchParams.set('page', String(page + 1));
      nextUrl = urlObj.toString();
    } else {
      nextUrl = null;
    }
    page++;
  }

  if (nextUrl && !partial) {
    if (!allowPartial) {
      const err = new Error(`GitHub API pagination exceeded maxPages (${safeMaxPages})`);
      err.code = 'PAGINATION_LIMIT';
      throw err;
    }
    partial = true;
    partialReason = `page limit (${safeMaxPages})`;
  }

  const { items, hasDuplicates } = deduplicateItems(collected);
  if (hasDuplicates) {
    if (!allowPartial) {
      const err = new Error('GitHub API pagination encountered overlapping item ID across pages');
      err.code = 'PAGE_SHIFT';
      throw err;
    }
    if (!partial) {
      partial = true;
      partialReason = 'concurrent page shift';
    }
  }

  return {
    items,
    partial,
    partialReason,
    pagesFetched
  };
}

async function fetchViaRestApi({ repo, fetchImpl, token = '', timeoutMs = 8000, perPage = DEFAULT_PER_PAGE, maxPages = DEFAULT_MAX_PAGES }) {
  const safePerPage = normalizePerPage(perPage);
  const base = `https://api.github.com/repos/${repo}`;
  const issuesUrl = `${base}/issues?state=open&per_page=${safePerPage}&sort=updated&direction=desc`;
  const commentsUrl = `${base}/issues/comments?sort=updated&direction=desc&per_page=${safePerPage}`;

  const { items: issues } = await fetchAllPagesFromGitHubApi(issuesUrl, {
    fetchImpl, token, timeoutMs, perPage: safePerPage, maxPages, allowPartial: false
  });
  const commentsResult = await fetchAllPagesFromGitHubApi(commentsUrl, {
    fetchImpl, token, timeoutMs, perPage: safePerPage, maxPages, allowPartial: true
  });

  return {
    issues,
    comments: commentsResult.items,
    commentsPartial: commentsResult.partial,
    notice: commentsResult.partial ? buildPartialCommentsNotice(commentsResult) : null
  };
}

async function fetchAllPagesFromGhCli(initialRoute, {
  execImpl,
  timeoutMs = 8000,
  perPage = DEFAULT_PER_PAGE,
  maxPages = DEFAULT_MAX_PAGES,
  allowPartial = false
}) {
  const safePerPage = normalizePerPage(perPage);
  const safeMaxPages = normalizeMaxPages(maxPages);

  const collected = [];
  let nextRoute = initialRoute;
  let page = 1;
  let pagesFetched = 0;
  let partial = false;
  let partialReason = null;

  while (nextRoute && page <= safeMaxPages) {
    let payload;
    let linkHeader;
    try {
      const { stdout } = await execImpl(
        'gh',
        ['api', '--hostname', 'github.com', '--include', nextRoute],
        { timeout: timeoutMs, maxBuffer: GH_PAGE_MAX_BUFFER, encoding: 'utf8' }
      );
      ({ payload, linkHeader } = parseGhApiResponse(stdout));
    } catch (error) {
      if (!allowPartial) throw error;
      partial = true;
      partialReason = describeFetchError(error);
      break;
    }

    collected.push(...payload);
    pagesFetched++;

    if (linkHeader) {
      const nextLink = resolveNextLink(linkHeader);
      if (nextLink.status === 'invalid') {
        if (!allowPartial) {
          const err = new Error('gh CLI returned an invalid rel="next" continuation URL');
          err.code = 'INVALID_NEXT_LINK';
          throw err;
        }
        partial = true;
        partialReason = 'invalid continuation link';
        nextRoute = null;
        break;
      }
      if (nextLink.status === 'ok') {
        const route = toGhApiRoute(nextLink.url);
        if (!route) {
          if (!allowPartial) {
            const err = new Error('gh CLI returned an invalid rel="next" continuation route');
            err.code = 'INVALID_NEXT_LINK';
            throw err;
          }
          partial = true;
          partialReason = 'invalid continuation link';
          nextRoute = null;
          break;
        }
        nextRoute = route;
      } else {
        nextRoute = null;
      }
    } else if (payload.length >= safePerPage) {
      nextRoute = buildNextGhPageRoute(initialRoute, page + 1);
    } else {
      nextRoute = null;
    }
    page++;
  }

  if (nextRoute && !partial) {
    if (!allowPartial) {
      const err = new Error(`gh CLI pagination exceeded maxPages (${safeMaxPages})`);
      err.code = 'PAGINATION_LIMIT';
      throw err;
    }
    partial = true;
    partialReason = `page limit (${safeMaxPages})`;
  }

  const { items, hasDuplicates } = deduplicateItems(collected);
  if (hasDuplicates) {
    if (!allowPartial) {
      const err = new Error('gh CLI pagination encountered overlapping item ID across pages');
      err.code = 'PAGE_SHIFT';
      throw err;
    }
    if (!partial) {
      partial = true;
      partialReason = 'concurrent page shift';
    }
  }

  return {
    items,
    partial,
    partialReason,
    pagesFetched
  };
}

async function fetchViaGhCli({ repo, execImpl, timeoutMs = 8000, perPage = DEFAULT_PER_PAGE, maxPages = DEFAULT_MAX_PAGES }) {
  const safePerPage = normalizePerPage(perPage);
  const issuesRoute = `repos/${repo}/issues?state=open&per_page=${safePerPage}&sort=updated&direction=desc&page=1`;
  const commentsRoute = `repos/${repo}/issues/comments?sort=updated&direction=desc&per_page=${safePerPage}&page=1`;

  const { items: issues } = await fetchAllPagesFromGhCli(issuesRoute, {
    execImpl, timeoutMs, perPage: safePerPage, maxPages, allowPartial: false
  });
  const commentsResult = await fetchAllPagesFromGhCli(commentsRoute, {
    execImpl, timeoutMs, perPage: safePerPage, maxPages, allowPartial: true
  });

  return {
    issues,
    comments: commentsResult.items,
    commentsPartial: commentsResult.partial,
    notice: commentsResult.partial ? buildPartialCommentsNotice(commentsResult) : null
  };
}

export async function fetchBoardsSnapshot({
  repo = DEFAULT_REPO,
  fetchImpl = globalThis.fetch,
  execImpl = execFileAsync,
  env = process.env,
  timeoutMs = 8000,
  perPage = DEFAULT_PER_PAGE,
  maxPages = DEFAULT_MAX_PAGES,
  now = () => new Date().toISOString()
} = {}) {
  const generatedAt = now();
  const safeRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ? repo : DEFAULT_REPO;
  if (env?.STUDIO_BOARDS_OFFLINE === '1') {
    return buildUnavailableSnapshot({
      repo: safeRepo,
      reason: 'offline mode enabled',
      generatedAt
    });
  }

  const token = (env?.GH_TOKEN || env?.GITHUB_TOKEN || '').trim();
  const errors = [];

  if (token && typeof fetchImpl === 'function') {
    try {
      const { issues, comments, commentsPartial, notice } = await fetchViaRestApi({
        repo: safeRepo, fetchImpl, token, timeoutMs, perPage, maxPages
      });
      return buildBoardsSnapshot({
        issues, comments, repo: safeRepo, source: 'github-api', notice, commentsPartial, generatedAt
      });
    } catch (error) {
      errors.push(`authenticated API: ${describeFetchError(error)}`);
    }
  }

  if (typeof execImpl === 'function') {
    try {
      const { issues, comments, commentsPartial, notice } = await fetchViaGhCli({
        repo: safeRepo, execImpl, timeoutMs, perPage, maxPages
      });
      return buildBoardsSnapshot({
        issues, comments, repo: safeRepo, source: 'gh-cli', notice, commentsPartial, generatedAt
      });
    } catch (error) {
      errors.push(`gh CLI: ${describeFetchError(error)}`);
    }
  }

  if (typeof fetchImpl === 'function') {
    try {
      const { issues, comments, commentsPartial, notice } = await fetchViaRestApi({
        repo: safeRepo, fetchImpl, token: '', timeoutMs, perPage, maxPages
      });
      return buildBoardsSnapshot({
        issues, comments, repo: safeRepo, source: 'github-api', notice, commentsPartial, generatedAt
      });
    } catch (error) {
      errors.push(`public API: ${describeFetchError(error)}`);
    }
  }

  return buildUnavailableSnapshot({
    repo: safeRepo,
    reason: errors.join('; ') || 'no GitHub data source available',
    generatedAt
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const snapshot = await fetchBoardsSnapshot();
  console.log(JSON.stringify({
    schema: snapshot.schema,
    source: snapshot.source,
    open_total: snapshot.summary.open_total,
    epics: snapshot.summary.epics,
    total_upvotes: snapshot.summary.total_upvotes,
    notice: snapshot.notice
  }, null, 2));
}
