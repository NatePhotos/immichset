import { esc, url } from '../html.js';

export function logo(c, cls = '') {
  return `<a class="logo ${cls}" href="/" aria-label="${esc(c.ariaLabel)}"><span class="logo-mark" aria-hidden="true"></span><span class="vh">${esc(c.ariaLabel)}</span></a>`;
}

export function pill(link, cls = '') {
  return `<a class="pill ${cls}" href="${url(link.href)}">${esc(link.label)}</a>`;
}

export function render(c, t, { tone = 'dark' } = {}) {
  const h = c.header;
  return `<header class="site-header" data-tone="${tone === 'light' ? 'light' : 'dark'}">
  <div class="hdr-left"><button class="menu-btn" type="button" aria-haspopup="dialog" aria-controls="menu"><span aria-hidden="true" class="menu-ico">≡</span> <span class="label">${esc(h.menuLabel)}</span></button></div>
  <div class="hdr-center">${logo(c)}</div>
  <nav class="hdr-right" aria-label="Main">
    ${h.links.map((l) => `<a class="label u hdr-link" href="${url(l.href)}">${esc(l.label)}</a>`).join('')}
    ${pill(h.cta)}
  </nav>
</header>`;
}

export function mount(root, ctx) {
  const header = root.querySelector('.site-header');
  if (!header) return;
  const { ScrollTrigger, gsap, reduced, tokens: t } = ctx;
  // Hide on scroll down, show on scroll up. Always shown near the top, when a dialog is open or focus is inside.
  const dialogs = [...document.querySelectorAll('dialog')];
  const canHide = t.header.hide !== false;
  let hidden = false;
  let last = scrollY;
  const setHidden = (h) => {
    if (h === hidden) return;
    hidden = h;
    gsap.to(header, { yPercent: h ? -100 : 0, duration: reduced ? 0 : t.header['hide-duration'], ease: 'out', overwrite: true });
  };
  ScrollTrigger.create({
    start: 0,
    end: 'max',
    onUpdate: () => {
      const y = scrollY;
      const dy = y - last;
      if (!canHide || y < t.header['hide-after'] || dialogs.some((d) => d.open) || header.contains(document.activeElement)) setHidden(false);
      else if (dy > 4) setHidden(true);
      else if (dy < -4) setHidden(false);
      if (Math.abs(dy) > 4 || y < t.header['hide-after']) last = y;
    },
  });
  header.addEventListener('focusin', () => setHidden(false));
  root.querySelectorAll('main [data-tone]').forEach((sec) => {
    if (sec === header) return;
    ScrollTrigger.create({
      trigger: sec,
      start: 'top 40px',
      end: 'bottom 40px',
      onToggle: (self) => self.isActive && (header.dataset.tone = sec.dataset.tone),
    });
  });
}
