// Lightbox for story pages: click a photo to see it large, then step through every photo on the page.
// Zoom grid photos can't be clicked (the grid is a scroll animation) but the ones that come on screen are part of
// the sequence.
import { esc } from '../html.js';

export function render(c, t) {
  if (t && t.lightbox && t.lightbox.on === false) return '';
  return `<dialog class="lb" id="lightbox" aria-label="Photo viewer" data-tone="dark">
  <div class="lb-bar label"><span class="lb-count vh" aria-live="polite"></span><button class="lb-close u" type="button">${esc('Close')}</button></div>
  <div class="lb-stage"><img class="lb-img" alt="" decoding="async"></div>
  <button class="lb-arrow lb-prev" type="button" aria-label="Previous photo"><span aria-hidden="true">←</span></button>
  <button class="lb-arrow lb-next" type="button" aria-label="Next photo"><span aria-hidden="true">→</span></button>
</dialog>`;
}

/** The full-size file for a story image, whether or not it has loaded yet. */
export const large = (im) => im.dataset.lg || im.dataset.src || im.getAttribute('src') || '';

/**
 * Every distinct photo on the page in page order, skipping the hero background and decorative tiles. Returns the
 * list of { src, w, h } plus the images that open it (everything except the zoom grid).
 */
export function collect(root) {
  const seen = new Map();
  const openers = [];
  root.querySelectorAll('.story img[data-lg]').forEach((im) => {
    if (im.closest('.ch-hero, .zoom-grid, .zg-tile[data-offstage]')) return; // never seen, so not in the sequence
    if (im.closest('.row') && !im.getClientRects().length) return; // row or photo hidden on this screen size
    const src = large(im);
    if (!src) return;
    if (!seen.has(src)) seen.set(src, { src, w: Number(im.getAttribute('width')) || 0, h: Number(im.getAttribute('height')) || 0, alt: im.getAttribute('alt') || '' });
    if (!im.closest('.zg-tile')) openers.push(im);
  });
  return { photos: [...seen.values()], openers };
}

export function mount(root, ctx) {
  const dlg = root.querySelector('dialog.lb');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  const { gsap, reduced, lenis, tokens: t } = ctx;
  const T = t.lightbox || {};
  const fade = reduced ? 0 : T.fade ?? 0.35;
  const { photos, openers } = collect(root);
  if (!photos.length) return;
  const index = new Map(photos.map((p, i) => [p.src, i]));
  const view = dlg.querySelector('.lb-img');
  const count = dlg.querySelector('.lb-count');
  let at = 0;
  let opener = null;
  let closing = false;

  const preload = (i) => { const p = photos[(i + photos.length) % photos.length]; if (p) { const im = new Image(); im.src = p.src; } };

  // Show photo i. While the large file loads, the copy already on the page (if any) stands in.
  const show = (i, from) => {
    at = (i + photos.length) % photos.length;
    const p = photos[at];
    count.textContent = `Photo ${at + 1} of ${photos.length}`; // read out, not shown
    view.alt = p.alt;
    if (p.w && p.h) { view.width = p.w; view.height = p.h; }
    const swap = () => {
      if (photos[at] !== p) return;
      view.src = p.src;
      gsap.fromTo(view, { opacity: from ? 0.6 : 0 }, { opacity: 1, duration: fade, ease: 'soft', overwrite: true });
    };
    if (from && from.currentSrc && !from.currentSrc.endsWith(p.src)) view.src = from.currentSrc;
    const im = new Image();
    im.onload = swap;
    im.onerror = swap;
    im.src = p.src;
    if (im.complete) swap();
    preload(at + 1);
    preload(at - 1);
  };

  const open = (im) => {
    if (dlg.open) return;
    opener = im;
    lenis && lenis.stop();
    dlg.showModal();
    document.documentElement.classList.add('lb-open');
    gsap.fromTo(dlg, { opacity: 0 }, { opacity: 1, duration: fade, ease: 'soft', overwrite: true });
    show(index.get(large(im)) ?? 0, im);
    dlg.querySelector('.lb-next').focus({ preventScroll: true });
  };
  const close = () => {
    if (!dlg.open || closing) return;
    closing = true;
    gsap.to(dlg, {
      opacity: 0, duration: fade, ease: 'in', overwrite: true,
      onComplete: () => {
        dlg.close();
        closing = false;
        document.documentElement.classList.remove('lb-open');
        lenis && lenis.start();
        const back = opener && opener.closest('[data-lb]');
        if (back) back.focus({ preventScroll: true });
      },
    });
  };
  const step = (d) => { if (photos.length > 1) show(at + d); };

  // Each clickable photo's frame becomes a button for keyboard and screen-reader users.
  openers.forEach((im) => {
    const box = im.closest('figure, .frame, .pair-img, .bio-photo') || im;
    if (box.hasAttribute('data-lb')) return;
    box.setAttribute('data-lb', '');
    box.setAttribute('role', 'button');
    box.setAttribute('tabindex', '0');
    box.setAttribute('aria-label', im.alt ? `View photo: ${im.alt}` : 'View photo');
    box.addEventListener('click', () => open(box.querySelector('img') || im));
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(box.querySelector('img') || im); } });
  });

  dlg.querySelector('.lb-close').addEventListener('click', close);
  dlg.querySelector('.lb-prev').addEventListener('click', () => step(-1));
  dlg.querySelector('.lb-next').addEventListener('click', () => step(1));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); // Escape: fade out instead of snapping shut
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });
  // A click on the dark area around the photo closes it.
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.classList.contains('lb-stage')) close(); });
  // Swipe left or right on touch screens.
  let x0 = null;
  let y0 = null;
  dlg.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { x0 = e.clientX; y0 = e.clientY; } });
  dlg.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    const dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > (T.swipe || 50) && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  });
}
