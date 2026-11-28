import{c as e,i as t,p as n,t as r}from"./html-BZ_NjGQI.js";function i(i,a){let o=i.home.intro;if(!o||o.show===!1)return``;let s=o.photos.map(n=>{let r=e(i,n.category,n.index);return r?`<figure class="intro-ph">${t(r,{alt:``,small:!0})}</figure>`:``}).join(``);return`<section class="intro" data-tone="light">
  <div class="intro-text">
    <p class="label intro-eyebrow">${r(o.eyebrow)}</p>
    <p class="intro-lead">${r(o.text)}</p>
    ${o.link?`<a class="label u" href="${n(o.link.href)}">${r(o.link.label)}</a>`:``}
  </div>
  <div class="intro-row">${s}</div>
</section>`}function a(e,t){let n=e.querySelector(`.intro`);if(!n||t.reduced)return;let{gsap:r,tokens:i}=t;r.from(n.querySelectorAll(`.intro-text > *, .intro-ph`),{y:i.motion.enterY,opacity:0,duration:i.dur.enter,ease:`out`,stagger:i.motion.enterStagger,clearProps:`transform,opacity`,scrollTrigger:{trigger:n,start:`top 75%`,once:!0}})}export{a as mount,i as render};