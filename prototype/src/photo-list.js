// A category's photo list: moving, removing and remembering removed album photos, and naming uploads. Pure, so the
// dev server, the gallery app and tests share one copy. Picks elsewhere point at list positions; categories.js keeps
// them on the same photo when the list changes (shiftPhotoRefs, movePhotoRefs).
const KEY = /^[a-z0-9-]{1,40}$/;

export const UPLOAD_NAME = /^u-[a-z0-9-]+$/; // file names (without .jpg) given to uploaded photos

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

