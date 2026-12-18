const main = document.querySelector('main');
const status = document.querySelector('#status');
const button = document.querySelector('#refresh');
const percent = n => n == null ? '—' : `${+(100 * n).toFixed(2)}%`;
const time = n => n == null ? '—' : new Date(n).toLocaleString();
const ms = n => n == null ? '—' : `${+n.toFixed(2)} ms`;

function section(title) {
  const card = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = title;
  card.append(heading);
  main.append(card);
  return (name, value, tone = '') => {
    const row = document.createElement('div');
    const number = document.createElement('strong');
    row.className = 'row';
    number.className = tone;
    number.textContent = value ?? '—';
    row.append(name, number);
    card.append(row);
    return card;
  };
}

function render(m) {
  const now = Date.now();
  const health = section('Dispatcher');
  health('Mode', m.mode);
  health('Last heartbeat', time(m.heartbeat), !m.heartbeat || now - m.heartbeat > 900000 ? 'bad' : '');
  health('24 h uptime', percent(m.uptime.day));
  health('7 d uptime', percent(m.uptime.week));
  health('Error rate', percent(m.errorRate), m.errorRate > .1 ? 'bad' : '');

  const queue = section('Queue');
  queue('Waiting', m.queue.depth);
  queue('Oldest (seconds)', m.queue.oldestSeconds);
  queue('Dead letters', m.queue.dead, m.queue.dead ? 'bad' : '');
  for (const [state, count] of Object.entries(m.queue.states)) queue(`State · ${state}`, count);

  const quota = section('Free quota used');
  for (const [key, label] of Object.entries({
    requests: 'Worker requests', reads: 'D1 reads', writes: 'D1 writes', neurons: 'AI neurons'
  })) {
    const value = m.quota[key];
    const card = quota(label, percent(value), value > .8 ? 'bad' : value >= .7 ? 'warn' : '');
    const meter = document.createElement('meter');
    meter.setAttribute('aria-label', label);
    Object.assign(meter, { low: .7, high: .9, optimum: 0, value });
    card.append(meter);
  }

  const cpu = section('Worker · 10 ms CPU limit');
  const a = m.analytics;
  cpu('CPU P50', ms(a.cpuP50));
  cpu('CPU P99', ms(a.cpuP99), a.cpuP99 > 8 ? 'bad' : '');
  cpu('Wall time', ms(a.wallTime));
  cpu('Requests', a.requests);
  cpu('Errors', a.errors);
  cpu('CPU exceeded', a.cpuExceeded);
  cpu('Out of memory', a.memoryExceeded);
  cpu('Other resource limits', a.resourcesExceeded);
  cpu('Exceptions', a.exceptions);

  const circuits = section('Dependency circuits');
  for (const [name, dep] of Object.entries(m.dependencies)) {
    const open = dep.until > now;
    circuits(name.toUpperCase(), open ? `Paused until ${time(dep.until)}` :
      dep.until == null ? '—' : 'Closed', open ? 'bad' : '');
    circuits('Failures / attempts', `${dep.failures ?? '—'} / ${dep.attempts ?? '—'}`);
  }

  const github = section('GitHub');
  github('API left / limit', `${m.github.remaining ?? '—'} / ${m.github.limit ?? '—'}`);
  github('Token expiry', time(m.github.expiresAt),
    m.github.expiresAt != null && m.github.expiresAt - now <= 14 * 86400000 ? 'warn' : '');
  github('Deliveries', m.deliveries.received);
  github('Accepted', m.deliveries.accepted);
  github('Rejected', m.deliveries.rejected);
  github('Webhook success', percent(m.deliveries.successRate));

  const actions = section('Last 20 actions');
  if (!m.actions.length) actions('No recent actions', '');
  for (const { at, action } of m.actions) actions(action, time(at));
}

async function refresh() {
  if (button.disabled) return;
  button.disabled = true;
  try {
    const response = await fetch('/api/ops', { cache: 'no-store' });
    main.replaceChildren();
    if (response.status === 401) {
      status.textContent = 'Sign in to Local Studio, then return here and refresh.';
    } else if (response.status === 503) {
      status.textContent = 'Not configured. Set DISPATCHER_URL and DISPATCHER_METRICS_TOKEN in the Studio terminal and restart Studio.';
    } else if (response.ok) {
      render(await response.json());
      status.textContent = `Updated ${time(Date.now())} · Refreshes every minute · — means unavailable`;
    } else {
      status.textContent = 'Metrics unavailable. Check the dispatcher and refresh.';
    }
  } catch {
    main.replaceChildren();
    status.textContent = 'Could not load metrics. Check Local Studio and refresh.';
  } finally {
    button.disabled = false;
  }
}

button.addEventListener('click', refresh);
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) main.replaceChildren();
  else refresh();
});
refresh();
