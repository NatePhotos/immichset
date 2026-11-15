import { esc, footerHtml, telHref, instagramInfo } from '../html.js';

export const FIELDS = [
  { id: 'name', label: 'Name', type: 'text', required: true, autocomplete: 'name' },
  { id: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'email' },
  { id: 'phone', label: 'Phone', type: 'tel', required: false, autocomplete: 'tel' },
  { id: 'date', label: 'Preferred date', type: 'date', required: true },
  { id: 'looking', label: 'What kind of photography are you looking for?', type: 'textarea', rows: 3, required: true, missing: 'Tell me what kind of photography you are looking for.', placeholder: 'A family portrait session, an event, a newborn shoot…' },
  { id: 'location', label: 'Location', type: 'text', required: true, autocomplete: 'off' },
  { id: 'heard', label: 'How did you hear about me', type: 'text', required: false, autocomplete: 'off' },
  { id: 'message', label: 'Message', type: 'textarea', required: true },
];

/** The form fields to show, with any labels, placeholders and required flags from site.inquire.fields applied. */
export function fieldsFor(inq) {
  const cfg = (inq && inq.fields) || {};
  const locked = new Set(['name', 'email', 'message']); // always shown and required
  return FIELDS.map((f) => {
    const o = cfg[f.id] || {};
    const label = typeof o.label === 'string' && o.label.trim() ? o.label.trim() : f.label;
    return {
      ...f,
      label,
      placeholder: typeof o.placeholder === 'string' ? o.placeholder : f.placeholder,
      required: locked.has(f.id) ? true : typeof o.required === 'boolean' ? o.required : f.required,
      show: locked.has(f.id) ? true : o.show !== false,
      missing: label === f.label ? f.missing : undefined,
    };
  }).filter((f) => f.show);
}

const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

/** Returns { fieldId: message } for anything missing or malformed. */
export function validateInquiry(f, fields = FIELDS) {
  const e = {};
  for (const fld of fields) {
    const v = String((f && f[fld.id]) || '').trim();
    if (fld.required && !v) e[fld.id] = fld.missing || `${fld.label} is required.`;
  }
  if (!e.email && f.email && !EMAIL.test(String(f.email).trim())) e.email = 'Enter an email address like name@example.com.';
  if (!e.date && f.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(f.date).trim())) e.date = 'Enter a date.';
  return e;
}

const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();

/** A mailto: link with the fields in the body. No backend: the visitor's own mail app sends it. */
export function buildMailto(to, f, siteName = '', fields = FIELDS) {
  const subject = `Inquiry${siteName ? ` for ${oneLine(siteName)}` : ''} from ${oneLine(f.name)}`;
  const lines = fields.map((fld) => `${fld.label}: ${String(f[fld.id] || '').trim() || '-'}`);
  const body = lines.slice(0, -1).join('\n') + `\n\n${String(f.message || '').trim()}`;
  return `mailto:${encodeURIComponent(oneLine(to)).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** The contact details to show under the form: email, phone and Instagram, whichever are filled in. */
export function contactItems(c) {
  const k = (c && c.contact) || {};
  const items = [];
  const email = String(k.email ?? '').trim();
  if (EMAIL.test(email)) items.push({ label: 'Email', text: email, href: `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}` });
  const tel = telHref(k.phone);
  if (tel) items.push({ label: 'Phone', text: String(k.phone).trim(), href: tel });
  const ig = instagramInfo(k.instagram);
  if (ig) items.push({ label: 'Instagram', text: ig.text, href: ig.href, external: true });
  return items;
}

function contactBlock(c) {
  const cfg = (c.inquire && c.inquire.contact) || {};
  const items = cfg.show === false ? [] : contactItems(c);
  if (!items.length) return '';
  const heading = cfg.heading === undefined ? 'Get in touch' : String(cfg.heading);
  return `<div class="inq-contact">${heading ? `<h2 class="label inq-contact-title">${esc(heading)}</h2>` : ''}<ul class="inq-contact-list">${items.map((i) => `<li><span class="label">${esc(i.label)}</span><a class="u" href="${esc(i.href)}"${i.external ? ' target="_blank" rel="noopener"' : ''}>${esc(i.text)}</a></li>`).join('')}</ul></div>`;
}

/** The thank-you line when the form sends the message itself (no mail app involved). */
export const SENT_THANKS = 'Your message has been sent. I’ll reply as soon as I can.';

export function render(c) {
  const q = c.inquire;
  const fields = fieldsFor(q);
  const field = (f) => {
    const mark = f.required ? '<span class="req" aria-hidden="true"> *</span><span class="vh"> (required)</span>' : '<span class="opt"> (optional)</span>';
    const common = `id="f-${f.id}" name="${f.id}"${f.required ? ' required aria-required="true"' : ''} aria-describedby="e-${f.id}"`;
    const ctl =
      f.type === 'textarea'
          ? `<textarea ${common} rows="${f.rows || 5}"${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''}></textarea>`
          : `<input ${common} type="${f.type}"${f.autocomplete ? ` autocomplete="${f.autocomplete}"` : ''}${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''}>`;
    return `<div class="field field-${f.id}"><label for="f-${f.id}">${esc(f.label)}${mark}</label>${ctl}<p class="err" id="e-${f.id}" aria-live="polite"></p></div>`;
  };
  return `<main class="inquire"><section class="inq" data-tone="light">
  <h1 class="inq-title">${esc(q.title)}</h1>
  <p class="inq-intro">${esc(q.intro)}</p>
  <form class="inq-form" novalidate data-to="${esc(c.contact.email)}" data-site="${esc(c.name)}"${q.endpoint ? ` data-endpoint="${esc(q.endpoint)}"` : ''} data-fields="${esc(JSON.stringify(fields.map((f) => ({ id: f.id, label: f.label, required: f.required, missing: f.missing }))))}">
    <p class="inq-note label">Fields marked * are required</p>
    ${fields.map(field).join('')}
    ${q.endpoint ? '<div class="inq-hp" aria-hidden="true"><label for="f-website">Website</label><input id="f-website" name="website" type="text" tabindex="-1" autocomplete="off"></div>' : ''}
    <p class="inq-status" role="status" aria-live="polite"></p>
    <button class="pill pill-rose" type="submit">${esc(q.submit)}</button>
  </form>
  <div class="inq-thanks" hidden tabindex="-1" role="status"><h2 class="inq-thanks-title">Thank you</h2><p>${esc(q.endpoint ? q.thanksSent || SENT_THANKS : q.thanks)}</p><p class="label"><a class="u" href="mailto:${esc(c.contact.email)}">${esc(c.contact.email)}</a></p></div>
  ${contactBlock(c)}
</section>${footerHtml(c)}</main>`;
}

export function mount(root) {
  const form = root.querySelector('.inq-form');
  if (!form) return;
  const status = form.querySelector('.inq-status');
  const thanks = root.querySelector('.inq-thanks');
  let shown = FIELDS;
  try { shown = JSON.parse(form.dataset.fields).map((f) => ({ ...FIELDS.find((x) => x.id === f.id), ...f })); } catch { /* use all */ }
  const read = () => Object.fromEntries(shown.map((f) => [f.id, form.elements[f.id].value]));
  const show = (errors) => {
    let first = null;
    for (const f of shown) {
      const el = form.elements[f.id];
      const msg = errors[f.id] || '';
      root.querySelector(`#e-${f.id}`).textContent = msg;
      if (msg) { el.setAttribute('aria-invalid', 'true'); first = first || el; } else el.removeAttribute('aria-invalid');
    }
    return first;
  };
  form.addEventListener('input', (e) => {
    const id = e.target.name;
    if (id && e.target.getAttribute('aria-invalid')) {
      const errs = validateInquiry(read(), shown);
      root.querySelector(`#e-${id}`).textContent = errs[id] || '';
      if (!errs[id]) e.target.removeAttribute('aria-invalid');
    }
  });
  const done = () => { status.textContent = ''; form.hidden = true; thanks.hidden = false; thanks.focus(); };
  // When sending fails, say why and offer the visitor's own mail app with everything filled in.
  const failed = (msg, values) => {
    status.textContent = `${msg} `;
    const a = document.createElement('a');
    a.className = 'u';
    a.href = buildMailto(form.dataset.to, values, form.dataset.site, shown);
    a.textContent = 'Send it by email instead';
    status.append(a);
  };
  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    const values = read();
    const errors = validateInquiry(values, shown);
    const first = show(errors);
    if (first) {
      const n = Object.keys(errors).length;
      status.textContent = `Please fix ${n} ${n === 1 ? 'field' : 'fields'} before sending.`;
      first.focus();
      return;
    }
    const endpoint = form.dataset.endpoint;
    if (!endpoint) {
      // no server to send through (the local test site): hand it to the visitor's mail app
      done();
      location.href = buildMailto(form.dataset.to, values, form.dataset.site, shown);
      return;
    }
    const btn = form.querySelector('button[type="submit"]');
    const label = btn.textContent;
    sending = true;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    status.textContent = '';
    try {
      const body = { ...values, website: form.elements.website ? form.elements.website.value : '', site: form.dataset.site, labels: Object.fromEntries(shown.map((f) => [f.id, f.label])) };
      const r = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return done();
      failed(j.error || 'Your message could not be sent.', values);
      const bad = j.field && form.elements[j.field];
      if (bad) { bad.setAttribute('aria-invalid', 'true'); bad.focus(); }
    } catch {
      failed('Your message could not be sent. Check your connection and try again.', values);
    } finally {
      sending = false;
      btn.disabled = false;
      btn.textContent = label;
    }
  });
}
