// Settings page (dev only). Plain DOM, no framework. State = the three JSON files; the Advanced group is
// generated from the token defaults, so nothing in tokens.js is ever left out.
import { defaults, FONTS, lighten, mergeTheme } from '../src/tokens.js';
import { buildSchema, EASING_PRESETS, setOverride } from '../src/theme-schema.js';
import { addCategory, removeCategory, checkNewKey, shiftPhotoRefs, movePhotoRefs } from '../src/categories.js';
import { pick } from '../src/html.js';
import { ZG_OFFSTAGE } from '../src/components/story.js';
import { planRun, rowGeometry } from '../src/run.js';
import { PHONE_STYLES } from '../src/phone.js';
import { FIELDS, SENT_THANKS } from '../src/components/inquire.js';

const $ = (s) => document.querySelector(s);

// ---------- where this page runs ----------
// On the Mac's dev server (/settings/) it reads and writes content/*.json through the dev endpoints. Inside the gallery
// admin (/admin/newsite/settings/) it uses the admin API, which keeps the content in the app's database; photos show
// through the admin preview, and adding photos (upload, pull) comes from the admin later.
const ADMIN = location.pathname.startsWith('/admin/');
const PREVIEW_BASE = '/admin/newsite-preview';
let REV = 0;
const post = (url, data) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
const slimPhotos = (photos) => Object.fromEntries(Object.entries(photos || {}).map(([k, list]) => [k, (list || []).map((p) => ({
  src: p.src, sm: PREVIEW_BASE + (p.sm ? p.sm.src : p.src), w: p.w, h: p.h, ...(p.uploaded ? { uploaded: true } : {}) }))]));
// In the admin the browser prepares photos (the server has no image tools): a JPEG of at most 2400px and a 720px copy.
const toJpeg = (bmp, max, by, quality) => new Promise((resolve, reject) => {
  const side = by === 'width' ? bmp.width : Math.max(bmp.width, bmp.height);
  const k = Math.min(1, max / side);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make a JPEG'))), 'image/jpeg', quality);
});
const readPhoto = async (blob, name = '') => {
  try { return await createImageBitmap(blob); }
  catch { throw new Error(/\.hei[cf]$/i.test(name) || /hei[cf]/i.test(blob.type) ? 'HEIC photos only open in Safari: use Safari, or export the photo as JPEG' : 'Not a photo this browser can read'); }
};
const enc = encodeURIComponent;
/** A 720px copy of a photo already on the server, made here and sent back. */
async function makeSmall(cat, src) {
  const bmp = await readPhoto(await (await fetch(PREVIEW_BASE + src)).blob());
  const j = await (await fetch(`/api/admin/newsite/photo-sm?cat=${enc(cat)}&src=${enc(src)}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: await toJpeg(bmp, 720, 'width', 0.85) })).json();
  if (j.rev) REV = j.rev;
  if (!j.ok) throw new Error(j.error || 'Could not save the small copy');
}

const API = ADMIN ? {
  async load() {
    const r = await fetch('/api/admin/newsite');
    if (!r.ok) throw new Error(`Could not load the website (${r.status})`);
    const b = await r.json();
    if (!b.content) throw new Error('There is no new website content on the server yet.');
    REV = b.rev;
    return { ...b.content, photos: slimPhotos(b.content.photos), configIsExample: false };
  },
  async photos() { const r = await fetch('/api/admin/newsite'); const b = await r.json(); REV = b.rev; return slimPhotos(b.content.photos); },
  async save(body) {
    const r = await fetch('/api/admin/newsite', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-newsite-rev': String(REV) }, body });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409) return { ok: false, error: 'Someone else saved first. Use Revert to load their changes (yours will be lost), or copy what you need first.' };
    if (j.ok) { REV = j.rev; try { parent.postMessage({ type: 'newsite-saved' }, location.origin); } catch {} }
    return j;
  },
  async remove(cat, src) { const j = await (await post('/api/admin/newsite/photo-remove', { cat, src })).json().catch(() => ({})); if (j.rev) REV = j.rev; return j; },
  async move(cat, from, to) { const j = await (await post('/api/admin/newsite/photo-move', { cat, from, to })).json().catch(() => ({})); if (j.rev) REV = j.rev; return j; },
  /* one photo: the website copy and its small copy, then the original into the category's Immich album */
  async upload(cat, f) {
    const bmp = await readPhoto(f, f.name);
    const r = await fetch(`/api/admin/newsite/upload?cat=${enc(cat)}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: await toJpeg(bmp, 2400, 'long', 0.86) });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!j.ok) return j;
    REV = j.rev;
    await makeSmall(cat, j.src);
    const o = await (await fetch(`/api/admin/newsite/upload-original?cat=${enc(cat)}&src=${enc(j.src)}&filename=${enc(f.name)}`, { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f })).json().catch(() => ({}));
    return { ok: true, immich: o.ok ? 'ok' : o.error || 'not sent' };
  },
  async pull() {
    const j = await (await fetch('/api/admin/newsite/pull', { method: 'POST' })).json().catch(() => ({ error: 'The pull did not answer' }));
    if (j.rev) REV = j.rev;
    return j;
  },
  pageUrl: (p) => (p === 'home' ? `${PREVIEW_BASE}/` : `${PREVIEW_BASE}/${p}/`),
  canAddPhotos: true,
} : {
  async load() { const r = await fetch('/__settings'); if (!r.ok) throw new Error(`Could not load settings (${r.status})`); return r.json(); },
  async photos() { return (await (await fetch('/__settings')).json()).photos; },
  async save(body) { const r = await fetch('/__settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body }); return r.json(); },
  async remove(cat, src) { return (await post('/__photo-remove', { cat, src })).json().catch(() => ({})); },
  async move(cat, from, to) { return (await post('/__photo-move', { cat, from, to })).json().catch(() => ({})); },
  async upload(cat, f) {
    const r = await fetch(`/__upload?cat=${encodeURIComponent(cat)}`, { method: 'POST', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f });
    return r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  },
  async pull() { const j = await (await fetch('/__pull', { method: 'POST' })).json(); return { ...j, text: j.output }; },
  pageUrl: (p) => (p === 'home' ? '/' : `/${p}/`),
  canAddPhotos: true,
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SCHEMA = buildSchema(defaults);
const BY = new Map(SCHEMA.map((s) => [s.path, s]));
const LAYOUTS = Object.keys(defaults.runs.layouts);
const clone = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

let S = null;
let orig = '';
let ogCat = '';

// ---------- state helpers ----------
const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, p, v) {
  const ks = p.split('.');
  let cur = o;
  ks.slice(0, -1).forEach((k, i) => {
    if (cur[k] == null) cur[k] = /^\d+$/.test(ks[i + 1]) ? [] : {};
    cur = cur[k];
  });
  cur[ks.at(-1)] = v;
}
const ov = () => (S.theme.overrides ??= {});
const ovGet = (p) => (p in ov() ? ov()[p] : BY.get(p).def);
const ovHas = (p) => p in ov();
const ovSet = (p, v) => setOverride(ov(), SCHEMA, p, v);

// ---------- the one field builder ----------
let uid = 0;
/**
 * o: { label, help, kind, path | ovr, options, min, max, step, rows, def, special, placeholder, locked }
 * `path` binds to S (site/config/theme); `ovr` binds to a token override (reset-to-default and changed marker included).
 */
function field(o) {
  const id = `c${++uid}`;
  const key = o.ovr || o.path;
  const sc = o.ovr ? BY.get(o.ovr) : null;
  const kind = o.kind || (sc && sc.kind) || 'text';
  const label = o.label || (sc && sc.label) || key;
  const help = o.help || (sc && sc.help) || '';
  let val = o.ovr ? ovGet(o.ovr) : getPath(S, o.path) ?? o.def;
  if (o.special && SPECIAL_READ[o.special]) val = SPECIAL_READ[o.special]();
  const bind = o.ovr ? `data-ovr="${esc(o.ovr)}"` : `data-path="${esc(o.path)}"`;
  const sp = o.special ? ` data-special="${o.special}"` : '';
  const attrs = `${bind}${sp} data-kind="${kind}" id="${id}"`;
  const min = o.min ?? (sc && sc.min);
  const max = o.max ?? (sc && sc.max);
  const step = o.step ?? (sc && sc.step);
  let ctl = '';
  switch (kind) {
    case 'bool': ctl = `<input type="checkbox" ${attrs}${val ? ' checked' : ''}>`; break;
    case 'number': case 'range':
      ctl = `<span class="row"><input type="range" ${attrs} min="${min}" max="${max}" step="${step}" value="${val ?? ''}"><input type="number" ${bind}${sp} data-kind="number" min="${min}" max="${max}" step="${step}" value="${val ?? ''}" aria-label="${esc(label)}"></span>`;
      break;
    case 'color': {
      const hex = /^#[0-9a-f]{6}$/i.test(val || '');
      ctl = `<span class="row"><input type="color" ${bind}${sp} data-kind="color" value="${hex ? val : '#000000'}"${hex ? '' : ' disabled'} aria-label="${esc(label)} picker"><input type="text" ${attrs.replace('data-kind="color"', 'data-kind="colortext"')} value="${esc(val)}"></span>`;
      break;
    }
    case 'select': case 'layout': case 'portraitlandscape': {
      const opts = o.options || (sc && sc.options) || [];
      const names = o.labels || (sc && sc.labels) || {};
      ctl = `<select ${attrs}>${opts.map((x) => `<option value="${esc(x)}"${x === val ? ' selected' : ''}>${esc(names[x] ?? x)}</option>`).join('')}</select>`;
      break;
    }
    case 'font': ctl = `<select ${attrs}>${Object.keys(FONTS).map((n) => `<option${FONTS[n] === val ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`; break;
    case 'easing':
      ctl = `<span class="row"><input type="text" ${attrs} value="${esc(val)}"><select data-preset="${id}" aria-label="Easing presets"><option value="">Presets…</option>${Object.entries(EASING_PRESETS).map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('')}</select></span>`;
      break;
    case 'numbers':
      ctl = `<span class="nums">${val.map((n, i) => `<input type="number" ${bind} data-kind="numbers" data-i="${i}" step="any" value="${n}" aria-label="${esc(label)} ${i + 1}">`).join('')}</span>`;
      break;
    case 'matrix':
      ctl = `<span class="matrix">${val.map((r, i) => `<span class="nums">${r.map((n, j) => `<input type="number" ${bind} data-kind="matrix" data-r="${i}" data-c="${j}" step="any" value="${n}" aria-label="${esc(label)} row ${i + 1} column ${j + 1}">`).join('')}</span>`).join('')}</span>`;
      break;
    case 'textarea': ctl = `<textarea ${attrs} rows="${o.rows || 4}">${esc(val)}</textarea>`; break;
    case 'csv': ctl = `<input type="text" ${attrs} value="${esc((val || []).join(', '))}" placeholder="${esc(o.placeholder || '')}">`; break;
    default: ctl = `<input type="${o.type || 'text'}" ${attrs} value="${esc(val ?? '')}"${o.placeholder ? ` placeholder="${esc(o.placeholder)}"` : ''}${o.readonly ? ' readonly' : ''}>`;
  }
  const changed = o.ovr ? ovHas(o.ovr) : false;
  const reset = o.ovr ? `<button type="button" class="small reset" data-act="reset" data-ovr="${esc(o.ovr)}"${o.special ? ` data-special="${o.special}"` : ''}${changed ? '' : ' hidden'}>Reset</button>` : '';
  const search = `${label} ${key} ${help}`.toLowerCase();
  return `<div class="f${kind === 'bool' ? ' fb' : ''}" data-search="${esc(search)}"${changed ? ' data-changed' : ''}><div class="fh"><label for="${id}">${esc(label)}</label><span class="mod"${changed ? '' : ' hidden'}>changed</span>${reset}</div>${ctl}${help ? `<p class="help">${esc(help)}</p>` : ''}<em class="err" data-err="${esc(o.path || ('theme.overrides.' + o.ovr))}"></em></div>`;
}
const text = (label, path, extra = {}) => field({ label, path, kind: 'text', ...extra });
const area = (label, path, extra = {}) => field({ label, path, kind: 'textarea', ...extra });
const num = (label, path, extra = {}) => field({ label, path, kind: 'number', min: 0, max: 99999, step: 1, ...extra });
const bool = (label, path, extra = {}) => field({ label, path, kind: 'bool', ...extra });
const tok = (p, extra = {}) => field({ ovr: p, ...extra });
const btn = (label, attrs) => `<button type="button" class="small" ${attrs}>${esc(label)}</button>`;
const card = (title, inner, controls = '', search = '') => `<div class="card" data-card><div class="card-head"><h3>${esc(title)}</h3><span class="row">${controls}</span></div>${inner}</div>`;
const move = (list, i, n) => `${i > 0 ? btn('Up', `data-act="move" data-list="${list}" data-i="${i}" data-dir="-1"`) : ''}${i < n - 1 ? btn('Down', `data-act="move" data-list="${list}" data-i="${i}" data-dir="1"`) : ''}`;
const remove = (list, i) => btn('Remove', `data-act="listdel" data-list="${list}" data-i="${i}"`);

function linkList(list, noun, max = 12) {
  const a = getPath(S, list) || [];
  return a.map((l, i) => card(`${noun} ${i + 1}`, `${text('Label', `${list}.${i}.label`)}${text('Link', `${list}.${i}.href`, { help: 'A site path like /about/, or a full https:// address.' })}`, `${move(list, i, a.length)}${remove(list, i)}`)).join('') + (a.length < max ? btn(`Add ${noun.toLowerCase()}`, `data-act="listadd" data-list="${list}"`) : '');
}

const uploader = (key) => !API.canAddPhotos ? '' : `<span class="upwrap"><label class="upload"><span class="small-btn">Upload photos to ${esc(key)}…</span><input type="file" accept="image/*,.heic,.heif" multiple data-upload="${esc(key)}"></label><span class="upmsg" aria-live="polite"></span></span>`;
function picker(path, key, selected, { multi = false } = {}) {
  const list = S.photos[key] || [];
  if (!list.length) return `<p class="note">No photos for “${esc(key)}” yet. Upload some or pull an album under Photos.</p>${uploader(key)}`;
  const sel = multi ? selected || [] : [selected];
  return `<div class="thumbs" role="group" aria-label="Choose a photo">${list.map((p, i) => {
    const at = sel.indexOf(i);
    return `<button type="button" data-act="${multi ? 'pooltoggle' : 'pick'}" data-path="${esc(path)}" data-key="${esc(key)}" data-i="${i}" aria-pressed="${at >= 0}" title="Photo ${i + 1}"><img src="${esc(p.sm)}" alt="Photo ${i + 1}" loading="lazy">${multi && at >= 0 ? `<b>${at + 1}</b>` : ''}</button>`;
  }).join('')}</div>${uploader(key)}`;
}
// ---------- arranging photos by hand ----------
/** Row layouts with the design being edited applied (Advanced can change their shapes). */
const runsNow = () => mergeTheme(defaults, S.theme).runs;
// Plain names for the row layouts, grouped by the kind of photos they hold. Layouts added in tokens.js without a
// name here still appear, under "Other".
const LAYOUT_NAMES = {
  Landscape: { wide: 'Full width', 'landscape-centre': 'One large, centred', 'landscape-left': 'One large, left', 'landscape-right': 'One large, right', 'small-landscape': 'One small, centred', 'pair-landscape': 'Two, staggered', 'landscape-trio': 'Three in a row' },
  Portrait: { 'small-centre': 'One, centred', 'pair-tall': 'Two, big and smaller', 'two-portrait': 'Two, same size', 'pair-mixed': 'Two, smaller and big', triple: 'Three in a row' },
  Mixed: { 'landscape-portrait': 'Landscape, then portrait', 'portrait-landscape': 'Portrait, then landscape' },
};
function phoneGroup() {
  const named = Object.entries(LAYOUT_NAMES).map(([g, m]) => [g, Object.entries(m).filter(([k]) => LAYOUTS.includes(k))]);
  const other = LAYOUTS.filter((k) => !named.some(([, l]) => l.some(([n]) => n === k))).map((k) => [k, k]);
  if (other.length) named.push(['Other', other]);
  return `<p class="note">How each row layout is arranged on phones, everywhere it is used. A hand-arranged row can override this under its page. Use “Phone view” above the preview to see it.</p>` +
    named.map(([g, list]) => `<h3>${esc(g)}</h3>` + list.map(([k, name]) => field({ ovr: `runs.phone.${k}`, kind: 'select', label: name, options: Object.keys(PHONE_STYLES), labels: PHONE_STYLES, help: k })).join('')).join('') +
    `<h3>Other phone settings</h3>${tok('runs.phone-factor')}${tok('zgrid.phone-zoom')}${tok('zgrid.pin-phone')}`;
}
function layoutOptions(sel) {
  const named = new Set(Object.values(LAYOUT_NAMES).flatMap(Object.keys));
  const groups = Object.entries(LAYOUT_NAMES).map(([g, m]) => [g, Object.entries(m).filter(([k]) => LAYOUTS.includes(k))]);
  const other = LAYOUTS.filter((k) => !named.has(k)).map((k) => [k, k]);
  if (other.length) groups.push(['Other', other]);
  return groups.map(([g, list]) => `<optgroup label="${g}">${list.map(([k, name]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(name)}</option>`).join('')}</optgroup>`).join('');
}
let SLOT = null; // the frame or tile waiting for a photo: { pi, ci, kind: 'row' | 'grid', r, k }
const isSlot = (o) => SLOT && Object.keys(o).every((k) => SLOT[k] === o[k]);
const thumb = (key, n) => { const p = Number.isInteger(n) ? (S.photos[key] || [])[n] : null; return p ? `<img src="${esc(p.sm)}" alt="">` : '<span class="auto">auto</span>'; };
/** The photo numbers the page shows now for a chapter when it is automatic. */
function autoPlan(ch, index) {
  const all = S.photos[ch.photos.from] || [];
  const rows = planRun(pick({ photos: S.photos }, ch.photos), { rows: ch.rows, offset: index, layouts: ch.layout }, runsNow());
  return rows.map((r) => ({ layout: r.layout, photos: r.items.map((p) => all.indexOf(p)).map((n) => (n < 0 ? null : n)) }));
}
function strip(pi, ci, key) {
  const list = S.photos[key] || [];
  const here = SLOT && SLOT.pi === pi && SLOT.ci === ci;
  return `<p class="help">${here ? 'Now click a photo to put it in the highlighted place.' : 'Click a place above, then click a photo below to put it there. Places left on “auto” are filled for you.'}</p>
  <div class="thumbs strip${here ? ' armed' : ''}">${list.map((p, i) => `<button type="button" data-act="place" data-pi="${pi}" data-ci="${ci}" data-i="${i}" title="Photo ${i + 1}"><img src="${esc(p.sm)}" alt="Photo ${i + 1}" loading="lazy"><b class="n">${i + 1}</b></button>`).join('')}</div>
  ${here ? btn('Set this place to auto', `data-act="place" data-pi="${pi}" data-ci="${ci}" data-i="-1"`) : ''}`;
}
function phoneSelect(pi, ci, ri, r) {
  const global = ovGet(`runs.phone.${r.layout}`) || 'auto';
  const opts = [['', `Same as Phone settings (${PHONE_STYLES[global] || global})`], ...Object.entries(PHONE_STYLES)];
  return `<label class="phone-sel"><span>On phones</span><select data-path="site.pages.${pi}.chapters.${ci}.plan.${ri}.phone" aria-label="Row ${ri + 1} on phones">${opts.map(([v, name]) => `<option value="${esc(v)}"${(r.phone || '') === v ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`;
}
function rowEditor(pi, ci) {
  const ch = S.site.pages[pi].chapters[ci];
  const key = ch.photos.from;
  if (!Array.isArray(ch.plan) || !ch.plan.length) {
    return `<div class="arr"><span class="pl"><span class="fh"><label>Photo placement</label></span><span class="help">Automatic: photos ${(ch.photos.start || 0) + 1} onward from “${esc(key)}”, laid out for you.</span></span>${btn('Arrange by hand', `data-act="planon" data-pi="${pi}" data-ci="${ci}"`)}</div>`;
  }
  const n = ch.plan.length;
  const rows = ch.plan.map((r, ri) => {
    const g = rowGeometry(r.layout, runsNow().layouts);
    const frames = g.frames.map((f, k) => `<button type="button" class="slot${isSlot({ pi, ci, kind: 'row', r: ri, k }) ? ' on' : ''}" style="left:${f.l}%;top:${f.t}%;width:${f.w}%;aspect-ratio:${f.ar}" data-act="slot" data-pi="${pi}" data-ci="${ci}" data-kind="row" data-r="${ri}" data-k="${k}" title="${f.kind === 'p' ? 'Portrait' : 'Landscape'} frame">${thumb(key, r.photos[k])}</button>`).join('');
    return `<div class="prow"><div class="prow-head"><span class="lbl">Row ${ri + 1}</span><select data-path="site.pages.${pi}.chapters.${ci}.plan.${ri}.layout" aria-label="Row ${ri + 1} layout">${layoutOptions(r.layout)}</select><span class="row">${ri > 0 ? btn('Up', `data-act="rowmove" data-pi="${pi}" data-ci="${ci}" data-r="${ri}" data-dir="-1"`) : ''}${ri < n - 1 ? btn('Down', `data-act="rowmove" data-pi="${pi}" data-ci="${ci}" data-r="${ri}" data-dir="1"`) : ''}${btn('Remove', `data-act="rowdel" data-pi="${pi}" data-ci="${ci}" data-r="${ri}"`)}</span></div><div class="pgeo" style="aspect-ratio:${g.aspect}">${frames}</div>${phoneSelect(pi, ci, ri, r)}</div>`;
  }).join('');
  return `<div class="arr"><span class="pl"><span class="fh"><label>Photo placement (by hand)</label>${btn('Back to automatic', `data-act="planoff" data-pi="${pi}" data-ci="${ci}"`)}</span></span>${rows}<div class="row">${btn('Add row', `data-act="rowadd" data-pi="${pi}" data-ci="${ci}"`)}</div>${strip(pi, ci, key)}</div>`;
}
function gridEditor(pi, ci) {
  const ch = S.site.pages[pi].chapters[ci];
  const key = ch.photos.from;
  const list = ch.photos.list;
  if (!Array.isArray(list) || !list.length) {
    return `<div class="arr"><span class="pl"><span class="fh"><label>Grid photos</label></span><span class="help">Automatic: photos from number ${(ch.photos.start || 0) + 1} in “${esc(key)}”, ${12 - ZG_OFFSTAGE.length} of them on screen.</span></span>${btn('Arrange by hand', `data-act="gridon" data-pi="${pi}" data-ci="${ci}"`)}</div>`;
  }
  const tile = (k) => `<button type="button" class="slot${isSlot({ pi, ci, kind: 'grid', k }) ? ' on' : ''}" data-act="slot" data-pi="${pi}" data-ci="${ci}" data-kind="grid" data-k="${k}" title="Tile ${k + 1}">${thumb(key, list[k])}</button>`;
  // Only the places that come on screen; the rest fill themselves (see ZG_OFFSTAGE).
  const col = (from, mid) => `<div class="gcol">${[0, 1, 2, 3].map((j) => (mid && j === 2 ? '<span class="gtext">text</span>' : '') + (ZG_OFFSTAGE.includes(from + j) ? '' : tile(from + j))).join('')}</div>`;
  return `<div class="arr"><span class="pl"><span class="fh"><label>Grid photos (by hand)</label>${btn('Back to automatic', `data-act="gridoff" data-pi="${pi}" data-ci="${ci}"`)}</span><span class="help">The ${12 - ZG_OFFSTAGE.length} places that come on screen: left, middle and right columns, top to bottom. The paragraph opens between the middle tiles.</span></span><div class="pgrid">${col(0)}${col(4, true)}${col(8)}</div>${strip(pi, ci, key)}</div>`;
}
const specIndex = (spec) => Number(String(spec || '').split(':')[1] || 0);
const specKey = (spec, fallback) => String(spec || fallback).split(':')[0];
const catKeys = () => S.site.categories.map((c) => c.key);
/** What a category is called on the site (its label), falling back to its key. */
const catName = (key) => { const c = S.site.categories.find((x) => x.key === key); return (c && c.label) || key; };
const named = (key) => (catName(key).toLowerCase() === key ? catName(key) : `${catName(key)} (${key})`);
/** A page's section name: a category page goes by the category's label, other pages by their title. */
const pageName = (pg) => (catKeys().includes(pg.key) ? catName(pg.key) : pg.title || pg.key);

// ---------- curated groups ----------
function look() {
  return [
    tok('color.page'), tok('color.ink'), field({ ovr: 'color.rose', special: 'rose', help: 'Accent colour for hovers and highlights. The hover shade is derived from it.' }), tok('color.overlay'), tok('color.light'),
    tok('font.heading'), tok('font.body'), tok('font.italic'),
    tok('logo.vw'), tok('logo.max'),
    tok('size.cat'), tok('size.title'), tok('size.chapter'), tok('story.chapterNumbers'), tok('story.chapterWord'), tok('size.title-photo'), tok('size.label'), tok('size.body'), tok('size.menu'),
    tok('tracking.heading'), tok('tracking.label'),
    tok('shade.alpha'), tok('shade.story'), tok('scrim.dark'), tok('scrim.light'),
  ].join('');
}
function motion() {
  return [
    field({ path: 'theme.intensity', kind: 'select', options: ['subtle', 'normal', 'strong'], label: 'Overall intensity', help: 'Scales parallax, slide-in distance, letter roll stagger and similar effects. Specific values below win over this.' }),
    tok('motion.smooth'), tok('lenis.lerp'), tok('lenis.jump'),
    tok('motion.roll'), tok('motion.rollStagger'), tok('dur.fade'),
    tok('home.slideshow'), tok('home.autoplay'), tok('home.dwell'), tok('home.pool'),
    tok('motion.menuStep'), tok('motion.menuY'),
    field({ ovr: 'zgrid.pin', special: 'pin', label: 'Grid scroll length (svh)', help: 'How much scrolling the zoom grid takes. Phones use 90% of this.' }),
    field({ ovr: 'zgrid.pace', special: 'pace', kind: 'number', min: 0.2, max: 0.56, step: 0.01, label: 'Grid pace', help: 'Share of the motion that happens in the middle of the scroll. Lower makes the middle slower.' }),
    tok('zgrid.phone-zoom'), tok('zgrid.text-at'), tok('zgrid.text-open'), tok('zgrid.text-words'), tok('zgrid.text-close'),
    tok('runs.parallax'), tok('runs.phone-factor'), tok('runs.wide-fade'),
    tok('story.card'), tok('header.hide'), tok('header.homeIcon'),
  ].join('');
}
function headerGroup() {
  return `${text('Menu button label', 'site.header.menuLabel')}${text('Logo alt text', 'site.ariaLabel', { help: 'Read by screen readers instead of the logo image.' })}
  <h3>Links on the right</h3>${linkList('site.header.links', 'Link', 8)}
  ${text('Button text', 'site.header.cta.label')}${text('Button link', 'site.header.cta.href')}
  ${tok('logo.vw')}${tok('logo.max')}${tok('logo.phone-vw')}${tok('logo.phone-max')}${tok('header.hide')}${tok('header.homeIcon')}`;
}
function siteGroup() {
  return `${text('Site name', 'site.name')}${text('Instagram URL', 'site.contact.instagram', { type: 'url' })}${text('Contact email (placeholder)', 'site.contact.email', { type: 'email' })}${text('Phone (optional)', 'site.contact.phone', { type: 'tel', placeholder: '(555) 123-4567' })}
  <h3>Footer lines</h3>${text('Left line', 'site.footer.left')}${text('Centre line', 'site.footer.centre')}${linkList('site.footer.links', 'Footer link', 6)}`;
}
function seoGroup() {
  const cats = catKeys();
  ogCat ||= specKey(S.site.seo.ogImage, cats[0]);
  return `${text('Title suffix', 'site.seo.titleSuffix', { help: 'Added after each page name, e.g. “ · NatePhotos”.' })}${text('Home page title', 'site.seo.homeTitle')}${area('Default description', 'site.seo.description', { rows: 3, help: 'Used for any page without its own description.' })}
  <label class="pl"><span class="fh"><span class="lbl">Share image: category</span></span><select data-ogcat>${cats.map((k) => `<option${k === ogCat ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
  ${picker('site.seo.ogImage', ogCat, S.site.seo.ogImage && specKey(S.site.seo.ogImage) === ogCat ? specIndex(S.site.seo.ogImage) : -1)}<em class="err" data-err="site.seo.ogImage"></em>
  ${area('Home page description', 'site.home.description', { rows: 3 })}`;
}
function introFields() {
  const i = S.site.home.intro;
  if (!i) return '';
  const on = i.show !== false;
  return `<h3>Below the home screen</h3>${field({ path: 'site.home.intro.show', kind: 'bool', label: 'Show a section below the home screen', def: true, help: 'Off makes the home page a single screen that doesn’t scroll.' })}` +
    (on ? `${text('Small heading', 'site.home.intro.eyebrow')}${area('Text', 'site.home.intro.text', { rows: 3 })}${text('Link label', 'site.home.intro.link.label')}${text('Link', 'site.home.intro.link.href')}` : '');
}
function homeGroup() {
  const n = S.site.categories.length;
  const cats = catKeys();
  return `${field({ path: 'site.home.defaultCategory', kind: 'select', options: cats, label: 'Default background', help: 'Which category’s photo shows when nothing is hovered.' })}
  ${tok('cascade')}${tok('home.slideshow')}${tok('home.dwell')}${tok('home.pool')}${tok('motion.dim')}
  ${introFields()}
  <h3>Categories</h3>` +
  S.site.categories.map((c, i) => {
    const p = `site.categories.${i}`;
    const sub = c.sub ? `${text('Sub-link label', `${p}.sub.label`)}${text('Sub-link link', `${p}.sub.href`)}${text('Sub-link note', `${p}.sub.note`)}${btn('Remove sub-link', `data-act="subdel" data-i="${i}"`)}` : btn('Add sub-link under this word', `data-act="subadd" data-i="${i}"`);
    return card(`${String(i + 1).padStart(2, '0')} · ${c.key}`,
      `${text('Label', `${p}.label`)}${text('Tagline', `${p}.tagline`)}${text('Link', `${p}.href`)}${sub}
      <span class="pl"><span class="fh"><label>Cover photo</label></span></span>${picker(`${p}.photo`, c.key, c.photo ?? 0)}<em class="err" data-err="${p}.photo"></em>
      ${text('Video URL (optional)', `${p}.video`, { placeholder: '/clips/portraits.mp4', help: 'A short muted loop shown instead of the photo while this word is active.' })}
      <span class="pl"><span class="fh"><label>Slideshow photos, in order (optional)</label>${(c.pool || []).length ? btn('Clear', `data-act="poolclear" data-i="${i}"`) : ''}</span><span class="help">Click photos to add them; leave empty to use the category’s landscapes automatically.</span></span>${picker(`${p}.pool`, c.key, c.pool || [], { multi: true })}<em class="err" data-err="${p}.pool"></em>`,
      `${move('site.categories', i, n)}${n > 1 ? btn('Remove category', `data-act="catdel" data-i="${i}"`) : ''}`);
  }).join('') +
  `<div class="card"><div class="card-head"><h3>Add a category</h3></div><label class="pl" for="newcat"><span class="fh"><span class="lbl">Key (lowercase letters, digits, dashes)</span></span><input type="text" id="newcat" placeholder="weddings"></label><div class="row">${btn('Add category', 'data-act="catadd"')}</div><p class="help">Adds a menu row, footer and home word, a story page (<code>/key/</code>) with default chapters, and an album entry. Then upload photos or set its Immich album under Photos.</p><em class="err" id="newcat-err"></em></div>
  <h3>Hero footer lines</h3>${text('Left line', 'site.footer.left')}${text('Centre line', 'site.footer.centre')}`;
}
function menuGroup() {
  const cats = catKeys();
  return `${tok('menu.rowPreviews')}${text('Close button label', 'site.menu.closeLabel')}${text('Home icon label', 'site.menu.homeLabel')}${text('Grid link label', 'site.menu.gridLabel')}
  ${text('Sign-in label', 'site.menu.signIn.label')}${text('Sign-in link', 'site.menu.signIn.href')}
  <h3>Rows (one per category, in order)</h3>` +
  S.site.categories.map((c, i) => card(`${String(i + 1).padStart(2, '0')} · ${named(c.key)}`, `${text('Row label (blank = category label)', `site.categories.${i}.menuLabel`)}${text('Row link (blank = category link)', `site.categories.${i}.menuHref`)}${field({ path: `site.categories.${i}.menuFrom`, kind: 'select', options: ['', ...cats], label: 'Thumbnails from', help: 'Blank uses this category’s own photos.' })}`, '')).join('') +
  `<h3>Secondary links</h3>${linkList('site.menu.secondary', 'Link', 8)}<h3>Menu footer</h3>${text('Left line (blank = site footer)', 'site.menu.footerLeft')}`;
}
/** How the page opens: full-screen photo, full-screen title, or a simple heading like the Inquire page. */
const OPENINGS = { photo: 'Full-screen photo with the title', plain: 'Full-screen title, no photo', simple: 'Simple title, like the Inquire page' };
function heroPhoto(pi, hero, key) {
  if (!hero || hero.type !== 'hero' || hero.style === 'props') return '';
  const cur = hero.style || 'photo';
  const sel = `<div class="f" data-search="opening photo hero title"><div class="fh"><label for="hero-${pi}">Opening</label></div><select id="hero-${pi}" data-heroph="${pi}">${Object.entries(OPENINGS).map(([v, n]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select><p class="help">The photo you picked is kept when it isn't shown.</p></div>`;
  return sel + (cur === 'photo' ? `<span class="pl"><span class="fh"><label>Hero photo</label></span></span>${picker(`site.pages.${pi}.chapters.0.photo`, specKey(hero.photo, key), specIndex(hero.photo))}` : '');
}
function storyPage(pi) {
  const pg = S.site.pages[pi];
  const chs = pg.chapters;
  const hero = chs[0];
  const key = pg.key;
  const zg = chs.findIndex((c) => c.type === 'zgrid');
  const bio = chs.findIndex((c) => c.type === 'bio');
  const how = chs.findIndex((c) => c.type === 'how');
  const chapters = chs.map((ch, ci) => [ch, ci]).filter(([ch]) => ch.type === 'chapter');
  let h = `${text('Page title', `site.pages.${pi}.title`)}${area('Meta description', `site.pages.${pi}.description`, { rows: 2 })}${text('Title', `site.pages.${pi}.chapters.0.title`)}${text('Line under the title', `site.pages.${pi}.chapters.0.label`)}
  ${heroPhoto(pi, hero, key)}`;
  if (zg >= 0) {
    const on = chs[zg].show !== false;
    h += `<h3>Zoom grid</h3>${field({ path: `site.pages.${pi}.chapters.${zg}.show`, kind: 'bool', label: 'Show the scroll grid', def: true, help: 'Off hides the grid and the wide photo after it on this page. Its words and photos are kept, so turning it back on restores it.' })}`;
    if (on) h += `${text('Grid label', `site.pages.${pi}.chapters.${zg}.label`)}${area('Grid paragraph', `site.pages.${pi}.chapters.${zg}.text`)}${text('Scroll cue', `site.pages.${pi}.chapters.${zg}.cue`)}${chs[zg].photos ? gridEditor(pi, zg) : ''}`;
  }
  const wd = chs.findIndex((c) => c.type === 'wide');
  if (wd >= 0) {
    const gridOff = chs[wd - 1] && chs[wd - 1].type === 'zgrid' && chs[wd - 1].show === false;
    h += '<h3>Wide photo</h3>';
    if (gridOff) h += '<p class="note">Hidden while the scroll grid is off.</p>';
    else {
      h += field({ path: `site.pages.${pi}.chapters.${wd}.show`, kind: 'bool', label: 'Show the wide photo', def: true, help: 'The full-width photo after the scroll grid.' });
      if (chs[wd].show !== false) h += `<span class="pl"><span class="fh"><label>Full-width photo after the grid</label></span></span>${picker(`site.pages.${pi}.chapters.${wd}.photo`, specKey(chs[wd].photo, key), specIndex(chs[wd].photo))}`;
    }
  }
  if (bio >= 0) {
    h += `<h3>Bio</h3>${text('Section name', `site.pages.${pi}.chapters.${bio}.name`)}<span class="pl"><span class="fh"><label>Portrait</label></span></span>${picker(`site.pages.${pi}.chapters.${bio}.photo`, specKey(chs[bio].photo, key), specIndex(chs[bio].photo))}`;
    h += chs[bio].paragraphs.map((_, k) => card(`Paragraph ${k + 1}`, area('Text', `site.pages.${pi}.chapters.${bio}.paragraphs.${k}`), btn('Remove', `data-act="delpara" data-pi="${pi}" data-ci="${bio}" data-k="${k}"`))).join('') + btn('Add paragraph', `data-act="addpara" data-pi="${pi}" data-ci="${bio}"`);
  }
  if (how >= 0) {
    const howOn = chs[how].show !== false;
    h += `<h3>How I work</h3>${field({ path: `site.pages.${pi}.chapters.${how}.show`, kind: 'bool', label: 'Show this section', def: true, help: 'Off hides it on the page. Its words are kept, so turning it back on restores it.' })}`;
    if (howOn) h += `${text('Section name', `site.pages.${pi}.chapters.${how}.name`)}` + chs[how].items.map((_, k) => card(`Item ${k + 1}`, `${text('Title', `site.pages.${pi}.chapters.${how}.items.${k}.title`)}${text('Text', `site.pages.${pi}.chapters.${how}.items.${k}.text`)}`, btn('Remove', `data-act="delitem" data-pi="${pi}" data-ci="${how}" data-k="${k}"`))).join('') + btn('Add item', `data-act="additem" data-pi="${pi}" data-ci="${how}"`);
  }
  const plain = !!pg.photosOnly;
  h += '<h3>Chapters</h3>' + (chapters.length ? field({ path: `site.pages.${pi}.photosOnly`, kind: 'bool', label: 'Photos only', def: false, help: 'Leaves out the chapter titles, chapter text and chapter menu, so the photos run one after another. The chapters below still set which photos go where; turning this off brings the titles and text back.' }) : '') + chapters.map(([ch, ci], k) => {
    const p = `site.pages.${pi}.chapters.${ci}`;
    return card(`${k + 1}. ${ch.name}`,
      `${text(plain ? 'Name (only shown in settings)' : 'Name', `${p}.name`)}${plain ? '' : area('Text', `${p}.text`)}${ch.plan && ch.plan.length ? '' : `${num('Rows of photos', `${p}.rows`, { min: 1, max: 12, help: 'Blank uses the default (runs.rows).' })}
      ${field({ path: `${p}.layout`, kind: 'csv', label: 'Layouts (optional)', placeholder: LAYOUTS.slice(0, 3).join(', '), help: `Force the row layouts, in order: ${LAYOUTS.join(', ')}. Blank picks automatically.` })}`}
      ${ch.plan && ch.plan.length ? '' : `${num('First photo (number)', `${p}.photos.start`, { min: 0, max: 199 })}${num('Photos to use', `${p}.photos.count`, { min: 1, max: 30 })}`}
      ${ch.photos ? rowEditor(pi, ci) : ''}`,
      `${k > 0 ? btn('Up', `data-act="chmove" data-pi="${pi}" data-ci="${ci}" data-dir="-1"`) : ''}${k < chapters.length - 1 ? btn('Down', `data-act="chmove" data-pi="${pi}" data-ci="${ci}" data-dir="1"`) : ''}${btn('Remove', `data-act="chdel" data-pi="${pi}" data-ci="${ci}"`)}`);
  }).join('') + btn('Add chapter', `data-act="chadd" data-pi="${pi}"`);
  return h;
}
const INQ = [['name', 'Name'], ['email', 'Email'], ['phone', 'Phone'], ['date', 'Preferred date'], ['looking', 'Photography wanted'], ['location', 'Location'], ['heard', 'How did you hear'], ['message', 'Message']];
function contactFields() {
  const on = S.site.inquire.contact?.show !== false;
  return `<h3>Contact details at the bottom</h3>${field({ path: 'site.inquire.contact.show', kind: 'bool', label: 'Show contact details under the form', def: true, help: 'Email, phone and Instagram, at the bottom of the Inquire page. Anything left blank is not shown.' })}` +
    (on ? `${text('Heading', 'site.inquire.contact.heading', { def: 'Get in touch', help: 'Clear it to show no heading.' })}${text('Email', 'site.contact.email', { type: 'email' })}${text('Phone', 'site.contact.phone', { type: 'tel', placeholder: '(555) 123-4567', help: 'Shown as you type it, and opens the phone app when tapped.' })}${text('Instagram', 'site.contact.instagram', { type: 'url', help: 'The full address, e.g. https://www.instagram.com/yourname. It shows as @yourname.' })}` : '');
}
function inquireGroup() {
  const locked = new Set(['name', 'email', 'message']);
  return `${text('Title', 'site.inquire.title')}${area('Sentence under the title', 'site.inquire.intro')}${text('Submit button', 'site.inquire.submit')}${area('Thank-you message (local test site, opens their mail app)', 'site.inquire.thanks')}${area('Thank-you message (published site, sent for them)', 'site.inquire.thanksSent', { def: SENT_THANKS })}${area('Meta description', 'site.inquire.description', { rows: 2 })}
  ${contactFields()}
  <h3>Form fields</h3>` + INQ.map(([id, name]) => {
    const p = `site.inquire.fields.${id}`;
    const fl = S.site.inquire.fields?.[id] || {};
    return card(name, `${text('Label', `${p}.label`, { placeholder: name })}${text('Placeholder', `${p}.placeholder`)}${locked.has(id) ? '<p class="note">Always shown and required.</p>' : `${field({ path: `${p}.required`, kind: 'bool', label: 'Required', def: FIELDS.find((x) => x.id === id).required })}${field({ path: `${p}.show`, kind: 'bool', label: 'Show this field', def: true })}`}`);
  }).join('');
}
function photoKeys() {
  return [...new Set([...catKeys(), ...Object.keys(S.config.categories || {})])];
}
// Photos left behind by a category that was removed: shown so they can be cleared out.
const orphanKeys = () => Object.keys(S.photos).filter((k) => (S.photos[k] || []).length && !photoKeys().includes(k));
function skipped(key) {
  const n = ((S.config.categories || {})[key]?.exclude || []).length;
  return n ? `<p class="note">${n} removed Immich photo${n === 1 ? ' is' : 's are'} skipped when you pull. ${btn('Bring them back', `data-act="unexclude" data-key="${esc(key)}"`)} (then Save and pull again)</p>` : '';
}
function library(key, { orphan = false } = {}) {
  const list = S.photos[key] || [];
  const up = list.filter((p) => p.uploaded).length;
  const grid = list.length
    ? `<div class="lib" role="list">${list.map((p, i) => `<figure role="listitem" draggable="true" data-key="${esc(key)}" data-i="${i}"${p.uploaded ? ' class="up"' : ''}><img src="${esc(p.sm)}" alt="Photo ${i + 1}" loading="lazy"><figcaption>${i + 1}${p.uploaded ? ' · added' : ''}</figcaption><span class="mv">${i > 0 ? btn('←', `data-act="photomove" data-key="${esc(key)}" data-i="${i}" data-to="${i - 1}" aria-label="Move photo ${i + 1} earlier"`) : ''}${i < list.length - 1 ? btn('→', `data-act="photomove" data-key="${esc(key)}" data-i="${i}" data-to="${i + 1}" aria-label="Move photo ${i + 1} later"`) : ''}</span>${btn('Remove', `data-act="photodel" data-key="${esc(key)}" data-src="${esc(p.src)}" data-i="${i}" aria-label="Remove photo ${i + 1}"`)}</figure>`).join('')}</div>`
    : '<p class="note">No photos yet.</p>';
  return `<span class="pl"><span class="fh"><label>Photos (${list.length}${up ? `, ${up} uploaded` : ''})</label></span><span class="help">Uploads go on the end of the list and stay when you pull again. JPEG, PNG, HEIC and WebP all work. Drag photos (or use ← →) to change their order: automatic chapters and the grid use this order, and covers and hand-placed photos follow the photo you picked. Removing an Immich photo also keeps it out of future pulls.</span></span>${grid}${skipped(key)}
  ${orphan ? '' : uploader(key)}`;
}
function albums() {
  const inConfig = new Set(Object.keys(S.config.categories || {}));
  return (S.configIsExample ? '<p class="note">photos.config.json is missing (it is gitignored); saving creates it from the example.</p>' : '') +
    `${num('Max photos per category', 'config.max', { min: 1, max: 30, help: 'Pulled from Immich. Uploads don’t count toward this.' })}` +
    photoKeys().map((k) => card(named(k), `${inConfig.has(k) ? `${text('Immich album id', `config.categories.${k}.album`)}${text('Album name', `config.categories.${k}.name`)}` : ''}${library(k)}`)).join('') +
    orphanKeys().map((k) => card(`${k} (category removed)`, `<p class="note">These photos belong to a category that no longer exists, so nothing on the site uses them.</p>${btn(`Remove all ${S.photos[k].length} photos`, `data-act="orphandel" data-key="${esc(k)}"`)}${library(k, { orphan: true })}`)).join('') +
    (API.canAddPhotos ? `<div class="row">${btn('Pull photos again', 'data-act="pull"')}</div><pre id="pullout" aria-live="polite" hidden></pre>` : '<p class="note">Adding photos (pulling albums, uploading) comes to the admin soon. Reorder and remove work here now.</p>');
}
function advanced() {
  const groups = [...new Set(SCHEMA.map((s) => s.group))];
  return `<p class="note">Every value in <code>tokens.js</code>. Only values you change are saved to <code>theme.json</code>.</p>` +
    groups.map((g) => `<details class="sub" data-group="Advanced › ${esc(g)}"${openSet.has(`Advanced › ${g}`) ? ' open' : ''}><summary>${esc(g)}</summary><div class="body">${SCHEMA.filter((s) => s.group === g).map((s) => field({ ovr: s.path })).join('')}</div></details>`).join('');
}

const GROUPS = () => [
  ['Look', look()], ['Motion', motion()], ['Phone', phoneGroup()], ['Site', siteGroup()], ['SEO', seoGroup()], ['Header', headerGroup()], ['Home', homeGroup()], ['Menu', menuGroup()],
  ...S.site.pages.map((pg, pi) => [`page:${pg.key}`, storyPage(pi), `Page · ${pageName(pg)}`]),
  ['Inquire page', inquireGroup()], ['Photos', albums()], ['Advanced', advanced()],
];

let openSet = new Set(store.get('settings.open', ['Look']));
function render() {
  const top = $('.panel').scrollTop;
  uid = 0;
  $('#groups').innerHTML = GROUPS().map(([name, body, label]) => `<details data-group="${esc(name)}"${openSet.has(name) ? ' open' : ''}><summary>${esc(label || name)}</summary><div class="body">${body}</div></details>`).join('');
  applySearch();
  $('.panel').scrollTop = top;
  fillPages();
}

// ---------- search ----------
function applySearch() {
  const q = $('#search').value.trim().toLowerCase();
  const root = $('#groups');
  root.querySelectorAll('[data-search]').forEach((f) => (f.hidden = !!q && !f.dataset.search.includes(q)));
  root.querySelectorAll('.pl, .thumbs, .lib, .upload, .upmsg, .note, h3, .card > .row, [data-err]').forEach((n) => { if (!n.matches('[data-err]')) n.hidden = !!q; });
  root.querySelectorAll('[data-card]').forEach((c) => (c.hidden = !!q && !c.querySelector('[data-search]:not([hidden])')));
  root.querySelectorAll('details.sub').forEach((d) => { const any = !q || d.querySelector('[data-search]:not([hidden])'); d.hidden = !any; if (q && any) d.open = true; });
  root.querySelectorAll(':scope > details').forEach((d) => { const any = !q || d.querySelector('[data-search]:not([hidden])'); d.hidden = !any; if (q && any) d.open = true; });
}
$('#search').addEventListener('input', applySearch);

// ---------- events ----------
$('#groups').addEventListener('toggle', (e) => {
  const g = e.target.dataset && e.target.dataset.group;
  if (g && !$('#search').value) { e.target.open ? openSet.add(g) : openSet.delete(g); store.set('settings.open', [...openSet]); }
}, true);

const SPECIAL = {
  rose(v) { ovSet('color.rose', v); if (/^#[0-9a-f]{6}$/i.test(v)) ovSet('color.rose-hover', lighten(v)); },
  pin(v) { ovSet('zgrid.pin', v); ovSet('zgrid.pin-phone', Math.round(v * 0.9)); },
  pace(v) { const s = (0.37 - v) / 2; ovSet('zgrid.pace', [defaults.zgrid.pace[0], [0, +(0.27 + s).toFixed(3), +(0.64 - s).toFixed(3), 1]]); },
};
const SPECIAL_READ = { pace: () => { const a = ovGet('zgrid.pace')[1]; return +(a[2] - a[1]).toFixed(2); } };

function readValue(el) {
  const kind = el.dataset.kind;
  if (kind === 'bool') return el.checked;
  if (kind === 'number' || kind === 'range') return el.value === '' ? undefined : Number(el.value);
  if (kind === 'font') return FONTS[el.value];
  if (kind === 'csv') return el.value.split(',').map((x) => x.trim()).filter(Boolean);
  return el.value;
}
function sync(_f, target) {
  // keep every control bound to the same value (range + number, Look + Advanced) showing the stored value
  const key = target.dataset.ovr || target.dataset.path;
  const attr = target.dataset.ovr ? 'data-ovr' : 'data-path';
  const v = target.dataset.ovr ? ovGet(key) : getPath(S, key);
  const fs = new Set();
  document.querySelectorAll(`input[${attr}="${CSS.escape(key)}"], select[${attr}="${CSS.escape(key)}"], textarea[${attr}="${CSS.escape(key)}"]`).forEach((el) => {
    const f = el.closest('.f');
    if (f) fs.add(f);
    if (el === target || el.dataset.kind === 'numbers' || el.dataset.kind === 'matrix' || el.type === 'checkbox') return;
    const shown = el.dataset.special && SPECIAL_READ[el.dataset.special] ? SPECIAL_READ[el.dataset.special]() : v;
    if (el.type === 'color') { if (/^#[0-9a-f]{6}$/i.test(shown)) { el.value = shown; el.disabled = false; } else el.disabled = true; return; }
    if (el.tagName === 'SELECT' && el.dataset.kind === 'font') return;
    el.value = shown ?? '';
  });
  if (target.dataset.ovr) {
    const changed = ovHas(key);
    fs.forEach((f) => {
      f.toggleAttribute('data-changed', changed);
      const m = f.querySelector('.mod'); if (m) m.hidden = !changed;
      const r = f.querySelector('.reset'); if (r) r.hidden = !changed;
    });
  }
}
function onEdit(e) {
  const el = e.target;
  if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
  if (el.dataset.heroph !== undefined) { if (e.type === 'change') { S.site.pages[el.dataset.heroph].chapters[0].style = el.value; mark(); render(); } return; }
  if (el.dataset.preset) { const t = document.getElementById(el.dataset.preset); if (el.value) { t.value = el.value; t.dispatchEvent(new Event('input', { bubbles: true })); } el.value = ''; return; }
  if (el.dataset.ogcat !== undefined) { ogCat = el.value; render(); return; }
  const ovrKey = el.dataset.ovr;
  const path = el.dataset.path;
  if (!ovrKey && !path) return;
  const was = path ? getPath(S, path) : undefined;
  const kind = el.dataset.kind;
  if (kind === 'colortext' && e.type !== 'change') { /* live-update only when it is a valid colour */ }
  if (kind === 'color') { /* picker */ }
  let v = readValue(el);
  if (ovrKey && v === undefined) return;
  if (ovrKey) {
    if (kind === 'numbers' || kind === 'matrix') {
      const arr = clone(ovGet(ovrKey));
      const n = Number(el.value);
      if (kind === 'numbers') arr[Number(el.dataset.i)] = n;
      else arr[Number(el.dataset.r)][Number(el.dataset.c)] = n;
      v = arr;
    }
    if (kind === 'colortext' || kind === 'color') v = el.value;
    if (el.dataset.special && SPECIAL[el.dataset.special]) SPECIAL[el.dataset.special](v);
    else ovSet(ovrKey, v);
  } else if (kind === 'csv' && !v.length) setPath(S, path, undefined);
  else if (v === '' || v === undefined) { if (kind === 'number') setPath(S, path, undefined); else setPath(S, path, v); }
  else setPath(S, path, v);
  const f = el.closest('.f');
  if (f) sync(f, el);
  mark();
  if (path && /\.plan\.\d+\.layout$/.test(path) && e.type === 'change') render(); // new layout, new frames
  if (path && /\.plan\.\d+\.phone$/.test(path) && v === '') setPath(S, path, undefined); // back to the Phone settings
  if (path === 'site.inquire.contact.show' && e.type === 'change') { if (v === true) setPath(S, path, undefined); render(); return; }
  if (path === 'site.home.intro.show' && e.type === 'change') { if (v === true) setPath(S, path, undefined); render(); return; }
  if (path && /^site\.pages\.\d+\.photosOnly$/.test(path) && e.type === 'change') { if (v === false) setPath(S, path, undefined); render(); return; }
  if (path && /^site\.pages\.\d+\.chapters\.\d+\.show$/.test(path) && e.type === 'change') { if (v === true) setPath(S, path, undefined); render(); } // on is the default, so it isn't stored
  if (path && /^site\.(categories\.\d+\.label|pages\.\d+\.title)$/.test(path)) followName(path, was, e.type === 'change');
}
/**
 * Renaming a category carries over to its page title and hero title when they still matched the old name, and
 * section names update as you type (the rest of the panel when you leave the field).
 */
function followName(path, was, done) {
  const m = /^site\.categories\.(\d+)\.label$/.exec(path);
  if (m) {
    const c = S.site.categories[m[1]];
    const pg = S.site.pages.find((p) => p.key === c.key);
    if (pg && typeof was === 'string') {
      if (pg.title === was) pg.title = c.label;
      const hero = pg.chapters && pg.chapters[0];
      if (hero && hero.type === 'hero' && hero.title === was) hero.title = c.label;
      document.querySelectorAll(`[data-path="site.pages.${S.site.pages.indexOf(pg)}.title"], [data-path="site.pages.${S.site.pages.indexOf(pg)}.chapters.0.title"]`).forEach((x) => { if (x !== document.activeElement) x.value = getPath(S, x.dataset.path) ?? ''; });
    }
  }
  S.site.pages.forEach((pg) => { const d = document.querySelector(`#groups > details[data-group="page:${CSS.escape(pg.key)}"] > summary`); if (d) d.textContent = `Page · ${pageName(pg)}`; });
  fillPages();
  if (done) render();
}
$('#groups').addEventListener('input', onEdit);
$('#groups').addEventListener('change', onEdit);

const newId = () => 'c' + Math.random().toString(36).slice(2, 7);
const ACT = {
  move({ list, i, dir }) { const a = getPath(S, list); const j = i + dir; [a[i], a[j]] = [a[j], a[i]]; },
  listdel({ list, i }) { getPath(S, list).splice(i, 1); },
  listadd({ list }) { getPath(S, list).push({ label: 'New link', href: '/' }); },
  pick({ path, key, i }) {
    if (path === 'site.seo.ogImage') return setPath(S, path, `${key}:${i}`);
    setPath(S, path, /categories\.\d+\.photo$/.test(path) ? Number(i) : `${key}:${i}`);
  },
  pooltoggle({ path, i }) {
    const a = getPath(S, path) || [];
    const at = a.indexOf(i);
    if (at >= 0) a.splice(at, 1); else a.push(i);
    setPath(S, path, a);
  },
  planon({ pi, ci }) {
    const chs = S.site.pages[pi].chapters;
    const index = chs.filter((c) => c.type === 'chapter').indexOf(chs[ci]);
    chs[ci].plan = autoPlan(chs[ci], index);
    SLOT = null;
  },
  planoff({ pi, ci }) { delete S.site.pages[pi].chapters[ci].plan; SLOT = null; },
  rowadd({ pi, ci }) { const pl = S.site.pages[pi].chapters[ci].plan; pl.push({ layout: LAYOUTS[pl.length % LAYOUTS.length], photos: [] }); },
  rowdel({ pi, ci, r }) { const pl = S.site.pages[pi].chapters[ci].plan; pl.splice(r, 1); if (!pl.length) delete S.site.pages[pi].chapters[ci].plan; SLOT = null; },
  rowmove({ pi, ci, r, dir }) { const pl = S.site.pages[pi].chapters[ci].plan; [pl[r], pl[r + dir]] = [pl[r + dir], pl[r]]; SLOT = null; },
  gridon({ pi, ci }) {
    const ch = S.site.pages[pi].chapters[ci];
    const all = S.photos[ch.photos.from] || [];
    ch.photos.list = pick({ photos: S.photos }, { ...ch.photos, count: 12 }).map((p) => all.indexOf(p)).map((n, k) => (n < 0 || ZG_OFFSTAGE.includes(k) ? null : n));
    SLOT = null;
  },
  gridoff({ pi, ci }) { delete S.site.pages[pi].chapters[ci].photos.list; SLOT = null; },
  slot({ pi, ci, kind, r, k }) { const o = kind === 'row' ? { pi, ci, kind, r, k } : { pi, ci, kind, k }; SLOT = isSlot(o) ? null : o; },
  place({ pi, ci, i }) {
    if (!SLOT || SLOT.pi !== pi || SLOT.ci !== ci) return status('Click a place in the layout first.', 'bad');
    const ch = S.site.pages[pi].chapters[ci];
    const v = i < 0 ? null : i;
    if (SLOT.kind === 'grid') {
      ch.photos.list[SLOT.k] = v;
      let k = SLOT.k + 1;
      while (ZG_OFFSTAGE.includes(k)) k++;
      SLOT = k < 12 ? { ...SLOT, k } : null;
    } else {
      const row = ch.plan[SLOT.r];
      const frames = rowGeometry(row.layout, runsNow().layouts).frames.length;
      while (row.photos.length < SLOT.k) row.photos.push(null);
      row.photos[SLOT.k] = v;
      // move on to the next place, so a whole run can be filled photo after photo
      SLOT = SLOT.k + 1 < frames ? { ...SLOT, k: SLOT.k + 1 } : SLOT.r + 1 < ch.plan.length ? { ...SLOT, r: SLOT.r + 1, k: 0 } : null;
    }
  },
  unexclude({ key }) { delete S.config.categories[key].exclude; },
  poolclear({ i }) { delete S.site.categories[i].pool; },
  subadd({ i }) { const c = S.site.categories[i]; c.sub = { label: 'All galleries', href: c.href, note: '' }; },
  subdel({ i }) { delete S.site.categories[i].sub; },
  reset({ ovr, special }) {
    if (special === 'rose') { delete ov()['color.rose']; delete ov()['color.rose-hover']; }
    else if (special === 'pin') { delete ov()['zgrid.pin']; delete ov()['zgrid.pin-phone']; }
    else delete ov()[ovr];
  },
  chmove({ pi, ci, dir }) {
    const chs = S.site.pages[pi].chapters;
    let j = ci + dir;
    while (chs[j] && chs[j].type !== 'chapter') j += dir;
    if (chs[j]) [chs[ci], chs[j]] = [chs[j], chs[ci]];
  },
  chdel({ pi, ci }) { S.site.pages[pi].chapters.splice(ci, 1); },
  chadd({ pi }) {
    const pg = S.site.pages[pi];
    const chs = pg.chapters;
    const starts = chs.filter((c) => c.type === 'chapter').map((c) => c.photos.start);
    const from = (chs.find((c) => c.type === 'chapter') || chs.find((c) => c.photos) || {}).photos?.from || pg.key;
    chs.splice(chs.length - 1, 0, { id: newId(), type: 'chapter', name: 'New chapter', text: 'Write a sentence or two here.', photos: { from, start: Math.max(-3, ...starts) + 3, count: 10 } });
  },
  addpara({ pi, ci }) { S.site.pages[pi].chapters[ci].paragraphs.push('New paragraph.'); },
  delpara({ pi, ci, k }) { S.site.pages[pi].chapters[ci].paragraphs.splice(k, 1); },
  additem({ pi, ci }) { S.site.pages[pi].chapters[ci].items.push({ title: 'New item', text: 'Describe it.' }); },
  delitem({ pi, ci, k }) { S.site.pages[pi].chapters[ci].items.splice(k, 1); },
  catadd() {
    const key = $('#newcat').value.trim();
    const err = checkNewKey(S.site, key);
    if (err) return ($('#newcat-err').textContent = err);
    addCategory(S.site, S.config, key);
    S.photos[key] ||= [];
    ogCat = '';
    status(`Added “${key}”. Save, then upload photos or set its Immich album under Photos (the page /${key}/ is created on save).`, 'good');
  },
  catdel({ i }) {
    const key = S.site.categories[i].key;
    if (S.site.categories.length < 2 || !confirm(`Remove the category “${key}” and its story page?`)) return;
    removeCategory(S.site, S.config, key);
    ogCat = '';
  },
};
$('#groups').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const d = { ...b.dataset };
  for (const k of ['i', 'dir', 'pi', 'ci', 'k', 'r', 'to']) if (d[k] !== undefined) d[k] = Number(d[k]);
  if (d.act === 'pull') return pull(b);
  if (d.act === 'photodel') return photoDel(d);
  if (d.act === 'photomove') return photoMove(d.key, d.i, d.to);
  if (d.act === 'orphandel') return orphanDel(d.key, b);
  ACT[d.act](d);
  mark();
  render();
});

async function refreshPhotos() {
  S.photos = await API.photos();
  render();
}
async function photoDel({ key, src, i }) {
  const p = (S.photos[key] || [])[i] || {};
  const what = p.uploaded ? 'This deletes the uploaded file.' : 'It is removed from this site only (it stays in Immich) and future pulls will skip it.';
  if (!confirm(`Remove photo ${i + 1} from “${key}”?\n\n${what} Anything that showed a later photo keeps showing the same one.`)) return;
  const j = await API.remove(key, src);
  if (!j.ok) return status(j.error || 'Could not remove that photo.', 'bad');
  // The server already updated the files on disk; make the same change here and in the saved snapshot,
  // so unsaved edits stay unsaved and nothing else looks changed.
  const o = JSON.parse(orig);
  for (const st of [S, o]) {
    shiftPhotoRefs(st.site, key, j.index, j.left);
    if (j.excluded && st.config.categories?.[key]) st.config.categories[key].exclude = [...new Set([...(st.config.categories[key].exclude || []), j.excluded])];
  }
  orig = JSON.stringify(o);
  await refreshPhotos();
  mark();
  status('Photo removed.', 'good');
}
async function orphanDel(key, b) {
  const list = S.photos[key] || [];
  if (!confirm(`Remove all ${list.length} photos left from “${key}”?\n\nUploaded files are deleted; Immich photos stay in Immich.`)) return;
  b.disabled = true;
  let failed = 0;
  for (const p of [...list].reverse()) {
    if (!(await API.remove(key, p.src)).ok) failed++;
  }
  await refreshPhotos();
  status(failed ? `${failed} could not be removed.` : `Removed the photos left from “${key}”.`, failed ? 'bad' : 'good');
}
async function photoMove(key, from, to) {
  const j = await API.move(key, from, to);
  if (!j.ok) return status(j.error || 'Could not move that photo.', 'bad');
  const o = JSON.parse(orig);
  for (const st of [S, o]) movePhotoRefs(st.site, key, from, to);
  orig = JSON.stringify(o);
  await refreshPhotos();
  mark();
  status(`Moved photo ${from + 1} to place ${to + 1}.`, 'good');
}
let drag = null;
$('#groups').addEventListener('dragstart', (e) => { const f = e.target.closest('.lib figure[draggable]'); if (f) { drag = { key: f.dataset.key, i: Number(f.dataset.i) }; e.dataTransfer.effectAllowed = 'move'; f.classList.add('dragging'); } });
$('#groups').addEventListener('dragover', (e) => { const f = e.target.closest('.lib figure[draggable]'); if (drag && f && f.dataset.key === drag.key) { e.preventDefault(); document.querySelectorAll('.lib .over').forEach((x) => x.classList.remove('over')); f.classList.add('over'); } });
$('#groups').addEventListener('dragend', () => { drag = null; document.querySelectorAll('.lib .over, .lib .dragging').forEach((x) => x.classList.remove('over', 'dragging')); });
$('#groups').addEventListener('drop', (e) => {
  const f = e.target.closest('.lib figure[draggable]');
  if (!drag || !f || f.dataset.key !== drag.key) return;
  e.preventDefault();
  const { key, i } = drag;
  drag = null;
  const to = Number(f.dataset.i);
  if (to !== i) photoMove(key, i, to);
});

// Uploads go one at a time, so a big batch from a phone doesn't time out and each photo shows up as it lands.
$('#groups').addEventListener('change', async (e) => {
  const input = e.target.closest('input[data-upload]');
  if (!input || !input.files.length) return;
  const key = input.dataset.upload;
  const files = [...input.files];
  const n0 = [...document.querySelectorAll('input[data-upload]')].indexOf(input);
  const msg = () => document.querySelectorAll('input[data-upload]')[n0]?.closest('.upwrap').querySelector('.upmsg');
  const bad = [], notImmich = [];
  input.disabled = true;
  for (const [n, f] of files.entries()) {
    if (msg()) msg().textContent = `Uploading ${n + 1} of ${files.length}…`;
    try {
      const j = await API.upload(key, f);
      if (!j.ok) bad.push(`${f.name}: ${j.error}`);
      else if (j.immich && j.immich !== 'ok') notImmich.push(`${f.name}: ${j.immich}`);
    } catch (x) { bad.push(`${f.name}: ${x.message || x}`); }
  }
  await refreshPhotos();
  const done = files.length - bad.length;
  if (msg()) msg().textContent = `${done} of ${files.length} uploaded.${bad.length ? ' ' + bad.join(' ') : ''}${notImmich.length ? ` Not added to Immich: ${notImmich.join(' ')}` : ''}`;
  status(bad.length ? `Some uploads failed (${bad.length}).` : `${done} photo${done === 1 ? '' : 's'} added to “${key}”.`, bad.length ? 'bad' : 'good');
});

async function pull(b) {
  // in the admin a pull can remove photos that left an album and move the picks that pointed at them, so it starts
  // from saved content and reloads everything afterwards
  if (ADMIN && dirty()) return status('Save your changes first, then pull.', 'bad');
  const out = $('#pullout');
  out.hidden = false;
  out.textContent = 'Pulling photos… this can take a minute.';
  b.disabled = true;
  try {
    const j = await API.pull();
    const report = j.report ? Object.entries(j.report).map(([k, r]) => `${k}: ${r.added} added, ${r.removed} removed, ${r.total} in all`).join('\n') : '';
    const msg = (j.ok ? 'Done.\n' : 'Failed.\n') + (j.text || report || j.error || '') + (j.failed && j.failed.length ? `\nCould not fetch: ${j.failed.join(', ')}` : '');
    if (j.ok) {
      if (ADMIN) { await load(); render(); fillPages(); $('#frame').contentWindow.location.reload(); fillSmall(); }
      else await refreshPhotos();
    }
    const o2 = $('#pullout'); if (o2) { o2.hidden = false; o2.textContent = msg; }
  } catch (x) { out.textContent = String(x); }
  if (b.isConnected) b.disabled = false;
}

/* the admin: album photos pulled on the server have no 720px copy yet; make them here, a few at a time */
let filling = false;
async function fillSmall() {
  if (!ADMIN || filling) return;
  filling = true;
  try {
    const { missing = [] } = await (await fetch('/api/admin/newsite/missing-small')).json();
    let done = 0, failed = 0;
    for (const { cat, src } of missing) {
      status(`Making small copies of new photos: ${done + 1} of ${missing.length}…`);
      try { await makeSmall(cat, src); done++; } catch { failed++; }
    }
    if (missing.length) { status(failed ? `${done} small copies made, ${failed} failed (they show full size for now).` : `${done} small copies made.`, failed ? 'bad' : 'good'); S.photos = await API.photos(); render(); }
  } finally { filling = false; }
}

// ---------- load / save / status ----------
const snap = () => JSON.stringify({ site: S.site, theme: S.theme, config: S.config });
const dirty = () => snap() !== orig;
function mark() {
  const d = dirty();
  $('#save').textContent = d ? 'Save changes' : 'Save';
  document.title = `${d ? '• ' : ''}Settings · NatePhotos (dev only)`;
  $('#dirty').hidden = !d;
}
function status(msg, cls = '') { const s = $('#status'); s.textContent = msg; s.className = cls; }
async function load() {
  S = await API.load();
  S.theme = S.theme && typeof S.theme === 'object' ? S.theme : {};
  S.theme.overrides ??= {};
  S.theme.intensity ??= 'normal';
  S.site.seo ??= { titleSuffix: '', homeTitle: S.site.name, description: '', ogImage: '' };
  S.site.inquire.fields ??= {};
  orig = snap();
}
function showErrors(errors) {
  document.querySelectorAll('[data-err]').forEach((n) => (n.textContent = ''));
  let first = null;
  for (const [path, msg] of Object.entries(errors)) {
    const n = document.querySelector(`[data-err="${CSS.escape(path)}"]`);
    if (n) { n.textContent = msg; for (let g = n.closest('details'); g; g = g.parentElement.closest('details')) g.open = true; first ||= n; }
  }
  if (first) first.scrollIntoView({ block: 'center' });
  return Object.entries(errors).filter(([path]) => !document.querySelector(`[data-err="${CSS.escape(path)}"]`)).map(([path, msg]) => `${where(path)}: ${msg}`);
}
/** A readable place for an error path, e.g. "About page › Bio › photo". */
function where(path) {
  const m = /^site\.pages\.(\d+)\.chapters\.(\d+)\.(.+)$/.exec(path);
  if (m) { const pg = S.site.pages[m[1]]; const ch = pg && pg.chapters[m[2]]; return `${pg ? pg.title : 'Page'} page › ${ch ? ch.name || ch.type : 'section ' + (+m[2] + 1)} › ${m[3]}`; }
  return path.replace(/^(site|theme|config)\./, '');
}
function cleanSite() {
  // drop empty optional values so site.json stays tidy
  const optional = /^(video|menuLabel|menuHref|menuFrom|footerLeft|description|placeholder|phone)$/;
  const strip = (o) => {
    if (Array.isArray(o)) o.forEach(strip);
    else if (o && typeof o === 'object') for (const k of Object.keys(o)) { if (o[k] === undefined || (o[k] === '' && optional.test(k))) delete o[k]; else strip(o[k]); }
  };
  strip(S.site);
  // inquire.fields: drop empty entries and empty labels, and the whole object when nothing is customised
  const f = S.site.inquire && S.site.inquire.fields;
  if (f) {
    for (const [id, o] of Object.entries(f)) {
      if (o && o.label === '') delete o.label;
      if (!o || !Object.keys(o).length) delete f[id];
    }
    if (!Object.keys(f).length) delete S.site.inquire.fields;
  }
}
async function save() {
  cleanSite();
  status('Saving…');
  const body = JSON.stringify({ site: S.site, theme: S.theme, config: S.config });
  let j;
  try { j = await API.save(body); } catch (x) { return status(String(x), 'bad'); }
  if (j.ok) {
    orig = snap(); mark(); showErrors({});
    const p = j.pages || {};
    status(`Saved. The preview has reloaded.${(p.created || []).length ? ` Created page${p.created.length > 1 ? 's' : ''}: ${p.created.map((k) => '/' + k + '/').join(', ')}.` : ''}${(p.removed || []).length ? ` Removed: ${p.removed.map((k) => '/' + k + '/').join(', ')}.` : ''}`, 'good');
    setTimeout(() => $('#frame').contentWindow.location.reload(), 300);
    fillPages();
  } else {
    const hidden = showErrors(j.errors || {});
    const n = Object.keys(j.errors || {}).length;
    status(n ? `Not saved: ${n} field${n === 1 ? '' : 's'} need attention${hidden.length < n ? ' (shown in red)' : ''}.${hidden.length ? ' ' + hidden.join('. ') + '.' : ''}` : `Not saved: ${j.error || 'error'}`, 'bad');
  }
}
$('#save').addEventListener('click', save);
document.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });
addEventListener('beforeunload', (e) => { if (S && dirty()) { e.preventDefault(); e.returnValue = ''; } });
$('#revert').addEventListener('click', async () => { await load(); render(); mark(); status(ADMIN ? 'Reverted to what is saved.' : 'Reverted to what is on disk.', 'good'); $('#frame').contentWindow.location.reload(); });
$('#download').addEventListener('click', () => {
  if (ADMIN) { location.href = '/api/admin/newsite/export'; return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ site: S.site, theme: S.theme, config: S.config }, null, 2)], { type: 'application/json' }));
  a.download = 'natephotos-settings.json';
  a.click();
  URL.revokeObjectURL(a.href);
});

// ---------- preview ----------
const pageUrl = API.pageUrl;
function fillPages() {
  const sel = $('#page');
  const keep = sel.value || store.get('settings.page', 'home');
  const pages = ['home', ...catKeys(), 'about', 'inquire'];
  const title = (p) => (catKeys().includes(p) ? catName(p) : (S.site.pages.find((x) => x.key === p) || {}).title || p[0].toUpperCase() + p.slice(1));
  sel.innerHTML = pages.map((p) => `<option value="${esc(p)}">${esc(title(p))}</option>`).join('');
  sel.value = pages.includes(keep) ? keep : 'home';
}
$('#page').addEventListener('change', () => { store.set('settings.page', $('#page').value); $('#frame').src = pageUrl($('#page').value); });
$('#reload').addEventListener('click', () => $('#frame').contentWindow.location.reload());
// Phone view: the preview at iPhone width, so phone layouts can be checked while editing.
const setPhone = (on) => { $('.preview').classList.toggle('phone', on); $('#phoneview').setAttribute('aria-pressed', String(on)); store.set('settings.phone', on); };
$('#phoneview').addEventListener('click', () => setPhone(!$('.preview').classList.contains('phone')));
setPhone(store.get('settings.phone', false));
// This page must not reload when the site files change (it would lose unsaved edits).
if (import.meta.hot) import.meta.hot.on('vite:beforeFullReload', () => { throw new Error('settings page stays put'); });

// The admin asks this before switching away, so unsaved edits are never lost silently.
window.SettingsPage = { dirty: () => !!S && dirty(), save };
if (ADMIN) {
  const framed = window.top !== window;
  const note = document.querySelector('.bar .note');
  if (note) note.textContent = framed ? 'Saved on the server. Publish from the Website page to put changes on natephotos.com.'
    : 'Saved on the server. Publish puts saved changes on natephotos.com.';
  // Escape leaves the admin's full screen view
  if (framed) document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { try { parent.postMessage({ type: 'newsite-escape' }, location.origin); } catch {} } });
  // open in a tab of its own, the editor has no admin header around it, so it gets its own Publish
  const pub = $('#publish');
  if (!framed && pub) {
    pub.hidden = false;
    pub.addEventListener('click', async () => {
      if (dirty()) return status('Save your changes first: Publish sends what is saved.', 'bad');
      pub.disabled = true;
      pub.textContent = 'Publishing…';
      status('Publishing… this takes a minute.');
      try {
        const r = await fetch('/api/admin/site/publish', { method: 'POST' });
        const j = await r.json().catch(() => ({}));
        status(r.ok ? 'Published. Live on natephotos.com in about a minute.' : `Not published: ${j.error || r.status}`, r.ok ? 'good' : 'bad');
      } catch (x) { status(`Not published: ${x.message || x}`, 'bad'); }
      pub.disabled = false;
      pub.textContent = 'Publish';
    });
  }
}

load().then(() => { render(); fillPages(); fillSmall(); $('#frame').src = pageUrl($('#page').value); mark(); }).catch((e) => status(String(e.message || e), 'bad'));
