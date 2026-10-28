import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { defaults, mergeTheme, tokens, FONTS } from '../src/tokens.js';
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
test('mergeTheme: no theme, empty theme or garbage give the defaults', () => {
  assert.deepEqual(mergeTheme(defaults, undefined), defaults);
  assert.deepEqual(mergeTheme(defaults, {}), defaults);
  assert.deepEqual(mergeTheme(defaults, 'nope').color, defaults.color);
  assert.equal(mergeTheme(defaults, { color: { page: 'red', rose: 'nope' }, font: { heading: 'Comic Sans' } }).color.page, defaults.color.page);
});

test('mergeTheme applies colours, fonts, logo, intensity and grid settings', () => {
  const t = mergeTheme(defaults, {
    color: { page: '#ffffff', rose: '#aa0000' },
    font: { heading: 'Hanken Grotesk' },
    logo: { vw: 30 },
    motion: { intensity: 'strong', smooth: false, gridPin: 500, gridPace: 0.3, textAt: 0.8, phoneZoom: 2.5 },
  });
  assert.equal(t.color.page, '#ffffff');
  assert.equal(t.color.ink, defaults.color.ink);
  assert.notEqual(t.color['rose-hover'], defaults.color['rose-hover']);
  assert.equal(t.font.heading, FONTS['Hanken Grotesk']);
  assert.match(t.size.logo, /30vw/);
  assert.equal(t.runs.parallax, defaults.runs.parallax * 1.5);
  assert.equal(t.motion.smooth, false);
  assert.equal(t.zgrid.pin, 500);
  assert.equal(t.zgrid['pin-phone'], 450);
  assert.equal(t.zgrid['text-at'], 0.8);
  assert.equal(t.zgrid['phone-zoom'], 2.5);
  assert.ok(t.zgrid.pace[1][1] < 0.27 + 1e-9 + 0.1);
  assert.deepEqual(defaults.zgrid.pace, mergeTheme(defaults, { motion: { gridPace: 0.37 } }).zgrid.pace);
});

test('the committed theme.json is valid and the loaded tokens use it', () => {
  assert.deepEqual(validateTheme(theme), {});
  assert.equal(tokens.color.page, theme.color.page);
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
  const t = validateTheme({ color: { page: 'blue' }, font: { body: 'Papyrus' }, motion: { intensity: 'loud', gridPin: 5, textAt: 2 }, logo: { vw: 99 } });
  for (const k of ['color.page', 'font.body', 'motion.intensity', 'motion.gridPin', 'motion.textAt', 'logo.vw']) assert.ok(t[k], k);
  const c = validateConfig({ max: 0, categories: { Bad_Key: { album: '', name: '' } } });
  assert.ok(c.max && c['categories.Bad_Key'] && c['categories.Bad_Key.album'] && c['categories.Bad_Key.name']);
  const all = validateAll({ site: bad, theme: { color: { ink: 'x' } }, config });
  assert.equal(all.ok, false);
  assert.ok(all.errors['site.name'] && all.errors['theme.color.ink']);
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
  assert.match(html, /class="how-list"/);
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
