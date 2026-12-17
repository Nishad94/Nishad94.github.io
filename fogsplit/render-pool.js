import { formatSeedHash, parseSeedHash } from './sim.js';

export function renderRequestCode(mapId, seed) {
  return formatSeedHash(mapId, seed).slice('#seed='.length);
}

export function validRenderRequest(code) {
  if (typeof code !== 'string' || !/^(nyc|sf|stadium)-[a-z0-9]{1,7}$/.test(code)) return false;
  const parsed = parseSeedHash(`#seed=${code}`);
  return !!parsed?.seed && renderRequestCode(parsed.mapId, parsed.seed) === code;
}

export function validStreamUrl(raw) {
  if (typeof raw !== 'string' || !URL.canParse(raw)) return false;
  const url = new URL(raw);
  return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    /^appstream2\.[a-z0-9-]+\.aws\.amazon\.com$/.test(url.hostname) &&
    url.pathname === '/authenticate' && !!url.searchParams.get('parameters');
}
