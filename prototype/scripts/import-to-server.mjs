// Sends the new website's content and photo files from this Mac to the gallery app, once, so the admin can edit
// and publish it. Album photos are renamed after their Immich id (not their place in the list); uploads keep their
// names. Picks point at list positions, and the lists keep their order, so every pick keeps its photo.
//
//   node scripts/import-to-server.mjs              import (refused if the server already has content)
//   node scripts/import-to-server.mjs --replace    replace what the server has (refused once it was edited there, unless --force)
//   node scripts/import-to-server.mjs --check      only compare the server's pages with this Mac's
//
// Uses BASE and ADMIN_TOKEN from ../.deploy.env.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateAll } from '../src/validate.js';
import { renderPages, loadBundle } from '../../newsite/render.mjs';
import { checkPhotos } from '../../newsite/photos.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const env = Object.fromEntries(readFileSync(join(root, '..', '.deploy.env'), 'utf8').split('\n')
  .map((l) => /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].replace(/^(['"])(.*)\1$/, '$2')]));
const BASE = String(env.BASE || '').replace(/\/+$/, '');
if (!BASE || !env.ADMIN_TOKEN) throw new Error('BASE and ADMIN_TOKEN must be set in ../.deploy.env');
const auth = { 'x-admin-token': env.ADMIN_TOKEN };
const readJson = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function call(method, path, body, type = 'application/json') {
  const r = await fetch(BASE + path, { method, headers: { ...auth, ...(body !== undefined ? { 'content-type': type } : {}) }, body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok) throw new Error(`${method} ${path.replace(/[?].*/, '')} -> ${r.status} ${(j && (j.error + (j.errors ? ': ' + JSON.stringify(j.errors).slice(0, 400) : ''))) || text.slice(0, 200)}`);
  return j ?? text;
}

// ---- the content, with photo files named for the server ----
const site = readJson('content/site.json');
const theme = readJson('content/theme.json');
const config = readJson('content/photos.config.json');
const local = readJson('content/photos.json');
const v = validateAll({ site, theme, config });
if (!v.ok) { console.error('the content here does not pass its own checks:', v.errors); process.exit(1); }

const cats = [...new Set([...site.categories.map((c) => c.key), ...Object.keys(config.categories || {})])];
const fileFor = new Map(); // "cat/name.jpg" on the server -> path of the file here
const photos = {};
for (const cat of cats) {
  photos[cat] = (local[cat] || []).map((p, i) => {
    const name = p.uploaded ? p.src.split('/').pop().replace(/\.jpg$/, '') : p.id;
    if (!name || (!p.uploaded && !UUID.test(name))) throw new Error(`${cat} photo ${i + 1} has no Immich id`);
    const out = { ...p, src: `/photos/${cat}/${name}.jpg` };
    fileFor.set(`${cat}/${name}.jpg`, join(root, 'public', p.src));
    if (p.sm) { out.sm = { ...p.sm, src: `/photos/${cat}/${name}-sm.jpg` }; fileFor.set(`${cat}/${name}-sm.jpg`, join(root, 'public', p.sm.src)); }
    return out;
  });
}
const probs = checkPhotos(photos);
if (probs.length) { console.error('photo lists:', probs.slice(0, 5)); process.exit(1); }
const absent = [...fileFor.values()].filter((f) => !existsSync(f));
if (absent.length) { console.error(`${absent.length} photo files are missing here, e.g. ${absent[0]}`); process.exit(1); }

// ---- send ----
if (!args.has('--check')) {
  // once the site is edited in the admin, replacing it from here would throw those edits away
  if (args.has('--replace') && !args.has('--force')) {
    const st = await call('GET', '/api/admin/newsite');
    if (!st.empty && st.rev > 1) {
      console.error(`The server's content has been edited since it was imported (revision ${st.rev}). Replacing it from this Mac would lose those edits.\nDownload it first (Website › Download JSON in the admin), then add --force if you really mean to replace it.`);
      process.exit(1);
    }
  }
  const r = await call('POST', `/api/admin/newsite/import${args.has('--replace') ? '?replace=1' : ''}`, { site, theme, config, photos });
  console.log(`content imported (revision ${r.rev}); ${r.missing.length} photo files to send`);
  let done = 0;
  const queue = [...r.missing];
  const worker = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const path = fileFor.get(`${f.cat}/${f.file}`);
      if (!path) throw new Error(`the server wants ${f.cat}/${f.file}, which is not in the lists here`);
      await call('PUT', `/api/admin/newsite/photo?cat=${encodeURIComponent(f.cat)}&file=${encodeURIComponent(f.file)}`, readFileSync(path), 'image/jpeg');
      if (++done % 25 === 0) console.log(`  ${done} of ${r.missing.length}`);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const left = (await call('GET', '/api/admin/newsite/missing')).missing.length;
  console.log(`photo files sent: ${done}; still missing on the server: ${left}`);
  if (left) process.exit(1);
}

// ---- check: the server's preview must match this Mac's pages exactly ----
const bundle = loadBundle();
const status = await call('GET', '/api/admin/newsite');
if (status.bundle !== bundle.version) console.warn(`note: the server has bundle ${status.bundle}, this Mac ${bundle.version}; deploy the app first for an exact match`);
const mine = renderPages({ site, theme, config, photos }, bundle, { base: '/admin/newsite-preview/', noindex: true });
let same = 0;
for (const [name, html] of mine) {
  const theirs = await call('GET', `/admin/newsite-preview/${name === 'home' ? '' : `${name}/`}`, undefined);
  if (theirs === html) same++;
  else console.error(`DIFFERENT: ${name}`);
}
console.log(`pages identical on the server: ${same} of ${mine.size}`);
if (same !== mine.size) process.exit(1);
