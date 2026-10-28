import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolveReduced } from '../src/motion.js';
import { cubicBezier } from '../src/bezier.js';

const root = new URL('../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const pages = ['index.html', ...['portraits', 'events', 'travel', 'infants', 'about', 'pricing', 'inquire'].map((p) => `${p}/index.html`)];

test('no page loads Google Fonts', () => {
  for (const f of pages) assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(read(f)), f);
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(read('src/style.css')));
});

test('@font-face rules exist, use swap, and point at files that are present', () => {
  const css = read('src/style.css');
  const faces = [...css.matchAll(/@font-face\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(faces.length >= 3);
  for (const f of faces) {
    assert.match(f, /font-display:swap/);
    const file = /url\(\/fonts\/([^)]+)\)/.exec(f)[1];
    assert.ok(existsSync(new URL('public/fonts/' + file, root)), file);
    assert.ok(statSync(new URL('public/fonts/' + file, root)).size > 5000, file);
  }
  for (const fam of ['Italiana', 'Hanken Grotesk', 'Cormorant Garamond']) assert.ok(css.includes(`font-family:'${fam}'`), fam);
});

test('NOTICE credits every bundled font family', () => {
  const n = read('NOTICE');
  for (const fam of ['Italiana', 'Hanken Grotesk', 'Cormorant Garamond', 'SIL Open Font License']) assert.ok(n.includes(fam), fam);
  assert.equal(readdirSync(new URL('public/fonts/', root)).length, 3);
});

test('?motion= overrides the OS reduced-motion setting', () => {
  assert.equal(resolveReduced('?motion=reduce', false), true);
  assert.equal(resolveReduced('?motion=full', true), false);
  assert.equal(resolveReduced('', true), true);
  assert.equal(resolveReduced('', false), false);
  assert.equal(resolveReduced('?motion=bogus', true), true);
  assert.equal(resolveReduced(undefined, false), false);
});

test('cubic-bezier easing matches the CSS curve at its ends and is monotone for the house easings', () => {
  const out = cubicBezier(0.16, 1, 0.3, 1);
  assert.equal(out(0), 0);
  assert.equal(out(1), 1);
  assert.ok(out(0.1) > 0.3, 'fast start');
  let prev = 0;
  for (let x = 0; x <= 1; x += 0.02) { const y = out(x); assert.ok(y >= prev - 1e-9); prev = y; }
  assert.ok(Math.abs(cubicBezier(0.25, 0.25, 0.75, 0.75)(0.4) - 0.4) < 1e-4, 'linear curve');
});
