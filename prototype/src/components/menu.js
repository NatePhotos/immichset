import { footerLinks, linkTag, esc, url, pad2, photo, img } from '../html.js';
import { logo, pill } from './header.js';

const plus = '<span class="plus" aria-hidden="true"></span>';

export function render(c, t) {
  const m = c.menu;
  const f = c.footer;
  const rows = c.categories
    .map((k0, i) => {
      // A row can override its label and link, and borrow another category's thumbnails.
      const k = { ...k0, label: k0.menuLabel || k0.label, href: k0.menuHref || k0.href };
      const thumbs = [1, 2, 3]
        .map((n) => photo(c, k0.menuFrom || k0.key, n))
        .filter(Boolean)
        .map((p) => `<a class="thumb" href="${url(k.href)}" tabindex="-1" aria-hidden="true">${img(p, { small: true })}</a>`)
        .join('');
      const link = `<a class="row-link" href="${url(k.href)}"><span class="row-num label">${pad2(i + 1)}</span><span class="row-label">${esc(k.label)}</span></a>`;
      // Plain rows by default. With menu.rowPreviews on, a + opens thumbnails and a gallery link under the row.
      if (!(t && t.menu && t.menu.rowPreviews)) return `<li class="menu-row"><div class="row-head">${link}</div></li>`;
      return `<li class="menu-row" data-row>
      <div class="row-head">
        ${link}
        <button class="row-toggle" type="button" aria-expanded="false" aria-controls="panel-${esc(k.key)}"><span class="vh">${esc(k.label)}</span>${plus}</button>
      </div>
      <div class="row-panel" id="panel-${esc(k.key)}" inert>
        <div class="strip">
          <div class="thumbs">${thumbs}</div>
          <a class="grid-link label" href="${url(k.href)}"><span aria-hidden="true">▦</span> ${esc(m.gridLabel)}</a>
        </div>
      </div>
    </li>`;
    })
    .join('');
  const n0 = c.categories.length;
  const sec = m.secondary
    .map((l, i) => `<li class="sec-item"><a class="sec-link" href="${url(l.href)}"><span class="row-num label">${pad2(n0 + i + 1)}</span><span class="sec-label">${esc(l.label)}</span></a></li>`)
    .join('');
  return `<dialog class="menu" id="menu" aria-label="${esc(c.header.menuLabel)}" data-tone="dark">
  <div class="menu-bar">
    <div class="hdr-left">
      <button class="menu-close" type="button"><span aria-hidden="true">✕</span> <span class="label">${esc(m.closeLabel)}</span></button>
      <a class="menu-home" href="/" aria-label="${esc(m.homeLabel)}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7M6 10v9.5h12V10"/></svg></a>
    </div>
    <div class="hdr-center">${logo(c)}</div>
    <div class="hdr-right">${m.signIn && m.signIn.label && m.signIn.href ? `<a class="label u hdr-link menu-signin" href="${url(m.signIn.href)}">${esc(m.signIn.label)}</a>` : ''}${pill(c.header.cta)}</div>
  </div>
  <div class="menu-body">
    <ul class="menu-rows">${rows}</ul>
    <ul class="menu-sec">${sec}</ul>
    <div class="menu-foot label">
      <p>${esc(m.footerLeft || f.left)}</p>
      <p class="foot-right">${footerLinks(c).map(linkTag).join('<span aria-hidden="true"> · </span>')}</p>
    </div>
  </div>
</dialog>`;
}

export function mount(root, ctx) {
  const dlg = root.querySelector('dialog.menu');
  const btn = root.querySelector('.menu-btn');
  if (!dlg || !btn || typeof dlg.showModal !== 'function') return;
  const { gsap, reduced, lenis, tokens: t } = ctx;
  const d = (s) => (reduced ? 0 : s);
  const items = () => dlg.querySelectorAll('.menu-bar, .menu-row, .sec-item, .menu-foot');
  let closing = false;

  const open = () => {
    if (dlg.open) return;
    lenis && lenis.stop();
    dlg.showModal();
    gsap.fromTo(dlg, { opacity: 0 }, { opacity: 1, duration: d(t.dur.menu), ease: 'soft', overwrite: true });
    if (!reduced) {
      gsap.fromTo(
        dlg.querySelectorAll('.menu-row, .sec-item, .menu-foot'),
        { y: t.motion.menuY, opacity: 0 },
        {
          y: 0, opacity: 1, duration: t.dur.menu, ease: 'in', clearProps: 'transform,opacity',
          delay: 0.05,
          stagger: { each: t.motion.menuStep, ease: 'none' },
        },
      );
    }
    btn.setAttribute('aria-expanded', 'true');
  };
  const close = () => {
    if (!dlg.open || closing) return;
    closing = true;
    gsap.to(dlg, {
      opacity: 0, duration: d(t.dur.menuOut), ease: 'in', overwrite: true,
      onComplete: () => {
        dlg.close();
        closing = false;
        lenis && lenis.start();
        btn.setAttribute('aria-expanded', 'false');
        btn.focus({ preventScroll: true });
        dlg.querySelectorAll('[data-row]').forEach((r) => setRow(r, false, true));
      },
    });
  };

  const setRow = (row, on, instant) => {
    const tg = row.querySelector('.row-toggle');
    const panel = row.querySelector('.row-panel');
    if (tg.getAttribute('aria-expanded') === String(on)) return;
    tg.setAttribute('aria-expanded', String(on));
    row.classList.toggle('is-open', on);
    panel.inert = !on;
    gsap.to(panel, {
      height: on ? 'auto' : 0,
      duration: instant ? 0 : d(t.dur.row),
      ease: 'soft',
      overwrite: true,
    });
  };
  dlg.querySelectorAll('[data-row]').forEach((row) => {
    gsap.set(row.querySelector('.row-panel'), { height: 0 });
    row.querySelector('.row-toggle').addEventListener('click', () => {
      const on = row.querySelector('.row-toggle').getAttribute('aria-expanded') !== 'true';
      dlg.querySelectorAll('[data-row]').forEach((r) => r !== row && setRow(r, false));
      setRow(row, on);
    });
  });

  btn.addEventListener('click', open);
  dlg.querySelector('.menu-close').addEventListener('click', close);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a && new URL(a.href, location.href).pathname === location.pathname) close();
  });
}
