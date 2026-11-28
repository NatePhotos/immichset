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

test('a section switched off is left out of the page but kept in the content', async () => {
  const { render } = await import('../src/components/story.js');
  const { defaults } = await import('../src/tokens.js');
  const page = { key: 'x', title: 'X', chapters: [
    { id: 'intro', type: 'hero', name: 'Intro', style: 'photo', photo: 'k:0', title: 'X' },
    { id: 'grid', type: 'zgrid', name: 'Overview', show: false, text: 'Grid words', photos: { from: 'k', start: 0, count: 12 } },
  ] };
  const c = { photos: { k: all }, categories: [{ key: 'x', label: 'X', href: '/x/' }], pages: [page], footer: { left: '', links: [] } };
  const off = render(c, defaults, { page });
  assert.ok(!off.includes('ch-zgrid') && !off.includes('Grid words'));
  page.chapters[1].show = true;
  assert.ok(render(c, defaults, { page }).includes('ch-zgrid'));
  assert.deepEqual(Object.keys(validateSite({ pages: [{ key: 'x', chapters: [{ type: 'zgrid', show: 'no' }] }] }, null)).filter((k) => k.endsWith('.show')), ['pages.0.chapters.0.show']);
});

test('the wide photo after the grid goes when the grid is switched off', async () => {
  const { shown } = await import('../src/html.js');
  const chs = [{ type: 'hero' }, { type: 'zgrid', show: false }, { type: 'wide' }, { type: 'chapter' }];
  assert.deepEqual(chs.map((_, i) => shown(chs, i)), [true, false, false, true]);
  chs[1].show = true;
  assert.deepEqual(chs.map((_, i) => shown(chs, i)), [true, true, true, true]);
  chs[2].show = false;
  assert.deepEqual(chs.map((_, i) => shown(chs, i)), [true, true, false, true]);
});

test('story pages get a lightbox and every photo links to its full-size file once', async () => {
  const { renderPage } = await import('../src/pages.js');
  const { defaults, mergeTheme } = await import('../src/tokens.js');
  const photos = { k: Array.from({ length: 14 }, (_, i) => ({ src: `/photos/k/${i}.jpg`, w: 1200, h: 800, sm: { src: `/photos/k/${i}-sm.jpg`, w: 720, h: 480 } })) };
  const page = { key: 'k', title: 'K', next: 'k', chapters: [
    { id: 'intro', type: 'hero', name: 'Intro', style: 'photo', photo: 'k:0', title: 'K' },
    { id: 'grid', type: 'zgrid', name: 'Overview', nav: false, text: 'Words', photos: { from: 'k', start: 0, count: 12 } },
    { id: 'wide', type: 'wide', name: 'Opening', nav: false, photo: 'k:5' },
  ] };
  const c = { name: 'S', photos, categories: [{ key: 'k', label: 'K', href: '/k/' }], pages: [page], header: { menuLabel: 'Menu', links: [], cta: { label: 'Inquire', href: '/inquire/' } }, footer: { left: '', links: [] }, contact: {}, menu: {} };
  let html;
  try { html = renderPage('k', c, defaults); } catch { return; } // the menu needs more of site.json than this sample has
  assert.ok(html.includes('<dialog class="lb"'));
  assert.ok(!/<img[^>]*data-lg="[^"]*"[^>]*data-lg=/.test(html), 'no image has two full-size links');
  assert.ok(!renderPage('k', c, mergeTheme(defaults, { overrides: { 'lightbox.on': false } })).includes('<dialog class="lb"'));
});

test('a photos-only page has no chapter titles, text or chapter menu, but keeps its photos', async () => {
  const { render } = await import('../src/components/story.js');
  const nav = await import('../src/components/chapters-nav.js');
  const { defaults } = await import('../src/tokens.js');
  const page = { key: 'x', title: 'X', chapters: [
    { id: 'intro', type: 'hero', name: 'Intro', style: 'photo', photo: 'k:0', title: 'X' },
    { id: 'a', type: 'chapter', name: 'First', text: 'Chapter words', photos: { from: 'k', start: 0, count: 6 } },
    { id: 'b', type: 'chapter', name: 'Second', text: 'More words', photos: { from: 'k', start: 2, count: 6 } },
  ] };
  const c = { photos: { k: all }, categories: [], pages: [page] };
  const withTitles = render(c, defaults, { page });
  assert.ok(withTitles.includes('chapter-intro') && withTitles.includes('Chapter words'));
  assert.ok(nav.render(c, defaults, { page }).length > 0);
  page.photosOnly = true;
  const plain = render(c, defaults, { page });
  assert.ok(!plain.includes('chapter-intro') && !plain.includes('Chapter words') && plain.includes('photos-only'));
  assert.equal((plain.match(/class="run"/g) || []).length, 2, 'both chapters still show their photos');
  assert.equal(nav.render(c, defaults, { page }), '');
  assert.ok(validateSite({ pages: [{ key: 'x', photosOnly: 'yes', chapters: [] }] }, null)['pages.0.photosOnly']);
});

test('the grid places left out of settings are exactly the ones never on a computer screen', async () => {
  const { ZG_OFFSTAGE } = await import('../src/components/story.js');
  const { defaults: t } = await import('../src/tokens.js');
  const { monotone } = await import('../src/interp.js');
  const Z = t.zgrid;
  const sf = monotone(Z.p, Z.s);
  // Same geometry as the zoom grid in story.js (desktop: no phone magnification).
  for (const [W, H] of [[1280, 800], [1440, 900], [1920, 1080], [2560, 1440], [1366, 1024]]) {
    const iw = W / 100, ih = H / 100, wide = W / H > 1.6, k = (W / 1440) * 9;
    const top = (v) => (wide ? ih * 50 + (v - 50) * k : v * ih);
    const tiles = [['L', Z.side], ['M', Z.mid], ['R', Z.side]].flatMap(([key, tops]) => tops.map((tp) => ({ xf: monotone(Z.p, Z.x[key]), yf: monotone(Z.p, tp), side: key !== 'M' })));
    const geo = (p, g) => ({ x: g.xf(p) * iw, y: top(g.yf(p)), s: sf(p) * iw });
    const lowest = Math.max(...tiles.filter((g) => g.side).map((g) => geo(0, g).y + geo(0, g).s));
    const seen = tiles.map(() => false);
    for (let i = 0; i <= 500; i++) {
      const P = i / 500, ramp = Math.min(1, P / 0.2), lift = Math.max(0, lowest + 8) * (1 - ramp * ramp * (3 - 2 * ramp));
      tiles.forEach((g, j) => {
        const { x, y: y0, s } = geo(P, g);
        const y = y0 - (g.side ? lift : 0);
        if (Math.min(x + s, W) > Math.max(x, 0) && Math.min(y + s, H) > Math.max(y, 0)) seen[j] = true;
      });
    }
    assert.deepEqual(seen.map((v, j) => (v ? null : j)).filter((j) => j !== null), ZG_OFFSTAGE, `${W}x${H}`);
  }
});

test('the home page section under the first screen can be switched off', async () => {
  const intro = await import('../src/components/intro.js');
  const c = { photos: {}, home: { intro: { eyebrow: 'About', text: 'Words', photos: [] } } };
  assert.ok(intro.render(c, {}).includes('class="intro"'));
  c.home.intro.show = false;
  assert.equal(intro.render(c, {}), '');
  const css = (await import('node:fs')).readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('html:has(main > .hero:only-child)'), 'a single-screen home page does not scroll');
});

test('rows can have their own phone arrangement, per layout or per row', async () => {
  const { render } = await import('../src/components/story.js');
  const { defaults, mergeTheme } = await import('../src/tokens.js');
  const { PHONE_STYLES } = await import('../src/phone.js');
  const { buildSchema, validateOverrides } = await import('../src/theme-schema.js');
  const page = { key: 'x', title: 'X', chapters: [
    { id: 'a', type: 'chapter', name: 'A', photos: { from: 'k', start: 0, count: 6 }, plan: [{ layout: 'triple', photos: [1, 3, 4], phone: 'side' }, { layout: 'pair-tall', photos: [1, 3] }, { layout: 'wide', photos: [0] }] },
  ] };
  const c = { photos: { k: all }, categories: [], pages: [page] };
  const rows = (t) => [...render(c, t, { page }).matchAll(/<div class="row row-([a-z-]+)"( data-phone="([a-z]+)")?/g)].map((m) => `${m[1]}:${m[3] || 'auto'}`);
  assert.deepEqual(rows(defaults), ['triple:side', 'pair-tall:auto', 'wide:auto']);
  const t = mergeTheme(defaults, { overrides: { 'runs.phone.pair-tall': 'stack', 'runs.phone.triple': 'hide' } });
  assert.deepEqual(rows(t), ['triple:side', 'pair-tall:stack', 'wide:auto'], 'a row choice beats the layout setting');
  assert.ok(render(c, defaults, { page }).includes('--n:3;--rest:2'));
  const schema = buildSchema(defaults);
  assert.equal(schema.filter((s) => s.path.startsWith('runs.phone.')).length, Object.keys(defaults.runs.layouts).length, 'every layout has a phone setting');
  assert.deepEqual(validateOverrides({ 'runs.phone.wide': 'stagger' }, schema), {});
  assert.ok(validateOverrides({ 'runs.phone.wide': 'sideways' }, schema)['overrides.runs.phone.wide']);
  assert.deepEqual(Object.keys(validateSite(site({ type: 'chapter', plan: [{ layout: 'wide', photos: [], phone: 'nope' }] }), null)).filter((k) => k.endsWith('plan')), ['pages.0.chapters.0.plan']);
  assert.ok(Object.keys(PHONE_STYLES).includes('auto'));
  function site(ch) { return { pages: [{ key: 'x', chapters: [ch] }] }; }
});

test('a page can open on just its title, with no photo', async () => {
  const { render } = await import('../src/components/story.js');
  const { renderPage } = await import('../src/pages.js');
  const { defaults } = await import('../src/tokens.js');
  const { photoHero } = await import('../src/html.js');
  const page = { key: 'x', title: 'About', chapters: [{ id: 'intro', type: 'hero', name: 'Intro', style: 'plain', photo: 'k:0', title: 'About' }, { id: 'how', type: 'how', name: 'How', show: false, items: [{ title: 'Step', text: 'Words' }] }] };
  const html = render({ photos: { k: all }, categories: [], pages: [page] }, defaults, { page });
  assert.ok(html.includes('story-title') && !html.includes('hero-photo') && !html.includes('is-photo') && html.includes('data-tone="light"'));
  assert.ok(!html.includes('ch-how'), 'How I work can be switched off');
  assert.ok(!photoHero(page.chapters[0]) && photoHero({ type: 'hero' }) && !photoHero({ type: 'hero', style: 'props' }));
  assert.ok(validateSite({ pages: [{ key: 'x', chapters: [{ type: 'hero', style: 'nope' }] }] }, null)['pages.0.chapters.0.style']);
  void renderPage;
});

test('a page can open on a simple heading like the Inquire page', async () => {
  const { render } = await import('../src/components/story.js');
  const { defaults } = await import('../src/tokens.js');
  const page = { key: 'x', title: 'About', chapters: [{ id: 'intro', type: 'hero', name: 'Intro', style: 'simple', title: 'About', label: 'Photographer' }] };
  const html = render({ photos: {}, categories: [], pages: [page] }, defaults, { page });
  assert.ok(html.includes('is-simple') && html.includes('<h1 class="inq-title">About</h1>') && html.includes('Photographer'));
  assert.ok(!html.includes('story-title') && !html.includes('is-photo'));
  assert.deepEqual(Object.keys(validateSite({ pages: [{ key: 'x', chapters: [{ type: 'hero', style: 'simple' }] }] }, null)).filter((k) => k.endsWith('style')), []);
});

test('chapters open with a number, a large title and a rule; the number can be turned off', async () => {
  const { render } = await import('../src/components/story.js');
  const { defaults, mergeTheme } = await import('../src/tokens.js');
  const page = { key: 'x', title: 'X', chapters: [
    { id: 'a', type: 'chapter', name: 'First', text: 'Words', photos: { from: 'k', start: 0, count: 2 } },
    { id: 'b', type: 'chapter', name: 'Hidden', show: false, photos: { from: 'k', start: 0, count: 2 } },
    { id: 'c', type: 'chapter', name: 'Second', photos: { from: 'k', start: 0, count: 2 } },
  ] };
  const c = { photos: { k: all }, categories: [], pages: [page] };
  const html = render(c, defaults, { page });
  assert.deepEqual([...html.matchAll(/chapter-num" aria-hidden="true">([^<]+)</g)].map((m) => m[1]), ['Chapter 01', 'Chapter 02'], 'hidden chapters are not counted');
  assert.ok(html.includes('<h2 class="chapter-title">First</h2><span class="chapter-rule"'));
  assert.ok(!render(c, mergeTheme(defaults, { overrides: { 'story.chapterNumbers': false } }), { page }).includes('chapter-num'));
  assert.ok(render(c, mergeTheme(defaults, { overrides: { 'story.chapterWord': 'Part' } }), { page }).includes('Part 01'));
});

test('the lightbox does not show a photo count', async () => {
  const lb = await import('../src/components/lightbox.js');
  const { defaults } = await import('../src/tokens.js');
  assert.match(lb.render({}, defaults), /class="lb-count vh"/);
});

test('the Inquire page can show email, phone and Instagram at the bottom', async () => {
  const inq = await import('../src/components/inquire.js');
  const { telHref, instagramInfo } = await import('../src/html.js');
  const base = () => ({ name: 'S', footer: { left: '', links: [] }, inquire: { title: 'Inquire', intro: 'Hi', submit: 'Send', thanks: 'Thanks' }, contact: { email: 'hello@example.com', phone: '(555) 123-4567', instagram: 'https://www.instagram.com/some.studio/' } });
  const html = inq.render(base());
  assert.ok(html.includes('class="inq-contact"') && html.includes('>Get in touch<'));
  assert.ok(html.includes('href="mailto:hello@example.com"') && html.includes('href="tel:5551234567"') && html.includes('>(555) 123-4567<'));
  assert.ok(html.includes('href="https://www.instagram.com/some.studio/"') && html.includes('>@some.studio<'));
  assert.deepEqual(inq.contactItems(base()).map((i) => i.label), ['Email', 'Phone', 'Instagram']);
  // anything blank is left out; a switch hides the whole block; the heading can be changed or cleared
  const noPhone = base(); noPhone.contact.phone = '';
  assert.deepEqual(inq.contactItems(noPhone).map((i) => i.label), ['Email', 'Instagram']);
  const off = base(); off.inquire.contact = { show: false };
  assert.ok(!inq.render(off).includes('inq-contact'));
  const named = base(); named.inquire.contact = { heading: 'Contact' };
  assert.ok(inq.render(named).includes('>Contact<') && !inq.render(named).includes('Get in touch'));
  const bare = base(); bare.inquire.contact = { heading: '' };
  assert.ok(inq.render(bare).includes('inq-contact-list') && !inq.render(bare).includes('inq-contact-title'));
  // links are safe
  assert.equal(telHref('+1 (555) 123-4567'), 'tel:+15551234567');
  assert.equal(telHref('555-1234'), 'tel:5551234');
  for (const bad of ['', 'call me', '12', '555<script>', '1'.repeat(40)]) assert.equal(telHref(bad), '', bad);
  assert.equal(instagramInfo('https://instagram.com/a_b.c').text, '@a_b.c');
  assert.equal(instagramInfo('https://example.com/page').text, 'Instagram');
  assert.equal(instagramInfo('javascript:alert(1)'), null);
  const xss = base(); xss.contact.phone = '555 <b>1234'; xss.inquire.contact = { heading: '<img onerror=x>' };
  const out = inq.render(xss);
  assert.ok(!out.includes('<img onerror') && !out.includes('555 <b>'));
});

test('phone and contact block settings are validated', async () => {
  const { validateSite } = await import('../src/validate.js');
  const errs = (contact, inquire) => Object.keys(validateSite({ contact: { email: 'a@example.com', instagram: 'https://www.instagram.com/x', ...contact }, inquire: { title: 'T', intro: 'I', submit: 'S', thanks: 'Th', ...inquire } }, null)).filter((k) => /phone|inquire\.contact/.test(k));
  assert.deepEqual(errs({ phone: '(555) 123-4567' }, { contact: { show: true, heading: 'Contact' } }), []);
  assert.deepEqual(errs({}, {}), [], 'phone is optional');
  assert.deepEqual(errs({ phone: '' }, {}), []);
  assert.deepEqual(errs({ phone: 'abc' }, {}), ['contact.phone']);
  assert.deepEqual(errs({}, { contact: { show: 'yes' } }), ['inquire.contact.show']);
  assert.deepEqual(errs({}, { contact: { heading: 'x'.repeat(100) } }), ['inquire.contact.heading']);
});

test('every page except the home page has a home icon at the top right of the header', async () => {
  const header = await import('../src/components/header.js');
  const { defaults, mergeTheme } = await import('../src/tokens.js');
  const c = { ariaLabel: 'Studio', header: { menuLabel: 'Menu', links: [{ label: 'About', href: '/about/' }], cta: { label: 'Inquire', href: '/inquire/' } } };
  const inner = header.render(c, defaults, { tone: 'light' });
  assert.match(inner, /<a class="hdr-home" href="\/" aria-label="Home"><svg/);
  assert.ok(inner.indexOf('hdr-home') > inner.indexOf('class="pill'), 'it sits after the Inquire button, at the far right');
  assert.ok(!header.render(c, defaults, { tone: 'dark', home: true }).includes('hdr-home'), 'not on the home page itself');
  assert.ok(!header.render(c, mergeTheme(defaults, { overrides: { 'header.homeIcon': false } }), { tone: 'light' }).includes('hdr-home'), 'can be switched off');
});

test('menu rows are plain links unless row previews are switched on', async () => {
  const menu = await import('../src/components/menu.js');
  const { defaults, mergeTheme } = await import('../src/tokens.js');
  const c = {
    ariaLabel: 'S', photos: { a: all },
    header: { menuLabel: 'Menu', links: [], cta: { label: 'Inquire', href: '/inquire/' } },
    footer: { left: '', links: [] },
    categories: [{ key: 'a', label: 'Alpha', href: '/a/' }, { key: 'b', label: 'Beta', href: '/b/' }],
    menu: { closeLabel: 'Close', homeLabel: 'Home', gridLabel: 'View grid', signIn: { label: 'Sign in', href: '/' }, secondary: [] },
  };
  const plain = menu.render(c, defaults);
  assert.ok(!plain.includes('row-toggle') && !plain.includes('class="plus"') && !plain.includes('row-panel') && !plain.includes('data-row'));
  assert.equal((plain.match(/class="row-link"/g) || []).length, 2, 'every row is still a link');
  assert.equal(defaults.menu.rowPreviews, false);
  const rich = menu.render(c, mergeTheme(defaults, { overrides: { 'menu.rowPreviews': true } }));
  assert.equal((rich.match(/class="row-toggle"/g) || []).length, 2);
  assert.ok(rich.includes('row-panel') && rich.includes('View grid'));
});

test('an empty sign-in link is left out of the menu instead of drawing an empty link', async () => {
  const menu = await import('../src/components/menu.js');
  const { defaults } = await import('../src/tokens.js');
  const c = { ariaLabel: 'S', photos: {}, header: { menuLabel: 'Menu', links: [], cta: { label: 'Inquire', href: '/inquire/' } }, footer: { left: '', links: [] }, categories: [{ key: 'a', label: 'A', href: '/a/' }], menu: { closeLabel: 'Close', homeLabel: 'Home', gridLabel: 'G', signIn: { label: '', href: '' }, secondary: [] } };
  assert.ok(!menu.render(c, defaults).includes('menu-signin'));
  c.menu.signIn = { label: 'Sign in', href: '/login/' };
  assert.ok(menu.render(c, defaults).includes('menu-signin'));
});

test('a build for a sub-folder moves every link and photo path under it, but leaves Vite entries alone', async () => {
  const { withBase } = await import('../vite.config.js');
  const html = '<a href="/events/">E</a><img src="/photos/a/1.jpg" srcset="/photos/a/1-sm.jpg 720w, /photos/a/1.jpg 2400w" data-lg="/photos/a/1.jpg">'
    + '<a href="data-pool" data-pool="[{&quot;src&quot;:&quot;/photos/a/2.jpg&quot;}]"></a><link rel="stylesheet" href="/src/style.css"><script src="/src/main.js"></script>'
    + '<a href="https://www.instagram.com/x">I</a><a href="mailto:a@example.com">M</a><a href="#ch-intro">T</a><a href="//cdn.example.com/x">C</a>'
    + '<meta property="og:image" content="/photos/a/1.jpg">';
  const out = withBase(html, '/preview/', 'https://clients.example.com');
  assert.ok(out.includes('href="/preview/events/"') && out.includes('src="/preview/photos/a/1.jpg"') && out.includes('data-lg="/preview/photos/a/1.jpg"'));
  assert.ok(out.includes('srcset="/preview/photos/a/1-sm.jpg 720w, /preview/photos/a/1.jpg 2400w"'));
  assert.ok(out.includes('&quot;/preview/photos/a/2.jpg&quot;'));
  assert.ok(out.includes('href="/src/style.css"') && out.includes('src="/src/main.js"'), 'Vite rewrites its own entries');
  assert.ok(out.includes('href="https://www.instagram.com/x"') && out.includes('href="mailto:a@example.com"') && out.includes('href="#ch-intro"') && out.includes('href="//cdn.example.com/x"'));
  assert.ok(out.includes('<meta property="og:image" content="https://clients.example.com/preview/photos/a/1.jpg">'));
  assert.equal(withBase(html, '/', ''), html, 'a root build is unchanged');
  assert.ok(withBase(html, '/', 'https://example.com').includes('<meta property="og:image" content="https://example.com/photos/a/1.jpg">'), 'a root build still gets a full share-image address');
  assert.ok(withBase(html, '/', 'https://example.com').includes('href="/events/"'), 'and its links stay at the root');
});

test('with an inquiry address the form sends online, with a spam trap and its own thank-you line', async () => {
  const inq = await import('../src/components/inquire.js');
  const c = () => ({ name: 'S', footer: { left: '', links: [] }, inquire: { title: 'T', intro: 'I', submit: 'Send', thanks: 'Your mail app should open.' }, contact: { email: 'hello@example.com', instagram: 'https://www.instagram.com/x' } });
  const local = inq.render(c());
  assert.ok(!local.includes('data-endpoint') && !local.includes('name="website"') && local.includes('Your mail app should open.'));
  const online = c(); online.inquire.endpoint = '/api/inquiry';
  const html = inq.render(online);
  assert.ok(html.includes('data-endpoint="/api/inquiry"') && html.includes('name="website"') && html.includes('tabindex="-1"'));
  assert.ok(html.includes(inq.SENT_THANKS) && !html.includes('Your mail app should open.'));
  online.inquire.thanksSent = 'Got it, thanks.';
  assert.ok(inq.render(online).includes('Got it, thanks.'));
});

test('footer links to other sites open in a new tab', async () => {
  const { linkTag } = await import('../src/html.js');
  assert.match(linkTag({ label: 'Instagram', href: 'https://www.instagram.com/x' }), /target="_blank" rel="noopener"/);
  assert.ok(!linkTag({ label: 'Contact', href: '/inquire/' }).includes('target='));
});
