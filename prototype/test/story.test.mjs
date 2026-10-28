import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tokens } from '../src/tokens.js';
import { pick } from '../src/html.js';
import { monotone } from '../src/interp.js';
import { planRun, rowGeometry, isPortrait } from '../src/run.js';
import { renderPage } from '../src/pages.js';

const site = JSON.parse(readFileSync(new URL('../content/site.json', import.meta.url), 'utf8'));
const __cfg = new URL('../content/photos.config.json', import.meta.url);
const config = JSON.parse(readFileSync((await import('node:fs')).existsSync(__cfg) ? __cfg : new URL('../content/photos.config.example.json', import.meta.url), 'utf8'));
const TYPES = ['hero', 'zgrid', 'wide', 'chapter', 'bio', 'how', 'zoom', 'pair', 'end'];
const specKey = (s) => (typeof s === 'string' ? s.split(':')[0] : s.from);

test('every category has a story page with valid chapters', () => {
  const keys = site.categories.map((c) => c.key);
  assert.deepEqual(site.pages.filter((p) => keys.includes(p.key)).map((p) => p.key).sort(), [...keys].sort());
  assert.ok(site.pages.some((p) => p.key === 'about'));
  for (const p of site.pages) {
    if (p.key !== 'about') assert.ok(keys.includes(p.next), `${p.key}: next`);
    const ids = new Set();
    assert.equal(p.chapters[0].type, 'hero');
    assert.equal(p.chapters.at(-1).type, 'end');
    for (const ch of p.chapters) {
      assert.ok(TYPES.includes(ch.type), ch.type);
      assert.ok(ch.id && ch.name && !ids.has(ch.id), `${p.key}/${ch.id}`);
      ids.add(ch.id);
      const specs = [ch.props, ch.photos, ch.photo, ch.around, ...(ch.type === 'pair' ? ch.items : []).map((i) => i.photo)].filter(Boolean);
      for (const s of specs) assert.ok(config.categories[specKey(s)], `${p.key}/${ch.id}: unknown category`);
      if (ch.type === 'pair') assert.equal(ch.items.length, 2);
      if (ch.type === 'chapter') assert.ok(ch.name && ch.text && ch.photos, `${p.key}/${ch.id}: every chapter needs an intro`);
      if (ch.type === 'wide') assert.ok(ch.photo);
      if (ch.type === 'zoom') assert.ok(ch.photo);
    }
  }
  assert.ok(site.pages.find((p) => p.key === 'portraits').chapters.length >= 6);
});

test('zoom grid keyframes: every tile has one value per progress step', () => {
  const z = tokens.zgrid;
  const n = z.p.length;
  assert.equal(z.p[0], 0);
  assert.deepEqual(z.p, [...z.p].sort((a, b) => a - b));
  assert.equal(z.s.length, n);
  for (const k of ['L', 'M', 'R']) assert.equal(z.x[k].length, n);
  for (const group of [z.side, z.mid]) {
    assert.equal(group.length, 4);
    for (const t of group) assert.equal(t.length, n);
  }
  assert.ok(z.side.every((t) => t[0] < 0), 'every side tile starts above the screen');
  assert.ok(z.mid[0][0] > 90, 'first middle tile starts at the bottom edge');
  assert.ok(z.pin > z['pin-phone']);
});

test('monotone interpolation passes through keyframes without overshoot', () => {
  const f = monotone([0, 0.2, 0.5, 1], [0, 10, 12, 40]);
  for (const [x, y] of [[0, 0], [0.2, 10], [0.5, 12], [1, 40]]) assert.ok(Math.abs(f(x) - y) < 1e-9);
  for (let x = 0; x <= 1; x += 0.01) assert.ok(f(x) >= -1e-9 && f(x) <= 40 + 1e-9);
  assert.ok(f(0.35) > 10 && f(0.35) < 12);
});

test('zoom grid renders 12 tiles and the paragraph in the gap between middle tiles 2 and 3', () => {
  const c = JSON.parse(JSON.stringify(site));
  c.photos = { portraits: Array.from({ length: 14 }, (_, i) => ({ src: `/p/${i}.jpg`, w: 3, h: 2, sm: { src: `/p/${i}-sm.jpg`, w: 1, h: 1 } })) };
  const html = renderPage('portraits', c, tokens);
  const grid = html.slice(html.indexOf('id="ch-grid"'), html.indexOf('id="ch-wide"'));
  assert.equal((grid.match(/class="zg-tile"/g) || []).length, 12);
  assert.equal((grid.match(/class="zg-gap"/g) || []).length, 1);
  assert.match(grid, /<li class="zg-gap"><div class="zg-over">[\s\S]*story-italic[\s\S]*class="w"/);
  assert.match(grid, /data-lg="\/p\/\d+\.jpg"/);
  assert.match(grid, /src="\/p\/\d+-sm\.jpg"/);
});

test('every page has chapter intros, and chapters have their own photo ranges', () => {
  for (const p of site.pages) {
    const chs = p.chapters.filter((c) => c.type === 'chapter');
    assert.ok(chs.length >= (p.key === 'about' ? 1 : 3), p.key);
    assert.equal(new Set(chs.map((c) => c.photos.start)).size, chs.length, `${p.key}: chapters share a photo start`);
  }
  assert.ok(site.pages.find((p) => p.key === 'portraits').chapters.filter((c) => c.type === 'chapter').length >= 4);
});

const mk = (n, portrait) => Array.from({ length: n }, (_, i) => ({ src: `/${portrait ? 'p' : 'l'}${i}.jpg`, w: portrait ? 2 : 3, h: portrait ? 3 : 2 }));

test('run layouts: portrait frames get portraits, landscape frames get landscapes', () => {
  const pool = [...mk(8, true), ...mk(8, false)];
  for (let offset = 0; offset < 8; offset++) {
    for (const r of planRun(pool, { rows: 8, offset })) {
      r.items.forEach((p, i) => {
        const kind = tokens.runs.layouts[r.layout][i].kind;
        assert.equal(isPortrait(p), kind === 'p', `${r.layout} frame ${i}`);
      });
    }
  }
});

test('run layouts never repeat twice in a row, for any chapter offset and row count up to 12', () => {
  for (let offset = 0; offset < 10; offset++) {
    for (const rows of [5, 6, 7, 9, 12]) {
      const names = planRun(mk(6, true), { rows, offset }).map((r) => r.layout);
      names.forEach((n, i) => i && assert.notEqual(n, names[i - 1], `offset ${offset} rows ${rows}`));
    }
  }
});

test('run falls back and reuses photos when the album is small or one-sided', () => {
  const rows = planRun(mk(3, false), { rows: 6 });
  assert.equal(rows.length, 6);
  assert.ok(rows.every((r) => r.items.every(Boolean)));
  assert.deepEqual(planRun([], { rows: 4 }), []);
  assert.deepEqual(planRun(mk(4, true), { layouts: ['triple', 'wide'] }).map((r) => r.layout), ['triple', 'wide']);
  assert.deepEqual(planRun(mk(5, true), { rows: 4, offset: 2 }), planRun(mk(5, true), { rows: 4, offset: 2 }));
});

test('row geometry follows the reference sizes', () => {
  const g = rowGeometry('pair-tall');
  assert.equal(g.frames.length, 2);
  assert.ok(Math.abs(g.frames[0].w - (685 / 1440) * 100) < 1e-6);
  assert.ok(g.frames[1].t > 0 && g.frames[0].t === 0, 'right frame sits lower');
  const t = rowGeometry('triple');
  assert.ok(t.frames[1].t === 0 && t.frames[0].t > 0, 'middle frame sits higher');
  for (const name of Object.keys(tokens.runs.layouts)) assert.ok(rowGeometry(name).aspect > 1, name);
});

test('chapter pages render intros and runs with the right image copies', () => {
  const c = JSON.parse(JSON.stringify(site));
  c.photos = { portraits: Array.from({ length: 14 }, (_, i) => ({ src: `/p/${i}.jpg`, w: i % 2 ? 2400 : 1600, h: i % 2 ? 1600 : 2400, sm: { src: `/p/${i}-sm.jpg`, w: 720, h: 480 } })) };
  const html = renderPage('portraits', c, tokens);
  assert.match(html, /<h2 class="label chapter-title">The Light<\/h2>/);
  assert.ok((html.match(/class="row row-/g) || []).length >= 20);
  assert.match(html, /data-nav="0"/);
  const wideRow = html.slice(html.indexOf('row-wide'), html.indexOf('row-wide') + 600);
  assert.ok(!/-sm\.jpg/.test(wideRow.split('</figure>')[0].replace(/srcset="[^"]*"/, '')), 'wide frame uses the large copy');
});

test('pick reuses photos when a category has fewer than asked for', () => {
  const c = { photos: { infants: [{ src: 'a' }, { src: 'b' }, { src: 'c' }] } };
  assert.deepEqual(pick(c, { from: 'infants', count: 5 }).map((p) => p.src), ['a', 'b', 'c', 'a', 'b']);
  assert.equal(pick(c, 'infants:4')[0].src, 'b');
  assert.deepEqual(pick({ photos: {} }, 'infants:1'), []);
});

test('story renderers escape content', () => {
  const X = '<script>alert(1)</script>';
  const c = JSON.parse(JSON.stringify(site));
  c.photos = { portraits: [{ src: '/p/1.jpg', w: 2, h: 3 }] };
  for (const ch of c.pages[0].chapters) {
    for (const k of ['name', 'title', 'label', 'caption', 'text', 'cue']) if (ch[k]) ch[k] = X;
    (ch.items || []).forEach((i) => (i.caption = X));
  }
  c.pages[0].title = X;
  c.pages[0].next = 'events';
  c.categories[1].label = X;
  const html = renderPage('portraits', c, tokens);
  assert.ok(!html.includes('<script'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('story page is complete without JS: hero image eager, later chapters lazy', () => {
  const c = JSON.parse(JSON.stringify(site));
  c.photos = { portraits: Array.from({ length: 14 }, (_, i) => ({ src: `/p/${i}.jpg`, w: 3, h: 2 })) };
  const html = renderPage('portraits', c, tokens);
  assert.match(html, /class="ch ch-hero is-photo"/);
  assert.match(html, /<header class="site-header" data-tone="dark">/);
  assert.match(html, /fetchpriority="high"/);
  assert.equal((html.match(/fetchpriority="high"/g) || []).length, 1);
  assert.match(html, /id="ch-grid"/);
  assert.match(html, /loading="lazy"/);
  assert.match(html, /aria-controls="ch-sheet"/);
  assert.match(html, /href="\/events\/"/);
});
