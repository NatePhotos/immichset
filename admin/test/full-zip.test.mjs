import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fakeImmich, startApp, assetId, TOKEN, ALBUM, sleep } from './media-harness.mjs';
import { fakeDropbox } from './fake-dropbox.mjs';

/* Everything in a gallery as one zip kept in Dropbox: the photos from Immich and the videos that are only there. */
const A = Buffer.from('first photo'), B = Buffer.from('second photo, longer');
let imm, dbx, app, g, sets, upload;
const H = { 'x-admin-token': TOKEN, 'content-type': 'application/json' };
const call = (path, body, method = 'POST', headers = H) => fetch(app.base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const read = async (path, headers = {}) => (await fetch(app.base + path, { headers })).json();
const admin = () => `/api/admin/galleries/${g.id}/full-zip`;
const state = () => read(admin(), H);
async function build() {
  const r = await call(admin(), {});
  assert.equal(r.status, 202, await r.text());
  for (let i = 0; i < 100; i++) { const s = await state(); if (s.status !== 'building') return s; await sleep(100); }
  throw new Error('still building');
}
const assets = () => read('/api/g/films/assets');
const go = href => fetch(`${app.base}/api/g/films/${href}`, { redirect: 'manual' });

before(async () => {
  imm = await fakeImmich([
    { id: assetId(1), video: false, size: A.length, data: A, name: 'IMG_0001.jpg' },
    { id: assetId(2), video: false, size: B.length, data: B, name: 'IMG_0001.jpg' },
  ]);
  dbx = await fakeDropbox();
  app = await startApp(imm.url, { DROPBOX_APP_KEY: 'k', DROPBOX_APP_SECRET: 's', DROPBOX_REFRESH_TOKEN: 'r', DROPBOX_TEST_BASE: dbx.url });
  g = await (await call('/api/admin/galleries', { slug: 'films', title: 'Films', albumId: ALBUM })).json();
  sets = (await (await call(`/api/admin/galleries/${g.id}/sets`, { albumId: '00000000-0000-4000-8000-00000000a002', name: 'Videos' })).json()).sets;
});
after(() => { app?.stop(); imm?.close(); dbx?.close(); });

test('it is only for galleries holding videos that are in Dropbox', async () => {
  assert.equal((await state()).status, 'none');
  assert.equal((await state()).videos, 0);
  assert.equal((await call(admin(), {})).status, 400);
  const base = `/api/admin/galleries/${g.id}/sets/${sets[1].id}/dropbox-uploads`;
  const body = Buffer.from('the film');
  const u = await (await call(base, { fileName: 'PRIVATE.mp4', title: 'Highlights', bytes: body.length, lastModified: 1 })).json();
  await fetch(dbx.url + '/2/files/upload_session/append_v2', { method: 'POST', body, headers: { 'content-type': 'application/octet-stream', 'dropbox-api-arg': JSON.stringify({ cursor: { session_id: u.sessionId, offset: 0 } }) } });
  assert.equal((await call(`${base}/${u.id}/complete`, {})).status, 200);
  upload = `${base}/${u.id}`;
  assert.equal((await assets()).fullZip, null);
});

test('one zip holds every set in its own folder, and one tap downloads it', async () => {
  const s = await build();
  assert.equal(s.status, 'ready', s.error);
  const z = (await assets()).fullZip;
  const r = await go(z.href);
  assert.equal(r.status, 302);
  const zip = Buffer.from(await (await fetch(r.headers.get('location'))).arrayBuffer());
  assert.equal(zip.length, z.bytes);
  const dir = mkdtempSync(join(tmpdir(), 'fz-'));
  writeFileSync(join(dir, 'z.zip'), zip);
  execFileSync('unzip', ['-q', join(dir, 'z.zip'), '-d', dir]);
  const file = p => readFileSync(join(dir, p), 'utf8');
  assert.deepEqual([file('Photos/IMG_0001.jpg'), file('Photos/IMG_0001 (2).jpg')].sort(), [String(A), String(B)].sort(), 'same names are kept apart');
  assert.equal(file('Videos/Highlights.mp4'), 'the film');
  assert.equal(zip.includes('PRIVATE'), false);
  const people = (await read(`/api/admin/galleries/${g.id}/downloads`, H)).people;
  assert.ok(people.some(p => p.ids.some(i => i.startsWith('fzip-'))), 'recorded');
});

test('a change hides it until it is made again; a short file never becomes a zip', async () => {
  const old = (await assets()).fullZip.href;
  await call(upload, { title: 'Ceremony', youtube: '' }, 'PATCH');
  assert.equal((await state()).status, 'stale');
  assert.equal((await assets()).fullZip, null);
  assert.equal((await go(old)).status, 404);
  imm.st.short = true;
  const s = await build();
  imm.st.short = false;
  assert.equal(s.status, 'failed');
  assert.equal((await assets()).fullZip, null);
  assert.equal((await build()).status, 'ready');
});

test('downloads off hides and refuses it, and nothing is deleted from Dropbox', async () => {
  const href = (await assets()).fullZip.href;
  assert.equal((await call(admin(), {}, 'POST', { ...H, origin: 'https://elsewhere.example' })).status, 403);
  await call(`/api/admin/galleries/${g.id}`, { allowDownload: false }, 'PATCH');
  assert.equal((await assets()).fullZip, null);
  assert.equal((await go(href)).status, 403);
  await call(`/api/admin/galleries/${g.id}`, undefined, 'DELETE');
  assert.deepEqual(dbx.st.calls.filter(c => /delete|move/.test(c.route)), []);
});

test('the choices read plainly', () => {
  const page = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /videos in one zip|Best on a computer/);
  assert.match(page, /data-full-zip/);
  assert.match(readFileSync(new URL('../../web/admin.html', import.meta.url), 'utf8'), /Make full gallery zip/);
});
