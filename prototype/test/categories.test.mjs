import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removeCategory } from '../src/categories.js';

test('removing a category moves photos other pages borrowed from it to the first remaining category', () => {
  const site = {
    categories: [{ key: 'portraits' }, { key: 'events' }],
    home: { defaultCategory: 'portraits' },
    pages: [
      { key: 'portraits', chapters: [] },
      { key: 'events', next: 'portraits', chapters: [] },
      { key: 'about', chapters: [{ photo: 'portraits:3' }, { photo: 'events:1' }, { photos: { from: 'portraits', start: 0 } }, { photo: 'portraitsx:2' }] },
    ],
  };
  removeCategory(site, { categories: { portraits: {}, events: {} } }, 'portraits');
  const about = site.pages.find((p) => p.key === 'about').chapters;
  assert.deepEqual(about.map((c) => c.photo || c.photos.from), ['events:3', 'events:1', 'events', 'portraitsx:2']);
  assert.equal(site.pages.find((p) => p.key === 'events').next, 'events');
});
