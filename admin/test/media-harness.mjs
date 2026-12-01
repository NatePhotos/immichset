/* A stand-in Immich for the upload and video tests, and the app started against it. Sizes are only reported:
   a "3 GB" video is a number in a header, never three gigabytes of data.
   node admin/test/media-harness.mjs   starts the stand-in alone, with sample videos, for a look in a browser */
import { createServer, request } from 'node:http';
import { createServer as netServer } from 'node:net';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const TOKEN = 'media-test-token';
export const ALBUM = '00000000-0000-4000-8000-00000000a001';
export const MiB = 1048576;
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const assetId = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/* assets: [{ id, video, size: original bytes or null when Immich has none, listed: false when the album's size
   search leaves it out (a fresh upload), playback: playback stream bytes or null for an answer with no size }]
   st.upload.mode: 'ok' | 'hangup' (drops the connection after the first bytes) | 'pause' (stops reading for
   st.upload.ms after 1 MiB) | 'slow-answer' (answers st.upload.ms after the last byte) */
export async function fakeImmich(assets = []) {
  const st = { assets, upload: { mode: 'ok', ms: 0 }, uploads: [] };
  const srv = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const j = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.method === 'POST' && u.pathname === '/api/assets') return takeUpload(req, st, j);
    for await (const c of req) void c;
    if (u.pathname === '/api/download/archive') { res.writeHead(200, { 'content-type': 'application/zip' }); return res.end(Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'latin1')); }
    const exif = a => (a.size == null ? {} : { fileSizeInByte: a.size });
    if (u.pathname === '/api/timeline/buckets') return j(200, [{ timeBucket: '2024-01-01T00:00:00.000Z', count: st.assets.length }]);
    if (u.pathname === '/api/timeline/bucket') return j(200, { id: st.assets.map(a => a.id), ratio: st.assets.map(() => 1.5),
      isImage: st.assets.map(a => !a.video), duration: st.assets.map(a => a.duration ?? null), fileCreatedAt: st.assets.map(() => '2024-01-01T00:00:00.000Z') });
    if (u.pathname === '/api/search/metadata') return j(200, { assets: { nextPage: null, items: st.assets.filter(a => a.listed !== false)
      .map(a => ({ id: a.id, originalFileName: a.name || a.id + (a.video ? '.mp4' : '.jpg'), exifInfo: exif(a) })) } });
    if (/^\/api\/albums\/[^/]+\/assets$/.test(u.pathname)) return j(200, [{ success: true }]);
    const m = u.pathname.match(/^\/api\/assets\/([0-9a-f-]{36})(\/original|\/video\/playback|\/thumbnail)?$/);
    const a = m && st.assets.find(x => x.id === m[1]);
    if (a && !m[2]) return j(200, { id: a.id, originalFileName: a.id + '.mp4', exifInfo: exif(a) });
    if (a && a.data && m[2] === '/original') {
      const from = Number(/bytes=(\d+)-/.exec(req.headers.range || '')?.[1] || 0), body = a.data.subarray(from);
      const sent = st.short ? body.subarray(0, Math.max(0, body.length - 1)) : body;
      res.writeHead(req.headers.range ? 206 : 200, { 'content-type': 'application/octet-stream', 'content-length': String(sent.length) });
      return res.end(sent);
    }
    if (a && m[2] !== '/thumbnail') {
      const total = m[2] === '/original' ? a.size : a.playback;
      if (total == null) { res.writeHead(200, { 'content-type': 'video/mp4' }); res.write('x'); return res.end(); }   /* no size and no range */
      if (req.headers.range) { res.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes 0-0/${total}`, 'content-length': '1' }); return res.end('x'); }
      res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': '1' }); return res.end('x');
    }
    if (a) { res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(Buffer.from([0xff, 0xd8, 0xff, 0xd9])); }
    return j(200, []);
  });
  srv.requestTimeout = 0;   /* real Immich allows a day for a request to arrive; Node's own default would cut it at five minutes */
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, st, close: () => { srv.closeAllConnections(); srv.close(); } };
}

function takeUpload(req, st, j) {
  const rec = { bytes: 0, complete: false }, { mode, ms } = st.upload;
  st.uploads.push(rec);
  let paused = false;
  req.on('data', d => {
    rec.bytes += d.length;
    if (mode === 'hangup' && rec.bytes >= 1000) req.socket.destroy();
    if (mode === 'pause' && !paused && rec.bytes >= MiB) { paused = true; req.pause(); setTimeout(() => req.resume(), ms); }
  });
  req.on('end', async () => {
    rec.complete = true;
    if (mode === 'slow-answer') await sleep(ms);
    j(201, { id: randomUUID(), status: 'created' });
  });
}

const freePort = () => new Promise(r => { const s = netServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });

/* the real server.mjs, as its own process, against the stand-in */
export async function startApp(immichUrl, env = {}) {
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  let logs = '';
  const dataDir = mkdtempSync(join(tmpdir(), 'media-'));
  const app = spawn(process.execPath, [join(ROOT, 'server.mjs')], { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, PORT: String(port),
    DATA_DIR: dataDir, WEB_DIR: join(ROOT, 'web'), HEALTH_MINUTES: '0', PREZIP: 'off',
    IMMICH_URL: immichUrl, IMMICH_API_KEY: 'read-key', IMMICH_WRITE_KEY: 'write-key', APP_SECRET: 'a'.repeat(32), ADMIN_TOKEN: TOKEN,
    PUBLIC_URL: base, ...env } });
  app.stdout.on('data', d => logs += d); app.stderr.on('data', d => logs += d);
  const t = Date.now();
  for (;;) {
    try { if ((await fetch(base + '/healthz')).ok) break; } catch {}
    if (Date.now() - t > 15000) throw new Error('did not start\n' + logs);
    await sleep(100);
  }
  return { base, dataDir, logs: () => logs, stop: () => app.kill() };
}

/* One request whose body goes out in timed pieces, [[waitMs, bytes], ...]. Sending stops as soon as an answer
   arrives. Resolves with { status, body, ms }, or { error, ms } when the connection dropped with no answer. */
export function send(base, method, path, headers, pieces) {
  return new Promise(done => {
    const t0 = Date.now(), u = new URL(base + path);
    let answered = false, finished = false;
    const finish = v => { if (!finished) { finished = true; done({ ...v, ms: Date.now() - t0 }); } };
    const q = request({ host: u.hostname, port: u.port, method, path: u.pathname + u.search, headers });
    q.on('response', res => {
      answered = true;
      let b = '';
      const end = () => { let body = null; try { body = JSON.parse(b); } catch {} finish({ status: res.statusCode, body }); };
      res.on('data', d => b += d); res.on('end', end); res.on('close', end); res.on('error', () => {});
    });
    q.on('error', e => finish({ error: e.code || e.message }));
    (async () => {
      for (const [wait, size] of pieces) {
        await sleep(wait);
        if (answered || q.destroyed) return;
        q.write(Buffer.alloc(size, 1));
      }
      if (!answered && !q.destroyed) q.end();
    })();
  });
}
export const steady = (ms, every, size) => Array.from({ length: Math.round(ms / every) }, () => [every, size]);

if (import.meta.url === `file://${process.argv[1]}`) {
  const GB = 1024 * MiB;
  const imm = await fakeImmich([
    { id: assetId(1), video: false, size: 5 * MiB },
    { id: assetId(2), video: true, size: GB, playback: 200 * MiB },
    { id: assetId(3), video: true, size: 3 * GB, playback: 300 * MiB },
    { id: assetId(4), video: true, size: 3 * GB, playback: 3 * GB },
    { id: assetId(5), video: true, size: 3 * GB, playback: null },
  ]);
  console.log(`stand-in Immich on ${imm.url}, album ${ALBUM}`);
}
