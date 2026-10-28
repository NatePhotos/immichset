import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRun, planHand } from '../src/run.js';
import { pick } from '../src/html.js';
import { movePhotoRefs, moveMap, shiftPhotoRefs } from '../src/categories.js';
import { movePhoto } from '../scripts/dev-settings.mjs';
import { validateSite } from '../src/validate.js';

const L = (n) => ({ src: `l${n}`, w: 3, h: 2 });
const P = (n) => ({ src: `p${n}`, w: 2, h: 3 });
const all = [L(0), P(1), L(2), P(3), P(4), L(5)];

test('rows arranged by hand use the chosen photos and fill empty frames automatically', () => {
  const rows = planRun(all, { hand: [{ layout: 'triple', photos: [4, null, 1] }, { layout: 'wide', photos: [] }], all });
  assert.deepEqual(rows.map((r) => r.layout), ['triple', 'wide']);
  assert.equal(rows[0].items[0], all[4]);
  assert.equal(rows[0].items[2], all[1]);
  assert.equal(rows[0].items[1], all[3], 'empty portrait frame gets an unused portrait');
  assert.ok(!isNaN(rows[1].items.length) && rows[1].items[0] && rows[1].items[0].w > rows[1].items[0].h, 'wide frame gets a landscape');
  assert.equal(planHand(all, [{ layout: 'nope', photos: [0] }], all)[0].layout, 'pair-tall', 'unknown layout falls back');
});

test('a hand-picked order comes first and the rest of the range fills in', () => {
  const c = { photos: { k: all } };
  assert.deepEqual(pick(c, { from: 'k', start: 0, count: 4, list: [5, null, 2] }).map((p) => p.src), ['l5', 'l0', 'l2', 'p1']);
  assert.deepEqual(pick(c, { from: 'k', start: 0, count: 3 }).map((p) => p.src), ['l0', 'p1', 'l2']);
});

test('moving a photo keeps every pick on it', () => {
  const m = moveMap(1, 4);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(m), [0, 4, 1, 2, 3, 5]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(moveMap(4, 1)), [0, 2, 3, 4, 1, 5]);
  const site = {
    categories: [{ key: 'k', photo: 1, pool: [4, 1] }],
    pages: [{ chapters: [{ photo: 'k:4' }, { type: 'chapter', photos: { from: 'k', start: 2, count: 3, list: [1, null] }, plan: [{ layout: 'triple', photos: [1, 2, null] }] }] }],
  };
  movePhotoRefs(site, 'k', 1, 4);
  assert.equal(site.categories[0].photo, 4);
  assert.deepEqual(site.categories[0].pool, [3, 4]);
  assert.equal(site.pages[0].chapters[0].photo, 'k:3');
  const ch = site.pages[0].chapters[1];
  assert.equal(ch.photos.start, 2, 'automatic ranges keep their place');
  assert.deepEqual(ch.photos.list, [4, null]);
  assert.deepEqual(ch.plan[0].photos, [4, 1, null]);
  const photos = { k: ['a', 'b', 'c'] };
  assert.ok(movePhoto(photos, 'k', 0, 2));
  assert.deepEqual(photos.k, ['b', 'c', 'a']);
  assert.ok(!movePhoto(photos, 'k', 0, 3));
});

test('removing a photo empties its hand-placed frames and shifts the rest', () => {
  const site = { categories: [], pages: [{ chapters: [{ type: 'chapter', photos: { from: 'k', start: 0, list: [2, 3] }, plan: [{ layout: 'triple', photos: [2, 3, 1] }] }] }] };
  shiftPhotoRefs(site, 'k', 2, 5);
  const ch = site.pages[0].chapters[0];
  assert.deepEqual(ch.plan[0].photos, [null, 2, 1]);
  assert.deepEqual(ch.photos.list, [null, 2]);
});

test('hand-arranged rows and tile orders are validated', () => {
  const site = (ch) => ({ pages: [{ key: 'x', chapters: [ch] }] });
  const errs = (ch) => Object.keys(validateSite(site(ch), null)).filter((k) => /plan|list/.test(k));
  assert.deepEqual(errs({ type: 'chapter', photos: { from: 'k', list: [1, null] }, plan: [{ layout: 'wide', photos: [3] }] }), []);
  assert.deepEqual(errs({ type: 'chapter', plan: [{ layout: 'nope', photos: [] }] }), ['pages.0.chapters.0.plan']);
  assert.deepEqual(errs({ type: 'chapter', plan: [{ layout: 'wide', photos: [1, 2, 3, 4] }] }), ['pages.0.chapters.0.plan']);
  assert.deepEqual(errs({ type: 'chapter', photos: { from: 'k', list: ['x'] } }), ['pages.0.chapters.0.photos.list']);
});
