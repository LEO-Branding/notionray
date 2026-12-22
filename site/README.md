# NotionRay website

The static site for https://notionray.com. Hand-written HTML and one stylesheet, no JavaScript, no dependencies.
The design and its rules are in [docs/design/2026-12-20-landing-notionray-com-design.md](../docs/design/2026-12-20-landing-notionray-com-design.md).

## Layout

| Path | What it is |
| --- | --- |
| `src/index.html`, `src/vi/index.html` | The English page (`/`) and the Vietnamese page (`/vi/`) |
| `src/styles.css` | The only stylesheet (the CSP forbids inline styles) |
| `src/404.html`, `src/robots.txt`, `src/sitemap.xml`, `src/_headers` | Site files; `_headers` is read by Cloudflare Pages |
| `build.mjs` | Builds `dist/` and runs the checks (exit 1 on any failure) |
| `build.test.mjs` | `node:test` tests for each check |

The build copies nine files from `docs/assets/` (the four `spec-*`/`tracker-*` screenshots, `social-preview.png`, `demo.gif` and the three Spotlight screenshots `graph.webp`, `prompt-library.webp` and `dubbing.webp`) into `dist/assets/` and `public/favicon.svg` and `public/apple-touch-icon.png` into `dist/`. `dist/` is ignored by git.

The three Spotlight images are real screenshots of the app (1440 × 900 window at 2x, scaled to 1600 px wide WebP, each under about 150 KB) taken on a made-up demo workspace: the page names, prompts and notes are invented, the prompt thumbnails were rendered by an image model from each card's own prompt, and the dubbed video is *Tears of Steel* (Blender Foundation, CC BY 3.0). The section ends with a note that says so and credits the film; keep that note if you replace the images, and never shoot a real workspace. The same workspace is public at https://app.notionray.com/p/notionray-demo-workspace (account `demo`); each Spotlight row links to its page there, so re-shoot from that account if the pages change. The dubbing row links to a different page than its screenshot: a short World Economic Forum clip dubbed in every local voice, so a visitor can switch voices; the note credits that clip too.

## Build, test, preview

```bash
node --test site/build.test.mjs   # tests for the checks
node site/build.mjs               # build into site/dist and run the checks; prints the sizes
npx serve site/dist               # preview with any static server
```

Node 22 is enough; there is nothing to install. The checks cover SEO tags, both languages having the same sections, the hero links, the non-affiliation sentence, local links, the host allow-list, no scripts or inline styles, and the size budgets.

## Where the copy comes from

The text is a condensed copy of `README.md` (English) and `README.vi.md` (Vietnamese). The site adds only labels (eyebrow, kickers, section headings), never new claims.

## Keeping it in sync

A pull request that changes the README tagline or its "Why", "Features", "How it compares" or "Roadmap" sections updates both pages in `src/` in the same pull request. After the site is live, the roadmap item "Project website" is ticked in both READMEs.
