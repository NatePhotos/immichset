// Pulls photos for each category into public/photos/<key>/ and writes content/photos.json.
// Usage: node scripts/pull-photos.mjs            (through the running app, uses ../.deploy.env)
//        node scripts/pull-photos.mjs --from <folder>   (folder with one sub-folder per category key)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfgFile = join(root, 'content/photos.config.json');
if (!existsSync(cfgFile)) {
  console.error('Missing content/photos.config.json. Copy content/photos.config.example.json to it and fill in your Immich album ids.');
  process.exit(1);
}
const config = JSON.parse(readFileSync(cfgFile, 'utf8'));
const MAX = config.max || 14;

/** Reads width/height from a JPEG's SOF marker. */
export function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('no SOF marker');
}

function parseEnv(file) {
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

// A ~720px copy for tiles, props and thumbnails. Needs macOS `sips`; without it there is simply no copy.
function smallCopy(file, key, nn) {
  try {
    const out = join(root, 'public/photos', key, `${nn}-sm.jpg`);
    execFileSync('sips', ['--resampleWidth', '720', file, '--out', out], { stdio: 'ignore' });
    const { w, h } = jpegSize(readFileSync(out));
    return { src: `/photos/${key}/${nn}-sm.jpg`, w, h };
  } catch {
    return null;
  }
}

const save = (key, n, buf, id) => {
  const nn = String(n).padStart(2, '0');
  const file = join(root, 'public/photos', key, nn + '.jpg');
  writeFileSync(file, buf);
  const { w, h } = jpegSize(buf);
  const entry = { src: `/photos/${key}/${nn}.jpg`, w, h, id };
  const sm = smallCopy(file, key, nn);
  if (sm) entry.sm = sm;
  return entry;
};

const fromIdx = process.argv.indexOf('--from');
const fromDir = fromIdx > 0 ? process.argv[fromIdx + 1] : null;
const result = {};

for (const key of Object.keys(config.categories)) {
  const dir = join(root, 'public/photos', key);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  result[key] = [];
}

if (fromDir) {
  for (const key of Object.keys(config.categories)) {
    const src = join(fromDir, key);
    if (!existsSync(src)) { console.warn(`skip ${key}: no folder ${src}`); continue; }
    const files = readdirSync(src).filter((f) => /\.jpe?g$/i.test(f)).sort().slice(0, MAX);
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
    const images = assets.filter((a) => a.isImage !== false);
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

writeFileSync(join(root, 'content/photos.json'), JSON.stringify(result, null, 2) + '\n');
console.log('wrote content/photos.json');
