// Local test server (for development only): serves dist/ and runs the Netlify Functions with a local
// Blobs store, so the whole app can be tested without deploying. Run: npm run build && npm run dev:server
// Then open http://localhost:8888 and use the local-only passcode below (not the real band passcode).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BlobsServer } from '@netlify/blobs/server';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.BAND_PASSCODE = 'jam123';
process.env.SESSION_SECRET = 'local-dev-secret-0123456789abcdefghij';
process.env.PICKY_FAKE = process.env.PICKY_FAKE ?? '1'; // canned Picky answers locally (no AI key here)
const PORT = Number(process.env.PORT || 8888);
const BLOBS_PORT = Number(process.env.BLOBS_PORT || 8971);
const token = randomUUID();
const blobs = new BlobsServer({ directory: process.env.TABULOUS_DATA || path.join(ROOT, '.local-blobs'), port: BLOBS_PORT, token });
await blobs.start();
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ siteID: 'site1', token, edgeURL: `http://localhost:${BLOBS_PORT}`, uncachedEdgeURL: `http://localhost:${BLOBS_PORT}` })).toString('base64');

const fns: { paths: string[]; handler: (r: Request) => Promise<Response> }[] = [];
for (const f of fs.readdirSync(path.join(ROOT, 'netlify/functions')).filter((x) => x.endsWith('.mts')).map((x) => x.replace(/\.mts$/, ''))) {
  const m = await import(pathToFileURL(path.join(ROOT, "netlify/functions", f + ".mts")).href);
  const p = m.config.path; fns.push({ paths: Array.isArray(p) ? p : [p], handler: m.default });
}
const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.sf2': 'application/octet-stream', '.woff2': 'font/woff2', '.woff': 'font/woff', '.otf': 'font/otf', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.mp3': 'audio/mpeg', '.onnx': 'application/octet-stream' };
http.createServer(async (req, res) => {
  const url = new URL(req.url!, `http://localhost:${PORT}`);
  const fn = fns.find((f) => f.paths.includes(url.pathname));
  if (fn) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(url, { method: req.method, headers: req.headers as any, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body });
    try {
      const r = await fn.handler(request);
      const headers: Record<string, string> = {};
      r.headers.forEach((v, k) => { headers[k] = v.replace('; Secure', ''); });
      res.writeHead(r.status, headers);
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { console.error(e); res.writeHead(500); res.end(String(e)); }
    return;
  }
  let file = path.join(ROOT, 'dist', decodeURIComponent(url.pathname));
  if (!file.startsWith(path.join(ROOT, 'dist')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(ROOT, 'dist/index.html');
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => {
  console.log('Local preview listening on ' + PORT);
  process.send?.('ready');
});
if (process.connected) process.on('disconnect', () => process.exit());
