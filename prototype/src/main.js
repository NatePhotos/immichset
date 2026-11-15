import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { tokens, cssVars, bezier } from './tokens.js';
import { cubicBezier } from './bezier.js';
import { resolveReduced } from './motion.js';

gsap.registerPlugin(ScrollTrigger);
// iPhone toolbars grow and shrink while scrolling; do not re-layout pinned sections for that.
ScrollTrigger.config({ ignoreMobileResize: true });
// The three house easings, from the same cubic-bezier strings the CSS uses.
for (const k of ['out', 'soft', 'in']) gsap.registerEase(k, cubicBezier(...bezier(tokens.ease[k]).split(',').map(Number)));

// Same variables the build injected; rewriting them keeps CSS and GSAP on one source of truth.
const tag = document.getElementById('tokens');
if (tag) tag.textContent = cssVars(tokens);

const reduced = resolveReduced(location.search, matchMedia('(prefers-reduced-motion: reduce)').matches);
const touch = matchMedia('(hover: none)').matches;
document.documentElement.classList.toggle('reduced', reduced);

let lenis = null;
if (!reduced && !touch && tokens.motion.smooth !== false) {
  lenis = new Lenis({ autoRaf: false, lerp: tokens.lenis.lerp });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

const ctx = { gsap, ScrollTrigger, lenis, reduced, touch, tokens };
// Each page only loads the code it needs.
const has = (sel) => document.querySelector(sel);
const load = [['header', () => import('./components/header.js')], ['menu', () => import('./components/menu.js')]];
if (has('.hero')) load.push(['hero', () => import('./components/hero.js')], ['intro', () => import('./components/intro.js')]);
if (has('.story')) load.push(['story', () => import('./components/story.js')], ['nav', () => import('./components/chapters-nav.js')]);
if (has('dialog.lb')) load.push(['lightbox', () => import('./components/lightbox.js')]);
// Mount order matters: header (tone triggers), the page, the chapter nav, then the menu.
if (has('.inquire')) load.push(['inquire', () => import('./components/inquire.js')]);
const order = ['header', 'hero', 'intro', 'story', 'nav', 'lightbox', 'inquire', 'menu'];
load.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
Promise.all(load.map(([, f]) => f())).then((mods) => mods.forEach((m) => m.mount(document, ctx)));

if (import.meta.hot) import.meta.hot.on('content-changed', () => location.reload());
