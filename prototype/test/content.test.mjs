import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { url } from '../src/html.js';

const read = (f) => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const site = read('content/site.json');
const config = read(existsSync(new URL('../content/photos.config.json', import.meta.url)) ? 'content/photos.config.json' : 'content/photos.config.example.json');
const isStr = (s) => typeof s === 'string' && s.trim().length > 0;
const link = (l) => isStr(l.label) && isStr(l.href) && url(l.href) !== '#' ;

test('site.json has the required shape', () => {
  assert.ok(isStr(site.name) && isStr(site.ariaLabel) && isStr(site.logo));
  assert.ok(site.header.links.every(link) && link(site.header.cta) && isStr(site.header.menuLabel));
  assert.ok(site.menu.secondary.every(link) && ((!site.menu.signIn.label && !site.menu.signIn.href) || link(site.menu.signIn))); // sign-in can be left empty
  assert.ok(site.footer.links.every(link) && isStr(site.footer.left));
  assert.ok(site.categories.length >= 1);
});

test('every category is complete, unique and has an album', () => {
  const keys = new Set();
  for (const c of site.categories) {
    assert.ok(isStr(c.key) && isStr(c.label) && isStr(c.tagline) && link({ label: c.label, href: c.href }), c.key);
    assert.ok(!keys.has(c.key), 'duplicate ' + c.key);
    keys.add(c.key);
    assert.ok(config.categories[c.key]?.album, 'no album for ' + c.key);
    if (c.video) assert.ok(/\.(mp4|webm)$/i.test(c.video));
    if (c.sub) assert.ok(link(c.sub));
  }
  assert.ok(keys.has(site.home.defaultCategory));
  for (const p of site.home.intro.photos) assert.ok(keys.has(p.category));
});

test('family albums are never used', () => {
  const text = JSON.stringify(config).toLowerCase();
  assert.ok(!/family|nichtberger/.test(text));
});
