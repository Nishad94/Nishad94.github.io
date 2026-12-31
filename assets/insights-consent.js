// Insights controls: the "Analytics on · Turn off" control on every tracked page
// and the one-time prompt for consent-required regions (EU/EEA/UK/CH).
import { getInsightsState, init, onInsightsChange, setChoice } from './insights.js';
import { normalizePath, pageInfo } from './insights-catalog.js';

const STYLE_ID = 'insights-controls-style';
const CSS = `
.insights-control[hidden],.insights-control [hidden],.insights-prompt[hidden]{display:none!important}
.insights-control{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#aba8c8}
.insights-control a{color:#9fffd2}
.insights-control button,.insights-prompt button{font:inherit;color:#f7f4ff;background:#17192d;border:1px solid #343754;padding:5px 10px;border-radius:8px;cursor:pointer}
.insights-control button:focus-visible,.insights-prompt button:focus-visible,.insights-control a:focus-visible,.insights-prompt a:focus-visible{outline:2px solid #9fffd2;outline-offset:2px}
.insights-control.insights-footer{margin:24px auto;padding:16px;max-width:1100px}
.insights-control.insights-pill{position:fixed;left:var(--insights-pill-left,10px);bottom:var(--insights-pill-bottom,10px);z-index:2147483000;margin:0;padding:6px 10px;border:1px solid #343754;border-radius:999px;background:rgba(13,15,27,.88);font-size:11px;gap:8px;max-width:calc(100vw - 20px)}
.insights-control.insights-pill[data-collapsed="true"] .insights-detail{display:none}
.insights-control.insights-pill button{padding:3px 8px}
.insights-prompt{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483001;width:min(520px,calc(100vw - 24px));box-sizing:border-box;padding:14px 16px;border:1px solid #686c95;border-radius:14px;background:#121427;color:#f7f4ff;font:13px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;box-shadow:0 18px 50px rgba(0,0,0,.45)}
.insights-prompt p{margin:6px 0 10px;color:#cfcae8}
.insights-prompt .insights-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.insights-prompt a{color:#9fffd2}
`;

function element(doc, tag, props = {}, children = []) {
  const node = doc.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'text') node.textContent = value;
    else if (key.startsWith('data-') || key.startsWith('aria-') || key === 'role') node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children);
  return node;
}

function statusText(state) {
  if (state.status === 'blocked') {
    return state.reason === 'storage' ? 'Analytics off (site storage blocked)' : 'Analytics off (browser privacy signal)';
  }
  if (state.status === 'off') return state.saved === false ? 'Analytics off for this page only (your browser did not save it)' : 'Analytics off';
  return state.choice === 'anon' ? 'Analytics on (no ID)' : 'Analytics on';
}

export function mountInsightsControls(doc = document) {
  if (!doc?.body || doc.querySelector('[data-insights-control]')) return null;
  const state = init();
  if (!doc.getElementById(STYLE_ID)) doc.head?.append(element(doc, 'style', { id: STYLE_ID, text: CSS }));
  const info = pageInfo(normalizePath(doc.location?.pathname || '/'));
  const compact = info && info.kind !== 'site';
  const control = element(doc, 'section', {
    className: `insights-control ${compact ? 'insights-pill' : 'insights-footer analytics-preferences'}`,
    'data-insights-control': '', 'aria-label': 'Analytics preferences'
  });
  const status = element(doc, 'span', { role: 'status' });
  const toggle = element(doc, 'button', { type: 'button', className: 'insights-detail' });
  const privacy = element(doc, 'a', { href: '/analytics-privacy.html', text: 'Analytics privacy', className: 'insights-detail' });
  let expand = null;
  if (compact) {
    expand = element(doc, 'button', { type: 'button', 'aria-expanded': 'true', text: 'Analytics' });
    expand.addEventListener('click', () => {
      const collapsed = control.dataset.collapsed !== 'true';
      control.dataset.collapsed = String(collapsed);
      expand.setAttribute('aria-expanded', String(!collapsed));
    });
    status.classList.add('insights-detail');
    control.append(expand);
  }
  control.append(status, toggle, privacy);
  doc.body.append(control);
  if (compact) {
    setTimeout(() => {
      if (control.contains(doc.activeElement)) return;
      control.dataset.collapsed = 'true';
      expand.setAttribute('aria-expanded', 'false');
    }, 10000);
  }
  toggle.addEventListener('click', () => {
    // Turn on returns to the default for this region; only Allow grants a visitor ID where consent is required.
    setChoice(getInsightsState().status === 'off' ? '' : 'off');
  });

  let prompt = null;
  function closePrompt() {
    prompt?.remove();
    prompt = null;
  }
  function showPrompt() {
    if (prompt) return;
    const allow = element(doc, 'button', { type: 'button', text: 'Allow' });
    const decline = element(doc, 'button', { type: 'button', text: 'No thanks' });
    allow.addEventListener('click', () => { setChoice('on'); closePrompt(); });
    decline.addEventListener('click', () => { setChoice('anon'); closePrompt(); });
    prompt = element(doc, 'div', {
      className: 'insights-prompt', role: 'dialog', 'aria-modal': 'false',
      'aria-labelledby': 'insights-prompt-title', 'data-insights-prompt': ''
    }, [
      element(doc, 'strong', { id: 'insights-prompt-title', text: 'Help count return visits?' }),
      element(doc, 'p', { text: 'This visit is counted without any ID. Allow a random ID kept in this browser for 90 days so return visits count too? No ads, no cookies, no fingerprinting.' }),
      element(doc, 'div', { className: 'insights-actions' }, [
        allow, decline, element(doc, 'a', { href: '/analytics-privacy.html', text: 'Privacy details' })
      ])
    ]);
    doc.body.append(prompt);
  }

  function render(current) {
    if (current.status === 'disabled') {
      status.textContent = '';
      status.hidden = true;
      toggle.hidden = true;
      if (compact) control.hidden = true;
      closePrompt();
      return;
    }
    control.hidden = false;
    status.hidden = false;
    status.textContent = statusText(current);
    toggle.hidden = current.status === 'blocked';
    toggle.textContent = current.status === 'off' ? 'Turn on' : 'Turn off';
    if (current.prompt) showPrompt(); else closePrompt();
  }
  render(state);
  onInsightsChange(render);
  return control;
}

if (typeof document !== 'undefined') {
  const start = () => {
    try { mountInsightsControls(document); } catch { console.warn('Analytics controls unavailable.'); }
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
