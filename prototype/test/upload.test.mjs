import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { uploadKeys, uploadName, removePhoto, excludePhoto } from '../scripts/dev-settings.mjs';
import { shiftPhotoRefs } from '../src/categories.js';
import { validateConfig } from '../src/validate.js';
import { storeUpload, jpegSize, UPLOAD } from '../scripts/photo-files.mjs';

test('upload names are unique-looking and match the upload pattern', () => {
  const a = uploadName(new Date('2026-10-28T15:30:12Z'), 0.123456);
  assert.match(a, /^u-20261028-153012-[a-z0-9]{4}$/);
  assert.ok(UPLOAD.test(a));
  assert.ok(UPLOAD.test(uploadName()));
  assert.ok(!UPLOAD.test('01') && !UPLOAD.test('../x'));
});

test('uploads may only go to known category keys', () => {
  const keys = uploadKeys({ categories: [{ key: 'portraits' }, { key: '../bad' }] }, { categories: { travel: {} } });
  assert.deepEqual([...keys].sort(), ['portraits', 'travel']);
});

test('removePhoto removes pulled and uploaded photos and reports where they were', () => {
  const photos = { a: [{ src: '/photos/a/01.jpg', id: 'x1' }, { src: '/photos/a/u-1.jpg', uploaded: true }] };
  assert.equal(removePhoto(photos, 'nope', '/photos/a/01.jpg'), null);
  assert.deepEqual(removePhoto(photos, 'a', '/photos/a/u-1.jpg').index, 1);
  assert.deepEqual(removePhoto(photos, 'a', '/photos/a/01.jpg'), { entry: { src: '/photos/a/01.jpg', id: 'x1' }, index: 0 });
  assert.equal(photos.a.length, 0);
});

test('removed Immich photos are remembered once, uploads are not, and the list validates', () => {
  const config = { max: 14, categories: { a: { album: 'al', name: 'A' } } };
  assert.ok(excludePhoto(config, 'a', 'x1'));
  assert.ok(excludePhoto(config, 'a', 'x1'));
  assert.ok(!excludePhoto(config, 'a', 'upload'));
  assert.ok(!excludePhoto(config, 'b', 'x2'));
  assert.deepEqual(config.categories.a.exclude, ['x1']);
  assert.deepEqual(validateConfig(config), {});
  assert.ok(validateConfig({ ...config, categories: { a: { album: 'al', name: 'A', exclude: [3] } } })['categories.a.exclude']);
});

test('removing a photo keeps every pick on the same photo', () => {
  const s = {
    categories: [{ key: 'a', photo: 5, pool: [1, 3, 5] }, { key: 'b', photo: 5 }],
    home: { intro: { photos: [{ category: 'a', index: 4 }, { category: 'b', index: 4 }] } },
    pages: [{ chapters: [{ photo: 'a:2' }, { photo: 'a:3' }, { photo: 'b:7' }, { photos: { from: 'a', start: 4, count: 3 } }, { photos: { from: 'a', start: 2, count: 3 } }, { items: [{ photo: 'a:8' }] }] }],
    seo: { ogImage: 'a:9' },
  };
  shiftPhotoRefs(s, 'a', 3, 9);
  assert.equal(s.categories[0].photo, 4);
  assert.deepEqual(s.categories[0].pool, [1, 4], 'the removed photo leaves the slideshow');
  assert.equal(s.categories[1].photo, 5, 'other categories untouched');
  assert.deepEqual(s.home.intro.photos.map((p) => p.index), [3, 4]);
  assert.deepEqual(s.pages[0].chapters.slice(0, 3).map((c) => c.photo), ['a:2', 'a:3', 'b:7']);
  assert.deepEqual(s.pages[0].chapters.slice(3, 5).map((c) => c.photos.start), [3, 2]);
  assert.equal(s.pages[0].chapters[5].items[0].photo, 'a:7');
  assert.equal(s.seo.ogImage, 'a:8');
  const last = { categories: [{ key: 'a', photo: 2, pool: [2] }], pages: [] };
  shiftPhotoRefs(last, 'a', 2, 2);
  assert.equal(last.categories[0].photo, 0, 'picking the removed last photo falls back to the first');
  assert.equal(last.categories[0].pool, undefined);
});

// A plain grey RGB PNG of the given size.
function png(w, h) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([len, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.alloc(1 + w * 3, 128); row[0] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

const haveSips = (() => { try { execFileSync('sips', ['--help'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('storeUpload turns a PNG into a capped JPEG with a small copy', { skip: !haveSips && 'needs macOS sips' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'up-'));
  try {
    mkdirSync(join(root, 'public/photos/travel'), { recursive: true });
    const e = storeUpload(root, 'travel', 'u-test-0001', png(3000, 2000));
    assert.equal(e.src, '/photos/travel/u-test-0001.jpg');
    assert.equal(e.uploaded, true);
    assert.deepEqual([e.w, e.h], [2400, 1600]);
    assert.deepEqual(jpegSize(readFileSync(join(root, 'public', e.src))), { w: e.w, h: e.h });
    assert.equal(e.sm.w, 720);
    assert.ok(!existsSync(join(root, 'public/photos/travel/u-test-0001.upload')), 'temp file cleaned up');
    assert.throws(() => storeUpload(root, 'travel', 'u-test-0002', Buffer.from('not an image')), /image/);
    assert.throws(() => storeUpload(root, 'travel', '../evil', Buffer.from('x')), /bad name/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
