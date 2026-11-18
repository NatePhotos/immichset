import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDocument } from '../render.mjs';

const doc = { number: '005', client: 'Tzvi Simchon', date: '2026-11-03',
  body: { items: [{ desc: 'Event Photography Deposit', cents: 175000 }], taxBp: 0, notes: 'Thank you!', payment: 'NatePhotos\nZelle to: 1', contact: 'Nate Orgel\n555' } };

test('the invoice carries every part of the layout', () => {
  const h = renderDocument(doc);
  for (const s of ['INVOICE TO:', 'Tzvi Simchon', 'Invoice No.', 'November 3, 2026', 'Event Photography Deposit', '$1750', 'Tax (0%)', 'Payment information', 'Nate Orgel', 'size:letter', '#f5f5ef', 'print-color-adjust'])
    assert.ok(h.includes(s), s);
  assert.equal((h.match(/<tr>/g) || []).length, 4);          /* header + one item + two spare rows */
});
test('everything typed is escaped', () => {
  const h = renderDocument({ ...doc, client: '<script>alert(1)</script>', body: { ...doc.body, notes: '<img onerror=x>' } });
  assert.ok(!h.includes('<script>alert'));
  assert.ok(!h.includes('<img onerror'));
});
test('the page needs nothing from outside and only prints when asked to', () => {
  const h = renderDocument(doc);
  assert.ok(!/(src|href)="https?:/.test(h) && !/url\((?!data:)/.test(h));
  assert.ok(!h.includes('<script'));
  assert.ok(renderDocument(doc, { nonce: 'N' }).includes('nonce="N"'));
});
test('the logo is embedded', () => {
  assert.ok(renderDocument(doc, { logo: { type: 'image/png', data: Buffer.from('x') } }).includes('data:image/png;base64,'));
});

test('the design settings change the page and are kept within range', () => {
  const h = renderDocument({ ...doc, body: { ...doc.body, style: { title: 'Receipt', logoWidth: 99, bg: '#ffffff', ink: 'red', rows: 6, logoShow: false } } },
    { logo: { type: 'image/png', data: Buffer.from('x') } });
  assert.ok(h.includes('<h1>Receipt</h1>'));
  assert.ok(h.includes('#ffffff'));
  assert.ok(!h.includes('data:image/png'));                  /* logo switched off */
  assert.ok(!h.includes('red'));                              /* not a hex colour, so ignored */
  assert.equal((h.match(/<tr>/g) || []).length, 7);           /* header + 6 rows */
  assert.ok(renderDocument({ ...doc, body: { ...doc.body, style: { logoWidth: 99 } } }, { logo: { type: 'image/png', data: Buffer.from('x') } }).includes('width:8in'));
});
