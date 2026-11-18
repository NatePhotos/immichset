/* The Documents section of the admin: list, edit, print and settings for invoices (and, later, contracts).
   server.mjs hands over its helpers; every /api/admin route is already behind the admin check. */
import { mkdirSync, existsSync, readdirSync, unlinkSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createDocumentStore, KINDS, StaleError, InputError, NumberTaken, LockedError, cleanInvoiceBody } from './store.mjs';
import { renderDocument, renderInvoiceEmail } from './render.mjs';
import { validDate } from './money.mjs';

const LOGO_MAX = 2 * 1024 * 1024;
const LOGO_TYPES = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' };
const sniff = b => b.length > 12 && (b.readUInt32BE(0) === 0x89504e47 ? 'image/png'
  : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp'
  : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : null);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function createDocuments({ db, cfg, json, readJson, adminOk, originOk, mailReady = () => false, sessionOnly = () => false, sendMail }) {
  const dir = join(cfg.dataDir, 'documents');
  mkdirSync(dir, { recursive: true });
  const store = createDocumentStore(db);

  const logoFile = () => readdirSync(dir).find(f => /^logo\.(png|webp|jpg)$/.test(f));
  const logo = () => {
    const f = logoFile();
    if (!f) return null;
    const type = Object.keys(LOGO_TYPES).find(t => LOGO_TYPES[t] === f.split('.')[1]);
    return { type, data: readFileSync(join(dir, f)) };
  };
  const readBody = async (req, limit) => {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > limit) throw new Error('body too large'); chunks.push(c); }
    return Buffer.concat(chunks);
  };

  async function admin(req, res, path, url) {
    const m = req.method;
    const rest = path.slice('/api/admin/documents'.length).replace(/^\/|\/$/g, '');
    if (m !== 'GET' && m !== 'HEAD' && !originOk(req)) return json(res, 403, { error: 'Request came from somewhere else' });
    const kind = url.searchParams.get('kind') || 'invoice';
    if (!KINDS[kind]) return json(res, 400, { error: 'unknown kind' });
    try {
      if (rest === '') {
        if (m === 'GET') return json(res, 200, { documents: store.list(kind, { status: url.searchParams.get('status'), q: url.searchParams.get('q') }) });
        if (m === 'POST') { const b = await readJson(req); return json(res, 201, store.create(b.kind || kind, today())); }
      }
      if (rest === 'settings') {
        if (m === 'GET') return json(res, 200, { settings: store.settings(kind), hasLogo: !!logoFile() });
        if (m === 'PUT') return json(res, 200, { settings: store.saveSettings(kind, await readJson(req)) });
      }
      if (rest === 'next-number' && m === 'GET') return json(res, 200, { number: store.suggestNumber(kind) });
      if (rest === 'logo') {
        if (m === 'GET') {
          const l = logo();
          if (!l) return json(res, 404, { error: 'none' });
          res.writeHead(200, { 'content-type': l.type, 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'" });
          return res.end(l.data);
        }
        if (m === 'POST') {
          let buf;
          const tooBig = () => { req.resume(); return json(res, 413, { error: 'That file is over 2 MB' }); };
          if (Number(req.headers['content-length']) > LOGO_MAX) return tooBig();
          try { buf = await readBody(req, LOGO_MAX); } catch { return tooBig(); }
          const type = sniff(buf);
          if (!type) return json(res, 400, { error: 'The logo must be a PNG, WebP or JPEG picture' });
          for (const f of readdirSync(dir)) if (/^logo\./.test(f)) unlinkSync(join(dir, f));
          writeFileSync(join(dir, `logo.${LOGO_TYPES[type]}`), buf);
          return json(res, 200, { ok: true });
        }
        if (m === 'DELETE') { for (const f of readdirSync(dir)) if (/^logo\./.test(f)) unlinkSync(join(dir, f)); return json(res, 200, { ok: true }); }
      }
      if (rest === 'render' && m === 'POST') {
        const b = await readJson(req, 256 * 1024);
        const body = cleanInvoiceBody(b.body);
        const date = validDate(b.date) ? b.date : today();
        return json(res, 200, { html: renderDocument({ number: String(b.number || '').slice(0, 40), client: String(b.client || '').slice(0, 200), date, body }, { logo: logo() }) });
      }
      const id = rest.match(/^(\d{1,9})(?:\/(duplicate|status|restore|send))?$/);
      if (id) {
        const n = Number(id[1]), sub = id[2];
        if (!sub && m === 'GET') { const d = store.get(n); return d ? json(res, 200, d) : json(res, 404, { error: 'not found' }); }
        if (!sub && m === 'PUT') { const b = await readJson(req, 256 * 1024); const d = store.update(n, b); return d ? json(res, 200, d) : json(res, 404, { error: 'not found' }); }
        if (!sub && m === 'DELETE') return store.remove(n) ? json(res, 200, { ok: true }) : json(res, 404, { error: 'not found' });
        if (sub === 'duplicate' && m === 'POST') { const src = store.get(n); return src ? json(res, 201, store.create(src.kind, today(), src)) : json(res, 404, { error: 'not found' }); }
        if (sub === 'status' && m === 'POST') { const d = store.setStatus(n, (await readJson(req)).status); return d ? json(res, 200, d) : json(res, 404, { error: 'not found' }); }
        if (sub === 'send' && m === 'POST') {
          /* like a mailing, this needs the browser sign-in: a leaked API token must not be able to email your clients */
          if (!sessionOnly(req)) return json(res, 403, { error: 'Sign in to the admin page to email an invoice' });
          if (!mailReady()) return json(res, 503, { error: 'Email is not set up on this server' });
          const doc = store.get(n);
          if (!doc) return json(res, 404, { error: 'not found' });
          if (!doc.body.email) return json(res, 400, { error: 'Add the client\u2019s email address first' });
          const mark = logo();
          const out = renderInvoiceEmail(doc, { logo: !!mark });
          const r = await sendMail({ to: doc.body.email, subject: out.subject, html: out.html, text: out.text,
            attachments: mark ? [{ filename: `logo.${LOGO_TYPES[mark.type]}`, content: mark.data.toString('base64'), content_id: 'logo', content_type: mark.type }] : undefined });
          if (!r.ok) return json(res, 502, { error: `The email service refused it (${r.status})` });
          return json(res, 200, { ok: true, to: doc.body.email, doc: doc.status === 'paid' ? doc : store.setStatus(n, 'sent') });
        }
        if (sub === 'restore' && m === 'POST') { const d = store.restore(n); return d ? json(res, 200, d) : json(res, 404, { error: 'not found' }); }
      }
    } catch (e) {
      if (e instanceof StaleError) return json(res, 409, { error: 'stale' });
      if (e instanceof NumberTaken) return json(res, 409, { error: 'number_taken' });
      if (e instanceof LockedError) return json(res, 423, { error: 'locked' });
      if (e instanceof InputError || e instanceof SyntaxError) return json(res, 400, { error: e.message });
      throw e;
    }
    return json(res, 404, { error: 'not found' });
  }

  /* /admin/documents/<id>/print — outside /api/admin, so it checks the sign-in itself */
  function printPage(req, res, path) {
    if (!adminOk(req)) { res.writeHead(302, { location: '/admin' }); return res.end(); }
    const m = path.match(/^\/admin\/documents\/(\d{1,9})\/print\/?$/);
    const doc = m && store.get(Number(m[1]));
    if (!doc) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    const nonce = randomBytes(16).toString('base64');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
      'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'nonce-${nonce}'` });
    res.end(renderDocument(doc, { logo: logo(), nonce }));
  }

  /* the logo file is not in the database, so it needs its own copy in the backup folder */
  function backup(backupDir) {
    const f = logoFile();
    if (!f || !backupDir) return null;
    mkdirSync(join(backupDir, 'documents'), { recursive: true });
    writeFileSync(join(backupDir, 'documents', f), readFileSync(join(dir, f)));
    return { logo: true };
  }
  return { admin, printPage, backup, store };
}
