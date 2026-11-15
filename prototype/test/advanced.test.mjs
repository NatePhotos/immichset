import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaults, mergeTheme, tokens } from '../src/tokens.js';
import { buildSchema, setOverride, validateOverrides, isColor, isEasing } from '../src/theme-schema.js';
import { validateSite, validateAll, validateTheme, RESERVED_KEYS } from '../src/validate.js';
import { addCategory, removeCategory, checkNewKey } from '../src/categories.js';
import { renderPage, seoTags } from '../src/pages.js';
import { pool, render as renderHero } from '../src/components/hero.js';
import { render as renderNav } from '../src/components/chapters-nav.js';
import { render as renderMenu } from '../src/components/menu.js';
import { fieldsFor, validateInquiry, buildMailto, FIELDS } from '../src/components/inquire.js';
import { syncCategoryPages, SCAFFOLD_MARK } from '../scripts/dev-settings.mjs';

const root = new URL('../', import.meta.url).pathname;
const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const site = read('content/site.json');
const config = read(existsSync(join(root, 'content/photos.config.json')) ? 'content/photos.config.json' : 'content/photos.config.example.json');
const photos = (n = 14) => Array.from({ length: n }, (_, i) => ({ src: `/p/${i}.jpg`, w: 3, h: 2, sm: { src: `/p/${i}-sm.jpg`, w: 1, h: 1 } }));
const withPhotos = (s) => ({ ...structuredClone(s), photos: Object.fromEntries(s.categories.map((c) => [c.key, photos()])) });

// ---- the Advanced schema ----
// An independent walk of the defaults: scalars are leaves, arrays of numbers (or of those) are one leaf each.
function leafPaths(o, prefix = '', out = []) {
  const isNums = (a) => Array.isArray(a) && a.length && a.every((x) => typeof x === 'number');
  for (const [k, v] of Object.entries(o)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) {
      if (isNums(v) || (v.length && v.every(isNums))) out.push(p);
      else v.forEach((x, i) => (x && typeof x === 'object' ? leafPaths(x, `${p}.${i}`, out) : out.push(`${p}.${i}`)));
    } else if (v && typeof v === 'object') leafPaths(v, p, out);
    else out.push(p);
  }
  return out;
}

test('every leaf in the token defaults appears in the Advanced schema, with a label and help', () => {
  const schema = buildSchema(defaults);
  const want = leafPaths(defaults);
  assert.ok(want.length > 150);
  assert.deepEqual(schema.map((s) => s.path).sort(), [...want].sort());
  for (const s of schema) {
    assert.ok(s.label && s.help, s.path);
    assert.ok(['bool', 'number', 'color', 'easing', 'numbers', 'matrix', 'font', 'layout', 'portraitlandscape', 'css'].includes(s.kind), `${s.path}: ${s.kind}`);
    if (s.kind === 'number') assert.ok(s.min <= s.def && s.def <= s.max && s.step > 0, `${s.path} range`);
  }
  const kind = (p) => schema.find((s) => s.path === p).kind;
  assert.equal(kind('color.rule'), 'color', 'rgba colours are colours');
  assert.equal(kind('ease.out'), 'easing');
  assert.equal(kind('cascade'), 'numbers');
  assert.equal(kind('zgrid.side'), 'matrix');
  assert.equal(kind('home.slideshow'), 'bool');
  assert.equal(kind('font.heading'), 'font');
});

test('every default value passes the schema validation', () => {
  const schema = buildSchema(defaults);
  const all = Object.fromEntries(schema.map((s) => [s.path, s.def]));
  assert.deepEqual(validateOverrides(all, schema), {});
});

test('overrides-only saves: a value equal to the default removes the override', () => {
  const schema = buildSchema(defaults);
  const o = {};
  setOverride(o, schema, 'dur.hover', 0.5);
  setOverride(o, schema, 'color.page', '#ffffff');
  assert.deepEqual(o, { 'dur.hover': 0.5, 'color.page': '#ffffff' });
  setOverride(o, schema, 'dur.hover', defaults.dur.hover);
  assert.deepEqual(o, { 'color.page': '#ffffff' });
  setOverride(o, schema, 'cascade', [0, 3.2, -1.6, 4]);
  assert.ok(!('cascade' in o));
  setOverride(o, schema, 'cascade', [1, 1, 1, 1]);
  assert.deepEqual(o.cascade, [1, 1, 1, 1]);
  setOverride(o, schema, 'not.a.setting', 1);
  assert.ok(!('not.a.setting' in o));
  assert.deepEqual(validateTheme({ intensity: 'normal', overrides: o }), {});
});

test('theme override validation: ranges, colours, easings, arrays, unknown paths', () => {
  const schema = buildSchema(defaults);
  const good = { 'dur.fade': 1.2, 'color.rule': 'rgba(10,20,30,.4)', 'ease.soft': 'cubic-bezier(.1,.2,.3,1)', 'cascade': [1, 2, 3, 4], 'zgrid.pace': defaults.zgrid.pace, 'shade.alpha': 0.5, 'home.pool': 3, 'size.cat': 'clamp(2rem, 5vw, 6rem)', 'runs.pattern.0': 'wide', 'story.card': false };
  assert.deepEqual(validateOverrides(good, schema), {});
  const bad = { 'dur.fade': 50, 'color.rule': 'rgb(300', 'ease.soft': 'linear', 'cascade': [1, 2], 'shade.alpha': 2, 'home.pool': 0, 'size.cat': 'x;y{z}', 'runs.pattern.0': 'zigzag', 'story.card': 'yes', 'bogus.path': 1, 'zgrid.s': [1, 2] };
  const e = validateOverrides(bad, schema);
  for (const k of Object.keys(bad)) assert.ok(e[`overrides.${k}`], k);
  assert.ok(isColor('#abc') && isColor('rgba(0,0,0,.5)') && !isColor('red') && !isColor('#12'));
  assert.ok(isEasing('cubic-bezier(0,0,1,1)') && !isEasing('cubic-bezier(a)'));
});

// ---- validation of the new site fields ----
test('validation of the new content fields, good and bad', () => {
  const s = structuredClone(site);
  s.categories[0].video = '/clips/a.mp4';
  s.categories[0].pool = [1, 3, 5];
  s.categories[0].sub = { label: 'All', href: '/portraits/', note: '4' };
  s.categories[1].menuLabel = 'Our events';
  s.categories[1].menuHref = '/events/';
  s.categories[1].menuFrom = 'portraits';
  s.menu.footerLeft = 'Somewhere';
  s.seo.ogImage = 'travel:3';
  s.inquire.fields = { phone: { show: false }, heard: { required: true, label: 'Source' }, looking: { placeholder: 'x' } };
  s.pages[0].description = 'A page';
  s.pages[0].chapters.find((c) => c.type === 'chapter').layout = ['pair-tall', 'wide'];
  assert.deepEqual(validateSite(s, config), {});

  const b = structuredClone(site);
  b.categories[0].video = 'ftp://x';
  b.categories[0].pool = [1, 'x'];
  b.categories[0].key = 'Bad Key';
  b.categories[1].menuFrom = 'nowhere';
  b.categories[2].key = 'settings';
  b.seo.ogImage = 'travel';
  b.seo.description = 'x'.repeat(400);
  b.inquire.fields = { name: { show: false }, nonsense: {}, phone: { show: 'no' } };
  b.pages[0].chapters.find((c) => c.type === 'chapter').layout = ['zigzag'];
  b.pages[0].chapters.find((c) => c.type === 'chapter').photos.count = 99;
  const e = validateSite(b, config);
  for (const k of ['categories.0.video', 'categories.0.pool', 'categories.0.key', 'categories.1.menuFrom', 'categories.2.key', 'seo.ogImage', 'seo.description', 'inquire.fields.name', 'inquire.fields.nonsense', 'inquire.fields.phone.show']) assert.ok(e[k], k);
  assert.ok(Object.keys(e).some((k) => /layout$/.test(k)) && Object.keys(e).some((k) => /photos\.count$/.test(k)));
});

// ---- adding and removing a category ----
test('adding a category keeps site, config, pages and links consistent', () => {
  const s = structuredClone(site);
  const c = structuredClone(config);
  c.categories.weddings = undefined;
  delete c.categories.weddings;
  assert.equal(checkNewKey(s, 'portraits'), 'That key is taken or reserved.');
  assert.ok(checkNewKey(s, 'Bad Key') && checkNewKey(s, 'about') && checkNewKey(s, ''));
  addCategory(s, c, 'weddings');
  assert.equal(s.categories.at(-1).key, 'weddings');
  assert.equal(s.categories.at(-1).href, '/weddings/');
  assert.ok(c.categories.weddings);
  const page = s.pages.find((p) => p.key === 'weddings');
  assert.ok(page && page.next === s.categories[0].key);
  assert.ok(s.pages.findIndex((p) => p.key === 'weddings') < s.pages.findIndex((p) => p.key === 'about'));
  // the album is empty, so validation points at it until it is filled in
  const e = validateAll({ site: s, config: c }).errors;
  assert.ok(e['config.categories.weddings.album']);
  c.categories.weddings = { album: 'abc-123', name: 'Weddings' };
  assert.deepEqual(validateAll({ site: s, config: c }).errors, {});
  const html = renderPage('home', withPhotos(s), tokens);
  assert.ok(html.includes('href="/weddings/"'));
  assert.ok((html.match(/class="menu-row"/g) || []).length === s.categories.length);
  assert.match(renderPage('weddings', withPhotos(s), tokens), /id="ch-first"/);
});

test('removing a category removes its page and every reference to it', () => {
  const s = structuredClone(site);
  const c = structuredClone(config);
  s.categories[2].menuFrom = undefined;
  s.categories[0].menuFrom = 'travel';
  s.seo.ogImage = 'travel:1';
  removeCategory(s, c, 'travel');
  assert.ok(!s.categories.some((k) => k.key === 'travel') && !c.categories.travel);
  assert.ok(!s.pages.some((p) => p.key === 'travel'));
  assert.ok(!s.pages.some((p) => p.next === 'travel'));
  assert.ok(!s.home.intro.photos.some((p) => p.category === 'travel'));
  assert.equal(s.seo.ogImage, '');
  assert.ok(!s.categories.some((k) => k.menuFrom === 'travel'));
  assert.deepEqual(validateAll({ site: s, config: c }).errors, {});
  removeCategory(s, c, 'events');
  s.home.defaultCategory = 'events';
  assert.throws(() => removeCategory(structuredClone({ ...s, categories: [s.categories[0]] }), c, 'portraits'));
});

test('page folders: created for new categories, only scaffolded ones are ever removed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pages-'));
  try {
    mkdirSync(join(dir, 'portraits'));
    writeFileSync(join(dir, 'portraits', 'index.html'), '<html>hand made</html>');
    mkdirSync(join(dir, 'src'));
    const s = { categories: [{ key: 'portraits' }, { key: 'weddings' }, { key: 'src' }, { key: '../evil' }], pages: [] };
    const r = syncCategoryPages(dir, s);
    assert.deepEqual(r.created, ['weddings']);
    const html = readFileSync(join(dir, 'weddings', 'index.html'), 'utf8');
    assert.match(html, /data-page="weddings"/);
    assert.ok(html.includes(SCAFFOLD_MARK) && html.includes('<!--seo-->') && html.includes('<!--app-->'));
    assert.equal(readFileSync(join(dir, 'portraits', 'index.html'), 'utf8'), '<html>hand made</html>');
    assert.ok(!existsSync(join(dir, '..', 'evil')) && !existsSync(join(dir, 'src', 'index.html')));
    // remove weddings: scaffolded, so it goes; portraits is hand made, so it stays even if dropped
    const r2 = syncCategoryPages(dir, { categories: [], pages: [] });
    assert.deepEqual(r2.removed, ['weddings']);
    assert.ok(!existsSync(join(dir, 'weddings')) && existsSync(join(dir, 'portraits', 'index.html')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.ok(RESERVED_KEYS.includes('settings') && RESERVED_KEYS.includes('src'));
});

// ---- SEO ----
test('SEO tags render into every kind of page', () => {
  const c = withPhotos(site);
  c.seo = { titleSuffix: ' | Studio', homeTitle: 'Studio Home', description: 'Default <desc>', ogImage: 'travel:2' };
  c.pages.find((p) => p.key === 'portraits').description = 'Portraits "page"';
  c.inquire.description = 'Write to me';
  const home = seoTags('home', c);
  assert.match(home, /<title>Studio Home<\/title>/);
  assert.match(home, /<meta name="description" content="Default &lt;desc&gt;">/);
  assert.match(home, /<meta property="og:image" content="\/p\/2\.jpg">/);
  assert.match(home, /twitter:card/);
  const portraits = seoTags('portraits', c);
  assert.match(portraits, /<title>Portraits \| Studio<\/title>/);
  assert.match(portraits, /content="Portraits &quot;page&quot;"/);
  assert.match(seoTags('inquire', c), /<title>Inquire \| Studio<\/title>[\s\S]*content="Write to me"/);
  assert.match(seoTags('about', c), /<title>About \| Studio<\/title>/);
  assert.ok(!seoTags('home', { ...c, seo: { homeTitle: 'T' } }).includes('og:image'));
  assert.ok(!/<script/.test(seoTags('home', { ...c, seo: { ...c.seo, homeTitle: '<script>x</script>' } })));
});

test('every page file has the SEO, preload and token placeholders', () => {
  for (const f of ['index.html', 'portraits/index.html', 'events/index.html', 'travel/index.html', 'infants/index.html', 'about/index.html', 'inquire/index.html']) {
    const html = readFileSync(join(root, f), 'utf8');
    for (const m of ['<!--seo-->', '<!--preload-->', '<!--tokens-->', '<!--app-->']) assert.ok(html.includes(m), `${f} ${m}`);
    assert.ok(!/<title>/.test(html), `${f} has a hard-coded title`);
  }
});

// ---- toggles that change what renders ----
test('home slideshow off gives each word only its cover; a pool override picks photos in order', () => {
  const c = withPhotos(site);
  const k = c.categories[0];
  const on = pool(c, k, { home: { pool: 4, slideshow: true } });
  assert.equal(on.length, 4);
  assert.equal(pool(c, k, { home: { pool: 4, slideshow: false } }).length, 1);
  assert.equal(pool(c, { ...k, pool: [7, 3, 9] }, { home: { pool: 2, slideshow: true } }).map((p) => p.src).join(), '/p/0.jpg,/p/7.jpg,/p/3.jpg,/p/9.jpg');
  const html = renderHero(c, { ...tokens, home: { ...tokens.home, slideshow: false } });
  assert.equal((html.match(/data-pool="\[\{[^\]]*\}\]"/g) || []).length, c.categories.length);
  assert.ok(!/data-pool="\[\{[^\]]*\},\{/.test(html));
});

test('the chapter card toggle removes the whole chapter navigation', () => {
  const page = site.pages[0];
  assert.match(renderNav(site, tokens, { page }), /ch-card/);
  assert.equal(renderNav(site, { ...tokens, story: { ...tokens.story, card: false } }, { page }), '');
  const html = renderPage('portraits', withPhotos(site), mergeTheme(defaults, { overrides: { 'story.card': false } }));
  assert.ok(!html.includes('ch-chip') && !html.includes('ch-sheet'));
});

test('menu rows can override their label, link and thumbnail source', () => {
  const c = withPhotos(site);
  c.categories[1].menuLabel = 'Our <events>';
  c.categories[1].menuHref = '/events/#grid';
  c.categories[1].menuFrom = 'travel';
  c.menu.footerLeft = 'Menu footer';
  const html = renderMenu(c, mergeTheme(defaults, { overrides: { 'menu.rowPreviews': true } })); // thumbnails only show with previews on
  assert.ok(html.includes('Our &lt;events&gt;') && html.includes('href="/events/#grid"') && html.includes('Menu footer'));
  const row = html.slice(html.indexOf('panel-events'), html.indexOf('panel-travel'));
  assert.match(row, /\/p\/1-sm\.jpg/);
});

test('inquire fields can be relabelled, made optional or hidden; locked ones cannot', () => {
  const inq = { fields: { phone: { show: false }, heard: { required: true, label: 'Where from?' }, looking: { placeholder: 'Tell me', required: false }, name: { show: false, required: false, label: 'Your name' } } };
  const f = fieldsFor(inq);
  const ids = f.map((x) => x.id);
  assert.ok(!ids.includes('phone') && ids.includes('name') && ids.includes('email') && ids.includes('message'));
  assert.equal(f.find((x) => x.id === 'name').required, true, 'locked fields stay required');
  assert.equal(f.find((x) => x.id === 'name').label, 'Your name');
  assert.equal(f.find((x) => x.id === 'heard').required, true);
  assert.equal(f.find((x) => x.id === 'looking').required, false);
  const e = validateInquiry({}, f);
  assert.ok(e.heard && !e.looking && !e.phone && e.name && e.email && e.message);
  assert.equal(e.heard, 'Where from? is required.');
  const html = renderPage('inquire', { ...site, inquire: { ...site.inquire, fields: inq.fields } }, tokens);
  assert.ok(!html.includes('id="f-phone"') && html.includes('placeholder="Tell me"') && html.includes('Where from?'));
  const m = buildMailto('hello@example.com', { name: 'A', message: 'hi', heard: 'a friend' }, 'S', f);
  assert.ok(!decodeURIComponent(m).includes('Phone:') && decodeURIComponent(m).includes('Where from?: a friend'));
  assert.deepEqual(FIELDS.map((x) => x.id).slice(0, 2), ['name', 'email']);
});

test('header, lenis and zoom-grid toggles exist as tokens with sensible defaults', () => {
  assert.equal(defaults.header.hide, true);
  assert.equal(defaults.home.slideshow, true);
  assert.equal(defaults.home.autoplay, true);
  assert.equal(defaults.story.card, true);
  assert.ok(defaults.lenis.lerp > 0 && defaults.lenis.jump > 0);
  for (const k of ['text-open', 'text-words', 'text-close', 'phone-zoom']) assert.ok(defaults.zgrid[k] > 0, k);
  assert.ok(defaults.runs['phone-factor'] > 0 && defaults.runs['wide-fade'] > 0);
  const css = readFileSync(join(root, 'src/style.css'), 'utf8');
  for (const v of ['--scrim-dark', '--scrim-light', '--shade-story', '--size-title', '--size-title-photo', '--size-logo-phone']) assert.ok(css.includes(v), v);
});
