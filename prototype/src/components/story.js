import { footerHtml, esc, url, pad2, pick, img, shown, photoHero } from '../html.js';
import { monotone } from '../interp.js';
import { planRun, rowGeometry } from '../run.js';
import { PHONE_STYLES } from '../phone.js';

// data-lg is the full-size file, for the zoom grid's last frames and the lightbox.
const fig = (p, o) => (p ? img(p, o).replace('<img', `<img data-lg="${esc(p.src)}"`) : '');

function hero(c, ch, page, first) {
  const title = `<div class="hero2-inner"><h1 class="story-title">${esc(ch.title || page.title)}</h1>${ch.label ? `<p class="label story-label">${esc(ch.label)}</p>` : ''}</div>`;
  if (ch.style === 'props') {
    const props = pick(c, ch.props).slice(0, 5);
    const t = c.__tokens.props;
    const items = props
      .map(
        (p, i) =>
          `<figure class="prop" style="--x:${Number(t[i].x)};--y:${Number(t[i].y)};--w:${Number(t[i].w)}" data-depth="${Number(t[i].d)}">${fig(p, { lazy: false, small: true, priority: first && i === 0 })}</figure>`,
      )
      .join('');
    return `<div class="props" aria-hidden="true">${items}</div>${title}`;
  }
  if (ch.style === 'plain') return title; // no photo: the title on the page colour
  // Simple: a normal page heading, the same as the Inquire page, with the content right under it.
  if (ch.style === 'simple') return `<div class="page-head"><h1 class="inq-title">${esc(ch.title || page.title)}</h1>${ch.label ? `<p class="inq-intro">${esc(ch.label)}</p>` : ''}</div>`;
  const [bg] = pick(c, ch.photo || ch.props);
  return `<div class="hero-photo" aria-hidden="true">${fig(bg, { lazy: false, priority: first })}</div><div class="hero-photo-shade" aria-hidden="true"></div>${title}`;
}

const AR_L = ['1.5', '0.8', '1.5', '1.5'];
const AR_R = ['1.5', '1.5', '0.8', '1.5'];

/**
 * Grid places (0-3 left, 4-7 middle, 8-11 right, top to bottom) that never come on screen on a computer: the top
 * tile of each side column and the bottom tile of the middle one. Phones only glimpse them at the edges. They are
 * filled automatically, can't be arranged in settings and are left out of the lightbox.
 */
export const ZG_OFFSTAGE = [0, 7, 8];

function zgrid(c, ch, page, first) {
  const ph = pick(c, { ...ch.photos, count: 12 });
  const tile = (p, ar, k) => {
    if (!p) return '';
    const im = fig(p, { lazy: !first, small: true });
    return `<li class="zg-tile"${ZG_OFFSTAGE.includes(k) ? ' data-offstage' : ''} style="--ar:${ar}"><figure class="zg-in">${im}</figure></li>`;
  };
  const over = `<div class="zg-over">
        ${ch.label ? `<p class="zg-label label">${esc(ch.label)}</p>` : ''}
        <div class="zg-text">${ch.text ? `<p class="story-italic">${String(ch.text).split(/\s+/).map((w) => `<span class="w">${esc(w)}</span>`).join(' ')}</p>` : ''}<span class="zg-line" aria-hidden="true"></span>${ch.cue ? `<p class="label cue" aria-hidden="true">${esc(ch.cue)}</p>` : ''}</div>
      </div>`;
  const left = ph.slice(0, 4).map((p, i) => tile(p, AR_L[i], i)).join('');
  // The paragraph sits between the 2nd and 3rd middle tiles (the gap the tiles part to at the end).
  const mid = `${tile(ph[4], '1.5', 4)}${tile(ph[5], '1.5', 5)}<li class="zg-gap">${over}</li>${tile(ph[6], '1.5', 6)}${tile(ph[7], '1.5', 7)}`;
  const right = ph.slice(8, 12).map((p, i) => tile(p, AR_R[i], 8 + i)).join('');
  return `<div class="zg-stage"><h2 class="vh">${esc(ch.name)}</h2>
    <div class="zg-grid"><div class="zg-inner">
      <ul class="zg-col zg-l">${left}</ul><ul class="zg-col zg-m">${mid}</ul><ul class="zg-col zg-r">${right}</ul>
    </div></div></div>`;
}

function row(c, layout, items, first, phone) {
  const g = rowGeometry(layout, c.__tokens ? c.__tokens.runs.layouts : undefined);
  const frames = g.frames
    .map((f, i) => {
      const p = items[i];
      if (!p) return '';
      // Wide and landscape frames use the large copy; the rest use the 720px copy.
      const big = f.px >= 900;
      const im = big ? fig(p, { lazy: !first }) : fig(p, { lazy: !first, small: true, srcset: '(min-width: 1500px) 100vw, 360px' });
      return `<figure class="frame" style="--l:${f.l.toFixed(3)};--t:${f.t.toFixed(3)};--fw:${f.w.toFixed(3)};--ar:${f.ar.toFixed(4)}"><div class="frame-in">${im}</div></figure>`;
    })
    .join('');
  // Phone arrangement: the row's own choice, else the layout's setting (runs.phone); 'auto' adds nothing.
  const ph = phone || (c.__tokens && c.__tokens.runs.phone && c.__tokens.runs.phone[layout]) || 'auto';
  const n = items.filter(Boolean).length;
  const attr = ph !== 'auto' && PHONE_STYLES[ph] ? ` data-phone="${esc(ph)}"` : '';
  return `<div class="row row-${esc(layout)}"${attr} style="--ra:${g.aspect.toFixed(4)};--n:${n};--rest:${Math.max(1, n - 1)}">${frames}</div>`;
}

/** "Chapter 02": this chapter's place among the page's shown chapters (story.chapterNumbers turns it off). */
function chapterNumber(c, page, index) {
  const S = (c.__tokens && c.__tokens.story) || {};
  if (S.chapterNumbers === false || !page) return '';
  const n = page.chapters.slice(0, index + 1).filter((x, i) => x.type === 'chapter' && shown(page.chapters, i)).length;
  return `<p class="label chapter-num" aria-hidden="true">${esc(S.chapterWord ?? 'Chapter')} ${pad2(n)}</p>`;
}

function chapter(c, ch, page, first, index) {
  const pool = pick(c, ch.photos);
  const all = (c.photos && ch.photos && c.photos[ch.photos.from]) || [];
  const rows = planRun(pool, { rows: ch.rows, offset: index, layouts: ch.layout, hand: ch.plan, all }, c.__tokens ? c.__tokens.runs : undefined);
  // Photos only: no title or text on the page (the heading stays for screen readers).
  const intro = page && page.photosOnly
    ? `<h2 class="vh">${esc(ch.name)}</h2>`
    : `<div class="chapter-intro">${chapterNumber(c, page, index)}<h2 class="chapter-title">${esc(ch.name)}</h2><span class="chapter-rule" aria-hidden="true"></span>${ch.text ? `<p class="chapter-text">${esc(ch.text)}</p>` : ''}</div>`;
  return `${intro}
  <div class="run">${rows.map((r) => row(c, r.layout, r.items, false, r.phone)).join('')}</div>`;
}

function wide(c, ch) {
  const [p] = pick(c, ch.photo);
  return p ? `<h2 class="vh">${esc(ch.name)}</h2><div class="run">${row(c, 'wide', [p], false)}</div>` : '';
}

function zoom(c, ch) {
  const [feature] = pick(c, ch.photo);
  const around = pick(c, ch.around);
  const cells = [...around.slice(0, 4), null, ...around.slice(4, 8)]
    .map((p) => (p ? `<li class="ztile">${fig(p, { small: true })}</li>` : '<li class="zslot"></li>'))
    .join('');
  return `<div class="zoom-stage">
    <h2 class="vh">${esc(ch.name)}</h2>
    <ul class="zoom-grid" aria-hidden="true">${cells}</ul>
    <figure class="zoom-feature">${fig(feature, { alt: ch.caption || '', srcset: '100vw' })}</figure>
    ${ch.caption ? `<p class="zoom-cap label">${esc(ch.caption)}</p>` : ''}
  </div>`;
}

function pair(c, ch) {
  const figs = (ch.items || [])
    .slice(0, 2)
    .map((it, i) => {
      const [p] = pick(c, it.photo);
      return `<figure class="pair-${i ? 'b' : 'a'}"><div class="pair-img">${fig(p, { alt: it.caption || '', srcset: '(max-width: 760px) 100vw, 50vw' })}</div>${it.caption ? `<figcaption class="label">${esc(it.caption)}</figcaption>` : ''}</figure>`;
    })
    .join('');
  return `<h2 class="vh">${esc(ch.name)}</h2><div class="pair">${figs}</div>`;
}

function bio(c, ch) {
  const [p] = pick(c, ch.photo);
  const paras = (ch.paragraphs || []).map((t) => `<p class="bio-p">${esc(t)}</p>`).join('');
  return `<div class="bio">
    <figure class="bio-photo">${p ? fig(p, { lazy: true, small: true, srcset: '(min-width: 1500px) 100vw, 360px' }) : ''}</figure>
    <div class="bio-text"><h2 class="label chapter-title">${esc(ch.name)}</h2>${paras}</div>
  </div>`;
}

function how(c, ch) {
  const items = (ch.items || []).map((it, i) => `<li><span class="row-num label">${pad2(i + 1)}</span><h3 class="label">${esc(it.title)}</h3><p>${esc(it.text)}</p></li>`).join('');
  return `<div class="how"><h2 class="label chapter-title">${esc(ch.name)}</h2><ol class="how-list">${items}</ol></div>`;
}

function end(c, ch, page) {
  const next = c.pages.find((p) => p.key === page.next) || c.categories.find((k) => k.key === page.next);
  const nextCat = c.categories.find((k) => k.key === page.next);
  const main = ch.cta
    ? `<a class="pill next-pill" href="${url(ch.cta.href)}">${esc(ch.cta.label)} →</a>`
    : next
      ? `<a class="pill next-pill" href="${url(nextCat ? nextCat.href : `/${page.next}/`)}">Next · ${esc(next.title || next.label)} →</a>`
      : '';
  return `<h2 class="vh">${esc(ch.name)}</h2>
  ${main}
  <p class="end-links label"><a class="wipe" href="#ch-${esc(page.chapters[0].id)}">Back to start</a>${ch.cta ? '' : `<a class="wipe" href="${url(c.header.cta.href)}">${esc(c.header.cta.label)}</a>`}</p>
  ${footerHtml(c)}`;
}

const BUILD = { hero, zgrid, wide, chapter, bio, how, zoom, pair, end };

export { shown };

export function render(c, t, { page }) {
  const cc = { ...c, __tokens: t };
  const body = page.chapters
    .map((ch, i) => {
      const build = BUILD[ch.type];
      if (!build || !shown(page.chapters, i)) return '';
      return `<div class="ch-wrap"><section class="ch ch-${esc(ch.type)}${photoHero(ch) ? ' is-photo' : ''}${ch.type === 'hero' && ch.style === 'simple' ? ' is-simple' : ''}" id="ch-${esc(ch.id)}" data-tone="${photoHero(ch) ? 'dark' : 'light'}" data-ch="${i}" data-nav="${ch.nav === false ? 0 : 1}" data-name="${esc(ch.name)}">${build(cc, ch, page, i === 0, i)}</section></div>`;
    })
    .join('');
  return `<main class="story${page.photosOnly ? ' photos-only' : ''}" data-page="${esc(page.key)}">${body}</main>`;
}

export function mount(root, ctx) {
  const story = root.querySelector('.story');
  if (!story) return;
  const { gsap, ScrollTrigger, reduced, tokens: t } = ctx;
  const S = t.story;
  const vh = (n) => () => (innerHeight * n) / 100;
  const vw = (n) => () => (innerWidth * n) / 100;
  document.documentElement.style.setProperty('--vr', (innerWidth / innerHeight).toFixed(3));

  const mm = gsap.matchMedia();
  const setup = (phone) => () => {
    const cleanups = [];
    const q = (sel) => [...story.querySelectorAll(sel)];

    // ---- hero ----
    q('.ch-hero:not(.is-simple)').forEach((sec) => {
      const inner = sec.querySelector('.hero2-inner');
      gsap.from(sec.querySelector('.story-title'), { opacity: S.heroFaint, duration: S.heroFade, ease: 'out', clearProps: 'opacity' });
      if (sec.classList.contains('is-photo')) return; // the photo hero simply scrolls away
      gsap.to(inner, { yPercent: -20, opacity: 0, ease: 'none', scrollTrigger: { trigger: sec, start: 'top top', end: 'bottom top', scrub: 0.6 } });
      sec.querySelectorAll('.prop').forEach((p) => {
        const d = Number(p.dataset.depth) * (phone ? S.propDepthPhone : 1);
        gsap.to(p, { y: () => -innerHeight * (S.propDrift / 100) * d, ease: 'none', scrollTrigger: { trigger: sec, start: 'top top', end: 'bottom top', scrub: 0.6, invalidateOnRefresh: true } });
      });
    });

    // ---- zoom grid: every tile follows its own keyframes (measured on the reference), one scrubbed timeline ----
    q('.ch-zgrid').forEach((sec, n) => {
      const Z = t.zgrid;
      const stageEl = sec.querySelector('.zg-stage');
      const over = sec.querySelector('.zg-over');
      const gap = sec.querySelector('.zg-gap');
      const words = sec.querySelectorAll('.zg-text .w');
      const extras = sec.querySelectorAll('.zg-line, .zg-text .cue');
      sec.classList.add('is-stage');
      stageEl.appendChild(over); // label + paragraph live at the viewport centre, over the moving tiles
      cleanups.push(() => { gap.appendChild(over); sec.classList.remove('is-stage'); });
      const sf = monotone(Z.p, Z.s);
      const cols = [['.zg-l', 'L', Z.side], ['.zg-m', 'M', Z.mid], ['.zg-r', 'R', Z.side]];
      const tiles = [];
      cols.forEach(([sel, key, tops]) => {
        const xf = monotone(Z.p, Z.x[key]);
        [...sec.querySelectorAll(sel + ' .zg-tile')].forEach((el, row) => {
          tiles.push({ el, xf, yf: monotone(Z.p, tops[row]), side: key !== 'M' });
        });
      });
      const proxy = { p: 0 };
      // Scroll-to-progress pacing: the middle of the motion (tiles closing up and growing) gets
      // more scroll distance than the ends, so it never feels rushed.
      const pace = monotone(Z.pace[0], Z.pace[1]);
      // Measure once per refresh, not on every scroll tick.
      let iw = 0, ih = 0, H = 0, base = 0, wide = false, k = 0, lowest = 0;
      const top = (v) => (wide ? ih * 50 + (v - 50) * k : v * ih);
      const measure = () => {
        iw = innerWidth / 100;
        // Use the stage's own height (100svh), not innerHeight: on iPhone the toolbar
        // collapsing changes innerHeight but not the stage, which would pull the tiles
        // away from the centred label.
        H = stageEl.clientHeight || innerHeight;
        ih = H / 100;
        base = Z.tile * iw;
        // Tile sizes follow the width, but tops were measured in vh on a 16:10 screen. On wider
        // screens, scale the vertical layout from the viewport centre by the same width factor,
        // so the grid keeps its shape and the side tiles still start fully above the screen.
        // Phones use the same width-based layout, magnified about the screen centre so the
        // photos are a usable size on a narrow screen.
        wide = phone || innerWidth / H > 1.6;
        k = (innerWidth / 1440) * 9; // px per measured "vh" unit, in width terms
        lowest = Math.max(...tiles.filter((t) => t.side).map((t) => { const g = geo(0, t); return g.y + g.s; }));
      };
      const PM = phone ? Z['phone-zoom'] || 2 : 1;
      const geo = (p, { xf, yf }) => {
        let s = sf(p) * iw;
        let x = xf(p) * iw;
        let y = top(yf(p));
        if (PM !== 1) {
          const cx = innerWidth / 2 + (x + s / 2 - innerWidth / 2) * PM;
          const cy = H / 2 + (y + s / 2 - H / 2) * PM;
          s *= PM;
          x = cx - s / 2;
          y = cy - s / 2;
        }
        return { x, y, s };
      };
      const apply = () => {
        // Lift the side columns at the start so their lowest tile ends above the screen top,
        // then ease that extra lift away over the first fifth of the pin.
        const P = pace(proxy.p);
        const ramp = Math.min(1, P / 0.2);
        const lift = Math.max(0, lowest + 8) * (1 - ramp * ramp * (3 - 2 * ramp));
        tiles.forEach((t) => {
          const g = geo(P, t);
          gsap.set(t.el, { x: g.x, y: g.y - (t.side ? lift : 0), scale: g.s / base });
        });
      };
      const remeasure = () => { measure(); apply(); };
      measure();
      apply();
      const pin = phone ? Z['pin-phone'] : Z.pin;
      const tl = gsap.timeline({
        scrollTrigger: { id: `st-zgrid-${n}`, trigger: sec, start: 'top top', end: () => '+=' + Math.round((stageEl.clientHeight || innerHeight) * (pin / 100)), pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true },
      });
      tl.to(proxy, { p: 1, duration: 1, ease: 'none', onUpdate: apply }, 0);
      // The paragraph arrives word by word at the end, with the line and the cue after it.
      const at = Z['text-at'];
      // As the paragraph arrives, the label and the paragraph slide up together so the whole
      // block (label, paragraph, line, cue) ends up centred on the screen, like the reference.
      const labelEl = over.querySelector('.zg-label');
      const textEl = over.querySelector('.zg-text');
      const rise = () => -((textEl ? textEl.offsetHeight : 0) + 29) / 2;
      // The text is not scrubbed: once the scroll passes `at` it plays open on its own
      // (about 1.2s), and plays closed again if you scroll back above that point.
      // Start closed; a paused timeline does not always render its "from" state on its own.
      gsap.set(words, { opacity: 0, y: 14 });
      gsap.set(extras, { opacity: 0 });
      const textTl = gsap.timeline({ paused: true });
      textTl.fromTo([labelEl, textEl].filter(Boolean), { y: 0 }, { y: rise, duration: Z['text-open'], ease: 'power2.inOut', immediateRender: false }, 0);
      textTl.fromTo(words, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: Z['text-words'], stagger: { amount: Z['text-words'] }, ease: 'power1.out' }, 0.15);
      textTl.fromTo(extras, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'none' }, Z['text-open']);
      let open = false;
      tl.call(() => {}, [], at); // keeps the timeline length; the toggle below reads progress
      const toggle = () => {
        const want = pace(tl.scrollTrigger.progress) >= at;
        if (want === open) return;
        open = want;
        if (want) textTl.timeScale(1).play();
        else textTl.timeScale(Z['text-close']).reverse();
      };
      tl.eventCallback('onUpdate', toggle);
      cleanups.push(() => textTl.kill());

      // The label under the title carries on into the grid: it scrolls up with the hero until it
      // reaches the screen centre, then holds there and becomes the grid's centred label. A fixed
      // stand-in on <body> bridges the gap between the hero and the pinned grid.
      const heroLabel = n === 0 ? story.querySelector('.ch-hero .story-label') : null;
      if (heroLabel && labelEl) {
        const heroSec = heroLabel.closest('.ch');
        const relay = document.createElement('p');
        relay.className = 'label zg-relay';
        relay.setAttribute('aria-hidden', 'true');
        relay.textContent = labelEl.textContent;
        // Match the title label's type exactly so there is no jump at either hand-off.
        const hc = getComputedStyle(heroLabel);
        for (const el of [relay, labelEl]) Object.assign(el.style, { fontSize: hc.fontSize, letterSpacing: hc.letterSpacing, fontWeight: hc.fontWeight, fontFamily: hc.fontFamily });
        document.body.appendChild(relay);
        const show = (el, on) => gsap.set(el, { autoAlpha: on ? 1 : 0 });
        show(relay, false);
        show(labelEl, false);
        const relayST = ScrollTrigger.create({
          trigger: heroLabel,
          start: 'center center',
          endTrigger: sec,
          end: 'top top',
          onEnter: () => { show(relay, true); show(heroLabel, false); },
          onLeaveBack: () => { show(relay, false); show(heroLabel, true); },
          onLeave: () => { show(relay, false); show(labelEl, true); },
          onEnterBack: () => { show(relay, true); show(labelEl, false); },
        });
        // Light while it is still over the hero photo, page ink once the light page is under it.
        const toneST = ScrollTrigger.create({ trigger: heroSec, start: 'bottom center', onToggle: (s) => relay.classList.toggle('on-page', s.isActive) , end: () => '+=' + 1e6 });
        cleanups.push(() => { relayST.kill(); toneST.kill(); relay.remove(); gsap.set([heroLabel, labelEl], { clearProps: 'opacity,visibility' }); });
      }
      ScrollTrigger.addEventListener('refresh', remeasure);
      // Tiles that end up wider than ~700px switch to the large copy.
      const upgrade = () => {
        const final = (Z.s.at(-1) * innerWidth) / 100;
        sec.querySelectorAll('.zg-tile img[data-lg]').forEach((im) => {
          if (im.dataset.lg && final > 700 && im.getAttribute('src') !== im.dataset.lg) im.src = im.dataset.lg;
        });
      };
      upgrade();
      ScrollTrigger.addEventListener('refresh', upgrade);
      cleanups.push(() => { ScrollTrigger.removeEventListener('refresh', remeasure); ScrollTrigger.removeEventListener('refresh', upgrade); });
    });

    // ---- zoom to full ----
    q('.ch-zoom').forEach((sec, n) => {
      sec.classList.add('is-stage');
      cleanups.push(() => sec.classList.remove('is-stage'));
      const feature = sec.querySelector('.zoom-feature');
      const cap = sec.querySelector('.zoom-cap');
      const slot = sec.querySelector('.zslot');
      const others = [...sec.querySelectorAll('.ztile')];
      const pin = phone ? S.pinZoomPhone : S.pinZoom;
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: { id: `st-zoom-${n}`, trigger: sec, start: 'top top', end: () => '+=' + Math.round(innerHeight * (pin / 100)), pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true },
      });
      if (cap) tl.fromTo(cap, { opacity: 0 }, { opacity: 1, duration: 0.15 }, 0.85);
      if (phone) {
        tl.fromTo(feature, { opacity: 0, scale: 1.04 }, { opacity: 1, scale: 1, duration: 0.8, ease: 'power1.out' }, 0);
      } else {
        // The full-screen photo starts scaled down to the middle slot of the grid; only transform.
        const s0 = () => (slot ? slot.getBoundingClientRect().width / innerWidth : 0.2);
        tl.fromTo(feature, { scale: s0 }, { scale: 1, duration: 0.85, ease: 'power2.inOut' }, 0);
        tl.to(others, { opacity: 0, scale: 1.12, duration: 0.5 }, 0.05);
      }
      // Once the photo fills the screen (85% on), the header goes white over it, until the photo has scrolled away.
      const st = tl.scrollTrigger;
      const header = document.querySelector('.site-header');
      ScrollTrigger.create({
        start: () => st.start + (st.end - st.start) * 0.85,
        end: () => st.end + innerHeight - 90,
        invalidateOnRefresh: true,
        onToggle: (self) => { if (header) header.dataset.tone = self.isActive ? 'dark' : 'light'; },
      });
    });

    // ---- photo runs: frames fade in once; images drift inside their frames; wide photos fade up from .35 ----
    q('.ch-chapter, .ch-wide, .ch-bio').forEach((sec) => {
      const amp = t.runs.parallax * (phone ? t.runs['phone-factor'] : 1);
      sec.querySelectorAll('.frame, .bio-photo').forEach((fr) => {
        const isWide = fr.parentNode.classList.contains('row-wide');
        if (isWide) {
          gsap.fromTo(fr, { opacity: t.runs['wide-fade'] }, { opacity: 1, ease: 'none', scrollTrigger: { trigger: fr, start: 'top bottom', end: 'top 55%', scrub: true } });
          return;
        }
        gsap.from(fr, { opacity: 0, y: 24, duration: t.dur.enter, ease: 'out', clearProps: 'opacity,transform', scrollTrigger: { trigger: fr, start: 'top 90%', once: true } });
        const im = fr.querySelector('img');
        if (!im) return;
        gsap.fromTo(im, { y: () => -fr.offsetHeight * amp }, { y: () => fr.offsetHeight * amp, ease: 'none', scrollTrigger: { trigger: fr, start: 'top bottom', end: 'bottom top', scrub: 0.6, invalidateOnRefresh: true } });
      });
    });

    // ---- pairs ----
    q('.ch-pair').forEach((sec) => {
      sec.querySelectorAll('figure').forEach((f) => {
        gsap.from(f, { y: 40, opacity: 0, duration: t.dur.enter, ease: 'out', clearProps: 'transform,opacity', scrollTrigger: { trigger: f, start: 'top 85%', once: true } });
      });
      const amp = S.pairParallax * (phone ? 0.5 : 1);
      sec.querySelectorAll('.pair-img img').forEach((im) => {
        gsap.fromTo(im, { y: vh(-amp) }, { y: vh(amp), ease: 'none', scrollTrigger: { trigger: im.parentNode, start: 'top bottom', end: 'bottom top', scrub: 0.6, invalidateOnRefresh: true } });
      });
    });

    // ---- chapter headings rise in as they come into view ----
    q('.chapter-intro').forEach((el) => {
      gsap.from(el.children, { y: t.motion.enterY, opacity: 0, duration: t.dur.enter, ease: 'out', stagger: 0.08, clearProps: 'transform,opacity', scrollTrigger: { trigger: el, start: 'top 82%', once: true } });
    });

    return () => cleanups.forEach((f) => f());
  };

  if (!reduced) {
    mm.add('(min-width: 761px)', setup(false));
    mm.add('(max-width: 760px)', setup(true));
  }

  // Only the current chapter gets will-change.
  story.addEventListener('chapter', (e) => {
    story.querySelectorAll('.ch').forEach((s, i) => s.classList.toggle('is-active', i === e.detail));
  });

  // Fonts and images move layout; recompute pins afterwards.
  const refresh = () => ScrollTrigger.refresh();
  document.fonts && document.fonts.ready.then(refresh);
  addEventListener('load', refresh, { once: true });
}
