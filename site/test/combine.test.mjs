import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combine, combinedHeaders, combinedRedirects } from '../combine.mjs';
import { HEADERS } from '../build.mjs';

const newSite = () => new Map([['index.html', 'new home'], ['404.html', 'new 404'], ['about/index.html', 'new about'],
  ['events/index.html', 'e'], ['assets/a-1.js', 'js'], ['logo.webp', 'w']]);
const oldSite = () => new Map([['index.html', 'old home'], ['404.html', 'old 404'], ['about/index.html', 'old about'],
  ['weddings/index.html', 'w'], ['img/x.jpg', 'jpg'], ['_headers', HEADERS]]);

test('the new site sits at the root and the old one under site/', () => {
  const out = combine({ oldFiles: oldSite(), oldPages: ['/', '/about/', '/weddings/'], newFiles: newSite() });
  assert.equal(out.get('index.html').toString(), 'new home');
  assert.equal(out.get('about/index.html').toString(), 'new about');
  assert.equal(out.get('site/index.html').toString(), 'old home');
  assert.equal(out.get('site/weddings/index.html').toString(), 'w');
  assert.equal(out.get('site/img/x.jpg').toString(), 'jpg');
  assert.equal(out.get('404.html').toString(), 'new 404');
});

test('old pages the new site lacks go to the home page; shared ones stay', () => {
  const r = combinedRedirects(['/', '/about/', '/weddings/'], ['/', '/about', '/events']);
  assert.match(r, /^\/weddings \/ 301$/m);
  assert.match(r, /^\/weddings\/ \/ 301$/m);
  assert.doesNotMatch(r, /^\/about\b/m);
  assert.match(r, /^\/img\/\* \/site\/img\/:splat 301$/m);
});

test('headers: old rules move under /site/, the logo security rule survives, /site/ is hidden from search', () => {
  const h = combinedHeaders(HEADERS);
  assert.match(h, /^\/site\/img\/\*$/m);
  assert.match(h, /^\/site\/logo\.svg$/m);
  assert.match(h, /Content-Security-Policy: default-src 'none'/);
  assert.match(h, /^\/site\/\*\n  X-Robots-Tag: noindex, nofollow$/m);
  assert.match(h, /^\/assets\/\*\n  Cache-Control: public, max-age=31536000, immutable$/m);
});

test('headers and redirects come only from the combine step', () => {
  const nf = newSite(); nf.set('_headers', '/x\n  A: b\n'); nf.set('_redirects', '/a /b 301\n');
  const out = combine({ oldFiles: oldSite(), oldPages: ['/weddings/'], newFiles: nf });
  assert.doesNotMatch(out.get('_headers').toString(), /A: b/);
  assert.doesNotMatch(out.get('_redirects').toString(), /\/a \/b/);
});

test('a folder without index.html or 404.html is refused, so a publish cannot wipe the root', () => {
  assert.throws(() => combine({ oldFiles: oldSite(), newFiles: new Map() }), /index\.html/);
  assert.throws(() => combine({ oldFiles: oldSite(), newFiles: new Map([['index.html', 'x']]) }), /404\.html/);
});

test('a redirect that would hide a real file is refused', () => {
  const nf = newSite(); nf.set('weddings/index.html', 'new');
  nf.set('weddings.html', 'x');
  const out = combine({ oldFiles: oldSite(), oldPages: ['/weddings/'], newFiles: nf });
  assert.doesNotMatch(out.get('_redirects').toString(), /^\/weddings \//m);
});
