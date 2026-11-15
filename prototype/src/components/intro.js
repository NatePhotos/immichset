import { esc, url, photo, img } from '../html.js';

export function render(c, t) {
  const i = c.home.intro;
  if (!i || i.show === false) return ''; // switched off: the home page is a single screen
  const cells = i.photos
    .map((s) => {
      const p = photo(c, s.category, s.index);
      return p ? `<figure class="intro-ph">${img(p, { alt: '', small: true })}</figure>` : '';
    })
    .join('');
  return `<section class="intro" data-tone="light">
  <div class="intro-text">
    <p class="label intro-eyebrow">${esc(i.eyebrow)}</p>
    <p class="intro-lead">${esc(i.text)}</p>
    ${i.link ? `<a class="label u" href="${url(i.link.href)}">${esc(i.link.label)}</a>` : ''}
  </div>
  <div class="intro-row">${cells}</div>
</section>`;
}

export function mount(root, ctx) {
  const sec = root.querySelector('.intro');
  if (!sec || ctx.reduced) return;
  const { gsap, tokens: t } = ctx;
  gsap.from(sec.querySelectorAll('.intro-text > *, .intro-ph'), {
    y: t.motion.enterY, opacity: 0, duration: t.dur.enter, ease: 'out', stagger: t.motion.enterStagger,
    clearProps: 'transform,opacity',
    scrollTrigger: { trigger: sec, start: 'top 75%', once: true },
  });
}
