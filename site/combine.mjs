/* One Cloudflare Pages deployment holding two sites: the new site at the address root and the
   old site under /site/. Pure: takes the two sets of files, returns the files to upload. */

export const OLD_PREFIX = 'site/';

const norm = u => '/' + String(u).replace(/^\/+|\/+$/g, '');

/* the old site's rules (written for the root) moved under /site/, plus the new site's own caching */
export function combinedHeaders(oldHeaders) {
  const moved = String(oldHeaders || '').replace(/^\//gm, '/' + OLD_PREFIX);
  return [
    '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n',
    '/fonts/*\n  Cache-Control: public, max-age=86400\n',
    '/photos/*\n  Cache-Control: public, max-age=86400\n',
    '/site/*\n  X-Robots-Tag: noindex, nofollow\n',
    moved,
  ].join('\n');
}

/* Old addresses go to the new site: a page the new site also has stays where it is; every other old
   page goes to the home page. Old picture addresses keep working from their new place. */
export function combinedRedirects(oldPaths, newPaths) {
  const keep = new Set([...newPaths].map(norm));
  const lines = [];
  for (const p of oldPaths) {
    const path = norm(p);
    if (path === '/' || keep.has(path)) continue;
    lines.push(`${path} / 301`, `${path}/ / 301`);
  }
  lines.push('/img/* /site/img/:splat 301');
  return lines.join('\n') + '\n';
}

/* oldFiles, newFiles: Map(path -> Buffer|string) with paths relative to each site's root */
export function combine({ oldFiles, oldPages = [], newFiles }) {
  if (!newFiles || !newFiles.has('index.html')) throw new Error('The new website folder has no index.html');
  if (!newFiles.has('404.html')) throw new Error('The new website folder has no 404.html');
  const out = new Map();
  for (const [p, b] of newFiles) {
    if (p === '_headers' || p === '_redirects') continue;
    out.set(p, Buffer.from(b));
  }
  for (const [p, b] of oldFiles) {
    if (p === '_headers' || p === '_redirects') continue;
    const to = OLD_PREFIX + p;
    if (out.has(to)) throw new Error(`Both sites want the file ${to}`);
    out.set(to, Buffer.from(b));
  }
  const newPaths = [...newFiles.keys()].map(p => '/' + p.replace(/index\.html$/, '').replace(/\.html$/, '').replace(/\/$/, ''));
  const redirects = combinedRedirects(oldPages, newPaths);
  for (const line of redirects.split('\n').filter(Boolean)) {
    const from = line.split(' ')[0];
    if (!from.includes('*') && (out.has(from.slice(1)) || out.has(from.slice(1) + 'index.html')))
      throw new Error(`A redirect from ${from} would hide a file`);
  }
  out.set('_headers', Buffer.from(combinedHeaders(oldFiles.get('_headers'))));
  out.set('_redirects', Buffer.from(redirects));
  return out;
}
