import { esc, pad2, shown } from '../html.js';

export function render(c, t, { page }) {
  if (t && t.story && t.story.card === false) return '';
  if (page && page.photosOnly) return ''; // no chapters to list
  const chs = page.chapters;
  // Number each chapter by its place among the sections on the page (hidden ones are left out), which is how mount() finds it.
  const nav = chs.filter((ch, i) => shown(chs, i)).map((ch, i) => [ch, i]).filter(([ch]) => ch.nav !== false);
  const rail = nav
    .map(([ch, i]) => `<li><a class="tick" href="#ch-${esc(ch.id)}" data-i="${i}"><span class="tick-dash" aria-hidden="true"><span class="tick-line"></span></span><span class="tick-name">${esc(ch.name)}</span></a></li>`)
    .join('');
  const list = nav
    .map(([ch, i], k) => `<li><a class="sheet-link" href="#ch-${esc(ch.id)}" data-i="${i}"><span class="row-num label">${pad2(k + 1)}</span><span>${esc(ch.name)}</span></a></li>`)
    .join('');
  return `<nav class="ch-card" aria-label="Story chapters"><ul>${rail}</ul></nav>
<button class="ch-chip label" type="button" aria-haspopup="dialog" aria-controls="ch-sheet"><span class="chip-name">${esc(nav[0][0].name)}</span> <span aria-hidden="true">↑</span></button>
<dialog class="ch-sheet" id="ch-sheet" aria-label="Chapters">
  <div class="sheet-in">
    <div class="sheet-head"><h2 class="label">Chapters</h2><button class="sheet-close label" type="button"><span aria-hidden="true">✕</span> Close</button></div>
    <ol class="sheet-list">${list}</ol>
  </div>
</dialog>`;
}

export function mount(root, ctx) {
  const chip = root.querySelector('.ch-chip');
  const story = root.querySelector('.story');
  if (!chip || !story) return;
  const { gsap, ScrollTrigger, lenis, reduced, tokens: t } = ctx;
  const sheet = root.querySelector('.ch-sheet');
  const wraps = [...story.querySelectorAll('.ch-wrap')];
  const sections = [...story.querySelectorAll('.ch')];
  const names = sections.map((s) => s.dataset.name);
  const navIdx = sections.map((s, i) => (s.dataset.nav === '0' ? -1 : i)).filter((i) => i >= 0);
  const toNav = (i) => navIdx.filter((k) => k <= i).pop() ?? navIdx[0];
  let starts = [];
  let cur = -1;
  const measure = () => (starts = wraps.map((w) => Math.round(w.getBoundingClientRect().top + scrollY)));

  const set = (raw) => {
    if (raw === cur) return;
    cur = raw;
    const i = toNav(raw);
    chip.querySelector('.chip-name').textContent = names[i];
    root.querySelectorAll('[data-i]').forEach((a) => {
      if (!a.classList.contains('tick') && !a.classList.contains('sheet-link')) return;
      if (Number(a.dataset.i) === i) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    story.dispatchEvent(new CustomEvent('chapter', { detail: raw }));
  };
  const update = () => {
    const y = scrollY + innerHeight * 0.5;
    let i = 0;
    starts.forEach((s, k) => y >= s && (i = k));
    set(i);
  };
  measure();
  ScrollTrigger.addEventListener('refresh', () => { measure(); update(); });
  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: update });
  update();

  const go = (i) => {
    const y = starts[i];
    if (y == null) return;
    if (lenis) lenis.scrollTo(y, { duration: t.lenis.jump });
    else scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
  };
  root.addEventListener('click', (e) => {
    const a = e.target.closest('a.tick, a.sheet-link');
    if (a) {
      e.preventDefault();
      // Lenis ignores scrollTo while stopped, so let the sheet finish closing first.
      if (sheet.open) close(() => go(Number(a.dataset.i)));
      else go(Number(a.dataset.i));
      return;
    }
    const back = e.target.closest('a[href^="#ch-"]');
    if (back) {
      e.preventDefault();
      const i = [...story.querySelectorAll('.ch')].findIndex((s) => '#' + s.id === back.getAttribute('href'));
      if (i >= 0) go(i);
    }
  });

  // ---- hidden over the hero; fades in once the hero's bottom passes 20% of the viewport height ----
  const floaters = [root.querySelector('.ch-card'), chip];
  const showNav = (on) =>
    floaters.forEach((el, i) =>
      gsap.to(el, { autoAlpha: on ? 1 : 0, x: i === 0 ? (on ? 0 : -12) : 0, y: i === 1 ? (on ? 0 : 12) : 0, duration: reduced ? 0 : 0.5, ease: 'out', overwrite: true }),
    );
  gsap.set(floaters[0], { x: -12 });
  gsap.set(chip, { y: 12 });
  ScrollTrigger.create({
    trigger: wraps[0],
    start: 'bottom top-=60',
    end: 'max',
    onToggle: (self) => showNav(self.isActive),
  });

  // ---- bottom sheet ----
  const d = (s) => (reduced ? 0 : s);
  let closing = false;
  const open = () => {
    if (sheet.open) return;
    lenis && lenis.stop();
    sheet.showModal();
    gsap.fromTo(sheet, { yPercent: 100 }, { yPercent: 0, duration: d(t.dur.menu), ease: 'out', overwrite: true });
    chip.setAttribute('aria-expanded', 'true');
  };
  function close(then) {
    if (!sheet.open || closing) return;
    closing = true;
    gsap.to(sheet, {
      yPercent: 100, duration: d(t.dur.menuOut), ease: 'in', overwrite: true,
      onComplete: () => {
        sheet.close();
        closing = false;
        lenis && lenis.start();
        chip.setAttribute('aria-expanded', 'false');
        chip.focus({ preventScroll: true });
        if (typeof then === 'function') then();
      },
    });
  }
  chip.addEventListener('click', open);
  sheet.querySelector('.sheet-close').addEventListener('click', () => close());
  sheet.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  sheet.addEventListener('click', (e) => e.target === sheet && close());
}
