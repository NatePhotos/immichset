import{c as e,i as t,o as n,p as r,r as i,s as a,t as o}from"./html-BZ_NjGQI.js";import{r as s,t as c}from"./header-DzYADCbm.js";var l=`<span class="plus" aria-hidden="true"></span>`;function u(u,d){let f=u.menu,p=u.footer,m=u.categories.map((n,i)=>{let s={...n,label:n.menuLabel||n.label,href:n.menuHref||n.href},c=[1,2,3].map(t=>e(u,n.menuFrom||n.key,t)).filter(Boolean).map(e=>`<a class="thumb" href="${r(s.href)}" tabindex="-1" aria-hidden="true">${t(e,{small:!0})}</a>`).join(``),p=`<a class="row-link" href="${r(s.href)}"><span class="row-num label">${a(i+1)}</span><span class="row-label">${o(s.label)}</span></a>`;return d&&d.menu&&d.menu.rowPreviews?`<li class="menu-row" data-row>
      <div class="row-head">
        ${p}
        <button class="row-toggle" type="button" aria-expanded="false" aria-controls="panel-${o(s.key)}"><span class="vh">${o(s.label)}</span>${l}</button>
      </div>
      <div class="row-panel" id="panel-${o(s.key)}" inert>
        <div class="strip">
          <div class="thumbs">${c}</div>
          <a class="grid-link label" href="${r(s.href)}"><span aria-hidden="true">▦</span> ${o(f.gridLabel)}</a>
        </div>
      </div>
    </li>`:`<li class="menu-row"><div class="row-head">${p}</div></li>`}).join(``),h=u.categories.length,g=f.secondary.map((e,t)=>`<li class="sec-item"><a class="sec-link" href="${r(e.href)}"><span class="row-num label">${a(h+t+1)}</span><span class="sec-label">${o(e.label)}</span></a></li>`).join(``);return`<dialog class="menu" id="menu" aria-label="${o(u.header.menuLabel)}" data-tone="dark">
  <div class="menu-bar">
    <div class="hdr-left">
      <button class="menu-close" type="button"><span aria-hidden="true">✕</span> <span class="label">${o(f.closeLabel)}</span></button>
      <a class="menu-home" href="/" aria-label="${o(f.homeLabel)}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7M6 10v9.5h12V10"/></svg></a>
    </div>
    <div class="hdr-center">${c(u)}</div>
    <div class="hdr-right">${f.signIn&&f.signIn.label&&f.signIn.href?`<a class="label u hdr-link menu-signin" href="${r(f.signIn.href)}">${o(f.signIn.label)}</a>`:``}${s(u.header.cta)}</div>
  </div>
  <div class="menu-body">
    <ul class="menu-rows">${m}</ul>
    <ul class="menu-sec">${g}</ul>
    <div class="menu-foot label">
      <p>${o(f.footerLeft||p.left)}</p>
      <p class="foot-right">${i(u).map(n).join(`<span aria-hidden="true"> · </span>`)}</p>
    </div>
  </div>
</dialog>`}function d(e,t){let n=e.querySelector(`dialog.menu`),r=e.querySelector(`.menu-btn`);if(!n||!r||typeof n.showModal!=`function`)return;let{gsap:i,reduced:a,lenis:o,tokens:s}=t,c=e=>a?0:e,l=!1,u=()=>{n.open||(o&&o.stop(),n.showModal(),i.fromTo(n,{opacity:0},{opacity:1,duration:c(s.dur.menu),ease:`soft`,overwrite:!0}),a||i.fromTo(n.querySelectorAll(`.menu-row, .sec-item, .menu-foot`),{y:s.motion.menuY,opacity:0},{y:0,opacity:1,duration:s.dur.menu,ease:`in`,clearProps:`transform,opacity`,delay:.05,stagger:{each:s.motion.menuStep,ease:`none`}}),r.setAttribute(`aria-expanded`,`true`))},d=()=>{n.open&&!l&&(l=!0,i.to(n,{opacity:0,duration:c(s.dur.menuOut),ease:`in`,overwrite:!0,onComplete:()=>{n.close(),l=!1,o&&o.start(),r.setAttribute(`aria-expanded`,`false`),r.focus({preventScroll:!0}),n.querySelectorAll(`[data-row]`).forEach(e=>f(e,!1,!0))}}))},f=(e,t,n)=>{let r=e.querySelector(`.row-toggle`),a=e.querySelector(`.row-panel`);r.getAttribute(`aria-expanded`)!==String(t)&&(r.setAttribute(`aria-expanded`,String(t)),e.classList.toggle(`is-open`,t),a.inert=!t,i.to(a,{height:t?`auto`:0,duration:n?0:c(s.dur.row),ease:`soft`,overwrite:!0}))};n.querySelectorAll(`[data-row]`).forEach(e=>{i.set(e.querySelector(`.row-panel`),{height:0}),e.querySelector(`.row-toggle`).addEventListener(`click`,()=>{let t=e.querySelector(`.row-toggle`).getAttribute(`aria-expanded`)!==`true`;n.querySelectorAll(`[data-row]`).forEach(t=>t!==e&&f(t,!1)),f(e,t)})}),r.addEventListener(`click`,u),n.querySelector(`.menu-close`).addEventListener(`click`,d),n.addEventListener(`cancel`,e=>{e.preventDefault(),d()}),n.addEventListener(`click`,e=>{let t=e.target.closest(`a`);t&&new URL(t.href,location.href).pathname===location.pathname&&d()})}export{d as mount,u as render};