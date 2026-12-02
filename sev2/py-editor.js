// Zero-dependency VS Code–grade Python 3 Syntax Highlighter, Line-Gutter & Smart Autocomplete Engine
// Pure browser ES module — sub-millisecond tokenization + dynamic local symbol/attribute completion!

const PY_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
  'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally',
  'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal',
  'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield'
]);

const PY_BUILTINS = new Set([
  'self', 'cls', 'int', 'float', 'str', 'bool', 'dict', 'list', 'set', 'tuple',
  'bytes', 'object', 'len', 'min', 'max', 'sum', 'abs', 'round', 'range', 'sorted',
  'reversed', 'enumerate', 'zip', 'map', 'filter', 'any', 'all', 'isinstance',
  'issubclass', 'hasattr', 'getattr', 'setattr', 'print', 'hash', 'id', 'type',
  'ValueError', 'KeyError', 'TypeError', 'IndexError', 'RuntimeError', 'NotImplementedError',
  'Exception', 'AssertionError', 'Dict', 'List', 'Tuple', 'Set', 'Optional', 'Any',
  'Callable', 'Iterable', 'Sequence', 'Mapping', 'deque', 'defaultdict', 'Counter',
  'OrderedDict', 'heapq', 'bisect', 'hashlib', 'math', 'collections', 'typing', 'dataclasses'
]);

const MEMBER_COMPLETIONS = {
  heapq: ['heappush(', 'heappop(', 'heapify(', 'heappushpop(', 'heapreplace(', 'nlargest(', 'nsmallest('],
  bisect: ['bisect_left(', 'bisect_right(', 'insort_left(', 'insort_right('],
  hashlib: ['sha256(', 'md5(', 'blake2b('],
  collections: ['deque(', 'defaultdict(', 'Counter(', 'OrderedDict('],
  math: ['floor(', 'ceil(', 'inf', 'isclose(']
};

const COMMON_METHODS = [
  'append(', 'extend(', 'pop(', 'popleft(', 'appendleft(', 'get(', 'setdefault(',
  'items()', 'keys()', 'values()', 'update(', 'clear()', 'copy()', 'add(', 'remove(',
  'discard(', 'sort(', 'reverse()', 'index(', 'count(', 'encode(', 'hexdigest()',
  'startswith(', 'endswith(', 'split(', 'join(', 'strip()'
];

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Single-pass lexical Python 3 tokenizer (strings, comments, decorators, numbers, identifiers, and brackets)
const PY_TOKEN_RE =
  /(#[^\n]*)|([fFrRbBuU]{0,2}"""[\s\S]*?(?:"""|$)|[fFrRbBuU]{0,2}'''[\s\S]*?(?:'''|$)|[fFrRbBuU]{0,2}"(?:\\.|[^"\\\n])*"|[fFrRbBuU]{0,2}'(?:\\.|[^'\\\n])*')|(@[A-Za-z_]\w*)|(\b(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?\d+)?)\b)|(\b[A-Za-z_]\w*\b)|([()[\]{}])/g;

const OPEN_TO_CLOSE = { '(': ')', '[': ']', '{': '}' };
const CLOSE_TO_OPEN = { ')': '(', ']': '[', '}': '{' };

function analyzeBrackets(code) {
  const depthByPos = new Map();
  const matchByPos = new Map();
  const errPos = new Set();
  const stack = [];
  PY_TOKEN_RE.lastIndex = 0;

  let m;
  while ((m = PY_TOKEN_RE.exec(code)) !== null) {
    const br = m[6];
    if (!br) continue;
    const pos = m.index;
    if (OPEN_TO_CLOSE[br]) {
      depthByPos.set(pos, stack.length % 3);
      stack.push({ ch: br, pos });
    } else if (CLOSE_TO_OPEN[br]) {
      const top = stack[stack.length - 1];
      if (top && top.ch === CLOSE_TO_OPEN[br]) {
        stack.pop();
        const depth = stack.length % 3;
        depthByPos.set(pos, depth);
        matchByPos.set(top.pos, pos);
        matchByPos.set(pos, top.pos);
      } else {
        errPos.add(pos);
      }
    }
  }
  for (const unclosed of stack) errPos.add(unclosed.pos);
  return { depthByPos, matchByPos, errPos };
}

export function highlightPython(source, cursorPos = -1) {
  const code = String(source ?? '');
  const { depthByPos, matchByPos, errPos } = analyzeBrackets(code);

  // Determine active matching pair if caret sits immediately before or after a bracket
  const activeMatchSet = new Set();
  if (typeof cursorPos === 'number' && cursorPos >= 0) {
    for (const probe of [cursorPos - 1, cursorPos]) {
      if (matchByPos.has(probe)) {
        activeMatchSet.add(probe);
        activeMatchSet.add(matchByPos.get(probe));
        break;
      }
    }
  }

  let out = '';
  let lastIndex = 0;
  let prevKeyword = '';
  PY_TOKEN_RE.lastIndex = 0;

  let m;
  while ((m = PY_TOKEN_RE.exec(code)) !== null) {
    if (m.index > lastIndex) {
      out += escapeHtml(code.slice(lastIndex, m.index));
    }
    const [full, comment, str, decorator, num, ident, bracket] = m;
    if (comment) {
      out += `<span class="tok-cmt">${escapeHtml(comment)}</span>`;
      prevKeyword = '';
    } else if (str) {
      out += `<span class="tok-str">${escapeHtml(str)}</span>`;
      prevKeyword = '';
    } else if (decorator) {
      out += `<span class="tok-dec">${escapeHtml(decorator)}</span>`;
      prevKeyword = '';
    } else if (num) {
      out += `<span class="tok-num">${escapeHtml(num)}</span>`;
      prevKeyword = '';
    } else if (bracket) {
      const isErr = errPos.has(m.index);
      const depth = depthByPos.get(m.index) ?? 0;
      const matchCls = activeMatchSet.has(m.index) ? ' tok-br-match' : '';
      const cls = isErr ? `tok-br-err${matchCls}` : `tok-br-${depth}${matchCls}`;
      out += `<span class="${cls}">${escapeHtml(bracket)}</span>`;
      prevKeyword = '';
    } else if (ident) {
      if (prevKeyword === 'def' || prevKeyword === 'class') {
        out += `<span class="tok-def">${escapeHtml(ident)}</span>`;
        prevKeyword = '';
      } else if (PY_KEYWORDS.has(ident)) {
        out += `<span class="tok-kw">${escapeHtml(ident)}</span>`;
        prevKeyword = ident;
      } else if (ident === 'self' || ident === 'cls') {
        out += `<span class="tok-self">${escapeHtml(ident)}</span>`;
        prevKeyword = '';
      } else if (PY_BUILTINS.has(ident)) {
        out += `<span class="tok-bi">${escapeHtml(ident)}</span>`;
        prevKeyword = '';
      } else if (/^[A-Z][A-Z0-9_]{1,}$/.test(ident)) {
        out += `<span class="tok-const">${escapeHtml(ident)}</span>`;
        prevKeyword = '';
      } else {
        out += escapeHtml(ident);
        prevKeyword = '';
      }
    }
    lastIndex = m.index + full.length;
  }
  if (lastIndex < code.length) {
    out += escapeHtml(code.slice(lastIndex));
  }
  // Trailing newline keeps <pre> scroll height synced with <textarea> when ending on a blank line
  return out + '\n';
}

// Extract local symbols (variables, parameters, classes, functions, and `self.<attr>` fields) from live code
export function extractLocalSymbols(code) {
  const locals = new Set();
  const selfMembers = new Set();
  const src = String(code ?? '');

  for (const m of src.matchAll(/\b(?:def|class)\s+([A-Za-z_]\w*)/g)) {
    locals.add(m[1]);
    if (src.includes(`def ${m[1]}(self`)) selfMembers.add(`${m[1]}(`);
  }
  for (const m of src.matchAll(/\bself\.([A-Za-z_]\w*)/g)) {
    selfMembers.add(m[1]);
  }
  for (const m of src.matchAll(/(?:^|\n)[ \t]*([A-Za-z_]\w*)\s*(?::[^=\n]+)?=/g)) {
    locals.add(m[1]);
  }
  for (const m of src.matchAll(/\bdef\s+\w+\s*\(([^)]*)\)/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/[:=\s]/)[0].replace(/^\*+/, '');
      if (name && /^[A-Za-z_]\w*$/.test(name) && name !== 'self' && name !== 'cls') {
        locals.add(name);
      }
    }
  }
  return { locals: [...locals], selfMembers: [...selfMembers] };
}

export function getPythonCompletions(code, cursorPos) {
  const before = String(code ?? '').slice(0, cursorPos);
  // Don't pop autocomplete inside comments
  const lineStart = before.lastIndexOf('\n') + 1;
  const currentLine = before.slice(lineStart);
  if (currentLine.includes('#')) return null;

  // Member completion after `obj.prefix` (e.g., `self.cap`, `heapq.h`, `buckets.g`)
  const dotMatch = before.match(/([A-Za-z_]\w*)\.([A-Za-z_0-9]*)$/);
  if (dotMatch) {
    const [, owner, prefix] = dotMatch;
    const low = prefix.toLowerCase();
    const { selfMembers } = extractLocalSymbols(code);
    let pool = [];
    if (owner === 'self') {
      pool = selfMembers.map(s => ({ label: s, kind: s.endsWith('(') ? 'method' : 'field' }));
    } else if (MEMBER_COMPLETIONS[owner]) {
      pool = MEMBER_COMPLETIONS[owner].map(s => ({ label: s, kind: 'stdlib' }));
    } else {
      pool = COMMON_METHODS.map(s => ({ label: s, kind: 'method' }));
    }
    const matches = pool
      .filter(item => item.label.toLowerCase().startsWith(low) && item.label !== prefix)
      .slice(0, 9);
    if (!matches.length) return null;
    return { replaceStart: cursorPos - prefix.length, replaceEnd: cursorPos, items: matches };
  }

  // Standard identifier completion (`>= 2` chars, or `>= 1` char on explicit Ctrl+Space)
  const wordMatch = before.match(/([A-Za-z_]\w*)$/);
  if (!wordMatch) return null;
  const prefix = wordMatch[1];
  const low = prefix.toLowerCase();
  const { locals } = extractLocalSymbols(code);

  const seen = new Set();
  const items = [];
  const push = (label, kind) => {
    if (seen.has(label) || label === prefix) return;
    if (!label.toLowerCase().startsWith(low)) return;
    seen.add(label);
    items.push({ label, kind });
  };

  for (const sym of locals) push(sym, 'local');
  for (const kw of PY_KEYWORDS) push(kw, 'keyword');
  for (const bi of PY_BUILTINS) push(bi, 'builtin');

  items.sort((a, b) => {
    const rank = { local: 0, keyword: 1, builtin: 2 };
    return (rank[a.kind] - rank[b.kind]) || a.label.localeCompare(b.label);
  });

  if (!items.length) return null;
  return { replaceStart: cursorPos - prefix.length, replaceEnd: cursorPos, items: items.slice(0, 9) };
}

/**
 * Mounts syntax highlighting, pixel-aligned line numbers, auto-indent, Shift+Tab outdent,
 * and interactive autocomplete dropdown onto an editor shell inside the Coding IDE modal.
 */
export function attachPythonEditor({ textarea, highlightEl, gutterEl, acPopupEl, onChange, onRunShortcut }) {
  let acState = null;
  let acIdx = 0;

  let lastCursorPos = -1;

  function syncVisuals() {
    const val = textarea.value;
    const caret = textarea.selectionStart === textarea.selectionEnd ? textarea.selectionStart : -1;
    lastCursorPos = caret;
    highlightEl.innerHTML = highlightPython(val, caret);
    const lines = Math.max(1, val.split('\n').length);
    let nums = '';
    for (let i = 1; i <= lines; i++) nums += i + '\n';
    gutterEl.textContent = nums;
    syncScroll();
  }

  function refreshBraceMatch() {
    const caret = textarea.selectionStart === textarea.selectionEnd ? textarea.selectionStart : -1;
    if (caret === lastCursorPos) return;
    lastCursorPos = caret;
    highlightEl.innerHTML = highlightPython(textarea.value, caret);
    syncScroll();
  }

  function syncScroll() {
    highlightEl.scrollTop = textarea.scrollTop;
    highlightEl.scrollLeft = textarea.scrollLeft;
    gutterEl.scrollTop = textarea.scrollTop;
  }

  function hideAc() {
    acState = null;
    acIdx = 0;
    if (acPopupEl) {
      acPopupEl.hidden = true;
      acPopupEl.innerHTML = '';
    }
  }

  function applyCompletion(item) {
    if (!acState || !item) return;
    const val = textarea.value;
    const next = val.slice(0, acState.replaceStart) + item.label + val.slice(acState.replaceEnd);
    const caret = acState.replaceStart + item.label.length;
    textarea.value = next;
    textarea.selectionStart = textarea.selectionEnd = caret;
    onChange?.(next);
    syncVisuals();
    hideAc();
    textarea.focus();
  }

  function positionAcPopup() {
    if (!acPopupEl) return;
    const before = textarea.value.slice(0, textarea.selectionStart);
    const lines = before.split('\n');
    const row = lines.length - 1;
    const col = lines[lines.length - 1].length;
    const lineH = 20.15; // 13px * 1.55
    const charW = 7.82;
    const top = Math.max(24, Math.min(textarea.clientHeight - 36, 12 + (row + 1) * lineH - textarea.scrollTop));
    const left = Math.max(46, Math.min(textarea.clientWidth - 210, 54 + col * charW - textarea.scrollLeft));
    acPopupEl.style.top = `${top.toFixed(0)}px`;
    acPopupEl.style.left = `${left.toFixed(0)}px`;
  }

  function renderAc(force = false) {
    if (!acPopupEl) return;
    const pos = textarea.selectionStart;
    if (pos !== textarea.selectionEnd) { hideAc(); return; }
    const comp = getPythonCompletions(textarea.value, pos);
    const minChars = force || textarea.value[pos - 1] === '.' || /\.[A-Za-z_0-9]*$/.test(textarea.value.slice(0, pos)) ? 0 : 2;
    if (!comp || (pos - comp.replaceStart) < minChars) {
      hideAc();
      return;
    }
    acState = comp;
    acIdx = Math.min(acIdx, comp.items.length - 1);
    acPopupEl.innerHTML = comp.items.map((it, idx) => `
      <button type="button" class="ac-item ${idx === acIdx ? 'active' : ''}" data-ac-idx="${idx}">
        <span class="ac-lbl">${escapeHtml(it.label)}</span>
        <span class="ac-kind">${escapeHtml(it.kind)}</span>
      </button>
    `).join('');
    acPopupEl.querySelectorAll('[data-ac-idx]').forEach((btn) => {
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        applyCompletion(acState?.items[Number(btn.dataset.acIdx)]);
      });
    });
    positionAcPopup();
    acPopupEl.hidden = false;
  }

  textarea.addEventListener('input', () => {
    onChange?.(textarea.value);
    syncVisuals();
    acIdx = 0;
    renderAc(false);
  });

  textarea.addEventListener('scroll', () => {
    syncScroll();
    if (acState) positionAcPopup();
  });

  textarea.addEventListener('click', refreshBraceMatch);
  textarea.addEventListener('keyup', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      refreshBraceMatch();
    }
  });

  textarea.addEventListener('blur', () => {
    setTimeout(hideAc, 120);
  });

  textarea.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      hideAc();
      onRunShortcut?.();
      return;
    }
    if (e.ctrlKey && e.code === 'Space') {
      e.preventDefault();
      acIdx = 0;
      renderAc(true);
      return;
    }
    if (acState && !acPopupEl.hidden) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        acIdx = (acIdx + 1) % acState.items.length;
        renderAc(true);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        acIdx = (acIdx - 1 + acState.items.length) % acState.items.length;
        renderAc(true);
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        applyCompletion(acState.items[acIdx]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hideAc();
        return;
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      const hasMultiLine = start !== end && val.slice(start, end).includes('\n');

      if (hasMultiLine || e.shiftKey) {
        const blockStart = val.lastIndexOf('\n', start - 1) + 1;
        const blockText = val.slice(blockStart, end);
        const lines = blockText.split('\n');
        let firstDelta = 0;
        let totalDelta = 0;
        const updated = lines.map((ln, idx) => {
          if (e.shiftKey) {
            const spaces = ln.match(/^ {1,4}/)?.[0]?.length || 0;
            if (idx === 0) firstDelta = -spaces;
            totalDelta -= spaces;
            return ln.slice(spaces);
          }
          if (idx === 0) firstDelta = 4;
          totalDelta += 4;
          return '    ' + ln;
        }).join('\n');
        textarea.value = val.slice(0, blockStart) + updated + val.slice(end);
        textarea.selectionStart = Math.max(blockStart, start + firstDelta);
        textarea.selectionEnd = Math.max(textarea.selectionStart, end + totalDelta);
      } else {
        textarea.value = val.slice(0, start) + '    ' + val.slice(end);
        textarea.selectionStart = textarea.selectionEnd = start + 4;
      }
      onChange?.(textarea.value);
      syncVisuals();
      return;
    }

    if (e.key === 'Backspace' && textarea.selectionStart === textarea.selectionEnd) {
      const pos = textarea.selectionStart;
      const val = textarea.value;
      const lineStart = val.lastIndexOf('\n', pos - 1) + 1;
      const beforeOnLine = val.slice(lineStart, pos);
      // Smart dedent Backspace: if only spaces precede the cursor on this line, delete back to the previous 4-space tab stop!
      if (beforeOnLine.length > 0 && /^ +$/.test(beforeOnLine)) {
        e.preventDefault();
        const rem = beforeOnLine.length % 4;
        const delCount = rem === 0 ? 4 : rem;
        textarea.value = val.slice(0, pos - delCount) + val.slice(pos);
        textarea.selectionStart = textarea.selectionEnd = pos - delCount;
        onChange?.(textarea.value);
        syncVisuals();
        return;
      }
      // Smart pair Backspace: deleting opening of empty `()` / `[]` / `{}` / `""` / `''` removes both
      const prevCh = val[pos - 1];
      const nextCh = val[pos];
      if ((prevCh === '(' && nextCh === ')') || (prevCh === '[' && nextCh === ']') || (prevCh === '{' && nextCh === '}') || (prevCh === '"' && nextCh === '"') || (prevCh === "'" && nextCh === "'")) {
        e.preventDefault();
        textarea.value = val.slice(0, pos - 1) + val.slice(pos + 1);
        textarea.selectionStart = textarea.selectionEnd = pos - 1;
        onChange?.(textarea.value);
        syncVisuals();
        return;
      }
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const curLine = val.slice(lineStart, start);
      const baseIndent = (curLine.match(/^[ \t]*/)?.[0] || '').replace(/\t/g, '    ');
      const codePart = curLine.replace(/#.*$/, '').trimEnd();
      const trimmed = codePart.trim();

      let nextIndent = baseIndent;
      if (codePart.endsWith(':') || /[\(\[\{]\s*$/.test(codePart)) {
        nextIndent = baseIndent + '    ';
      } else if (/^(?:return\b|pass\b|break\b|continue\b|raise\b)/.test(trimmed) && baseIndent.length >= 4) {
        nextIndent = baseIndent.slice(0, -4);
      }

      const insert = '\n' + nextIndent;
      textarea.value = val.slice(0, start) + insert + val.slice(end);
      textarea.selectionStart = textarea.selectionEnd = start + insert.length;
      onChange?.(textarea.value);
      syncVisuals();
      return;
    }

    // Auto-close brackets & skip over matching closing character cleanly
    const PAIRS = { '(': ')', '[': ']', '{': '}' };
    const CLOSERS = new Set([')', ']', '}']);
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      if (PAIRS[e.key]) {
        e.preventDefault();
        const selected = val.slice(start, end);
        textarea.value = val.slice(0, start) + e.key + selected + PAIRS[e.key] + val.slice(end);
        textarea.selectionStart = start + 1;
        textarea.selectionEnd = end + 1;
        onChange?.(textarea.value);
        syncVisuals();
        return;
      }
      if (CLOSERS.has(e.key) && start === end && val[start] === e.key) {
        e.preventDefault();
        textarea.selectionStart = textarea.selectionEnd = start + 1;
        return;
      }
    }
  });

  syncVisuals();
}
