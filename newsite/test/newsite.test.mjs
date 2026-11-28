import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNewSiteStore, StaleError } from '../store.mjs';
import { createPhotoFiles, checkPhotos } from '../photos.mjs';
import { createNewSite, filesOf, PREVIEW, planPull } from '../routes.mjs';
import { loadBundle, pageFor } from '../render.mjs';

const ROOT = new URL('../../', import.meta.url);
const readJSON = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));

/* a tiny valid JPEG header with a size: enough for the size reader and the "is it a JPEG" check */
const jpeg = (w = 640, h = 480) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 0, 0, 0, 0, 0, 0]);
const tmp = () => mkdtempSync(join(tmpdir(), 'newsite-'));

/* the site's own page structure with made-up photos and album ids, so nothing here depends on real albums */
function sampleContent() {
  const site = readJSON('prototype/content/site.json');
  const theme = { intensity: 'normal', overrides: { 'color.rose': '#225588' } };
  const config = { max: 14, categories: Object.fromEntries(site.categories.map((c) => [c.key, { album: '00000000-0000-4000-8000-000000000000', name: c.label }])) };
  const photos = {};
  for (const c of site.categories) {
    photos[c.key] = Array.from({ length: 40 }, (_, i) => {
      const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
      return { src: `/photos/${c.key}/${id}.jpg`, w: i % 3 ? 2400 : 1600, h: i % 3 ? 1600 : 2400, id, sm: { src: `/photos/${c.key}/${id}-sm.jpg`, w: 720, h: i % 3 ? 480 : 1080 } };
    });
  }
  return { site, theme, config, photos };
}

/* minimal stand-ins for the server's helpers and a request/response pair */
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
async function readJson(req, limit = 64 * 1024) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new Error('body too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
function req(method, body, headers = {}) {
  const buf = body === undefined ? Buffer.alloc(0) : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  return { method, headers, async *[Symbol.asyncIterator]() { if (buf.length) yield buf; } };
}
function res() {
  const r = { code: 0, headers: {}, body: Buffer.alloc(0) };
  r.writeHead = (c, h = {}) => { r.code = c; Object.assign(r.headers, h); return r; };
  r.end = (b) => { if (b) r.body = Buffer.isBuffer(b) ? b : Buffer.from(String(b)); };
  r.json = () => JSON.parse(r.body.toString('utf8'));
  r.text = () => r.body.toString('utf8');
  return r;
}
function app({ admin = true, origin = true } = {}) {
  const dataDir = tmp();
  const ns = createNewSite({ db: new DatabaseSync(':memory:'), cfg: { dataDir }, json, readJson, adminOk: () => admin, originOk: () => origin });
  const call = async (method, path, body, headers) => {
    const u = new URL(path, 'http://x');
    const r = res();
    /* preview paths go in raw, as a client that doesn't tidy "../" would send them */
    if (path.startsWith(PREVIEW)) await ns.preview(req(method, body, headers), r, path.split('?')[0]);
    else await ns.admin(req(method, body, headers), r, u.pathname, u);
    return r;
  };
  return { ns, call, dataDir };
}

test('the store keeps everything in one revision and refuses a save made against an older one', () => {
  const s = createNewSiteStore(new DatabaseSync(':memory:'));
  assert.equal(s.state().empty, true);
  assert.equal(s.save({ site: { a: 1 }, photos: {} }, null), 1);
  assert.deepEqual(s.state().site, { a: 1 });
  assert.equal(s.save({ theme: { b: 2 } }, 1), 2);
  assert.throws(() => s.save({ theme: { b: 3 } }, 1), StaleError);
  assert.deepEqual(s.state().theme, { b: 2 }, 'nothing changed by the refused save');
  assert.equal(s.state().empty, false);
});

test('photo lists are checked, and every full and small file they use is listed', () => {
  const { photos } = sampleContent();
  assert.deepEqual(checkPhotos(photos), []);
  const cat = Object.keys(photos)[0];
  assert.ok(checkPhotos({ [cat]: [{ src: '/photos/other/x.jpg', w: 1, h: 1 }] }).length, 'a photo filed under another category');
  assert.ok(checkPhotos({ [cat]: [{ src: `/photos/${cat}/../x.jpg`, w: 1, h: 1 }] }).length);
  assert.ok(checkPhotos({ [cat]: [{ src: `/photos/${cat}/x.jpg`, w: 0, h: 1 }] }).length);
  assert.ok(checkPhotos({ 'Bad Cat': [] }).length);
  const files = filesOf({ [cat]: photos[cat].slice(0, 2) });
  assert.equal(files.length, 4);
  assert.ok(files.every((f) => f.cat === cat) && files.some((f) => f.file.endsWith('-sm.jpg')));
});

test('photo files: only JPEGs, only safe names, and backups copy each file once', () => {
  const dir = tmp();
  try {
    const p = createPhotoFiles(dir);
    assert.deepEqual(p.write('events', 'u-20261128-a1b2.jpg', jpeg(800, 600)), { w: 800, h: 600 });
    assert.ok(p.has('events', 'u-20261128-a1b2.jpg'));
    assert.throws(() => p.write('events', 'x.jpg', Buffer.from('not a picture')));
    assert.throws(() => p.write('events', '../x.jpg', jpeg()), /not allowed/);
    assert.throws(() => p.write('../etc', 'x.jpg', jpeg()), /not allowed/);
    assert.equal(p.read('events', '../../gallery.db'), null);
    const bk = join(dir, 'bk');
    assert.equal(p.backup(bk), 1);
    assert.equal(p.backup(bk), 0, 'already there');
    assert.ok(existsSync(join(bk, 'newsite-photos', 'events', 'u-20261128-a1b2.jpg')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('import: checked, once only unless replacing, then the photo files follow', async () => {
  const { call, dataDir } = app();
  try {
    assert.equal((await call('GET', '/api/admin/newsite')).json().empty, true);
    const c = sampleContent();
    assert.equal((await call('POST', '/api/admin/newsite/import', { ...c, site: { nope: true } })).code, 422);
    const bad = { ...c, photos: { [c.site.categories[0].key]: [{ src: '/photos/x/../y.jpg', w: 1, h: 1 }] } };
    assert.equal((await call('POST', '/api/admin/newsite/import', bad)).code, 422);
    const ok = await call('POST', '/api/admin/newsite/import', c);
    assert.equal(ok.code, 200);
    const total = Object.values(c.photos).reduce((n, l) => n + l.length * 2, 0);
    assert.equal(ok.json().missing.length, total, 'every file is still to come');
    assert.equal((await call('POST', '/api/admin/newsite/import', c)).code, 409, 'a second import needs ?replace=1');
    assert.equal((await call('POST', '/api/admin/newsite/import?replace=1', c)).code, 200);
    const first = ok.json().missing[0];
    assert.equal((await call('PUT', `/api/admin/newsite/photo?cat=${first.cat}&file=${first.file}`, jpeg())).code, 200);
    assert.equal((await call('PUT', `/api/admin/newsite/photo?cat=${first.cat}&file=x.jpg`, Buffer.from('<html>'))).code, 400);
    assert.equal((await call('PUT', `/api/admin/newsite/photo?cat=${first.cat}&file=..%2Fx.jpg`, jpeg())).code, 400);
    const st = (await call('GET', '/api/admin/newsite')).json();
    assert.equal(st.missing, total - 1);
    assert.deepEqual(st.content.theme, c.theme);
    assert.ok(st.pages.includes('home') && st.pages.includes(c.site.categories[0].key));
    const ex = await call('GET', '/api/admin/newsite/export');
    assert.match(ex.headers['content-disposition'], /attachment/);
    assert.deepEqual(JSON.parse(ex.text()).photos, c.photos);
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('writes from another site are refused', async () => {
  const { call, dataDir } = app({ origin: false });
  try { assert.equal((await call('POST', '/api/admin/newsite/import', sampleContent())).code, 403); }
  finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('the preview: admin only, the saved design, photos from the data folder, never indexed, nothing outside', { skip: !loadBundle() && 'no bundle built' }, async () => {
  const { call, dataDir } = app();
  try {
    const c = sampleContent();
    assert.equal((await call('GET', `${PREVIEW}/`)).code, 404, 'nothing imported yet');
    await call('POST', '/api/admin/newsite/import', c);
    const cat = c.site.categories[0].key;
    const home = await call('GET', `${PREVIEW}/`);
    assert.equal(home.code, 200);
    assert.equal(home.headers['x-robots-tag'], 'noindex, nofollow');
    assert.equal(home.headers['cache-control'], 'no-store');
    const html = home.text();
    assert.ok(html.includes('id="theme">{"intensity":"normal","overrides":{"color.rose":"#225588"}}'));
    assert.ok(html.includes('--color-rose:#225588'));
    assert.ok(html.includes(`href="${PREVIEW}/${cat}/"`), 'links stay inside the preview');
    assert.ok(!/(src|href)="\/(assets|photos|fonts)\//.test(html), 'no file is fetched from the site root');
    assert.ok(!html.includes('data-endpoint='), 'the preview form never sends a real inquiry');
    assert.equal((await call('GET', `${PREVIEW}/${cat}/`)).code, 200);
    assert.equal((await call('GET', `${PREVIEW}/nope/`)).code, 404);
    const asset = loadBundle().files.find((f) => f.startsWith('assets/') && f.endsWith('.js'));
    const a = await call('GET', `${PREVIEW}/${asset}`);
    assert.equal(a.code, 200);
    assert.equal(a.headers['content-type'], 'text/javascript');
    assert.equal((await call('GET', `${PREVIEW}/manifest.json`)).code, 404);
    const p = c.photos[cat][0].src.split('/').pop();
    assert.equal((await call('GET', `${PREVIEW}/photos/${cat}/${p}`)).code, 404, 'not copied yet, and no Immich here');
    await call('PUT', `/api/admin/newsite/photo?cat=${cat}&file=${p}`, jpeg());
    const ph = await call('GET', `${PREVIEW}/photos/${cat}/${p}`);
    assert.equal(ph.code, 200);
    assert.equal(ph.headers['content-type'], 'image/jpeg');
    for (const bad of [`${PREVIEW}/../gallery.db`, `${PREVIEW}/%2e%2e/x`, `${PREVIEW}/photos/${cat}/..%2F..%2Fgallery.db`, `${PREVIEW}/.env`]) assert.equal((await call('GET', bad)).code, 404, bad);
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('the preview sends visitors who are not signed in to the admin sign-in', async () => {
  const { call, dataDir } = app({ admin: false });
  try {
    const r = await call('GET', `${PREVIEW}/`);
    assert.equal(r.code, 302);
    assert.equal(r.headers.location, '/admin');
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('paths inside the site map to page names', () => {
  const names = ['home', 'events', 'about'];
  assert.equal(pageFor('', names), 'home');
  assert.equal(pageFor('index.html', names), 'home');
  assert.equal(pageFor('events/', names), 'events');
  assert.equal(pageFor('events', names), 'events');
  assert.equal(pageFor('events/index.html', names), 'events');
  assert.equal(pageFor('nope/', names), null);
  assert.equal(pageFor('events/extra/', names), null);
});

test('publishing files: pages at the root with full share addresses and the inquiry address, extras, bundle, and only the photos used', { skip: !loadBundle() && 'no bundle built' }, async () => {
  const dataDir = tmp();
  try {
    const ns = createNewSite({ db: new DatabaseSync(':memory:'), cfg: { dataDir }, json, readJson, adminOk: () => true, originOk: () => true });
    assert.equal(await ns.files({ origin: 'https://example.com' }), null, 'nothing imported: Publish falls back');
    const c = sampleContent();
    const call = async (method, path, body) => { const u = new URL(path, 'http://x'); const r = res(); await ns.admin(req(method, body), r, u.pathname, u); return r; };
    await call('POST', '/api/admin/newsite/import', c);
    await assert.rejects(ns.files({ origin: 'https://example.com' }), /is missing/, 'photo files not sent yet');
    for (const f of filesOf(c.photos)) ns.photos.write(f.cat, f.file, jpeg());
    const files = await ns.files({ origin: 'https://example.com/', inquiry: 'https://app.example.com/api/inquiry' });
    const names = [...files.keys()];
    for (const p of ['index.html', `${c.site.categories[0].key}/index.html`, '404.html', 'robots.txt', 'sitemap.xml', 'logo.webp']) assert.ok(names.includes(p), p);
    assert.ok(names.some((p) => /^assets\/.+\.js$/.test(p)) && names.some((p) => p.startsWith('fonts/')));
    assert.ok(!names.includes('shell.html') && !names.includes('manifest.json'));
    const used = names.filter((p) => p.startsWith('photos/')).length;
    assert.ok(used > 0 && used < filesOf(c.photos).length, 'only the photos the pages use');
    const home = files.get('index.html').toString();
    assert.ok(home.includes('content="https://example.com/photos/') || !home.includes('og:image'), 'share image has a full address');
    assert.ok(!home.includes('noindex'));
    assert.ok(files.get('inquire/index.html').toString().includes('data-endpoint="https://app.example.com/api/inquiry"'));
    assert.match(files.get('robots.txt').toString(), /Disallow: \/site\/\nSitemap: https:\/\/example\.com\/sitemap\.xml/);
    assert.match(files.get('sitemap.xml').toString(), /<loc>https:\/\/example\.com\/about\/<\/loc>/);
    const st0 = ns.status();
    assert.equal(st0.dirty, true);
    ns.markPublished();
    assert.equal(ns.status().dirty, false);
    assert.equal(ns.status().publishedRev, st0.rev);
    const b = (await call('GET', '/api/admin/newsite/build')).json();
    assert.equal(b.files, names.length);
    assert.equal(b.photos, used);
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('the editor saves words, design and photo sources against the revision it loaded, and checks them first', async () => {
  const { call, dataDir } = app();
  try {
    const c = sampleContent();
    await call('POST', '/api/admin/newsite/import', c);
    const rev = (await call('GET', '/api/admin/newsite')).json().rev;
    const site = structuredClone(c.site);
    site.name = 'Changed';
    const put = (body, r) => call('PUT', '/api/admin/newsite', body, { 'x-newsite-rev': String(r) });
    assert.equal((await put({ site, theme: c.theme, config: c.config }, rev)).code, 200);
    assert.equal((await call('GET', '/api/admin/newsite')).json().content.site.name, 'Changed');
    assert.equal((await put({ site, theme: c.theme, config: c.config }, rev)).code, 409, 'saved against an old revision');
    const now = (await call('GET', '/api/admin/newsite')).json().rev;
    const bad = await put({ site: { ...site, categories: [] }, theme: c.theme, config: c.config }, now);
    assert.equal(bad.code, 422);
    assert.ok(Object.keys(bad.json().errors).some((k) => k.startsWith('site.')));
    assert.equal((await put({ site }, now)).code, 400, 'all three together');
    assert.deepEqual((await call('GET', '/api/admin/newsite')).json().content.photos, c.photos, 'a save never touches the photo lists');
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('reordering or removing a photo changes the list and every pick into it in one save', async () => {
  const { call, dataDir } = app();
  try {
    const c = sampleContent();
    const cat = c.site.categories[0].key;
    c.site.categories[0].photo = 5;                          /* the cover is photo 6 */
    await call('POST', '/api/admin/newsite/import', c);
    const cover = () => (call('GET', '/api/admin/newsite')).then((r) => r.json().content);
    const src5 = c.photos[cat][5].src;
    let j = (await call('POST', '/api/admin/newsite/photo-move', { cat, from: 5, to: 0 })).json();
    assert.ok(j.ok && j.rev);
    let st = await cover();
    assert.equal(st.photos[cat][0].src, src5);
    assert.equal(st.site.categories[0].photo, 0, 'the cover followed its photo');
    assert.equal((await call('POST', '/api/admin/newsite/photo-move', { cat, from: 0, to: 999 })).code, 422);
    j = (await call('POST', '/api/admin/newsite/photo-remove', { cat, src: st.photos[cat][1].src })).json();
    assert.ok(j.ok && j.index === 1 && j.left === 39 && typeof j.excluded === 'string', 'an album photo is remembered so a pull skips it');
    st = await cover();
    assert.equal(st.photos[cat].length, 39);
    assert.equal(st.site.categories[0].photo, 0);
    assert.ok(st.config.categories[cat].exclude.includes(j.excluded));
    assert.equal((await call('POST', '/api/admin/newsite/photo-remove', { cat, src: '/photos/x/none.jpg' })).code, 404);
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('the editor page and the page code it imports are served to admins only, and nothing else from the prototype', async () => {
  const dataDir = tmp();
  try {
    for (const [admin, want] of [[false, 302], [true, 200]]) {
      const ns = createNewSite({ db: new DatabaseSync(':memory:'), cfg: { dataDir }, json, readJson, adminOk: () => admin, originOk: () => true });
      const get = (p) => { const r = res(); ns.editor(req('GET'), r, p); return r; };
      assert.equal(get('/admin/newsite/settings/').code, want);
      if (!admin) continue;
      const page = get('/admin/newsite/settings/');
      assert.match(page.text(), /<title>Website · Settings<\/title>/);
      assert.equal(page.headers['x-robots-tag'], 'noindex, nofollow');
      assert.equal(get('/admin/newsite/settings').code, 301);
      assert.equal(get('/admin/newsite/settings/settings.js').headers['content-type'], 'text/javascript');
      assert.equal(get('/admin/newsite/src/tokens.js').code, 200);
      assert.equal(get('/admin/newsite/src/components/story.js').code, 200);
      for (const p of ['/admin/newsite/src/main.js', '/admin/newsite/src/../vite.config.js', '/admin/newsite/settings/../content/site.json',
                       '/admin/newsite/src/style.css', '/admin/newsite/settings/nope.js', '/admin/newsite/src/components/../../scripts/dev-settings.mjs']) assert.equal(get(p).code, 404, p);
    }
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('the settings page uses the admin API inside the admin and the dev server on the Mac', () => {
  const js = readFileSync(new URL('prototype/settings/settings.js', ROOT), 'utf8');
  assert.ok(!/from '\/src\//.test(js), 'imports are relative, so they work under /admin/newsite/settings/ too');
  const admin = js.slice(js.indexOf('const API = ADMIN ? {'), js.indexOf('} : {', js.indexOf('const API = ADMIN ? {')));
  assert.ok(!admin.includes("'/__"), 'the admin side never calls the dev server');
  assert.match(admin, /'x-newsite-rev': String\(REV\)/);
  assert.match(admin, /async upload\(cat, f\)/);
  assert.match(admin, /upload-original/);
  assert.match(js, /window\.SettingsPage = \{ dirty:/);
  const html = readFileSync(new URL('prototype/settings/index.html', ROOT), 'utf8');
  assert.match(html, /href="settings\.css"/);
  assert.match(html, /src="settings\.js"/);
});

test('the admin Website section opens the new website editor first and asks before losing unsaved edits', () => {
  const sa = readFileSync(new URL('web/site-admin.js', ROOT), 'utf8');
  assert.match(sa, /\[\["new","Website"\],\["galleries","Old site · galleries"\],\["pages","Old site · pages and look"\]\]/);
  assert.match(sa, /src="\/admin\/newsite\/settings\/"/);
  assert.match(sa, /screen:"new"/);
  assert.match(sa, /Save your changes first: Publish sends what is saved/);
  assert.ok((sa.match(/okToLeaveEditor\(\)/g) || []).length >= 4, 'tabs, Versions, other sections and reopening all ask');
});

test('the editor can go full screen (without reloading) or open in its own tab, where it has its own Publish', () => {
  const sa = readFileSync(new URL('web/site-admin.js', ROOT), 'utf8');
  assert.match(sa, /id="nsfull">Full screen</);
  assert.match(sa, /id="nstab" href="\/admin\/newsite\/settings\/" target="_blank" rel="noopener"/);
  assert.match(sa, /#nswrap\.full\{position:fixed;inset:0/);
  assert.match(sa, /\$\("nswrap"\)\.classList\.toggle\("full", on\)/, 'full screen changes a class; the frame is never moved, so it never reloads');
  assert.ok((sa.match(/endFull\(\);/g) || []).length >= 2, 'leaving the tab or the section ends full screen');
  assert.match(sa, /e\.data\.type === "newsite-escape"/);
  const js = readFileSync(new URL('prototype/settings/settings.js', ROOT), 'utf8');
  assert.match(js, /const framed = window\.top !== window;/);
  assert.match(js, /if \(!framed && pub\)/, 'Publish shows only when the editor is on its own');
  assert.match(js, /if \(dirty\(\)\) return status\('Save your changes first/);
  assert.match(readFileSync(new URL('prototype/settings/index.html', ROOT), 'utf8'), /<button type="button" id="publish" hidden>Publish<\/button>/);
});

test('a pull keeps uploads and album photos still in the album in their places, adds new ones, and lists the ones that left', () => {
  const before = [{ id: 'a' }, { id: 'u', uploaded: true }, { id: 'b' }, { id: 'c' }];
  const plan = planPull(before, [{ id: 'c' }, { id: 'a' }, { id: 'd' }]);
  assert.deepEqual(plan.keep.map((p) => p.id), ['a', 'u', 'c']);
  assert.deepEqual(plan.add.map((p) => p.id), ['d']);
  assert.deepEqual(plan.removed, [2], 'highest place first');
  assert.deepEqual(planPull(undefined, [{ id: 'x' }]).add.map((p) => p.id), ['x']);
  const up = [{ id: '00000000-0000-4000-8000-00000000000f', uploaded: true }];
  assert.deepEqual(planPull(up, [{ id: '00000000-0000-4000-8000-00000000000f' }]).add, [], 'an upload already sent to the album is not added twice');
});

function photoApp({ album = [], canUpload = true, immichCalls = [] } = {}) {
  const dataDir = tmp();
  const immich = async (path, init = {}) => {
    immichCalls.push([init.method || 'GET', path]);
    if (path === '/api/assets') return new Response(JSON.stringify({ id: '00000000-0000-4000-8000-0000000000aa' }), { status: 201 });
    if (/^\/api\/albums\/[^/]+\/assets$/.test(path)) return new Response('[]', { status: 200 });
    return new Response('{}', { status: 404 });
  };
  const ns = createNewSite({ db: new DatabaseSync(':memory:'), cfg: { dataDir }, json, readJson, adminOk: () => true, originOk: () => true,
    albumAssets: async () => album, immichImage: async () => jpeg(1200, 800), immich, canUpload: () => canUpload });
  const call = async (method, path, body) => { const u = new URL(path, 'http://x'); const r = res(); await ns.admin(req(method, body), r, u.pathname, u); return r; };
  return { ns, call, dataDir };
}

test('pull: new album photos come in (landscape first, up to the maximum), gone ones leave and picks follow, removed ones stay out', async () => {
  const c = sampleContent();
  const cat = c.site.categories[0].key;
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  /* the album now: photos 0-9 of the list are still there, plus two new ones; 5 was removed by hand before */
  c.config.max = 30;
  c.config.categories[cat].album = '11111111-1111-4111-8111-111111111111';
  c.config.categories[cat].exclude = [id(5)];
  for (const k of Object.keys(c.config.categories)) if (k !== cat) c.config.categories[k].album = 'not-set'; /* only this category pulls */
  c.photos[cat] = c.photos[cat].slice(0, 12);
  c.site.categories[0].photo = 11;
  const album = [...Array.from({ length: 10 }, (_, i) => ({ id: id(i), ratio: 1.5, isImage: true })), { id: id(5), ratio: 1.5 },
                 { id: id(900), ratio: 0.66 }, { id: id(901), ratio: 1.5 }, { id: 'not-an-id', ratio: 1 }, { id: id(902), ratio: 1, isImage: false }];
  const { call, dataDir } = photoApp({ album });
  try {
    await call('POST', '/api/admin/newsite/import', c);
    const j = (await call('POST', '/api/admin/newsite/pull')).json();
    assert.ok(j.ok, JSON.stringify(j));
    assert.deepEqual(j.report[cat], { added: 2, removed: 3, total: 11 }, 'photos 10 and 11 left the album; 5 is on the removed list');
    const st = (await call('GET', '/api/admin/newsite')).json().content;
    const ids = st.photos[cat].map((p) => p.id);
    assert.deepEqual(ids.slice(-2), [id(901), id(900)], 'landscapes before portraits, on the end');
    assert.ok(!ids.includes(id(5)) && !ids.includes(id(10)) && !ids.includes(id(11)));
    assert.equal(st.site.categories[0].photo, 0, 'a cover whose photo left falls back to the first');
    const missing = (await call('GET', '/api/admin/newsite/missing-small')).json().missing;
    assert.deepEqual(missing.map((m) => m.src), [`/photos/${cat}/${id(901)}.jpg`, `/photos/${cat}/${id(900)}.jpg`]);
    assert.equal((await call('POST', `/api/admin/newsite/photo-sm?cat=${cat}&src=${encodeURIComponent(missing[0].src)}`, jpeg(720, 480))).json().ok, true);
    assert.equal((await call('GET', '/api/admin/newsite/missing-small')).json().missing.length, 1);
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('upload: a JPEG from the browser goes on the end, then its small copy, then the original into the category album', async () => {
  const c = sampleContent();
  const cat = c.site.categories[0].key;
  c.config.categories[cat].album = '11111111-1111-4111-8111-111111111111';
  const calls = [];
  const { call, dataDir } = photoApp({ immichCalls: calls });
  try {
    await call('POST', '/api/admin/newsite/import', c);
    assert.equal((await call('POST', '/api/admin/newsite/upload?cat=nope', jpeg())).code, 422);
    assert.equal((await call('POST', `/api/admin/newsite/upload?cat=${cat}`, Buffer.from('<html>'))).code, 400);
    const up = (await call('POST', `/api/admin/newsite/upload?cat=${cat}`, jpeg(2400, 1600))).json();
    assert.ok(up.ok && up.index === 40 && /^\/photos\/[a-z0-9-]+\/u-[a-z0-9-]+\.jpg$/.test(up.src));
    assert.equal((await call('POST', `/api/admin/newsite/photo-sm?cat=${cat}&src=${encodeURIComponent(up.src)}`, jpeg(720, 480))).json().ok, true);
    const o = (await call('POST', `/api/admin/newsite/upload-original?cat=${cat}&src=${encodeURIComponent(up.src)}&filename=IMG_1.HEIC`, Buffer.from('original bytes'))).json();
    assert.equal(o.assetId, '00000000-0000-4000-8000-0000000000aa');
    assert.deepEqual(calls.map((x) => x.join(' ')), ['POST /api/assets', 'PUT /api/albums/11111111-1111-4111-8111-111111111111/assets']);
    const st = (await call('GET', '/api/admin/newsite')).json().content;
    const e = st.photos[cat].at(-1);
    assert.deepEqual([e.uploaded, e.id, e.w, e.sm.w], [true, o.assetId, 2400, 720]);
    assert.equal((await call('POST', `/api/admin/newsite/upload-original?cat=${cat}&src=${encodeURIComponent(up.src)}`, Buffer.from('x'))).json().already, true, 'sent once');
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('without an Immich write key, or an album, uploads stay on the website and say why', async () => {
  const c = sampleContent();
  const cat = c.site.categories[0].key;
  const { call, dataDir } = photoApp({ canUpload: false });
  try {
    await call('POST', '/api/admin/newsite/import', c);
    const up = (await call('POST', `/api/admin/newsite/upload?cat=${cat}`, jpeg())).json();
    const r = await call('POST', `/api/admin/newsite/upload-original?cat=${cat}&src=${encodeURIComponent(up.src)}`, Buffer.from('x'));
    assert.equal(r.code, 503);
    assert.match(r.json().error, /write key/);
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('uploads from before go into their albums from the stored copy, once', async () => {
  const c = sampleContent();
  const cat = c.site.categories[0].key;
  c.config.categories[cat].album = '11111111-1111-4111-8111-111111111111';
  c.photos[cat].push({ src: `/photos/${cat}/u-20261001-120000-abcd.jpg`, w: 2400, h: 1600, id: 'upload', uploaded: true });
  const calls = [];
  const { call, ns, dataDir } = photoApp({ immichCalls: calls });
  try {
    await call('POST', '/api/admin/newsite/import', c);
    ns.photos.write(cat, 'u-20261001-120000-abcd.jpg', jpeg());
    const r = (await call('POST', '/api/admin/newsite/send-uploads')).json();
    assert.equal(r.sent, 1);
    assert.equal((await call('POST', '/api/admin/newsite/send-uploads')).json().sent, 0, 'nothing left to send');
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('uploads already sent to an album never use up the maximum a pull brings in', async () => {
  const c = sampleContent();
  const cat = c.site.categories[0].key;
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  c.config.max = 3;
  for (const k of Object.keys(c.config.categories)) c.config.categories[k].album = k === cat ? '11111111-1111-4111-8111-111111111111' : 'not-set';
  /* the list: three album photos, then two uploads that are in the album too (and newest, so listed first) */
  c.photos[cat] = [...[1, 2, 3].map((n) => ({ src: `/photos/${cat}/${id(n)}.jpg`, w: 3, h: 2, id: id(n) })),
                   ...[7, 8].map((n) => ({ src: `/photos/${cat}/u-2026110${n}-120000-abcd.jpg`, w: 3, h: 2, id: id(n), uploaded: true }))];
  c.site.categories[0].photo = 2;
  const album = [7, 8, 1, 2, 3].map((n) => ({ id: id(n), ratio: 1.5, isImage: true }));
  const { call, dataDir } = photoApp({ album });
  try {
    await call('POST', '/api/admin/newsite/import', c);
    const j = (await call('POST', '/api/admin/newsite/pull')).json();
    assert.deepEqual(j.report[cat], { added: 0, removed: 0, total: 5 }, 'nothing pushed out by the uploads');
    assert.equal((await call('GET', '/api/admin/newsite')).json().content.site.categories[0].photo, 2);
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('each publish keeps a copy of the content; restoring that version brings it back as saved and live', async () => {
  const { ns, call, dataDir } = app();
  try {
    const c = sampleContent();
    await call('POST', '/api/admin/newsite/import', c);
    for (const f of filesOf(c.photos)) ns.photos.write(f.cat, f.file, jpeg());
    await ns.files({ origin: 'https://example.com' });
    ns.markPublished('dep-A');
    const site = structuredClone(c.site); site.name = 'Edited later';
    await call('PUT', '/api/admin/newsite', { site, theme: c.theme, config: c.config }, { 'x-newsite-rev': String(ns.status().rev) });
    assert.equal(ns.status().dirty, true);
    assert.equal(ns.restoreVersion('dep-unknown'), false, 'no copy: the content is left as it is');
    assert.equal(ns.restoreVersion('dep-A'), true);
    const st = (await call('GET', '/api/admin/newsite')).json();
    assert.equal(st.content.site.name, c.site.name);
    assert.equal(st.dirty, false, 'what is saved is what is live again');
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});

test('the share link shows the saved draft to anyone, never indexed, with a working form, and only photos from the lists', { skip: !loadBundle() && 'no bundle built' }, async () => {
  const dataDir = tmp();
  try {
    const ns = createNewSite({ db: new DatabaseSync(':memory:'), cfg: { dataDir }, json, readJson, adminOk: () => false, originOk: () => true,
      immichImage: async () => jpeg() });
    const r0 = res(); await ns.admin(req('POST', sampleContent()), r0, '/api/admin/newsite/import', new URL('http://x/api/admin/newsite/import'));
    const c = sampleContent();
    const get = async (p) => { const r = res(); await ns.share(req('GET'), r, p); return r; };
    const home = await get('/preview/');
    assert.equal(home.code, 200, 'no sign-in needed');
    assert.equal(home.headers['x-robots-tag'], 'noindex, nofollow');
    assert.ok(home.text().includes(`href="/preview/${c.site.categories[0].key}/"`));
    assert.ok((await get('/preview/inquire/')).text().includes('data-endpoint="/api/inquiry"'));
    const cat = c.site.categories[0].key;
    assert.equal((await get(`/preview/photos/${cat}/${c.photos[cat][0].src.split('/').pop()}`)).code, 200, 'a listed photo (fetched from Immich)');
    assert.equal((await get(`/preview/photos/${cat}/99999999-0000-4000-8000-000000000000.jpg`)).code, 404, 'any other Immich photo: no');
    assert.equal((await get('/preview')).code, 301);
    const r = res(); await ns.preview(req('GET'), r, '/admin/newsite-preview/');
    assert.equal(r.code, 302, 'the admin preview still needs sign-in');
  } finally { rmSync(dataDir, { recursive: true, force: true }); }
});
