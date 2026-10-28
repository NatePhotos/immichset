// Pulls photos for each category into public/photos/<key>/ and writes content/photos.json.
// Usage: node scripts/pull-photos.mjs            (through the running app, uses ../.deploy.env)
//        node scripts/pull-photos.mjs --from <folder>   (folder with one sub-folder per category key)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { jpegSize, smallCopy, UPLOAD } from './photo-files.mjs';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfgFile = join(root, 'content/photos.config.json');
if (!existsSync(cfgFile)) {
  console.error('Missing content/photos.config.json. Copy content/photos.config.example.json to it and fill in your Immich album ids.');
  process.exit(1);
}
const config = JSON.parse(readFileSync(cfgFile, 'utf8'));
const MAX = config.max || 14;

function parseEnv(file) {
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

const save = (key, n, buf, id) => {
  const nn = String(n).padStart(2, '0');
  const file = join(root, 'public/photos', key, nn + '.jpg');
  writeFileSync(file, buf);
  const { w, h } = jpegSize(buf);
  const entry = { src: `/photos/${key}/${nn}.jpg`, w, h, id };
  const sm = smallCopy(root, file, key, nn);
  if (sm) entry.sm = sm;
  return entry;
};

const fromIdx = process.argv.indexOf('--from');
const fromDir = fromIdx > 0 ? process.argv[fromIdx + 1] : null;
const result = {};

// Photos uploaded on the settings page are kept: only the pulled files are cleared, and the uploads go back on
// the end of each list.
const before = existsSync(join(root, 'content/photos.json')) ? JSON.parse(readFileSync(join(root, 'content/photos.json'), 'utf8')) : {};
const uploads = {};
for (const key of Object.keys(config.categories)) {
  const dir = join(root, 'public/photos', key);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (!UPLOAD.test(f.replace(/(-sm)?\.jpg$/, ''))) rmSync(join(dir, f), { force: true });
  uploads[key] = (before[key] || []).filter((p) => p.uploaded && existsSync(join(root, 'public', p.src)));
  result[key] = [];
}

if (fromDir) {
  for (const key of Object.keys(config.categories)) {
    const src = join(fromDir, key);
    if (!existsSync(src)) { console.warn(`skip ${key}: no folder ${src}`); continue; }
    const skip = new Set(config.categories[key].exclude || []);
    const files = readdirSync(src).filter((f) => /\.jpe?g$/i.test(f) && !skip.has(f)).sort().slice(0, MAX);
    files.forEach((f, i) => {
      const p = join(src, f);
      if (extname(p)) result[key].push(save(key, i + 1, readFileSync(p), f));
    });
    console.log(`${key}: ${result[key].length} photos`);
  }
} else {
  const env = parseEnv(join(root, '..', '.deploy.env'));
  if (!env.BASE || !env.ADMIN_TOKEN) throw new Error('BASE and ADMIN_TOKEN must be set in ../.deploy.env');
  const headers = { 'x-admin-token': env.ADMIN_TOKEN };
  const base = env.BASE.replace(/\/+$/, '');
  const get = async (path) => {
    const r = await fetch(base + path, { headers });
    if (!r.ok) throw new Error(`${path.replace(/[0-9a-f-]{36}/g, ':id')} -> HTTP ${r.status}`);
    return r;
  };
  for (const [key, cat] of Object.entries(config.categories)) {
    const { assets } = await (await get(`/api/admin/albums/${cat.album}/assets`)).json();
    const skip = new Set(cat.exclude || []); // photos removed on the settings page
    const images = assets.filter((a) => a.isImage !== false && !skip.has(a.id));
    // Landscape first (they fill the full-screen background best), then the rest, newest first within each.
    const ordered = [...images.filter((a) => a.ratio >= 1), ...images.filter((a) => a.ratio < 1)];
    const picked = ordered.slice(0, MAX);
    let n = 0;
    for (const a of picked) {
      const buf = Buffer.from(await (await get(`/api/admin/img/${a.id}?size=preview`)).arrayBuffer());
      result[key].push(save(key, ++n, buf, a.id));
    }
    console.log(`${key}: ${n} photos (album has ${images.length} images)`);
  }
}

// Keep the order set on the settings page: photos already on the site stay where they were (uploads included),
// photos no longer in the album drop out, and new ones go on the end.
for (const key of Object.keys(uploads)) {
  const fresh = new Map(result[key].map((p) => [p.id, p]));
  const kept = (before[key] || []).map((p) => (p.uploaded ? uploads[key].find((u) => u.src === p.src) : fresh.get(p.id))).filter(Boolean);
  const seen = new Set(kept);
  result[key] = [...kept, ...result[key].filter((p) => !seen.has(p)), ...uploads[key].filter((u) => !seen.has(u))];
}
for (const [key, list] of Object.entries(before)) if (!(key in result) && list.some((p) => p.uploaded)) result[key] = list.filter((p) => p.uploaded);
writeFileSync(join(root, 'content/photos.json'), JSON.stringify(result, null, 2) + '\n');
console.log('wrote content/photos.json');
