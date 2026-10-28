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
  return site;
}
