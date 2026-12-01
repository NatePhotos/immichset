import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fakeImmich, startApp, TOKEN, ALBUM, sleep } from './media-harness.mjs';
import { fakeDropbox } from './fake-dropbox.mjs';

/* One zip of a set's Dropbox videos, made by the server and kept in Dropbox, so a client gets them in one tap. */
let imm, dbx, app, g, set, base, cookie;
const H = { 'x-admin-token': TOKEN, 'content-type': 'application/json' };
const call = (path, body, method = 'POST', headers = H) => fetch(app.base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const read = async (path, headers = {}) => (await fetch(app.base + path, { headers })).json();

async function video(fileName, title, content, n) {
  const u = await (await call(base + '/dropbox-uploads', { fileName, title, bytes: content.length, lastModified: n })).json();
  await fetch(dbx.url + '/2/files/upload_session/append_v2', { method: 'POST', body: content,
    headers: { 'content-type': 'application/octet-stream', 'dropbox-api-arg': JSON.stringify({ cursor: { session_id: u.sessionId, offset: 0 } }) } });
  assert.equal((await call(`${base}/dropbox-uploads/${u.id}/complete`, {})).status, 200);
  return u.id;
}
const state = () => read(base + '/video-zip', H);
async function build() {
  const r = await call(base + '/video-zip', {});
  assert.equal(r.status, 202, await r.text());
  for (let i = 0; i < 100; i++) { const s = await state(); if (s.status !== 'building') return s; await sleep(100); }
  throw new Error('still building');
}
const assets = (slug = 'films') => read(`/api/g/${slug}/assets`);
const go = (href, slug = 'films') => fetch(`${app.base}/api/g/${slug}/${href}`, { redirect: 'manual' });
let first;

before(async () => {
  imm = await fakeImmich([]);
  dbx = await fakeDropbox();
  app = await startApp(imm.url, { DROPBOX_APP_KEY: 'k', DROPBOX_APP_SECRET: 's', DROPBOX_REFRESH_TOKEN: 'r', DROPBOX_TEST_BASE: dbx.url });
  g = await (await call('/api/admin/galleries', { slug: 'films', title: 'Films', albumId: ALBUM })).json();
  await call('/api/admin/galleries', { slug: 'otherone', title: 'Other', albumId: ALBUM });
  set = g.sets[0];
  base = `/api/admin/galleries/${g.id}/sets/${set.id}`;
  first = await video('PRIVATE-cam-a.mp4', 'Highlights', Buffer.from('first video'), 1);
});
after(() => { app?.stop(); imm?.close(); dbx?.close(); });

test('it takes two videos', async () => {
  assert.equal((await call(base + '/video-zip', {})).status, 400);
  assert.equal((await state()).status, 'none');
});

test('the zip holds both videos under the names clients see, and one tap downloads it', async () => {
  await video('PRIVATE-cam-b.MOV', 'Highlights', Buffer.from('second video, longer'), 2);
  const s = await build();
  assert.equal(s.status, 'ready', s.error);
  const { videoZips } = await assets();
  const z = videoZips[set.id];
  assert.equal(z.count, 2);
  const r = await go(z.href);
  assert.equal(r.status, 302);
  const zip = Buffer.from(await (await fetch(r.headers.get('location'))).arrayBuffer());
  assert.equal(zip.length, z.bytes);
  const dir = mkdtempSync(join(tmpdir(), 'vz-'));
  writeFileSync(join(dir, 'z.zip'), zip);
  execFileSync('unzip', ['-q', join(dir, 'z.zip'), '-d', dir]);
  assert.equal(readFileSync(join(dir, 'Highlights.mp4'), 'utf8'), 'first video');
  assert.equal(readFileSync(join(dir, 'Highlights (2).mov'), 'utf8'), 'second video, longer');
  assert.equal(zip.includes('PRIVATE'), false, 'no private file name');
  const commit = dbx.st.calls.filter(c => c.arg?.path?.startsWith('/_videozips/') || c.arg?.commit?.path?.startsWith('/_videozips/'));
  assert.ok(commit.length);
  assert.equal((commit[0].arg.commit || commit[0].arg).mode, 'add', 'never overwrites');
  assert.equal((await go(z.href, 'otherone')).status, 404);
  const people = (await read(`/api/admin/galleries/${g.id}/downloads`, H)).people;
  console.log('people', JSON.stringify(people));
  assert.ok(people.some(p => p.ids.some(i => i.startsWith('vzip-'))), 'the download is recorded');
});

test('a change to the videos hides the old zip until it is made again', async () => {
  const old = (await assets()).videoZips[set.id].href;
  assert.equal((await call(`${base}/dropbox-uploads/${first}`, { title: 'Ceremony', youtube: '' }, 'PATCH')).status, 200);
  assert.equal((await state()).status, 'stale');
  assert.deepEqual((await assets()).videoZips, {});
  assert.equal((await go(old)).status, 404);
  assert.equal((await build()).status, 'ready');
});

test('a video that arrives short never becomes a zip', async () => {
  await call(`${base}/dropbox-uploads/${first}`, { title: 'Short', youtube: '' }, 'PATCH');
  dbx.st.short = true;
  const finished = () => dbx.st.calls.filter(c => c.arg?.commit?.path?.startsWith('/_videozips/') || c.arg?.path?.startsWith('/_videozips/')).length;
  const n = finished();
  const s = await build();
  dbx.st.short = false;
  assert.equal(s.status, 'failed');
  assert.ok(s.error);
  assert.equal(finished(), n, 'nothing was committed to Dropbox');
  assert.deepEqual((await assets()).videoZips, {});
});

test('downloads off hides and refuses it; nothing is ever deleted from Dropbox', async () => {
  assert.equal((await build()).status, 'ready');
  const href = (await assets()).videoZips[set.id].href;
  assert.equal((await call(`/api/admin/galleries/${g.id}`, { allowDownload: false }, 'PATCH')).status, 200);
  assert.deepEqual((await assets()).videoZips, {});
  assert.equal((await go(href)).status, 403);
  assert.equal((await call(base + '/video-zip', {}, 'POST', { 'content-type': 'application/json' })).status, 401);
  assert.equal((await call(base + '/video-zip', {}, 'POST', { ...H, origin: 'https://elsewhere.example' })).status, 403);
  await call(`/api/admin/galleries/${g.id}`, undefined, 'DELETE');
  assert.deepEqual(dbx.st.calls.filter(c => /delete|move/.test(c.route)), []);
});

test('the pages offer it', () => {
  const page = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /All videos|Download videos|data-all/, 'the list on the page offers each video on its own');
  assert.match(page, /data-video-zip/, 'the zip is chosen under Download All');
  assert.match(readFileSync(new URL('../../web/admin.html', import.meta.url), 'utf8'), /Make video zip/);
  assert.match(readFileSync(new URL('../../deploy.sh', import.meta.url), 'utf8'), /zip\/stream\.mjs/);
});
