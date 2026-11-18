/* Documents (invoices now, contracts later) in the gallery app's own database, so the nightly backup covers them.
   `kind` picks the rules; the table, list and status handling are the same for every kind. */
import { parseMoney, totals, nextNumber, validDate } from './money.mjs';

export class StaleError extends Error { constructor() { super('stale'); } }
export class InputError extends Error {}
export class NumberTaken extends Error { constructor() { super('number_taken'); } }
export class LockedError extends Error { constructor() { super('locked'); } }

export const KINDS = {
  invoice: { statuses: ['draft', 'sent', 'paid', 'void'] },
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, number TEXT NOT NULL DEFAULT '',
  client_name TEXT NOT NULL DEFAULT '', doc_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft', body TEXT NOT NULL, total_cents INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  sent_at INTEGER, paid_at INTEGER, locked_at INTEGER, deleted_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS ux_documents_number ON documents(kind, number) WHERE deleted_at IS NULL AND number <> '';
CREATE TABLE IF NOT EXISTS document_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

/* how an invoice looks: every value can be changed per invoice, and the owner's defaults seed new ones.
   Sizes are inches (title: pixels on the 8.5in page); each has a range so no value can break the page. */
export const STYLE_RANGES = { logoWidth: [0.5, 8], logoX: [-2, 4], logoY: [-1, 3], topHeight: [0.8, 4], titleSize: [20, 120], rows: [1, 15] };
export const DEFAULT_STYLE = { logoShow: true, logoWidth: 5, logoX: -0.85, logoY: 0.05, topHeight: 1.75,
  title: 'INVOICE', titleSize: 62, bg: '#f5f5ef', ink: '#000000', rows: 3 };
export function cleanStyle(v = {}) {
  const out = { ...DEFAULT_STYLE };
  for (const [k, [lo, hi]] of Object.entries(STYLE_RANGES)) {
    const n = Number(v?.[k]);
    if (v?.[k] !== undefined && v?.[k] !== '' && Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, Math.round(n * 100) / 100));
  }
  if (typeof v?.logoShow === 'boolean') out.logoShow = v.logoShow;
  if (typeof v?.title === 'string') out.title = v.title.replace(/[\r\n]+/g, ' ').trim().slice(0, 30);
  for (const k of ['bg', 'ink']) if (/^#[0-9a-f]{6}$/i.test(v?.[k] || '')) out[k] = v[k].toLowerCase();
  out.rows = Math.round(out.rows);
  return out;
}

/* what a new invoice starts from until the owner saves their own defaults */
export const INVOICE_DEFAULTS = { firstNumber: '001', taxBp: 0, notes: 'Thank you!', payment: '', contact: '', style: DEFAULT_STYLE };

const text = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').slice(0, max);
const line = (v, max) => text(v, max).replace(/\n/g, ' ').trim();

export function cleanInvoiceBody(b = {}) {
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 50).map(i => {
    const cents = Number.isInteger(i?.cents) ? i.cents : (String(i?.amount ?? '').trim() === '' ? 0 : parseMoney(i.amount));
    if (cents == null || cents < 0 || cents > 1e9) throw new InputError('bad amount');
    return { desc: line(i?.desc, 500), cents };
  });
  const taxBp = Number.isInteger(b.taxBp) ? b.taxBp : Math.round(Number(b.taxBp || 0));
  if (!(taxBp >= 0 && taxBp <= 3000)) throw new InputError('bad tax');
  const email = line(b.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError('bad email');
  return { items, taxBp, email, style: cleanStyle(b.style), notes: text(b.notes, 1000), payment: text(b.payment, 1000), contact: text(b.contact, 1000) };
}

export function createDocumentStore(db) {
  db.exec(SCHEMA);
  const now = () => Date.now();
  const row = r => r && ({ id: r.id, kind: r.kind, number: r.number, client: r.client_name, date: r.doc_date, status: r.status,
    body: JSON.parse(r.body), total: r.total_cents, rev: r.rev, createdAt: r.created_at, updatedAt: r.updated_at,
    sentAt: r.sent_at, paidAt: r.paid_at, locked: !!r.locked_at });

  function settings(kind) {
    const r = db.prepare('SELECT value FROM document_settings WHERE key = ?').get(`${kind}.defaults`);
    let saved = {}; try { saved = r ? JSON.parse(r.value) : {}; } catch {}
    return { ...INVOICE_DEFAULTS, ...saved, style: cleanStyle(saved.style) };
  }
  function saveSettings(kind, v = {}) {
    const clean = { firstNumber: line(v.firstNumber, 40) || INVOICE_DEFAULTS.firstNumber,
      taxBp: Number.isInteger(v.taxBp) && v.taxBp >= 0 && v.taxBp <= 3000 ? v.taxBp : 0,
      notes: text(v.notes, 1000), payment: text(v.payment, 1000), contact: text(v.contact, 1000), style: cleanStyle(v.style) };
    db.prepare('INSERT INTO document_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(`${kind}.defaults`, JSON.stringify(clean));
    return settings(kind);
  }

  const list = (kind, { status, q } = {}) => {
    let rows = db.prepare('SELECT * FROM documents WHERE kind = ? AND deleted_at IS NULL ORDER BY doc_date DESC, id DESC').all(kind).map(row);
    if (status) rows = rows.filter(r => r.status === status);
    if (q) { const n = String(q).toLowerCase(); rows = rows.filter(r => `${r.client} ${r.number}`.toLowerCase().includes(n)); }
    return rows.map(({ body, ...rest }) => rest);
  };
  const get = (id, { deleted = false } = {}) => {
    const r = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
    return r && (deleted || !r.deleted_at) ? row(r) : null;
  };
  const suggestNumber = kind => nextNumber(
    db.prepare('SELECT number FROM documents WHERE kind = ? AND deleted_at IS NULL').all(kind).map(r => r.number), settings(kind).firstNumber);

  function create(kind, date, from) {
    if (!KINDS[kind]) throw new InputError('unknown kind');
    const s = settings(kind);
    const body = from ? from.body : cleanInvoiceBody({ taxBp: s.taxBp, style: s.style, notes: s.notes, payment: s.payment, contact: s.contact, items: [] });
    const t = now();
    const r = db.prepare(`INSERT INTO documents (kind, number, client_name, doc_date, body, total_cents, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(kind, suggestNumber(kind), from ? from.client : '', date, JSON.stringify(body),
      from ? totals(body.items, body.taxBp).total : 0, t, t);
    return get(Number(r.lastInsertRowid));
  }

  function update(id, { number, client, date, body, rev }) {
    const cur = get(id);
    if (!cur) return null;
    if (cur.locked) throw new LockedError();
    if (rev !== cur.rev) throw new StaleError();
    const nb = cleanInvoiceBody(body);
    const d = date ?? cur.date;
    if (!validDate(d)) throw new InputError('bad date');
    const num = line(number ?? cur.number, 40);
    try {
      db.prepare('UPDATE documents SET number = ?, client_name = ?, doc_date = ?, body = ?, total_cents = ?, rev = rev + 1, updated_at = ? WHERE id = ?')
        .run(num, line(client ?? cur.client, 200), d, JSON.stringify(nb), totals(nb.items, nb.taxBp).total, now(), id);
    } catch (e) { if (/UNIQUE/.test(e.message)) throw new NumberTaken(); throw e; }
    return get(id);
  }

  function setStatus(id, status) {
    const cur = get(id);
    if (!cur) return null;
    if (!KINDS[cur.kind].statuses.includes(status)) throw new InputError('bad status');
    const t = now();
    db.prepare('UPDATE documents SET status = ?, sent_at = CASE WHEN ? = \'sent\' THEN COALESCE(sent_at, ?) ELSE sent_at END, paid_at = CASE WHEN ? = \'paid\' THEN ? ELSE NULL END, rev = rev + 1, updated_at = ? WHERE id = ?')
      .run(status, status, t, status, t, t, id);
    return get(id);
  }
  const remove = id => db.prepare('UPDATE documents SET deleted_at = ?, rev = rev + 1 WHERE id = ? AND deleted_at IS NULL').run(now(), id).changes > 0;
  function restore(id) {
    const cur = get(id, { deleted: true });
    if (!cur) return null;
    const clash = cur.number && db.prepare('SELECT 1 FROM documents WHERE kind = ? AND number = ? AND deleted_at IS NULL AND id <> ?').get(cur.kind, cur.number, id);
    db.prepare('UPDATE documents SET deleted_at = NULL, number = ?, rev = rev + 1 WHERE id = ?').run(clash ? suggestNumber(cur.kind) : cur.number, id);
    return get(id);
  }
  return { settings, saveSettings, list, get, create, update, setStatus, remove, restore, suggestNumber };
}
