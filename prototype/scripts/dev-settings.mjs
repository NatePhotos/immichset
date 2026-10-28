// Dev-server only: endpoints behind the /settings/ page. Never imported by the build.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, rmdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { validateAll, RESERVED_KEYS } from '../src/validate.js';
import { FONTS } from '../src/tokens.js';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Only localhost, loopback, a bare IP or a .local name may be used as the host (guards DNS rebinding). */
export function hostAllowed(hostHeader) {
  const host = String(hostHeader || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host === '::1' || IPV4.test(host) || host.endsWith('.local');
}

/**
 * Same-origin check for the settings endpoints. Writes need an Origin that matches the Host the dev server was
 * reached on; reads may omit Origin (browsers leave it off same-origin GETs) but must not send a different one.
 */
export function requestAllowed({ method, origin, host }) {
  if (!hostAllowed(host)) return false;
  if (origin) {
    let o;
    try { o = new URL(origin); } catch { return false; }
    return o.host === host;
  }
  return method === 'GET';
}

export const SCAFFOLD_MARK = '<!-- scaffolded by settings -->';
const KEY = /^[a-z0-9-]{1,40}$/;

/** The page file a new category gets. Same shell as the other pages; the content comes from site.json. */
export function pageTemplate(key) {
  return `<!doctype html>
<html lang="en" data-page="${key}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<!--seo-->
<script>document.documentElement.classList.add('js')</script>
<!--preload-->
<!--tokens-->
</head>
<body>
${SCAFFOLD_MARK}
<!--app-->
<script type="module" src="/src/main.js"></script>
</body>
</html>
`;
}

/**
 * Keep the category page folders in step with site.json: create <key>/index.html for each new category, and remove
 * folders this tool created for categories that no longer exist. Only ever touches <root>/<key>/index.html.
 */
export function syncCategoryPages(root, site) {
  const keys = new Set((site.categories || []).map((c) => c.key));
  const pageKeys = new Set((site.pages || []).map((p) => p.key));
  const created = [];
  const removed = [];
  for (const key of keys) {
    if (!KEY.test(key) || RESERVED_KEYS.includes(key)) continue;
    const file = join(root, key, 'index.html');
    if (!existsSync(file)) { mkdirSync(join(root, key), { recursive: true }); writeFileSync(file, pageTemplate(key)); created.push(key); }
  }
  for (const name of readdirSync(root)) {
    if (!KEY.test(name) || RESERVED_KEYS.includes(name) || keys.has(name) || pageKeys.has(name)) continue;
    const file = join(root, name, 'index.html');
    if (existsSync(file) && readFileSync(file, 'utf8').includes(SCAFFOLD_MARK)) {
      rmSync(file);
      try { rmdirSync(join(root, name)); } catch { /* not empty: leave it */ }
      removed.push(name);
    }
  }
  return { created, removed };
}

const FILES = { site: 'content/site.json', theme: 'content/theme.json', config: 'content/photos.config.json' };

export function settingsPlugin(root) {
  const read = (f, fb) => (existsSync(join(root, f)) ? JSON.parse(readFileSync(join(root, f), 'utf8')) : fb);
  const send = (res, code, body) => {
    res.statusCode = code;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  };
  const body = (req) =>
    new Promise((resolve, reject) => {
      let data = '';
      req.on('data', (d) => { data += d; if (data.length > 2e6) { reject(new Error('too large')); req.destroy(); } });
      req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { reject(e); } });
    });
  const snapshot = () => {
    const photos = read('content/photos.json', {});
    const slim = Object.fromEntries(Object.entries(photos).map(([k, list]) => [k, list.map((p) => ({ src: p.src, sm: p.sm ? p.sm.src : p.src }))]));
    const haveConfig = existsSync(join(root, FILES.config));
    return {
      site: read(FILES.site, {}),
      theme: read(FILES.theme, {}),
      config: haveConfig ? read(FILES.config, {}) : read('content/photos.config.example.json', {}),
      configIsExample: !haveConfig,
      photos: slim,
      fonts: Object.keys(FONTS),
    };
  };
  return {
    name: 'dev-settings',
    apply: 'serve', // never part of a build
    configureServer(server) {
      server.middlewares.use('/__settings', async (req, res) => {
        if (!requestAllowed({ method: req.method, origin: req.headers.origin, host: req.headers.host })) return send(res, 403, { ok: false, error: 'Forbidden origin' });
        try {
          if (req.method === 'GET') return send(res, 200, snapshot());
          if (req.method !== 'POST') return send(res, 405, { ok: false });
          const b = await body(req);
          const { errors, ok } = validateAll(b);
          if (!ok) return send(res, 422, { ok: false, errors });
          for (const k of Object.keys(FILES)) if (b[k] !== undefined) writeFileSync(join(root, FILES[k]), JSON.stringify(b[k], null, 2) + '\n');
          const pages = b.site ? syncCategoryPages(root, b.site) : { created: [], removed: [] };
          server.ws.send({ type: 'custom', event: 'content-changed' });
          return send(res, 200, { ok: true, pages });
        } catch (e) {
          return send(res, 400, { ok: false, error: String(e.message || e) });
        }
      });
      server.middlewares.use('/__pull', (req, res) => {
        if (req.method !== 'POST' || !requestAllowed({ method: req.method, origin: req.headers.origin, host: req.headers.host })) return send(res, 403, { ok: false, error: 'Forbidden' });
        const p = spawn(process.execPath, ['scripts/pull-photos.mjs'], { cwd: root });
        let out = '';
        p.stdout.on('data', (d) => (out += d));
        p.stderr.on('data', (d) => (out += d));
        p.on('close', (code) => { if (code === 0) server.ws.send({ type: 'custom', event: 'content-changed' }); send(res, 200, { ok: code === 0, code, output: out.slice(-4000) }); });
      });
    },
  };
}
