import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { dispatcherJSON, dispatcherOrigin, hasMetricsToken, readMetrics } from './studio-ops.mjs';

const title = '🤖 Review dispatcher: ops-alert';
const marker = '<!-- review-dispatch:v1 ops-alert -->';

const owner = 'Nishad94';
const managedLabel = /^(?:(?:status|priority|area|type):|(?:ops-tracking|studio|fogsplit|pune|epic|enhancement|bug|research|documentation|testing)$)/i;

function thresholds(metrics, now) {
  const alerts = [];
  if (metrics.mode !== 'off' && metrics.heartbeat !== null && now - metrics.heartbeat > 15 * 60000) {
    alerts.push('Heartbeat is more than 15 minutes old.');
  }
  if (metrics.queue.dead > 0) alerts.push(`Dead-letter jobs: ${metrics.queue.dead}.`);
  if (metrics.errorRate > .1) alerts.push('Error rate exceeds 10%.');
  if (metrics.analytics.cpuP99 > 8) alerts.push(`CPU P99: ${metrics.analytics.cpuP99} ms (above 8 ms).`);
  if (metrics.analytics.cpuExceeded > 1) alerts.push(`CPU limit exceeded ${metrics.analytics.cpuExceeded} times.`);
  if (metrics.analytics.memoryExceeded > 0) alerts.push(`Memory limit exceeded ${metrics.analytics.memoryExceeded} times.`);
  if (metrics.analytics.resourcesExceeded > 1) alerts.push(`Resource limit exceeded ${metrics.analytics.resourcesExceeded} times.`);
  for (const [key, value] of Object.entries(metrics.quota)) {
    if (value > .8) alerts.push(`Free quota for ${key} exceeds 80%.`);
  }
  const expiry = metrics.github.expiresAt;
  if (expiry !== null && expiry - now <= 14 * 86400000) {
    alerts.push('GitHub token expires within 14 days or has expired.');
  }
  return alerts;
}

async function previousFailure(api, runNumber) {
  const { workflow_runs: runs } = await api('/actions/workflows/dispatcher-probe.yml/runs?event=schedule&status=completed&per_page=5');
  const previous = runs.find(run => run.run_number === runNumber - 1);
  if (!previous) return false;
  const { jobs } = await api(`/actions/runs/${previous.id}/jobs`);
  return jobs.some(job => job.steps?.some(step =>
    step.name === 'Unhealthy sample' && step.conclusion === 'success'));
}

async function reconcile(api, alerts) {
  let issue;
  for (let page = 1; !issue; page++) {
    const issues = await api(`/issues?creator=github-actions%5Bbot%5D&state=all&per_page=100&page=${page}`);
    issue = issues.find(item => !item.pull_request && item.user?.login === 'github-actions[bot]' &&
      item.body?.startsWith(marker));
    if (issues.length < 100) break;
  }
  const state = alerts.length ? 'open' : 'closed';
  const body = `${marker}\n\n` + (alerts.length
    ? alerts.map(message => `- ${message}`).join('\n')
    : 'Recovered. The latest dispatcher checks passed.');
  const required = [alerts.length ? 'status:ready' : 'status:needs-review', 'priority:p1', 'ops-tracking', 'bug'];
  if (!issue) {
    if (alerts.length) await api('/issues', 'POST', { title, body, labels: required, assignees: [owner] });
    return;
  }
  const current = issue.labels.map(label => label.name);
  const labels = [...current.filter(name => !managedLabel.test(name)), ...required];
  const assignees = issue.assignees.map(user => user.login);
  const changes = {};
  if (labels.length !== current.length || required.some(name => !current.includes(name))) changes.labels = labels;
  if (!assignees.includes(owner)) changes.assignees = [...assignees, owner];
  if (issue.state !== state || issue.title !== title || issue.body.replaceAll('\r\n', '\n') !== body) {
    Object.assign(changes, { state, title, body });
  }
  if (Object.keys(changes).length) await api(`/issues/${issue.number}`, 'PATCH', changes);
}

export async function runProbe({
  origin, token, api, runNumber, recordSample, fetchImpl = fetch, now = Date.now()
}) {
  if (!origin || !hasMetricsToken(token)) return;
  const base = dispatcherOrigin(origin);
  if (!base.startsWith('https://')) throw new Error('Expected HTTPS.');
  const options = { token, fetchImpl };
  const check = path => dispatcherJSON(base, path, options).then(data => data?.ok === true, () => false);
  const [healthy, ready, metrics] = await Promise.all([
    check('/healthz'),
    check('/readyz'),
    readMetrics(base, options).catch(() => null)
  ]);
  const failed = !healthy || !metrics || (metrics.mode !== 'off' &&
    (!ready || metrics.heartbeat === null || metrics.heartbeat > now + 60000));
  await recordSample(failed);
  const alerts = metrics ? thresholds(metrics, now) : [];
  if (failed) {
    if (await previousFailure(api, runNumber)) alerts.unshift('Two consecutive health checks failed.');
    // One failed sample is not evidence of recovery either.
    if (!alerts.length) return;
  }
  await reconcile(api, alerts);
}

async function github(path, method = 'GET', payload) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
    method, redirect: 'error', signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error('GitHub request failed.');
  return response.json();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    await runProbe({
      origin: process.env.DISPATCHER_URL, token: process.env.DISPATCHER_METRICS_TOKEN,
      api: github, runNumber: Number(process.env.GITHUB_RUN_NUMBER),
      recordSample: failed => appendFile(process.env.GITHUB_OUTPUT, `unhealthy=${failed}\n`)
    });
  } catch {
    // Errors from URL parsing and fetch can contain private endpoint information.
    console.error('Dispatcher probe failed. Check configuration and workflow permissions.');
    process.exitCode = 1;
  }
}
