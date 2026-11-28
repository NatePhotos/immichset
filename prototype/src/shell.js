// Turning a page shell (the HTML template with <!--seo-->, <!--preload-->, <!--tokens--> and <!--app--> markers) into
// a finished page. Plain ESM with no build-tool imports, so the Vite dev server, the Vite build and the gallery app's
// server all assemble pages the same way.
import { cssVars } from './tokens.js';
import { renderPage, preloadTags, seoTags } from './pages.js';

/** Root-relative links and file paths in a rendered page, moved under the base folder. Vite's own /src/ entries are left for Vite. */
export function withBase(html, base = '/', origin = '') {
  const pre = String(base).replace(/\/+$/, '');
  let out = !pre ? html : html
    .replace(/(\s(?:href|src|data-src|data-lg|poster|content)=")\/(?!\/|src\/|@)/g, `$1${pre}/`)
    .replace(/(\ssrcset=")([^"]*)"/g, (m, a, v) => `${a}${v.replace(/(^|,\s*)\/(?!\/)/g, `$1${pre}/`)}"`)
    .replace(/&quot;\/(photos|fonts)\//g, `&quot;${pre}/$1/`);
  // share previews need a full address for the image
  if (origin) out = out.replace(/(<meta (?:property="og:image"|name="twitter:image") content=")\//g, `$1${origin}/`);
  return out;
}

/** The saved design for the browser to read (see readPageTheme in tokens.js). "<" is escaped so the JSON can't end the tag. */
export function themeTag(theme) {
  const json = JSON.stringify(theme && typeof theme === 'object' ? theme : {}).replace(/</g, '\\u003c');
  return `<script type="application/json" id="theme">${json}</script>`;
}

/**
 * A finished page from a shell. `c` is the content (site.json plus `photos`), `tokens` the design merged over the
 * defaults, `theme` the saved design itself.
 * opts: base (folder the site is served from), origin (full address, for share previews), noindex,
 *       inquiry (where the form sends; without it the form opens the visitor's mail app).
 */
export function fillShell(shell, name, c, tokens, theme, { base = '/', origin = '', noindex = false, inquiry = '' } = {}) {
  const content = inquiry ? { ...c, inquire: { ...c.inquire, endpoint: inquiry } } : c;
  const o = String(origin || '').replace(/\/+$/, '');
  const seo = seoTags(name, content) + (noindex ? '\n<meta name="robots" content="noindex, nofollow">' : '')
    + (o ? `\n<meta property="og:url" content="${o}${String(base).replace(/\/+$/, '')}/${name === 'home' ? '' : `${name}/`}">` : '');
  const html = shell
    .replace(/<html lang="en"(?: data-page="[\w-]+")?>/, name === 'home' ? '<html lang="en">' : `<html lang="en" data-page="${name}">`)
    .replace('<!--seo-->', () => seo)
    .replace('<!--preload-->', () => preloadTags(name, content))
    .replace('<!--tokens-->', () => `<style id="tokens">${cssVars(tokens)}</style>\n${themeTag(theme)}`)
    .replace('<!--app-->', () => renderPage(name, content, tokens));
  return withBase(html, base, o);
}
