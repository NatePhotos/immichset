import { footerLinks, esc, url, pad2, photo, img } from '../html.js';

const letters = (word) =>
  [...word].map((ch) => `<span class="lt">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');

/** The cover first, then a few more landscape photos from the category for the slideshow. */
export function pool(c, k, t) {
  const all = (c.photos && c.photos[k.key]) || [];
  const cover = photo(c, k.key, k.photo ?? 0);
  const slideshow = !t || !t.home || t.home.slideshow !== false;
  // An explicit pool (photo numbers, in order) wins; otherwise the category's landscapes, up to home.pool.
  const picked = Array.isArray(k.pool) && k.pool.length ? k.pool.map((i) => all[i]).filter((p) => p && p !== cover) : all.filter((p) => p !== cover && Number(p.w) >= Number(p.h));
  const n = !slideshow ? 1 : Array.isArray(k.pool) && k.pool.length ? 99 : Math.max(1, (t && t.home && t.home.pool) || 5);
  return [cover, ...picked].filter(Boolean).slice(0, n).map((p) => ({ src: p.src, w: p.w, h: p.h }));
}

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
        <a class="cat-link" href="${url(k.href)}" data-i="${i}" data-pool="${esc(JSON.stringify(pool(c, k, t)))}">
          <span class="cat-num label" aria-hidden="true">${pad2(i + 1)}</span>
          <span class="cat-word"><span class="vh">${esc(k.label)}</span><span class="roll roll-a" aria-hidden="true">${letters(k.label)}</span><span class="roll roll-b" aria-hidden="true">${letters(k.label)}</span><span class="cat-dwell" aria-hidden="true"></span></span>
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
  links.forEach((a, i) => {
    const on = () => setRoll(i, true);
    const off = () => setRoll(i, false);
    a.addEventListener('mouseenter', on);
    a.addEventListener('focus', on);
    a.addEventListener('mouseleave', off);
    a.addEventListener('blur', off);
  });
  // --- slideshow: a thin line under the active word fills, then the next photo fades in.
  // Hovering a category cycles through that category's photos; when nothing is hovered the
  // page plays through the categories on its own. Off under reduced motion. ---
  const pools = links.map((a) => { try { return JSON.parse(a.dataset.pool || '[]'); } catch { return []; } });
  const dwells = links.map((a) => a.querySelector('.cat-dwell'));
  const at = pools.map((_, i) => (i === def ? 0 : -1)); // photo showing per category; -1 = not shown yet, so the cover comes first
  const bg = hero.querySelector('.hero-bg');
  const extra = new Map(); // "cat:photo" -> layer, built on demand for photos past the cover
  const layerFor = (ci, pi) => {
    if (pi === 0) return layers[ci];
    const key = ci + ':' + pi;
    if (extra.has(key)) return extra.get(key);
    const p = pools[ci][pi];
    const l = document.createElement('div');
    l.className = 'hero-layer';
    l.innerHTML = `<img class="hero-img" alt="" decoding="async" width="${Number(p.w) || 0}" height="${Number(p.h) || 0}">`;
    l.querySelector('img').src = p.src;
    bg.appendChild(l);
    extra.set(key, l);
    return l;
  };
  let shown = layers[def];
  const show = (ci, pi) => {
    const layer = layerFor(ci, pi);
    if (layer === shown) return;
    shown = layer;
    const im = layer.querySelector('.hero-img');
    const go = () => {
      if (shown !== layer) return;
      layer.style.zIndex = ++z;
      playOnly(pi === 0 ? ci : -1);
      gsap.fromTo(layer, { opacity: 0 }, {
        opacity: 1, duration: reduced ? 0 : t.dur.fade, ease: 'soft', overwrite: true,
        onComplete: () => { if (shown === layer) [...bg.children].forEach((l) => l !== layer && gsap.set(l, { opacity: 0 })); },
      });
    };
    layer.classList.add('is-on');
    gsap.set(layer, { opacity: 0 });
    if (pi === 0) media(layer);
    if (im && !im.complete) { im.addEventListener('load', go, { once: true }); im.addEventListener('error', go, { once: true }); } else go();
  };
  let active = def;
  let hovering = -1;
  let timer = null;
  let paused = false;
  const dwellTime = (t.home && t.home.dwell) || 4.5;
  const slideshow = !t.home || t.home.slideshow !== false;
  const autoplay = !t.home || t.home.autoplay !== false;
  const clearBars = () => dwells.forEach((d, i) => { if (d && i !== active) gsap.to(d, { scaleX: 0, opacity: 0, duration: 0.3, overwrite: true }); });
  const startBar = () => {
    if (timer) timer.kill();
    timer = null;
    clearBars();
    const d = dwells[active];
    if (!d || reduced || !slideshow || (!autoplay && hovering < 0)) return;
    gsap.set(d, { scaleX: 0, opacity: 1 });
    timer = gsap.to(d, { scaleX: 1, duration: dwellTime, ease: 'none', onComplete: next, paused });
  };
  const next = () => {
    if (hovering >= 0) {
      // stay on the hovered category, move to its next photo
      const n = pools[active].length;
      if (n > 1) { at[active] = (at[active] + 1) % n; show(active, at[active]); }
    } else {
      // move on to the next category, showing the next photo in its pool each time round
      setRoll(active, false);
      active = (active + 1) % links.length;
      at[active] = (at[active] + 1) % Math.max(1, pools[active].length);
      show(active, at[active]);
    }
    startBar();
  };
  const enter = (i) => {
    hovering = i;
    if (i !== active) { const was = active; active = i; setRoll(was, false); at[i] = Math.max(0, at[i]); show(i, at[i]); }
    startBar();
  };
  const leave = () => {
    hovering = -1;
    startBar();
  };
  links.forEach((a, i) => {
    a.addEventListener('mouseenter', () => enter(i));
    a.addEventListener('focus', () => enter(i));
  });
  cats.addEventListener('mouseleave', leave);
  cats.addEventListener('focusout', (e) => { if (!cats.contains(e.relatedTarget)) leave(); });
  // pause while the hero is off screen, the tab is hidden or the menu is open
  const setPaused = (p) => { paused = p; if (timer) (p ? timer.pause() : timer.resume()); };
  const io = new IntersectionObserver(([e]) => setPaused(!e.isIntersecting || document.hidden), { threshold: 0.2 });
  io.observe(hero);
  document.addEventListener('visibilitychange', () => setPaused(document.hidden));
  document.querySelectorAll('dialog').forEach((d) => new MutationObserver(() => setPaused(d.open || document.hidden)).observe(d, { attributes: true, attributeFilter: ['open'] }));
  if (!reduced) startBar();

  // --- entrance ---
  if (!reduced) {
    gsap.from(hero.querySelectorAll('.cat-in'), {
      y: t.motion.enterY, opacity: 0, duration: t.dur.enter, ease: 'out',
      stagger: t.motion.enterStagger, clearProps: 'transform,opacity',
    });
    gsap.from(hero.querySelector('.hero-foot'), { opacity: 0, duration: t.dur.enter, ease: 'soft', delay: 0.4, clearProps: 'opacity' });
  }
}
