// Every design value lives here. At boot (and at build time) it is written to CSS variables,
// so the stylesheet and the GSAP code read the same numbers.
export const defaults = {
  color: {
    page: '#efede7',
    ink: '#1c1813',
    overlay: '#141210',
    light: '#f6f3ec',
    rose: '#b0475a',
    'rose-hover': '#c25468',
    rule: 'rgba(246,243,236,.16)',
  },
  shade: { alpha: 0.42, story: 0.42 },
  // strength of the soft gradient behind the header (dark over photos, light over the page)
  scrim: { dark: 0.5, light: 0.85 },
  font: {
    heading: "'Italiana', 'Cormorant Garamond', Georgia, serif",
    italic: "'Cormorant Garamond', Georgia, serif",
    body: "'Hanken Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  size: {
    cat: 'clamp(2.6rem, 6.2vw, 9rem)',
    menu: 'clamp(2rem, 4.6vw, 3.5rem)',
    h2: 'clamp(1.7rem, 3.6vw, 2.9rem)',
    label: '0.72rem',
    body: '1rem',
    chapter: 'clamp(2.4rem, 5.6vw, 4.8rem)',
    title: 'clamp(3.6rem, 16vw, 14rem)',
    'title-photo': 'clamp(3.4rem, 13vw, 13rem)',
    gutter: 'clamp(1.1rem, 2.6vw, 2.4rem)',
  },
  tracking: { heading: '.012em', label: '.18em' },
  // logo width: min px, share of screen width (vw), max px; and the same on phones
  logo: { min: 200, vw: 22, max: 340, 'phone-vw': 46, 'phone-max': 190 },
  // Cascade of horizontal offsets (vw) for the home list, repeated if there are more lines.
  cascade: [0, 3.2, -1.6, 4],
  // home slideshow: seconds before the next photo, and photos per category
  home: { dwell: 4.5, pool: 5, slideshow: true, autoplay: true },
  // Menu rows are plain links; on adds a + on each row that opens thumbnails and a gallery link.
  menu: { rowPreviews: false },
  header: { hide: true, homeIcon: true, 'hide-duration': 0.45, 'hide-after': 100 },
  lenis: { lerp: 0.1, jump: 1.4 },
  ease: {
    out: 'cubic-bezier(.16,1,.3,1)',
    soft: 'cubic-bezier(.22,1,.36,1)',
    in: 'cubic-bezier(.55,0,1,.45)',
  },
  dur: { micro: 0.3, hover: 0.35, fade: 0.9, menu: 0.4, menuOut: 0.25, row: 0.5, enter: 0.95 },
  motion: {
    enterY: 24,
    enterStagger: 0.06,
    tagShift: 8,
    roll: 0.6,
    rollStagger: 0.025,
    rollPercent: 115,
    dim: 0.55,
    menuY: 18,
    menuStep: 0.04,
    menuRamp: 0.005,
    smooth: true,
  },
  // Story pages. Pin lengths are in svh of scroll; prop depth scales the -40vh drift.
  story: {
    pinZoom: 250,
    pinZoomPhone: 180,
    card: true,
    propDrift: 40,
    propDepthPhone: 0.5,
    pairParallax: 6,
    pairOffset: 18,
    heroFade: 1.2,
    heroFaint: 0.12,
    tileHover: 1.03,
    chapterNumbers: true, // "Chapter 01" above each chapter title
    chapterWord: 'Chapter',
  },
  // Zoom grid, measured tile by tile on the reference (1440x900) and normalised: x and s in vw, tops in vh.
  // Each keyframe row is one progress value p; every tile has its own vertical path.
  // Click a story photo to see it large. Grid photos aren't clickable but are part of the sequence.
  lightbox: { on: true, swipe: 50, fade: 0.35 },
  zgrid: {
    tile: 31.9, // layout tile width (vw); the final size
    pin: 400, // svh of scroll
    'pin-phone': 360,
    // scroll progress -> motion progress; the flatter middle slows the closing-up and growing
    pace: [[0, 0.22, 0.78, 1], [0, 0.27, 0.64, 1]],
    'text-at': 0.74,
    'phone-zoom': 2,
    'text-open': 0.7, // seconds for the label and paragraph to rise
    'text-words': 0.5, // seconds the words take to appear one after another
    'text-close': 1.6, // how much faster it closes than it opens
    p: [0, 0.137, 0.274, 0.41, 0.547, 0.684, 0.82, 0.957],
    s: [15.56, 15.62, 16.25, 19.17, 26.32, 30.56, 31.74, 31.87],
    x: { L: [24.44, 24.38, 22.99, 16.74, -0.21, -11.46, -14.72, -15.14], M: [42.22, 42.22, 41.88, 40.42, 36.88, 34.72, 34.1, 34.03], R: [60.0, 60.07, 60.76, 64.03, 73.89, 80.9, 82.99, 83.26] },
    side: [[-112.89, -112.33, -94.11, -58.22, -49.78, -60.89, -65.22, -65.67], [-83.56, -76.33, -42.0, -1.56, 4.11, -3.22, -5.33, -5.56], [-54.0, -34.22, 13.56, 47.33, 53.78, 54.33, 54.56, 54.56], [-19.78, 14.11, 63.33, 88.78, 103.44, 112.0, 114.44, 114.67]], // tops of the 4 tiles in each side column (vh)
    mid: [[94.89, 60.89, 10.67, -19.56, -45.78, -66.33, -80.89, -86.67], [129.11, 109.22, 60.33, 21.89, 3.78, -8.78, -21.11, -26.56], [158.67, 151.33, 115.89, 70.89, 54.11, 59.89, 70.22, 75.56], [188.0, 187.33, 168.11, 127.44, 107.89, 117.44, 130.11, 135.67]], // tops of the 4 tiles in the middle column (vh)
  },
  // Photo runs after the zoom grid. Frames are in px on the 1440-wide reference: w/h, left x, and dy (vertical
  // offset from the row's first frame; negative = higher). kind: 'p' portrait photo, 'l' landscape photo.
  runs: {
    rows: 6,
    'phone-factor': 0.5, // parallax on phones is this share of the desktop amount
    'wide-fade': 0.35, // wide photos start at this opacity and fade to 1
    parallax: 0.07, // image drift = +-7% of its frame height; the image is 14% taller than the frame
    pattern: ['pair-tall', 'landscape-centre', 'two-portrait', 'wide', 'pair-mixed', 'small-centre', 'triple', 'wide'],
    layouts: {
      'pair-tall': [{ kind: 'p', w: 685, h: 857, x: 24, dy: 0 }, { kind: 'p', w: 568, h: 710, x: 848, dy: 90 }],
      wide: [{ kind: 'l', w: 1341, h: 754, x: 50, dy: 0 }],
      'landscape-centre': [{ kind: 'l', w: 945, h: 756, x: 248, dy: 0 }],
      'two-portrait': [{ kind: 'p', w: 685, h: 857, x: 24, dy: 0 }, { kind: 'p', w: 685, h: 857, x: 730, dy: 90 }],
      triple: [{ kind: 'p', w: 450, h: 563, x: 24, dy: 0 }, { kind: 'p', w: 450, h: 563, x: 495, dy: -88 }, { kind: 'p', w: 450, h: 563, x: 965, dy: 0 }],
      'small-centre': [{ kind: 'p', w: 576, h: 821, x: 432, dy: 0 }],
      'pair-mixed': [{ kind: 'p', w: 568, h: 710, x: 24, dy: 0 }, { kind: 'p', w: 685, h: 857, x: 731, dy: -110 }],
      // landscape layouts
      'pair-landscape': [{ kind: 'l', w: 685, h: 457, x: 24, dy: 0 }, { kind: 'l', w: 685, h: 457, x: 731, dy: 120 }],
      'landscape-left': [{ kind: 'l', w: 945, h: 630, x: 24, dy: 0 }],
      'landscape-right': [{ kind: 'l', w: 945, h: 630, x: 471, dy: 0 }],
      'small-landscape': [{ kind: 'l', w: 640, h: 427, x: 400, dy: 0 }],
      'landscape-trio': [{ kind: 'l', w: 450, h: 300, x: 24, dy: 0 }, { kind: 'l', w: 450, h: 300, x: 495, dy: 70 }, { kind: 'l', w: 450, h: 300, x: 965, dy: 0 }],
      // one of each
      'landscape-portrait': [{ kind: 'l', w: 860, h: 573, x: 24, dy: 90 }, { kind: 'p', w: 480, h: 600, x: 936, dy: 0 }],
      'portrait-landscape': [{ kind: 'p', w: 480, h: 600, x: 24, dy: 0 }, { kind: 'l', w: 860, h: 573, x: 556, dy: 90 }],
    },
    // Phone arrangement per layout (see src/phone.js); 'auto' keeps the layout's own phone version.
    phone: { 'pair-tall': 'auto', wide: 'auto', 'landscape-centre': 'auto', 'two-portrait': 'auto', triple: 'auto', 'small-centre': 'auto', 'pair-mixed': 'auto', 'pair-landscape': 'auto', 'landscape-left': 'auto', 'landscape-right': 'auto', 'small-landscape': 'auto', 'landscape-trio': 'auto', 'landscape-portrait': 'auto', 'portrait-landscape': 'auto' },
  },
  // Hero props: left/top in % of the hero, width in vw, depth 0.2-1.
  props: [
    { x: 7, y: 20, w: 12, d: 0.4 },
    { x: 78, y: 18, w: 13, d: 1 },
    { x: 13, y: 66, w: 11, d: 0.7 },
    { x: 75, y: 62, w: 12, d: 0.3 },
    { x: 44, y: 78, w: 8, d: 0.9 },
  ],
  // Documented here, mirrored by the media queries in style.css.
  bp: { tablet: 900, phone: 600, story: 760 },
};

const kebab = (s) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

/** Flattens tokens to a `:root{--group-key:value}` rule. Arrays are skipped (JS-only). */
export function cssVars(t = tokens) {
  const lines = [];
  for (const [group, vals] of Object.entries(t)) {
    if (Array.isArray(vals) || typeof vals !== 'object') continue;
    for (const [k, v] of Object.entries(vals)) {
      if (v !== null && typeof v === 'object') continue;
      if (typeof v === 'boolean') continue;
      const val = group === 'dur' ? `${v}s` : group === 'bp' ? `${v}px` : v;
      lines.push(`--${group}-${kebab(k)}:${val};`);
    }
  }
  return `:root{${lines.join('')}}`;
}

/** 'cubic-bezier(.16,1,.3,1)' -> '.16,1,.3,1' for the easing function in bezier.js. */
export function bezier(str) {
  const m = /cubic-bezier\(([^)]+)\)/.exec(str);
  if (!m) throw new Error('not a cubic-bezier: ' + str);
  return m[1].replace(/\s+/g, '');
}

import { buildSchema, validateOverrides } from './theme-schema.js';

// ---- theme: content/theme.json is merged over the defaults above ----
export const FONTS = {
  Italiana: "'Italiana', 'Cormorant Garamond', Georgia, serif",
  'Cormorant Garamond': "'Cormorant Garamond', Georgia, serif",
  'Hanken Grotesk': "'Hanken Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif",
};
export const INTENSITY = { subtle: 0.5, normal: 1, strong: 1.5 };

/** Mix a #rrggbb colour toward white. */
export function lighten(hex, amount = 0.12) {
  const n = parseInt(String(hex).slice(1), 16);
  const ch = (shift) => Math.round(((n >> shift) & 255) + (255 - ((n >> shift) & 255)) * amount);
  return '#' + [16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, '0')).join('');
}

const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const sameShape = (a, b) =>
  Array.isArray(b) ? Array.isArray(a) && a.length === b.length && b.every((x, i) => sameShape(a[i], x)) : typeof a === typeof b && (typeof b !== 'number' || isNum(a));

/** Set a value at a dotted path, only if the path exists in `base` and the value has the same shape. */
export function applyOverride(t, base, path, value) {
  const keys = String(path).split('.');
  if (keys.some((k) => UNSAFE.has(k))) return false;
  let b = base;
  let cur = t;
  for (const k of keys.slice(0, -1)) {
    if (b == null || typeof b !== 'object' || !(k in b)) return false;
    b = b[k];
    cur = cur[k];
  }
  const last = keys.at(-1);
  if (b == null || typeof b !== 'object' || !(last in b) || !sameShape(value, b[last])) return false;
  cur[last] = structuredClone(value);
  return true;
}

/**
 * Returns a copy of `base` with the theme applied. A theme is { intensity, overrides }, where `overrides` maps a
 * dotted path in the defaults (e.g. "dur.hover") to a new value. Missing or partial themes give the defaults.
 * Order: intensity scales the base values first, so an explicit override always wins.
 */
export function mergeTheme(base, theme) {
  const t = structuredClone(base);
  const th = theme && typeof theme === 'object' ? theme : {};
  const k = INTENSITY[th.intensity] ?? 1;
  t.story.propDrift *= k;
  t.story.pairParallax *= k;
  t.runs.parallax *= k;
  t.motion.enterY *= k;
  t.motion.tagShift *= k;
  t.motion.menuY *= k;
  t.motion.rollStagger *= k;
  const ov = th.overrides && typeof th.overrides === 'object' ? th.overrides : {};
  const schema = buildSchema(base);
  for (const [path, value] of Object.entries(ov)) if (!Object.keys(validateOverrides({ [path]: value }, schema)).length) applyOverride(t, base, path, value);
  // derived values
  if (ov['color.rose'] && !ov['color.rose-hover'] && /^#[0-9a-f]{6}$/i.test(t.color.rose)) t.color['rose-hover'] = lighten(t.color.rose);
  const m = /^#([0-9a-f]{6})$/i.exec(t.color.page);
  if (m) t.scrim['page-rgb'] = [16, 8, 0].map((sh) => (parseInt(m[1], 16) >> sh) & 255).join(',');
  const L = t.logo;
  t.size.logo = `clamp(${L.min}px, ${L.vw}vw, ${L.max}px)`;
  t.size['logo-phone'] = `min(${L['phone-vw']}vw, ${L['phone-max']}px)`;
  return t;
}

/**
 * The saved design is never built into the script bundle, so one bundle works with any design. Each page carries it
 * as <script type="application/json" id="theme"> (see themeTag in shell.js) and the browser reads it from there. In
 * Node (tests, the dev server's page rendering) it is read from content/theme.json when that file exists; the gallery
 * app passes its own saved design to the render functions instead.
 */
export function readPageTheme(doc) {
  try {
    const el = doc && doc.getElementById('theme');
    return el ? JSON.parse(el.textContent) : undefined;
  } catch {
    return undefined;
  }
}

let theme;
if (typeof document !== 'undefined') theme = readPageTheme(document);
else if (typeof process !== 'undefined' && process.versions && process.versions.node) {
  try {
    const mod = 'node:fs';
    const { readFileSync } = await import(/* @vite-ignore */ mod);
    theme = JSON.parse(readFileSync(new URL('../content/theme.json', import.meta.url), 'utf8'));
  } catch {
    theme = undefined; // no theme file: defaults
  }
}
export const tokens = mergeTheme(defaults, theme);
