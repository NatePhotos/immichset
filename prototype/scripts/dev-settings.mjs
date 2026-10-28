// Dev-server only: endpoints behind the /settings/ page. Never imported by the build.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, rmdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { validateAll, RESERVED_KEYS } from '../src/validate.js';
import { FONTS } from '../src/tokens.js';
import { storeUpload } from './photo-files.mjs';
import { shiftPhotoRefs, movePhotoRefs } from '../src/categories.js';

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

export const MAX_UPLOAD = 60e6; // bytes per photo

/** Photo keys an upload may go to: the categories in site.json and photos.config.json. */
export function uploadKeys(site, config) {
  return new Set([...((site && site.categories) || []).map((c) => c.key), ...Object.keys((config && config.categories) || {})].filter((k) => KEY.test(k)));
}

/** A unique file name for an upload, e.g. u-20261028-153012-a1b2. */
export function uploadName(now = new Date(), rand = Math.random()) {
  const d = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `u-${d}-${rand.toString(36).slice(2, 6).replace(/[^a-z0-9]/g, '0').padEnd(4, '0')}`;
}

/** Removes one photo from a photos.json object. Returns { entry, index } or null. */
export function removePhoto(photos, key, src) {
  const list = photos[key] || [];
  const index = list.findIndex((p) => p.src === src);
  return index < 0 ? null : { entry: list.splice(index, 1)[0], index };
}

/** Moves photo `from` to position `to` in a category's list. Returns false if either is out of range. */
export function movePhoto(photos, key, from, to) {
  const list = photos[key] || [];
  if (![from, to].every((n) => Number.isInteger(n) && n >= 0 && n < list.length) || from === to) return false;
  list.splice(to, 0, list.splice(from, 1)[0]);
  return true;
}

/** Remembers a removed Immich photo in photos.config.json so the next pull skips it. */
export function excludePhoto(config, key, id) {
  const c = config && config.categories && config.categories[key];
  if (!c || !id || id === 'upload') return false;
  c.exclude = [...new Set([...(c.exclude || []), id])];
  return true;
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
  const raw = (req, max) =>
    new Promise((resolve, reject) => {
      const parts = [];
      let n = 0;
      req.on('data', (d) => { n += d.length; if (n > max) { reject(new Error('That photo is too large (60 MB limit).')); req.destroy(); } else parts.push(d); });
      req.on('end', () => resolve(Buffer.concat(parts)));
      req.on('error', reject);
    });
  const writePhotos = (photos) => writeFileSync(join(root, 'content/photos.json'), JSON.stringify(photos, null, 2) + '\n');
  const snapshot = () => {
    const photos = read('content/photos.json', {});
    const slim = Object.fromEntries(Object.entries(photos).map(([k, list]) => [k, list.map((p) => ({ src: p.src, sm: p.sm ? p.sm.src : p.src, w: p.w, h: p.h, ...(p.uploaded ? { uploaded: true } : {}) }))]));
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
      // One photo per request, sent as the raw file body: POST /__upload?cat=<key>
      server.middlewares.use('/__upload', async (req, res) => {
        if (req.method !== 'POST' || !requestAllowed({ method: req.method, origin: req.headers.origin, host: req.headers.host })) return send(res, 403, { ok: false, error: 'Forbidden' });
        try {
          const key = new URL(req.url, 'http://x').searchParams.get('cat') || '';
          if (!uploadKeys(read(FILES.site, {}), read(FILES.config, {})).has(key)) return send(res, 422, { ok: false, error: `Unknown category “${key}”. Save the new category first.` });
          const buf = await raw(req, MAX_UPLOAD);
          if (!buf.length) return send(res, 422, { ok: false, error: 'Empty file.' });
          mkdirSync(join(root, 'public/photos', key), { recursive: true });
          const entry = storeUpload(root, key, uploadName(), buf);
          const photos = read('content/photos.json', {});
          (photos[key] ||= []).push(entry);
          writePhotos(photos);
          return send(res, 200, { ok: true, index: photos[key].length - 1, photo: { src: entry.src, sm: entry.sm ? entry.sm.src : entry.src, uploaded: true } });
        } catch (e) {
          return send(res, 400, { ok: false, error: String(e.message || e) });
        }
      });
      // Removes any photo (uploaded or pulled). Pulled ones are added to the album's exclude list so a pull skips them,
      // and picks in site.json that point at later photos are moved down one so they keep showing the same photo.
      server.middlewares.use('/__photo-remove', async (req, res) => {
        if (req.method !== 'POST' || !requestAllowed({ method: req.method, origin: req.headers.origin, host: req.headers.host })) return send(res, 403, { ok: false, error: 'Forbidden' });
        try {
          const { cat, src } = await body(req);
          const key = String(cat);
          const photos = read('content/photos.json', {});
          const gone = removePhoto(photos, key, String(src));
          if (!gone) return send(res, 404, { ok: false, error: 'That photo is not in the list any more. Reload the page.' });
          writePhotos(photos);
          for (const f of [gone.entry.src, gone.entry.sm && gone.entry.sm.src]) if (f && /^\/photos\/[a-z0-9-]+\/[a-z0-9-]+(-sm)?\.jpg$/.test(f)) rmSync(join(root, 'public', f), { force: true });
          let excluded = null;
          if (!gone.entry.uploaded && existsSync(join(root, FILES.config))) {
            const config = read(FILES.config, {});
            if (excludePhoto(config, key, gone.entry.id)) { writeFileSync(join(root, FILES.config), JSON.stringify(config, null, 2) + '\n'); excluded = gone.entry.id; }
          }
          const site = read(FILES.site, null);
          if (site) writeFileSync(join(root, FILES.site), JSON.stringify(shiftPhotoRefs(site, key, gone.index, photos[key].length), null, 2) + '\n');
          return send(res, 200, { ok: true, index: gone.index, left: photos[key].length, excluded });
        } catch (e) {
          return send(res, 400, { ok: false, error: String(e.message || e) });
        }
      });
      // Reorders a category's photos; picks in site.json follow the photo they point at.
      server.middlewares.use('/__photo-move', async (req, res) => {
        if (req.method !== 'POST' || !requestAllowed({ method: req.method, origin: req.headers.origin, host: req.headers.host })) return send(res, 403, { ok: false, error: 'Forbidden' });
        try {
          const { cat, from, to } = await body(req);
          const key = String(cat);
          const photos = read('content/photos.json', {});
          if (!movePhoto(photos, key, from, to)) return send(res, 422, { ok: false, error: 'That move is out of range. Reload the page.' });
          writePhotos(photos);
          const site = read(FILES.site, null);
          if (site) writeFileSync(join(root, FILES.site), JSON.stringify(movePhotoRefs(site, key, from, to), null, 2) + '\n');
          return send(res, 200, { ok: true });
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
