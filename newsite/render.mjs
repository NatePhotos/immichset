/* Rendering the new website's pages on the server, from the saved content and design, using the site's own page
   code (prototype/src) and the page template and scripts built on the Mac (newsite/bundle). */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { fillShell } from '../prototype/src/shell.js';
import { pageNames } from '../prototype/src/pages.js';
import { defaults, mergeTheme } from '../prototype/src/tokens.js';

export const BUNDLE_DIR = fileURLToPath(new URL('./bundle/', import.meta.url));

/** The built template, scripts and styles: { version, files, shell }, or null when no bundle is installed. */
export function loadBundle(dir = BUNDLE_DIR) {
  const man = join(dir, 'manifest.json');
  if (!existsSync(man)) return null;
  const m = JSON.parse(readFileSync(man, 'utf8'));
  return { dir, version: m.version, files: m.files, shell: readFileSync(join(dir, 'shell.html'), 'utf8') };
}

/** The content as the page code expects it: site.json with the photo lists alongside. */
export const contentOf = (state) => ({ ...state.site, photos: state.photos || {} });

/**
 * Every page, as Map(name -> html). opts as fillShell: base (folder), origin (full address), noindex, inquiry.
 * `home` is the address root; other pages are folders named after them.
 */
export function renderPages(state, bundle, opts = {}) {
  if (!bundle) throw new Error('The new website files are not installed (newsite/bundle).');
  if (!state || !state.site) throw new Error('There is no new website content yet.');
  const c = contentOf(state);
  const theme = state.theme || {};
  const tokens = mergeTheme(defaults, theme);
  const out = new Map();
  for (const name of pageNames(c)) out.set(name, fillShell(bundle.shell, name, c, tokens, theme, opts));
  return out;
}

/** One page, or null if the site has no page by that name. */
export function renderOne(state, bundle, name, opts = {}) {
  const pages = renderPages(state, bundle, opts);
  return pages.get(name) ?? null;
}

/** The page name for a path inside the site ('' -> home, 'events/' -> events), or null if it isn't a page. */
export function pageFor(rest, names) {
  const m = /^(?:([a-z0-9-]+)\/?)?(?:index\.html)?$/.exec(rest);
  if (!m) return null;
  const name = m[1] || 'home';
  return names.includes(name) ? name : null;
}

/* ---- the files every live site needs besides its pages ---- */
export const NOT_FOUND_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Page not found</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#161412;color:#f4efe8;font:16px/1.5 system-ui,sans-serif;text-align:center}a{color:inherit}</style>
</head><body><div><p>That page isn’t here.</p><p><a href="/">Back to the home page</a></p></div></body></html>
`;
const xmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

/** robots.txt: everything may be indexed except the old site under /site/. */
export const robotsTxt = (origin) => `User-agent: *\nAllow: /\nDisallow: /site/\nSitemap: ${origin}/sitemap.xml\n`;

/** sitemap.xml: the home page, then every other page folder in alphabetical order. */
export function sitemapXml(origin, names) {
  const rest = names.filter((n) => n !== 'home').map((n) => `${n}/`).sort();
  return ['<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `<url><loc>${xmlEsc(origin)}/</loc></url>`, ...rest.map((p) => `<url><loc>${xmlEsc(origin)}/${xmlEsc(p)}</loc></url>`), '</urlset>', ''].join('\n');
}

/** Every photo a set of pages uses, as { cat, file }, from their HTML (attributes, srcsets and the slideshow lists). */
export function photosUsed(htmls) {
  const seen = new Map();
  for (const html of htmls) for (const m of html.matchAll(/\/photos\/([a-z0-9][a-z0-9-]{0,39})\/([A-Za-z0-9][A-Za-z0-9-]{0,79}\.jpg)/g)) seen.set(`${m[1]}/${m[2]}`, { cat: m[1], file: m[2] });
  return [...seen.values()];
}
