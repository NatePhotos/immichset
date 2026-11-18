/* A document as one self-contained page: the logo and fonts are inside it, so the printout and any saved copy
   need nothing else. Pure; every piece of user text is escaped and no HTML is accepted. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fmt, fmtPercent, totals, longDate } from './money.mjs';
import { cleanStyle } from './store.mjs';

const FONTS = fileURLToPath(new URL('./assets/fonts/', import.meta.url));
const font = (family, file, weight) => {
  try { return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(FONTS + file).toString('base64')}) format('woff2')}`; }
  catch { return ''; }
};
const FONT_CSS = font('Italiana', 'italiana-400.woff2', 400) + font('Hanken Grotesk', 'hanken-grotesk-variable.woff2', '100 900');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = s => esc(s).replace(/\n/g, '<br>');

const APERTURE = `<svg class="ap" viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="50" cy="50" r="48"/>`
  + [0, 60, 120, 180, 240, 300].map(a => `<path transform="rotate(${a} 50 50)" d="M50 2 L50 36 L84 22"/>`).join('') + `</svg>`;

const css = st => `
@page{size:letter;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#e9e9e4}
body{font-family:'Hanken Grotesk',Helvetica,Arial,sans-serif;color:${st.ink};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;width:8.5in;height:11in;margin:0 auto;background:${st.bg};padding:.55in .85in .6in;overflow:hidden}
.top{position:relative;height:${st.topHeight}in}
.ap{position:absolute;left:.95in;top:-.1in;width:1.95in;opacity:.07;stroke:${st.ink}}
.logo{position:absolute;left:${st.logoX}in;top:${st.logoY}in;width:${st.logoWidth}in;height:auto;mix-blend-mode:multiply}
.logo-text{position:absolute;left:0;top:.6in;font-family:'Italiana',serif;font-size:30px}
h1{position:absolute;right:0;top:.22in;margin:0;font-family:'Italiana',Georgia,serif;font-weight:400;font-size:${st.titleSize}px;letter-spacing:-.01em;line-height:1}
.meta{display:flex;justify-content:space-between;font-size:15px;margin-top:.1in}
.meta .l b{display:block;font-size:15px;letter-spacing:.01em;margin-bottom:6px}
.meta .r{text-align:right;line-height:1.7}
table{width:100%;border-collapse:collapse;margin-top:.7in;font-size:15px}
th{font-weight:700;text-align:left;padding:14px 14px;border-top:1px solid ${st.ink};border-bottom:1px solid ${st.ink}}
th.n,td.n{text-align:right;padding-right:30px}
td{padding:0 14px;height:.62in;border-bottom:1px solid ${st.ink};vertical-align:bottom;padding-bottom:6px}
.sum{width:2.8in;margin:.12in 0 0 auto;font-size:15px}
.sum div{display:flex;justify-content:space-between;padding:.14in 30px .14in 0}
.sum .s{font-weight:700;font-size:14px}.sum .s span:last-child{font-weight:400;font-size:15px}
.sum .t{border-top:1px solid ${st.ink};margin-top:.06in;padding-top:.2in;font-weight:700;font-size:22px}
.sum .t span:last-child{font-weight:400;font-size:15px;align-self:center}
.notes{font-size:26px;margin-top:.5in;min-height:.8in}
.foot{position:absolute;left:.85in;right:.85in;bottom:.7in;display:flex;justify-content:space-between;align-items:flex-end;font-size:15px;line-height:1.7}
.foot h4{margin:0 0 4px;font-size:16px;font-weight:700;text-transform:uppercase}
.foot .c{text-align:right}.foot .c .nm{font-family:'Italiana',serif;font-size:30px;line-height:1.2;margin-bottom:4px}
@media print{html,body{background:${st.bg}}.page{margin:0}.bar{display:none}}
.bar{position:fixed;top:12px;right:12px;font:14px/1 system-ui}.bar button{padding:10px 16px;font:inherit;border:0;border-radius:6px;background:#000;color:#fff;cursor:pointer}
`;

/* doc: { number, client, date, body:{items,taxBp,notes,payment,contact} } */
export function renderInvoice(doc, { logo = null, nonce = null } = {}) {
  const b = doc.body || {};
  const st = cleanStyle(b.style);
  const items = b.items || [];
  const t = totals(items, b.taxBp || 0);
  const rows = Math.max(st.rows, items.length);
  const body = Array.from({ length: rows }, (_, i) => items[i]
    ? `<tr><td>${esc(items[i].desc)}</td><td class="n">${fmt(items[i].cents)}</td></tr>` : '<tr><td></td><td class="n"></td></tr>').join('');
  const [name, ...rest] = String(b.contact || '').split('\n');
  const mark = logo && st.logoShow ? `<img class="logo" alt="" src="data:${logo.type};base64,${logo.data.toString('base64')}">` : '';
  const script = nonce ? `<div class="bar"><button onclick="print()">Print / Save as PDF</button></div><script nonce="${nonce}">addEventListener('load',()=>setTimeout(print,300))</script>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Invoice ${esc(doc.number)}${doc.client ? ' – ' + esc(doc.client) : ''}</title><style>${FONT_CSS}${css(st)}</style></head><body>
<div class="page"><div class="top">${logo && st.logoShow ? '' : (st.logoShow ? APERTURE : '')}${mark}<h1>${esc(st.title)}</h1></div>
<div class="meta"><div class="l"><b>INVOICE TO:</b>${esc(doc.client)}</div>
<div class="r">Invoice No.<br>${esc(doc.number)}<br>${esc(longDate(doc.date))}</div></div>
<table><thead><tr><th>Item</th><th class="n">Total</th></tr></thead><tbody>${body}</tbody></table>
<div class="sum"><div class="s"><span>Subtotal</span><span>${fmt(t.subtotal)}</span></div>
<div class="s"><span>Tax (${fmtPercent(b.taxBp || 0)})</span><span>${t.tax ? fmt(t.tax) : ''}</span></div>
<div class="t"><span>Total</span><span>${fmt(t.total)}</span></div></div>
<div class="notes">${br(b.notes)}</div>
<div class="foot"><div>${b.payment ? `<h4>Payment information</h4>${br(b.payment)}` : ''}</div>
<div class="c">${name ? `<div class="nm">${esc(name)}</div>` : ''}${br(rest.join('\n'))}</div></div></div>${script}</body></html>`;
}

export const renderDocument = (doc, opts) => renderInvoice(doc, opts);

/* the invoice as an email, laid out like the page: tables and inline styles, since mail apps ignore the page's CSS and have no
   Italiana, so the big words use a serif that every mail app has. The logo goes in as an inline attachment (cid:logo). */
export function renderInvoiceEmail(doc, { logo = false } = {}) {
  const b = doc.body || {}, items = b.items || [], t = totals(items, b.taxBp || 0), st = cleanStyle(b.style);
  const [name, ...rest] = String(b.contact || '').split('\n');
  const serif = "font-family:'Italiana',Georgia,'Times New Roman',serif;font-weight:400";
  const rule = `border-bottom:1px solid ${st.ink}`;
  const rows = Array.from({ length: Math.max(st.rows, items.length) }, (_, i) => items[i]
    ? `<tr><td style="padding:22px 12px 8px;${rule};font-size:15px">${esc(items[i].desc)}</td><td style="padding:22px 12px 8px;${rule};font-size:15px;text-align:right">${fmt(items[i].cents)}</td></tr>`
    : `<tr><td style="padding:22px 12px 8px;${rule}">&nbsp;</td><td style="padding:22px 12px 8px;${rule}">&nbsp;</td></tr>`).join('');
  const sum = (l, v, big) => `<tr><td style="padding:${big ? '14px 0 0' : '8px 0'};${big ? `border-top:1px solid ${st.ink};font-weight:700;font-size:20px` : 'font-weight:700;font-size:13px'}">${l}</td><td style="padding:${big ? '14px 12px 0 0' : '8px 12px 8px 0'};text-align:right;font-size:15px">${v}</td></tr>`;
  const html = `<div style="background:${st.bg};padding:28px 12px"><table role="presentation" style="width:100%;max-width:640px;margin:0 auto;border-collapse:collapse;font-family:Helvetica,Arial,sans-serif;color:${st.ink}">
<tr><td style="vertical-align:top;width:55%">${logo && st.logoShow ? `<img src="cid:logo" alt="" style="display:block;width:100%;max-width:${Math.min(560, Math.round(st.logoWidth * 72))}px;height:auto">` : ''}</td>
<td style="vertical-align:top;text-align:right;${serif};font-size:${Math.round(st.titleSize * 0.75)}px;line-height:1">${esc(st.title)}</td></tr>
<tr><td style="padding-top:36px;font-size:15px;line-height:1.7;vertical-align:top"><b>INVOICE TO:</b><br>${esc(doc.client)}</td>
<td style="padding-top:36px;font-size:15px;line-height:1.7;text-align:right;vertical-align:top">Invoice No.<br>${esc(doc.number)}<br>${esc(longDate(doc.date))}</td></tr>
<tr><td colspan="2" style="padding-top:36px"><table role="presentation" style="width:100%;border-collapse:collapse"><tr><th style="text-align:left;padding:12px;border-top:1px solid ${st.ink};${rule};font-size:15px">Item</th><th style="text-align:right;padding:12px;border-top:1px solid ${st.ink};${rule};font-size:15px">Total</th></tr>${rows}</table></td></tr>
<tr><td></td><td style="padding-top:8px"><table role="presentation" style="width:100%;border-collapse:collapse">${sum('Subtotal', fmt(t.subtotal))}${sum(`Tax (${fmtPercent(b.taxBp || 0)})`, t.tax ? fmt(t.tax) : '')}${sum('Total', fmt(t.total), true)}</table></td></tr>
<tr><td colspan="2" style="padding-top:36px;font-size:24px">${br(b.notes)}</td></tr>
<tr><td style="padding-top:48px;vertical-align:bottom;font-size:15px;line-height:1.7">${b.payment ? `<b>PAYMENT INFORMATION</b><br>${br(b.payment)}` : ''}</td>
<td style="padding-top:48px;vertical-align:bottom;text-align:right;font-size:15px;line-height:1.7">${name ? `<span style="${serif};font-size:28px">${esc(name)}</span><br>` : ''}${br(rest.join('\n'))}</td></tr></table></div>`;
  const text = [`${st.title} ${doc.number} - ${longDate(doc.date)}`, doc.client && `For ${doc.client}`, '',
    ...items.map(i => `${i.desc}: ${fmt(i.cents)}`), '', `Subtotal: ${fmt(t.subtotal)}`,
    b.taxBp ? `Tax (${fmtPercent(b.taxBp)}): ${fmt(t.tax)}` : '', `Total: ${fmt(t.total)}`, '', b.notes, '',
    b.payment && `PAYMENT INFORMATION\n${b.payment}`, '', String(b.contact || '')].filter(x => x !== undefined && x !== false && x !== null).join('\n');
  return { subject: `Invoice ${doc.number} from ${name || 'NatePhotos'}`, html, text };
}
