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

test('the gallery page plays a large video from the playback copy only, with no quality menu and no connection test', () => {
  const page = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
  const start = page.slice(page.indexOf('function vqStart('), page.indexOf('function vqMenuClose('));
  const gate = start.indexOf('if (a.playbackOnly){ b.classList.remove("on"); vqNow = "small"; v.src = imgUrl(a.id, "video"); return; }');
  assert.ok(gate > 0, 'vqStart stops early for a large video');
  assert.ok(gate < start.indexOf('b.classList.toggle("on", vqCanOrig())'), 'before the menu is shown');
  assert.ok(gate < start.indexOf('"video-orig"'), 'before the original is asked for');
});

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
