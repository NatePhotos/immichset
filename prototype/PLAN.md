# Editorial film prototype — plan

Goal: a stand-alone test site with the look and motion of the reference site, filled with our own photos and words. Once it feels right, turn its settings into options and bring it into the website editor.

The reference site's photos, text, logo and name are never used.

## Where it lives

- `prototype/` at the repo root, with its own `package.json`. The app itself stays dependency-free.
- It can't reach the live site:
  - The Docker image copies only listed folders (`Dockerfile:13-23`).
  - `deploy.sh` copies only its `FILES` list.
  - The live site is published from the app's store through `site/build.mjs`.
- To add: `prototype/` to `.dockerignore`.
- To add to `.gitignore`: `prototype/public/photos/`, `prototype/content/photos.json`, `prototype/.env*` and `prototype/dist/`. The repo is public, so photos and keys must never be committed.

## Stack

Vite, plain JS, GSAP 3 with ScrollTrigger, and Lenis for smooth scrolling.

Each component is two functions:
- `render(content, tokens)` returns an HTML string, the same shape as `site/blocks/*.mjs`, so it ports straight into the editor later.
- `mount(root)` attaches the motion.

`vite` and `playwright` are dev dependencies of the prototype only.

## Photos

`scripts/pull-photos.mjs`:
- Reads `IMMICH_URL` and a read-only `IMMICH_API_KEY` from `prototype/.env`.
- `content/photos.config.json` maps each category (for example `weddings`) to an Immich album.
- Downloads the ~1440 px previews into `public/photos/<category>/` and writes `content/photos.json` (src, w, h, id).
- Can copy from a local folder instead: `--from <folder>`.

## Design values, all in one place from day one

- `src/tokens.js` holds every design value:
  - Colours: page `#efede7`, ink `#1c1813`, a rose accent, and the shade over photos.
  - Fonts: Italiana for headings (Cormorant is the alternative), Hanken Grotesk for body text, Pinyon Script for a script wordmark.
  - Type sizes and letter spacing.
  - Easings: out `cubic-bezier(.16,1,.3,1)`, soft `cubic-bezier(.22,1,.36,1)`, in `cubic-bezier(.55,0,1,.45)`.
  - Durations and staggers.
  - Motion intensity: subtle .5, normal 1, strong 1.5.
  - How long each chapter stays pinned.
  - The fixed table of scattered photo positions for the collage.
  - Breakpoints.

  These are written to CSS variables at start-up, so CSS and GSAP read the same values.
- `content/site.json` holds all the words and picks:
  - Site name and wordmark.
  - Header links, menu rows and footer lines.
  - The home page categories.
  - The story pages and their chapters. Each chapter sets its type, photos, captions, tone (light or dark), whether it pins, and its motion intensity.

  `scripts/check-content.mjs` validates the file against a JSON schema.

## Phase A — build the prototype (each step is something to open and judge)

**A1 — Loading screen and home page**
- A dark loading screen with a thin progress line and a percentage, which fades out once the photos are ready.
- Lenis smooth scrolling, turned off on touch screens and when the viewer has asked for reduced motion.
- A full-screen photo with a stacked, staggered, numbered list of categories.
- Hovering or keyboard focus does four things:
  - The background fades to that category's photo.
  - The link turns rose.
  - Its tagline slides in.
  - The other links dim.
- A transparent header with MENU, a wordmark and an outlined pill button. It flips between light and dark depending on what is underneath it.
- Small caps footer lines.

**A2 — Full-screen menu**
- A native `<dialog>`, which handles the focus trap and Escape.
- Numbered serif rows with thin rules between them. Each `+` expands to show sub-links.
- Secondary links underneath.
- The rows stagger in at 0, .04 and .09 s.
- Scrolling pauses while the menu is open.

**A3 — Story page, chapters 1–2** (`/weddings/`)
- Every chapter is rendered in its finished state first, and the animation adds the journey on top. Without JS, or with reduced motion, the page is complete and still.
- Hero: a huge faint serif title with photos floating around it at different depths. As you scroll, the props drift and the title lifts away.
- Collage: the section pins while 12 scattered tiles pull together into a 3-column grid as you scroll. A small caption fades out partway.

**A4 — Chapters 3–5 and chapter navigation**
- Text over the grid: an italic paragraph fades in, the outer tiles drift outward, and a SCROLL cue shows.
- Zoom to full: one tile grows to fill the whole screen, then a caption appears.
- Pair: two large images at different heights, each with gentle parallax.
- A pill at the bottom shows the current chapter and opens a sheet listing all chapters. There is also a side rail of dots on desktop.

**A5 — Phones, reduced motion, speed, fonts**
- Phones: shorter pins, a 2-column collage, the zoom becomes a fade, pairs stack, and the home list is a single centred column.
- Reduced motion: no pins, no loading screen and no smooth scroll.
- Speed:
  - Photos load lazily, and the first one loads with high priority.
  - `will-change` only on the active chapter.
  - Animate only `transform` and `opacity`.
- Targets:
  - 60 fps while scrolling.
  - Lighthouse mobile performance of 85 or more, and accessibility of 100.
  - No more than 60 KB of gzipped JS.
- Self-hosted fonts (OFL licence).

**A6 — Tests and README**
- `node --test prototype/test` covers:
  - Content checks.
  - The scatter table always giving the same positions.
  - CSS motion rules.
  - HTML escaping.
- An optional Playwright smoke test.

### Running it

```
cd prototype
cp .env.example .env      # IMMICH_URL, IMMICH_API_KEY (read-only)
npm install
npm run photos            # or: npm run photos -- --from ~/Pictures/site-picks
npm run dev               # http://localhost:5173 and /weddings/
```

Optional NAS preview on a separate port, 3200, using nginx serving `dist/`. It is never the live site, and nothing is added to `server.mjs`.

## Phase B — make it customizable

- **B1:** `prototype/config.html`, a form built from the schema and tokens. It covers colours, fonts, motion intensity, loading screen and smooth-scroll switches, categories and chapters. It exports JSON.
- **B2:** bring it into the website editor:
  - `tokens.js` becomes `site/theme.mjs`: new fonts with per-font weight lists, a `look` setting, a Motion group and a one-click "Looks" preset.
  - Header, menu and footer options go in `site/bands.mjs`.
  - New blocks: `story-menu` for the home categories, and a `story` container holding the chapter blocks.
  - The motion assets are added only to pages that use them, so the byte-for-byte golden tests stay green.
  - The editor gains `photos` and `list` field controls, and chapters show nested in the outline.

## Open questions

1. Which Immich albums are the categories, in what order, with what taglines? Which category gets the first story page (Weddings?)
2. Wordmark: a script logo file, or the site name set in a script font?
3. Loading screen on? Smooth scrolling on?
4. Heading font: Italiana (closest, one weight) or Cormorant 300?
5. Phase B: ship GSAP inside the app, or rewrite the pinned chapters without it?
6. Story length: 6–8 chapters per page is the recommendation.
