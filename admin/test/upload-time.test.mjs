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
