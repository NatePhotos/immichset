import { tokens } from './tokens.js';
import { PHONE_STYLES } from './phone.js';

export const isPortrait = (p) => Number(p.h) > Number(p.w);

/** Row geometry in percent: the row's aspect (1440 / H) and each frame's left, top, width and aspect. */
export function rowGeometry(layout, layouts = tokens.runs.layouts) {
  const fr = layouts[layout];
  const min = Math.min(...fr.map((f) => f.dy));
  const tops = fr.map((f) => f.dy - min);
  const H = Math.max(...fr.map((f, i) => tops[i] + f.h));
  return {
    aspect: 1440 / H,
    frames: fr.map((f, i) => ({ kind: f.kind, l: (f.x / 1440) * 100, t: (tops[i] / H) * 100, w: (f.w / 1440) * 100, ar: f.w / f.h, px: f.w })),
  };
}

/**
 * Plan a photo run: which layout each row uses and which photo goes in each frame.
 * Layouts rotate through the pattern from `offset` (never the same one twice in a row); portrait frames take
 * portrait photos and landscape frames take landscapes, falling back to the other kind (cropped) and reusing
 * photos cyclically when the pool is small. `layouts` overrides the automatic choice.
 */
export function planRun(pool, { rows = tokens.runs.rows, offset = 0, layouts = null, hand = null, all = null } = {}, cfg = tokens.runs) {
  if (Array.isArray(hand) && hand.length) return planHand(pool, hand, all || pool, cfg);
  if (!pool.length) return [];
  const P = pool.filter(isPortrait);
  const L = pool.filter((p) => !isPortrait(p));
  const cursor = new Map();
  const take = (kind) => {
    const arr = kind === 'p' ? (P.length ? P : L) : L.length ? L : P;
    const i = cursor.get(arr) || 0;
    cursor.set(arr, i + 1);
    return arr[i % arr.length];
  };
  const names = layouts && layouts.length ? layouts : Array.from({ length: rows }, (_, i) => cfg.pattern[(offset + i) % cfg.pattern.length]);
  return names.map((layout) => ({ layout, items: cfg.layouts[layout].map((f) => take(f.kind)) }));
}

/**
 * A run arranged by hand: each row is { layout, photos: [photo number | null, ...] }, numbers counting in the
 * category's photo list (`all`). Empty or missing frames are filled automatically from the chapter's photos.
 */
export function planHand(pool, hand, all, cfg = tokens.runs) {
  const names = Object.keys(cfg.layouts);
  const used = new Set();
  const rows = hand.map((r) => {
    const layout = r && cfg.layouts[r.layout] ? r.layout : names[0];
    const nums = (r && Array.isArray(r.photos) ? r.photos : []);
    const items = cfg.layouts[layout].map((_, k) => (Number.isInteger(nums[k]) && all[nums[k]]) || null);
    items.forEach((p) => p && used.add(p));
    const phone = r && PHONE_STYLES[r.phone] && r.phone !== 'auto' ? r.phone : undefined;
    return phone ? { layout, items, phone } : { layout, items };
  });
  const rest = pool.filter((p) => !used.has(p));
  const P = rest.filter(isPortrait);
  const L = rest.filter((p) => !isPortrait(p));
  let ip = 0, il = 0;
  const take = (kind) => {
    const arr = kind === 'p' ? (P.length ? P : L) : L.length ? L : P;
    if (!arr.length) return null;
    return arr === P ? P[ip++ % P.length] : L[il++ % L.length];
  };
  for (const r of rows) r.items = r.items.map((p, k) => p || take(cfg.layouts[r.layout][k].kind));
  return rows;
}
