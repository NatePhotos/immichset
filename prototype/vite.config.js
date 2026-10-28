import { defineConfig } from 'vite';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokens, cssVars } from './src/tokens.js';
import { renderPage, pageNames, preloadTags } from './src/pages.js';

const root = dirname(fileURLToPath(import.meta.url));
const readJson = (f, fallback) => (existsSync(resolve(root, f)) ? JSON.parse(readFileSync(resolve(root, f), 'utf8')) : fallback);
const load = () => ({ ...readJson('content/site.json'), photos: readJson('content/photos.json', {}) });

// Renders the components into each page at build/dev time, so the page is complete without JS.
function renderPlugin() {
  return {
    name: 'render-pages',
    configureServer(server) {
      server.watcher.add([resolve(root, 'content'), resolve(root, 'src')]);
      server.watcher.on('change', (f) => {
        if (f.endsWith('.json') || f.includes('/src/components/') || f.endsWith('tokens.js') || f.endsWith('pages.js')) {
          server.ws.send({ type: 'full-reload' });
        }
      });
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const name = /data-page="([\w-]+)"/.exec(html)?.[1] || 'home';
        const c = load();
        return html
          .replace('<!--preload-->', preloadTags(name, c))
          .replace('<!--tokens-->', `<style id="tokens">${cssVars(tokens)}</style>`)
          .replace('<!--app-->', renderPage(name, c, tokens));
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
  plugins: [renderPlugin()],
  build: { rollupOptions: { input } },
});
