const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => MAP[c]);

/** Only same-site paths, anchors, http(s) and mailto links survive. */
export function url(u) {
  const s = String(u ?? '').trim();
  return /^(\/(?!\/)|#|https?:\/\/|mailto:)/.test(s) ? esc(s) : '#';
}

export const pad2 = (n) => String(n).padStart(2, '0');

/** Cover and extra photos for a category: photo at index i, or null if the pull hasn't run. */
export const photo = (c, key, i = 0) => (c.photos && c.photos[key] && c.photos[key][i]) || null;

export const img = (p0, { alt = '', cls = '', lazy = true, defer = false, priority = false, small = false, srcset = '' } = {}) => {
  const p = small && p0 && p0.sm ? p0.sm : p0;
  return p
    ? `<img${cls ? ` class="${esc(cls)}"` : ''} ${defer ? 'data-src' : 'src'}="${esc(p.src)}" width="${Number(p.w) || 0}" height="${Number(p.h) || 0}" alt="${esc(alt)}"${lazy ? ' loading="lazy" decoding="async"' : ' decoding="async"'}${priority ? ' fetchpriority="high"' : ''}${srcset && p0.sm ? ` srcset="${esc(p0.sm.src)} ${Number(p0.sm.w)}w, ${esc(p0.src)} ${Number(p0.w)}w" sizes="${esc(srcset)}"` : ''}>`
    : '';
};

/**
 * Photos for a chapter. 'portraits:3' is one photo; { from, start, count } is a run.
 * If the category has fewer photos than asked for, they are reused in order.
 */
export function pick(c, spec) {
  if (!spec) return [];
  const one = typeof spec === 'string';
  const [key, idx] = one ? String(spec).split(':') : [spec.from];
  const list = (c.photos && c.photos[key]) || [];
  if (!list.length) return [];
  const start = one ? Number(idx) || 0 : Number(spec.start) || 0;
  const n = one ? 1 : Math.max(1, Number(spec.count) || 1);
  const auto = Array.from({ length: n }, (_, j) => list[(start + j) % list.length]);
  // A hand-picked order ({ list: [photo numbers] }): those first, in order; empty places filled from the range.
  if (!one && Array.isArray(spec.list) && spec.list.length) {
    const chosen = spec.list.map((i) => (Number.isInteger(i) ? list[i] : null));
    const spare = auto.filter((p) => !chosen.includes(p));
    return Array.from({ length: Math.max(n, chosen.length) }, (_, j) => chosen[j] || spare.shift() || auto[j % auto.length]);
  }
  return auto;
}

/** Footer links, with the Instagram link taken from site.contact. */
export function footerLinks(c) {
  return c.footer.links.map((l) => (l.key === 'instagram' && c.contact && c.contact.instagram ? { ...l, href: c.contact.instagram } : l));
}

/** A footer link; links to other sites (Instagram) open in a new tab so visitors keep the site open. */
export const linkTag = (l) => `<a class="u" href="${url(l.href)}"${/^https?:\/\//i.test(String(l.href)) ? ' target="_blank" rel="noopener"' : ''}>${esc(l.label)}</a>`;

/** The three-column footer lines used at the end of pages. */
export function footerHtml(c) {
  const f = c.footer;
  return `<div class="hero-foot end-foot label">
    <p>${esc(f.left)}</p>
    <p class="foot-mid">${esc(f.centre || '')}</p>
    <p class="foot-right">${footerLinks(c).map(linkTag).join('<span aria-hidden="true"> · </span>')}</p>
  </div>`;
}

/**
 * Whether a section is on the page. Sections switched off in settings stay in site.json but are not shown, and the
 * wide photo that follows the scroll grid goes when the grid does.
 */
export function shown(chapters, i) {
  const ch = chapters[i];
  if (!ch || ch.show === false) return false;
  const prev = chapters[i - 1];
  return !(ch.type === 'wide' && prev && prev.type === 'zgrid' && prev.show === false);
}

/**
 * Whether a story page opens on a full-screen photo ('photo', the default) rather than floating photos ('props'), a
 * full-screen title ('plain') or a normal page heading ('simple').
 */
export const photoHero = (ch) => !!ch && ch.type === 'hero' && !['props', 'plain', 'simple'].includes(ch.style);

/** A tel: link for a phone number typed any usual way, or '' if it doesn't look like a phone number. */
export function telHref(phone) {
  const s = String(phone ?? '').trim();
  const digits = s.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15 || s.length > 30 || !/^[+()\d][\d\s().+-]*$/.test(s)) return '';
  return `tel:${s.startsWith('+') ? '+' : ''}${digits}`;
}

/** What to show for an Instagram link: "@handle" for an instagram.com address, otherwise "Instagram". Null if not a web address. */
export function instagramInfo(u) {
  const s = String(u ?? '').trim();
  if (!/^https?:\/\//i.test(s)) return null;
  const m = /^https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)/i.exec(s);
  return { text: m ? `@${m[1]}` : 'Instagram', href: s };
}
