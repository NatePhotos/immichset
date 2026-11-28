/* The new website's photo files, kept in the data folder: /data/newsite/photos/<category>/<name>.jpg and its 720px
   copy <name>-sm.jpg. <name> is the Immich asset id for album photos and u-<date>-<code> for uploads. Names are
   checked strictly so a path can never leave the folder. */
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync, readdirSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { jpegSize } from '../prototype/src/jpeg-size.js';

export const CAT = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const FILE = /^[A-Za-z0-9][A-Za-z0-9-]{0,79}\.jpg$/;            /* name.jpg or name-sm.jpg */
export const SRC = /^\/photos\/([a-z0-9][a-z0-9-]{0,39})\/([A-Za-z0-9][A-Za-z0-9-]{0,79}\.jpg)$/;
const MAX_SIDE = 12000;

const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

/** Checks a photos document ({ category: [entry, …] }). Returns a list of problems (empty when fine). */
export function checkPhotos(photos) {
  const errs = [];
  if (!photos || typeof photos !== 'object' || Array.isArray(photos)) return ['photos must be an object'];
  for (const [cat, list] of Object.entries(photos)) {
    if (!CAT.test(cat)) { errs.push(`bad category name: ${cat}`); continue; }
    if (!Array.isArray(list)) { errs.push(`${cat}: not a list`); continue; }
    list.forEach((p, i) => {
      const at = `${cat}[${i}]`;
      if (!p || typeof p !== 'object') return errs.push(`${at}: not a photo`);
      const m = SRC.exec(String(p.src));
      if (!m || m[1] !== cat) errs.push(`${at}: src must be /photos/${cat}/<name>.jpg`);
      if (!isInt(p.w, 1, MAX_SIDE) || !isInt(p.h, 1, MAX_SIDE)) errs.push(`${at}: width and height must be whole numbers`);
      if (p.sm !== undefined) {
        const s = p.sm && SRC.exec(String(p.sm.src));
        if (!s || s[1] !== cat || !isInt(p.sm.w, 1, MAX_SIDE) || !isInt(p.sm.h, 1, MAX_SIDE)) errs.push(`${at}: bad small copy`);
      }
      if (p.id !== undefined && (typeof p.id !== 'string' || p.id.length > 100)) errs.push(`${at}: bad id`);
    });
  }
  return errs;
}

export function createPhotoFiles(dataDir) {
  const root = join(dataDir, 'newsite', 'photos');
  const path = (cat, file) => {
    if (!CAT.test(String(cat)) || !FILE.test(String(file))) return null;
    return join(root, cat, file);
  };

  /** The file's bytes, or null if it isn't here (or the name isn't allowed). */
  function read(cat, file) {
    const p = path(cat, file);
    return p && existsSync(p) ? readFileSync(p) : null;
  }
  function has(cat, file) {
    const p = path(cat, file);
    return !!p && existsSync(p);
  }

  /** Stores a JPEG (checked to be one); written to a temporary name first so a half-written file is never served. */
  function write(cat, file, buf) {
    const p = path(cat, file);
    if (!p) throw new Error('That photo name is not allowed');
    const size = jpegSize(buf); /* throws if it isn't a JPEG */
    mkdirSync(join(root, cat), { recursive: true });
    const tmp = `${p}.part`;
    writeFileSync(tmp, buf);
    renameSync(tmp, p);
    return size;
  }

  /** Copies photos not yet in the backup folder (files never change under the same name). Returns how many. */
  function backup(dst) {
    if (!existsSync(root)) return 0;
    let n = 0;
    for (const cat of readdirSync(root)) {
      if (!CAT.test(cat) || !statSync(join(root, cat)).isDirectory()) continue;
      const to = join(dst, 'newsite-photos', cat);
      mkdirSync(to, { recursive: true });
      for (const f of readdirSync(join(root, cat))) {
        if (!FILE.test(f) || existsSync(join(to, f))) continue;
        copyFileSync(join(root, cat, f), join(to, f));
        n++;
      }
    }
    return n;
  }

  return { root, read, has, write, backup };
}
