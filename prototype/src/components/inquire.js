import { esc, footerHtml } from '../html.js';

export const FIELDS = [
  { id: 'name', label: 'Name', type: 'text', required: true, autocomplete: 'name' },
  { id: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'email' },
  { id: 'phone', label: 'Phone', type: 'tel', required: false, autocomplete: 'tel' },
  { id: 'type', label: 'Session type', type: 'select', required: true },
  { id: 'date', label: 'Preferred date', type: 'date', required: true },
  { id: 'location', label: 'Location', type: 'text', required: true, autocomplete: 'off' },
  { id: 'heard', label: 'How did you hear about me', type: 'text', required: false, autocomplete: 'off' },
  { id: 'message', label: 'Message', type: 'textarea', required: true },
];

const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

/** Returns { fieldId: message } for anything missing or malformed. */
export function validateInquiry(f) {
  const e = {};
  for (const fld of FIELDS) {
    const v = String((f && f[fld.id]) || '').trim();
    if (fld.required && !v) e[fld.id] = `${fld.label} is required.`;
  }
  if (!e.email && f.email && !EMAIL.test(String(f.email).trim())) e.email = 'Enter an email address like name@example.com.';
  if (!e.date && f.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(f.date).trim())) e.date = 'Enter a date.';
  return e;
}

const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();

/** A mailto: link with the fields in the body. No backend: the visitor's own mail app sends it. */
export function buildMailto(to, f, siteName = '') {
  const subject = `Inquiry${siteName ? ` for ${oneLine(siteName)}` : ''} from ${oneLine(f.name)}`;
  const lines = FIELDS.map((fld) => `${fld.label}: ${String(f[fld.id] || '').trim() || '-'}`);
  const body = lines.slice(0, -1).join('\n') + `\n\n${String(f.message || '').trim()}`;
  return `mailto:${encodeURIComponent(oneLine(to)).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function render(c) {
  const q = c.inquire;
  const types = c.categories.map((k) => `<option value="${esc(k.label)}">${esc(k.label)}</option>`).join('') + '<option value="Something else">Something else</option>';
  const field = (f) => {
    const mark = f.required ? '<span class="req" aria-hidden="true"> *</span><span class="vh"> (required)</span>' : '<span class="opt"> (optional)</span>';
    const common = `id="f-${f.id}" name="${f.id}"${f.required ? ' required aria-required="true"' : ''} aria-describedby="e-${f.id}"`;
    const ctl =
      f.type === 'select'
        ? `<select ${common}><option value="">Choose…</option>${types}</select>`
        : f.type === 'textarea'
          ? `<textarea ${common} rows="5"></textarea>`
          : `<input ${common} type="${f.type}"${f.autocomplete ? ` autocomplete="${f.autocomplete}"` : ''}>`;
    return `<div class="field field-${f.id}"><label for="f-${f.id}">${esc(f.label)}${mark}</label>${ctl}<p class="err" id="e-${f.id}" aria-live="polite"></p></div>`;
  };
  return `<main class="inquire"><section class="inq" data-tone="light">
  <h1 class="inq-title">${esc(q.title)}</h1>
  <p class="inq-intro">${esc(q.intro)}</p>
  <form class="inq-form" novalidate data-to="${esc(c.contact.email)}" data-site="${esc(c.name)}">
    <p class="inq-note label">Fields marked * are required</p>
    ${FIELDS.map(field).join('')}
    <p class="inq-status" role="status" aria-live="polite"></p>
    <button class="pill pill-rose" type="submit">${esc(q.submit)}</button>
  </form>
  <div class="inq-thanks" hidden tabindex="-1" role="status"><h2 class="inq-thanks-title">Thank you</h2><p>${esc(q.thanks)}</p><p class="label"><a class="u" href="mailto:${esc(c.contact.email)}">${esc(c.contact.email)}</a></p></div>
</section>${footerHtml(c)}</main>`;
}

export function mount(root) {
  const form = root.querySelector('.inq-form');
  if (!form) return;
  const status = form.querySelector('.inq-status');
  const thanks = root.querySelector('.inq-thanks');
  const read = () => Object.fromEntries(FIELDS.map((f) => [f.id, form.elements[f.id].value]));
  const show = (errors) => {
    let first = null;
    for (const f of FIELDS) {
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
      const errs = validateInquiry(read());
      root.querySelector(`#e-${id}`).textContent = errs[id] || '';
      if (!errs[id]) e.target.removeAttribute('aria-invalid');
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const values = read();
    const errors = validateInquiry(values);
    const first = show(errors);
    if (first) {
      const n = Object.keys(errors).length;
      status.textContent = `Please fix ${n} ${n === 1 ? 'field' : 'fields'} before sending.`;
      first.focus();
      return;
    }
    status.textContent = '';
    form.hidden = true;
    thanks.hidden = false;
    thanks.focus();
    location.href = buildMailto(form.dataset.to, values, form.dataset.site);
  });
}
