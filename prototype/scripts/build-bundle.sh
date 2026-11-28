#!/usr/bin/env bash
# Build the new site's content-free parts for the gallery app: the page shell, the scripts and styles, fonts and logo.
# Run it after changing the site's code (src/, not content/); commit newsite/bundle and deploy the app.
#
#   npm run bundle
#
# The pages themselves (words, photos, design) are rendered by the gallery app from its saved content, so nothing
# from content/ may end up in here; the build stops if it does.
set -euo pipefail
cd "$(dirname "$0")/.."

OUT="../newsite/bundle"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

SHELL_ONLY=1 npx vite build --outDir "$TMP" --emptyOutDir --logLevel warn

[ -f "$TMP/index.html" ] || { echo "the build has no shell page" >&2; exit 1; }
for m in '<!--seo-->' '<!--preload-->' '<!--tokens-->' '<!--app-->'; do
  grep -qF "$m" "$TMP/index.html" || { echo "the shell lost its $m marker" >&2; exit 1; }
done

# nothing from content/ may be built in: the saved design's own values, or words from site.json
node --input-type=module - "$TMP" <<'JS'
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defaults } from './src/tokens.js';
const dir = process.argv[2];
const files = readdirSync(join(dir, 'assets')).map((f) => readFileSync(join(dir, 'assets', f), 'utf8')).join('\n') + readFileSync(join(dir, 'index.html'), 'utf8');
const theme = JSON.parse(readFileSync('content/theme.json', 'utf8'));
const def = JSON.stringify(defaults);
const leaks = Object.values(theme.overrides || {}).flat(2).map(String).filter((v) => v.length > 3 && !def.includes(v) && files.includes(v));
const site = JSON.parse(readFileSync('content/site.json', 'utf8'));
if (site.home && site.home.intro && site.home.intro.text && files.includes(site.home.intro.text)) leaks.push('home intro text');
if (leaks.length) { console.error('content was built into the bundle:', leaks.slice(0, 5).join(', ')); process.exit(1); }
JS

rm -rf "$OUT"
mkdir -p "$OUT"
# the shell's tags start at the site root (the app moves them under its folder); the styles find fonts and the logo
# next to the assets folder, wherever the bundle is served from
sed 's#"\./assets/#"/assets/#g' "$TMP/index.html" > "$OUT/shell.html"
for f in "$TMP"/assets/*.css; do sed -i '' -e 's#url(/fonts/#url(../fonts/#g' -e 's#url(/logo\.webp)#url(../logo.webp)#g' "$f"; done
# no root-absolute file paths may be left in the scripts or styles: they would break when served from a folder
if grep -lE '"/(assets|fonts|photos)/|url\(/' "$TMP"/assets/*; then echo "root-absolute paths left in the files above" >&2; exit 1; fi
cp -R "$TMP/assets" "$OUT/assets"
cp -R public/fonts "$OUT/fonts"
cp public/logo.webp "$OUT/logo.webp"

# a list of the files, and a version that changes whenever any of them does
( cd "$OUT" && node --input-type=module - <<'JS'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const walk = (d) => readdirSync(d).flatMap((n) => { const p = d === '.' ? n : `${d}/${n}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk('.').filter((f) => f !== 'manifest.json').sort();
const h = createHash('sha256');
for (const f of files) h.update(f).update(readFileSync(f));
writeFileSync('manifest.json', JSON.stringify({ version: h.digest('hex').slice(0, 12), files }, null, 2) + '\n');
JS
)
echo "bundle $(node -e "console.log(require('$OUT/manifest.json').version)") written to newsite/bundle ($(find "$OUT" -type f | wc -l | tr -d ' ') files, $(du -sh "$OUT" | cut -f1))"
