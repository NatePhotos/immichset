// Validation shared by the settings page's save endpoint, scripts/check-content.mjs and the tests.
// Each validator returns an object { 'field.path': 'message' }; an empty object means valid.
import { url, telHref } from './html.js';
import { defaults, INTENSITY } from './tokens.js';
import { buildSchema, validateOverrides } from './theme-schema.js';
import { PHONE_STYLES } from './phone.js';

export const SCHEMA = buildSchema(defaults);
export const RESERVED_KEYS = ['src', 'public', 'content', 'scripts', 'settings', 'test', 'dist', 'node_modules', 'about', 'inquire', 'fonts', 'photos', 'assets', 'home', 'index'];
const LAYOUTS = Object.keys(defaults.runs.layouts);
const INQUIRY_IDS = ['name', 'email', 'phone', 'date', 'looking', 'location', 'heard', 'message'];
const short = (e, path, v, max, label = 'Text') => { if (v !== undefined && (typeof v !== 'string' || v.length > max)) e[path] = `${label} must be text up to ${max} characters`; };

const isStr = (s) => typeof s === 'string' && s.trim().length > 0;
const HEX = /^#[0-9a-f]{6}$/i;
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const CHAPTER_TYPES = ['hero', 'zgrid', 'wide', 'chapter', 'bio', 'how', 'zoom', 'pair', 'end'];
const specKey = (s) => (typeof s === 'string' ? s.split(':')[0] : s && s.from);

export function validateTheme(theme) {
  const t = theme || {};
  const e = {};
  if (t.intensity !== undefined && !(t.intensity in INTENSITY)) e.intensity = 'Choose subtle, normal or strong';
  Object.assign(e, validateOverrides(t.overrides, SCHEMA));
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
    if (c && c.exclude !== undefined && !(Array.isArray(c.exclude) && c.exclude.every((x) => typeof x === 'string' && x.length < 300))) e[`categories.${k}.exclude`] = 'A list of removed photo ids';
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
  const phone = s.contact && s.contact.phone;
  if (phone !== undefined && phone !== '' && !telHref(phone)) e['contact.phone'] = 'Enter a phone number like (555) 123-4567';
  const ic = s.inquire && s.inquire.contact;
  if (ic !== undefined) {
    if (!ic || typeof ic !== 'object' || Array.isArray(ic)) e['inquire.contact'] = 'Invalid';
    else {
      if (ic.show !== undefined && typeof ic.show !== 'boolean') e['inquire.contact.show'] = 'On or off';
      short(e, 'inquire.contact.heading', ic.heading, 80, 'Heading');
    }
  }
  if (!s.inquire || !isStr(s.inquire.title)) e['inquire.title'] = 'Required';
  if (!s.inquire || !isStr(s.inquire.intro)) e['inquire.intro'] = 'Required';
  if (!s.inquire || !isStr(s.inquire.submit)) e['inquire.submit'] = 'Required';
  if (!s.inquire || !isStr(s.inquire.thanks)) e['inquire.thanks'] = 'Required';
  short(e, 'inquire.thanksSent', s.inquire && s.inquire.thanksSent, 600, 'Thank-you message');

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

  // ---- extras: categories, menu, SEO, inquiry fields, chapter options ----
  (s.categories || []).forEach((c, i) => {
    const p = `categories.${i}`;
    if (typeof c.key === 'string') {
      if (!/^[a-z0-9-]{1,40}$/.test(c.key)) e[`${p}.key`] = 'Keys use lowercase letters, digits and dashes';
      else if (RESERVED_KEYS.includes(c.key)) e[`${p}.key`] = 'That name is reserved';
    }
    short(e, `${p}.label`, c.label, 60);
    short(e, `${p}.tagline`, c.tagline, 100);
    if (c.sub) link(e, `${p}.sub`, c.sub);
    if (c.video !== undefined && c.video !== '' && url(c.video) === '#') e[`${p}.video`] = 'Use a web address or a site path like /clips/a.mp4';
    if (c.pool !== undefined && !(Array.isArray(c.pool) && c.pool.length <= 20 && c.pool.every((n) => Number.isInteger(n) && n >= 0 && n < 100))) e[`${p}.pool`] = 'Pick up to 20 photos';
    short(e, `${p}.menuLabel`, c.menuLabel, 60);
    if (c.menuHref !== undefined && c.menuHref !== '' && url(c.menuHref) === '#') e[`${p}.menuHref`] = 'Use a link like /portraits/';
    if (c.menuFrom !== undefined && c.menuFrom !== '' && !keys.has(c.menuFrom)) e[`${p}.menuFrom`] = 'Unknown category';
  });
  if ((s.header && s.header.links || []).length > 8) e['header.links'] = 'At most 8 links';
  if ((s.categories || []).length > 12) e.categories = 'At most 12 categories';
  short(e, 'menu.footerLeft', s.menu && s.menu.footerLeft, 120);
  const seo = s.seo || {};
  short(e, 'seo.titleSuffix', seo.titleSuffix, 60, 'Title suffix');
  short(e, 'seo.homeTitle', seo.homeTitle, 90, 'Home title');
  short(e, 'seo.description', seo.description, 300, 'Description');
  if (!isStr(seo.homeTitle)) e['seo.homeTitle'] = 'Required';
  if (seo.ogImage !== undefined && seo.ogImage !== '') {
    if (!/^[a-z0-9-]+:\d{1,3}$/.test(seo.ogImage) || (cats && !cats[seo.ogImage.split(':')[0]])) e['seo.ogImage'] = 'Pick a photo';
  }
  short(e, 'home.description', s.home && s.home.description, 300, 'Description');
  if (s.home && s.home.intro && s.home.intro.show !== undefined && typeof s.home.intro.show !== 'boolean') e['home.intro.show'] = 'On or off';
  short(e, 'inquire.description', s.inquire && s.inquire.description, 300, 'Description');
  (s.pages || []).forEach((pg, pi) => {
    short(e, `pages.${pi}.description`, pg.description, 300, 'Description');
    if (pg.photosOnly !== undefined && typeof pg.photosOnly !== 'boolean') e[`pages.${pi}.photosOnly`] = 'On or off';
    (pg.chapters || []).forEach((ch, ci) => {
      const c = `pages.${pi}.chapters.${ci}`;
      if (ch.layout !== undefined && !(Array.isArray(ch.layout) && ch.layout.length <= 12 && ch.layout.every((n) => LAYOUTS.includes(n)))) e[`${c}.layout`] = `Use layout names: ${LAYOUTS.join(', ')}`;
      if (ch.show !== undefined && typeof ch.show !== 'boolean') e[`${c}.show`] = 'On or off';
      if (ch.type === 'hero' && ch.style !== undefined && !['photo', 'props', 'plain', 'simple'].includes(ch.style)) e[`${c}.style`] = 'photo, props, plain or simple';
      if (ch.plan !== undefined) {
        const names = Object.keys(defaults.runs.layouts);
        if (!(Array.isArray(ch.plan) && ch.plan.length <= 30 && ch.plan.every((r) => r && names.includes(r.layout) && (r.phone === undefined || Object.keys(PHONE_STYLES).includes(r.phone)) && Array.isArray(r.photos) && r.photos.length <= 3 && r.photos.every((n) => n === null || (Number.isInteger(n) && n >= 0 && n < 200))))) e[`${c}.plan`] = 'Each row needs a layout and photo numbers';
      }
      if (ch.photos && typeof ch.photos === 'object') {
        if (ch.photos.start !== undefined && !(Number.isInteger(ch.photos.start) && ch.photos.start >= 0 && ch.photos.start < 200)) e[`${c}.photos.start`] = 'A whole number from 0 to 199';
        if (ch.photos.list !== undefined && !(Array.isArray(ch.photos.list) && ch.photos.list.length <= 30 && ch.photos.list.every((n) => n === null || (Number.isInteger(n) && n >= 0 && n < 200)))) e[`${c}.photos.list`] = 'Pick up to 30 photos';
        if (ch.photos.count !== undefined && !(Number.isInteger(ch.photos.count) && ch.photos.count >= 1 && ch.photos.count <= 30)) e[`${c}.photos.count`] = 'A whole number from 1 to 30';
      }
      short(e, `${c}.cue`, ch.cue, 40);
      short(e, `${c}.label`, ch.label, 80);
      short(e, `${c}.text`, ch.text, 1500);
    });
  });
  const fields = (s.inquire && s.inquire.fields) || {};
  if (typeof fields !== 'object' || Array.isArray(fields)) e['inquire.fields'] = 'Must be an object';
  else for (const [id, f] of Object.entries(fields)) {
    const p = `inquire.fields.${id}`;
    if (!INQUIRY_IDS.includes(id)) { e[p] = 'Unknown field'; continue; }
    short(e, `${p}.label`, f.label, 120, 'Label');
    short(e, `${p}.placeholder`, f.placeholder, 120, 'Placeholder');
    for (const b of ['required', 'show']) if (f[b] !== undefined && typeof f[b] !== 'boolean') e[`${p}.${b}`] = 'On or off';
    if (['name', 'email', 'message'].includes(id) && (f.show === false || f.required === false)) e[p] = 'This field is always shown and required';
  }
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
