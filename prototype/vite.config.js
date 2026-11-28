import { defineConfig } from 'vite';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaults, mergeTheme } from './src/tokens.js';
import { settingsPlugin } from './scripts/dev-settings.mjs';
import { pageNames } from './src/pages.js';
import { fillShell } from './src/shell.js';
export { withBase } from './src/shell.js';

const root = dirname(fileURLToPath(import.meta.url));
const readJson = (f, fallback) => (existsSync(resolve(root, f)) ? JSON.parse(readFileSync(resolve(root, f), 'utf8')) : fallback);
// Where the built site will live, set when building a copy for somewhere other than a domain root:
//   SITE_BASE=/preview/          the folder it is served from (links and photos are rewritten to match)
//   SITE_ORIGIN=https://...      the address, so share previews get a full image URL
//   SITE_NOINDEX=1               asks search engines to stay away
//   SITE_INQUIRY_URL=/api/inquiry  the form sends there instead of opening the visitor's mail app
//   SHELL_ONLY=1                 builds just the content-free page shell, scripts and styles (scripts/build-bundle.sh)
const SHELL_ONLY = !!process.env.SHELL_ONLY;
const SITE = {
  base: process.env.SITE_BASE || '/',
  origin: (process.env.SITE_ORIGIN || '').replace(/\/+$/, ''),
  noindex: !!process.env.SITE_NOINDEX,
  inquiry: process.env.SITE_INQUIRY_URL || '',
};
const load = () => ({ ...readJson('content/site.json'), photos: readJson('content/photos.json', {}) });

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
        // The stylesheet is linked in the head (not imported by main.js), so it is applied before the page is first drawn.
        // Loaded by the script instead, links flash in the browser's own colours (purple when visited) on each page load.
        const shell = html.replace('<!--tokens-->', '<!--tokens-->\n<link rel="stylesheet" href="/src/style.css">');
        if (SHELL_ONLY) return shell; // the markers stay for the gallery app to fill
        const name = /data-page="([\w-]+)"/.exec(html)?.[1] || 'home';
        const theme = readJson('content/theme.json', {});
        return fillShell(shell, name, load(), mergeTheme(defaults, theme), theme, SITE);
      },
    },
  };
}

const c = readJson('content/site.json');
const input = SHELL_ONLY
  ? { shell: resolve(root, 'index.html') }
  : Object.fromEntries(pageNames(c).map((n) => [n, resolve(root, n === 'home' ? 'index.html' : `${n}/index.html`)]));

export default defineConfig({
  root,
  // the bundle uses paths relative to itself, so the gallery app can serve it from any folder
  base: SHELL_ONLY ? './' : SITE.base,
  plugins: [renderPlugin(), settingsPlugin(root)],
  // a shell-only build copies no photos; the bundle script picks out the fonts and logo itself
  publicDir: SHELL_ONLY ? false : 'public',
  build: { rollupOptions: { input } },
});
