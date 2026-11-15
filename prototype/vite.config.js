import { defineConfig } from 'vite';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaults, mergeTheme, cssVars } from './src/tokens.js';
import { settingsPlugin } from './scripts/dev-settings.mjs';
import { renderPage, pageNames, preloadTags, seoTags } from './src/pages.js';

const root = dirname(fileURLToPath(import.meta.url));
const readJson = (f, fallback) => (existsSync(resolve(root, f)) ? JSON.parse(readFileSync(resolve(root, f), 'utf8')) : fallback);
// Where the built site will live, set when building a copy for somewhere other than a domain root:
//   SITE_BASE=/preview/          the folder it is served from (links and photos are rewritten to match)
//   SITE_ORIGIN=https://...      the address, so share previews get a full image URL
//   SITE_NOINDEX=1               asks search engines to stay away
//   SITE_INQUIRY_URL=/api/inquiry  the form sends there instead of opening the visitor's mail app
const SITE = {
  base: process.env.SITE_BASE || '/',
  origin: (process.env.SITE_ORIGIN || '').replace(/\/+$/, ''),
  noindex: !!process.env.SITE_NOINDEX,
  inquiry: process.env.SITE_INQUIRY_URL || '',
};
const load = () => {
  const c = { ...readJson('content/site.json'), photos: readJson('content/photos.json', {}) };
  if (SITE.inquiry) c.inquire = { ...c.inquire, endpoint: SITE.inquiry };
  return c;
};

/** Root-relative links and file paths in a rendered page, moved under the base folder. Vite's own /src/ entries are left for Vite. */
export function withBase(html, base = SITE.base, origin = SITE.origin) {
  const pre = String(base).replace(/\/+$/, '');
  if (!pre) return html;
  let out = html
    .replace(/(\s(?:href|src|data-src|data-lg|poster|content)=")\/(?!\/|src\/|@)/g, `$1${pre}/`)
    .replace(/(\ssrcset=")([^"]*)"/g, (m, a, v) => `${a}${v.replace(/(^|,\s*)\/(?!\/)/g, `$1${pre}/`)}"`)
    .replace(/&quot;\/(photos|fonts)\//g, `&quot;${pre}/$1/`);
  // share previews need a full address for the image
  if (origin) out = out.replace(/(<meta (?:property="og:image"|name="twitter:image") content=")\//g, `$1${origin}/`);
  return out;
}

// Renders the components into each page at build/dev time, so the page is complete without JS.
function renderPlugin() {
  return {
    name: 'render-pages',
    configureServer(server) {
      server.watcher.add([resolve(root, 'content'), resolve(root, 'src')]);
      // Content edits reload the site pages (not the settings page, which would lose its form state).
      server.watcher.on('change', (f) => {
        if (f.endsWith('site.json') || f.endsWith('photos.json') || f.endsWith('theme.json')) server.ws.send({ type: 'custom', event: 'content-changed' });
      });
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const name = /data-page="([\w-]+)"/.exec(html)?.[1] || 'home';
        const c = load();
        const tokens = mergeTheme(defaults, readJson('content/theme.json', {}));
        const seo = seoTags(name, c) + (SITE.noindex ? '\n<meta name="robots" content="noindex, nofollow">' : '')
          + (SITE.origin ? `\n<meta property="og:url" content="${SITE.origin}${SITE.base.replace(/\/+$/, '')}/${name === 'home' ? '' : `${name}/`}">` : '');
        return withBase(html
          .replace('<!--seo-->', seo)
          .replace('<!--preload-->', preloadTags(name, c))
          // The stylesheet is linked in the head (not imported by main.js), so it is applied before the page is first drawn.
          // Loaded by the script instead, links flash in the browser's own colours (purple when visited) on each page load.
          .replace('<!--tokens-->', `<style id="tokens">${cssVars(tokens)}</style>\n<link rel="stylesheet" href="/src/style.css">`)
          .replace('<!--app-->', renderPage(name, c, tokens)));
      },
    },
  };
}

const c = readJson('content/site.json');
const input = Object.fromEntries(
  pageNames(c).map((n) => [n, resolve(root, n === 'home' ? 'index.html' : `${n}/index.html`)]),
);

export default defineConfig({
  root,
  base: SITE.base,
  plugins: [renderPlugin(), settingsPlugin(root)],
  build: { rollupOptions: { input } },
});
