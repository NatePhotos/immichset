#!/usr/bin/env bash
# Build the site for https://<PUBLIC_URL>/preview/ and copy it to the gallery server's web/preview folder.
# The gallery server serves that folder (never indexed by search engines) and sends the form's inquiries.
#
#   npm run publish-preview            build, keep only the photos the pages use, copy
#   npm run publish-preview -- --dry   build and show what would be copied, copy nothing
#
# Uses DEST from ../.deploy.env (the server's folder, as this Mac sees it).
set -euo pipefail
cd "$(dirname "$0")/.."

ORIGIN="${SITE_ORIGIN:-https://clients.natephotos.com}"
OUT="dist-preview"
DRY=0; [ "${1:-}" = "--dry" ] && DRY=1

[ -f ../.deploy.env ] && . ../.deploy.env
DEST="${DEST:-}"
[ -n "$DEST" ] || { echo "DEST is not set in ../.deploy.env" >&2; exit 1; }
[ -d "$DEST/web" ] || { echo "the server folder is not mounted: $DEST" >&2; exit 1; }

echo "building for $ORIGIN/preview/"
SITE_BASE=/preview/ SITE_ORIGIN="$ORIGIN" SITE_NOINDEX=1 SITE_INQUIRY_URL=/api/inquiry \
  npx vite build --outDir "$OUT" --emptyOutDir --logLevel warn

# keep only the photos a page actually uses (old categories and unused picks stay home)
used="$(mktemp)"
grep -rhoE '/preview/photos/[A-Za-z0-9_./-]+\.jpg' "$OUT" --include='*.html' --include='*.js' --include='*.css' | sed 's#^/preview/##' | sort -u > "$used"
( cd "$OUT" && find photos -type f | while read -r f; do grep -qxF "$f" "$used" || rm "$f"; done && find photos -type d -empty -delete )
while read -r f; do [ -f "$OUT/$f" ] || { echo "missing photo: $f" >&2; exit 1; }; done < "$used"
echo "$(wc -l < "$used" | tr -d ' ') photos, $(du -sh "$OUT" | cut -f1) in all"
rm -f "$used"

if [ "$DRY" = 1 ]; then
  rsync -rc --delete --dry-run --itemize-changes "$OUT/" "$DEST/web/preview/" | grep -v '^\.' || true
  echo "dry run, nothing copied"
  exit 0
fi
rsync -rc --delete "$OUT/" "$DEST/web/preview/"
echo "published: $ORIGIN/preview/"
