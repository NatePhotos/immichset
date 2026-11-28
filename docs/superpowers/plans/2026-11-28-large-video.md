# Large Videos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A video of about 10 GB is uploaded once. Clients play Immich's lighter playback copy of any video over 2048 MB and still download the original. The admin's preview of such a video says whether that copy exists yet.

**Architecture:** Everything lives in the files that exist today. No new module is added, so `deploy.sh` and the `Dockerfile` do not change. Node's server-wide `requestTimeout` is switched off. A per-request `receiveLimit()` applies the same 5 minutes to each request instead, and the upload route lifts it once admin access is checked. `uploadToImmich` pulls the browser's body one piece at a time (so Immich's backpressure reaches the browser) and stops an upload after 2 minutes with no data. That idle clock runs only while a piece is being waited for. Video sizes come from the existing `albumSizeMap` cache, with a fallback that asks Immich about one asset (kept 10 min when known, 1 min when unknown). The gallery page's asset lists carry `playbackOnly`, the `video-orig` stream refuses large videos, and a new admin route compares the playback stream's size with the original's.

**Tech Stack:** Node 26 (`node:http`, global `fetch`/undici), plain HTML pages with inline script, `node --test`.

## Global Constraints

- `UPLOAD_MAX_VIDEO_MB` default: **12288** (was 4096). This applies in `config/settings.mjs`, both fallbacks in `web/admin.html`, `docker-compose.example.yml` and `README.md`. A value already set in the environment or the settings file is kept.
- General limit on receiving a request: **300000 ms**, per request, answered `408 {"error":"request_timeout"}`. The headers limit stays at Node's default (60 s, untouched).
- Upload (`POST /api/admin/upload`) after admin access is checked: **no total limit**, stopped after **120000 ms** with no data from the browser.
- Test-only knobs are hidden, env-only settings: `IMMICHSET_REQUEST_LIMIT_MS` (key `requestLimitMs`, default 300000) and `IMMICHSET_UPLOAD_IDLE_MS` (key `uploadIdleMs`, default 120000).
- Upload messages: over the limit → `413` `Videos must be under N MB` / `Photos must be under N MB`. Anything else → `400` `The upload was interrupted. Try it again.` The admin page shows that same text when the connection drops.
- Large video: original size `> 2048 * 1048576` bytes, or size unknown (0 or missing). The threshold is fixed.
- Asset list field: `playbackOnly` (boolean, videos only). A refused stream answers `403 {"error":"playback_only"}`.
- Admin copy status, exact text: `Viewing copy ready · <mb(copyBytes)>`, `No smaller copy yet`, `Couldn't check the viewing copy` (ASCII apostrophe).
- Commits: author is already `NatePhotos <nossonorgel@gmail.com>`. No `Co-Authored-By`, no AI mention. The message describes only the change. Never push. Never `git stash`, never `git add -p`, never `git add` a file that has other uncommitted work (see Task 0).
- The repo is public: use placeholder names only (`example.test`, `long-films`) and no NAS hostnames. Never print `.deploy.env`.

---

## Before starting: the folder must be free

While this plan was being finalized, other work was actively changing this folder, including `server.mjs`, `deploy.sh`, the `Dockerfile` and `site/test/deploy-files.test.mjs`. The file states, test count, line numbers and deploy comparison recorded below may be out of date.

- [ ] Do not start until the other work is finished, or the owner has confirmed that nothing else is editing this folder. The commit procedure cannot separate edits made by someone else between its snapshot and stage steps.
- [ ] Run `git status --short` again and use that output, not the list in Task 0, as the other work that must stay untouched. This plan file may appear as untracked.
- [ ] Check that every quoted insertion point still exists and identifies one place. If code has moved or changed, update the plan before editing.
- [ ] Check the live Immich version. An older version may stop receiving an upload after 5 minutes, which this app cannot change.

---

## File map

| File | Change |
|---|---|
| `config/settings.mjs` (dirty) | default 12288; two hidden internal settings |
| `server.mjs` (dirty) | `receiveLimit`, `server.requestTimeout = 0`, pull-based `uploadToImmich`, upload route errors, large-video block, `/assets` marking, `video-orig` gate, `/api/admin/video-copy/:id` |
| `web/admin.html` (dirty) | fallbacks 12288, interrupted message, copy status in the lightbox |
| `web/index.html` (clean) | `vqStart` early return for `a.playbackOnly` |
| `docker-compose.example.yml` (dirty), `README.md` (clean) | 12288 |
| `config/test/store.test.mjs` (clean) | default and hidden-limit tests |
| `admin/test/media-harness.mjs` (new) | stand-in Immich and app launcher |
| `admin/test/upload-time.test.mjs` (new), `admin/test/large-video.test.mjs` (new) | tests (`admin/test` is in the CI list) |

"Dirty" means the file holds uncommitted work that belongs to someone else. Every edit below is located by quoting unique existing text. Line numbers are approximate, taken from the working tree at planning time.

---

### Task 0: Baseline and the commit procedure

**Files:** none changed.

- [ ] **Step 1: Record the starting point.**
```bash
cd /Users/nate/immichset-website
W="${TMPDIR:-/tmp}/large-video-work"; rm -rf "$W"; mkdir -p "$W"
git rev-parse HEAD > "$W/base"; cat "$W/base"          # expect 25c2bff... (the spec commit)
git status --short                                       # expect the other work: M .gitignore config/settings.mjs deploy.sh docker-compose.example.yml prototype/package.json server.mjs site/publish.mjs site/routes.mjs web/admin.html; ?? .claude/ prototype/scripts/publish-main.sh site/combine.mjs site/test/combine.test.mjs
git diff > "$W/other-work-at-start.patch"
node --test admin/test health/test zip/test mail/test config/test design/test setup/test site/test documents/test install/test docs/test dropbox/test 2>&1 | tail -8
```
Expected: `ℹ fail 0`, about 550 tests.

- [ ] **Step 2: Learn the commit procedure.** Every task uses it. For a **dirty** file, the task's own change goes into the index as a patch made from a snapshot. Clean and new files are added normally. The snapshot step comes **before** any edit to that file:
```bash
# SNAPSHOT (task N, list the dirty files the task edits)
T="${TMPDIR:-/tmp}/large-video-work/taskN"; rm -rf "$T"; mkdir -p "$T/before"
for f in <dirty files>; do mkdir -p "$T/before/$(dirname "$f")"; cp "$f" "$T/before/$f"; done
```
```bash
# STAGE (same task)
T="${TMPDIR:-/tmp}/large-video-work/taskN"; : > "$T/task.patch"
for f in <dirty files>; do diff -u --label "a/$f" --label "b/$f" "$T/before/$f" "$f" >> "$T/task.patch"; done
cat "$T/task.patch"                     # read it: every hunk must be this task's change and nothing else
git apply --cached --check "$T/task.patch" && git apply --cached "$T/task.patch"
git add <new or clean files>
git diff --cached --stat
git diff --cached | grep -cE "mainSite|MAIN_SITE|siteOrigin|names\.set|c\.names|combine"    # must print 0
```
If `git apply --cached --check` fails, or the grep prints more than 0, stop and report. Do not stage another way. After each commit, `git status --short` must still list the other work exactly as in Step 1.

---

### Task 1: Video upload limit defaults to 12288 MB

**Files:** Modify `config/settings.mjs:31`, `web/admin.html:392,551`, `docker-compose.example.yml:35`, `README.md:118`. Test: `config/test/store.test.mjs:18` plus a new test.
**Interfaces:** Produces `CFG.uploadMaxVideoMb` default 12288.

- [ ] **Step 1: Snapshot** `config/settings.mjs web/admin.html docker-compose.example.yml` with `T=.../task1` (Task 0 procedure).
- [ ] **Step 2: Write the failing test.** In `config/test/store.test.mjs`, in `legacy`, replace `uploadMaxVideoMb: Number(e.UPLOAD_MAX_VIDEO_MB || 4096),` with `uploadMaxVideoMb: Number(e.UPLOAD_MAX_VIDEO_MB || 12288),`. Then insert directly before the line `test('the live install\'s shape: the four essentials from env and nothing else', () => {`:
```js
test('the largest video is 12288 MB by default, and a value already set in the environment or the settings file is kept', () => {
  assert.equal(viaConfig({}).uploadMaxVideoMb, 12288);
  assert.equal(viaConfig({ UPLOAD_MAX_VIDEO_MB: '4096' }).uploadMaxVideoMb, 4096);
  const dir = tmp();
  saveFile(dir, { UPLOAD_MAX_VIDEO_MB: '6000' });
  assert.equal(toCfg(loadConfig({ UPLOAD_MAX_VIDEO_MB: '4096' }, dir, { generate: false })).uploadMaxVideoMb, 6000);
});

```
- [ ] **Step 3: Run** `node --test config/test/store.test.mjs`. Expected failures: `golden` (4096 !== 12288) and the new test.
- [ ] **Step 4: Implement.** Make these exact replacements:
  - `config/settings.mjs`: `{ def: 4096, live: true, label: 'Largest video, MB' }` → `{ def: 12288, live: true, label: 'Largest video, MB' }`
  - `web/admin.html`: `uploadMaxVideoMb: 4096, caps: {}` → `uploadMaxVideoMb: 12288, caps: {}`; and `S.uploadMaxVideoMb = (b && b.uploadMaxVideoMb) || 4096;` → `... || 12288;`
  - `docker-compose.example.yml`: `      UPLOAD_MAX_VIDEO_MB: "4096"   # per video; files are streamed, not buffered` → `      UPLOAD_MAX_VIDEO_MB: "12288"  # per video; files are streamed, not buffered`
  - `README.md`: `` `UPLOAD_MAX_VIDEO_MB` a video (default 4096). `` → `` `UPLOAD_MAX_VIDEO_MB` a video (default 12288). ``
- [ ] **Step 5: Run** `node --test config/test install/test`. Expected: all pass.
- [ ] **Step 6: Commit.** STAGE with the dirty files `config/settings.mjs web/admin.html docker-compose.example.yml`, then `git add README.md config/test/store.test.mjs`. Then `git commit -m "Uploads: the largest video defaults to 12288 MB"`.

---

### Task 2: Per-request receive limit; the upload route lifts it

**Files:** Modify `config/settings.mjs` (after line 79), `server.mjs` (after `isoOrNow` ~650, the handler ~1371, before ~1520, the upload route ~2650). Create `admin/test/media-harness.mjs` and `admin/test/upload-time.test.mjs`. Modify `config/test/store.test.mjs`.
**Interfaces:** Produces `CFG.requestLimitMs`, `CFG.uploadIdleMs`, `function receiveLimit(req, res, ms) → () => void` and `req.endReceiveLimit()`. The harness exports `fakeImmich(assets) → {url, st, close}`, `startApp(immichUrl, env) → {base, logs, stop}`, `send(base, method, path, headers, pieces) → {status, body, ms} | {error, ms}`, `steady(ms, every, size)`, `assetId(n)`, `TOKEN`, `ALBUM`, `MiB` and `sleep`.

- [ ] **Step 1: Snapshot** `config/settings.mjs server.mjs` (`T=.../task2`).
- [ ] **Step 2: Create `admin/test/media-harness.mjs`** with exactly this content:
```js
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
    const exif = a => (a.size == null ? {} : { fileSizeInByte: a.size });
    if (u.pathname === '/api/timeline/buckets') return j(200, [{ timeBucket: '2024-01-01T00:00:00.000Z', count: st.assets.length }]);
    if (u.pathname === '/api/timeline/bucket') return j(200, { id: st.assets.map(a => a.id), ratio: st.assets.map(() => 1.5),
      isImage: st.assets.map(a => !a.video), fileCreatedAt: st.assets.map(() => '2024-01-01T00:00:00.000Z') });
    if (u.pathname === '/api/search/metadata') return j(200, { assets: { nextPage: null, items: st.assets.filter(a => a.listed !== false)
      .map(a => ({ id: a.id, originalFileName: a.id + (a.video ? '.mp4' : '.jpg'), exifInfo: exif(a) })) } });
    if (/^\/api\/albums\/[^/]+\/assets$/.test(u.pathname)) return j(200, [{ success: true }]);
    const m = u.pathname.match(/^\/api\/assets\/([0-9a-f-]{36})(\/original|\/video\/playback|\/thumbnail)?$/);
    const a = m && st.assets.find(x => x.id === m[1]);
    if (a && !m[2]) return j(200, { id: a.id, originalFileName: a.id + '.mp4', exifInfo: exif(a) });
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
  const app = spawn(process.execPath, [join(ROOT, 'server.mjs')], { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, PORT: String(port),
    DATA_DIR: mkdtempSync(join(tmpdir(), 'media-')), WEB_DIR: join(ROOT, 'web'), HEALTH_MINUTES: '0', PREZIP: 'off',
    IMMICH_URL: immichUrl, IMMICH_API_KEY: 'read-key', IMMICH_WRITE_KEY: 'write-key', APP_SECRET: 'a'.repeat(32), ADMIN_TOKEN: TOKEN,
    PUBLIC_URL: base, ...env } });
  app.stdout.on('data', d => logs += d); app.stderr.on('data', d => logs += d);
  const t = Date.now();
  for (;;) {
    try { if ((await fetch(base + '/healthz')).ok) break; } catch {}
    if (Date.now() - t > 15000) throw new Error('did not start\n' + logs);
    await sleep(100);
  }
  return { base, logs: () => logs, stop: () => app.kill() };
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
```
(`node --test admin/test` only runs `*.test.mjs` files, so this helper is never run as a test. That was verified.)

- [ ] **Step 3: Create `admin/test/upload-time.test.mjs`:**
```js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeImmich, startApp, send, steady, TOKEN, ALBUM, MiB } from './media-harness.mjs';

/* The limits are cut from five minutes and two minutes to 1.5 s and 0.8 s, so the tests run in seconds. */
const LIMIT = 1500, IDLE = 800;
let imm, app;
before(async () => {
  imm = await fakeImmich();
  app = await startApp(imm.url, { IMMICHSET_REQUEST_LIMIT_MS: String(LIMIT), IMMICHSET_UPLOAD_IDLE_MS: String(IDLE), UPLOAD_MAX_MB: '1' });
});
after(() => { app?.stop(); imm?.close(); });
const up = (name, headers, pieces) => send(app.base, 'POST', `/api/admin/upload?albumId=${ALBUM}&name=${name}`,
  { 'x-admin-token': TOKEN, 'content-type': 'application/octet-stream', ...headers }, pieces);
const lastUpload = () => imm.st.uploads.at(-1);

test('an upload outlasts the general time limit while data keeps coming, and reaches Immich whole', { timeout: 15000 }, async () => {
  imm.st.upload = { mode: 'ok', ms: 0 };
  const r = await up('long.jpg', { 'content-length': '300000' }, steady(3000, 200, 20000));
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.body.status, 'created');
  assert.ok(r.ms >= 2800, `took ${r.ms} ms`);
  assert.equal(lastUpload().complete, true);
  assert.ok(lastUpload().bytes > 300000);
});

test('every other request is still cut off at the general time limit', { timeout: 15000 }, async () => {
  const r = await send(app.base, 'POST', '/api/admin/galleries', { 'x-admin-token': TOKEN, 'content-type': 'application/json', 'content-length': '15000' },
    steady(3000, 200, 1000));
  assert.equal(r.status, 408, JSON.stringify(r));
  assert.ok(r.ms >= LIMIT - 100 && r.ms < 2900, `took ${r.ms} ms`);
});
```
- [ ] **Step 4: Add the settings test.** In `config/test/store.test.mjs`, insert directly before `test('the live install\'s shape: the four essentials from env and nothing else', () => {`:
```js
test('the time limits on receiving requests are internal: five and two minutes unless set in the environment, never shown', () => {
  const c = viaConfig({});
  assert.equal(c.requestLimitMs, 300000); assert.equal(c.uploadIdleMs, 120000);
  const t = viaConfig({ IMMICHSET_REQUEST_LIMIT_MS: '1500', IMMICHSET_UPLOAD_IDLE_MS: '800' });
  assert.equal(t.requestLimitMs, 1500); assert.equal(t.uploadIdleMs, 800);
  const shown = redact(loadConfig({ IMMICHSET_REQUEST_LIMIT_MS: '1500' }, tmp(), { generate: false }));
  assert.equal(shown.IMMICHSET_REQUEST_LIMIT_MS, undefined); assert.equal(shown.IMMICHSET_UPLOAD_IDLE_MS, undefined);
});

```
- [ ] **Step 5: Run** `node --test admin/test/upload-time.test.mjs config/test/store.test.mjs`. Expected:
  - The "outlasts" test already passes, because Node's 300 s default is far above 3 s. It guards against regressions.
  - "every other request" fails: `actual: 502, expected: 408` after about 3 s.
  - The time-limits settings test fails on `undefined`.
- [ ] **Step 6: Implement.**
  - `config/settings.mjs`: directly after the line `  S('setupFromInternet', 'SETUP_FROM_INTERNET', 'internal', 'flag', { envOnly: true, hidden: true }),` insert:
```js
  /* how long a request may take to arrive (an upload, once admin access is checked, has no total limit) and how long an
     upload may go without data; only the tests change these, since they cannot wait minutes */
  S('requestLimitMs', 'IMMICHSET_REQUEST_LIMIT_MS', 'internal', 'int', { def: 300000, envOnly: true, hidden: true }),
  S('uploadIdleMs', 'IMMICHSET_UPLOAD_IDLE_MS', 'internal', 'int', { def: 120000, envOnly: true, hidden: true }),
```
  - `server.mjs`: directly after the line `function isoOrNow(v) { const d = new Date(v || ''); return isNaN(d) ? new Date().toISOString() : d.toISOString(); }` insert:
```js

/* Node's own limit on receiving a request covers the whole server, so it is off (see server.requestTimeout) and this
   applies the same limit to each request instead: a request not fully received after `ms` is answered 408 and its
   connection closed. The returned function lifts it, which the upload route does once admin access is checked. */
function receiveLimit(req, res, ms) {
  if (!ms) return () => {};
  const t = setTimeout(() => {
    if (req.complete) return;
    if (res.headersSent) return req.socket?.destroy();
    json(res, 408, { error: 'request_timeout' }, { connection: 'close' });
    res.once('finish', () => req.socket?.destroy());
  }, ms);
  t.unref();
  const lift = () => clearTimeout(t);
  req.once('close', lift);
  return lift;
}
```
  - `server.mjs`, in `const server = createServer(async (req, res) => {`: after the line `  res.gzOk = /\bgzip\b/.test(req.headers['accept-encoding'] || '');` insert `  req.endReceiveLimit = receiveLimit(req, res, CFG.requestLimitMs);`
  - `server.mjs`: directly before the line `/* what the page needs to draw the cover and pick the right gate; base is where its other routes live */` insert:
```js
/* receiveLimit() does this per request; the limit on receiving headers (60 s) stays as it is */
server.requestTimeout = 0;

```
  - `server.mjs`, upload route: after the line `    const when = isoOrNow(url.searchParams.get('created'));` insert:
```js
    /* admin access is checked: a big file on a slow line may take hours, so there is no total limit, only CFG.uploadIdleMs */
    req.endReceiveLimit?.();
```
- [ ] **Step 7: Run** `node --check server.mjs && node --test admin/test/upload-time.test.mjs config/test`. Expected: all pass.
- [ ] **Step 8: Commit.** STAGE with the dirty files `config/settings.mjs server.mjs`, then `git add admin/test/media-harness.mjs admin/test/upload-time.test.mjs config/test/store.test.mjs`. Then `git commit -m "Uploads: no total time limit once admin access is checked; every other request keeps five minutes"`.

---

### Task 3: Idle stop, backpressure, and "interrupted" versus "too large"

**Files:** Modify `server.mjs` (`uploadToImmich` ~998-1030; upload route catch ~2650) and `web/admin.html:1483`. Test: append to `admin/test/upload-time.test.mjs`.
**Interfaces:** `uploadToImmich(req, name, when, cap, idleMs = 0) → Promise<{ r: Response, bytes: number }>`. It rejects with `Error & { tooLarge: boolean }`. Adds `const UPLOAD_INTERRUPTED`.

- [ ] **Step 1: Snapshot** `server.mjs web/admin.html` (`T=.../task3`).
- [ ] **Step 2: Append these tests** to the end of `admin/test/upload-time.test.mjs`:
```js
const INTERRUPTED = 'The upload was interrupted. Try it again.';

test('an upload that stops sending is stopped after the idle limit and reported as interrupted', { timeout: 15000 }, async () => {
  imm.st.upload = { mode: 'ok', ms: 0 };
  const r = await up('stall.jpg', { 'content-length': '40000' }, [[0, 20000], [3000, 20000]]);
  assert.equal(r.status, 400, JSON.stringify(r));
  assert.equal(r.body.error, INTERRUPTED);
  assert.ok(r.ms < 2500, `took ${r.ms} ms`);
  assert.equal(lastUpload().complete, false, 'Immich never got a whole file');
});

test('a pause while Immich catches up is not the browser going quiet', { timeout: 20000 }, async () => {
  imm.st.upload = { mode: 'pause', ms: 2000 };
  const r = await up('big.mp4', { 'content-length': String(32 * MiB) }, Array.from({ length: 32 }, () => [0, MiB]));
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(lastUpload().complete, true);
});

test('waiting for Immich to answer after the last byte is not the browser going quiet', { timeout: 15000 }, async () => {
  imm.st.upload = { mode: 'slow-answer', ms: 2000 };
  const r = await up('wait.jpg', { 'content-length': '50000' }, [[0, 50000]]);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.ok(r.ms >= 1900, `took ${r.ms} ms`);
});

test('an upload cut off on the way to Immich is reported as interrupted, not as too large', { timeout: 15000 }, async () => {
  imm.st.upload = { mode: 'hangup', ms: 0 };
  const r = await up('cut.jpg', { 'content-length': '6000' }, [[0, 2000], [300, 2000], [300, 2000]]);
  assert.equal(r.status, 400, JSON.stringify(r));
  assert.equal(r.body.error, INTERRUPTED);
});

test('an upload over the size limit reports the limit, whether its size was declared or not', { timeout: 15000 }, async () => {
  imm.st.upload = { mode: 'ok', ms: 0 };
  const declared = await up('huge.jpg', { 'content-length': String(2 * MiB) }, [[300, 1000]]);
  assert.equal(declared.status, 413, JSON.stringify(declared));
  assert.equal(declared.body.error, 'Photos must be under 1 MB');
  const streamed = await up('huge.jpg', {}, steady(300, 50, 300000));
  assert.equal(streamed.status, 413, JSON.stringify(streamed));
  assert.equal(streamed.body.error, 'Photos must be under 1 MB');
});

test('the admin page says an upload was interrupted when the connection drops', () => {
  const admin = readFileSync(new URL('../../web/admin.html', import.meta.url), 'utf8');
  assert.ok(admin.includes('x.onerror = function(){ resolve({ ok:false, error:"The upload was interrupted. Try it again." }); };'));
});

/* The real thing: over five minutes, with the limits the app really runs with, and the upload passed on to
   Immich by the same fetch the app always uses. About six minutes, so only when asked for. */
test('a real-length upload: more than five minutes, default limits', { timeout: 420000,
  skip: process.env.IMMICHSET_LONG_TEST ? false : 'set IMMICHSET_LONG_TEST=1 to run it (about six minutes)' }, async () => {
  const slow = await startApp(imm.url);
  try {
    imm.st.upload = { mode: 'ok', ms: 0 };
    const r = await send(slow.base, 'POST', `/api/admin/upload?albumId=${ALBUM}&name=film.mp4`,
      { 'x-admin-token': TOKEN, 'content-type': 'video/mp4', 'content-length': String(330 * 1000) }, steady(330000, 1000, 1000));
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.ok(r.ms > 300000, `took ${r.ms} ms`);
    assert.equal(lastUpload().complete, true);
  } finally { slow.stop(); }
});
```
- [ ] **Step 3: Run** `node --test admin/test/upload-time.test.mjs`. Expected failures:
  - stall: `actual: 200, expected: 400`
  - cut-off: `actual: 413, expected: 400`
  - admin page check

  The pause, slow-answer and size-limit tests pass already (they guard). The real-length test is skipped.
- [ ] **Step 4: Implement in `server.mjs`.**
  - Replace these two lines:
```js
/* Send the file to Immich as it arrives. A video runs to gigabytes, and holding one in
   the container's memory to hand over as a Blob would be the end of a small NAS. */
function uploadToImmich(req, name, when, cap) {
```
  with:
```js
const UPLOAD_INTERRUPTED = 'The upload was interrupted. Try it again.';

/* Send the file to Immich as it arrives. A video runs to gigabytes, and holding one in
   the container's memory to hand over as a Blob would be the end of a small NAS. It is pulled a piece
   at a time, so a slow Immich slows the browser down instead of filling memory. `idleMs` stops an upload
   when the browser sends nothing for that long; it counts only while a piece is being waited for, so a
   pause while Immich catches up, or while it answers after the last byte, is not the browser going quiet.
   A failure says whether the file was too large (`tooLarge`); anything else is an interrupted upload. */
function uploadToImmich(req, name, when, cap, idleMs = 0) {
```
  - In that function, replace the block that starts `  let sent = 0;\n  const body = new ReadableStream({\n    async start(c) {` and ends `      c.enqueue(tail); c.close();\n    },\n  });` with:
```js
  const chunks = req[Symbol.asyncIterator]();
  let sent = 0, tooLarge = false;
  const body = new ReadableStream({
    start(c) { c.enqueue(head); },
    async pull(c) {
      let timer, next;
      const quiet = new Promise((_, fail) => { if (idleMs) timer = setTimeout(() => fail(new Error(`nothing arrived for ${idleMs} ms`)), idleMs); });
      try { next = await Promise.race([chunks.next(), quiet]); }
      catch (e) { c.error(e); return; }                                  /* the browser went away, or went quiet */
      finally { clearTimeout(timer); }
      if (next.done) { c.enqueue(tail); c.close(); return; }
      sent += next.value.length;
      if (sent > cap) { tooLarge = true; c.error(new Error('too large')); return; }   /* never store a truncated file */
      c.enqueue(next.value);
    },
  });
```
  - Replace `    .then(r => ({ r, bytes: sent }));\n}` (the end of `uploadToImmich`) with:
```js
    .then(r => ({ r, bytes: sent }),
          e => { throw Object.assign(new Error(tooLarge ? 'too large' : `interrupted: ${e.cause?.message || e.message}`), { tooLarge }); });
}
```
  - In the upload route, replace:
```js
    try { ({ r: up, bytes } = await uploadToImmich(req, name, when, cap)); }
    catch (e) {
      console.error('upload stream failed', name, e.message);
      return json(res, 413, { error: `${isVideo ? 'Videos' : 'Photos'} must be under ${maxMb} MB` });
    }
```
  with:
```js
    try { ({ r: up, bytes } = await uploadToImmich(req, name, when, cap, CFG.uploadIdleMs)); }
    catch (e) {
      console.error('upload stream failed', name, e.message);
      /* the browser may still be sending: answer, then close the connection */
      json(res, e.tooLarge ? 413 : 400, { error: e.tooLarge ? `${isVideo ? 'Videos' : 'Photos'} must be under ${maxMb} MB` : UPLOAD_INTERRUPTED },
           { connection: 'close' });
      res.once('finish', () => req.socket?.destroy());
      return;
    }
```
  - In `web/admin.html`, replace `x.onerror = function(){ resolve({ ok:false, error:"Network error" }); };` with `x.onerror = function(){ resolve({ ok:false, error:"The upload was interrupted. Try it again." }); };`
- [ ] **Step 5: Run** `node --check server.mjs && node --test admin/test/upload-time.test.mjs`. Expected: 8 pass, 1 skipped.
- [ ] **Step 6: Commit.** STAGE with the dirty files `server.mjs web/admin.html`, then `git add admin/test/upload-time.test.mjs`. Then `git commit -m "Uploads: stop one that sends nothing for two minutes, pass Immich's pace back to the browser, and say interrupted rather than too large"`.

---

### Task 4: The 2 GB rule on the server (listing and stream gate)

**Files:** Modify `server.mjs` (after `storageUsage` ~1181, `/assets` ~1652-1656, image route ~1707). Create `admin/test/large-video.test.mjs`.
**Interfaces:** `LARGE_VIDEO_BYTES`, `isLargeVideo(n:number) → boolean`, `originalBytes(assetId, albumIds:string[]) → Promise<number>` (0 means unknown), `markPlaybackOnly(list, albumIds) → Promise<asset[]>`.

- [ ] **Step 1: Snapshot** `server.mjs` (`T=.../task4`).
- [ ] **Step 2: Create `admin/test/large-video.test.mjs`:**
```js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeImmich, startApp, assetId, TOKEN, ALBUM, MiB } from './media-harness.mjs';

/* A video over 2048 MB plays only from Immich's playback copy. Sizes here are reported, not real. */
const LIMIT = 2048 * MiB, GB = 1024 * MiB;
const PHOTO = assetId(1), AT_LIMIT = assetId(2), OVER = assetId(3), NO_SIZE = assetId(4), FRESH = assetId(5), SAME = assetId(6), NO_HEADERS = assetId(7);
let imm, app;
const G = '/api/g/long-films';
const H = { 'x-admin-token': TOKEN, 'content-type': 'application/json' };

before(async () => {
  imm = await fakeImmich([
    { id: PHOTO, video: false, size: 5 * MiB },
    { id: AT_LIMIT, video: true, size: LIMIT, playback: 200 * MiB },
    { id: OVER, video: true, size: LIMIT + 1, playback: 300 * MiB },
    { id: NO_SIZE, video: true, size: null, playback: 100 * MiB },
    { id: FRESH, video: true, size: 100 * MiB, listed: false, playback: 50 * MiB },   /* uploaded after the album's sizes were read */
    { id: SAME, video: true, size: 3 * GB, playback: 3 * GB },                        /* not converted yet */
    { id: NO_HEADERS, video: true, size: 3 * GB, playback: null },                    /* the playback answer gives no size */
  ]);
  app = await startApp(imm.url);
  const r = await fetch(app.base + '/api/admin/galleries', { method: 'POST', headers: H, body: JSON.stringify({ slug: 'long-films', title: 'Long films', albumId: ALBUM }) });
  assert.equal(r.status, 201, await r.text());
});
after(() => { app?.stop(); imm?.close(); });

const get = (path, headers = {}) => fetch(app.base + path, { headers });
const byId = list => Object.fromEntries(list.map(a => [a.id, a]));

test('the video list says which videos play only from the playback copy', async () => {
  const r = await get(`${G}/assets`);
  assert.equal(r.status, 200);
  const a = byId((await r.json()).assets);
  assert.equal(a[PHOTO].playbackOnly, undefined, 'photos are not marked');
  assert.equal(a[AT_LIMIT].playbackOnly, false, 'exactly 2048 MB is not large');
  assert.equal(a[OVER].playbackOnly, true, 'one byte over is large');
  assert.equal(a[NO_SIZE].playbackOnly, true, 'an unknown size counts as large');
  assert.equal(a[FRESH].playbackOnly, false, 'a video newer than the size list is looked up on its own');
});

test('the full-quality stream is refused for a large video and for an unknown size, and served at the limit', async () => {
  for (const id of [OVER, NO_SIZE]) {
    const r = await get(`${G}/img/${id}?size=video-orig`, { range: 'bytes=0-0' });
    assert.equal(r.status, 403, id);
    assert.deepEqual(await r.json(), { error: 'playback_only' });
  }
  for (const id of [AT_LIMIT, FRESH]) {
    const r = await get(`${G}/img/${id}?size=video-orig`, { range: 'bytes=0-0' });
    assert.equal(r.status, 206, id); await r.arrayBuffer();
  }
});

test('a large video still plays from the playback copy', async () => {
  const r = await get(`${G}/img/${OVER}?size=video`, { range: 'bytes=0-0' });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), `bytes 0-0/${300 * MiB}`);
  await r.arrayBuffer();
});

test('a large video still downloads as the original', async () => {
  for (const q of ['size=original', 'size=original&via=dropbox']) {
    const r = await get(`${G}/img/${OVER}?${q}`, { range: 'bytes=0-0' });
    assert.equal(r.status, 206, q);
    assert.equal(r.headers.get('content-range'), `bytes 0-0/${LIMIT + 1}`, q);
    await r.arrayBuffer();
  }
});

test('a shared list of favourites marks large videos too', async () => {
  const reg = await fetch(app.base + `${G}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'client@example.test' }) });
  assert.equal(reg.status, 200);
  const cookie = reg.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const fav = await fetch(app.base + `${G}/favourites`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ assetId: OVER }) });
  assert.equal(fav.status, 200);
  const share = await (await fetch(app.base + `${G}/favourites/share`, { method: 'POST', headers: { cookie } })).json();
  const token = new URL(share.path, app.base).searchParams.get('picks');
  const list = (await (await get(`${G}/assets?picks=${token}`)).json()).assets;
  assert.deepEqual(list.map(a => [a.id, a.playbackOnly]), [[OVER, true]]);
});
```
- [ ] **Step 3: Run** `node --test admin/test/large-video.test.mjs`. Expected failures:
  - list: `exactly 2048 MB is not large`, actual `undefined`
  - gate: `actual: 206, expected: 403`
  - shared list: `undefined` vs `true`

  The playback and download tests pass already (they guard).
- [ ] **Step 4: Implement in `server.mjs`.**
  - Directly after the end of `storageUsage`, which is the two lines `  return { totalBytes: [...all.values()].reduce((a, n) => a + n, 0), galleries, unreadable };\n}`, insert:
```js

/* ------------------------------------------------------------- large videos
   A video whose original is over 2048 MB is large: clients play it only from Immich's lighter playback copy,
   and still download the original. A size that cannot be found counts as large. */
const LARGE_VIDEO_BYTES = 2048 * 1048576;
const isLargeVideo = n => !(n > 0) || n > LARGE_VIDEO_BYTES;
/* sizes asked for one asset at a time, for a video newer than its album's size list: a size is kept ten
   minutes like that list, a missing one only a minute, so a video Immich has not read yet is asked about again */
const assetBytes = new Map();
async function originalBytes(assetId, albumIds) {
  for (const albumId of albumIds) {
    const n = (await albumSizeMap(albumId).catch(() => null))?.get(assetId) || 0;
    if (n > 0) return n;
  }
  const c = assetBytes.get(assetId);
  if (c && Date.now() - c.at < (c.n ? 600_000 : 60_000)) return c.n;
  let n = 0;
  try { n = Number((await immichJson(`/api/assets/${encodeURIComponent(assetId)}`)).exifInfo?.fileSizeInByte) || 0; } catch {}
  if (assetBytes.size > 5000) assetBytes.clear();
  assetBytes.set(assetId, { n, at: Date.now() });
  return n;
}
/* the gallery page's list, with each video marked; copies, so the cached album list is left as it was */
async function markPlaybackOnly(list, albumIds) {
  const out = [];
  for (const a of list) out.push(a.isImage ? a : { ...a, playbackOnly: isLargeVideo(await originalBytes(a.id, albumIds)) });
  return out;
}
```
  - In the gallery `/assets` route, replace:
```js
      log(gallery, who.r, 'shared_view', null, req);
      return json(res, 200, { setId: null, assets: list });
    }
    log(gallery, who.r, 'view', null, req);
    return json(res, 200, { setId: set.id, assets: list });
```
  with:
```js
      log(gallery, who.r, 'shared_view', null, req);
      return json(res, 200, { setId: null, assets: await markPlaybackOnly(list, sets.map(s => s.album_id)) });
    }
    log(gallery, who.r, 'view', null, req);
    return json(res, 200, { setId: set.id, assets: await markPlaybackOnly(list, [set.album_id]) });
```
  - Directly after the line `    if (size === 'video-orig' && !gallery.allow_download) return json(res, 403, { error: 'download_disabled' });` insert:
```js
    /* a large video plays only from the lighter copy; its original is still there to download */
    if (size === 'video-orig' && isLargeVideo(await originalBytes(img[1], setsOf(gallery).map(s => s.album_id))))
      return json(res, 403, { error: 'playback_only' });
```
- [ ] **Step 5: Run** `node --check server.mjs && node --test admin/test/large-video.test.mjs`. Expected: 5 pass.
- [ ] **Step 6: Commit.** STAGE with the dirty file `server.mjs`, then `git add admin/test/large-video.test.mjs`. Then `git commit -m "Videos over 2 GB are played only from Immich's playback copy; downloads still give the original"`.

---

### Task 5: Gallery page — no quality menu for a large video

**Files:** Modify `web/index.html` (`vqStart`, ~1136). Test: append to `admin/test/large-video.test.mjs`.
**Interfaces:** Consumes `a.playbackOnly`.

- [ ] **Step 1: Append the test** to `admin/test/large-video.test.mjs`:
```js
test('the gallery page plays a large video from the playback copy only, with no quality menu and no connection test', () => {
  const page = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
  const start = page.slice(page.indexOf('function vqStart('), page.indexOf('function vqMenuClose('));
  const gate = start.indexOf('if (a.playbackOnly){ b.classList.remove("on"); vqNow = "small"; v.src = imgUrl(a.id, "video"); return; }');
  assert.ok(gate > 0, 'vqStart stops early for a large video');
  assert.ok(gate < start.indexOf('b.classList.toggle("on", vqCanOrig())'), 'before the menu is shown');
  assert.ok(gate < start.indexOf('"video-orig"'), 'before the original is asked for');
});
```
- [ ] **Step 2: Run** `node --test admin/test/large-video.test.mjs`. Expected: the new test fails (`vqStart stops early for a large video`).
- [ ] **Step 3: Implement.** In `web/index.html`, replace:
```js
  vqEl = v; vqMenuClose();
  b.classList.toggle("on", vqCanOrig());       /* with downloads off there is only one quality to offer */
```
with:
```js
  vqEl = v; vqMenuClose();
  /* a large video plays only from the lighter copy: no menu, no connection test, and a saved "Original" is left for other videos */
  if (a.playbackOnly){ b.classList.remove("on"); vqNow = "small"; v.src = imgUrl(a.id, "video"); return; }
  b.classList.toggle("on", vqCanOrig());       /* with downloads off there is only one quality to offer */
```
The `++vqSeq` at the top of `vqStart` still cancels any probe already running. The menu button stays hidden, so neither `vqSet(...,"orig")` nor the menu can be reached for this video.
- [ ] **Step 4: Run** `node --test admin/test/large-video.test.mjs design/test`. Expected: all pass.
- [ ] **Step 5: Commit.** `web/index.html` has no other work, so it is added directly:
```bash
git add web/index.html admin/test/large-video.test.mjs
git diff --cached --stat
git commit -m "Gallery: a large video plays the lighter copy with no quality menu, and a saved Original is not applied to it"
```

---

### Task 6: Admin — copy status of a large video

**Files:** Modify `server.mjs` (after `markPlaybackOnly`; admin route after `if (im) return proxyImage(...)` ~2753) and `web/admin.html` (lightbox ~1701, ~1727, ~1735, before `function closeLb`). Test: append to `admin/test/large-video.test.mjs`.
**Interfaces:**
- `streamBytes(path) → Promise<number>`
- `videoCopy(assetId, albumIds) → Promise<{ large: boolean, status: 'ready'|'none'|'unknown', originalBytes: number, copyBytes: number }>`
- `GET /api/admin/video-copy/:id?albumId=<uuid>` returns that object.
- `copyStatus(a)` inside `paneSet` in admin.html.

- [ ] **Step 1: Snapshot** `server.mjs web/admin.html` (`T=.../task6`).
- [ ] **Step 2: Append the tests:**
```js
test('the admin can see whether a smaller copy exists: ready, not yet, or unknown', async () => {
  const copy = async id => (await (await get(`/api/admin/video-copy/${id}?albumId=${ALBUM}`, H)).json());
  assert.deepEqual(await copy(OVER), { large: true, status: 'ready', originalBytes: LIMIT + 1, copyBytes: 300 * MiB });
  assert.deepEqual(await copy(SAME), { large: true, status: 'none', originalBytes: 3 * GB, copyBytes: 3 * GB });
  assert.deepEqual(await copy(NO_HEADERS), { large: true, status: 'unknown', originalBytes: 3 * GB, copyBytes: 0 });
  assert.equal((await copy(NO_SIZE)).status, 'unknown');
  assert.equal((await copy(AT_LIMIT)).large, false);
  assert.equal((await get(`/api/admin/video-copy/${OVER}`)).status, 401, 'admin only');
});

test('the admin preview of a large video names the state of its copy', () => {
  const admin = readFileSync(new URL('../../web/admin.html', import.meta.url), 'utf8');
  for (const s of ['"Viewing copy ready \\u00b7 " + mb(b.copyBytes)', '"No smaller copy yet"', '"Couldn\'t check the viewing copy"', 'id="lbxCopy"', 'copyStatus(a);'])
    assert.ok(admin.includes(s), s);
});
```
- [ ] **Step 3: Run** `node --test admin/test/large-video.test.mjs`. Expected: both new tests fail (`{ error: 'not_found' }`, and the first missing string).
- [ ] **Step 4: Implement in `server.mjs`.**
  - Directly after the end of `markPlaybackOnly`, which is the lines `  for (const a of list) out.push(a.isImage ? a : { ...a, playbackOnly: isLargeVideo(await originalBytes(a.id, albumIds)) });\n  return out;\n}`, insert:
```js
/* the total size of one of an asset's streams, read from a one-byte range request; 0 when it cannot be read */
async function streamBytes(path) {
  let r;
  try { r = await immich(path, { headers: { range: 'bytes=0-0' } }); } catch { return 0; }
  const whole = /\/(\d+)\s*$/.exec(r.headers.get('content-range') || '');
  const n = r.status === 206 ? Number(whole?.[1]) || 0 : r.status === 200 ? Number(r.headers.get('content-length')) || 0 : 0;
  try { await r.body?.cancel(); } catch {}
  return n;
}
/* Without a smaller copy Immich plays the original itself, so a playback stream the size of the original
   means there is no lighter copy yet. */
async function videoCopy(assetId, albumIds) {
  const [size, original, copy] = await Promise.all([originalBytes(assetId, albumIds),
    streamBytes(`/api/assets/${assetId}/original`), streamBytes(`/api/assets/${assetId}/video/playback`)]);
  return { large: isLargeVideo(size), status: !original || !copy ? 'unknown' : copy === original ? 'none' : 'ready',
           originalBytes: original, copyBytes: copy };
}
```
  - In `adminRoutes`, directly after the line `  if (im) return proxyImage(req, res, im[1], url.searchParams.get('size') || 'thumbnail');` insert:
```js

  /* the admin's preview of a large video says whether Immich has made its lighter copy yet */
  const vc = path.match(/^\/api\/admin\/video-copy\/([0-9a-f-]{36})$/i);
  if (vc && req.method === 'GET') {
    const albumId = url.searchParams.get('albumId') || '';
    return json(res, 200, await videoCopy(vc[1], /^[0-9a-f-]{36}$/i.test(albumId) ? [albumId] : []));
  }
```
- [ ] **Step 5: Implement in `web/admin.html`** (all inside `paneSet`'s lightbox).
  - Replace `        + '<div class="lbxbar"><span class="n" id="lbxN"></span><span id="lbxActs"></span></div>';` with `        + '<div class="lbxbar"><span class="n" id="lbxN"></span><span class="n" id="lbxCopy"></span><span id="lbxActs"></span></div>';`
  - Replace `    var st = document.getElementById("lbxStage"); st.innerHTML = "";\n    if (a.isImage){` with `    var st = document.getElementById("lbxStage"); st.innerHTML = "";\n    document.getElementById("lbxCopy").textContent = "";\n    if (a.isImage){`
  - Replace `      v.controls = true; v.playsInline = true; v.preload = "metadata";\n      st.appendChild(v);\n    }\n    document.getElementById("lbxN").textContent =` with the same text plus the line `      copyStatus(a);` after `      st.appendChild(v);`
  - Directly before `  function closeLb(){\n    document.removeEventListener("keydown", lbKeys);` insert:
```js
  /* clients play a large video only from Immich's lighter copy, so its preview says whether that copy exists yet */
  function copyStatus(a){
    function say(b){
      var el = document.getElementById("lbxCopy");
      if (!el || list[lbIdx] !== a || (b && !b.large)) return;      /* moved on meanwhile, or not a large video */
      var s = b ? b.status : "unknown";
      el.textContent = s === "ready" ? "Viewing copy ready \u00b7 " + mb(b.copyBytes) : s === "none" ? "No smaller copy yet" : "Couldn't check the viewing copy";
    }
    api("/video-copy/" + a.id + "?albumId=" + encodeURIComponent(set.albumId))
      .then(function(r){ say(r.ok ? r.body : null); }, function(){ say(null); });
  }
```
- [ ] **Step 6: Run** `node --check server.mjs && node --test admin/test/large-video.test.mjs design/test`. Then check the page scripts the way `deploy.sh` does:
```bash
for f in web/admin.html web/index.html; do node --input-type=module --check < <(node -e 'const s=require("fs").readFileSync(process.argv[1],"utf8");process.stdout.write([...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).join("\n;\n"))' "$f") && echo "$f parses"; done
```
Expected: all pass, and both files parse.
- [ ] **Step 7: Commit.** STAGE with the dirty files `server.mjs web/admin.html`, then `git add admin/test/large-video.test.mjs`. Then `git commit -m "Admin: a large video's preview says whether its viewing copy is ready"`.

---

### Task 7: Verify, compare with live, deploy, real 10 GB check

- [ ] **Step 1: Run the full suite.** `node --test admin/test health/test zip/test mail/test config/test design/test setup/test site/test documents/test install/test docs/test dropbox/test 2>&1 | tail -8`. Expected: `fail 0` and `skipped 1`.
- [ ] **Step 2: Run the real-length test.** `IMMICHSET_LONG_TEST=1 node --test --test-name-pattern="real-length" admin/test/upload-time.test.mjs` takes about 6 minutes and is expected to pass. It shows the app's limits and its fetch to Immich over more than 300 s.
- [ ] **Step 3: Check that the commits stand alone, without the other work.**
```bash
W="${TMPDIR:-/tmp}/large-video-work"; git worktree add --detach "$W/head" HEAD
(cd "$W/head" && node --test admin/test config/test design/test install/test 2>&1 | tail -4)
git worktree remove "$W/head"
git diff | diff -q - "$W/other-work-at-start.patch" && echo "other work untouched"
```
The diff check may differ only by hunk line offsets, because our commits moved lines. If `diff -q` reports a difference, run `git diff | grep '^[+-]' | grep -v '^+++\|^---'` and compare it with the same command on the saved patch. The added and removed lines must be identical.
- [ ] **Step 4: Optional browser check (do it if a browser tool is available).**
  - Run `node admin/test/media-harness.mjs` in the background. It prints `stand-in Immich on <URL>`.
  - Start the app against it: `PORT=3999 DATA_DIR=$(mktemp -d) WEB_DIR=$PWD/web HEALTH_MINUTES=0 PREZIP=off IMMICH_URL=<URL> IMMICH_API_KEY=read-key IMMICH_WRITE_KEY=write-key APP_SECRET=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa ADMIN_TOKEN=local-test-token PUBLIC_URL=http://127.0.0.1:3999 node server.mjs`
  - Create the gallery: `curl -s -X POST -H 'x-admin-token: local-test-token' -H 'content-type: application/json' -d '{"slug":"long-films","title":"Long films","albumId":"00000000-0000-4000-8000-00000000a001"}' http://127.0.0.1:3999/api/admin/galleries`
  - Open `http://127.0.0.1:3999/long-films` and check:
    - The video ending `...003` has no quality button (`#lbQ` without class `on`), and its `<video>` src contains `size=video`, not `video-orig`.
    - The video ending `...002` shows the quality button.
  - Sign in to the admin. In the page console run `fetch('/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token:'local-test-token'})})`, then open `/admin`.
  - In the gallery's set lightbox, check:
    - `...003` reads "Viewing copy ready · 300.0 MB".
    - `...004` reads "No smaller copy yet".
    - `...005` reads "Couldn't check the viewing copy".
    - `...002` shows nothing.

  The stand-in's videos are 1 byte, so they will not play. Stop both processes afterwards.
- [ ] **Step 5: Compare with the deployed files before deploying.** An earlier dry run matched live, but a later one on the same day listed 47 files to copy because other work was in progress. A deploy from this folder ships all of that uncommitted work too. If the dry run or the comparison below shows anything beyond this feature, stop and ask the user. Run:
```bash
./deploy.sh --dry-run 2>&1 | grep -E "would copy|DEST|✗"
```
Expected `would copy` lines, exactly: `server.mjs`, `web/admin.html`, `web/index.html`, `config/settings.mjs`. If any other file is listed, or DEST is not mounted, stop and ask the user. Then prove that live is this tree minus only this feature. This prints nothing from `.deploy.env`:
```bash
W="${TMPDIR:-/tmp}/large-video-work"; E="$W/expected"; rm -rf "$E"; mkdir -p "$E/web" "$E/config"
F="server.mjs web/admin.html web/index.html config/settings.mjs"
for f in $F; do cp "$f" "$E/$f"; done
git diff "$(cat "$W/base")" HEAD -- $F > "$W/ours.patch"
(cd "$E" && git apply -R "$W/ours.patch")
( . ./.deploy.env; for f in $F; do if cmp -s "$E/$f" "$DEST/$f"; then echo "live = this tree without the feature: $f"; else echo "LIVE DIFFERS: $f"; fi; done )
```
Any `LIVE DIFFERS` means stop and ask the user.
- [ ] **Step 6: Deploy.** Run `./deploy.sh`. Expected: it copies only those four files, `✓ back up`, and the smoke test passes. If the smoke test fails, run `./deploy.sh --rollback` and report.
- [ ] **Step 7: Hand the real check to the user, with these notes.**
  - In the admin's settings, check **Largest video, MB**. An install with `UPLOAD_MAX_VIDEO_MB` already set (for example 4096 copied from the old example) keeps it. The owner raises it if needed.
  - Make sure the NAS has room for the original plus Immich's copy.
  - Upload over the home network or a private link, not through a proxy that caps request bodies. Cloudflare's proxy refuses large bodies.

  Then:
  1. Upload the 10 GB file to a set. It must finish.
  2. After Immich's video jobs run, the admin preview should say "Viewing copy ready". "No smaller copy yet" means Immich's transcoding policy left it unconverted, and the app does not change that setting.
  3. In the client gallery the video plays with no quality menu.
  4. A download's size equals the original's.

