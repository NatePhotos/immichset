import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { defaults, mergeTheme, readPageTheme } from '../src/tokens.js';
import { fillShell, themeTag, withBase } from '../src/shell.js';
import { render as renderStory } from '../src/components/story.js';
import { jpegSize } from '../src/jpeg-size.js';
import * as photoList from '../src/photo-list.js';
import * as devSettings from '../scripts/dev-settings.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the saved design is never built into the scripts: the browser reads it from the page', () => {
  const src = read('../src/tokens.js');
  assert.ok(!src.includes('import.meta.glob'), 'no build-time import of content/theme.json');
  const doc = (text) => ({ getElementById: (id) => (id === 'theme' && text !== null ? { textContent: text } : null) });
  assert.deepEqual(readPageTheme(doc('{"overrides":{"color.rose":"#112233"}}')), { overrides: { 'color.rose': '#112233' } });
  assert.equal(readPageTheme(doc(null)), undefined, 'no tag: defaults');
  assert.equal(readPageTheme(doc('{broken')), undefined, 'bad JSON: defaults');
});

test('the design tag escapes "<" so saved text cannot end the script tag', () => {
  const tag = themeTag({ overrides: { 'font.body': '</script><script>alert(1)</script>' } });
  assert.equal((tag.match(/<\/script>/g) || []).length, 1);
  assert.ok(tag.includes('\\u003c/script>'));
  assert.equal(themeTag(null), '<script type="application/json" id="theme">{}</script>');
});

test('row shapes follow the saved design, not the defaults the module was loaded with', () => {
  const all = Array.from({ length: 6 }, (_, i) => ({ src: `/p/${i}.jpg`, w: 2, h: 3 }));
  const page = { key: 'x', title: 'X', chapters: [{ id: 'a', type: 'chapter', name: 'A', photos: { from: 'k', start: 0, count: 6 }, plan: [{ layout: 'triple', photos: [0, 1, 2] }] }] };
  const c = { photos: { k: all }, categories: [], pages: [page] };
  const t = mergeTheme(defaults, { overrides: { 'runs.layouts.triple.0.x': 90 } });
  assert.equal(t.runs.layouts.triple[0].x, 90);
  const a = renderStory(c, defaults, { page });
  const b = renderStory(c, t, { page });
  assert.notEqual(a, b, 'a changed layout changes the page');
  assert.ok(b.includes(`--l:${((90 / 1440) * 100).toFixed(3)}`));
});

test('a shell becomes a finished page: head, design, content, base folder and share address', () => {
  const shell = read('../events/index.html');
  const c = JSON.parse(read('../content/site.json'));
  c.photos = { events: Array.from({ length: 30 }, (_, i) => ({ src: `/photos/events/${i}.jpg`, w: 3, h: 2, sm: { src: `/photos/events/${i}-sm.jpg`, w: 720, h: 480 } })) };
  c.seo = { ...c.seo, ogImage: 'events:1' };
  const theme = { overrides: { 'color.rose': '#112233' } };
  const html = fillShell(shell, 'events', c, mergeTheme(defaults, theme), theme, { base: '/sub/', origin: 'https://example.com', noindex: true, inquiry: '/api/inquiry' });
  for (const m of ['<!--seo-->', '<!--preload-->', '<!--tokens-->', '<!--app-->']) assert.ok(!html.includes(m), m);
  assert.ok(html.includes('<html lang="en" data-page="events">'));
  assert.ok(html.includes('--color-rose:#112233') && html.includes('id="theme">{"overrides":{"color.rose":"#112233"}}'));
  assert.ok(html.includes('<meta name="robots" content="noindex, nofollow">'));
  assert.ok(html.includes('<meta property="og:url" content="https://example.com/sub/events/">'));
  assert.ok(html.includes('content="https://example.com/sub/photos/events/1.jpg"'));
  assert.ok(html.includes('href="/sub/'), 'links moved under the folder');
  const home = fillShell(read('../index.html'), 'home', c, defaults, {}, {});
  assert.ok(home.includes('<html lang="en">') && !home.includes('data-page='));
  const inq = fillShell(shell, 'inquire', c, defaults, {}, { inquiry: 'https://example.com/api/inquiry' });
  assert.ok(inq.includes('data-endpoint="https://example.com/api/inquiry"'));
  assert.equal(withBase('<a href="/x/">', '/', ''), '<a href="/x/">');
});

test('JPEG sizes read the same from a Node buffer or a browser byte array, and other files are refused', () => {
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80, 0x03, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(jpegSize(jpg), { w: 640, h: 480 });
  assert.deepEqual(jpegSize(Buffer.from(jpg)), { w: 640, h: 480 });
  assert.throws(() => jpegSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0])), /not a JPEG/);
});

test('photo list helpers live in one shared module and the dev server uses that same copy', () => {
  for (const k of ['movePhoto', 'removePhoto', 'excludePhoto', 'uploadName', 'uploadKeys']) assert.equal(devSettings[k], photoList[k], k);
  assert.ok(photoList.UPLOAD_NAME.test(photoList.uploadName()));
});

test('the bundle for the gallery app has a shell with its markers, only relative paths, and a manifest that matches', { skip: !existsSync(new URL('../../newsite/bundle/manifest.json', import.meta.url)) && 'no bundle built' }, () => {
  const dir = new URL('../../newsite/bundle/', import.meta.url);
  const shell = readFileSync(new URL('shell.html', dir), 'utf8');
  for (const m of ['<!--seo-->', '<!--preload-->', '<!--tokens-->', '<!--app-->']) assert.ok(shell.includes(m), m);
  assert.match(shell, /<script type="module" crossorigin src="\/assets\/[\w-]+\.js"><\/script>/);
  const man = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
  assert.match(man.version, /^[0-9a-f]{12}$/);
  for (const f of man.files) assert.ok(existsSync(new URL(f, dir)), f);
  assert.ok(man.files.includes('logo.webp') && man.files.some((f) => f.startsWith('fonts/')));
  for (const f of man.files.filter((x) => /^assets\/.*\.(js|css)$/.test(x))) {
    const s = readFileSync(new URL(f, dir), 'utf8');
    assert.ok(!/"\/(assets|fonts|photos)\/|url\(\//.test(s), `${f} has a root-absolute path`);
  }
});
