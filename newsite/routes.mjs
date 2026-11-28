/* The new website in the admin: its saved content (status, one-time import, export), its photo files, and a
   preview of the draft at /admin/newsite-preview/. server.mjs hands over its helpers; every /api/admin route is
   already behind the admin check, and the preview checks it itself. */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, extname } from 'node:path';
import { createNewSiteStore, StaleError, InputError } from './store.mjs';
import { createPhotoFiles, checkPhotos, CAT, FILE, SRC } from './photos.mjs';
import { loadBundle, renderOne, renderPages, contentOf, pageFor, NOT_FOUND_PAGE, robotsTxt, sitemapXml, photosUsed } from './render.mjs';
import { validateAll } from '../prototype/src/validate.js';
import { pageNames } from '../prototype/src/pages.js';
import { movePhoto, removePhoto, excludePhoto, uploadName } from '../prototype/src/photo-list.js';
import { shiftPhotoRefs, movePhotoRefs } from '../prototype/src/categories.js';

export const PREVIEW = '/admin/newsite-preview';
export const SHARE = '/preview';                  /* the share-by-link copy of the draft */
export const EDITOR = '/admin/newsite';           /* the settings page (…/settings/) and the page code it imports (…/src/) */
const PROTO = fileURLToPath(new URL('../prototype/', import.meta.url));
const SETTINGS_FILES = new Set(['index.html', 'settings.js', 'settings.css']);
const SRC_FILE = /^(?:components\/)?[a-z][a-z0-9-]*\.js$/;
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PHOTO_MAX = 40 * 1024 * 1024;
const CONTENT_MAX = 4 * 1024 * 1024;
const ORIGINAL_MAX = 200 * 1024 * 1024;   /* a camera original, RAW included */

/** Every photo file the photo lists point at, as { cat, file } (full and small copies). */
export function filesOf(photos) {
  const out = [];
  for (const list of Object.values(photos || {})) for (const p of list || []) {
    for (const src of [p && p.src, p && p.sm && p.sm.src]) {
      const m = SRC.exec(String(src || ''));
      if (m) out.push({ cat: m[1], file: m[2] });
    }
  }
  return out;
}

/**
 * A pull's result for one category: the photos kept in their places (uploads always, album photos still in the album),
 * the album photos to add on the end, and the places of the ones that left (highest first, for shifting picks).
 * `album` is the album's images in pull order, already without removed ones and capped at the category's maximum.
 */
export function planPull(before, album) {
  const want = new Set(album.map((a) => a.id));
  const keep = [], removed = [];
  (before || []).forEach((p, i) => { if (p.uploaded || want.has(p.id)) keep.push(p); else removed.push(i); });
  const have = new Set((before || []).map((p) => p.id));
  const add = album.filter((a) => !have.has(a.id));
  return { keep, add, removed: removed.reverse() };
}

export function createNewSite({ db, cfg, json, readJson, adminOk, originOk, immichImage = null, bundleDir,
                                albumAssets = null, immich = null, canUpload = () => false }) {
  const store = createNewSiteStore(db);
  const photos = createPhotoFiles(cfg.dataDir);
  const bundle = loadBundle(bundleDir);
  const readBody = async (req, limit) => {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > limit) throw new InputError('That is too large'); chunks.push(c); }
    return Buffer.concat(chunks);
  };
  const missingFiles = (st) => filesOf(st.photos).filter((f) => !photos.has(f.cat, f.file));

  /* an album photo that isn't in the data folder yet: Immich's preview, kept here from now on */
  async function photoBytes(cat, file) {
    const buf = photos.read(cat, file);
    if (buf) return buf;
    const id = file.replace(/(-sm)?\.jpg$/, '');
    if (!immichImage || !UUID.test(id)) return null;
    const b = await immichImage(id);
    if (!b) return null;
    try { photos.write(cat, file, b); } catch {}
    return b;
  }

  /**
   * The new website as files for Cloudflare Pages, rendered from the saved content: every page, a 404 page,
   * robots.txt, sitemap.xml, the bundle's scripts/styles/fonts/logo, and exactly the photos the pages use.
   * Returns null when nothing has been imported (Publish then falls back to the folder built on the Mac).
   * Fails, naming the photo, if a photo can't be found. The revision built is kept for markPublished.
   */
  let builtRev = null, builtState = null;
  async function files({ origin, inquiry }) {
    const st = store.state();
    if (st.empty) return null;
    if (!bundle) throw new Error('The new website files are not installed (newsite/bundle).');
    const o = String(origin || '').replace(/\/+$/, '');
    const pages = renderPages(st, bundle, { base: '/', origin: o, inquiry });
    const out = new Map();
    for (const [name, html] of pages) out.set(name === 'home' ? 'index.html' : `${name}/index.html`, Buffer.from(html));
    out.set('404.html', Buffer.from(NOT_FOUND_PAGE));
    out.set('robots.txt', Buffer.from(robotsTxt(o)));
    out.set('sitemap.xml', Buffer.from(sitemapXml(o, [...pages.keys()])));
    for (const f of bundle.files) if (f !== 'shell.html' && f !== 'manifest.json') out.set(f, readFileSync(join(bundle.dir, f)));
    for (const { cat, file } of photosUsed([...pages.values()])) {
      const b = await photoBytes(cat, file);
      if (!b) throw new Error(`The photo ${cat}/${file} is missing; pull or upload it again`);
      out.set(`photos/${cat}/${file}`, b);
    }
    builtRev = st.rev;
    builtState = st;
    return out;
  }
  async function sendOriginal(cat, src, filename, buf) {
    if (!immich || !canUpload()) return { ok: false, code: 503, error: 'Immich has no write key, so photos stay on the website only' };
    const st = store.state();
    const album = st.config && st.config.categories && st.config.categories[cat] && st.config.categories[cat].album;
    if (!UUID.test(String(album || ''))) return { ok: false, code: 422, error: `“${cat}” has no Immich album set` };
    const entry = (st.photos[cat] || []).find((p) => p.src === src && p.uploaded);
    if (!entry) return { ok: false, code: 404, error: 'That upload is not in the list any more' };
    if (UUID.test(String(entry.id || ''))) return { ok: true, assetId: entry.id, already: true };
    if (!buf.length) return { ok: false, code: 400, error: 'Empty file' };
    const when = new Date().toISOString();
    const form = new FormData();
    form.append('deviceAssetId', `website-${src.split('/').pop()}`);
    form.append('deviceId', 'immichset-website');
    form.append('fileCreatedAt', when);
    form.append('fileModifiedAt', when);
    form.append('filename', filename);
    form.append('assetData', new Blob([buf]), filename);
    const r = await immich('/api/assets', { write: true, method: 'POST', body: form, signal: AbortSignal.timeout(120_000) });
    if (!r.ok) return { ok: false, code: 502, error: `Immich upload ${r.status}` };
    const asset = await r.json();
    const r2 = await immich(`/api/albums/${album}/assets`, { write: true, method: 'PUT', signal: AbortSignal.timeout(120_000),
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: [asset.id] }) });
    if (!r2.ok) return { ok: false, code: 502, error: `Immich album add ${r2.status}` };
    const fresh = store.state();
    const photosDoc = structuredClone(fresh.photos);
    const e = (photosDoc[cat] || []).find((p) => p.src === src);
    if (e) { e.id = asset.id; store.save({ photos: photosDoc }, null); }
    return { ok: true, assetId: asset.id };
  }

  /** Called after a publish that included the new website went through: records what is live, and keeps a copy for restoring. */
  function markPublished(deploymentId) {
    if (builtRev === null) return;
    store.setMeta({ publishedRev: builtRev, publishedAt: Date.now() });
    if (deploymentId && builtState) store.saveVersion(deploymentId, builtState);
  }
  /** Called after an earlier version was put back live: its content becomes the saved content again. Returns false if
      that version has no copy (it was published before versions were kept, or by the Mac). */
  function restoreVersion(deploymentId) {
    const v = store.getVersion(deploymentId);
    if (!v || !v.site) return false;
    const rev = store.save({ site: v.site, theme: v.theme, config: v.config, photos: v.photos }, null);
    store.setMeta({ publishedRev: rev, publishedAt: Date.now() });
    return true;
  }

  function status() {
    const st = store.state();
    return {
      empty: st.empty, rev: st.rev, importedAt: st.importedAt, publishedRev: st.publishedRev,
      dirty: !st.empty && st.rev !== st.publishedRev,
      bundle: bundle ? bundle.version : null,
      pages: st.empty ? [] : pageNames(contentOf(st)),
      photos: Object.fromEntries(Object.entries(st.photos || {}).map(([k, l]) => [k, (l || []).length])),
      missing: st.empty ? 0 : missingFiles(st).length,
      preview: `${PREVIEW}/`,
    };
  }

  async function admin(req, res, path, url) {
    const m = req.method;
    const rest = path.slice('/api/admin/newsite'.length).replace(/^\/|\/$/g, '');
    if (m !== 'GET' && m !== 'HEAD' && !originOk(req)) return json(res, 403, { error: 'Request came from somewhere else' });
    try {
      if (rest === '' && m === 'GET') {
        const st = store.state();
        return json(res, 200, { ...status(), content: st.empty ? null : { site: st.site, theme: st.theme, config: st.config, photos: st.photos } });
      }

      /* the content from the Mac, once (again only with ?replace=1); photo files follow with PUT …/photo */
      if (rest === 'import' && m === 'POST') {
        const st = store.state();
        if (!st.empty && url.searchParams.get('replace') !== '1') return json(res, 409, { error: 'There is already new website content here. Add ?replace=1 to replace it.' });
        const b = await readJson(req, CONTENT_MAX);
        const v = validateAll({ site: b.site, theme: b.theme, config: b.config });
        const photoErrs = checkPhotos(b.photos);
        if (!b.site || !b.theme || !b.config || !v.ok || photoErrs.length)
          return json(res, 422, { error: 'The content did not pass its checks', errors: { ...v.errors, ...Object.fromEntries(photoErrs.map((e, i) => [`photos.${i}`, e])) } });
        const rev = store.save({ site: b.site, theme: b.theme, config: b.config, photos: b.photos }, null, { importedAt: Date.now() });
        return json(res, 200, { ok: true, rev, missing: missingFiles(store.state()) });
      }

      /* the editor's Save: words, design and photo sources, checked, against the revision it was loaded at */
      if (rest === '' && m === 'PUT') {
        const b = await readJson(req, CONTENT_MAX);
        const v = validateAll({ site: b.site, theme: b.theme, config: b.config });
        if (!b.site || !b.theme || !b.config) return json(res, 400, { ok: false, error: 'Send the site, theme and config together' });
        if (!v.ok) return json(res, 422, { ok: false, errors: v.errors });
        const rev = store.save({ site: b.site, theme: b.theme, config: b.config }, Number(req.headers['x-newsite-rev']));
        return json(res, 200, { ok: true, rev });
      }

      /* reorder or remove a photo: the list and every pick pointing into it change together, in one save */
      if ((rest === 'photo-move' || rest === 'photo-remove') && m === 'POST') {
        const b = await readJson(req);
        const st = store.state();
        if (st.empty) return json(res, 409, { ok: false, error: 'There is no new website content yet.' });
        const cat = String(b.cat || '');
        const photosDoc = structuredClone(st.photos), site = structuredClone(st.site), config = structuredClone(st.config);
        if (rest === 'photo-move') {
          const from = Number(b.from), to = Number(b.to);
          if (!movePhoto(photosDoc, cat, from, to)) return json(res, 422, { ok: false, error: 'That move is out of range. Reload the page.' });
          movePhotoRefs(site, cat, from, to);
          const rev = store.save({ photos: photosDoc, site }, null);
          return json(res, 200, { ok: true, rev });
        }
        const gone = removePhoto(photosDoc, cat, String(b.src || ''));
        if (!gone) return json(res, 404, { ok: false, error: 'That photo is not in the list any more. Reload the page.' });
        /* an album photo is remembered so the next pull skips it; its files stay (older versions may use them) */
        const excluded = !gone.entry.uploaded && excludePhoto(config, cat, gone.entry.id) ? gone.entry.id : null;
        const left = (photosDoc[cat] || []).length;
        shiftPhotoRefs(site, cat, gone.index, left);
        const rev = store.save({ photos: photosDoc, site, config }, null);
        return json(res, 200, { ok: true, rev, index: gone.index, left, excluded });
      }

      if (rest === 'missing' && m === 'GET') return json(res, 200, { missing: missingFiles(store.state()) });

      /* photos without a 720px copy (album photos just pulled); the editor makes the copies in the browser */
      if (rest === 'missing-small' && m === 'GET') {
        const st = store.state();
        const out = [];
        for (const [cat, list] of Object.entries(st.photos || {})) for (const p of list || []) if (!p.sm) out.push({ cat, src: p.src });
        return json(res, 200, { missing: out });
      }

      /* each category's Immich album: new photos added on the end, photos gone from the album removed (picks shift) */
      if (rest === 'pull' && m === 'POST') {
        if (!albumAssets || !immichImage) return json(res, 503, { ok: false, error: 'Immich is not connected' });
        const st = store.state();
        if (st.empty) return json(res, 409, { ok: false, error: 'There is no new website content yet.' });
        const photosDoc = structuredClone(st.photos), site = structuredClone(st.site);
        const report = {}, failed = [];
        for (const [cat, c] of Object.entries(st.config.categories || {})) {
          if (!CAT.test(cat) || !UUID.test(String(c && c.album || ''))) continue;
          /* removed by hand, or already on the site as an upload (sent to the album): neither uses up the maximum */
          const skip = new Set([...(c.exclude || []), ...(photosDoc[cat] || []).filter((p) => p.uploaded && UUID.test(String(p.id || ''))).map((p) => p.id)]);
          const list = (await albumAssets(c.album, { fresh: true })).filter((a) => a.isImage !== false && !skip.has(a.id) && UUID.test(a.id));
          const ordered = [...list.filter((a) => a.ratio >= 1), ...list.filter((a) => a.ratio < 1)].slice(0, Number(st.config.max) || 14);
          const plan = planPull(photosDoc[cat], ordered);
          let left = (photosDoc[cat] || []).length;
          for (const i of plan.removed) shiftPhotoRefs(site, cat, i, --left);
          const added = [];
          for (const a of plan.add) {
            const file = `${a.id}.jpg`;
            const b = photos.read(cat, file) || await immichImage(a.id);
            if (!b) { failed.push(`${cat}/${a.id}`); continue; }
            try { const size = photos.write(cat, file, b); added.push({ src: `/photos/${cat}/${file}`, w: size.w, h: size.h, id: a.id }); }
            catch { failed.push(`${cat}/${a.id}`); }
          }
          photosDoc[cat] = [...plan.keep, ...added];
          report[cat] = { added: added.length, removed: plan.removed.length, total: photosDoc[cat].length };
        }
        const rev = store.save({ photos: photosDoc, site }, null);
        return json(res, 200, { ok: true, rev, report, failed });
      }

      /* an upload: the browser sends a JPEG made from the photo (2400px at most); it goes on the end of the list */
      if (rest === 'upload' && m === 'POST') {
        const cat = url.searchParams.get('cat') || '';
        const st = store.state();
        if (st.empty || !CAT.test(cat) || !(st.photos[cat] || st.site.categories.some((c) => c.key === cat))) return json(res, 422, { ok: false, error: `Unknown category “${cat}”` });
        const name = uploadName();
        let size;
        try { size = photos.write(cat, `${name}.jpg`, await readBody(req, PHOTO_MAX)); } catch (e) { return json(res, 400, { ok: false, error: `Not a JPEG photo (${e.message})` }); }
        const photosDoc = structuredClone(st.photos);
        const entry = { src: `/photos/${cat}/${name}.jpg`, w: size.w, h: size.h, id: 'upload', uploaded: true };
        (photosDoc[cat] ||= []).push(entry);
        const rev = store.save({ photos: photosDoc }, null);
        return json(res, 200, { ok: true, rev, index: photosDoc[cat].length - 1, src: entry.src });
      }

      /* a 720px copy made in the browser, for any photo in the lists */
      if (rest === 'photo-sm' && m === 'POST') {
        const cat = url.searchParams.get('cat') || '', src = url.searchParams.get('src') || '';
        const st = store.state();
        const entry = (st.photos[cat] || []).find((p) => p.src === src);
        if (!entry) return json(res, 404, { ok: false, error: 'That photo is not in the list any more.' });
        const file = src.split('/').pop().replace(/\.jpg$/, '-sm.jpg');
        let size;
        try { size = photos.write(cat, file, await readBody(req, PHOTO_MAX)); } catch (e) { return json(res, 400, { ok: false, error: `Not a JPEG photo (${e.message})` }); }
        const photosDoc = structuredClone(st.photos);
        photosDoc[cat].find((p) => p.src === src).sm = { src: `/photos/${cat}/${file}`, w: size.w, h: size.h };
        const rev = store.save({ photos: photosDoc }, null);
        return json(res, 200, { ok: true, rev });
      }

      /* an uploaded photo's original file, added to the category's Immich album; the photo then carries its Immich id,
         so a later pull recognises it instead of adding it twice */
      if (rest === 'upload-original' && m === 'POST') {
        const cat = url.searchParams.get('cat') || '', src = url.searchParams.get('src') || '';
        const name = String(url.searchParams.get('filename') || 'photo.jpg').replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'photo.jpg';
        const r = await sendOriginal(cat, src, name, await readBody(req, ORIGINAL_MAX));
        return json(res, r.ok ? 200 : r.code || 502, r);
      }

      /* uploads made before this existed: their stored copy (2400px) goes into the category's album instead */
      if (rest === 'send-uploads' && m === 'POST') {
        const st = store.state();
        const out = { sent: 0, failed: [] };
        for (const [cat, list] of Object.entries(st.photos || {})) for (const p of list || []) {
          if (!p.uploaded || UUID.test(String(p.id || ''))) continue;
          const buf = photos.read(cat, p.src.split('/').pop());
          if (!buf) { out.failed.push(`${p.src}: file missing`); continue; }
          const r = await sendOriginal(cat, p.src, p.src.split('/').pop(), buf);
          if (r.ok) out.sent++; else out.failed.push(`${p.src}: ${r.error}`);
        }
        return json(res, 200, { ok: true, ...out });
      }

      /* what Publish would send, without sending it: file count, size and the pages */
      if (rest === 'build' && m === 'GET') {
        const f = await files({ origin: cfg.siteUrl, inquiry: cfg.publicUrl ? `${String(cfg.publicUrl).replace(/\/+$/, '')}/api/inquiry` : '' });
        if (!f) return json(res, 409, { error: 'There is no new website content yet.' });
        const list = [...f.keys()];
        return json(res, 200, { files: list.length, bytes: [...f.values()].reduce((n, b) => n + b.length, 0),
          pages: list.filter((p) => p.endsWith('index.html')), photos: list.filter((p) => p.startsWith('photos/')).length });
      }

      if (rest === 'photo' && m === 'PUT') {
        const cat = url.searchParams.get('cat') || '', file = url.searchParams.get('file') || '';
        if (!CAT.test(cat) || !FILE.test(file)) return json(res, 400, { error: 'That photo name is not allowed' });
        const buf = await readBody(req, PHOTO_MAX);
        try { return json(res, 200, { ok: true, ...photos.write(cat, file, buf) }); }
        catch (e) { return json(res, 400, { error: `Not a JPEG photo (${e.message})` }); }
      }

      if (rest === 'export' && m === 'GET') {
        const st = store.state();
        res.writeHead(200, { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="new-website.json"', 'cache-control': 'no-store' });
        return res.end(JSON.stringify({ rev: st.rev, site: st.site, theme: st.theme, config: st.config, photos: st.photos }, null, 2));
      }
      return json(res, 404, { error: 'not_found' });
    } catch (e) {
      if (e instanceof StaleError) return json(res, 409, { error: 'Someone else saved first. Reload to see their changes.' });
      if (e instanceof InputError) return json(res, 400, { error: e.message });
      if (/body too large/.test(e.message)) return json(res, 413, { error: 'That is too large' });
      throw e;
    }
  }

  /* the draft, rendered from the saved content: pages, the bundle's scripts/styles/fonts, and the photos */
  /**
   * The draft, rendered from the saved content, served under a folder: pages, the bundle's scripts/styles/fonts, and the
   * photos. Two places use it: the admin's preview (signed in only; the form opens the mail app, so trying it never sends
   * a real inquiry) and the share link /preview/ (anyone with the link; the form really sends, and only photos that are
   * in the lists are served, never any other Immich photo).
   */
  async function serveDraft(req, res, path, { prefix, admin, inquiry, cache }) {
    if (admin && !adminOk(req)) { res.writeHead(302, { location: '/admin' }); return res.end(); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }); return res.end(); }
    const head = { 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff' };
    if (path === prefix) { res.writeHead(301, { location: `${prefix}/`, ...head }); return res.end(); }
    const notFound = (msg = 'not found') => { res.writeHead(404, { 'content-type': 'text/plain', ...head }); res.end(msg); };
    let rest;
    try { rest = decodeURIComponent(path.slice(prefix.length + 1)); } catch { return notFound(); }
    if (rest.includes('\0') || rest.includes('\\') || rest.split('/').some((s) => s === '..' || s.startsWith('.'))) return notFound();
    const send = (type, body, c) => {
      res.writeHead(200, { 'content-type': type, 'content-length': body.length, 'cache-control': c, ...head });
      res.end(req.method === 'HEAD' ? undefined : body);
    };

    const pm = /^photos\/([^/]+)\/([^/]+)$/.exec(rest);
    if (pm) {
      const [, cat, file] = pm;
      if (!CAT.test(cat) || !FILE.test(file)) return notFound();
      if (!admin && !filesOf(store.state().photos).some((f) => f.cat === cat && f.file === file)) return notFound();
      const buf = await photoBytes(cat, file);
      return buf ? send('image/jpeg', buf, `${cache}, max-age=3600`) : notFound();
    }

    if (!bundle) return notFound('The new website files are not installed.');
    if (bundle.files.includes(rest) && rest !== 'shell.html' && rest !== 'manifest.json') {
      const f = join(bundle.dir, rest);
      if (!existsSync(f)) return notFound();
      return send(MIME[extname(f)] || 'application/octet-stream', readFileSync(f), rest.startsWith('assets/') ? `${cache}, max-age=31536000, immutable` : `${cache}, max-age=3600`);
    }

    const st = store.state();
    if (st.empty) return notFound('There is no new website content yet. Import it first.');
    const name = pageFor(rest, pageNames(contentOf(st)));
    if (!name) return notFound();
    const html = renderOne(st, bundle, name, { base: `${prefix}/`, noindex: true, inquiry });
    return send('text/html; charset=utf-8', Buffer.from(html), 'no-store');
  }
  const preview = (req, res, path) => serveDraft(req, res, path, { prefix: PREVIEW, admin: true, inquiry: '', cache: 'private' });
  /** The share link: the current saved draft for anyone with the address, never indexed. */
  const share = (req, res, path) => serveDraft(req, res, path, { prefix: SHARE, admin: false, inquiry: '/api/inquiry', cache: 'public' });

  /* the settings page and the page code it imports, for signed-in admins only; always revalidated, so a deploy shows at once */
  function editor(req, res, path) {
    if (!adminOk(req)) { res.writeHead(302, { location: '/admin' }); return res.end(); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }); return res.end(); }
    const head = { 'cache-control': 'no-cache', 'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff' };
    let file = null;
    if (path === `${EDITOR}/settings`) { res.writeHead(301, { location: `${EDITOR}/settings/` }); return res.end(); }
    const sm = path.startsWith(`${EDITOR}/settings/`) ? path.slice(`${EDITOR}/settings/`.length) || 'index.html' : null;
    const cm = path.startsWith(`${EDITOR}/src/`) ? path.slice(`${EDITOR}/src/`.length) : null;
    if (sm !== null && SETTINGS_FILES.has(sm)) file = join(PROTO, 'settings', sm);
    else if (cm !== null && SRC_FILE.test(cm) && cm !== 'main.js') file = join(PROTO, 'src', cm);
    if (!file || !existsSync(file)) { res.writeHead(404, { 'content-type': 'text/plain', ...head }); return res.end('not found'); }
    let body = readFileSync(file);
    if (sm === 'index.html') body = Buffer.from(body.toString('utf8').replace('<!--seo-->', '<title>Website · Settings</title>'));
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'content-length': body.length, ...head });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }

  const backup = (dst) => photos.backup(dst);
  return { admin, preview, share, editor, backup, status, files, markPublished, restoreVersion, store, photos, bundle };
}
