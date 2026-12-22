# Landing page for notionray.com — design

- Status: proposed
- Date: 2026-12-20
- Revised 2026-12-21 to follow the approved mockup (option B): skip link, split hero and app-window frame, kickers with the highlighter, bento feature grid, Done/Next roadmap columns, motion rules and decision D7 now describe the mockup rather than the first draft.
- Scope: a static marketing page at `https://notionray.com`, built from this repository
- Related: the hosted app moves to `https://app.notionray.com` under a separate change; this page only links to that address

## 1. Goal

Someone who lands on notionray.com from a search, a link or the GitHub repo should understand in a few seconds what NotionRay is, see that it is real, and take one of three next steps:

1. **Open the app** at `https://app.notionray.com`.
2. **Self-host it** by following `docs/self-hosting.md`.
3. **Star the repository** on GitHub.

The audience is developers, self-hosters and people looking for an open-source, local-first alternative to hosted notes apps. The page is the "Project website" item on the README roadmap.

### Success criteria

- One page per language: English at `/`, Vietnamese at `/vi/`, with the same sections in the same order.
- Every claim on the page is a claim the README already makes (section 5).
- No JavaScript, no cookies, no analytics and no request to any host other than `notionray.com` when the page loads. The README promises "no analytics"; the website keeps that promise.
- Lighthouse (mobile, on the Pages preview URL) scores 95 or more for Performance, Accessibility, Best Practices and SEO.
- The repository needs no new secret, no new CI workflow and no change to a protected path (`tools/harness/rules/protected-paths.json`).

### Not in scope

- DNS records, the Cloudflare Pages project and the custom domain. These are owner steps (section 9) and are not done by the pull request that adds the site.
- Moving the app to `app.notionray.com`.
- A blog, a documentation site, a newsletter form, pricing, a cookie banner. Documentation stays on GitHub; the page links to it.

## 2. Decisions

| # | Decision | Alternatives rejected, and why |
| --- | --- | --- |
| D1 | The site lives in this repository under `site/`. | A separate repository: the copy is a condensed README and the images are `docs/assets/`; a second repo means copying both and losing sight of drift in review. GitHub Pages: building it there needs a workflow under `.github/` (a protected path) or a generated branch, it has no per-pull-request previews, and it puts a second hosting provider in front of a zone already managed on Cloudflare. |
| D2 | Hand-written HTML and one CSS file, plus a zero-dependency Node script `site/build.mjs` that assembles the output and checks it. | A static site generator (Astro, Eleventy) or a second Vite config: each brings a `package.json` and a lockfile, which the `dependency-audit` sensor then scans and Renovate then updates, for two pages of mostly static text. Reusing the app's Vite build: couples the site to `vite.config.ts`, a protected path, and to the app's large dependency tree. |
| D3 | Cloudflare Pages with Git integration builds and serves the site. | Cloudflare's Pages documentation now recommends Workers with static assets for *new* static sites. Pages is not deprecated, still supports Git builds, `_headers` and per-branch previews with no config file in the repo, so it is the smaller change today. The build output is a plain folder, so moving to Workers static assets later is a hosting change, not a rewrite. Deploying from GitHub Actions with `wrangler`: needs a Cloudflare API token as a repository secret and a new workflow under `.github/`, a protected path. |
| D4 | English at `/`, Vietnamese at `/vi/`, a visible language switch, no automatic redirect by `Accept-Language`. | Redirecting by browser language hides one version from crawlers and overrides a reader who picked a language on purpose. |
| D5 | Images come from `docs/assets/` and `public/`; the build copies them into the output. | Copying the files into `site/`: two copies drift, and the README screenshots are the ones kept current. |
| D6 | The star button is a plain link to the repository's stargazers page, with no live count. | A shields.io badge is a third-party request on every visit (breaks the no-third-party rule). A count fetched at build time goes stale between builds, because builds run only when the site changes. |
| D7 | Fonts are the system UI stack; the design is the approved "Workbench" mockup (option B), with colours as custom properties in light and dark, switched by `prefers-color-scheme` in CSS. | Loading Inter (the app's font) costs a font request and a possible layout shift for little gain on a page that is mostly text. A theme toggle needs JavaScript. |
| D8 | The comparison row "Works with no server at all" is reworded to "Needs an account with a vendor", on the site and in both READMEs. | Keeping it: hosted apps now ship offline modes, so the row is no longer a safe fact. Dropping it: the "no account" point is true, checkable and part of the README's pitch. |

## 3. Page structure

Both languages share this outline. Section `id`s are the same in both files, so `/#features` and `/vi/#features` point at the same thing.

0. **Skip link** to `#main`, the first focusable element, visible on focus.
1. **Header** (`header`): logo (`favicon.svg`) and name, links to `#features`, `#compare`, `#self-host`, GitHub, and the language switch (`EN` / `VI`, each linking to the other page, `hreflang` set; the current page carries `aria-current`). Sticky from 768 px wide.
2. **Hero** (`#top`): a split layout (copy left, screenshot right, stacked on a phone). The copy column holds a small eyebrow ("Open source · Local-first"), the README tagline as the `h1` ("Local-first notes and docs you can self-host.", the last words highlighted with the yellow marker), the README sub-line under it, three buttons, and the README's star note ("If NotionRay is useful to you, a star helps other people find it."):
   - primary **Open the app** → `https://app.notionray.com`
   - secondary **Self-host** → `https://github.com/LEO-Branding/notionray/blob/main/docs/self-hosting.md` (the `/vi/` page links `self-hosting.vi.md`)
   - tertiary **Star on GitHub** → `https://github.com/LEO-Branding/notionray/stargazers`

   The screenshot column shows `spec-light.png` / `spec-dark.png` in a `<picture>` switched by `prefers-color-scheme`, inside a drawn app-window frame (title bar with a decorative `app.notionray.com` URL pill, hidden from assistive technology). The frame overhangs a flat yellow block and runs off the right edge on wide screens. This image is the largest contentful paint, so it is not lazy-loaded, has `fetchpriority="high"` and carries `width` and `height`.
3. **Demo** (`#demo`): on a pale yellow band, under a kicker ("Demo") and the heading "See it at work"; `demo.gif` in the same app-window frame, `loading="lazy"`. A GIF cannot be paused, so a `<picture>` serves a still image under reduced motion. Its `<source>` elements, in this order: `(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)` → `tracker-dark.png`; `(prefers-reduced-motion: reduce)` → `tracker-light.png`; the `<img>` fallback is `demo.gif`. One `alt` covers both images: "Editing pages in NotionRay: a flowchart inserted from the slash menu, or a progress tracker whose tables use formulas".
4. **Why NotionRay** (`#why`): the four README points (your data stays with you, self-host in one command, built for AI agents, open source) as four tiles, each with a line icon in a chip.
5. **Features** (`#features`): the eight README feature cards as a bento grid under the heading "One app for notes, docs and data". The tables tile is large and carries `tracker-light.png` / `tracker-dark.png` (lazy, in the window frame); the sync tile is yellow and the AI tile is dark. One column on a phone, two from 768 px, four from 1024 px.
   **Spotlight** (`#spotlight`, after Features): under a kicker ("Spotlight") and the heading "A closer look", three rows that pair an app screenshot with a README claim: second brain (`graph.webp`, the 3D graph), prompt library (`prompt-library.webp`, the image prompt gallery) and YouTube dubbing (`dubbing.webp`, the dub review view, tagged "Optional module", linking `docs/dubbing-worker.md`). The screenshots are lazy 1600 px WebP in the same app-window frame as the hero, with an `alt` that describes the screen. They are taken on a made-up demo workspace (invented pages and prompts; thumbnails rendered by an image model from each card's prompt) and the dub uses *Tears of Steel* (Blender Foundation, CC BY 3.0); a note under the rows says both. The same workspace is public at `https://app.notionray.com/p/notionray-demo-workspace` (a separate `demo` account, shared as one tree): each row links to its page there and the note links to the root, so a visitor can check the screenshots against the live app. The dubbing row is the exception: it opens a short World Economic Forum clip dubbed in all five local voices ("Hear it in five voices"), so the voice picker can be tried, and the note credits that clip. Image and text alternate sides from 768 px and stack on a phone.
6. **How it compares** (`#compare`): the README comparison table, with one row reworded (section 5), followed by the non-affiliation sentence (section 5).
7. **Get started** (`#self-host`): three short blocks — try it in the browser (a link to the app, saying that pages stay in the browser and that only sync and sharing need sign-in; the README's clone-and-`npm run dev` steps are for contributors and stay in the README), self-host with Docker (the two commands from the README, then a link to the full guide), connect an AI agent (link to `mcp/README.md` and `docs/agent-api.md`).
8. **Roadmap** (`#roadmap`): the README roadmap list as two columns, Done and Next. Each item has an icon (a tick or a dashed circle) and a visually hidden "Done:" / "Planned:" prefix, so the state does not depend on the icon.
9. **Footer**: licences (AGPL-3.0-only for the app and server, MIT for the MCP server, both linked), links to Issues, `CONTRIBUTING.md`, `SECURITY.md`, the copyright line from the README, and the non-affiliation sentence again. The `/vi/` page links the Vietnamese variants wherever the repository has one: `docs/self-hosting.vi.md`, `mcp/README.vi.md`, `docs/agent-api.vi.md`, `CONTRIBUTING.vi.md`, `SECURITY.vi.md`.

Every section has a short kicker label above its `h2` (Demo, Why, Features, Spotlight, Compare, Self-host, Roadmap), and one word or phrase of each heading carries the yellow highlighter (in dark mode: yellow text with a thin yellow underline band, so it stays readable). Kickers and the eyebrow are labels, not claims. The Vietnamese page translates them.

Motion: buttons and tiles lift 3 px on hover, the app windows tilt 1 degree on hover, and the hero copy rises in once (300 ms plus short delays). Under `prefers-reduced-motion: reduce` there is no animation or transition and smooth scrolling is off, and the demo shows a still image (above).

Every link to GitHub goes to `github.com/LEO-Branding/notionray`. The page has no form and no `<script>` other than one JSON-LD data block (section 6).

## 4. Files

```text
site/
  src/
    index.html          English page
    vi/index.html       Vietnamese page
    404.html            short bilingual "page not found" with a link home
    styles.css          the only stylesheet
    robots.txt
    sitemap.xml
    _headers            Cloudflare Pages response headers
  build.mjs             assemble site/dist and run the checks; exit 1 on any failure
  build.test.mjs        node:test tests for the checks in build.mjs
  README.md             how to build and preview locally, where the copy comes from
```

`build.mjs` (Node 22, built-in modules only):

1. Empties `site/dist/` and copies `site/src/` into it.
2. Copies `docs/assets/{demo.gif,social-preview.png,spec-light.png,spec-dark.png,tracker-light.png,tracker-dark.png,graph.webp,prompt-library.webp,dubbing.webp}` into `site/dist/assets/`, and `public/favicon.svg` and `public/apple-touch-icon.png` into `site/dist/`.
3. Runs the checks in section 7 against `site/dist/` and exits 1 with a list of failures if any fail.

It resolves every path from its own location, so `node site/build.mjs` works from the repository root (which is how Pages runs it, section 9). `site/dist/` is already ignored by the root `.gitignore` (`dist/`).

Local preview: `node site/build.mjs`, then any static server on `site/dist` (for example `npx serve site/dist`). The build itself needs no install step.

The app's i18n catalogs (`src/i18n/`) and the `chuoiCung` test do not apply: the site is not part of the app bundle, and its two HTML files are the translation.

## 5. Copy rules

- **Source of truth is the README.** `README.md` and `README.vi.md` supply the tagline, the four "why" points, the feature texts, the comparison table and the roadmap. The site condenses; it does not add claims. No user counts, no benchmarks, no "fastest", no quotes.
- **Non-affiliation.** The sentence from the README appears under the comparison table and in the footer, in both languages: "NotionRay is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Notion Labs, Inc." and the README.vi.md wording on `/vi/`.
- **Comparison.** The five rows of the README table (source code, where data lives, self-hosting, works with no server, cost), except that "Works with no server at all" becomes "Needs an account with a vendor" (NotionRay: No; hosted apps: Yes). Hosted apps now have offline modes, so "no server at all: No" is no longer a fact that is safe to state, while "account required" is. The implementation pull request makes the same change in `README.md` and `README.vi.md`, so the two stay identical, with the other side named generically ("Hosted notes apps (e.g. Notion)"). No Notion logo, screenshot, colour scheme or wording borrowed from Notion's own site.
- **"Notion" only as a reference.** The word appears in the comparison, the disclaimer and the SEO text that describes NotionRay as an alternative to it, nowhere as a brand element.
- **Nothing private.** The page names only public URLs: `notionray.com`, `app.notionray.com`, the GitHub repository, and the project sites the README already links (`yjs.dev`, `blocknotejs.org`). No server addresses, other domains or personal names; the build check in section 7 enforces the host list.
- **Keeping it in sync.** A pull request that changes the README's tagline, "Why", "Features", "How it compares" or "Roadmap" sections updates `site/src/` in the same pull request. `site/README.md` and `CONTRIBUTING.md` say so.

## 6. SEO

Target phrases, each used where it reads naturally, not stuffed: *open-source Notion alternative*, *local-first notes*, *self-hosted notes app*, *CRDT / Yjs*, *BlockNote editor*, *MCP server for AI agents*.

Per page:

- `<html lang="en">` / `<html lang="vi">`.
- `<title>` of at most 65 characters, e.g. "NotionRay — open-source, local-first notes you can self-host".
- `<meta name="description">` of 120 to 160 characters naming it an open-source Notion alternative that is local-first (Yjs CRDT), self-hosted with Docker, and has an MCP server for AI agents. The Vietnamese page gets its own description, not a copy.
- `<link rel="canonical">` to its own absolute URL (`https://notionray.com/`, `https://notionray.com/vi/`).
- `<link rel="alternate" hreflang="en">`, `hreflang="vi"` and `hreflang="x-default"` (pointing at `/`) on both pages.
- Open Graph and Twitter card: `og:title`, `og:description`, `og:url`, `og:locale` (`en_US` / `vi_VN`), `og:image` = `https://notionray.com/assets/social-preview.png` with `og:image:width` 1280 and `og:image:height` 640, `og:image:alt`, `twitter:card` = `summary_large_image`.
- One `h1`; section headings are `h2`, card titles `h3`. One section heading carries "open-source alternative" wording.
- JSON-LD `SoftwareApplication` (`name`, `description`, `url`, `applicationCategory: "BusinessApplication"`, `operatingSystem: "Web"`, `offers` with `price: "0"` and `priceCurrency: "USD"`, `license` linking AGPL-3.0, `sameAs` the GitHub repository). It is a data block, not executed script, so the CSP in section 8 does not need `script-src`. It is there to describe the entity; Google shows no rich result for it without ratings, and the page does not fake any.
- Images have descriptive `alt` text (from the README) and explicit dimensions.

Site-wide: `robots.txt` allows everything and names `https://notionray.com/sitemap.xml`; `sitemap.xml` lists both pages with their `xhtml:link` hreflang alternates (root element declares `xmlns:xhtml="http://www.w3.org/1999/xhtml"`). The production `<project>.pages.dev` alias and every preview host send `X-Robots-Tag: noindex` (section 8), so only `notionray.com` is indexed. After launch, the GitHub repository's "Website" field points at `https://notionray.com` (owner step).

## 7. Build checks and tests

`build.mjs` fails the build when any of these is false. Pages keeps serving the last good deployment when a build fails, so a broken change never goes live.

1. Both pages exist and have the same ordered list of section `id`s.
2. Each page: correct `lang`; exactly one `h1`; title at most 65 characters; description 120 to 160 characters; canonical, the three hreflang links and `og:image` are absolute `https://notionray.com/` URLs.
3. The three hero buttons point at exactly the URLs in section 3.
4. The non-affiliation sentence is present in each page, in that page's language.
5. Every local `href` and `src` (including `srcset`) resolves to a file in `site/dist/`.
6. In the HTML files, every absolute URL in an `href`, `src`, `srcset` or `content` attribute and in the JSON-LD block has a host from the allow-list: `notionray.com`, `app.notionray.com`, `github.com` (path starting `/LEO-Branding/notionray`), `yjs.dev`, `www.blocknotejs.org`, `www.gnu.org` (licence text), `schema.org` (JSON-LD context). No IPv4 or IPv6 literal (bracketed, or bare such as `2001:db8::1`) in any HTML, CSS, text, XML or `_headers` file in `site/src/`.
7. No `<script>` except `type="application/ld+json"`; no external stylesheet, font or image (including `url()` and `@font-face` in the CSS); no `<meta http-equiv="refresh">`; no inline `style=` attribute (the CSP forbids them).
8. Size budget: each HTML file at most 30 KB, `styles.css` at most 20 KB, and the bytes needed for the first screen (HTML, CSS, hero image) at most 300 KB.

`build.test.mjs` runs with `node --test site/build.test.mjs` (no dependencies). For each check it builds a small fixture that breaks exactly that rule and asserts the check reports it, plus one test that the real `site/src/` passes. The root vitest projects do not include `site/`, so `npm test` is unaffected; wiring `node --test site/` into `verify.yml` would touch a protected path and is left as an optional follow-up that needs the `harness-approved` label. Until then the Pages build is the gate: its build command runs these tests before the build (section 9), on every branch that touches the watched paths, and reports the result to GitHub.

Manual checks on the Pages preview URL before the custom domain is attached: Lighthouse mobile (section 1 targets), both colour schemes, reduced motion, keyboard-only navigation with visible focus, the network panel showing no host other than the page's own, widths 360, 768 and 1280 px.

## 8. Headers

`site/src/_headers`:

```text
/*
  Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/assets/*
  Cache-Control: public, max-age=604800

https://:project.pages.dev/*
  X-Robots-Tag: noindex

https://:version.:project.pages.dev/*
  X-Robots-Tag: noindex
```

Placeholders in an absolute-URL rule match every character except a period in the host, and each name can be used once, so the first rule covers `<project>.pages.dev` (the production alias) and the second covers `<hash-or-branch>.<project>.pages.dev` (per-deployment and branch preview hosts); neither matches `notionray.com`. Cloudflare's own example uses exactly these two rules to keep `*.pages.dev` and `*.*.pages.dev` out of search results ([headers](https://developers.cloudflare.com/pages/configuration/headers/)). Preview deployments also get `X-Robots-Tag: noindex` from Pages by default ([preview deployments](https://developers.cloudflare.com/pages/configuration/preview-deployments/)), so the second rule is a belt-and-braces duplicate; the first rule is the one that matters, because the production `*.pages.dev` alias is not covered by the default.

Asset file names are not fingerprinted, so the cache lifetime is one week rather than `immutable`. HSTS is not set here: it is the owner's choice in the zone's SSL/TLS settings, where one setting (with or without subdomains) can cover both hosts.

## 9. Deployment (owner steps, after the site pull request merges)

None of these is done by the pull request. Each needs the owner's go-ahead.

1. Cloudflare dashboard → Workers & Pages → create a Pages project connected to GitHub `LEO-Branding/notionray` (install the Cloudflare GitHub app on that account with access to this repository only).
2. Build settings: production branch `main`; root directory the repository root; build command `node --test site/build.test.mjs && node site/build.mjs`; output directory `site/dist`; environment variables `NODE_VERSION=22` and `SKIP_DEPENDENCY_INSTALL=1`. The last one matters: the root has the app's `package.json`, and without it Pages installs the whole app's dependencies before every site build.
3. Build watch paths, include: `site/*`, `docs/assets/*`, `public/favicon.svg`, `public/apple-touch-icon.png`. App-only commits then do not trigger a site build.
4. Preview deployments: leave the default (every non-production branch is built when it touches the watched paths), so each site change gets a `*.pages.dev` preview and a status on its pull request. Previews are public; Pages adds `X-Robots-Tag: noindex` to them by default and section 8 repeats it. After the first preview builds, check it: `curl -sI <preview-url> | grep -i x-robots-tag`.
5. Custom domain `notionray.com` added from the Pages project in the dashboard; with the zone in the same account, Cloudflare offers to create the DNS record. Add `www.notionray.com` the same way (its DNS record must be proxied), then a zone redirect rule that sends every `www.notionray.com` path to the same path on `https://notionray.com` (301).
6. Set the repository's "Website" field to `https://notionray.com`.
7. Once the domain serves the site: a small follow-up pull request ticks "Project website" on the roadmap in `README.md` and `README.vi.md` and links `https://notionray.com`. Ticking it earlier would make the README claim something that is not live yet.

Order with the app move: the site goes live on the custom domain only while `https://app.notionray.com` serves the app, otherwise the primary button leads nowhere. That condition is met: the app is live there.

## 10. Implementation outline

One pull request, `feat(site):`:

1. `site/build.mjs` with the checks and `site/build.test.mjs` (tests first, against fixtures).
2. `site/src/index.html`, `styles.css`, `_headers`, `robots.txt`, `sitemap.xml`, `404.html`.
3. `site/src/vi/index.html` from `README.vi.md`.
4. `site/README.md`; one line in `CONTRIBUTING.md` (and `CONTRIBUTING.vi.md`) on keeping the site in sync with the README.

`npm run verify "--" --base origin/main` must stay green: `site/` is not a protected path, adds no lockfile, and oxlint covers the two `.mjs` files.

## 11. Risks

| Risk | Mitigation |
| --- | --- |
| The name contains "Notion", a trademark of Notion Labs, Inc. | The site uses "Notion" only to describe what NotionRay is an alternative to, carries the non-affiliation sentence twice, and borrows no Notion trade dress (section 5). Whether the product name itself is a risk is outside this spec. |
| Site copy drifts from the README. | Sync rule in section 5, stated in `CONTRIBUTING.md`; reviewers see both in one diff because they live in one repository. |
| Pages behaviour changes or is retired in favour of Workers. | The output is a plain static folder with a `_headers` file, which Workers static assets also reads; moving is a hosting change (D3). |
| `demo.gif` (about 450 KB) slows the page. | It is below the fold and lazy-loaded; the first screen uses the 1600×1000 PNG. Converting it to a muted looping video is a possible later improvement, not part of this work. |
