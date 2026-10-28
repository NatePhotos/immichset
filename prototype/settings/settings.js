// Settings page (dev only). Plain DOM, no framework: the state is the three JSON files.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let S = null;
let orig = '';
const PAGES = ['home', 'portraits', 'events', 'travel', 'infants', 'about', 'inquire'];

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

// ---------- field builders ----------
const err = (path) => `<em class="err" data-err="${esc(path)}"></em>`;
const text = (label, path, type = 'text') => `<label class="f"><span>${esc(label)}</span><input type="${type}" data-path="${esc(path)}" value="${esc(getPath(S, path))}">${err(path)}</label>`;
const area = (label, path) => `<label class="f"><span>${esc(label)}</span><textarea data-path="${esc(path)}">${esc(getPath(S, path))}</textarea>${err(path)}</label>`;
const color = (label, path, fallback) => `<label class="f"><span>${esc(label)}</span><span class="row"><input type="color" data-path="${esc(path)}" value="${esc(getPath(S, path) || fallback)}"><code>${esc(getPath(S, path) || fallback)}</code></span>${err(path)}</label>`;
const range = (label, path, min, max, step, def) => {
  const v = getPath(S, path) ?? def;
  return `<label class="f"><span>${esc(label)}</span><input type="range" data-num data-path="${esc(path)}" min="${min}" max="${max}" step="${step}" value="${v}"><span class="val">${v}</span>${err(path)}</label>`;
};
const select = (label, path, options, def) => {
  const v = getPath(S, path) ?? def;
  return `<label class="f"><span>${esc(label)}</span><select data-path="${esc(path)}">${options.map((o) => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>${err(path)}</label>`;
};
const check = (label, path, def) => `<label class="f"><span>${esc(label)}</span><input type="checkbox" data-bool data-path="${esc(path)}"${(getPath(S, path) ?? def) ? ' checked' : ''}>${err(path)}</label>`;
const btn = (label, attrs) => `<button type="button" class="small" ${attrs}>${esc(label)}</button>`;
const move = (list, i, n) => `${i > 0 ? btn('Up', `data-act="move" data-list="${list}" data-i="${i}" data-dir="-1"`) : ''}${i < n - 1 ? btn('Down', `data-act="move" data-list="${list}" data-i="${i}" data-dir="1"`) : ''}`;

function picker(path, key, selected) {
  const list = S.photos[key] || [];
  if (!list.length) return `<p class="note">No photos pulled for “${esc(key)}” yet. Use the Albums group to pull them.</p>`;
  return `<div class="thumbs" role="group" aria-label="Choose a photo">${list.map((p, i) => `<button type="button" data-act="pick" data-path="${esc(path)}" data-key="${esc(key)}" data-i="${i}" aria-pressed="${i === selected}" title="Photo ${i + 1}"><img src="${esc(p.sm)}" alt="Photo ${i + 1}" loading="lazy"></button>`).join('')}</div>${err(path)}`;
}
const specIndex = (spec) => Number(String(spec || '').split(':')[1] || 0);

// ---------- groups ----------
function look() {
  return `${color('Page colour', 'theme.color.page', '#efede7')}${color('Ink', 'theme.color.ink', '#1c1813')}${color('Rose accent', 'theme.color.rose', '#b0475a')}${color('Dark overlay', 'theme.color.overlay', '#141210')}
  ${select('Heading font', 'theme.font.heading', S.fonts, 'Italiana')}${select('Body font', 'theme.font.body', S.fonts, 'Hanken Grotesk')}${select('Italic font', 'theme.font.italic', S.fonts, 'Cormorant Garamond')}
  ${range('Logo size (% of screen width)', 'theme.logo.vw', 10, 40, 1, 22)}`;
}
function motion() {
  return `${select('Overall intensity', 'theme.motion.intensity', ['subtle', 'normal', 'strong'], 'normal')}
  ${check('Smooth scrolling', 'theme.motion.smooth', true)}
  ${range('Grid scroll length (svh)', 'theme.motion.gridPin', 200, 800, 10, 400)}
  ${range('Grid pace (share of motion in the middle)', 'theme.motion.gridPace', 0.2, 0.56, 0.01, 0.37)}
  ${range('Paragraph opens at', 'theme.motion.textAt', 0.4, 0.95, 0.01, 0.74)}
  ${range('Phone grid zoom', 'theme.motion.phoneZoom', 1, 3, 0.1, 2)}`;
}
function listCard(title, inner, controls) {
  return `<div class="card"><div class="card-head"><h3>${esc(title)}</h3><span class="row">${controls}</span></div>${inner}</div>`;
}
function site() {
  const links = (list, label) => (getPath(S, list) || []).map((l, i, a) => listCard(`${label} ${i + 1}`, `${text('Label', `${list}.${i}.label`)}${text('Link', `${list}.${i}.href`)}`, move(list, i, a.length))).join('');
  return `${text('Site name', 'site.name')}${text('Logo label (screen readers)', 'site.ariaLabel')}
  <h3>Header links</h3>${links('site.header.links', 'Link')}${text('Inquire button text', 'site.header.cta.label')}${text('Inquire button link', 'site.header.cta.href')}
  <h3>Footer</h3>${text('Left line', 'site.footer.left')}${text('Centre line', 'site.footer.centre')}${links('site.footer.links', 'Footer link')}
  ${text('Instagram URL', 'site.contact.instagram', 'url')}${text('Contact email (placeholder)', 'site.contact.email', 'email')}`;
}
function home() {
  const n = S.site.categories.length;
  return `${select('Default background', 'site.home.defaultCategory', S.site.categories.map((c) => c.key), S.site.home.defaultCategory)}` +
    S.site.categories.map((c, i) => listCard(`${String(i + 1).padStart(2, '0')} · ${c.key}`,
      `${text('Label', `site.categories.${i}.label`)}${text('Tagline', `site.categories.${i}.tagline`)}${text('Link', `site.categories.${i}.href`)}<span class="f"><span>Cover photo</span></span>${picker(`site.categories.${i}.photo`, c.key, c.photo ?? 0)}`,
      move('site.categories', i, n))).join('');
}
function storyPage(pi) {
  const pg = S.site.pages[pi];
  const chs = pg.chapters;
  const hero = chs[0];
  const key = pg.key;
  const photoKey = (spec) => String(spec || key).split(':')[0];
  const chapters = chs.map((ch, ci) => [ch, ci]).filter(([ch]) => ch.type === 'chapter');
  const zg = chs.findIndex((c) => c.type === 'zgrid');
  const bio = chs.findIndex((c) => c.type === 'bio');
  const how = chs.findIndex((c) => c.type === 'how');
  let h = `${text('Page title', `site.pages.${pi}.title`)}${text('Hero title', `site.pages.${pi}.chapters.0.title`)}${text('Hero label', `site.pages.${pi}.chapters.0.label`)}
  <span class="f"><span>Hero photo</span></span>${picker(`site.pages.${pi}.chapters.0.photo`, photoKey(hero.photo), specIndex(hero.photo))}`;
  if (zg >= 0) h += `${text('Grid label', `site.pages.${pi}.chapters.${zg}.label`)}${area('Grid paragraph', `site.pages.${pi}.chapters.${zg}.text`)}`;
  if (bio >= 0) {
    h += `<h3>Bio</h3><span class="f"><span>Portrait</span></span>${picker(`site.pages.${pi}.chapters.${bio}.photo`, photoKey(chs[bio].photo), specIndex(chs[bio].photo))}`;
    h += chs[bio].paragraphs.map((_, k) => listCard(`Paragraph ${k + 1}`, area('Text', `site.pages.${pi}.chapters.${bio}.paragraphs.${k}`), btn('Remove', `data-act="delpara" data-pi="${pi}" data-ci="${bio}" data-k="${k}"`))).join('') + btn('Add paragraph', `data-act="addpara" data-pi="${pi}" data-ci="${bio}"`);
  }
  if (how >= 0) {
    h += `<h3>${esc(chs[how].name)}</h3>` + chs[how].items.map((_, k) => listCard(`Item ${k + 1}`, `${text('Title', `site.pages.${pi}.chapters.${how}.items.${k}.title`)}${text('Text', `site.pages.${pi}.chapters.${how}.items.${k}.text`)}`, btn('Remove', `data-act="delitem" data-pi="${pi}" data-ci="${how}" data-k="${k}"`))).join('') + btn('Add item', `data-act="additem" data-pi="${pi}" data-ci="${how}"`);
  }
  if (chapters.length || pg.next) {
    h += '<h3>Chapters</h3>' + chapters.map(([ch, ci], k) => listCard(`${k + 1}. ${ch.name}`,
      `${text('Name', `site.pages.${pi}.chapters.${ci}.name`)}${area('Text', `site.pages.${pi}.chapters.${ci}.text`)}${text('Rows of photos', `site.pages.${pi}.chapters.${ci}.rows`, 'number')}`,
      `${k > 0 ? btn('Up', `data-act="chmove" data-pi="${pi}" data-ci="${ci}" data-dir="-1"`) : ''}${k < chapters.length - 1 ? btn('Down', `data-act="chmove" data-pi="${pi}" data-ci="${ci}" data-dir="1"`) : ''}${btn('Remove', `data-act="chdel" data-pi="${pi}" data-ci="${ci}"`)}`)).join('') + btn('Add chapter', `data-act="chadd" data-pi="${pi}"`);
  }
  return h;
}
function inquire() {
  return `${text('Title', 'site.inquire.title')}${area('Sentence under the title', 'site.inquire.intro')}${text('Submit button', 'site.inquire.submit')}${area('Thank-you message', 'site.inquire.thanks')}`;
}
function albums() {
  const cats = Object.keys(S.config.categories);
  return (S.configIsExample ? '<p class="note">photos.config.json is missing (it is gitignored); saving will create it from the example.</p>' : '') +
    `${text('Max photos per category', 'config.max', 'number')}` +
    cats.map((k) => listCard(k, `${text('Immich album id', `config.categories.${k}.album`)}${text('Album name', `config.categories.${k}.name`)}`, '')).join('') +
    `<div class="row">${btn('Pull photos again', 'data-act="pull"')}</div><pre id="pullout" aria-live="polite" hidden></pre>`;
}

const GROUPS = () => [
  ['Look', look()], ['Motion', motion()], ['Site', site()], ['Home', home()],
  ...S.site.pages.map((pg, pi) => [`Page · ${pg.title}`, storyPage(pi)]),
  ['Inquire page', inquire()], ['Albums', albums()],
];

let openGroups = new Set(['Look']);
function render() {
  $('#groups').innerHTML = GROUPS().map(([name, body]) => `<details data-group="${esc(name)}"${openGroups.has(name) ? ' open' : ''}><summary>${esc(name)}</summary><div class="body">${body}</div></details>`).join('');
}

// ---------- events ----------
$('#groups').addEventListener('toggle', (e) => {
  const g = e.target.dataset && e.target.dataset.group;
  if (g) e.target.open ? openGroups.add(g) : openGroups.delete(g);
}, true);

$('#groups').addEventListener('input', (e) => {
  const el = e.target;
  const path = el.dataset.path;
  if (!path) return;
  let v = el.value;
  if (el.dataset.bool !== undefined) v = el.checked;
  else if (el.dataset.num !== undefined || el.type === 'number') v = v === '' ? undefined : Number(v);
  setPath(S, path, v);
  if (el.type === 'range') el.parentNode.querySelector('.val').textContent = v;
  if (el.type === 'color') el.parentNode.querySelector('code').textContent = v;
  mark();
});

const uid = () => 'c' + Math.random().toString(36).slice(2, 7);
const ACT = {
  move({ list, i, dir }) {
    const a = getPath(S, list); const j = i + dir; [a[i], a[j]] = [a[j], a[i]];
  },
  pick({ path, key, i }) { setPath(S, path, path.endsWith('.photo') && !path.includes('categories') ? `${key}:${i}` : Number(i)); },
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
    chs.splice(chs.length - 1, 0, { id: uid(), type: 'chapter', name: 'New chapter', text: 'Write a sentence or two here.', photos: { from, start: Math.max(-3, ...starts) + 3, count: 10 } });
  },
  addpara({ pi, ci }) { S.site.pages[pi].chapters[ci].paragraphs.push('New paragraph.'); },
  delpara({ pi, ci, k }) { S.site.pages[pi].chapters[ci].paragraphs.splice(k, 1); },
  additem({ pi, ci }) { S.site.pages[pi].chapters[ci].items.push({ title: 'New item', text: 'Describe it.' }); },
  delitem({ pi, ci, k }) { S.site.pages[pi].chapters[ci].items.splice(k, 1); },
};
$('#groups').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const d = { ...b.dataset };
  for (const k of ['i', 'dir', 'pi', 'ci', 'k']) if (d[k] !== undefined) d[k] = Number(d[k]);
  if (d.act === 'pull') return pull(b);
  const top = $('.panel').scrollTop;
  ACT[d.act](d);
  mark();
  render();
  $('.panel').scrollTop = top;
});

async function pull(b) {
  const out = $('#pullout');
  out.hidden = false;
  out.textContent = 'Pulling photos… this can take a minute.';
  b.disabled = true;
  try {
    const r = await fetch('/__pull', { method: 'POST' });
    const j = await r.json();
    out.textContent = (j.ok ? 'Done.\n' : 'Failed.\n') + (j.output || j.error || '');
    if (j.ok) { const keep = openGroups; await load(); openGroups = keep; render(); $('#pullout').hidden = false; $('#pullout').textContent = out.textContent; }
  } catch (x) { out.textContent = String(x); }
  b.disabled = false;
}

// ---------- load / save ----------
const snap = () => JSON.stringify({ site: S.site, theme: S.theme, config: S.config });
function mark() { $('#save').textContent = snap() === orig ? 'Save' : 'Save changes'; }
function status(msg, cls = '') { const s = $('#status'); s.textContent = msg; s.className = cls; }
async function load() {
  const r = await fetch('/__settings');
  if (!r.ok) throw new Error(`Could not load settings (${r.status})`);
  S = await r.json();
  orig = snap();
}
function showErrors(errors) {
  document.querySelectorAll('[data-err]').forEach((n) => (n.textContent = ''));
  const open = new Set();
  for (const [path, msg] of Object.entries(errors)) {
    const n = document.querySelector(`[data-err="${CSS.escape(path)}"]`);
    if (n) { n.textContent = msg; const g = n.closest('details'); if (g) g.open = true; }
  }
  return open;
}
$('#save').addEventListener('click', async () => {
  status('Saving…');
  const body = JSON.stringify({ site: S.site, theme: S.theme, config: S.config });
  const r = await fetch('/__settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  const j = await r.json();
  if (j.ok) { orig = snap(); mark(); showErrors({}); status('Saved. The preview has reloaded.', 'good'); $('#frame').contentWindow.location.reload(); }
  else { showErrors(j.errors || {}); const n = Object.keys(j.errors || {}).length; status(n ? `Not saved: ${n} field${n === 1 ? '' : 's'} need attention (shown in red).` : `Not saved: ${j.error || 'error'}`, 'bad'); }
});
$('#revert').addEventListener('click', async () => { await load(); render(); mark(); status('Reverted to what is on disk.', 'good'); $('#frame').contentWindow.location.reload(); });
$('#download').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ site: S.site, theme: S.theme, config: S.config }, null, 2)], { type: 'application/json' }));
  a.download = 'natephotos-settings.json';
  a.click();
  URL.revokeObjectURL(a.href);
});
$('#page').innerHTML = PAGES.map((p) => `<option value="${p}">${p[0].toUpperCase() + p.slice(1)}</option>`).join('');
const go = () => ($('#frame').src = $('#page').value === 'home' ? '/' : `/${$('#page').value}/`);
$('#page').addEventListener('change', go);
$('#reload').addEventListener('click', () => $('#frame').contentWindow.location.reload());
// This page must not reload when the site files change (it would lose unsaved edits).
if (import.meta.hot) import.meta.hot.on('vite:beforeFullReload', () => { throw new Error('settings page stays put'); });

load().then(() => { render(); go(); mark(); }).catch((e) => status(String(e.message || e), 'bad'));
