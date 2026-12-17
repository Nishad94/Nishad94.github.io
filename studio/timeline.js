const quarter = 15 * 60000;

export function groupEvents(events, { minutes, scope, end, before = Infinity }) {
  const buckets = new Map();
  let eventCount = 0;
  let prodCount = 0;
  for (const event of events) {
    if (event.ts < end - minutes * 60000 || event.ts > end || (scope === 'prod' && event.type !== 'prod')) continue;
    eventCount++;
    if (event.type === 'prod') prodCount++;
    const start = Math.floor(event.ts / quarter) * quarter;
    if (start >= before) continue;
    if (!buckets.has(start)) buckets.set(start, []);
    buckets.get(start).push(event);
  }
  const groups = [...buckets.keys()].sort((a, b) => b - a).map(start => {
    const rows = buckets.get(start).sort((a, b) => b.ts - a.ts);
    const pushes = rows.filter(e => e.type === 'prod');
    const notes = [...new Set((pushes.length ? pushes : rows).map(e => e.note))];
    const summary = `${pushes.length ? `${pushes.length} live · ` : ''}${notes.slice(0, 2).join(' · ')}${notes.length > 2 ? ` +${notes.length - 2} more` : ''}`;
    return { start, count: rows.length, summary, events: rows };
  });
  return { groups, eventCount, prodCount, end };
}

// Public Pages samples only the revision actually served. Never substitute deployment times
// for heartbeat times, or fill periods in which this browser did not observe the site.
const checks = [];
let releases = [];
let lastCheck = 0;

export async function checkProduction() {
  const res = await fetch(`./data/releases.json?check=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('Release check unavailable.');
  const data = await res.json();
  if (!/^[a-f0-9]{40}$/.test(data.head) || !Array.isArray(data.releases)) throw new Error('Invalid release record.');
  releases = data.releases;
  lastCheck = Date.now();
  checks.push({ type: 'snapshot', ts: lastCheck, head: data.head, note: `Serving ${data.head.slice(0, 8)} · ${data.subject}` });
  if (checks.length > 25920) checks.shift();
  return { head: data.head, checked: lastCheck, deployed: releases[0]?.ts };
}

export async function publicHistory(route, signal) {
  if (route.startsWith('/commit?')) {
    const head = new URLSearchParams(route.split('?')[1]).get('sha');
    if (!/^[a-f0-9]{40}$/.test(head)) throw new Error('Invalid revision.');
    const res = await fetch(`https://api.github.com/repos/Nishad94/Nishad94.github.io/commits/${head}`, { signal });
    if (!res.ok) throw new Error('Open this commit on GitHub for details.');
    const result = await res.json();
    return { head, subject: result.commit.message.split('\n')[0], files: result.files.map(f => f.filename),
      additions: result.stats.additions, deletions: result.stats.deletions, published: true };
  }
  const query = new URLSearchParams(route);
  const page = groupEvents([...releases, ...checks], {
    minutes: Number(query.get('minutes')), scope: query.get('scope'),
    end: Number(query.get('end') || Date.now()), before: Number(query.get('before') || Infinity)
  });
  const groups = page.groups.slice(0, 10);
  return { ...page, groups, nextBefore: groups.length < page.groups.length ? groups.at(-1).start : null,
    warning: !lastCheck || Date.now() - lastCheck > 45000 ? 'No recent production check. Showing the last available records.' :
      'Public releases and checks from this tab. Open Owner Studio for continuous local snapshots and Copilot recaps.' };
}
