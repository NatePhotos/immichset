import { esc, pick } from './html.js';
import * as header from './components/header.js';
import * as hero from './components/hero.js';
import * as intro from './components/intro.js';
import * as menu from './components/menu.js';
import * as story from './components/story.js';
import * as nav from './components/chapters-nav.js';
import * as inquire from './components/inquire.js';
import * as stub from './components/stub.js';

export const components = [header, hero, intro, story, nav, inquire, menu];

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
  if (hero && hero.type === 'hero' && hero.style !== 'props') {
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

export function renderPage(name, c, t) {
  if (name === 'home') {
    return `${header.render(c, t, { tone: 'dark' })}<main>${hero.render(c, t)}${intro.render(c, t)}</main>${menu.render(c, t)}`;
  }
  const page = (c.pages || []).find((p) => p.key === name);
  if (page) {
    const first = page.chapters[0];
    const tone = first.type === 'hero' && first.style !== 'props' ? 'dark' : 'light';
    return `${header.render(c, t, { tone })}${story.render(c, t, { page })}${nav.render(c, t, { page })}${menu.render(c, t)}`;
  }
  if (name === 'inquire') return `${header.render(c, t, { tone: 'light' })}${inquire.render(c, t)}${menu.render(c, t)}`;
  const cat = c.categories.find((k) => k.key === name);
  const title = cat ? cat.label : name.charAt(0).toUpperCase() + name.slice(1);
  return `${header.render(c, t, { tone: 'light' })}${stub.render(c, t, { title, note: cat ? 'Story' : 'Page' })}${menu.render(c, t)}`;
}
