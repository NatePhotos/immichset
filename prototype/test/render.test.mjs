import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tokens } from '../src/tokens.js';
import { renderPage } from '../src/pages.js';
import { esc, url } from '../src/html.js';

const site = JSON.parse(readFileSync(new URL('../content/site.json', import.meta.url), 'utf8'));
const X = '<script>alert(1)</script>';
const evil = JSON.parse(JSON.stringify(site).replaceAll('"Portraits"', JSON.stringify(X)).replaceAll('Instagram', X).replaceAll('NatePhotos Photography', X).replaceAll('People & light', X));
evil.categories[1].label = X;
evil.categories[2].href = 'javascript:alert(1)';
evil.photos = { portraits: [{ src: '/a"onerror="x.jpg', w: 1, h: 1, id: 'x' }, { src: '/b.jpg', w: 1, h: 1 }, { src: '/c.jpg', w: 1, h: 1 }, { src: '/d.jpg', w: 1, h: 1 }] };

test('esc and url neutralise markup and unsafe schemes', () => {
  assert.equal(esc(X), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(url('javascript:alert(1)'), '#');
  assert.equal(url('//evil.com'), '#');
  assert.equal(url('/ok/'), '/ok/');
});

for (const name of ['home', 'portraits', 'about']) {
  test(`render escapes content on page ${name}`, () => {
    const html = renderPage(name, evil, tokens);
    assert.ok(!html.includes('<script'), 'raw <script leaked');
    assert.ok(!html.includes('javascript:'));
    assert.ok(!html.includes('"onerror='));
    assert.ok(html.includes('&lt;script&gt;'));
  });
}

test('home renders the real word once for screen readers, letters hidden', () => {
  const html = renderPage('home', site, tokens);
  assert.match(html, /<span class="vh">Portraits<\/span>/);
  assert.match(html, /class="roll roll-a" aria-hidden="true"/);
  assert.match(html, /aria-label="NatePhotos Photography"/);
});

test('video layer renders muted, looping and inline, with the photo as poster', () => {
  const c = JSON.parse(JSON.stringify(site));
  c.categories[1].video = '/clips/events.mp4';
  c.photos = { events: [{ src: '/photos/events/01.jpg', w: 10, h: 10 }] };
  const html = renderPage('home', c, tokens);
  assert.match(html, /<video class="hero-video" muted loop playsinline preload="none" poster="\/photos\/events\/01.jpg" data-src="\/clips\/events.mp4">/);
});
