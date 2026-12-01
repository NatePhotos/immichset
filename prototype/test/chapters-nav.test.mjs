import test from 'node:test';
import assert from 'node:assert/strict';
import { render as story } from '../src/components/story.js';
import { render as nav } from '../src/components/chapters-nav.js';
import { tokens } from '../src/tokens.js';

// The scroll script finds a chapter by its place among the sections on the page, so the menu must count the same way.
test('chapter menu numbers match the sections on the page when some are hidden', () => {
  const page = {
    key: 'x',
    chapters: [
      { id: 'intro', type: 'hero', name: 'Intro', title: 'X' },
      { id: 'grid', type: 'zgrid', name: 'Grid', show: false },
      { id: 'wide', type: 'wide', name: 'Wide', show: false, nav: false },
      { id: 'hello', type: 'bio', name: 'Hello', paragraphs: [] },
      { id: 'next', type: 'end', name: 'Next' },
    ],
  };
  const site = { footer: { left: '', links: [] }, header: { cta: { href: '/inquire/', label: 'Inquire' } }, pages: [page], categories: [], photos: {} };
  const ids = [...story(site, tokens, { page }).matchAll(/<section class="[^"]*" id="ch-([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['intro', 'hello', 'next']);
  const links = [...nav(site, tokens, { page }).matchAll(/href="#ch-([^"]+)" data-i="(\d+)"/g)];
  assert.equal(links.length, 6); // three in the card, three in the phone sheet
  for (const [, id, i] of links) assert.equal(Number(i), ids.indexOf(id), `${id} is numbered ${i}`);
});
