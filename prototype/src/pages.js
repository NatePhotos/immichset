import { esc, pick, photoHero } from './html.js';
import * as header from './components/header.js';
import * as hero from './components/hero.js';
import * as intro from './components/intro.js';
import * as menu from './components/menu.js';
import * as story from './components/story.js';
import * as nav from './components/chapters-nav.js';
import * as lightbox from './components/lightbox.js';
import * as inquire from './components/inquire.js';
import * as stub from './components/stub.js';

export const components = [header, hero, intro, story, nav, lightbox, inquire, menu];

/** Names of every page the prototype links to. */
export function pageNames(c) {
  return ['home', ...c.categories.map((k) => k.key), ...c.header.links.map((l) => l.href.replace(/\//g, '')), c.header.cta.href.replace(/\//g, '')];
}

/** Images worth preloading for a page: the home background, or the story hero photo. */
export function preloadImages(name, c) {
  const first = (spec) => pick(c, spec)[0];
  if (name === 'home') {
    const cat = c.categories.find((k) => k.key === c.home.defaultCategory) || c.categories[0];
    const p = first(`${cat.key}:${cat.photo ?? 0}`);
    return p ? [p.src] : [];
  }
  const page = (c.pages || []).find((x) => x.key === name);
  const hero = page && page.chapters[0];
  if (photoHero(hero)) {
    const p = first(hero.photo || hero.props);
    return p ? [p.src] : [];
  }
  return [];
}

/** The two fonts every page needs first, plus the preloaded hero image. */
export function preloadTags(name, c) {
  const font = (f) => `<link rel="preload" as="font" type="font/woff2" href="/fonts/${f}" crossorigin>`;
  const imgs = preloadImages(name, c).map((h) => `<link rel="preload" as="image" href="${esc(h)}" fetchpriority="high">`);
  return [font('italiana-400.woff2'), font('hanken-grotesk-variable.woff2'), ...imgs].join('\n');
}

/** <title>, description and Open Graph tags for a page, from site.json (seo, and each page's own description). */
export function seoTags(name, c) {
  const seo = c.seo || {};
  const page = (c.pages || []).find((p) => p.key === name);
  const cat = c.categories.find((k) => k.key === name);
  let title;
  let desc;
  if (name === 'home') { title = seo.homeTitle || `${c.name} Photography`; desc = (c.home && c.home.description) || seo.description; }
  else {
    const base = name === 'inquire' ? c.inquire.title : page ? page.title : cat ? cat.label : name.charAt(0).toUpperCase() + name.slice(1);
    title = `${base}${seo.titleSuffix ?? ` · ${c.name}`}`;
    desc = (page && page.description) || (name === 'inquire' && c.inquire.description) || seo.description;
  }
  const og = seo.ogImage ? pick(c, seo.ogImage)[0] : null;
  const tags = [`<title>${esc(title)}</title>`];
  if (desc) tags.push(`<meta name="description" content="${esc(desc)}">`, `<meta property="og:description" content="${esc(desc)}">`, `<meta name="twitter:description" content="${esc(desc)}">`);
  tags.push(`<meta property="og:title" content="${esc(title)}">`, `<meta property="og:site_name" content="${esc(c.name)}">`, '<meta property="og:type" content="website">');
  if (og) tags.push(`<meta property="og:image" content="${esc(og.src)}">`, '<meta name="twitter:card" content="summary_large_image">');
  return tags.join('\n');
}

export function renderPage(name, c, t) {
  if (name === 'home') {
    return `${header.render(c, t, { tone: 'dark', home: true })}<main>${hero.render(c, t)}${intro.render(c, t)}</main>${menu.render(c, t)}`;
  }
  const page = (c.pages || []).find((p) => p.key === name);
  if (page) {
    const first = page.chapters[0];
    const tone = photoHero(first) ? 'dark' : 'light';
    return `${header.render(c, t, { tone })}${story.render(c, t, { page })}${nav.render(c, t, { page })}${lightbox.render(c, t)}${menu.render(c, t)}`;
  }
  if (name === 'inquire') return `${header.render(c, t, { tone: 'light' })}${inquire.render(c, t)}${menu.render(c, t)}`;
  const cat = c.categories.find((k) => k.key === name);
  const title = cat ? cat.label : name.charAt(0).toUpperCase() + name.slice(1);
  return `${header.render(c, t, { tone: 'light' })}${stub.render(c, t, { title, note: cat ? 'Story' : 'Page' })}${menu.render(c, t)}`;
}
