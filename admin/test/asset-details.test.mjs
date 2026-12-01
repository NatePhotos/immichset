import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fakeImmich, startApp, assetId, TOKEN, ALBUM, MiB } from './media-harness.mjs';

/* File names and sizes are for the admin's sorting only. A gallery's visitors must never be sent them. */
const PHOTO = assetId(1), VIDEO = assetId(2);
let imm, app;
const H = { 'x-admin-token': TOKEN, 'content-type': 'application/json' };

before(async () => {
  imm = await fakeImmich([
    { id: PHOTO, video: false, size: 5 * MiB },
    { id: VIDEO, video: true, size: 100 * MiB, playback: 50 * MiB },
  ]);
  app = await startApp(imm.url);
  const r = await fetch(app.base + '/api/admin/galleries', { method: 'POST', headers: H, body: JSON.stringify({ slug: 'private-names', title: 'Private names', albumId: ALBUM }) });
  assert.equal(r.status, 201, await r.text());
});
after(() => { app?.stop(); imm?.close(); });

const assets = async (path, headers = {}) => (await (await fetch(app.base + path, { headers })).json()).assets;

test('the gallery list carries no file names or sizes after the admin has loaded the album', async () => {
  const mine = await assets(`/api/admin/albums/${ALBUM}/assets`, H);
  assert.deepEqual(mine.map(a => [a.name, a.size]), [[PHOTO + '.jpg', 5 * MiB], [VIDEO + '.mp4', 100 * MiB]], 'the admin still gets both');
  const theirs = await assets('/api/g/private-names/assets');
  assert.equal(theirs.length, 2);
  for (const a of theirs) {
    assert.equal('name' in a, false, 'no file name for ' + a.id);
    assert.equal('size' in a, false, 'no size for ' + a.id);
  }
});
