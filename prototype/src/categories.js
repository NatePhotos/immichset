// Adding and removing a category in site.json + photos.config.json, keeping every reference consistent.
import { RESERVED_KEYS } from './validate.js';

export const KEY_RE = /^[a-z0-9-]{1,40}$/;
export const titleCase = (s) => s.replace(/(^|-)([a-z0-9])/g, (_, a, b) => (a ? ' ' : '') + b.toUpperCase());

/** A new story page for a category: hero, zoom grid, a wide photo, two chapters and the end. */
export function scaffoldPage(key, next) {
  return {
    key,
    title: titleCase(key),
    next,
    chapters: [
      { id: 'intro', type: 'hero', name: 'Intro', style: 'photo', photo: `${key}:0`, title: titleCase(key), label: 'A new story' },
      { id: 'grid', type: 'zgrid', name: 'Overview', nav: false, label: 'A new story', text: 'Placeholder words. Write a sentence or two about this work.', cue: 'Scroll', photos: { from: key, start: 2, count: 12 } },
      { id: 'wide', type: 'wide', name: 'Opening', nav: false, photo: `${key}:5` },
      { id: 'first', type: 'chapter', name: 'First chapter', text: 'Placeholder words.', photos: { from: key, start: 0, count: 10 } },
      { id: 'second', type: 'chapter', name: 'Second chapter', text: 'Placeholder words.', photos: { from: key, start: 3, count: 10 } },
      { id: 'next', type: 'end', name: 'Next' },
    ],
  };
}

/** Returns an error message, or '' if the key can be used for a new category. */
export function checkNewKey(site, key) {
  if (!KEY_RE.test(key)) return 'Use lowercase letters, digits and dashes (up to 40).';
  if (RESERVED_KEYS.includes(key) || site.categories.some((c) => c.key === key) || site.pages.some((p) => p.key === key)) return 'That key is taken or reserved.';
  if (site.categories.length >= 12) return 'At most 12 categories.';
  return '';
}

/** Add a category: home word, menu row and footer follow from site.categories; the page and album entry are created here. */
export function addCategory(site, config, key) {
  const err = checkNewKey(site, key);
  if (err) throw new Error(err);
  site.categories.push({ key, label: titleCase(key), href: `/${key}/`, tagline: 'A new category', photo: 0 });
  config.categories[key] = { album: '', name: '' };
  const at = site.pages.findIndex((p) => p.key === 'about');
  site.pages.splice(at < 0 ? site.pages.length : at, 0, scaffoldPage(key, site.categories[0].key));
  return site;
}

/** Remove a category and everything that points at it. The last category cannot be removed. */
export function removeCategory(site, config, key) {
  if (site.categories.length < 2) throw new Error('Keep at least one category.');
  site.categories = site.categories.filter((c) => c.key !== key);
  delete config.categories[key];
  site.pages = site.pages.filter((p) => p.key !== key);
  const first = site.categories[0].key;
  for (const p of site.pages) if (p.next === key) p.next = first;
  if (site.home.defaultCategory === key) site.home.defaultCategory = first;
  if (site.home.intro) site.home.intro.photos = (site.home.intro.photos || []).filter((x) => x.category !== key);
  if (site.seo && String(site.seo.ogImage || '').split(':')[0] === key) site.seo.ogImage = '';
  for (const c of site.categories) if (c.menuFrom === key) delete c.menuFrom;
  // Pages that stay (About, other stories) may borrow this category's photos: point them at the first category.
  const repoint = (o) => {
    if (Array.isArray(o)) return o.forEach(repoint);
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string' && new RegExp(`^${key}:\\d+$`).test(v)) o[k] = `${first}:${v.split(':')[1]}`;
      else if (k === 'from' && v === key) o[k] = first;
      else repoint(v);
    }
  };
  repoint(site.pages);
  return site;
}

/**
 * Rewrites every pick of category `key`'s photos. `one(n)` gives the new number for a single pick (cover, hero,
 * 'key:n'); `many(n)` the new number inside a list (slideshow, hand-arranged rows, tile order), or null to drop it.
 * `start(n)` moves the first photo of automatic ranges.
 */
function remapRefs(site, key, { one, many, start = (n) => n }) {
  for (const c of site.categories || []) {
    if (c.key !== key) continue;
    if (Number.isInteger(c.photo)) c.photo = one(c.photo);
    if (Array.isArray(c.pool)) { c.pool = c.pool.map(many).filter((n) => n !== null); if (!c.pool.length) delete c.pool; }
  }
  for (const p of (site.home && site.home.intro && site.home.intro.photos) || []) if (p.category === key && Number.isInteger(p.index)) p.index = one(p.index);
  const walk = (o) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    if (o.from === key) {
      if (Number.isInteger(o.start)) o.start = start(o.start);
      if (Array.isArray(o.list)) o.list = o.list.map((n) => (Number.isInteger(n) ? many(n) : null));
    }
    if (Array.isArray(o.plan) && o.photos && o.photos.from === key) for (const r of o.plan) if (r && Array.isArray(r.photos)) r.photos = r.photos.map((n) => (Number.isInteger(n) ? many(n) : null));
    for (const [k, v] of Object.entries(o)) {
      const m = typeof v === 'string' && /^([a-z0-9-]+):(\d+)$/.exec(v);
      if (m && m[1] === key) o[k] = `${key}:${one(Number(m[2]))}`;
      else if (v && typeof v === 'object' && k !== 'plan') walk(v);
    }
  };
  walk(site.pages);
  if (site.seo) walk({ seo: site.seo });
  return site;
}

/**
 * After photo number `i` is removed from category `key`, keep every pick pointing at the same photo: numbers after
 * it move down one. A single pick of the removed photo moves to the next photo along (or the first, at the end);
 * in lists it is dropped. `left` is how many photos the category has now.
 */
export function shiftPhotoRefs(site, key, i, left) {
  const down = (n) => (n > i ? n - 1 : n);
  return remapRefs(site, key, {
    one: (n) => (n === i && n >= left ? 0 : down(n)),
    many: (n) => (n === i ? null : down(n)),
    start: down,
  });
}

/** The new position of every photo after moving photo `from` to position `to`. */
export const moveMap = (from, to) => (n) => (n === from ? to : from < to ? (n > from && n <= to ? n - 1 : n) : n >= to && n < from ? n + 1 : n);

/**
 * After photo `from` is moved to position `to`, keep every pick on the same photo. Automatic ranges keep their
 * place in the list, so they show the new order.
 */
export function movePhotoRefs(site, key, from, to) {
  const m = moveMap(from, to);
  return remapRefs(site, key, { one: m, many: m });
}
