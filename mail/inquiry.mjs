/* Inquiries from the public website's form: checking what a visitor sent and turning it into one email for
   the owner. No network and no clock, so both parts can be tested without sending anything. The server
   adds the rate limit, the origin check and the actual send. */

/* The fields the form may send, in the order they are listed in the email. Anything else is ignored. */
export const INQUIRY_FIELDS = [
  { id: 'name', label: 'Name', max: 120, required: true },
  { id: 'email', label: 'Email', max: 200, required: true },
  { id: 'phone', label: 'Phone', max: 40 },
  { id: 'date', label: 'Preferred date', max: 40 },
  { id: 'looking', label: 'Photography wanted', max: 2000 },
  { id: 'location', label: 'Location', max: 200 },
  { id: 'heard', label: 'How they heard about you', max: 300 },
  { id: 'message', label: 'Message', max: 5000, required: true },
];

export const EMAIL_RE = /^[^\s@<>"'`,;]+@[^\s@<>"'`,;]+\.[^\s@<>"'`,;]+$/;
const oneLine = s => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Checks a submitted form. Returns { ok: true, values, labels, site } or { ok: false, error, field }.
 * A filled-in honeypot field ("website", hidden from people) returns { ok: true, spam: true } so a bot
 * sees success and nothing is sent. Labels may be renamed on the site, so they come from the form,
 * limited to known fields and plain short text.
 */
export function cleanInquiry(body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  if (String(b.website ?? '').trim()) return { ok: true, spam: true };
  const values = {};
  const labels = {};
  const given = b.labels && typeof b.labels === 'object' ? b.labels : {};
  for (const f of INQUIRY_FIELDS) {
    const raw = b[f.id];
    if (raw !== undefined && raw !== null && typeof raw !== 'string') return { ok: false, error: 'Please use plain text in every field.', field: f.id };
    const multi = f.id === 'message' || f.id === 'looking';
    const v = multi ? String(raw ?? '').replace(/\r\n?/g, '\n').trim() : oneLine(raw);
    if (v.length > f.max) return { ok: false, error: `${f.label} is too long.`, field: f.id };
    if (f.required && !v) return { ok: false, error: `${f.label} is required.`, field: f.id };
    if (v) values[f.id] = v;
    const l = oneLine(given[f.id]).slice(0, 80);
    labels[f.id] = l || f.label;
  }
  if (!EMAIL_RE.test(values.email)) return { ok: false, error: 'Please enter an email address like name@example.com.', field: 'email' };
  return { ok: true, values, labels, site: oneLine(b.site).slice(0, 80) };
}

/** The owner's email: a short subject, a plain-text body and the same as simple HTML. Reply goes to the visitor. */
export function renderInquiry({ values, labels, site }) {
  const who = values.name;
  const subject = oneLine(`New inquiry from ${who}${site ? ` · ${site}` : ''}`).slice(0, 180);
  const rows = INQUIRY_FIELDS.filter(f => f.id !== 'message' && values[f.id]).map(f => [labels[f.id] || f.label, values[f.id]]);
  const text = [
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    values.message,
    '',
    '—',
    'Sent from the inquiry form. Reply to this email to answer them directly.',
  ].join('\n');
  const html = `<div style="font:15px/1.6 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1813;max-width:560px">
<p style="margin:0 0 16px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#7a6f63">New inquiry${site ? ` · ${esc(site)}` : ''}</p>
<table style="border-collapse:collapse;margin:0 0 18px">${rows.map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#7a6f63;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:3px 0">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>
<p style="margin:0 0 18px;white-space:pre-wrap">${esc(values.message)}</p>
<p style="margin:0;font-size:13px;color:#7a6f63">Reply to this email to answer ${esc(who)} directly.</p>
</div>`;
  return { subject, text, html, replyTo: values.email };
}
