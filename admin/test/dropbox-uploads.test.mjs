import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fakeImmich, startApp, assetId, TOKEN, ALBUM, MiB } from './media-harness.mjs';
import { fakeDropbox } from './fake-dropbox.mjs';

/* A video sent from the admin's browser straight to Dropbox. The app must never delete one. */
const PHOTO = assetId(1), YT = 'dQw4w9WgXcQ', SECOND_ALBUM = '00000000-0000-4000-8000-00000000a002';
let imm, dbx, app, g, set2, cookie;
const H = { 'x-admin-token': TOKEN, 'content-type': 'application/json' };

before(async () => {
  imm = await fakeImmich([{ id: PHOTO, video: false, size: 5 * MiB }]);
  dbx = await fakeDropbox();
  app = await startApp(imm.url, { DROPBOX_APP_KEY: 'k', DROPBOX_APP_SECRET: 's', DROPBOX_REFRESH_TOKEN: 'long-lived-secret', DROPBOX_TEST_BASE: dbx.url });
  const make = async o => (await call('/api/admin/galleries', { albumId: ALBUM, title: o.slug, ...o })).json();
  g = await make({ slug: 'films' });
  await make({ slug: 'otherone' });
  await make({ slug: 'nodl', allowDownload: false });
  set2 = (await (await call(`/api/admin/galleries/${g.id}/sets`, { albumId: SECOND_ALBUM, name: 'Reception' })).json()).sets[1];
  const login = await fetch(app.base + '/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: TOKEN }) });
  cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
});
after(() => { app?.stop(); imm?.close(); dbx?.close(); });

const call = (path, body, method = 'POST', headers = H) => fetch(app.base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const read = async (path, headers = {}) => (await fetch(app.base + path, { headers })).json();
const setsOf = async slug => (await read('/api/admin/galleries', H)).find(x => x.slug === slug);
const uploads = (gal, set) => `/api/admin/galleries/${gal}/sets/${set}/dropbox-uploads`;
const begin = async (gal, set, extra = {}) => {
  const r = await call(uploads(gal, set), { fileName: 'Clip: one.mp4', bytes: 10, lastModified: 111, ...extra });
  return { status: r.status, ...(await r.json()) };
};
/* what the admin page does with the narrow token: send the pieces straight to Dropbox */
const send = (session, offset, bytes) => fetch(dbx.url + '/2/files/upload_session/append_v2', { method: 'POST',
  headers: { authorization: 'Bearer narrow-token', 'content-type': 'application/octet-stream', 'dropbox-api-arg': JSON.stringify({ cursor: { session_id: session, offset }, close: false }) }, body: Buffer.alloc(bytes, 1) });
const complete = (gal, set, id) => call(`${uploads(gal, set)}/${id}/complete`, {});
const finished = async (gal, set, extra) => {
  const u = await begin(gal, set, extra);
  await send(u.sessionId, 0, 10);
  assert.equal((await complete(gal, set, u.id)).status, 200);
  return u.id;
};
const download = (slug, id) => fetch(app.base + `/api/g/${slug}/dbx/${id}`, { redirect: 'manual' });
const first = async () => (await setsOf('films')).sets[0].id;

test('only a signed-in admin page on this site gets a token, and it can only write files', async () => {
  const ask = (headers, method = 'POST') => fetch(app.base + '/api/admin/dropbox/token', { method, headers, ...(method === 'POST' ? { body: '{}' } : {}) });
  const own = { cookie, 'content-type': 'application/json', origin: app.base };
  assert.equal((await ask({ ...H, origin: app.base })).status, 403, 'the API token is not enough');
  assert.equal((await ask({ cookie, 'content-type': 'application/json' })).status, 403, 'no Origin');
  assert.equal((await ask({ ...own, origin: 'https://elsewhere.example' })).status, 403);
  assert.notEqual((await ask({ cookie, origin: app.base }, 'GET')).status, 200);
  assert.equal((await ask({ 'content-type': 'application/json', origin: app.base })).status, 401);
  const r = await ask(own), text = await r.text();
  assert.equal(r.status, 200, text);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(JSON.parse(text), { token: 'narrow-token', expiresIn: 14400, uploadBase: dbx.url });
  assert.equal(text.includes('long-lived-secret'), false);
  assert.equal(dbx.st.calls.filter(c => c.form).at(-1).form.scope, 'files.content.write');
});

test('an interrupted upload resumes the same session, and an unfinished one is hidden from clients', async () => {
  const set = await first();
  const a = await begin(g.id, set);
  assert.equal(a.status, 200);
  await send(a.sessionId, 0, 4);
  const b = await begin(g.id, set);
  assert.deepEqual([b.id, b.sessionId, b.resume], [a.id, a.sessionId, true]);
  const early = await complete(g.id, set, a.id);
  assert.equal(early.status, 409);
  assert.deepEqual(await early.json(), { error: 'The upload is not finished', offset: 4 });
  let list = await read('/api/g/films/assets');
  assert.equal(JSON.stringify(list).includes('dbx-'), false);
  assert.equal((await download('films', a.id)).status, 404);
  await send(a.sessionId, 4, 6);
  assert.equal((await complete(g.id, set, a.id)).status, 200);
  assert.equal((await complete(g.id, set, a.id)).status, 200, 'asking again is harmless');
  const commit = dbx.st.calls.find(c => c.route.endsWith('finish') && c.arg.cursor.offset === 10).arg.commit;
  assert.deepEqual([commit.path, commit.mode, commit.autorename], [`/_originals/${a.id}/Clip_ one.mp4`, 'add', true]);
  list = await read('/api/g/films/assets');
  assert.deepEqual(list.downloads, [{ id: `dbx-${a.id}`, title: 'Video 1', bytes: 10, href: `dbx/${a.id}` }]);
  assert.equal(list.dropboxCount, 1);
  assert.equal(JSON.stringify(list).includes('Clip'), false, 'no file name');
  assert.equal((await read(`/api/g/films/assets?set=${set2.id}`)).downloads.length, 0, 'it belongs to one set');
});

test('with a YouTube link it sits among the photos, and still plays with downloads off', async () => {
  const bad = await begin(g.id, set2.id, { youtube: 'https://vimeo.com/1' });
  assert.equal(bad.status, 400);
  const id = await finished(g.id, set2.id, { youtube: `https://youtu.be/${YT}`, title: 'Speeches', lastModified: 222 });
  const list = await read(`/api/g/films/assets?set=${set2.id}`);
  assert.deepEqual(list.assets.at(-1), { id: `dbx-${id}`, isImage: false, ratio: 16 / 9, dropbox: true, youtubeId: YT,
    thumb: `https://i.ytimg.com/vi/${YT}/hqdefault.jpg`, title: 'Speeches', download: `dbx/${id}` });
  assert.deepEqual(list.downloads, [{ id: `dbx-${id}`, title: 'Speeches', bytes: 10, href: `dbx/${id}` }], 'listed for download too, where it is easy to find');
  assert.equal(list.dropboxSets[set2.id], 1);
  const closed = await setsOf('nodl');
  const quiet = await finished(closed.id, closed.sets[0].id, { youtube: `https://youtu.be/${YT}`, lastModified: 333 });
  await finished(closed.id, closed.sets[0].id, { lastModified: 444 });
  const shut = await read('/api/g/nodl/assets');
  assert.deepEqual(shut.assets.filter(a => a.dropbox).map(a => [a.id, a.download]), [[`dbx-${quiet}`, null]]);
  assert.equal('downloads' in shut, false);
  assert.equal((await download('nodl', quiet)).status, 403);
});

test('a download redirects to Dropbox, only through the gallery that holds the video', async () => {
  const id = await finished(g.id, await first(), { lastModified: 555 });
  const r = await download('films', id);
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /\/dl\//);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal((await download('otherone', id)).status, 404);
  dbx.st.down = true;
  const out = await download('films', id);
  dbx.st.down = false;
  assert.equal(out.status, 503);
  assert.match(await out.text(), /can.t be downloaded right now/);
  assert.equal((await call(`/api/g/films/zip?ids=dbx-${id}`, undefined, 'POST', {})).status, 400, 'never in a zip');
});

test('renaming and removing change only the record; nothing is ever deleted from Dropbox', async () => {
  const set = await first();
  const id = await finished(g.id, set, { lastModified: 666 });
  assert.equal((await call(`${uploads(g.id, set)}/${id}`, { title: 'New name', youtube: '' }, 'PATCH')).status, 200);
  assert.ok((await read('/api/g/films/assets')).downloads.some(d => d.title === 'New name'));
  assert.equal((await call(`${uploads(g.id, set)}/${id}`, { remove: true }, 'PATCH')).status, 200);
  assert.equal((await download('films', id)).status, 404);
  assert.equal((await call(`/api/admin/galleries/${g.id}/sets/${set2.id}`, undefined, 'DELETE')).status, 200);
  assert.equal((await call(`/api/admin/galleries/${g.id}`, undefined, 'DELETE')).status, 200);
  const db = new DatabaseSync(app.dataDir + '/' + (await import('node:fs')).readdirSync(app.dataDir).find(f => f.endsWith('.db')), { readOnly: true });
  const rows = db.prepare('SELECT * FROM dropbox_uploads').all();
  db.close();
  assert.ok(rows.length >= 6 && rows.every(r => r.path || r.status !== 'ready'), 'every record is kept');
  assert.deepEqual(dbx.st.calls.filter(c => /delete|move/.test(c.route)), []);
});

const src = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
test('the pages offer the upload, and Dropbox videos get no heart or file preview', () => {
  const admin = src('web/admin.html'), page = src('web/index.html');
  assert.match(admin, /Upload video to Dropbox/);
  assert.match(admin, /upload_session\/append_v2/);
  assert.doesNotMatch(admin, /localStorage[^\n]*token/i);
  assert.match(page, /if \(!SHARED && !a\.dropbox\) c\.appendChild\(hb\)/);
  assert.match(page, /: total && !dropboxCount \? row\(/, 'no combined choice while a zip could not hold everything');
  assert.doesNotMatch(page, /#zippop p|not in this zip/, 'no note under the choices');
});
