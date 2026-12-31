// In-game Pune Data Credits & Fidelity Legend modal.
// Renders PUNE_CREDITS and FIDELITY_LABELS from ./credits.js verbatim using safe DOM APIs (zero innerHTML).
import { PUNE_CREDITS, FIDELITY_LABELS } from './credits.js';
import { gameMilestone } from '../milestones.js';

export const FIDELITY_DESCRIPTIONS = Object.freeze({
  measured: 'Geometry, elevation, or satellite imagery taken from an open dataset.',
  derived: 'Computed from open data with stated heuristics (for example, building heights without a level tag).',
  artistic: 'Invented or stylised by this project; inspired by the real place, not a 1:1 measured reconstruction.'
});

export function safeHttpsUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u0020\u007f\\]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname ? parsed.href : null;
  } catch {
    return null;
  }
}

function el(doc, tag, { className, id, text, attrs } = {}) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (id) node.id = id;
  if (text !== undefined) node.textContent = String(text);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
  }
  return node;
}

function buildFidelityBadge(doc, fidelity, fidelityLabels) {
  const label = fidelityLabels[fidelity] || fidelity || 'Unknown';
  const badge = el(doc, 'span', {
    className: 'pune-fidelity-badge',
    attrs: { 'data-fidelity': fidelity || 'unknown' }
  });
  const dot = el(doc, 'b', { attrs: { 'aria-hidden': 'true' } });
  badge.appendChild(dot);
  badge.appendChild(el(doc, 'span', { text: label }));
  return badge;
}

function isFocusableVisible(node) {
  if (!node || !node.isConnected || node.hidden) return false;
  if (typeof node.closest === 'function' && node.closest('[hidden]')) return false;
  return true;
}

function isInside(container, node) {
  if (!container || !node) return false;
  if (typeof container.contains === 'function') return container.contains(node);
  let cur = node;
  while (cur) {
    if (cur === container) return true;
    cur = cur.parentNode;
  }
  return false;
}

export function createCreditsModal({
  credits = PUNE_CREDITS,
  fidelityLabels = FIDELITY_LABELS,
  fidelityDescriptions = FIDELITY_DESCRIPTIONS,
  doc = globalThis.document,
  host = doc?.body,
  onOpen,
  onClose
} = {}) {
  if (!doc) throw new Error('createCreditsModal requires a document');

  const backdrop = el(doc, 'div', {
    className: 'modal-backdrop pune-credits-backdrop',
    id: 'pune-credits-modal'
  });
  backdrop.hidden = true;

  const dialog = el(doc, 'section', {
    className: 'card pune-credits-card',
    attrs: {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'pune-credits-title',
      'aria-describedby': 'pune-credits-desc',
      tabindex: '-1'
    }
  });

  // Header
  const head = el(doc, 'header', { className: 'pune-credits-head' });
  const titleWrap = el(doc, 'div', { className: 'pune-credits-title-wrap' });
  titleWrap.appendChild(el(doc, 'div', {
    className: 'eyebrow',
    text: 'PUNE REAL-WORLD MAP \u00b7 OPEN DATA & LICENCES'
  }));
  titleWrap.appendChild(el(doc, 'h2', {
    id: 'pune-credits-title',
    text: 'Data Credits & Fidelity Legend'
  }));
  const closeBtn = el(doc, 'button', {
    className: 'econ-close pune-credits-close',
    id: 'btn-close-credits',
    text: '\u00d7',
    attrs: { type: 'button', 'aria-label': 'Close Data Credits' }
  });
  head.appendChild(titleWrap);
  head.appendChild(closeBtn);

  // Scrollable body
  const body = el(doc, 'div', { className: 'pune-credits-body' });
  body.appendChild(el(doc, 'p', {
    className: 'pune-credits-intro',
    id: 'pune-credits-desc',
    text: 'Every baked dataset and artistic layer in FOGSPLIT\u2019s Pune world is listed verbatim below with its open-data licence and fidelity class.'
  }));

  // Fidelity Legend
  const legendSection = el(doc, 'section', {
    className: 'pune-credits-legend',
    attrs: { 'aria-label': 'Fidelity legend' }
  });
  legendSection.appendChild(el(doc, 'h3', {
    className: 'pune-credits-section-title',
    text: 'Fidelity Legend'
  }));
  const dl = el(doc, 'dl', { className: 'pune-fidelity-list' });
  for (const [key, label] of Object.entries(fidelityLabels)) {
    const row = el(doc, 'div', {
      className: 'pune-fidelity-row',
      attrs: { 'data-fidelity': key }
    });
    const dt = el(doc, 'dt');
    dt.appendChild(buildFidelityBadge(doc, key, { [key]: label }));
    const dd = el(doc, 'dd', {
      text: fidelityDescriptions[key] || label
    });
    row.appendChild(dt);
    row.appendChild(dd);
    dl.appendChild(row);
  }
  legendSection.appendChild(dl);
  body.appendChild(legendSection);

  // Credits list
  const sourcesSection = el(doc, 'section', {
    className: 'pune-credits-sources',
    attrs: { 'aria-label': 'Data sources and licences' }
  });
  sourcesSection.appendChild(el(doc, 'h3', {
    className: 'pune-credits-section-title',
    text: `Sources & Licences (${credits.length})`
  }));
  const list = el(doc, 'ul', { className: 'pune-credits-list' });

  for (const credit of credits) {
    const item = el(doc, 'li', {
      className: 'pune-credit-item',
      attrs: {
        'data-credit-id': credit.id || '',
        'data-fidelity': credit.fidelity || 'unknown'
      }
    });

    const top = el(doc, 'div', { className: 'pune-credit-top' });
    const href = safeHttpsUrl(credit.url);
    if (href) {
      top.appendChild(el(doc, 'a', {
        className: 'pune-credit-link',
        text: credit.name,
        attrs: {
          href,
          target: '_blank',
          rel: 'noopener noreferrer'
        }
      }));
    } else {
      top.appendChild(el(doc, 'span', {
        className: 'pune-credit-name',
        text: credit.name
      }));
    }
    top.appendChild(buildFidelityBadge(doc, credit.fidelity, fidelityLabels));
    item.appendChild(top);

    const licenseRow = el(doc, 'div', { className: 'pune-credit-meta' });
    licenseRow.appendChild(el(doc, 'span', { className: 'pune-credit-label', text: 'Licence:' }));
    licenseRow.appendChild(el(doc, 'span', { className: 'pune-credit-license', text: credit.license }));
    item.appendChild(licenseRow);

    const coversRow = el(doc, 'p', { className: 'pune-credit-covers' });
    coversRow.appendChild(el(doc, 'span', { className: 'pune-credit-label', text: 'Covers:' }));
    coversRow.appendChild(el(doc, 'span', { className: 'pune-credit-covers-text', text: credit.covers }));
    item.appendChild(coversRow);

    if (Array.isArray(credit.files) && credit.files.length > 0) {
      const filesRow = el(doc, 'div', { className: 'pune-credit-files' });
      filesRow.appendChild(el(doc, 'span', { className: 'pune-credit-label', text: 'Files:' }));
      const codeGroup = el(doc, 'span', { className: 'pune-credit-file-list' });
      for (const file of credit.files) {
        codeGroup.appendChild(el(doc, 'code', { className: 'pune-credit-file', text: file }));
      }
      filesRow.appendChild(codeGroup);
      item.appendChild(filesRow);
    }

    if (credit.note) {
      item.appendChild(el(doc, 'p', {
        className: 'pune-credit-note',
        text: credit.note
      }));
    }

    list.appendChild(item);
  }
  sourcesSection.appendChild(list);
  body.appendChild(sourcesSection);

  // Footer
  const foot = el(doc, 'footer', { className: 'pune-credits-foot' });
  const regNote = el(doc, 'span', { className: 'pune-credits-register' });
  regNote.appendChild(el(doc, 'span', { text: 'Source register: ' }));
  regNote.appendChild(el(doc, 'code', { text: 'fogsplit/pune/credits.js' }));
  const doneBtn = el(doc, 'button', {
    className: 'btn-secondary pune-credits-done',
    id: 'btn-credits-done',
    text: 'Back to City',
    attrs: { type: 'button' }
  });
  foot.appendChild(regNote);
  foot.appendChild(doneBtn);

  dialog.appendChild(head);
  dialog.appendChild(body);
  dialog.appendChild(foot);
  backdrop.appendChild(dialog);

  let returnFocusEl = null;

  function focusSafely(target) {
    if (!target || typeof target.focus !== 'function') return;
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  }

  function restoreFocus(target) {
    if (isFocusableVisible(target)) {
      focusSafely(target);
      return;
    }
    const fallback = doc.getElementById?.('btn-more') || doc.getElementById?.('btn-help');
    if (isFocusableVisible(fallback)) focusSafely(fallback);
  }

  function isOpen() {
    return !backdrop.hidden;
  }

  function open(triggerEl) {
    if (host && !backdrop.isConnected) host.appendChild(backdrop);
    if (!isOpen()) {
      returnFocusEl = triggerEl || doc.activeElement || null;
    }
    backdrop.hidden = false;
    body.scrollTop = 0;
    focusSafely(closeBtn);
    onOpen?.();
  }

  function close({ restore = true, restoreFocus: shouldRestore = restore } = {}) {
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    const prev = returnFocusEl;
    returnFocusEl = null;
    if (shouldRestore) restoreFocus(prev);
    onClose?.();
  }

  function handleKeydown(e) {
    if (backdrop.hidden) return;
    // Yield keyboard handling while a higher-layer modal (such as the Command Palette) is open above Credits.
    const topPalette = doc.querySelector?.('.cmd-palette');
    if (topPalette && !topPalette.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault?.();
      e.stopPropagation?.();
      close();
      return;
    }
    if (e.key === 'Tab' && typeof dialog.querySelectorAll === 'function') {
      const focusables = [...dialog.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(n => !n.hidden);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = doc.activeElement;
      if (!isInside(dialog, active)) {
        e.preventDefault?.();
        focusSafely(e.shiftKey ? last : first);
      } else if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault?.();
        focusSafely(last);
      } else if (!e.shiftKey && active === last) {
        e.preventDefault?.();
        focusSafely(first);
      }
    }
  }

  closeBtn.addEventListener('click', () => close());
  doneBtn.addEventListener('click', () => close());
  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) close();
  });
  doc.addEventListener('keydown', handleKeydown);

  function destroy() {
    doc.removeEventListener?.('keydown', handleKeydown);
    backdrop.remove?.();
  }

  return { el: backdrop, dialog, open, close, isOpen, focus: () => focusSafely(closeBtn), destroy };
}

export function attachCreditsUi({
  doc = globalThis.document,
  credits = PUNE_CREDITS,
  fidelityLabels = FIDELITY_LABELS,
  modal
} = {}) {
  const controller = modal || createCreditsModal({
    doc, credits, fidelityLabels, onOpen: () => gameMilestone('fogsplit', 'credits-opened')
  });
  const guideTrigger = doc?.getElementById?.('btn-open-credits');
  const moreTrigger = doc?.getElementById?.('btn-credits');
  const moreBtn = doc?.getElementById?.('btn-more');

  guideTrigger?.addEventListener('click', () => controller.open(guideTrigger));
  moreTrigger?.addEventListener('click', () => controller.open(moreBtn || moreTrigger));

  return controller;
}
