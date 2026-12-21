// Assembles site/dist from site/src plus the shared images, then runs the checks of
// docs/design/2026-12-20-landing-notionray-com-design.md section 7.
// Node 22 built-ins only. Usage: node site/build.mjs
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const ORIGIN = 'https://notionray.com';
const GITHUB = 'https://github.com/LEO-Branding/notionray';

export const ASSETS = ['demo.gif', 'social-preview.png', 'spec-light.png', 'spec-dark.png', 'tracker-light.png', 'tracker-dark.png', 'feature-graph.webp', 'feature-prompts.webp', 'feature-dubbing.webp'];
export const ICONS = ['favicon.svg', 'apple-touch-icon.png'];
export const SECTION_IDS = ['top', 'demo', 'why', 'features', 'spotlight', 'compare', 'self-host', 'roadmap'];
export const LIMITS = { html: 30 * 1024, css: 20 * 1024, firstScreen: 300 * 1024 };

const ALLOWED_HOSTS = new Set(['notionray.com', 'app.notionray.com', 'github.com', 'yjs.dev', 'www.blocknotejs.org', 'www.gnu.org', 'schema.org']);

const PAGES = [
  {
    file: 'index.html',
    lang: 'en',
    url: ORIGIN + '/',
    locale: 'en_US',
    selfHost: GITHUB + '/blob/main/docs/self-hosting.md',
    disclaimer: 'NotionRay is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Notion Labs, Inc.',
  },
  {
    file: 'vi/index.html',
    lang: 'vi',
    url: ORIGIN + '/vi/',
    locale: 'vi_VN',
    selfHost: GITHUB + '/blob/main/docs/self-hosting.vi.md',
    disclaimer: 'NotionRay là dự án mã nguồn mở độc lập, không liên kết với, không được bảo trợ hay xác nhận bởi Notion Labs, Inc.',
  },
];

const APP_URL = 'https://app.notionray.com';
const STARGAZERS = GITHUB + '/stargazers';

async function statOrNull(p) {
  try {
    return await stat(p);
  } catch {
    return null;
  }
}

async function walk(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, base)));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

/** Empties distDir, copies srcDir into it, then the shared images and icons. */
export async function build({ srcDir, distDir, repoRoot }) {
  if (!(await statOrNull(srcDir))) throw new Error('source folder not found: ' + srcDir);
  await rm(distDir, { recursive: true, force: true });
  await mkdir(path.join(distDir, 'assets'), { recursive: true });
  await cp(srcDir, distDir, { recursive: true });
  for (const name of ASSETS) await cp(path.join(repoRoot, 'docs', 'assets', name), path.join(distDir, 'assets', name));
  for (const name of ICONS) await cp(path.join(repoRoot, 'public', name), path.join(distDir, name));
}

// ---- HTML helpers (the sources are hand-written, double-quoted HTML) ----

const TAG_RE = /<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g;
const ATTR_RE = /([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

function parseTags(html) {
  const tags = [];
  for (const m of html.matchAll(TAG_RE)) {
    const attrs = {};
    for (const a of m[2].matchAll(ATTR_RE)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    tags.push({ name: m[1].toLowerCase(), attrs, index: m.index });
  }
  return tags;
}

function decode(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function srcsetUrls(value) {
  return value.split(',').map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);
}

/** Every URL-bearing attribute value: {tag, attr, value}. */
function refs(tags) {
  const out = [];
  for (const tag of tags) {
    for (const attr of ['href', 'src', 'srcset', 'content']) {
      const v = tag.attrs[attr];
      if (v === undefined) continue;
      if (attr === 'srcset') for (const u of srcsetUrls(v)) out.push({ tag, attr, value: u });
      else if (attr !== 'content' || /^(https?:)?\/\//i.test(v)) out.push({ tag, attr, value: v });
    }
  }
  return out;
}

/** Bare IPv6 (2001:db8::1, ::1, full 8-group form). Needs a '::' or all 8 groups, so times (12:30), ids and 'https://' do not match. */
const BARE_IPV6 = [
  /(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])/gi,
  /(?<![\w:])(?:[0-9a-f]{1,4}:){1,7}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?(?![\w:])/gi,
  /(?<![\w:])::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})(?![\w:])/gi,
];
export function hasBareIpv6(text) {
  return BARE_IPV6.some((re) => [...text.matchAll(re)].some((m) => /\d/.test(m[0])));
}

const hasScheme = (v) => /^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('//');

function jsonLdBlocks(html) {
  return [...html.matchAll(/<script\s+type="application\/ld\+json"\s*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
}

function metaContent(tags, key, value) {
  const t = tags.find((x) => x.name === 'meta' && x.attrs[key] === value);
  return t ? t.attrs.content : undefined;
}

function hostAllowed(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return 'not a valid URL';
  }
  if (u.protocol !== 'https:') return 'is not https';
  if (!ALLOWED_HOSTS.has(u.hostname)) return 'host ' + u.hostname + ' is not on the allow-list';
  if (u.hostname === 'github.com' && u.pathname !== '/LEO-Branding/notionray' && !u.pathname.startsWith('/LEO-Branding/notionray/')) {
    return 'GitHub path must be under /LEO-Branding/notionray';
  }
  return null;
}

function heroCandidates(html, tags) {
  const img = tags.find((t) => t.name === 'img' && t.attrs.fetchpriority === 'high');
  if (!img) return null;
  const open = html.lastIndexOf('<picture', img.index);
  const start = open >= 0 && !html.slice(open, img.index).includes('</picture>') ? open : img.index;
  const out = [];
  for (const t of tags) {
    if (t.index < start || t.index > img.index) continue;
    if (t.name !== 'img' && t.name !== 'source') continue;
    if (t.attrs.src) out.push(t.attrs.src);
    if (t.attrs.srcset) out.push(...srcsetUrls(t.attrs.srcset));
  }
  return out;
}

function toDistPath(distDir, pageRel, value) {
  let clean = value.split('#')[0].split('?')[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // keep the raw value
  }
  const base = clean.startsWith('/') ? distDir : path.join(distDir, path.dirname(pageRel));
  return path.resolve(base, clean.startsWith('/') ? '.' + clean : clean);
}

async function sizeOf(p) {
  const s = await statOrNull(p);
  return s && s.isFile() ? s.size : 0;
}

/** Byte sizes used by check 8, also printed by the CLI. */
export async function sizes(distDir) {
  const result = { html: {}, css: await sizeOf(path.join(distDir, 'styles.css')), firstScreen: {} };
  for (const rel of (await walk(distDir)).filter((f) => f.endsWith('.html'))) {
    result.html[rel] = await sizeOf(path.join(distDir, rel));
  }
  for (const page of PAGES) {
    if (!(page.file in result.html)) continue;
    const html = await readFile(path.join(distDir, page.file), 'utf8');
    const candidates = heroCandidates(html, parseTags(html));
    let hero = 0;
    for (const c of candidates ?? []) {
      if (!hasScheme(c)) hero = Math.max(hero, await sizeOf(toDistPath(distDir, page.file, c)));
    }
    result.firstScreen[page.file] = { html: result.html[page.file], css: result.css, hero, total: result.html[page.file] + result.css + hero, hasHero: candidates !== null };
  }
  return result;
}

/** Runs the section 7 checks against a built folder. Returns failure messages ("check N: ..."). */
export async function check(distDir) {
  const failures = [];
  const fail = (n, msg) => failures.push('check ' + n + ': ' + msg);

  const all = await walk(distDir);
  const htmlFiles = all.filter((f) => f.endsWith('.html'));
  const html = {};
  for (const rel of htmlFiles) html[rel] = await readFile(path.join(distDir, rel), 'utf8');
  const tagsOf = Object.fromEntries(htmlFiles.map((rel) => [rel, parseTags(html[rel])]));

  // 1. Both pages exist and share the same ordered section ids.
  const present = PAGES.filter((p) => p.file in html);
  for (const p of PAGES) if (!(p.file in html)) fail(1, p.file + ' is missing');
  const idLists = {};
  for (const p of present) {
    idLists[p.file] = tagsOf[p.file].filter((t) => t.name === 'section' && t.attrs.id).map((t) => t.attrs.id);
    if (idLists[p.file].join() !== SECTION_IDS.join()) {
      fail(1, p.file + ' section ids are [' + idLists[p.file].join(', ') + '], expected [' + SECTION_IDS.join(', ') + ']');
    }
  }

  // 2. SEO tags per page.
  for (const p of present) {
    const src = html[p.file];
    const tags = tagsOf[p.file];
    const f = (msg) => fail(2, p.file + ': ' + msg);
    const lang = /<html\s[^>]*\blang="([^"]*)"/i.exec(src)?.[1];
    if (lang !== p.lang) f('lang is ' + lang + ', expected ' + p.lang);
    const h1s = tags.filter((t) => t.name === 'h1').length;
    if (h1s !== 1) f('has ' + h1s + ' h1 elements, expected 1');
    const title = /<title>([^<]*)<\/title>/i.exec(src)?.[1];
    if (title === undefined) f('no title');
    else if ([...decode(title)].length > 65) f('title is ' + [...decode(title)].length + ' characters (max 65)');
    const desc = metaContent(tags, 'name', 'description');
    if (desc === undefined) f('no meta description');
    else if ([...decode(desc)].length < 120 || [...decode(desc)].length > 160) f('description is ' + [...decode(desc)].length + ' characters (need 120 to 160)');
    const canonical = tags.find((t) => t.name === 'link' && t.attrs.rel === 'canonical');
    if (canonical?.attrs.href !== p.url) f('canonical is ' + canonical?.attrs.href + ', expected ' + p.url);
    const alternates = Object.fromEntries(tags.filter((t) => t.name === 'link' && t.attrs.rel === 'alternate' && t.attrs.hreflang).map((t) => [t.attrs.hreflang, t.attrs.href]));
    const wantAlt = { en: ORIGIN + '/', vi: ORIGIN + '/vi/', 'x-default': ORIGIN + '/' };
    for (const [code, href] of Object.entries(wantAlt)) {
      if (alternates[code] !== href) f('hreflang ' + code + ' is ' + alternates[code] + ', expected ' + href);
    }
    const og = (k) => metaContent(tags, 'property', k);
    if (og('og:image') !== ORIGIN + '/assets/social-preview.png') f('og:image is ' + og('og:image') + ', expected an absolute notionray.com URL of social-preview.png');
    if (og('og:url') !== p.url) f('og:url is ' + og('og:url') + ', expected ' + p.url);
    if (og('og:locale') !== p.locale) f('og:locale is ' + og('og:locale') + ', expected ' + p.locale);
    if (og('og:image:width') !== '1280' || og('og:image:height') !== '640') f('og:image:width and og:image:height must be 1280 and 640');
    for (const k of ['og:title', 'og:description', 'og:image:alt']) if (!og(k)) f('no ' + k);
    if (metaContent(tags, 'name', 'twitter:card') !== 'summary_large_image') f('twitter:card must be summary_large_image');
    const ld = jsonLdBlocks(src);
    if (ld.length !== 1) f('has ' + ld.length + ' JSON-LD blocks, expected 1');
    else {
      try {
        if (JSON.parse(ld[0])['@type'] !== 'SoftwareApplication') f('JSON-LD @type must be SoftwareApplication');
      } catch {
        f('JSON-LD does not parse');
      }
    }
  }

  // 3. The three hero buttons.
  for (const p of present) {
    const cta = /<div class="cta">([\s\S]*?)<\/div>/.exec(html[p.file]);
    const hrefs = cta ? parseTags(cta[1]).filter((t) => t.name === 'a').map((t) => t.attrs.href) : [];
    const want = [APP_URL, p.selfHost, STARGAZERS];
    if (hrefs.join(' ') !== want.join(' ')) fail(3, p.file + ': hero buttons are [' + hrefs.join(', ') + '], expected [' + want.join(', ') + ']');
  }

  // 4. The non-affiliation sentence, in the page's language, under the table and in the footer.
  for (const p of present) {
    const text = decode(html[p.file].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
    const count = text.split(p.disclaimer).length - 1;
    if (count < 2) fail(4, p.file + ': the non-affiliation sentence appears ' + count + ' time(s), expected 2');
  }

  // 5, 6, 7 run over every HTML file (404.html included).
  for (const rel of htmlFiles) {
    const src = html[rel];
    const tags = tagsOf[rel];
    const ids = new Set(tags.map((t) => t.attrs.id).filter(Boolean));
    const all = refs(tags);

    // 5. Local references resolve inside dist.
    for (const r of all) {
      if (r.attr === 'content' || hasScheme(r.value)) continue;
      if (r.value === '' || r.value.startsWith('#')) {
        if (r.value.length > 1 && !ids.has(r.value.slice(1))) fail(5, rel + ': ' + r.value + ' has no matching id on the page');
        continue;
      }
      const target = toDistPath(distDir, rel, r.value);
      const inside = target === distDir || target.startsWith(distDir + path.sep);
      let st = inside ? await statOrNull(target) : null;
      if (st && st.isDirectory()) st = await statOrNull(path.join(target, 'index.html'));
      if (!st) fail(5, rel + ': ' + r.attr + ' ' + r.value + ' does not resolve to a file in dist');
    }

    // 6. Hosts and IP literals.
    for (const r of all) {
      if (!hasScheme(r.value)) continue;
      const url = r.value.startsWith('//') ? 'https:' + r.value : r.value;
      const bad = hostAllowed(url);
      if (bad) fail(6, rel + ': ' + r.attr + ' ' + r.value + ' ' + bad);
    }
    for (const block of jsonLdBlocks(src)) {
      for (const m of block.matchAll(/https?:\/\/[^\s"'<>\\)]+/g)) {
        const bad = hostAllowed(m[0]);
        if (bad) fail(6, rel + ': JSON-LD URL ' + m[0] + ' ' + bad);
      }
    }

    // 7. No script, style, external resource.
    for (const t of tags) {
      if (t.name === 'meta' && (t.attrs['http-equiv'] ?? '').toLowerCase() === 'refresh') fail(7, rel + ': <meta http-equiv="refresh"> is not allowed');
      if (t.name === 'script' && t.attrs.type !== 'application/ld+json') fail(7, rel + ': <script> other than JSON-LD');
      if (t.name === 'style') fail(7, rel + ': inline <style> element');
      if ('style' in t.attrs) fail(7, rel + ': style attribute on <' + t.name + '>');
      if (t.name === 'link' && t.attrs.href && hasScheme(t.attrs.href) && !['canonical', 'alternate'].includes(t.attrs.rel)) {
        fail(7, rel + ': external <link rel="' + t.attrs.rel + '"> to ' + t.attrs.href);
      }
      if (['img', 'source', 'video', 'audio', 'iframe', 'embed', 'track'].includes(t.name)) {
        for (const u of [t.attrs.src, ...(t.attrs.srcset ? srcsetUrls(t.attrs.srcset) : [])]) {
          if (u && hasScheme(u)) fail(7, rel + ': external ' + t.name + ' resource ' + u);
        }
      }
    }
  }
  for (const rel of all.filter((f) => f.endsWith('.css'))) {
    const css = await readFile(path.join(distDir, rel), 'utf8');
    if (/@import|@font-face|url\(\s*["']?(https?:)?\/\//i.test(css)) fail(7, rel + ': external resource, @import or @font-face');
  }

  // 6 (continued). No IP literal in any text file.
  for (const rel of all.filter((f) => /\.(html|css|txt|xml)$/.test(f) || f.endsWith('_headers'))) {
    const text = await readFile(path.join(distDir, rel), 'utf8');
    const ipv4 = /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.]*\w)/.test(text);
    const bracketed = /\[[0-9a-f]*:[0-9a-f:.]*\]/i.test(text);
    if (ipv4 || bracketed || (!rel.endsWith('.css') && hasBareIpv6(text))) fail(6, rel + ': contains an IP address literal');
  }

  // 8. Size budgets.
  const sz = await sizes(distDir);
  for (const [rel, bytes] of Object.entries(sz.html)) if (bytes > LIMITS.html) fail(8, rel + ' is ' + bytes + ' bytes (max ' + LIMITS.html + ')');
  if (sz.css > LIMITS.css) fail(8, 'styles.css is ' + sz.css + ' bytes (max ' + LIMITS.css + ')');
  for (const [rel, s] of Object.entries(sz.firstScreen)) {
    if (!s.hasHero) fail(8, rel + ': no hero image (an <img> with fetchpriority="high")');
    if (s.total > LIMITS.firstScreen) fail(8, rel + ': first screen is ' + s.total + ' bytes (max ' + LIMITS.firstScreen + ')');
  }

  return failures;
}

async function main() {
  const srcDir = path.join(HERE, 'src');
  const distDir = path.join(HERE, 'dist');
  await build({ srcDir, distDir, repoRoot: ROOT });
  const failures = await check(distDir);
  const sz = await sizes(distDir);
  console.log('Sizes (bytes):');
  for (const [rel, bytes] of Object.entries(sz.html)) console.log('  ' + rel + ': ' + bytes + ' (max ' + LIMITS.html + ')');
  console.log('  styles.css: ' + sz.css + ' (max ' + LIMITS.css + ')');
  for (const [rel, s] of Object.entries(sz.firstScreen)) {
    console.log('  first screen ' + rel + ': ' + s.total + ' = html ' + s.html + ' + css ' + s.css + ' + hero ' + s.hero + ' (max ' + LIMITS.firstScreen + ')');
  }
  if (failures.length > 0) {
    console.error('\n' + failures.length + ' check failure(s):');
    for (const f of failures) console.error('  ' + f);
    process.exit(1);
  }
  console.log('All checks passed.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
