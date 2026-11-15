// A schema generated from the defaults in tokens.js, so every design value is editable on the settings page
// and validated on save. Nothing is listed by hand except labels, help text and ranges (all optional).

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)|hsla?\([^;{}<>]*\))$/i;
export const isColor = (s) => typeof s === 'string' && COLOR.test(s.trim());
export const isEasing = (s) => typeof s === 'string' && /^cubic-bezier\(\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*\)$/.test(s.trim());
/** Free-text CSS values (font stacks, clamp() sizes) may not contain anything that could escape a declaration. */
export const isSafeCss = (s) => typeof s === 'string' && s.length > 0 && s.length <= 200 && /^[\w\s.,()%#'"\-+/*]+$/.test(s);

const isNumArr = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === 'number');
const isMatrix = (a) => Array.isArray(a) && a.length > 0 && a.every(isNumArr);

/** Every leaf of the defaults: { path, value }. Arrays of numbers (and of those) are single leaves. */
export function walkLeaves(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) {
      if (isNumArr(v) || isMatrix(v)) out.push({ path, value: v });
      else v.forEach((item, i) => (item !== null && typeof item === 'object' ? out.push(...walkLeaves(item, `${path}.${i}`)) : out.push({ path: `${path}.${i}`, value: item })));
    } else if (v !== null && typeof v === 'object') out.push(...walkLeaves(v, path));
    else out.push({ path, value: v });
  }
  return out;
}

// Descriptions: path -> [label, help]. Anything missing falls back to a humanised path.
export const DESCRIPTIONS = {
  'color.page': ['Page colour', 'Background of the light pages.'],
  'color.ink': ['Ink', 'Text colour on the light pages.'],
  'color.overlay': ['Dark overlay', 'Background of the menu and the dark home page.'],
  'color.light': ['Light text', 'Text colour used on dark backgrounds.'],
  'color.rose': ['Rose accent', 'Accent colour for hover states and small highlights.'],
  'color.rose-hover': ['Rose accent (hover)', 'Slightly lighter accent used while hovering.'],
  'color.rule': ['Menu rules', 'Colour of the thin lines between menu rows.'],
  'shade.alpha': ['Home photo shade', 'How dark the layer over the home photos is (0 to 1).'],
  'shade.story': ['Story hero shade', 'How dark the layer over story page hero photos is (0 to 1).'],
  'scrim.dark': ['Header scrim, dark', 'Strength of the dark gradient behind the header over photos.'],
  'scrim.light': ['Header scrim, light', 'Strength of the light gradient behind the header over the page.'],
  'font.heading': ['Heading font', 'Font stack for large titles and category words.'],
  'font.body': ['Body font', 'Font stack for text and small labels.'],
  'font.italic': ['Italic font', 'Font stack for the italic paragraphs.'],
  'size.cat': ['Category word size', 'Size of the big words on the home page (a CSS clamp()).'],
  'size.menu': ['Menu word size', 'Size of the words in the full-screen menu.'],
  'size.h2': ['Heading size', 'Size of medium headings.'],
  'size.label': ['Label size', 'Size of the small tracked capitals.'],
  'size.body': ['Body size', 'Base text size.'],
  'size.title': ['Story title size', 'Size of the giant title on story pages without a photo hero.'],
  'size.chapter': ['Chapter title size', 'Size of each chapter’s title on story pages.'],
  'story.chapterNumbers': ['Chapter numbers', 'Show “Chapter 01” above each chapter title.'],
  'story.chapterWord': ['Word before the number', 'Shown before each chapter number, e.g. “Chapter” or “Part”.'],
  'size.title-photo': ['Story title size (photo hero)', 'Size of the giant title over the hero photo.'],
  'size.gutter': ['Page gutter', 'Side padding of the page.'],
  'tracking.heading': ['Heading letter spacing', 'Extra space between letters in titles.'],
  'tracking.label': ['Label letter spacing', 'Extra space between letters in small capitals.'],
  'logo.min': ['Logo minimum width (px)', 'The logo never gets narrower than this.'],
  'logo.vw': ['Logo width (% of screen)', 'Logo width as a share of the screen width.'],
  'logo.max': ['Logo maximum width (px)', 'The logo never gets wider than this.'],
  'logo.phone-vw': ['Logo width on phones (%)', 'Logo width on phones as a share of the screen.'],
  'logo.phone-max': ['Logo maximum on phones (px)', 'The logo never gets wider than this on phones.'],
  cascade: ['Home word offsets (vw)', 'How far each home word is shifted sideways, in order. Repeats if there are more words.'],
  'home.dwell': ['Slideshow dwell (s)', 'Seconds each home photo stays before the next.'],
  'home.pool': ['Slideshow photos per category', 'How many photos each category cycles through.'],
  'home.slideshow': ['Home slideshow', 'Cycle through each category’s photos.'],
  'home.autoplay': ['Autoplay when idle', 'Keep playing through the categories when nobody is hovering.'],
  'menu.rowPreviews': ['Menu row previews', 'A + on each menu row that opens thumbnails and a gallery link. Off leaves the rows as plain links.'],
  'header.homeIcon': ['Home icon', 'A small house icon at the top right of every page except the home page, linking back to it.'],
  'header.hide': ['Hide header on scroll', 'Slide the header away when scrolling down, back when scrolling up.'],
  'header.hide-duration': ['Header slide time (s)', 'How long the header takes to hide or show.'],
  'header.hide-after': ['Header always shown above (px)', 'The header never hides within this distance of the top.'],
  'lenis.lerp': ['Smooth scrolling softness', 'Lower is smoother and slower (0.05 to 0.3).'],
  'lenis.jump': ['Chapter jump time (s)', 'Duration of the scroll when you jump to a chapter.'],
  'ease.out': ['Ease: out', 'Fast start, gentle stop. Used for most movement.'],
  'ease.soft': ['Ease: soft', 'A softer version used for crossfades.'],
  'ease.in': ['Ease: in', 'Slow start, used when things leave.'],
  'dur.micro': ['Micro transition (s)', 'Small colour changes.'],
  'dur.hover': ['Hover transition (s)', 'Hover effects on links and buttons.'],
  'dur.fade': ['Home crossfade (s)', 'Time for one home photo to fade into the next.'],
  'dur.menu': ['Menu open (s)', 'Time for the menu to fade in.'],
  'dur.menuOut': ['Menu close (s)', 'Time for the menu to fade out.'],
  'dur.row': ['Menu row expand (s)', 'Time for a menu row to open its thumbnails.'],
  'dur.enter': ['Entrance (s)', 'Time for elements to slide in on load and on scroll.'],
  'motion.enterY': ['Entrance distance (px)', 'How far elements travel when they slide in.'],
  'motion.enterStagger': ['Entrance stagger (s)', 'Delay between items sliding in.'],
  'motion.tagShift': ['Tagline slide (px)', 'How far the hover tagline slides.'],
  'motion.roll': ['Letter roll time (s)', 'Time for each letter to roll on hover.'],
  'motion.rollStagger': ['Letter roll stagger (s)', 'Delay between neighbouring letters.'],
  'motion.rollPercent': ['Letter roll distance (%)', 'How far letters travel before they are hidden.'],
  'motion.dim': ['Dimmed words', 'Opacity of the other home words while hovering one.'],
  'motion.menuY': ['Menu row slide (px)', 'How far menu rows slide in.'],
  'motion.menuStep': ['Menu row stagger (s)', 'Delay between menu rows appearing.'],
  'motion.menuRamp': ['Menu row stagger growth (s)', 'How much the stagger grows for later rows.'],
  'motion.smooth': ['Smooth scrolling', 'Use eased, smooth scrolling on desktop.'],
  'story.propDrift': ['Hero prop drift (vh)', 'How far floating props rise while scrolling (props hero only).'],
  'story.propDepthPhone': ['Hero prop depth on phones', 'Share of the drift used on phones.'],
  'story.pairParallax': ['Pair parallax (vh)', 'Image drift in pair chapters.'],
  'story.pinZoom': ['Zoom pin length (svh)', 'Scroll length of zoom-to-full chapters.'],
  'story.pinZoomPhone': ['Zoom pin length on phones (svh)', 'The same on phones.'],
  'story.heroFade': ['Hero title fade-in (s)', 'Time for the story title to fade in.'],
  'story.heroFaint': ['Hero title start opacity', 'How faint the title starts.'],
  'story.tileHover': ['Tile hover scale', 'How much tiles grow under the pointer.'],
  'story.card': ['Chapter card', 'Show the chapter list on the left (desktop) and the chip (phones).'],
  'zgrid.tile': ['Grid tile size (vw)', 'Final tile width, as a share of the screen width.'],
  'zgrid.pin': ['Grid scroll length (svh)', 'How much scrolling the zoom grid takes.'],
  'zgrid.pin-phone': ['Grid scroll length on phones (svh)', 'The same on phones.'],
  'zgrid.pace': ['Grid pace curve', 'Maps scroll progress to motion progress: first row is scroll, second is motion. A flatter middle slows the closing-up.'],
  'zgrid.text-at': ['Paragraph opens at', 'Motion progress at which the grid paragraph opens (0 to 1).'],
  'zgrid.phone-zoom': ['Grid zoom on phones', 'Magnification of the grid about its centre on phones.'],
  'zgrid.text-open': ['Paragraph open time (s)', 'Seconds for the label and paragraph to rise.'],
  'zgrid.text-words': ['Paragraph words time (s)', 'Seconds the words take to appear one after another.'],
  'zgrid.text-close': ['Paragraph close speed', 'How much faster the paragraph closes than it opens.'],
  'zgrid.p': ['Grid keyframe progress', 'Motion progress values the keyframes below are measured at.'],
  'zgrid.s': ['Grid tile size keyframes (vw)', 'Tile width at each keyframe.'],
  'zgrid.x.L': ['Grid left column x (vw)', 'Left edge of the left column at each keyframe.'],
  'zgrid.x.M': ['Grid middle column x (vw)', 'Left edge of the middle column at each keyframe.'],
  'zgrid.x.R': ['Grid right column x (vw)', 'Left edge of the right column at each keyframe.'],
  'zgrid.side': ['Grid side tile tops (vh)', 'Top of each side-column tile (rows) at each keyframe (columns).'],
  'zgrid.mid': ['Grid middle tile tops (vh)', 'Top of each middle-column tile (rows) at each keyframe (columns).'],
  'runs.rows': ['Rows per chapter', 'Default number of photo rows in a chapter.'],
  'runs.parallax': ['Photo parallax strength', 'How far images drift inside their frames (share of frame height).'],
  'runs.phone-factor': ['Parallax on phones', 'Share of the parallax used on phones.'],
  'runs.wide-fade': ['Wide photo start opacity', 'Wide photos fade from this opacity to full.'],
  'runs.pattern': ['Row layout pattern', 'The order of row layouts a chapter cycles through.'],
  'bp.tablet': ['Tablet breakpoint (px)', 'Reference only: the stylesheet uses its own media queries.'],
  'bp.phone': ['Phone breakpoint (px)', 'Reference only.'],
  'bp.story': ['Story phone breakpoint (px)', 'Reference only.'],
};

const humanise = (path) => path.replace(/[.\-_]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase());

// Ranges by path pattern (first match wins); otherwise derived from the default value.
const RANGES = [
  [/^(shade|scrim)\./, { min: 0, max: 1, step: 0.01 }],
  [/^motion\.dim$|story\.heroFaint$|^runs\.wide-fade$|text-at$|^lenis\.lerp$/, { min: 0, max: 1, step: 0.01 }],
  [/^dur\./, { min: 0, max: 5, step: 0.05 }],
  [/-(duration)$|^zgrid\.text-(open|words)$|^story\.heroFade$|^home\.dwell$|^lenis\.jump$/, { min: 0, max: 20, step: 0.05 }],
  [/^motion\.roll(Stagger)?$|enterStagger$|menuStep$|menuRamp$/, { min: 0, max: 1, step: 0.005 }],
  [/^logo\./, { min: 10, max: 800, step: 1 }],
  [/^zgrid\.p\./, { min: 0, max: 1, step: 0.01 }],
  [/^zgrid\.pin/, { min: 100, max: 1000, step: 10 }],
  [/^zgrid\.(phone-zoom|text-close)$/, { min: 0.5, max: 4, step: 0.1 }],
  [/^home\.pool$/, { min: 1, max: 12, step: 1 }],
  [/^runs\.rows$/, { min: 1, max: 12, step: 1 }],
  [/^runs\.parallax$|^runs\.phone-factor$/, { min: 0, max: 1, step: 0.01 }],
  [/^header\.hide-after$/, { min: 0, max: 600, step: 10 }],
  [/^bp\./, { min: 200, max: 3000, step: 1 }],
];

function rangeFor(path, def) {
  for (const [re, r] of RANGES) if (re.test(path)) return r;
  const a = Math.abs(def);
  const step = Number.isInteger(def) ? 1 : a < 1 ? 0.01 : 0.1;
  return { min: def < 0 ? -Math.max(100, a * 4) : 0, max: Math.max(a * 4, def < 0 ? 100 : 10), step };
}

const PRESETS = { 'cubic-bezier(.16,1,.3,1)': 'Out (default)', 'cubic-bezier(.22,1,.36,1)': 'Soft (default)', 'cubic-bezier(.55,0,1,.45)': 'In (default)', 'cubic-bezier(.4,0,.2,1)': 'Standard', 'cubic-bezier(.25,.1,.25,1)': 'CSS ease', 'cubic-bezier(0,0,.58,1)': 'Ease out', 'cubic-bezier(.42,0,1,1)': 'Ease in', 'cubic-bezier(.76,0,.24,1)': 'Ease in-out (strong)' };
export const EASING_PRESETS = PRESETS;

import { PHONE_STYLES } from './phone.js';

/** The full schema, one entry per leaf of the defaults. */
export function buildSchema(defaults) {
  const layoutNames = Object.keys((defaults.runs && defaults.runs.layouts) || {});
  return walkLeaves(defaults).map(({ path, value }) => {
    const [label, help] = DESCRIPTIONS[path] || [humanise(path), `Changes “${humanise(path)}” (${path}).`];
    const base = { path, group: path.split('.')[0], def: value, label, help };
    if (typeof value === 'boolean') return { ...base, kind: 'bool' };
    if (typeof value === 'number') return { ...base, kind: 'number', ...rangeFor(path, value) };
    if (Array.isArray(value)) return { ...base, kind: isMatrix(value) ? 'matrix' : 'numbers' };
    if (isColor(value)) return { ...base, kind: 'color' };
    if (isEasing(value)) return { ...base, kind: 'easing' };
    if (path.startsWith('font.')) return { ...base, kind: 'font' };
    if (path === 'runs.pattern' || path.startsWith('runs.pattern.')) return { ...base, kind: 'layout', options: layoutNames };
    if (/^runs\.phone\.[^.]+$/.test(path)) return { ...base, kind: 'layout', options: Object.keys(PHONE_STYLES), labels: PHONE_STYLES };
    if (/^runs\.layouts\.[^.]+\.\d+\.kind$/.test(path)) return { ...base, kind: 'portraitlandscape', options: ['p', 'l'] };
    return { ...base, kind: 'css' };
  });
}

/** Validate theme overrides against the schema. Returns { path: message }. */
export function validateOverrides(overrides, schema) {
  const e = {};
  if (overrides === undefined) return e;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return { overrides: 'Must be an object' };
  const byPath = new Map(schema.map((s) => [s.path, s]));
  for (const [path, v] of Object.entries(overrides)) {
    const s = byPath.get(path);
    const key = `overrides.${path}`;
    if (!s) { e[key] = 'Unknown setting'; continue; }
    switch (s.kind) {
      case 'bool': if (typeof v !== 'boolean') e[key] = 'On or off'; break;
      case 'number':
        if (typeof v !== 'number' || !Number.isFinite(v)) e[key] = 'Enter a number';
        else if (v < s.min || v > s.max) e[key] = `Enter a number from ${s.min} to ${s.max}`;
        break;
      case 'color': if (!isColor(v)) e[key] = 'Use a colour like #1c1813 or rgba(0,0,0,.5)'; break;
      case 'easing': if (!isEasing(v)) e[key] = 'Use cubic-bezier(x1, y1, x2, y2)'; break;
      case 'numbers':
        if (!Array.isArray(v) || v.length !== s.def.length || !v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e5)) e[key] = `Enter ${s.def.length} numbers`;
        break;
      case 'matrix':
        if (!Array.isArray(v) || v.length !== s.def.length || !v.every((r, i) => Array.isArray(r) && r.length === s.def[i].length && r.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e5))) e[key] = 'Keep the same number of rows and columns';
        break;
      case 'layout':
      case 'portraitlandscape':
        if (!s.options.includes(v)) e[key] = `Choose one of: ${s.options.join(', ')}`;
        break;
      default: if (!isSafeCss(v)) e[key] = 'Use plain CSS (no ; { } < >)';
    }
  }
  return e;
}

/** Set (or clear) one override. A value equal to the default removes the override, so theme.json holds only changes. */
export function setOverride(overrides, schema, path, value) {
  const s = schema.find((x) => x.path === path);
  if (!s) return overrides;
  if (JSON.stringify(value) === JSON.stringify(s.def)) delete overrides[path];
  else overrides[path] = value;
  return overrides;
}
