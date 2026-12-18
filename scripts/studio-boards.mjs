import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import MarkdownIt from 'markdown-it';

const execFileAsync = promisify(execFile);
const etaMarkdown = new MarkdownIt({ html: true, linkify: false });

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
  if (!markdown.includes('```') && !markdown.includes('~~~')) return markdown;
  const lines = markdown.split(/\r?\n/);
  const tokens = etaMarkdown.parse(markdown, {});
  for (const token of tokens) {
    if (token.type !== 'fence' || !Array.isArray(token.map)) continue;
    const [start, end] = token.map;
    for (let lineIdx = Math.max(0, start); lineIdx < Math.min(lines.length, end); lineIdx++) {
      lines[lineIdx] = '';
    }
  }
  return lines.join('\n');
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

function findMatchingClose(tokens, openIdx) {
  const openType = tokens[openIdx].type;
  const closeType = openType.replace(/_open$/, '_close');
  let depth = 0;
  for (let i = openIdx; i < tokens.length; i++) {
    if (tokens[i].type === openType) depth++;
    else if (tokens[i].type === closeType) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function buildCloseIndexMap(tokens) {
  const closeByOpen = new Map();
  const stacks = new Map();
  for (let i = 0; i < tokens.length; i++) {
    const type = tokens[i].type;
    if (type.endsWith('_open')) {
      const base = type.slice(0, -5);
      let stack = stacks.get(base);
      if (!stack) {
        stack = [];
        stacks.set(base, stack);
      }
      stack.push(i);
    } else if (type.endsWith('_close')) {
      const base = type.slice(0, -6);
      const stack = stacks.get(base);
      if (stack && stack.length) {
        closeByOpen.set(stack.pop(), i);
      }
    }
  }
  return closeByOpen;
}

function tokensToPlainText(tokens, start = 0, end = tokens ? tokens.length : 0, prefix = '') {
  let out = prefix;
  let strikeDepth = 0;
  for (let i = start; i < end; i++) {
    const token = tokens[i];
    if (token.type === 's_open') {
      strikeDepth++;
      continue;
    }
    if (token.type === 's_close') {
      strikeDepth = Math.max(0, strikeDepth - 1);
      continue;
    }
    if (strikeDepth > 0) continue;
    if (token.type === 'text' || token.type === 'code_inline') {
      out += token.content;
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      out += ' ';
    } else if (token.type === 'image') {
      out += token.children ? tokensToPlainText(token.children) : (token.content || '');
    }
  }
  const cleaned = sanitizeText(out, 180);
  if (!cleaned || /^[-*_]{3,}$/.test(cleaned)) return '';
  return cleaned;
}

function classifyEtaLabelText(text) {
  if (typeof text !== 'string') return null;
  if (/^ETA\s*:$/i.test(text)) return 'with-colon';
  if (/^ETA$/i.test(text)) return 'bare';
  return null;
}

function extractEtaLabelKind(tokens) {
  let out = '';
  let strikeDepth = 0;
  for (const token of tokens || []) {
    if (token.type === 's_open') {
      strikeDepth++;
      continue;
    }
    if (token.type === 's_close') {
      strikeDepth = Math.max(0, strikeDepth - 1);
      continue;
    }
    if (strikeDepth > 0) return null;
    if (token.type === 'code_inline' || token.type === 'image') return null;
    if (token.type === 'text') {
      out += token.content;
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      out += ' ';
    }
  }
  return classifyEtaLabelText(out.trim());
}

function getSpanEtaLabelText(tokens, start, end, closeByOpen, labelMemo) {
  let out = '';
  for (let i = start; i < end; i++) {
    const t = tokens[i];
    if (t.type === 'html_inline') continue;
    if (t.type === 's_open' || t.type === 'code_inline' || t.type === 'image') return null;
    if (t.type === 'strong_open' || t.type === 'em_open') {
      const nestedClose = closeByOpen.get(i);
      if (nestedClose === undefined || nestedClose >= end) return null;
      let nestedText;
      if (labelMemo.has(i)) {
        nestedText = labelMemo.get(i);
      } else {
        nestedText = getSpanEtaLabelText(tokens, i + 1, nestedClose, closeByOpen, labelMemo);
        labelMemo.set(i, nestedText);
      }
      if (nestedText === null) return null;
      out += nestedText;
      i = nestedClose;
      if (out.replace(/\s+/g, ' ').trim().length > 5) return null;
      continue;
    }
    if (t.type === 'text') {
      out += t.content;
      if (out.replace(/\s+/g, ' ').trim().length > 5) return null;
    } else if (t.type === 'softbreak' || t.type === 'hardbreak') {
      out += ' ';
    }
  }
  const trimmed = out.replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  if (/^ETA\s*:?$/i.test(trimmed)) return trimmed;
  return null;
}

function getCachedSpanEtaLabelText(tokens, openPos, closePos, closeByOpen, labelMemo) {
  if (labelMemo.has(openPos)) return labelMemo.get(openPos);
  const labelText = getSpanEtaLabelText(tokens, openPos + 1, closePos, closeByOpen, labelMemo);
  labelMemo.set(openPos, labelText);
  return labelText;
}

function extractAfterColonValue(tokens, start, end) {
  let a = start;
  while (a < end && (tokens[a].type === 'html_inline' || (tokens[a].type === 'text' && !tokens[a].content))) {
    a++;
  }
  if (a >= end || tokens[a].type !== 'text') return null;
  const colonMatch = tokens[a].content.match(/^\s*:\s*([\s\S]*)$/);
  if (!colonMatch) return null;
  return tokensToPlainText(tokens, a + 1, end, colonMatch[1]) || null;
}

function extractBoundedEmphasizedEta(children, openPos, closeByOpen, etaMemo, labelMemo) {
  if (etaMemo.has(openPos)) return etaMemo.get(openPos);

  const closePos = closeByOpen.get(openPos);
  if (closePos === undefined) {
    etaMemo.set(openPos, null);
    return null;
  }

  let result = null;
  let i = openPos + 1;
  while (i < closePos) {
    const t = children[i];
    if (t.type === 'html_inline' || (t.type === 'text' && !t.content.trim())) {
      i++;
      continue;
    }
    if (t.type === 'strong_open' || t.type === 'em_open') {
      const nestedClose = closeByOpen.get(i);
      if (nestedClose !== undefined && nestedClose < closePos) {
        // Check the tighter nested emphasis span first so "***ETA: Unknown.** Trailing.*" stays bounded.
        const nestedEta = extractBoundedEmphasizedEta(children, i, closeByOpen, etaMemo, labelMemo);
        if (nestedEta) {
          result = nestedEta;
          break;
        }
        // Enclosing-span fallback when the nested span is a label-only prefix (e.g. "***ETA:** Unknown*").
        const labelText = getCachedSpanEtaLabelText(children, i, nestedClose, closeByOpen, labelMemo);
        const labelKind = classifyEtaLabelText(labelText);
        if (labelKind === 'with-colon') {
          result = tokensToPlainText(children, nestedClose + 1, closePos) || null;
          break;
        }
        if (labelKind === 'bare') {
          result = extractAfterColonValue(children, nestedClose + 1, closePos);
          break;
        }
        if (labelText === '') {
          i = nestedClose + 1;
          continue;
        }
      }
      break;
    }
    if (t.type === 'text') {
      const match = t.content.match(/^\s*ETA\s*:\s*([\s\S]*)$/i);
      if (match) {
        result = tokensToPlainText(children, i + 1, closePos, match[1]) || null;
      }
    }
    break;
  }

  etaMemo.set(openPos, result);
  return result;
}

function extractStandalonePipeRowEta(lineTokens) {
  const nonEmpty = lineTokens.filter(t => t.type !== 'html_inline' && !(t.type === 'text' && !t.content));
  if (!nonEmpty.length) return null;
  const first = nonEmpty[0];
  const last = nonEmpty[nonEmpty.length - 1];
  if (first.type !== 'text' || !first.content.trimStart().startsWith('|')) return null;
  if (last.type !== 'text' || !last.content.trimEnd().endsWith('|')) return null;

  // Split only text tokens on '|' so pipes inside code_inline spans stay intact.
  const cells = [[]];
  for (const token of lineTokens) {
    if (token.type !== 'text') {
      cells[cells.length - 1].push(token);
      continue;
    }
    const parts = token.content.split('|');
    for (let p = 0; p < parts.length; p++) {
      if (p > 0) cells.push([]);
      if (parts[p]) cells[cells.length - 1].push({ type: 'text', content: parts[p] });
    }
  }
  cells.shift();
  cells.pop();
  if (cells.length < 2) return null;

  if (!extractEtaLabelKind(cells[0])) return null;
  const values = cells.slice(1).map(cell => tokensToPlainText(cell)).filter(Boolean);
  return sanitizeText(values.join(' · '), 180) || null;
}

const FIELD_LABEL_STEM_RE = /^[A-Za-z][A-Za-z0-9 /&_-]{0,38}$/;
const LEADING_METADATA_FIELD_LABELS = new Set([
  'area',
  'assignee',
  'assignees',
  'blocker',
  'blockers',
  'blockers / decisions needed',
  'branch',
  'commit',
  'commits',
  'decision',
  'decisions',
  'decisions needed',
  'dependencies',
  'dependency',
  'eta',
  'evidence',
  'issue',
  'issues',
  'link',
  'links',
  'next',
  'next step',
  'next steps',
  'open issues',
  'owner',
  'owners',
  'pr',
  'pr / commit',
  'prs',
  'priority',
  'progress',
  'reviewer',
  'reviewers',
  'risk',
  'risks',
  'scope',
  'state',
  'status',
  'summary',
  'tracking',
  'verification'
]);

function buildFieldLabelCache(tokens, closeByOpen) {
  const spanTextByOpen = new Map();
  const stack = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'strong_open' || t.type === 'em_open') {
      const closePos = closeByOpen.get(i);
      if (closePos !== undefined) {
        stack.push({ openPos: i, closePos, text: '', valid: true });
      } else if (stack.length) {
        stack[stack.length - 1].valid = false;
      }
      continue;
    }
    if (t.type === 'strong_close' || t.type === 'em_close') {
      if (stack.length && stack[stack.length - 1].closePos === i) {
        const frame = stack.pop();
        spanTextByOpen.set(frame.openPos, frame.valid ? frame.text : null);
        if (stack.length) {
          const parent = stack[stack.length - 1];
          if (!frame.valid) {
            parent.valid = false;
          } else if (parent.valid) {
            if (parent.text.length + frame.text.length > 48) {
              parent.valid = false;
            } else {
              parent.text += frame.text;
            }
          }
        }
      } else if (stack.length) {
        stack[stack.length - 1].valid = false;
      }
      continue;
    }
    if (t.type === 'html_inline') continue;
    if (!stack.length) continue;
    const top = stack[stack.length - 1];
    if (t.type === 'text') {
      if (top.valid) {
        if (top.text.length + t.content.length > 48) {
          top.valid = false;
        } else {
          top.text += t.content;
        }
      }
    } else {
      top.valid = false;
    }
  }

  const nextSignificant = new Int32Array(tokens.length);
  let nextIdx = tokens.length;
  for (let i = tokens.length - 1; i >= 0; i--) {
    nextSignificant[i] = nextIdx;
    const t = tokens[i];
    if (t.type !== 'html_inline' && !(t.type === 'text' && !t.content)) {
      nextIdx = i;
    }
  }

  return { spanTextByOpen, nextSignificant };
}

function getEmphasizedFieldLabelStem(tokens, openPos, closePos, limit, fieldLabelCache) {
  const raw = fieldLabelCache.spanTextByOpen.get(openPos);
  if (typeof raw !== 'string') return null;
  const label = raw.replace(/\s+/g, ' ').trim();
  if (!label) return null;
  if (label.endsWith(':')) {
    const stem = label.slice(0, -1).trim();
    return FIELD_LABEL_STEM_RE.test(stem) ? stem : null;
  }
  if (!FIELD_LABEL_STEM_RE.test(label)) return null;
  const next = fieldLabelCache.nextSignificant[closePos];
  return next < limit && tokens[next].type === 'text' && /^\s*:/.test(tokens[next].content)
    ? label
    : null;
}

function stripTrailingFieldSeparator(text) {
  let end = text.length;
  while (end > 0) {
    while (end > 0 && /\s/.test(text[end - 1])) end--;
    if (end === 0) break;
    const ch = text[end - 1];
    if (ch === ',' || ch === ';' || ch === '·' || ch === '•' || ch === '|' || ch === '—' || ch === '–') {
      end--;
      continue;
    }
    if (ch === '-' && end >= 2 && /\s/.test(text[end - 2])) {
      end--;
      continue;
    }
    break;
  }
  return text.slice(0, end);
}

function scanTextForSegmentBoundary(str, parenDepth, prevEndedWithWs, atEnd) {
  let depth = parenDepth;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '(') {
      depth++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth > 0) continue;
    if (ch === '·' || ch === '•' || ch === '|') {
      const prevWs = i > 0 ? /\s/.test(str[i - 1]) : prevEndedWithWs;
      const nextWs = i + 1 < str.length ? /\s/.test(str[i + 1]) : atEnd;
      if (prevWs && nextWs) {
        return { text: str.slice(0, i), stopped: true, parenDepth: depth };
      }
    }
  }
  return { text: str, stopped: false, parenDepth: depth };
}

function extractFieldEtaValue(tokens, start, end, closeByOpen, fieldLabelMemo, initialText = '') {
  let out = '';
  let hasValue = false;
  let strikeDepth = 0;
  let parenDepth = 0;
  let linkDepth = 0;
  let prevEndedWithWs = true;
  let stoppedAtBoundary = false;

  if (initialText) {
    const scanned = scanTextForSegmentBoundary(initialText, parenDepth, prevEndedWithWs, start >= end);
    out += scanned.text;
    parenDepth = scanned.parenDepth;
    if (scanned.text) {
      if (!hasValue && /\S/.test(scanned.text)) hasValue = true;
      prevEndedWithWs = /\s/.test(scanned.text[scanned.text.length - 1]);
    }
    if (scanned.stopped) stoppedAtBoundary = true;
  }

  for (let i = start; i < end && !stoppedAtBoundary; i++) {
    const token = tokens[i];
    if (token.type === 's_open') {
      strikeDepth++;
      continue;
    }
    if (token.type === 's_close') {
      strikeDepth = Math.max(0, strikeDepth - 1);
      continue;
    }
    if (strikeDepth > 0) continue;

    if (token.type === 'link_open') {
      linkDepth++;
      continue;
    }
    if (token.type === 'link_close') {
      linkDepth = Math.max(0, linkDepth - 1);
      continue;
    }

    if ((token.type === 'strong_open' || token.type === 'em_open') && parenDepth === 0 && linkDepth === 0) {
      const closePos = closeByOpen.get(i);
      if (closePos !== undefined && closePos < end) {
        const lastChar = out.length ? out[out.length - 1] : '';
        if (!lastChar || !/[A-Za-z0-9]/.test(lastChar)) {
          if (!fieldLabelMemo.cache) {
            fieldLabelMemo.cache = buildFieldLabelCache(tokens, closeByOpen);
          }
          const fieldStem = getEmphasizedFieldLabelStem(tokens, i, closePos, end, fieldLabelMemo.cache);
          if (fieldStem && (hasValue || LEADING_METADATA_FIELD_LABELS.has(fieldStem.toLowerCase()))) {
            stoppedAtBoundary = true;
            break;
          }
        }
      }
      continue;
    }

    if (token.type === 'text') {
      if (!token.content) continue;
      if (linkDepth > 0) {
        out += token.content;
        if (!hasValue && /\S/.test(token.content)) hasValue = true;
        prevEndedWithWs = /\s/.test(token.content[token.content.length - 1]);
        continue;
      }
      const scanned = scanTextForSegmentBoundary(token.content, parenDepth, prevEndedWithWs, i + 1 >= end);
      out += scanned.text;
      parenDepth = scanned.parenDepth;
      if (scanned.text) {
        if (!hasValue && /\S/.test(scanned.text)) hasValue = true;
        prevEndedWithWs = /\s/.test(scanned.text[scanned.text.length - 1]);
      }
      if (scanned.stopped) {
        stoppedAtBoundary = true;
        break;
      }
    } else if (token.type === 'code_inline') {
      out += token.content;
      if (token.content) {
        if (!hasValue && /\S/.test(token.content)) hasValue = true;
        prevEndedWithWs = /\s/.test(token.content[token.content.length - 1]);
      }
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      out += ' ';
      prevEndedWithWs = true;
    } else if (token.type === 'image') {
      const alt = token.children ? tokensToPlainText(token.children) : (token.content || '');
      out += alt;
      if (alt) {
        if (!hasValue && /\S/.test(alt)) hasValue = true;
        prevEndedWithWs = /\s/.test(alt[alt.length - 1]);
      }
    }
  }

  if (stoppedAtBoundary) {
    out = stripTrailingFieldSeparator(out);
  }
  const cleaned = sanitizeText(out, 180);
  if (!cleaned || /^[-*_]{3,}$/.test(cleaned)) return null;
  return cleaned;
}

function extractAfterColonFieldEtaValue(tokens, start, end, closeByOpen, fieldLabelMemo) {
  let a = start;
  while (a < end && (tokens[a].type === 'html_inline' || (tokens[a].type === 'text' && !tokens[a].content))) {
    a++;
  }
  if (a >= end || tokens[a].type !== 'text') return null;
  const colonMatch = tokens[a].content.match(/^\s*:\s*([\s\S]*)$/);
  if (!colonMatch) return null;
  return extractFieldEtaValue(tokens, a + 1, end, closeByOpen, fieldLabelMemo, colonMatch[1]);
}

function extractMidlineEmphasizedFieldEta(children, openPos, closePos, limit, closeByOpen, labelMemo, fieldLabelMemo) {
  if (closePos === undefined || closePos >= limit) return null;
  const labelText = getCachedSpanEtaLabelText(children, openPos, closePos, closeByOpen, labelMemo);
  const labelKind = classifyEtaLabelText(labelText);
  if (!labelKind) return null;
  if (labelKind === 'with-colon') {
    return extractFieldEtaValue(children, closePos + 1, limit, closeByOpen, fieldLabelMemo);
  }
  return extractAfterColonFieldEtaValue(children, closePos + 1, limit, closeByOpen, fieldLabelMemo);
}

function extractStartOfLineFieldEta(children, start, end, closeByOpen, labelMemo, fieldLabelMemo) {
  let idx = start;
  let strikeDepth = 0;
  while (idx < end) {
    const t = children[idx];
    if (t.type === 's_open') {
      strikeDepth++;
      idx++;
      continue;
    }
    if (t.type === 's_close') {
      strikeDepth = Math.max(0, strikeDepth - 1);
      idx++;
      continue;
    }
    if (t.type === 'html_inline') {
      idx++;
      continue;
    }
    if (t.type === 'text') {
      const stripped = t.content.replace(/^\s*(?:•\s+)?/, '');
      if (!stripped) {
        idx++;
        continue;
      }
      if (strikeDepth > 0) return null;
      const plainMatch = stripped.match(/^ETA\s*:\s*([\s\S]*)$/i);
      if (plainMatch) {
        return extractFieldEtaValue(children, idx + 1, end, closeByOpen, fieldLabelMemo, plainMatch[1]);
      }
      return null;
    }
    if (strikeDepth > 0) return null;
    if (t.type === 'strong_open' || t.type === 'em_open') {
      const closeIdx = closeByOpen.get(idx);
      if (closeIdx === undefined || closeIdx >= end) return null;
      const labelText = getCachedSpanEtaLabelText(children, idx, closeIdx, closeByOpen, labelMemo);
      const labelKind = classifyEtaLabelText(labelText);
      if (!labelKind) return null;
      if (labelKind === 'with-colon') {
        return extractFieldEtaValue(children, closeIdx + 1, end, closeByOpen, fieldLabelMemo);
      }
      return extractAfterColonFieldEtaValue(children, closeIdx + 1, end, closeByOpen, fieldLabelMemo);
    }
    return null;
  }
  return null;
}

function findEtaInInline(inlineToken) {
  const children = inlineToken?.children;
  if (!Array.isArray(children) || !children.length) return null;

  const closeByOpen = buildCloseIndexMap(children);
  const etaMemo = new Map();
  const labelMemo = new Map();
  const fieldLabelMemo = { cache: null };

  const lines = [];
  let lineStart = 0;
  for (let i = 0; i < children.length; i++) {
    if (children[i].type === 'softbreak' || children[i].type === 'hardbreak') {
      lines.push([lineStart, i]);
      lineStart = i + 1;
    }
  }
  lines.push([lineStart, children.length]);

  let strikeDepth = 0;
  const enclosingCloseStack = [];
  for (const [start, end] of lines) {
    if (strikeDepth === 0) {
      const pipeEta = extractStandalonePipeRowEta(children.slice(start, end));
      if (pipeEta) return pipeEta;

      const lineLimit = enclosingCloseStack.length
        ? Math.min(end, enclosingCloseStack[enclosingCloseStack.length - 1])
        : end;
      const fieldEta = extractStartOfLineFieldEta(children, start, lineLimit, closeByOpen, labelMemo, fieldLabelMemo);
      if (fieldEta) return fieldEta;
    }

    let prevEndsWithAlnum = false;
    for (let pos = start; pos < end; pos++) {
      const token = children[pos];
      if (token.type === 's_open') {
        strikeDepth++;
        prevEndsWithAlnum = false;
        continue;
      }
      if (token.type === 's_close') {
        strikeDepth = Math.max(0, strikeDepth - 1);
        prevEndsWithAlnum = false;
        continue;
      }
      if (token.type === 'html_inline') continue;
      if (token.type === 'text') {
        if (token.content) prevEndsWithAlnum = /[A-Za-z0-9]/.test(token.content[token.content.length - 1]);
        continue;
      }
      if (token.type === 'strong_open' || token.type === 'em_open') {
        const closePos = closeByOpen.get(pos);
        if (strikeDepth === 0 && !prevEndsWithAlnum && !etaMemo.has(pos)) {
          const value = extractBoundedEmphasizedEta(children, pos, closeByOpen, etaMemo, labelMemo);
          if (value) return value;
          const enclosingLimit = enclosingCloseStack.length
            ? Math.min(end, enclosingCloseStack[enclosingCloseStack.length - 1])
            : end;
          const midlineValue = extractMidlineEmphasizedFieldEta(
            children,
            pos,
            closePos,
            enclosingLimit,
            closeByOpen,
            labelMemo,
            fieldLabelMemo
          );
          if (midlineValue) return midlineValue;
        }
        if (closePos !== undefined) enclosingCloseStack.push(closePos);
        continue;
      }
      if (token.type === 'link_open') {
        const closePos = closeByOpen.get(pos);
        if (closePos !== undefined) enclosingCloseStack.push(closePos);
        prevEndsWithAlnum = false;
        continue;
      }
      if (token.type === 'strong_close' || token.type === 'em_close') {
        while (enclosingCloseStack.length && enclosingCloseStack[enclosingCloseStack.length - 1] <= pos) {
          enclosingCloseStack.pop();
        }
        continue;
      }
      if (token.type === 'link_close') {
        while (enclosingCloseStack.length && enclosingCloseStack[enclosingCloseStack.length - 1] <= pos) {
          enclosingCloseStack.pop();
        }
        prevEndsWithAlnum = false;
        continue;
      }
      prevEndsWithAlnum = false;
    }
  }
  return null;
}

function findEtaInTokens(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    if (token.type === 'fence' || token.type === 'code_block') continue;

    // Type-2 HTML comment blocks may carry visible trailing Markdown after '-->' on the closing line.
    if (token.type === 'html_block') {
      if (token.content.trimStart().startsWith('<!--')) {
        let rest = token.content;
        while (/^\s*<!--/.test(rest)) {
          rest = rest.replace(/^\s*<!--[\s\S]*?(?:-->|$)/, '');
        }
        const trimmedRest = rest.trim();
        if (trimmedRest && trimmedRest !== token.content.trim()) {
          const found = findEtaInTokens(etaMarkdown.parse(trimmedRest, {}));
          if (found) return found;
        }
      }
      continue;
    }

    if (token.type === 'table_open') {
      const tableEnd = findMatchingClose(tokens, i);
      const limit = tableEnd === -1 ? tokens.length : tableEnd;
      for (let r = i + 1; r < limit; r++) {
        if (tokens[r].type !== 'tr_open') continue;
        const rowEnd = findMatchingClose(tokens, r);
        const rowLimit = rowEnd === -1 ? limit : rowEnd;
        const cells = [];
        for (let c = r + 1; c < rowLimit; c++) {
          if (tokens[c].type === 'th_open' || tokens[c].type === 'td_open') {
            const cellEnd = findMatchingClose(tokens, c);
            const cellLimit = cellEnd === -1 ? rowLimit : cellEnd;
            let cellInline = null;
            for (let k = c + 1; k < cellLimit; k++) {
              if (tokens[k].type === 'inline') {
                cellInline = tokens[k];
                break;
              }
            }
            cells.push(cellInline);
            if (cellEnd !== -1) c = cellEnd;
          }
        }
        if (cells.length >= 2 && cells[0] && extractEtaLabelKind(cells[0].children)) {
          const values = cells
            .slice(1)
            .map(cell => tokensToPlainText(cell?.children || []))
            .filter(Boolean);
          const value = sanitizeText(values.join(' · '), 180);
          if (value) return value;
        }
        for (const cell of cells) {
          if (!cell) continue;
          const inlineEta = findEtaInInline(cell);
          if (inlineEta) return inlineEta;
        }
        if (rowEnd !== -1) r = rowEnd;
      }
      if (tableEnd !== -1) i = tableEnd;
      continue;
    }

    if (token.type === 'inline') {
      const found = findEtaInInline(token);
      if (found) return found;
    }
  }
  return null;
}

function findEtaInText(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  return findEtaInTokens(etaMarkdown.parse(text, {}));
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

const MAX_LINKED_PRS_PER_ISSUE = 5;
const MAX_PR_SCAN_CHARS = 20000;
const ISSUE_LINK_SENTINEL = ' \u001f ';

const ISSUE_LINK_KEYWORD_SRC =
  '(?:(?:closes|closed|close|fixes|fixed|fix|resolves|resolved|resolve|' +
  'relates[ \\t]+to|related[ \\t]+to|references|refs|addresses|' +
  'part[ \\t]+of|implements|tracks|requested[ \\t]+in)(?:[ \\t]+(?:issues?|epics?))?|' +
  'related[ \\t]+(?:epics?|issues?))';

const ISSUE_LINK_KEYWORD_RE = new RegExp(`\\b(?:${ISSUE_LINK_KEYWORD_SRC})\\b`, 'gi');
const LINK_KEYWORD_ONLY_RE = new RegExp(`^(?:${ISSUE_LINK_KEYWORD_SRC})[ \\t]*:?$`, 'i');
const LINK_KEYWORD_WITH_REF_RE = new RegExp(
  `\\b(?:${ISSUE_LINK_KEYWORD_SRC})\\b[\\s\\S]*(?:#\\d{1,7}\\b|https://github\\.com/[^\\s]+/issues/\\d{1,7}\\b)`,
  'i'
);
const LINK_INNER_REF_RE = /(?:https:\/\/github\.com\/[^\s)]+\/issues\/\d{1,7}(?:[?#][^\s,;)\]}]*)?|(?:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)?#\d{1,7}\b)/gi;
const ANY_GITHUB_ISSUE_URL_RE =
  /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*)\/issues\/(\d{1,7})(?:[?#][^\s]*)?$/i;
const STICKY_ANY_ISSUE_REF_RE =
  /(?:https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*)\/issues\/(\d{1,7})(?:[?#][^\s,;)\]}]*)?(?=$|[\s.,;:!?)\]}])|([A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*)#(\d{1,7})\b|#(\d{1,7})\b)/iy;
const FIRST_REF_SEP_RE = /(?:[ \t]*:[ \t]*|[ \t]+)/y;
const LIST_REF_SEP_RE = /(?:[ \t]*,[ \t]*(?:(?:and|&)[ \t]+)?|[ \t]+(?:and|&)[ \t]+|[ \t]+)/iy;
const NEGATION_BEFORE_KEYWORD_RE =
  /(?:^|[^\w'])(?:no[ \t]+longer|(?:not|doesn['’]t|don['’]t|didn['’]t|won['’]t|can['’]t|cannot|shouldn['’]t|wouldn['’]t|isn['’]t|aren['’]t)(?:[ \t]+yet)?|no|never|without)[ \t]+$/i;
const SKIP_BEFORE_BARE_TITLE_REF_RE =
  /(?:^|[^\w'])(?:pr|pull[ \t]+request)[ \t]*:?[ \t]+$|(?:^|[^\w'])(?:no[ \t]+longer|not|unlike|excluding|except|without)[ \t]+$/i;

const SUPPRESSED_HTML_TAGS = new Set([
  'code', 'pre', 'del', 's', 'strike', 'script', 'style',
  'textarea', 'template', 'noscript', 'svg', 'title'
]);
const RAW_TEXT_HTML_TAGS = new Set(['script', 'style', 'textarea', 'title']);
const VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr'
]);
const BLOCK_BOUNDARY_HTML_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'br', 'caption', 'dd',
  'details', 'dialog', 'div', 'dl', 'dt', 'fieldset', 'figcaption',
  'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'hgroup', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'section',
  'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul'
]);
const NAMED_HTML_ENTITIES = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
  rsquo: '’'
};

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function decodeHtmlText(raw) {
  if (typeof raw !== 'string' || !raw.includes('&')) return raw || '';
  return raw.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (match, dec, hex, named) => {
    if (dec !== undefined) {
      const code = Number.parseInt(dec, 10);
      if (!etaMarkdown.utils.isValidEntityCode(code)) return match;
      return code === 0xa0 ? ' ' : etaMarkdown.utils.fromCodePoint(code);
    }
    if (hex !== undefined) {
      const code = Number.parseInt(hex, 16);
      if (!etaMarkdown.utils.isValidEntityCode(code)) return match;
      return code === 0xa0 ? ' ' : etaMarkdown.utils.fromCodePoint(code);
    }
    const key = named.toLowerCase();
    return Object.hasOwn(NAMED_HTML_ENTITIES, key) ? NAMED_HTML_ENTITIES[key] : match;
  });
}

function isHtmlSuppressed(openTags) {
  return openTags.some(entry => entry.suppressed);
}

function popHtmlTag(openTags, tagName) {
  for (let i = openTags.length - 1; i >= 0; i--) {
    if (openTags[i].tag === tagName) {
      openTags.length = i;
      return true;
    }
  }
  return false;
}

function scanHtmlTag(html, start) {
  const len = html.length;
  if (start + 1 >= len || html[start] !== '<') return null;

  if (html.startsWith('<!--', start)) {
    if (html[start + 4] === '>') return { kind: 'comment', end: start + 5 };
    if (html.startsWith('->', start + 4)) return { kind: 'comment', end: start + 6 };
    const closeIdx = html.indexOf('-->', start + 4);
    return { kind: 'comment', end: closeIdx === -1 ? len : closeIdx + 3 };
  }

  if (html.startsWith('<![CDATA[', start)) {
    const closeIdx = html.indexOf(']]>', start + 9);
    return { kind: 'ignore', end: closeIdx === -1 ? len : closeIdx + 3 };
  }

  if (html[start + 1] === '?') {
    const closeIdx = html.indexOf('?>', start + 2);
    return { kind: 'ignore', end: closeIdx === -1 ? len : closeIdx + 2 };
  }

  if (html[start + 1] === '!' && /[A-Za-z]/.test(html[start + 2] || '')) {
    let pos = start + 2;
    let quote = '';
    while (pos < len) {
      const ch = html[pos++];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        return { kind: 'ignore', end: pos };
      }
    }
    return { kind: 'ignore', end: len };
  }

  if (html[start + 1] === '/') {
    const nameStart = start + 2;
    if (nameStart >= len || !/[A-Za-z]/.test(html[nameStart])) return null;
    let pos = nameStart + 1;
    while (pos < len && /[A-Za-z0-9-]/.test(html[pos])) pos++;
    const tag = html.slice(nameStart, pos).toLowerCase();
    while (pos < len && /\s/.test(html[pos])) pos++;
    if (pos >= len || html[pos] !== '>') return null;
    return { kind: 'close', tag, end: pos + 1 };
  }

  if (!/[A-Za-z]/.test(html[start + 1])) return null;
  let pos = start + 2;
  while (pos < len && /[A-Za-z0-9-]/.test(html[pos])) pos++;
  const tag = html.slice(start + 1, pos).toLowerCase();
  if (pos >= len || !/[\s/>]/.test(html[pos])) return null;

  let hidden = false;
  let href = '';
  let selfClosing = false;

  while (pos < len) {
    while (pos < len && /\s/.test(html[pos])) pos++;
    if (pos >= len) return null;
    if (html[pos] === '>') {
      return { kind: 'open', tag, hidden, href, selfClosing, end: pos + 1 };
    }
    if (html[pos] === '/') {
      let afterSlash = pos + 1;
      while (afterSlash < len && /\s/.test(html[afterSlash])) afterSlash++;
      if (afterSlash < len && html[afterSlash] === '>') {
        selfClosing = true;
        return { kind: 'open', tag, hidden, href, selfClosing, end: afterSlash + 1 };
      }
      pos++;
      continue;
    }

    const attrStart = pos;
    while (pos < len && !/[\s=/>"'<]/.test(html[pos])) pos++;
    if (pos === attrStart) {
      pos++;
      continue;
    }
    const attrName = html.slice(attrStart, pos).toLowerCase();
    while (pos < len && /\s/.test(html[pos])) pos++;

    let attrVal = '';
    if (pos < len && html[pos] === '=') {
      pos++;
      while (pos < len && /\s/.test(html[pos])) pos++;
      if (pos < len && (html[pos] === '"' || html[pos] === "'")) {
        const quote = html[pos++];
        const valStart = pos;
        while (pos < len && html[pos] !== quote) pos++;
        if (pos >= len) return null;
        attrVal = html.slice(valStart, pos);
        pos++;
      } else {
        const valStart = pos;
        while (pos < len && !/[\s>"'`<]/.test(html[pos])) {
          if (html[pos] === '/' && html[pos + 1] === '>') break;
          pos++;
        }
        attrVal = html.slice(valStart, pos);
      }
    }

    if (attrName === 'hidden') {
      hidden = true;
    } else if (attrName === 'href' && !href) {
      href = decodeHtmlText(attrVal).trim();
    }
  }
  return null;
}

function stripLeadingHtmlComments(content) {
  let pos = 0;
  let stripped = false;
  while (pos < content.length) {
    while (pos < content.length && /\s/.test(content[pos])) pos++;
    if (!content.startsWith('<!--', pos)) break;
    const parsed = scanHtmlTag(content, pos);
    if (!parsed || parsed.kind !== 'comment') break;
    pos = parsed.end;
    stripped = true;
  }
  return stripped ? content.slice(pos) : null;
}

function findClosingHtmlAnchor(tokens, openIdx) {
  let depth = 1;
  for (let j = openIdx + 1; j < tokens.length; j++) {
    if (tokens[j].type !== 'html_inline') continue;
    const parsed = scanHtmlTag(tokens[j].content || '', 0);
    if (!parsed) continue;
    if (parsed.kind === 'open' && parsed.tag === 'a' && !parsed.selfClosing) {
      depth++;
    } else if (parsed.kind === 'close' && parsed.tag === 'a') {
      depth--;
      if (depth === 0) return j;
    }
  }
  return -1;
}

function formatLinkProse(href, inner, sameRepoIssueUrlRe, safeRepo) {
  const sameMatch = href ? href.match(sameRepoIssueUrlRe) : null;
  if (sameMatch) {
    const canonicalUrl = `https://github.com/${safeRepo}/issues/${sameMatch[1]}`;
    if (inner && LINK_KEYWORD_ONLY_RE.test(inner)) {
      return `${inner} ${canonicalUrl}`;
    }
    if (inner && LINK_KEYWORD_WITH_REF_RE.test(inner)) {
      return inner.replace(LINK_INNER_REF_RE, canonicalUrl);
    }
    return canonicalUrl;
  }
  const foreignMatch = href ? href.match(ANY_GITHUB_ISSUE_URL_RE) : null;
  if (foreignMatch) {
    return `https://github.com/${foreignMatch[1]}/issues/${foreignMatch[2]}`;
  }
  return ISSUE_LINK_SENTINEL;
}

function startActiveAnchor(htmlState, href, currentOut) {
  const lastNl = currentOut.lastIndexOf('\n');
  const prefix = lastNl === -1 ? currentOut : currentOut.slice(lastNl + 1);
  const remainingOut = lastNl === -1 ? '' : currentOut.slice(0, lastNl + 1);
  htmlState.activeAnchor = {
    href,
    depth: 1,
    prefix,
    inner: '',
    startOpenLen: htmlState.openTags.length
  };
  htmlState.openTags.push({ tag: 'a', suppressed: false });
  return remainingOut;
}

function flushActiveAnchor(htmlState, sameRepoIssueUrlRe, safeRepo) {
  const anchor = htmlState.activeAnchor;
  if (!anchor) return '';
  htmlState.activeAnchor = null;
  const formatted = formatLinkProse(
    anchor.href,
    anchor.inner.trim(),
    sameRepoIssueUrlRe,
    safeRepo
  );
  return `${anchor.prefix}${formatted}`;
}

function inlineTokensToProse(
  children,
  sameRepoIssueUrlRe,
  safeRepo,
  htmlState = { openTags: [], activeAnchor: null }
) {
  const outerOpenTags = htmlState.openTags;
  let out = '';
  let strikeDepth = 0;
  const localOpenTags = [];
  const list = Array.isArray(children) ? children : [];
  const isSuppressed = () =>
    strikeDepth > 0 || isHtmlSuppressed(outerOpenTags) || isHtmlSuppressed(localOpenTags);
  const append = value => {
    if (!value) return;
    if (htmlState.activeAnchor) {
      htmlState.activeAnchor.inner += value;
    } else {
      out += value;
    }
  };

  if (htmlState.activeAnchor && htmlState.activeAnchor.inner && !htmlState.activeAnchor.inner.endsWith('\n')) {
    htmlState.activeAnchor.inner += '\n';
  }

  for (let i = 0; i < list.length; i++) {
    const token = list[i];
    if (token.type === 's_open') {
      if (!isSuppressed()) append(ISSUE_LINK_SENTINEL);
      strikeDepth++;
      continue;
    }
    if (token.type === 's_close') {
      strikeDepth = Math.max(0, strikeDepth - 1);
      continue;
    }
    if (token.type === 'html_inline') {
      const parsed = scanHtmlTag(token.content || '', 0);
      if (!parsed || parsed.kind === 'comment' || parsed.kind === 'ignore') {
        continue;
      }
      if (parsed.kind === 'close') {
        if (htmlState.activeAnchor && parsed.tag === 'a') {
          if (!popHtmlTag(localOpenTags, 'a')) {
            popHtmlTag(outerOpenTags, 'a');
          }
          htmlState.activeAnchor.depth--;
          if (htmlState.activeAnchor.depth === 0) {
            localOpenTags.length = 0;
            out += flushActiveAnchor(htmlState, sameRepoIssueUrlRe, safeRepo);
          }
          continue;
        }
        if (!popHtmlTag(localOpenTags, parsed.tag)) {
          popHtmlTag(outerOpenTags, parsed.tag);
          if (htmlState.activeAnchor && outerOpenTags.length <= htmlState.activeAnchor.startOpenLen) {
            localOpenTags.length = 0;
            out += flushActiveAnchor(htmlState, sameRepoIssueUrlRe, safeRepo);
          }
        }
        if (!isSuppressed() && BLOCK_BOUNDARY_HTML_TAGS.has(parsed.tag)) {
          append('\n');
        }
        continue;
      }

      const wasSuppressed = isSuppressed();
      const tagSuppressed = parsed.hidden || SUPPRESSED_HTML_TAGS.has(parsed.tag);
      if (tagSuppressed) {
        if (!wasSuppressed) append(ISSUE_LINK_SENTINEL);
        if (!parsed.selfClosing && !VOID_HTML_TAGS.has(parsed.tag)) {
          localOpenTags.push({ tag: parsed.tag, suppressed: true });
        }
        continue;
      }
      if (wasSuppressed) {
        if (!parsed.selfClosing && !VOID_HTML_TAGS.has(parsed.tag)) {
          localOpenTags.push({ tag: parsed.tag, suppressed: false });
        }
        continue;
      }
      if (parsed.tag === 'a') {
        if (parsed.selfClosing) {
          append(formatLinkProse(parsed.href, '', sameRepoIssueUrlRe, safeRepo));
        } else if (htmlState.activeAnchor) {
          htmlState.activeAnchor.depth++;
          outerOpenTags.push({ tag: 'a', suppressed: false });
        } else {
          const closeIdx = findClosingHtmlAnchor(list, i);
          if (closeIdx !== -1) {
            const inner = inlineTokensToProse(
              list.slice(i + 1, closeIdx),
              sameRepoIssueUrlRe,
              safeRepo,
              { openTags: [...outerOpenTags], activeAnchor: null }
            ).trim();
            append(formatLinkProse(parsed.href, inner, sameRepoIssueUrlRe, safeRepo));
            i = closeIdx;
          } else {
            out = startActiveAnchor(htmlState, parsed.href, out);
          }
        }
        continue;
      }
      if (parsed.tag === 'img' || parsed.tag === 'input') {
        append(ISSUE_LINK_SENTINEL);
        continue;
      }
      if (BLOCK_BOUNDARY_HTML_TAGS.has(parsed.tag)) {
        append('\n');
      }
      if (!parsed.selfClosing && !VOID_HTML_TAGS.has(parsed.tag)) {
        localOpenTags.push({ tag: parsed.tag, suppressed: false });
      }
      continue;
    }
    if (isSuppressed()) continue;

    if (token.type === 'code_inline' || token.type === 'image') {
      append(ISSUE_LINK_SENTINEL);
      continue;
    }
    if (token.type === 'softbreak') {
      append(' ');
      continue;
    }
    if (token.type === 'hardbreak') {
      append('\n');
      continue;
    }
    if (token.type === 'link_open') {
      const closeIdx = findMatchingClose(list, i);
      const href = typeof token.attrGet === 'function' ? (token.attrGet('href') || '').trim() : '';
      const inner = closeIdx !== -1
        ? inlineTokensToProse(
          list.slice(i + 1, closeIdx),
          sameRepoIssueUrlRe,
          safeRepo,
          { openTags: [...outerOpenTags], activeAnchor: null }
        ).trim()
        : '';
      append(formatLinkProse(href, inner, sameRepoIssueUrlRe, safeRepo));
      if (closeIdx !== -1) i = closeIdx;
      continue;
    }
    if (token.type === 'text') {
      append(token.content);
    }
  }
  return out;
}

function extractProseFromHtmlBlock(html, sameRepoIssueUrlRe, safeRepo, htmlState) {
  const openTags = htmlState.openTags;
  let out = '';
  let pos = 0;

  const append = value => {
    if (!value) return;
    if (htmlState.activeAnchor) {
      htmlState.activeAnchor.inner += value;
    } else {
      out += value;
    }
  };

  const emitText = rawText => {
    if (!rawText || isHtmlSuppressed(openTags)) return;
    const decoded = decodeHtmlText(rawText).replace(/[\r\n]+/g, ' ');
    if (decoded) append(decoded);
  };

  while (pos < html.length) {
    const ltIdx = html.indexOf('<', pos);
    if (ltIdx === -1) {
      emitText(html.slice(pos));
      break;
    }
    if (ltIdx > pos) {
      emitText(html.slice(pos, ltIdx));
    }

    const parsed = scanHtmlTag(html, ltIdx);
    if (!parsed) {
      emitText('<');
      pos = ltIdx + 1;
      continue;
    }
    pos = parsed.end;

    if (parsed.kind === 'comment' || parsed.kind === 'ignore') {
      continue;
    }

    if (parsed.kind === 'close') {
      if (htmlState.activeAnchor && parsed.tag === 'a') {
        popHtmlTag(openTags, 'a');
        htmlState.activeAnchor.depth--;
        if (htmlState.activeAnchor.depth === 0) {
          out += flushActiveAnchor(htmlState, sameRepoIssueUrlRe, safeRepo);
        }
        continue;
      }
      popHtmlTag(openTags, parsed.tag);
      if (htmlState.activeAnchor && openTags.length <= htmlState.activeAnchor.startOpenLen) {
        out += flushActiveAnchor(htmlState, sameRepoIssueUrlRe, safeRepo);
      }
      if (!isHtmlSuppressed(openTags) && BLOCK_BOUNDARY_HTML_TAGS.has(parsed.tag)) {
        append('\n');
      }
      continue;
    }

    const wasSuppressed = isHtmlSuppressed(openTags);
    const tagSuppressed = parsed.hidden || SUPPRESSED_HTML_TAGS.has(parsed.tag);

    if (RAW_TEXT_HTML_TAGS.has(parsed.tag) && !parsed.selfClosing) {
      if (!wasSuppressed) append(ISSUE_LINK_SENTINEL);
      const closeRe = new RegExp(`<\\/${parsed.tag}\\s*>`, 'gi');
      closeRe.lastIndex = pos;
      const closeMatch = closeRe.exec(html);
      if (closeMatch) {
        pos = closeRe.lastIndex;
      } else {
        openTags.push({ tag: parsed.tag, suppressed: true });
        pos = html.length;
      }
      continue;
    }

    if (tagSuppressed) {
      if (!wasSuppressed) append(ISSUE_LINK_SENTINEL);
      if (!parsed.selfClosing && !VOID_HTML_TAGS.has(parsed.tag)) {
        openTags.push({ tag: parsed.tag, suppressed: true });
      }
      continue;
    }

    if (wasSuppressed) {
      if (!parsed.selfClosing && !VOID_HTML_TAGS.has(parsed.tag)) {
        openTags.push({ tag: parsed.tag, suppressed: false });
      }
      continue;
    }

    if (parsed.tag === 'a') {
      if (parsed.selfClosing) {
        append(formatLinkProse(parsed.href, '', sameRepoIssueUrlRe, safeRepo));
      } else if (htmlState.activeAnchor) {
        htmlState.activeAnchor.depth++;
        openTags.push({ tag: 'a', suppressed: false });
      } else {
        out = startActiveAnchor(htmlState, parsed.href, out);
      }
      continue;
    }

    if (parsed.tag === 'img' || parsed.tag === 'input') {
      append(ISSUE_LINK_SENTINEL);
      continue;
    }

    if (BLOCK_BOUNDARY_HTML_TAGS.has(parsed.tag)) {
      append('\n');
    }

    if (!parsed.selfClosing && !VOID_HTML_TAGS.has(parsed.tag)) {
      openTags.push({ tag: parsed.tag, suppressed: false });
    }
  }

  return out;
}

function extractProseLinesFromTokens(
  tokens,
  sameRepoIssueUrlRe,
  safeRepo,
  lines = [],
  depth = 0,
  htmlState = { openTags: [], activeAnchor: null }
) {
  for (const token of tokens || []) {
    if (token.type === 'fence' || token.type === 'code_block') {
      if (htmlState.activeAnchor) {
        htmlState.activeAnchor.inner += ISSUE_LINK_SENTINEL;
      } else {
        lines.push(ISSUE_LINK_SENTINEL);
      }
      continue;
    }
    if (token.type === 'html_block') {
      const content = token.content || '';
      if (depth < 4 && !isHtmlSuppressed(htmlState.openTags)) {
        const afterLeadingComments = stripLeadingHtmlComments(content);
        if (afterLeadingComments !== null) {
          const trimmedRest = afterLeadingComments.trim();
          if (trimmedRest && trimmedRest !== content.trim()) {
            extractProseLinesFromTokens(
              etaMarkdown.parse(trimmedRest, {}),
              sameRepoIssueUrlRe,
              safeRepo,
              lines,
              depth + 1,
              htmlState
            );
          }
          continue;
        }
      }
      const prose = extractProseFromHtmlBlock(content, sameRepoIssueUrlRe, safeRepo, htmlState);
      if (prose) {
        for (const subline of prose.split('\n')) {
          if (subline) lines.push(subline);
        }
      }
      continue;
    }
    if (token.type === 'inline') {
      const prose = inlineTokensToProse(token.children, sameRepoIssueUrlRe, safeRepo, htmlState);
      if (prose) {
        for (const subline of prose.split('\n')) {
          if (subline) lines.push(subline);
        }
      }
    }
  }
  if (depth === 0 && htmlState.activeAnchor) {
    popHtmlTag(htmlState.openTags, 'a');
    const trailing = flushActiveAnchor(htmlState, sameRepoIssueUrlRe, safeRepo);
    if (trailing) {
      for (const subline of trailing.split('\n')) {
        if (subline) lines.push(subline);
      }
    }
  }
  return lines;
}

function matchAnyIssueRefAt(line, pos, safeRepoLower) {
  STICKY_ANY_ISSUE_REF_RE.lastIndex = pos;
  const match = STICKY_ANY_ISSUE_REF_RE.exec(line);
  if (!match) return null;
  const nextPos = STICKY_ANY_ISSUE_REF_RE.lastIndex;
  if (match[1] !== undefined) {
    const num = match[1].toLowerCase() === safeRepoLower ? Number(match[2]) : null;
    return { num: Number.isInteger(num) && num > 0 ? num : null, nextPos };
  }
  if (match[3] !== undefined) {
    const num = match[3].toLowerCase() === safeRepoLower ? Number(match[4]) : null;
    return { num: Number.isInteger(num) && num > 0 ? num : null, nextPos };
  }
  const num = Number(match[5]);
  return Number.isInteger(num) && num > 0 ? { num, nextPos } : null;
}

function consumeIssueRefList(line, startPos, safeRepoLower) {
  let pos = startPos;
  const wrapped = line[pos] === '(';
  if (wrapped) {
    pos++;
    while (pos < line.length && (line[pos] === ' ' || line[pos] === '\t')) pos++;
  }

  const firstRef = matchAnyIssueRefAt(line, pos, safeRepoLower);
  if (!firstRef) return null;

  pos = firstRef.nextPos;
  const nums = [];
  if (firstRef.num !== null) nums.push(firstRef.num);

  while (pos < line.length) {
    LIST_REF_SEP_RE.lastIndex = pos;
    const sepMatch = LIST_REF_SEP_RE.exec(line);
    if (!sepMatch) break;
    const nextRef = matchAnyIssueRefAt(line, LIST_REF_SEP_RE.lastIndex, safeRepoLower);
    if (!nextRef) break;
    if (nextRef.num !== null) nums.push(nextRef.num);
    pos = nextRef.nextPos;
  }

  if (wrapped) {
    while (pos < line.length && (line[pos] === ' ' || line[pos] === '\t')) pos++;
    if (line[pos] !== ')') return null;
    pos++;
  }

  return { nums, nextPos: pos };
}

export function extractReferencedIssueNumbers(text, repo = DEFAULT_REPO, { allowBareRefs = false } = {}) {
  if (typeof text !== 'string' || !text) return [];
  const safeRepo = typeof repo === 'string' && repo.trim() ? repo.trim() : DEFAULT_REPO;
  const safeRepoLower = safeRepo.toLowerCase();
  const escapedRepo = escapeRegExp(safeRepo);
  const sameRepoIssueUrlRe = new RegExp(`^https://github\\.com/${escapedRepo}/issues/(\\d{1,7})(?:[?#][^\\s]*)?$`, 'i');

  const sliced = text.slice(0, MAX_PR_SCAN_CHARS);
  const normalizedInput = allowBareRefs ? sliced.trim() : sliced;
  const lines = extractProseLinesFromTokens(etaMarkdown.parse(normalizedInput, {}), sameRepoIssueUrlRe, safeRepo);
  const found = new Set();

  for (const line of lines) {
    if (!line || (!line.includes('#') && !/\/issues\/\d/i.test(line))) continue;

    // 1. Explicit GitHub closing keywords and tracking/relation phrases.
    const keywordRe = new RegExp(ISSUE_LINK_KEYWORD_RE.source, 'gi');
    const negatedRanges = [];
    let kwMatch;
    while ((kwMatch = keywordRe.exec(line)) !== null) {
      if (kwMatch.index > 0 && line[kwMatch.index - 1] === '-') continue;
      const negated = NEGATION_BEFORE_KEYWORD_RE.test(line.slice(0, kwMatch.index));

      FIRST_REF_SEP_RE.lastIndex = kwMatch.index + kwMatch[0].length;
      const firstSep = FIRST_REF_SEP_RE.exec(line);
      if (!firstSep) continue;

      const listMatch = consumeIssueRefList(line, FIRST_REF_SEP_RE.lastIndex, safeRepoLower);
      if (!listMatch) continue;

      if (negated) {
        negatedRanges.push([kwMatch.index, listMatch.nextPos]);
      } else {
        for (const num of listMatch.nums) found.add(num);
      }
      keywordRe.lastIndex = listMatch.nextPos;
    }

    // 2. Explicit issue references in PR titles (e.g. "(#77)", "#74", repo#77, or full repo issue URL).
    if (allowBareRefs) {
      const bareShortRe = /(?:^|[^\w/&#])#(\d{1,7})\b/g;
      const bareRepoRe = new RegExp(`(?:^|[^\\w/&#.-])${escapedRepo}#(\\d{1,7})\\b`, 'gi');
      const bareUrlRe = new RegExp(
        `https://github\\.com/${escapedRepo}/issues/(\\d{1,7})(?:[?#][^\\s,;\\)\\]}]*)?(?=$|[\\s.,;:!?\\)\\]}])`,
        'gi'
      );
      const repoPrefixLower = `${safeRepoLower}#`;
      for (const re of [bareShortRe, bareRepoRe, bareUrlRe]) {
        let match;
        while ((match = re.exec(line)) !== null) {
          const refStart =
            (re === bareShortRe && !match[0].startsWith('#')) ||
            (re === bareRepoRe && !match[0].toLowerCase().startsWith(repoPrefixLower))
              ? match.index + 1
              : match.index;
          if (negatedRanges.some(([start, end]) => refStart >= start && refStart < end)) continue;
          if (SKIP_BEFORE_BARE_TITLE_REF_RE.test(line.slice(0, refStart))) continue;
          const num = Number(match[1]);
          if (Number.isInteger(num) && num > 0) found.add(num);
        }
      }
    }
  }
  return [...found].sort((a, b) => a - b);
}

export function normalizePullRequest(raw, repo = DEFAULT_REPO) {
  if (!raw || typeof raw !== 'object') return null;
  const number = Math.trunc(Number(raw.number));
  if (!Number.isInteger(number) || number <= 0) return null;
  if (raw.state && String(raw.state).toLowerCase() !== 'open') return null;
  const url = sanitizeGitHubUrl(raw.html_url, repo);
  if (!url) return null;
  const expectedPath = `/${repo}/pull/${number}`.toLowerCase();
  if (new URL(url).pathname.toLowerCase() !== expectedPath) return null;
  return {
    number,
    url,
    title: sanitizeText(raw.title || `PR #${number}`, 160),
    is_draft: raw.draft === true,
    is_uber_feature: normalizeLabels(raw.labels).some(l => l.name.toLowerCase() === 'uber-feature')
  };
}

export function buildLinkedPrsByIssue(pullRequests = [], repo = DEFAULT_REPO) {
  const byIssue = new Map();
  for (const raw of Array.isArray(pullRequests) ? pullRequests : []) {
    const pr = normalizePullRequest(raw, repo);
    if (!pr) continue;
    const issueNums = new Set();
    if (typeof raw.title === 'string' && raw.title) {
      for (const issueNum of extractReferencedIssueNumbers(raw.title, repo, { allowBareRefs: true })) {
        issueNums.add(issueNum);
      }
    }
    if (typeof raw.body === 'string' && raw.body) {
      for (const issueNum of extractReferencedIssueNumbers(raw.body, repo)) {
        issueNums.add(issueNum);
      }
    }
    for (const issueNum of issueNums) {
      if (issueNum === pr.number) continue;
      const list = byIssue.get(issueNum) || [];
      if (!list.some(existing => existing.number === pr.number)) list.push(pr);
      byIssue.set(issueNum, list);
    }
  }
  for (const [issueNum, list] of byIssue) {
    byIssue.set(issueNum, list.sort((a, b) => a.number - b.number).slice(0, MAX_LINKED_PRS_PER_ISSUE));
  }
  return byIssue;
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
  pullRequests = [],
  repo = DEFAULT_REPO,
  source = 'github-api',
  notice = null,
  commentsPartial = false,
  generatedAt = new Date().toISOString()
} = {}) {
  const safeRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ? repo : DEFAULT_REPO;
  const commentsByIssue = new Map();
  const linkedPrsByIssue = buildLinkedPrsByIssue(pullRequests, safeRepo);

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
      linked_prs: (linkedPrsByIssue.get(record.number) || []).map(pr => ({ ...pr })),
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
const MAX_PR_PAGES = 3;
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
  let pullRequests = [];
  try {
    const pullsResult = await fetchAllPagesFromGitHubApi(`${base}/pulls?state=open&per_page=${safePerPage}`, {
      fetchImpl, token, timeoutMs, perPage: safePerPage, maxPages: Math.min(normalizeMaxPages(maxPages), MAX_PR_PAGES), allowPartial: true
    });
    pullRequests = pullsResult.items;
  } catch {
    pullRequests = [];
  }

  return {
    issues,
    comments: commentsResult.items,
    pullRequests,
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
  let pullRequests = [];
  try {
    const pullsResult = await fetchAllPagesFromGhCli(`repos/${repo}/pulls?state=open&per_page=${safePerPage}&page=1`, {
      execImpl, timeoutMs, perPage: safePerPage, maxPages: Math.min(normalizeMaxPages(maxPages), MAX_PR_PAGES), allowPartial: true
    });
    pullRequests = pullsResult.items;
  } catch {
    pullRequests = [];
  }

  return {
    issues,
    comments: commentsResult.items,
    pullRequests,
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
      const { issues, comments, pullRequests, commentsPartial, notice } = await fetchViaRestApi({
        repo: safeRepo, fetchImpl, token, timeoutMs, perPage, maxPages
      });
      return buildBoardsSnapshot({
        issues, comments, pullRequests, repo: safeRepo, source: 'github-api', notice, commentsPartial, generatedAt
      });
    } catch (error) {
      errors.push(`authenticated API: ${describeFetchError(error)}`);
    }
  }

  if (typeof execImpl === 'function') {
    try {
      const { issues, comments, pullRequests, commentsPartial, notice } = await fetchViaGhCli({
        repo: safeRepo, execImpl, timeoutMs, perPage, maxPages
      });
      return buildBoardsSnapshot({
        issues, comments, pullRequests, repo: safeRepo, source: 'gh-cli', notice, commentsPartial, generatedAt
      });
    } catch (error) {
      errors.push(`gh CLI: ${describeFetchError(error)}`);
    }
  }

  if (typeof fetchImpl === 'function') {
    try {
      const { issues, comments, pullRequests, commentsPartial, notice } = await fetchViaRestApi({
        repo: safeRepo, fetchImpl, token: '', timeoutMs, perPage, maxPages
      });
      return buildBoardsSnapshot({
        issues, comments, pullRequests, repo: safeRepo, source: 'github-api', notice, commentsPartial, generatedAt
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
