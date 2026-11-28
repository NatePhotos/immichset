# Editing the new site from the admin's Website section

Goal: the gallery app's Website section becomes the editor for the new site (everything the local settings page
does, plus preview and Publish), from any device. The old editor stays, as "Old site" tabs, still published under
/site/.

## What makes it harder than it looks
1. **The design is built into the script bundle.** `src/tokens.js` reads `content/theme.json` via `import.meta.glob`, and
   `main.js` writes those tokens back into the page, so a design change rendered on the server would be undone in the
   browser. The fix: read the theme from the page (`<script type="application/json" id="theme">`).
2. **Row layouts use the tokens loaded with the module** (`run.js`, `story.js` call `rowGeometry`/`planRun` without
   the theme). They must take the theme as an argument.
3. **Page assembly lives in `vite.config.js`**, which imports Vite. Move `withBase` and the head assembly to
   `src/shell.js`, and capture the hashed script/style tags in a page shell at bundle-build time.
4. **Photo files are named by position (`NN.jpg`)**, and Cloudflare caches `/photos/*` for a day. Name them by
   Immich id or upload name instead.
5. **`deploy.sh` has a fixed file list.** Hashed bundle names go in via `find newsite/bundle`.
6. **Smaller points:**
   - `settings.js` uses `/src/...` imports and the `/__*` dev endpoints.
   - `/admin/*` routes must be checked before the admin.html catch-all.
   - New write routes need `originOk`.
   - `readJson` allows 64 KB by default.
   - Most photos (all portraits) are uploads that exist only on the Mac.
   - Picks are list positions, so a move or remove must update the photo list and site.json in one save.

## What runs where
- **Mac**, only when the site's code changes: `npm run bundle` builds `newsite/bundle/` (shell.html, assets, fonts,
  logo, manifest.json). It is committed and deployed with the app.
- **The app** (Node, no dependencies):
  - `newsite/*.mjs` holds the store, rendering, photos and routes.
  - Rendering imports `prototype/src/*.js` directly, so there is one copy of the page code.
  - The Dockerfile copies `newsite`, `prototype/src` and `prototype/settings`.
- **Browser:** the settings page in an iframe inside the admin; it also makes 720px copies of photos with canvas.

## Data on the server
- **SQLite** table `newsite_doc` (site, theme, config, photos) with a revision number, so it is included in backups.
  Moving or removing a photo updates the photos and the picks in one transaction.
- **Files:** `/data/newsite/photos/<cat>/<id or u-name>.jpg` plus `-sm.jpg`. Album photos are a cache that can be
  fetched again from Immich; uploads are the only copy and get backed up.

## Admin API (admin sign-in; origin checked on writes)
| Route | What it does |
|---|---|
| `GET /api/admin/newsite` | The snapshot, plus rev and status |
| `PUT /api/admin/newsite` | Saves, with the rev check (409 if stale) |
| `photo-move`, `photo-remove` | Reorder or remove a photo |
| `pull` | Pull from the Immich albums |
| `upload` | Add a photo from the browser |
| `photo-sm` | Save a small copy made in the browser |
| `import` (once) | Bring today's content over from the Mac |
| `export` | Download everything as JSON |

Pages:
- `/admin/newsite/settings/` is the editor.
- `/admin/newsite-preview/*` is the draft preview, admin only and noindex.
- Publish stays `POST /api/admin/site/publish`, which renders the new site on the server instead of reading
  `web/main-site`.

## Phases (each ships and is tested on its own)
- **P0, prototype cleanup (Mac only):**
  - Changes: the theme read from the page; layouts take the theme; `shell.js`, `photo-list.js` and `jpeg-size.js`
    split out; the bundle build script.
  - Visible change: none; the current publish still works.
- **P1, content on the server with a preview:**
  - Changes: store, rendering, photo cache with Immich fallback, preview route, one-time import, deploy and
    Dockerfile updates.
  - Then: see the real site, phone width included, in the admin.
- **P2, Publish from the server:**
  - Changes: Publish renders and sends the new site itself.
  - Then: the Mac is needed only to edit; re-import, then Publish.
- **P3, the editor in the admin:**
  - Changes: the settings page in a "Website" tab (old editor under "Old site" tabs); save, reorder and remove on the
    server; a phone layout for the editor.
  - Then: edit everything except adding photos, from any device.
- **P4, photos without the Mac:**
  - Changes: pull from albums, uploads, small copies made in the browser.
  - Then: the Mac is never needed for content or photos.
- **P5, cleanup:**
  - Changes: drop the `web/main-site` path, retire or reuse `/preview/`, new-site versions and restore, docs.

## Decisions (2026-11-28)
- Uploads go into the matching category's Immich album (existing uploads too).
- Small 720px copies are made in the browser.
- The share link at clients.natephotos.com/preview/ stays; reuse it for the draft.
- Restoring a published version rolls back both sites together (one deployment); noted, accepted.

## Status (2026-11-28)
All six phases are done and live: content, photos, preview, editing, adding photos, publishing, versions and the
share link all work from the admin. The Mac is needed only when the site's code changes (`npm run bundle`, then deploy).
The Mac-only publish scripts (`publish-main.sh`, `publish-preview.sh`) are retired.
