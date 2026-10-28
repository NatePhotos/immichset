/**
 * Decide whether to run in reduced-motion mode.
 * `?motion=reduce` / `?motion=full` in the URL override the OS setting (for testing); otherwise the media query decides.
 */
export function resolveReduced(search, mediaReduced) {
  const m = new URLSearchParams(search || '').get('motion');
  if (m === 'reduce') return true;
  if (m === 'full') return false;
  return Boolean(mediaReduced);
}
