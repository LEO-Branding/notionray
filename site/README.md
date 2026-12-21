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

The build copies nine files from `docs/assets/` (five screenshots, `demo.gif` and the three `feature-*.webp` illustrations) into `dist/assets/` and `public/favicon.svg` and `public/apple-touch-icon.png` into `dist/`. `dist/` is ignored by git.

The `feature-*.webp` images in the Spotlight section are illustrations made with an image model, not screenshots: they contain no text, logos, people or real page names, and their `alt` text starts with "Illustration:". Keep them at 1200 × 800 and under about 100 KB each.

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
