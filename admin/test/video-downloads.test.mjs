import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeImmich, startApp, assetId, TOKEN, ALBUM, MiB } from './media-harness.mjs';

/* A video can be offered for download only: listed under Video downloads, never previewed. */
const CLIP = assetId(1), PHOTO = assetId(2), FILM = assetId(3);
let imm, app, galleryId;
const H = { 'x-admin-token': TOKEN, 'content-type': 'application/json' };

before(async () => {
  /* the video comes first, so a cover fallback that did not skip it would pick it only if photos were not preferred */
  imm = await fakeImmich([
    { id: CLIP, video: true, size: 100 * MiB, playback: 50 * MiB, duration: '0:24:05.500000' },
    { id: PHOTO, video: false, size: 5 * MiB },
    { id: FILM, video: true, size: 900 * MiB, playback: 200 * MiB, duration: 6720000 },
  ]);
  app = await startApp(imm.url);
  for (const g of [{ slug: 'files' }, { slug: 'noget', allowDownload: false }]) {
    const r = await fetch(app.base + '/api/admin/galleries', { method: 'POST', headers: H, body: JSON.stringify({ title: g.slug, albumId: ALBUM, ...g }) });
    assert.equal(r.status, 201);
    const made = await r.json();
    galleryId ??= made.id;
  }
});
after(() => { app?.stop(); imm?.close(); });

const options = (body, id = CLIP, headers = H) =>
  fetch(app.base + `/api/admin/videos/${id}/options`, { method: 'PUT', headers, body: JSON.stringify(body) });
const only = (on, title = '', id = CLIP) => options({ downloadOnly: on, title }, id);
const listing = async (path = '/api/g/files/assets', headers = {}) => (await fetch(app.base + path, { headers })).json();
const status = async (path, init) => { const r = await fetch(app.base + path, init); await r.arrayBuffer(); return r.status; };

test('only the admin, from this site, can change how a video is shown', async () => {
  assert.equal((await options({ downloadOnly: true }, CLIP, { 'content-type': 'application/json' })).status, 401);
  assert.equal((await options({ downloadOnly: true }, CLIP, { ...H, origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await options({ downloadOnly: true }, 'nope')).status, 404);
  const r = await options({ downloadOnly: true, title: '  Speeches  ' + 'x'.repeat(200) });
  assert.equal(r.status, 200);
  const saved = await r.json();
  assert.equal(saved.downloadOnly, true);
  assert.equal(saved.title.length, 80);
  const mine = (await listing(`/api/admin/albums/${ALBUM}/assets`, H)).assets.find(a => a.id === CLIP);
  assert.deepEqual([mine.downloadOnly, mine.title], [true, saved.title]);
});

test('a download-only video leaves the photo grid for the download list, with no file name', async () => {
  await only(true, '');
  await only(true, 'The film', FILM);
  await listing(`/api/admin/albums/${ALBUM}/assets`, H);   /* the admin's load must not leak into visitors' records */
  const body = await listing();
  assert.deepEqual(body.assets.map(a => a.id), [PHOTO]);
  assert.deepEqual(body.downloads, [
    { id: CLIP, title: 'Video 1', bytes: 100 * MiB, seconds: 1446 },
    { id: FILM, title: 'The film', bytes: 900 * MiB, seconds: 6720 },
  ]);
  for (const a of body.assets) for (const k of ['name', 'size', 'title']) assert.equal(k in a, false, k);
  assert.equal(JSON.stringify(body).includes('.mp4'), false);
  assert.deepEqual(Object.values(body.zipSets), [3], 'the set zip still counts every file');
  await only(false, 'The film', FILM);
  const back = await listing();
  assert.deepEqual(back.assets.map(a => a.id), [PHOTO, FILM]);
  assert.equal('title' in back.assets[1], false);
});

test('with downloads off there is no download list', async () => {
  await only(true);
  const body = await listing('/api/g/noget/assets');
  assert.equal('downloads' in body, false);
  assert.deepEqual(body.assets.map(a => a.id), [PHOTO, FILM]);
});

test('a download-only video can be downloaded but not played or favourited', async () => {
  await only(true);
  for (const size of ['video', 'video-orig', 'thumbnail', 'preview', 'web'])
    assert.equal(await status(`/api/g/files/img/${CLIP}?size=${size}`), 403, size);
  assert.equal(await status(`/api/g/files/img/${CLIP}?size=original`, { headers: { range: 'bytes=0-0' } }), 206);
  const reg = await fetch(app.base + '/api/g/files/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'client@example.test' }) });
  const cookie = reg.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert.equal(await status('/api/g/files/favourites', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ assetId: CLIP }) }), 404);
});

test('the design preview in the admin leaves download-only videos out too', async () => {
  await only(true);
  const body = await listing(`/api/admin/design-preview/${galleryId}/assets`, H);
  assert.deepEqual(body.assets.map(a => a.id), [PHOTO, FILM]);
});

const src = f => readFileSync(new URL('../../web/' + f, import.meta.url), 'utf8');
test('the gallery page asks which set to download and lists video downloads', () => {
  const page = src('index.html');
  assert.match(page, /id="vdl"/);
  assert.match(page, /Video downloads/);
  assert.match(page, /function chooseZip\(/);
  assert.match(page, /sets\.length === 2 \? "Both" : "Everything"/);
});
test('the admin offers how clients see a video, and its fields keep their keys', () => {
  const page = src('admin.html');
  assert.match(page, /How clients see it/);
  assert.match(page, /Name clients see/);
  assert.match(page.slice(page.indexOf('function lbKeys('), page.indexOf('function stepLb(')), /SELECT/);
});
