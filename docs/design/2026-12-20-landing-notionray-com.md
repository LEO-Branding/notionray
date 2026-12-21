# Landing page for notionray.com: implementation plan

> **For agentic workers:** execute task by task; steps use checkbox (`- [ ]`) syntax.

**Goal:** build the static site in `site/` that the spec describes, with the look of the approved mockup ("option B, Workbench").

**Architecture:** hand-written HTML and one stylesheet in `site/src/`. A zero-dependency Node script `site/build.mjs` copies the sources and the shared images into `site/dist/`, then runs the checks in spec section 7. `node --test` tests each check against a fixture that breaks it.

**Tech stack:** Node 22 built-ins only (`node:fs`, `node:path`, `node:test`, `node:assert`, `node:url`); HTML; CSS.

**Spec:** [2026-12-20-landing-notionray-com-design.md](2026-12-20-landing-notionray-com-design.md). The mockup the owner approved is the visual reference. It is not in the repository; its markup and CSS are given to the implementer as a file.

## Global constraints

- No JavaScript on the pages except one `<script type="application/ld+json">` per language page. No cookies, analytics, web fonts or third-party requests.
- No inline `<style>` element and no `style=` attribute. The CSP is `style-src 'self'`, so all CSS lives in `site/src/styles.css`.
- The allowed hosts in absolute URLs are `notionray.com`, `app.notionray.com`, `github.com` (paths under `/LEO-Branding/notionray`), `yjs.dev`, `www.blocknotejs.org`, `www.gnu.org` and `schema.org`. No IP literals.
- Size budgets: each HTML file ≤ 30 KB, `styles.css` ≤ 20 KB, first screen (HTML + CSS + hero image) ≤ 300 KB.
- Copy comes from `README.md` / `README.vi.md`. Labels the mockup added (eyebrow, kickers, section headings) are allowed; new claims are not.
- Both pages share the same ordered section `id`s: `top`, `demo`, `why`, `features`, `compare`, `self-host`, `roadmap`.
- Nothing private: no server addresses, other domains or personal names beyond what the README already shows.

## Review focus

- A reader with dark mode: every image switches to its dark variant, and the highlighted heading word stays readable.
- A reader with reduced motion: no animation, and the demo shows a still image.
- A 360 px phone: no horizontal scroll except inside the table and the code block.
- A keyboard user: a skip link, visible focus on every link, and `pre` reachable by Tab.
- A Vietnamese reader: `/vi/` links the `.vi.md` variants and the Vietnamese non-affiliation sentence.

---

### Task 1: build script and checks

**Files:** create `site/build.mjs` and `site/build.test.mjs`.

- [ ] Write `build.test.mjs` first. For each check 1 to 8 in spec section 7, build a fixture `src` directory in a temp folder that breaks exactly that rule, and assert that `check(distDir)` returns a failure naming it. Add one test that the real `site/src` builds with no failures, and one that `build()` copies the six `docs/assets` images and the two `public/` icons.
- [ ] Run `node --test site/build.test.mjs` and confirm the tests fail because `build.mjs` does not exist.
- [ ] Implement `build.mjs`. Export `build({srcDir, distDir, repoRoot}) -> Promise<void>` and `check(distDir) -> Promise<string[]>` (failure messages). When run as a script, build then check, print the failures and exit 1 if there are any. Resolve paths from `import.meta.url`.
- [ ] Run the tests and confirm they pass, apart from the real-site test, which waits for Task 2.
- [ ] Commit: `feat(site): build script with SEO, link, host and size checks`.

### Task 2: English page, stylesheet and site files

**Files:** create `site/src/index.html`, `styles.css`, `_headers`, `robots.txt`, `sitemap.xml` and `404.html`.

- [ ] Port the mockup into `index.html` and `styles.css`. Move the `<style>` body to `styles.css` and link it as `/styles.css`. Icons are `/favicon.svg` and `/apple-touch-icon.png`; images are `/assets/<name>`; the language switch links `/` and `/vi/`. Add the JSON-LD block from spec section 6.
- [ ] Write `_headers` exactly as in spec section 8, and `robots.txt` and `sitemap.xml` as in spec section 6.
- [ ] Write `404.html` as a short bilingual page in the same style, linking `/` and `/vi/`.
- [ ] Run `node --test site/build.test.mjs` and `node site/build.mjs`. Both exit 0 once Task 3 adds `/vi/`; until then the only failure allowed is the missing `vi/index.html`.
- [ ] Commit: `feat(site): English landing page in the Workbench style`.

### Task 3: Vietnamese page

**Files:** create `site/src/vi/index.html`.

- [ ] Translate the page from `README.vi.md`, with its own title, description, `og:locale vi_VN`, `lang="vi"` and canonical URL. Link the `.vi.md` variants listed in spec section 3, and use the Vietnamese non-affiliation sentence from `README.vi.md`.
- [ ] Run `node --test site/build.test.mjs && node site/build.mjs`. Both must exit 0.
- [ ] Commit: `feat(site): Vietnamese landing page`.

### Task 4: README row, docs and spec

**Files:** modify `README.md`, `README.vi.md`, `CONTRIBUTING.md`, `CONTRIBUTING.vi.md` and the spec. Create `site/README.md`.

- [ ] Change the comparison row "Works with no server at all | Yes | No" to "Needs an account with a vendor | No | Yes" in both READMEs, and use the same Vietnamese wording as the site.
- [ ] Write `site/README.md`: how to build, test and preview, where the copy comes from, and the sync rule. Add the one-line sync rule to both CONTRIBUTING files.
- [ ] Update the spec wherever the mockup changed the design: the split hero with the screenshot beside the copy in an app-window frame, the eyebrow and star note, kickers and section labels, the bento feature grid, the Done/Next roadmap columns, and motion (hover lift, one-time hero rise, none under reduced motion).
- [ ] Run `npm run lint`. It must exit 0.
- [ ] Commit: `docs(site): README comparison row, site README, spec follows the mockup`.
