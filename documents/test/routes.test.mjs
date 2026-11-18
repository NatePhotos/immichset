import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDocuments } from '../routes.mjs';

let srv, base;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0]);
before(async () => {
  const db = new DatabaseSync(':memory:');
  const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const readJson = async req => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; };
  const adminOk = req => req.headers['x-admin-token'] === 'T';
  const sent = [];
  const docs = createDocuments({ db, json, readJson, adminOk, mailReady: () => true, sessionOnly: req => req.headers['x-session'] === '1', sendMail: async m => { sent.push(m); return { ok: true, status: 200 }; }, originOk: req => !req.headers.origin || req.headers.origin === 'http://me',
    cfg: { dataDir: mkdtempSync(join(tmpdir(), 'docs-')) } });
  srv = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (/^\/admin\/documents\/\d+\/print/.test(url.pathname)) return docs.printPage(req, res, url.pathname);
    if (!adminOk(req)) { res.writeHead(401); return res.end(); }
    return docs.admin(req, res, url.pathname, url);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => srv.close());

async function call(method, path, body, headers = {}) {
  const r = await fetch(base + path, { method, headers: { 'x-admin-token': 'T', 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : (Buffer.isBuffer(body) ? body : JSON.stringify(body)) });
  return { status: r.status, body: await r.json().catch(() => null), res: r };
}
const put = (d, over = {}) => call('PUT', `/api/admin/documents/${d.id}`, { number: d.number, client: d.client, date: d.date, rev: d.rev, body: d.body, ...over });

test('needs the admin token, and a same-origin request for changes', async () => {
  assert.equal((await fetch(base + '/api/admin/documents')).status, 401);
  assert.equal((await call('POST', '/api/admin/documents', {}, { origin: 'http://evil' })).status, 403);
});
test('create, fill in, and the server works out the total', async () => {
  const c = await call('POST', '/api/admin/documents', {});
  assert.equal(c.status, 201);
  assert.equal(c.body.number, '001');
  const u = await put(c.body, { client: 'Tzvi', number: '004', body: { items: [{ desc: 'Deposit', amount: '1,750' }, { desc: 'Prints', amount: '25.50' }], taxBp: 1000 } });
  assert.equal(u.status, 200);
  assert.equal(u.body.total, 195305);
  assert.equal(u.body.rev, c.body.rev + 1);
  const l = await call('GET', '/api/admin/documents');
  assert.equal(l.body.documents.length, 1);
  assert.equal((await call('GET', '/api/admin/documents/next-number')).body.number, '005');
  assert.equal((await call('GET', '/api/admin/documents?q=nobody')).body.documents.length, 0);
});
test('stale edits and repeated numbers are refused', async () => {
  const a = (await call('POST', '/api/admin/documents', {})).body;
  assert.equal((await put(a, { rev: 99 })).status, 409);
  assert.equal((await put(a, { number: '004' })).body.error, 'number_taken');
  assert.equal((await put(a, { body: { items: [{ desc: 'x', amount: 'abc' }] } })).status, 400);
  assert.equal((await put(a, { date: '2026-13-40' })).status, 400);
  assert.equal((await put(a, { body: { items: [{ desc: 'blank row', amount: '' }] } })).body.total, 0);
});
test('duplicate, status, delete and restore', async () => {
  const list = (await call('GET', '/api/admin/documents')).body.documents;
  const src = list.find(d => d.number === '004');
  const dup = await call('POST', `/api/admin/documents/${src.id}/duplicate`);
  assert.equal(dup.status, 201);
  assert.notEqual(dup.body.number, '004');
  assert.equal(dup.body.client, 'Tzvi');
  assert.equal(dup.body.body.items.length, 2);
  assert.equal((await call('POST', `/api/admin/documents/${dup.body.id}/status`, { status: 'paid' })).body.status, 'paid');
  assert.equal((await call('POST', `/api/admin/documents/${dup.body.id}/status`, { status: 'signed' })).status, 400);
  assert.equal((await call('DELETE', `/api/admin/documents/${dup.body.id}`)).status, 200);
  assert.equal((await call('GET', `/api/admin/documents/${dup.body.id}`)).status, 404);
  assert.equal((await call('POST', `/api/admin/documents/${dup.body.id}/restore`)).status, 200);
});
test('defaults feed new invoices', async () => {
  await call('PUT', '/api/admin/documents/settings', { firstNumber: '100', notes: 'Cheers', payment: 'Zelle', contact: 'Me', taxBp: 0 });
  const d = (await call('POST', '/api/admin/documents', {})).body;
  assert.equal(d.body.notes, 'Cheers');
  assert.equal(d.body.payment, 'Zelle');
});
test('the logo must be a picture and small', async () => {
  assert.equal((await call('POST', '/api/admin/documents/logo', Buffer.from('<svg onload=x>'))).status, 400);
  assert.equal((await call('POST', '/api/admin/documents/logo', PNG)).status, 200);
  assert.equal((await call('GET', '/api/admin/documents/logo')).res.headers.get('content-type'), 'image/png');
  assert.equal((await call('POST', '/api/admin/documents/logo', Buffer.concat([PNG, Buffer.alloc(2.5 * 1024 * 1024)]))).status, 413);
  assert.equal((await call('DELETE', '/api/admin/documents/logo')).status, 200);
  assert.equal((await call('GET', '/api/admin/documents/logo')).status, 404);
});
test('preview and print page', async () => {
  const r = await call('POST', '/api/admin/documents/render', { number: '9', client: '<b>x', date: '2026-01-02', body: { items: [{ desc: 'a', amount: '5' }] } });
  assert.ok(r.body.html.includes('January 2, 2026') && r.body.html.includes('&lt;b&gt;x'));
  const id = (await call('GET', '/api/admin/documents')).body.documents[0].id;
  const anon = await fetch(`${base}/admin/documents/${id}/print`, { redirect: 'manual' });
  assert.equal(anon.status, 302);
  const ok = await fetch(`${base}/admin/documents/${id}/print`, { headers: { 'x-admin-token': 'T' } });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-security-policy'), /script-src 'nonce-/);
});

test('emailing an invoice needs the sign-in, an address, and marks it sent', async () => {
  const a = (await call('POST', '/api/admin/documents', {})).body;
  const u = (await put(a, { number: 'E1', client: 'Dana', body: { items: [{ desc: 'Shoot', amount: '100' }], email: 'dana@example.com' } })).body;
  assert.equal((await call('POST', `/api/admin/documents/${u.id}/send`)).status, 403);
  const ok = await call('POST', `/api/admin/documents/${u.id}/send`, undefined, { 'x-session': '1' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.doc.status, 'sent');
  const b = (await call('POST', '/api/admin/documents', {})).body;
  assert.equal((await call('POST', `/api/admin/documents/${b.id}/send`, undefined, { 'x-session': '1' })).status, 400);
  assert.equal((await put(b, { body: { items: [], email: 'nope' } })).status, 400);
});
