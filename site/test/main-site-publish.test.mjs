import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSite } from '../routes.mjs';

/* Publish with MAIN_SITE on: the new website comes from the app (mainFiles), the old one goes under /site/. */
function setup({ mainFiles, mainPublished = () => {}, mainRestored = null }) {
  const deploys = [];
  const cfFetch = async (url, init = {}) => {
    const ok = (r) => new Response(JSON.stringify({ success: true, errors: [], result: r }));
    if (url.endsWith('/upload-token')) return ok({ jwt: 'J' });
    if (url.endsWith('/check-missing')) return ok(JSON.parse(init.body).hashes);
    if (url.endsWith('/deployments')) { deploys.push(JSON.parse(init.body.get('manifest'))); return ok({ id: `dep-${deploys.length}`, url: 'https://t.pages.dev' }); }
    return ok(true);
  };
  const dir = mkdtempSync(join(tmpdir(), 'mainsite-'));
  const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const readJson = async (req) => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; };
  const site = createSite({
    db: new DatabaseSync(':memory:'), json, readJson, immich: async () => new Response('{}', { status: 503 }), canUpload: () => false,
    adminOk: () => true, tellAdmin: async () => {}, fetch: cfFetch, mainFiles, mainPublished, mainRestored,
    cfg: { dataDir: dir, webDir: join(dir, 'web'), uploadMaxMb: 50, cfAccountId: 'acc', cfPagesToken: 'tok', cfPagesProject: 'test',
           siteUrl: 'https://example.com', mainSite: true },
  });
  const call = async (method, path, body) => {
    const r = { code: 0, body: '' };
    const res = { writeHead: (c) => { r.code = c; return res; }, end: (b) => { r.body = String(b || ''); } };
    const buf = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = { method, headers: { 'x-site-rev': '0', 'content-type': 'application/json' }, async *[Symbol.asyncIterator]() { if (buf) yield buf; } };
    await site.admin(req, res, path, new URL('http://x' + path));
    return { code: r.code, body: r.body ? JSON.parse(r.body) : null };
  };
  const publish = async () => {
    const r = { code: 0, body: '' };
    const res = { writeHead: (c) => { r.code = c; return res; }, end: (b) => { r.body = String(b || ''); } };
    const req = { method: 'POST', headers: { 'x-site-rev': '0' }, async *[Symbol.asyncIterator]() {} };
    await site.admin(req, res, '/api/admin/site/publish', new URL('http://x/api/admin/site/publish'));
    return { code: r.code, body: r.body ? JSON.parse(r.body) : null };
  };
  return { publish, deploys, call };
}

const newSite = () => new Map([
  ['index.html', Buffer.from('<h1>New</h1>')], ['404.html', Buffer.from('gone')],
  ['events/index.html', Buffer.from('<h1>Events</h1>')], ['photos/events/abc.jpg', Buffer.from([0xff, 0xd8, 1, 2])],
]);

test('publish sends the new website made by the app at the root, and the old one under /site/', async () => {
  let marked = 0;
  const { publish, deploys } = setup({ mainFiles: async () => newSite(), mainPublished: () => { marked++; } });
  const r = await publish();
  assert.equal(r.code, 200, JSON.stringify(r.body));
  const paths = Object.keys(deploys[0]);
  for (const p of ['/index.html', '/404.html', '/events/index.html', '/photos/events/abc.jpg']) assert.ok(paths.includes(p), p);
  assert.ok(paths.some((p) => p.startsWith('/site/')), 'the old site is under /site/');
  assert.equal(marked, 1, 'the app is told which version went live');
});

test('a new website that cannot be built stops the publish, and nothing is marked live', async () => {
  let marked = 0;
  const { publish, deploys } = setup({ mainFiles: async () => { throw new Error('The photo events/x.jpg is missing'); }, mainPublished: () => { marked++; } });
  const r = await publish();
  assert.ok(r.code >= 400);
  assert.match(JSON.stringify(r.body), /events\/x\.jpg is missing/);
  assert.equal(deploys.length, 0);
  assert.equal(marked, 0);
});

test('with no new website content in the app, publish stops and says so', async () => {
  const { publish, deploys } = setup({ mainFiles: async () => null });
  const r = await publish();
  assert.ok(r.code >= 400);
  assert.match(JSON.stringify(r.body), /no new website content/);
  assert.equal(deploys.length, 0);
});

test('publish tells the app which deployment went live, and restoring that version hands the same id back', async () => {
  const published = [], restored = [];
  const { publish, call } = setup({ mainFiles: async () => newSite(), mainPublished: (id) => published.push(id), mainRestored: (id) => restored.push(id) });
  assert.equal((await publish()).code, 200);
  assert.equal((await publish()).code, 200);
  assert.deepEqual(published, ['dep-1', 'dep-2']);
  const st = (await call('GET', '/api/admin/site')).body;
  const first = st.publishes.find((p) => p.deploymentId === 'dep-1');
  assert.equal((await call('POST', '/api/admin/site/restore', { id: first.id })).code, 200);
  assert.deepEqual(restored, ['dep-1']);
});
