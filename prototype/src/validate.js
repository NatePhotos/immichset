// Validation shared by the settings page's save endpoint, scripts/check-content.mjs and the tests.
// Each validator returns an object { 'field.path': 'message' }; an empty object means valid.
import { url } from './html.js';
import { FONTS, INTENSITY } from './tokens.js';

const isStr = (s) => typeof s === 'string' && s.trim().length > 0;
const HEX = /^#[0-9a-f]{6}$/i;
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const CHAPTER_TYPES = ['hero', 'zgrid', 'wide', 'chapter', 'bio', 'how', 'zoom', 'pair', 'end'];
const specKey = (s) => (typeof s === 'string' ? s.split(':')[0] : s && s.from);

export function validateTheme(theme) {
  const e = {};
  const t = theme || {};
  for (const k of ['page', 'ink', 'rose', 'overlay']) if (t.color && t.color[k] !== undefined && !HEX.test(t.color[k])) e[`color.${k}`] = 'Use a colour like #1c1813';
  for (const k of ['heading', 'body', 'italic']) if (t.font && t.font[k] !== undefined && !FONTS[t.font[k]]) e[`font.${k}`] = 'Choose one of the bundled fonts';
  const num = (path, v, lo, hi) => {
    if (v === undefined) return;
    if (!Number.isFinite(Number(v)) || Number(v) < lo || Number(v) > hi) e[path] = `Enter a number from ${lo} to ${hi}`;
  };
  num('logo.vw', t.logo && t.logo.vw, 10, 40);
  const m = t.motion || {};
  if (m.intensity !== undefined && !(m.intensity in INTENSITY)) e['motion.intensity'] = 'Choose subtle, normal or strong';
  if (m.smooth !== undefined && typeof m.smooth !== 'boolean') e['motion.smooth'] = 'On or off';
  num('motion.gridPin', m.gridPin, 200, 800);
  num('motion.gridPace', m.gridPace, 0.2, 0.56);
  num('motion.textAt', m.textAt, 0.4, 0.95);
  num('motion.phoneZoom', m.phoneZoom, 1, 3);
  return e;
}

export function validateConfig(config) {
  const e = {};
  if (!config || typeof config !== 'object') return { config: 'Missing' };
  if (!Number.isInteger(config.max) || config.max < 1 || config.max > 30) e.max = 'A whole number from 1 to 30';
  for (const [k, c] of Object.entries(config.categories || {})) {
    if (!/^[a-z0-9-]+$/.test(k)) e[`categories.${k}`] = 'Keys use lowercase letters, digits and dashes';
    if (!c || !isStr(c.album)) e[`categories.${k}.album`] = 'Album id is required';
    else if (/^[^\s]*$/.test(c.album) === false) e[`categories.${k}.album`] = 'No spaces';
    if (!c || !isStr(c.name)) e[`categories.${k}.name`] = 'Album name is required';
  }
  if (!Object.keys(config.categories || {}).length) e.categories = 'At least one category';
  return e;
}

const link = (e, path, l) => {
  if (!l || !isStr(l.label)) e[`${path}.label`] = 'Label is required';
  if (!l || !isStr(l.href) || url(l.href) === '#') e[`${path}.href`] = 'Use a link like /about/ or https://...';
};

export function validateSite(site, config) {
  const e = {};
  const s = site || {};
  const cats = (config && config.categories) || null;
  if (!isStr(s.name)) e.name = 'Site name is required';
  if (!isStr(s.ariaLabel)) e.ariaLabel = 'Logo label is required';
  if (!s.header || !isStr(s.header.menuLabel)) e['header.menuLabel'] = 'Required';
  ((s.header && s.header.links) || []).forEach((l, i) => link(e, `header.links.${i}`, l));
  link(e, 'header.cta', s.header && s.header.cta);
  if (!s.footer || !isStr(s.footer.left)) e['footer.left'] = 'Required';
  ((s.footer && s.footer.links) || []).forEach((l, i) => link(e, `footer.links.${i}`, l));
  ((s.menu && s.menu.secondary) || []).forEach((l, i) => link(e, `menu.secondary.${i}`, l));
  if (!s.contact || !EMAIL.test(s.contact.email || '')) e['contact.email'] = 'Enter an email address';
  if (!s.contact || url(s.contact.instagram) === '#' ) e['contact.instagram'] = 'Enter a full web address';
  if (!s.inquire || !isStr(s.inquire.title)) e['inquire.title'] = 'Required';
  if (!s.inquire || !isStr(s.inquire.intro)) e['inquire.intro'] = 'Required';
  if (!s.inquire || !isStr(s.inquire.submit)) e['inquire.submit'] = 'Required';
  if (!s.inquire || !isStr(s.inquire.thanks)) e['inquire.thanks'] = 'Required';

  const keys = new Set();
  (s.categories || []).forEach((c, i) => {
    const p = `categories.${i}`;
    if (!isStr(c.key) || keys.has(c.key)) e[`${p}.key`] = 'Key must be unique';
    keys.add(c.key);
    if (cats && !cats[c.key]) e[`${p}.key`] = 'No album is set up for this category';
    if (!isStr(c.label)) e[`${p}.label`] = 'Label is required';
    if (!isStr(c.tagline)) e[`${p}.tagline`] = 'Tagline is required';
    if (!isStr(c.href) || url(c.href) === '#') e[`${p}.href`] = 'Use a link like /portraits/';
    if (c.photo !== undefined && !(Number.isInteger(c.photo) && c.photo >= 0)) e[`${p}.photo`] = 'Pick a photo';
  });
  if (!keys.size) e.categories = 'At least one category';
  if (!s.home || !keys.has(s.home.defaultCategory)) e['home.defaultCategory'] = 'Must be one of the categories';

  (s.pages || []).forEach((pg, pi) => {
    const p = `pages.${pi}`;
    if (!isStr(pg.key)) e[`${p}.key`] = 'Required';
    if (!isStr(pg.title)) e[`${p}.title`] = 'Required';
    if (pg.next && !keys.has(pg.next)) e[`${p}.next`] = 'Unknown category';
    const ids = new Set();
    const chs = pg.chapters || [];
    if (!chs.length || chs[0].type !== 'hero') e[`${p}.chapters`] = 'First chapter must be the hero';
    else if (chs.at(-1).type !== 'end') e[`${p}.chapters`] = 'Last chapter must be the end';
    chs.forEach((ch, ci) => {
      const c = `${p}.chapters.${ci}`;
      if (!CHAPTER_TYPES.includes(ch.type)) e[`${c}.type`] = 'Unknown chapter type';
      if (!isStr(ch.id) || ids.has(ch.id)) e[`${c}.id`] = 'Id must be unique';
      ids.add(ch.id);
      if (!isStr(ch.name)) e[`${c}.name`] = 'Name is required';
      if (ch.type === 'chapter') {
        if (!isStr(ch.text)) e[`${c}.text`] = 'Text is required';
        if (ch.rows !== undefined && !(Number.isInteger(ch.rows) && ch.rows >= 1 && ch.rows <= 12)) e[`${c}.rows`] = 'A whole number from 1 to 12';
      }
      if (ch.type === 'bio' && !((ch.paragraphs || []).length && ch.paragraphs.every(isStr))) e[`${c}.paragraphs`] = 'Add at least one paragraph';
      if (ch.type === 'how' && !((ch.items || []).length && ch.items.every((it) => isStr(it.title) && isStr(it.text)))) e[`${c}.items`] = 'Each item needs a title and text';
      if (ch.type === 'hero' && !isStr(ch.title || pg.title)) e[`${c}.title`] = 'Required';
      for (const spec of [ch.props, ch.photos, ch.photo, ch.around, ...(ch.items || []).map((i) => i && i.photo)].filter(Boolean)) {
        const k = specKey(spec);
        if (cats && !cats[k]) e[`${c}.photo`] = `Unknown photo category "${k}"`;
      }
    });
  });
  return e;
}

/** Validate everything the settings page can save. Returns { errors, ok }. */
export function validateAll({ site, theme, config } = {}) {
  const errors = {};
  if (config !== undefined) for (const [k, v] of Object.entries(validateConfig(config))) errors[`config.${k}`] = v;
  if (theme !== undefined) for (const [k, v] of Object.entries(validateTheme(theme))) errors[`theme.${k}`] = v;
  if (site !== undefined) for (const [k, v] of Object.entries(validateSite(site, config))) errors[`site.${k}`] = v;
  return { errors, ok: Object.keys(errors).length === 0 };
}
