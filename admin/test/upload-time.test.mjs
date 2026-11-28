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
