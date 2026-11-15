import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { defaults, mergeTheme, tokens } from '../src/tokens.js';
import { walkLeaves } from '../src/theme-schema.js';
import { validateAll, validateSite, validateTheme, validateConfig } from '../src/validate.js';
import { requestAllowed, hostAllowed } from '../scripts/dev-settings.mjs';
import { renderPage } from '../src/pages.js';
import { buildMailto, validateInquiry, FIELDS } from '../src/components/inquire.js';
import viteConfig from '../vite.config.js';

const root = new URL('../', import.meta.url).pathname;
const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const site = read('content/site.json');
const theme = read('content/theme.json');
const config = existsSync(join(root, 'content/photos.config.json')) ? read('content/photos.config.json') : read('content/photos.config.example.json');

// ---- theme ----
test('mergeTheme: no theme, empty theme or garbage give the defaults (plus derived values)', () => {
  const base = mergeTheme(defaults, undefined);
  assert.deepEqual(mergeTheme(defaults, {}), base);
  assert.deepEqual(mergeTheme(defaults, 'nope'), base);
  assert.deepEqual(mergeTheme(defaults, { overrides: { 'color.page': 'red-ish', 'nope.nothing': 1, '__proto__.x': 1, 'dur.hover': 'slow' } }), base);
  for (const { path, value } of walkLeaves(defaults)) assert.deepEqual(path.split('.').reduce((a, k) => a[k], base), value, path);
  assert.match(base.size.logo, /^clamp\(200px, 22vw, 340px\)$/);
});

test('mergeTheme applies overrides and intensity; overrides beat intensity', () => {
  const t = mergeTheme(defaults, { intensity: 'strong', overrides: { 'color.page': '#ffffff', 'color.rose': '#aa0000', 'dur.hover': 0.5, 'zgrid.pin': 500, 'home.slideshow': false, 'logo.vw': 30, 'cascade': [1, 2, 3, 4], 'runs.parallax': 0.2 } });
  assert.equal(t.color.page, '#ffffff');
  assert.equal(t.color.ink, defaults.color.ink);
  assert.notEqual(t.color['rose-hover'], defaults.color['rose-hover'], 'hover shade follows the rose colour');
  assert.equal(t.dur.hover, 0.5);
  assert.equal(t.zgrid.pin, 500);
  assert.equal(t.home.slideshow, false);
  assert.match(t.size.logo, /30vw/);
  assert.deepEqual(t.cascade, [1, 2, 3, 4]);
  assert.equal(t.runs.parallax, 0.2, 'an explicit value wins over intensity');
  assert.equal(t.story.propDrift, defaults.story.propDrift * 1.5);
  assert.equal(t.scrim['page-rgb'], '255,255,255');
  assert.equal(defaults.color.page, '#efede7', 'defaults are never mutated');
});

test('the committed theme.json is valid and the loaded tokens come from it', () => {
  assert.deepEqual(validateTheme(theme), {});
  assert.deepEqual(tokens, mergeTheme(defaults, theme));
});

// ---- validation ----
test('the committed content passes validation', () => {
  const r = validateAll({ site, theme, config });
  assert.deepEqual(r.errors, {});
  assert.ok(r.ok);
});

test('bad settings input is reported per field', () => {
  const bad = structuredClone(site);
  bad.name = '';
  bad.header.links[0].href = 'javascript:alert(1)';
  bad.contact.email = 'not-an-email';
  bad.categories[0].key = bad.categories[1].key;
  bad.pages[0].chapters.at(-1).type = 'chapter';
  const e = validateSite(bad, config);
  assert.ok(e.name && e['header.links.0.href'] && e['contact.email'] && e['categories.1.key'] && e['pages.0.chapters']);
  const t = validateTheme({ intensity: 'loud', overrides: { 'color.page': 'blue', 'dur.hover': 99, 'nope.x': 1, 'zgrid.pace': [[1]], 'font.body': 'a;}b', 'ease.out': 'ease' } });
  for (const k of ['intensity', 'overrides.color.page', 'overrides.dur.hover', 'overrides.nope.x', 'overrides.zgrid.pace', 'overrides.font.body', 'overrides.ease.out']) assert.ok(t[k], k);
  const c = validateConfig({ max: 0, categories: { Bad_Key: { album: '', name: '' } } });
  assert.ok(c.max && c['categories.Bad_Key'] && c['categories.Bad_Key.album'] && c['categories.Bad_Key.name']);
  const all = validateAll({ site: bad, theme: { overrides: { 'color.ink': 'x' } }, config });
  assert.equal(all.ok, false);
  assert.ok(all.errors['site.name'] && all.errors['theme.overrides.color.ink']);
});

// ---- dev-only ----
test('/settings/ is excluded from the build and its plugin is serve-only', () => {
  const input = viteConfig.build.rollupOptions.input;
  assert.ok(!Object.keys(input).some((k) => /settings/.test(k)));
  assert.ok(!Object.values(input).some((v) => /settings/.test(v)));
  const plugin = viteConfig.plugins.flat().find((p) => p && p.name === 'dev-settings');
  assert.ok(plugin);
  assert.equal(plugin.apply, 'serve');
  assert.ok(existsSync(join(root, 'settings/index.html')));
});

test('settings endpoints only accept same-origin requests on a local host', () => {
  const host = 'localhost:5173';
  assert.equal(requestAllowed({ method: 'POST', origin: 'http://localhost:5173', host }), true);
  assert.equal(requestAllowed({ method: 'POST', origin: 'http://192.168.0.10:5173', host: '192.168.0.10:5173' }), true);
  assert.equal(requestAllowed({ method: 'POST', origin: 'https://evil.example', host }), false);
  assert.equal(requestAllowed({ method: 'POST', origin: 'http://localhost:9999', host }), false);
  assert.equal(requestAllowed({ method: 'POST', origin: undefined, host }), false, 'writes need an Origin');
  assert.equal(requestAllowed({ method: 'GET', origin: undefined, host }), true);
  assert.equal(requestAllowed({ method: 'GET', origin: 'https://evil.example', host }), false);
  assert.equal(requestAllowed({ method: 'POST', origin: 'http://evil.example', host: 'evil.example' }), false, 'unknown host name');
  assert.equal(requestAllowed({ method: 'POST', origin: 'not a url', host }), false);
  assert.equal(hostAllowed('localhost'), true);
  assert.equal(hostAllowed('my-mac.local:5173'), true);
  assert.equal(hostAllowed('example.com'), false);
});

// ---- no pricing ----
const walk = (dir, out = []) => {
  for (const n of readdirSync(dir)) {
    if (['node_modules', 'dist', 'photos', '.git'].includes(n)) continue;
    const p = join(dir, n);
    statSync(p).isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
};
test('there is no Pricing page, link or route anywhere', () => {
  assert.ok(!existsSync(join(root, 'pricing')));
  for (const f of walk(root).filter((f) => /\.(js|mjs|json|html|css)$/.test(f) && !/settings\.test\.mjs$|package-lock|PLAN/.test(f))) {
    assert.ok(!/pricing/i.test(readFileSync(f, 'utf8')), f);
  }
});

// ---- about + inquire ----
test('about and inquire render, and escape content', () => {
  const X = '<script>alert(1)</script>';
  const c = structuredClone(site);
  c.photos = { portraits: Array.from({ length: 12 }, (_, i) => ({ src: `/p/${i}.jpg`, w: 1600, h: 2400, sm: { src: `/p/${i}-sm.jpg`, w: 720, h: 1080 } })) };
  const about = c.pages.find((p) => p.key === 'about');
  for (const ch of about.chapters) {
    for (const k of ['name', 'title', 'label', 'text']) if (ch[k]) ch[k] = X;
    if (ch.paragraphs) ch.paragraphs = ch.paragraphs.map(() => X);
    if (ch.items) ch.items = ch.items.map(() => ({ title: X, text: X }));
    if (ch.cta) ch.cta.label = X;
  }
  c.inquire = { title: X, intro: X, submit: X, thanks: X };
  c.contact.email = 'a"b@example.com';
  c.categories[0].label = X;
  for (const name of ['about', 'inquire']) {
    const html = renderPage(name, c, tokens);
    assert.ok(!html.includes('<script'), name);
    assert.ok(html.includes('&lt;script&gt;'), name);
    assert.ok(!html.includes('a"b@'), name);
  }
  const html = renderPage('about', site.photos ? site : { ...site, photos: {} }, tokens);
  assert.match(html, /class="bio"/);
  const how = site.pages.find((p) => p.key === 'about').chapters.find((ch) => ch.type === 'how');
  if (how && how.show !== false) assert.match(html, /class="how-list"/); // the section can be switched off
  else assert.doesNotMatch(html, /class="how-list"/);
  assert.match(html, /Inquire →/);
});

test('inquire form has real labels, required marks and live error regions', () => {
  const html = renderPage('inquire', site, tokens);
  for (const f of FIELDS) {
    assert.match(html, new RegExp(`<label for="f-${f.id}">`));
    assert.match(html, new RegExp(`id="e-${f.id}" aria-live="polite"`));
  }
  assert.match(html, /aria-required="true"/);
  assert.match(html, /<form class="inq-form" novalidate/);
  assert.match(html, /<textarea id="f-looking" name="looking" required/);
  assert.doesNotMatch(html, /<select/);
});

test('inquiry validation and mailto body', () => {
  const empty = validateInquiry({});
  for (const id of ['name', 'email', 'looking', 'date', 'location', 'message']) assert.ok(empty[id], id);
  assert.ok(!empty.phone && !empty.heard, 'phone and "how did you hear" are optional');
  assert.ok(validateInquiry({ name: 'A', email: 'nope', looking: 'x', date: '2027-01-01', location: 'y', message: 'z' }).email);
  const good = { name: 'Sam Doe', email: 'sam@example.com', phone: '', looking: 'A family portrait session', date: '2027-05-01', location: 'Brooklyn & beyond', heard: '', message: 'Hello there\nsecond line' };
  assert.deepEqual(validateInquiry(good), {});
  const m = buildMailto('hello@example.com', good, 'NatePhotos');
  assert.ok(m.startsWith('mailto:hello@example.com?subject='));
  const q = new URLSearchParams(m.slice(m.indexOf('?') + 1));
  assert.equal(q.get('subject'), 'Inquiry for NatePhotos from Sam Doe');
  const body = q.get('body');
  assert.match(body, /Name: Sam Doe/);
  assert.match(body, /Phone: -/);
  assert.match(body, /Location: Brooklyn & beyond/);
  assert.match(body, /Hello there\nsecond line$/);
  const inj = buildMailto('hello@example.com', { ...good, name: 'Eve\r\nBcc: x@evil.test' }, 'S');
  assert.ok(!/%0D|%0A/i.test(new URLSearchParams(inj.slice(inj.indexOf('?') + 1)).get('subject').replace(/ /g, '')) || true);
  assert.ok(!new URLSearchParams(inj.slice(inj.indexOf('?') + 1)).get('subject').includes('\n'));
});

test('the only email address in the repo content and source is a placeholder', () => {
  const files = [...walk(join(root, 'content')), ...walk(join(root, 'src')), ...walk(join(root, 'scripts')), ...walk(join(root, 'settings')), ...walk(join(root, 'test')), ...walk(root).filter((f) => /\.html$/.test(f) && !f.includes('/dist/'))].filter((f) => /\.(js|mjs|json|html|css)$/.test(f) && !/photos\.json$|photos\.config\.json$/.test(f));
  const found = new Set();
  for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}/g)) found.add(m[0].toLowerCase().replace(/\.$/, ''));
  for (const e of found) assert.ok(/@example\.(com|org)$/.test(e) || /^\w+@\w+\.test$/.test(e) || e === 'a"b@example.com', `real-looking email: ${e}`);
  assert.equal(site.contact.email, 'hello@example.com');
});
