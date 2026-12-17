import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { validRenderRequest, validStreamUrl } from '../fogsplit/render-pool.js';

const exec = promisify(execFile);

async function aws(args, signal) {
  const { stdout } = await exec('aws', ['appstream', ...args, '--output', 'json', '--no-cli-pager'], {
    signal, timeout: 20000, windowsHide: true
  });
  return stdout.trim() ? JSON.parse(stdout) : {};
}

// One operator-configured application on a dedicated, single-seat, on-demand GPU fleet.
// The public game and model never submit a provider, command, URL, price or instance size.
export function createRenderPool({ fleet, stack, region, enabled, hourly, idle, fees }, execute = aws) {
  const configured = enabled && [fleet, stack, region].every(s => typeof s === 'string' && /^[\w][\w.-]{0,99}$/.test(s));
  let busy = false;
  let quote;
  return async function operate({ action, code, quoteId } = {}, signal) {
    const reject = (status, error) => ({ status, body: { error } });
    if (!configured) return reject(503, 'GPU hosting is off. Configure a dedicated AWS fleet in the local Studio first.');
    if (!['status', 'quote', 'approve', 'invite'].includes(action) ||
        (action !== 'status' && !validRenderRequest(code))) return reject(400, 'Invalid action or map and seed code.');
    if (busy) return reject(409, 'A fleet operation is in progress.');
    if (action === 'approve' || action === 'invite') {
      if (!quote || quote.id !== quoteId || quote.code !== code || quote.session !== signal ||
          quote.expires <= Date.now() || quote.approved !== (action === 'invite')) {
        return reject(403, 'Request a fresh estimate and approve it once.');
      }
      if (action === 'approve') {
        quote.approved = true;
        quote.expires = Date.now() + 15 * 60000;
        // Billing and fleet activation stay in AWS, not a model call or a generated manifest.
        return { status: 200, body: { provider: `https://console.aws.amazon.com/appstream2/home?region=${region}#/fleets` } };
      }
    }
    busy = true;
    const call = (...args) => execute([...args, '--region', region], signal);
    try {
      const { Fleets } = await call('describe-fleets', '--names', fleet);
      const current = Fleets?.[0];
      if (current?.Name !== fleet || current.FleetType !== 'ON_DEMAND' ||
          !current.InstanceType?.startsWith('stream.graphics.') || current.StreamView !== 'APP') {
        return reject(409, 'Expected the configured application-only, on-demand graphics fleet.');
      }
      const info = { state: current.State, gpu: current.InstanceType, available: current.ComputeCapacityStatus?.Available };
      if (action === 'status') return { status: 200, body: info };
      if (current.ComputeCapacityStatus?.Desired !== 1 || current.MaxSessionsPerInstance > 1 ||
          !(current.MaxUserDurationInSeconds > 0 && current.MaxUserDurationInSeconds <= 3600) ||
          !(current.IdleDisconnectTimeoutInSeconds > 0 && current.IdleDisconnectTimeoutInSeconds <= 900) ||
          !(current.DisconnectTimeoutInSeconds > 0 && current.DisconnectTimeoutInSeconds <= 300)) {
        return reject(409, 'Configure one instance, a 1-hour session limit, 15-minute idle and 5-minute disconnect limits or less.');
      }
      if (action === 'quote') {
        if (![hourly, idle, fees].every(n => typeof n === 'string' && /^\d{1,5}(\.\d{1,6})?$/.test(n)) || Number(hourly) <= 0) {
          return reject(503, 'Set the verified AWS hourly, idle and additional USD rates in the Studio terminal.');
        }
        const minutes = current.MaxUserDurationInSeconds / 60;
        const total = (Math.ceil((Number(hourly) * minutes / 60 + Number(fees)) * 100) / 100).toFixed(2);
        quote = { id: randomUUID(), code, session: signal, gpu: info.gpu, duration: minutes,
          approved: false, expires: Date.now() + 5 * 60000 };
        return { status: 200, body: { ...info, fleet, region, hourly, idle, fees, minutes, total, quoteId: quote.id } };
      }
      if (quote.gpu !== info.gpu || quote.duration !== current.MaxUserDurationInSeconds / 60 ||
          quote.expires <= Date.now() || signal?.aborted) return reject(409, 'Fleet changed or approval expired. Review again.');
      if (current.State !== 'RUNNING' || !(info.available > 0)) return reject(409, 'No ready GPU slot. Check fleet status.');
      quote = null;
      const { StreamingURL } = await call('create-streaming-url', '--fleet-name', fleet,
        '--stack-name', stack, '--application-id', 'FOGSPLIT', '--validity', '120',
        '--user-id', randomUUID().replaceAll('-', ''), '--session-context', code);
      if (!validStreamUrl(StreamingURL)) return reject(502, 'AWS did not return a supported streaming link.');
      return { status: 200, body: { url: StreamingURL } };
    } catch (error) {
      return reject(502, error.code === 'ENOENT' ? 'AWS CLI v2 is not installed.' :
        'Could not confirm the AWS operation. Check fleet status in AWS before retrying.');
    } finally {
      busy = false;
    }
  };
}
