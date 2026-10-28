import { footerLinks, esc, url, pad2, photo, img } from '../html.js';

const letters = (word) =>
  [...word].map((ch) => `<span class="lt">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');

export function render(c, t) {
  const cats = c.categories;
  const def = Math.max(0, cats.findIndex((k) => k.key === c.home.defaultCategory));
  const layers = cats
    .map((k, i) => {
      const p = photo(c, k.key, k.photo ?? 0);
      const first = i === def;
      const poster = p ? ` poster="${esc(p.src)}"` : '';
      const video = k.video
        ? `<video class="hero-video" muted loop playsinline preload="none"${poster} data-src="${url(k.video)}"></video>`
        : '';
      return `<div class="hero-layer${first ? ' is-on' : ''}" data-i="${i}">${img(p, { cls: 'hero-img', lazy: !first, defer: !first, priority: first })}${video}</div>`;
    })
    .join('');
  const lines = cats
    .map((k, i) => {
      const shift = t.cascade[i % t.cascade.length];
      const sub = k.sub
        ? `<a class="cat-sub" href="${url(k.sub.href)}"><span class="cat-sub-label">${esc(k.sub.label)}</span>${k.sub.note ? `<span class="cat-sub-note label">${esc(k.sub.note)}</span>` : ''}</a>`
        : '';
      return `<li class="cat" style="--shift:${Number(shift)}">
      <div class="cat-in">
        <a class="cat-link" href="${url(k.href)}" data-i="${i}">
          <span class="cat-num label" aria-hidden="true">${pad2(i + 1)}</span>
          <span class="cat-word"><span class="vh">${esc(k.label)}</span><span class="roll roll-a" aria-hidden="true">${letters(k.label)}</span><span class="roll roll-b" aria-hidden="true">${letters(k.label)}</span></span>
          <span class="cat-tag" aria-hidden="true"><span class="tag-rule"></span><span class="tag-text label">${esc(k.tagline)}</span></span>
        </a>
        ${sub}
      </div></li>`;
    })
    .join('');
  const f = c.footer;
  return `<section class="hero" data-tone="dark" data-default="${def}">
  <h1 class="vh">${esc(c.ariaLabel)}</h1>
  <div class="hero-bg" aria-hidden="true">${layers}</div>
  <div class="hero-shade" aria-hidden="true"></div>
  <nav class="cats-nav" aria-label="Categories"><ul class="cats">${lines}</ul></nav>
  <div class="hero-foot label">
    <p>${esc(f.left)}</p>
    <p class="foot-mid">${esc(f.centre || '')}</p>
    <p class="foot-right">${footerLinks(c).map((l) => `<a class="u" href="${url(l.href)}">${esc(l.label)}</a>`).join('<span aria-hidden="true"> · </span>')}</p>
  </div>
</section>`;
}

export function mount(root, ctx) {
  const hero = root.querySelector('.hero');
  if (!hero) return;
  const { gsap, reduced, tokens: t } = ctx;
  const layers = [...hero.querySelectorAll('.hero-layer')];
  const def = Number(hero.dataset.default) || 0;
  const cats = hero.querySelector('.cats');
  const links = [...hero.querySelectorAll('.cat-link')];
  const roll = t.motion.rollPercent;

  // --- letter roll: light copy goes up, rose copy comes in from below ---
  const parts = links.map((a) => ({
    a: a.querySelectorAll('.roll-a .lt'),
    b: a.querySelectorAll('.roll-b .lt'),
    rb: a.querySelector('.roll-b'),
    ra: a.querySelector('.roll-a'),
  }));
  parts.forEach((p) => {
    gsap.set(p.b, { yPercent: roll });
    p.rb.style.visibility = 'visible';
  });
  const setRoll = (i, on) => {
    const p = parts[i];
    links[i].classList.toggle('is-on', on);
    if (reduced) {
      p.ra.style.visibility = on ? 'hidden' : '';
      p.rb.style.visibility = on ? 'visible' : 'hidden';
      gsap.set(p.b, { yPercent: 0 });
      return;
    }
    const o = { duration: t.motion.roll, ease: 'out', stagger: t.motion.rollStagger, overwrite: true };
    gsap.to(p.a, { ...o, yPercent: on ? -roll : 0 });
    gsap.to(p.b, { ...o, yPercent: on ? 0 : roll });
  };

  // --- background crossfade (new layer fades in over the old one, then the rest are cleared) ---
  let z = 1;
  let current = def;
  const media = (layer) => {
    const im = layer.querySelector('.hero-img');
    if (im && !im.getAttribute('src') && im.dataset.src) im.src = im.dataset.src;
    const v = layer.querySelector('.hero-video');
    if (v && !v.getAttribute('src') && v.dataset.src && !reduced) v.src = v.dataset.src;
    return im;
  };
  const playOnly = (idx) =>
    layers.forEach((l, i) => {
      const v = l.querySelector('.hero-video');
      if (!v) return;
      if (i === idx && !reduced) v.play().catch(() => {});
      else v.pause();
    });
  playOnly(def);
  const activate = (idx) => {
    if (idx === current) return;
    current = idx;
    const layer = layers[idx];
    const im = media(layer);
    const go = () => {
      if (current !== idx) return;
      layer.style.zIndex = ++z;
      playOnly(idx);
      gsap.to(layer, {
        opacity: 1,
        duration: reduced ? 0 : t.dur.fade,
        ease: 'soft',
        overwrite: true,
        onComplete: () => {
          if (current !== idx) return;
          layers.forEach((l) => l !== layer && gsap.set(l, { opacity: 0 }));
        },
      });
    };
    if (!layer.classList.contains('is-on')) gsap.set(layer, { opacity: 0 });
    layer.classList.add('is-on');
    if (im && !im.complete) {
      im.addEventListener('load', go, { once: true });
      im.addEventListener('error', go, { once: true });
    } else go();
  };

  links.forEach((a, i) => {
    const on = () => { activate(i); setRoll(i, true); };
    const off = () => setRoll(i, false);
    a.addEventListener('mouseenter', on);
    a.addEventListener('focus', on);
    a.addEventListener('mouseleave', off);
    a.addEventListener('blur', off);
  });
  const back = () => activate(def);
  cats.addEventListener('mouseleave', back);
  cats.addEventListener('focusout', (e) => {
    if (!cats.contains(e.relatedTarget)) back();
  });

  // --- entrance ---
  if (!reduced) {
    gsap.from(hero.querySelectorAll('.cat-in'), {
      y: t.motion.enterY, opacity: 0, duration: t.dur.enter, ease: 'out',
      stagger: t.motion.enterStagger, clearProps: 'transform,opacity',
    });
    gsap.from(hero.querySelector('.hero-foot'), { opacity: 0, duration: t.dur.enter, ease: 'soft', delay: 0.4, clearProps: 'opacity' });
  }
}
