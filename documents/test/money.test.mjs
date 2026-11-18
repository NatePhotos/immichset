import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, fmt, totals, nextNumber, longDate, validDate } from '../money.mjs';

test('amounts parse to cents', () => {
  assert.equal(parseMoney('1,750'), 175000);
  assert.equal(parseMoney('$1750.5'), 175050);
  assert.equal(parseMoney(''), null);
  assert.equal(parseMoney('abc'), null);
  assert.equal(parseMoney('-5'), null);
  assert.equal(parseMoney('1.234'), null);
});
test('amounts print the way the invoices read', () => {
  assert.equal(fmt(175000), '$1750');
  assert.equal(fmt(175050), '$1750.50');
  assert.equal(fmt(5), '$0.05');
});
test('totals add up and round the tax', () => {
  assert.deepEqual(totals([{ cents: 10000 }, { cents: 5050 }], 0), { subtotal: 15050, tax: 0, total: 15050 });
  assert.deepEqual(totals([{ cents: 10001 }], 825), { subtotal: 10001, tax: 825, total: 10826 });
});
test('the next number keeps its prefix and padding', () => {
  assert.equal(nextNumber(['004', '003'], '001'), '005');
  assert.equal(nextNumber(['0042'], '1'), '0043');
  assert.equal(nextNumber(['NP-2026-007'], '1'), 'NP-2026-008');
  assert.equal(nextNumber([], '005'), '005');
  assert.equal(nextNumber(['9'], '1'), '10');
});
test('dates are written in words without a time zone shifting the day', () => {
  assert.equal(longDate('2026-11-03'), 'November 3, 2026');
  assert.equal(longDate('nope'), '');
  assert.ok(validDate('2026-02-28')); assert.ok(!validDate('2026-02-30'));
});
