/* Money for documents: whole cents everywhere, so totals never drift. Pure. */

/* "1,750", "$1750.5", 1750 -> 175000 / 175050; anything else is null */
export function parseMoney(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
  const s = String(v ?? '').replace(/[\s$,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

/* $1750 for whole dollars, $1750.50 otherwise, no thousands separator (the way the invoices have always read) */
export function fmt(cents) {
  const c = Math.round(cents || 0);
  const d = Math.floor(c / 100), r = c % 100;
  return r ? `$${d}.${String(r).padStart(2, '0')}` : `$${d}`;
}

/* taxBp is basis points: 825 = 8.25% */
export function totals(items, taxBp = 0) {
  const subtotal = items.reduce((n, i) => n + (i.cents || 0), 0);
  const tax = Math.round(subtotal * taxBp / 10000);
  return { subtotal, tax, total: subtotal + tax };
}

export const fmtPercent = bp => `${+(bp / 100).toFixed(2)}%`;

/* the number after the highest one in use, keeping its prefix and zero padding: 0042 -> 0043, NP-2026-007 -> NP-2026-008 */
export function nextNumber(used, first = '001') {
  let best = null;
  for (const n of used) {
    const m = String(n || '').match(/^(.*?)(\d+)$/);
    if (m && (!best || Number(m[2]) > best.n)) best = { prefix: m[1], digits: m[2], n: Number(m[2]) };
  }
  if (!best) return first;
  return best.prefix + String(best.n + 1).padStart(best.digits.length, '0');
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/* YYYY-MM-DD -> "November 3, 2026", built from the parts so no time zone can move the day */
export function longDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const mo = MONTHS[Number(m[2]) - 1];
  return mo ? `${mo} ${Number(m[3])}, ${m[1]}` : '';
}
export const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
