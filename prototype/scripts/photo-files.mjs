// Shared by the photo pull and the settings upload: JPEG sizes and the small copies.
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

import { jpegSize } from '../src/jpeg-size.js';
export { jpegSize };

/** A ~720px copy for tiles, props and thumbnails. Needs macOS `sips`; without it there is simply no copy. */
export function smallCopy(root, file, key, name) {
  try {
    const out = join(root, 'public/photos', key, `${name}-sm.jpg`);
    execFileSync('sips', ['--resampleWidth', '720', file, '--out', out], { stdio: 'ignore' });
    const { w, h } = jpegSize(readFileSync(out));
    return { src: `/photos/${key}/${name}-sm.jpg`, w, h };
  } catch {
    return null;
  }
}

export const UPLOAD = /^u-[a-z0-9-]+$/; // file names (without .jpg) given to uploaded photos

/**
 * Turns an uploaded image (JPEG, PNG, HEIC, WebP, TIFF…) into public/photos/<key>/<name>.jpg, long edge at most
 * 2400px, plus its small copy. Returns the photos.json entry.
 */
export function storeUpload(root, key, name, buf) {
  if (!UPLOAD.test(name)) throw new Error('bad name');
  const dir = join(root, 'public/photos', key);
  const tmp = join(dir, `${name}.upload`);
  const file = join(dir, `${name}.jpg`);
  writeFileSync(tmp, buf);
  try {
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '86', '-Z', '2400', tmp, '--out', file], { stdio: 'ignore' });
  } catch {
    throw new Error('Could not read that file as an image.');
  } finally {
    rmSync(tmp, { force: true });
  }
  if (!existsSync(file)) throw new Error('Could not read that file as an image.');
  const { w, h } = jpegSize(readFileSync(file));
  const entry = { src: `/photos/${key}/${name}.jpg`, w, h, id: 'upload', uploaded: true };
  const sm = smallCopy(root, file, key, name);
  if (sm) entry.sm = sm;
  return entry;
}
