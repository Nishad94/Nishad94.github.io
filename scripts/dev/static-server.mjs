// Minimal static file server for verification scripts (serves any directory; no Pages build needed, or point it at _site).
// Hardened: stays inside `root` (sibling-prefix safe), never throws after headers are sent, no-store caching so edits are seen.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, relative, isAbsolute, sep } from 'node:path';

export const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8'
});

// Resolve a request path to a file under root, or null if it escapes root.
export function resolveInside(root, urlPath) {
  let path;
  try { path = decodeURIComponent(urlPath); } catch { return null; }
  if (path.includes('\0')) return null;
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  const rel = relative(root, file);
  return rel === '' || rel.startsWith('..' + sep) || rel === '..' || isAbsolute(rel) ? null : file;
}

export async function startStaticServer({ root, port = 0, host = '127.0.0.1' }) {
  const server = createServer(async (req, res) => {
    try {
      const file = resolveInside(root, new URL(req.url, 'http://x').pathname);
      if (!file) { res.writeHead(403); return res.end('forbidden'); }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      if (!res.headersSent) { res.writeHead(404); res.end('not found'); } else res.end();
    }
  });
  await new Promise(r => server.listen(port, host, r));
  return { base: `http://${host}:${server.address().port}`, close: () => new Promise(r => server.close(r)) };
}
