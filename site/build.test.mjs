// Tests for the checks in build.mjs. Each check is run against a fixture that breaks exactly that rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS, ICONS, SECTION_IDS, build, check, hasBareIpv6 } from './build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GITHUB = 'https://github.com/LEO-Branding/notionray';

const DATA = {
  en: {
    dir: '',
    url: 'https://notionray.com/',
    locale: 'en_US',
    selfHost: GITHUB + '/blob/main/docs/self-hosting.md',
    title: 'NotionRay: open-source, local-first notes',
    desc: 'NotionRay is an open-source Notion alternative: local-first notes on a Yjs CRDT, self-hosted with Docker, with an MCP server for AI agents.',
    sentence: 'NotionRay is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Notion Labs, Inc.',
  },
  vi: {
    dir: 'vi/',
    url: 'https://notionray.com/vi/',
    locale: 'vi_VN',
    selfHost: GITHUB + '/blob/main/docs/self-hosting.vi.md',
    title: 'NotionRay: ghi chú mã nguồn mở, ưu tiên cục bộ',
    desc: 'NotionRay là app mã nguồn mở thay thế Notion: ghi chú ưu tiên cục bộ trên Yjs CRDT, tự host bằng Docker, có MCP server cho AI agent của bạn.',
    sentence: 'NotionRay là dự án mã nguồn mở độc lập, không liên kết với, không được bảo trợ hay xác nhận bởi Notion Labs, Inc.',
  },
};

function pageHtml(lang) {
  const d = DATA[lang];
  const sections = SECTION_IDS.map((id) => '<section id="' + id + '"><h2>' + id + '</h2></section>').join('\n');
  return [
    '<!doctype html>',
    '<html lang="' + lang + '">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>' + d.title + '</title>',
    '<meta name="description" content="' + d.desc + '">',
    '<link rel="canonical" href="' + d.url + '">',
    '<link rel="alternate" hreflang="en" href="https://notionray.com/">',
    '<link rel="alternate" hreflang="vi" href="https://notionray.com/vi/">',
    '<link rel="alternate" hreflang="x-default" href="https://notionray.com/">',
    '<meta property="og:title" content="' + d.title + '">',
    '<meta property="og:description" content="' + d.desc + '">',
    '<meta property="og:url" content="' + d.url + '">',
    '<meta property="og:locale" content="' + d.locale + '">',
    '<meta property="og:image" content="https://notionray.com/assets/social-preview.png">',
    '<meta property="og:image:width" content="1280">',
    '<meta property="og:image:height" content="640">',
    '<meta property="og:image:alt" content="NotionRay">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
    '<link rel="stylesheet" href="/styles.css">',
    '<script type="application/ld+json">{"@context":"https://schema.org","@type":"SoftwareApplication","name":"NotionRay","url":"' + d.url + '","license":"https://www.gnu.org/licenses/agpl-3.0.html","sameAs":"' + GITHUB + '"}</script>',
    '</head>',
    '<body>',
    '<a href="#main">Skip</a>',
    '<main id="main">',
    '<h1>NotionRay</h1>',
    '<div class="cta"><a href="https://app.notionray.com">App</a><a href="' + d.selfHost + '">Self-host</a><a href="' + GITHUB + '/stargazers">Star</a></div>',
    '<picture><source media="(prefers-color-scheme: dark)" srcset="/assets/spec-dark.png"><img src="/assets/spec-light.png" width="1600" height="1000" fetchpriority="high" alt="Spec"></picture>',
    sections,
    '<p>' + d.sentence + '</p>',
    '</main>',
    '<footer><a href="' + GITHUB + '">GitHub</a><a href="https://yjs.dev">Yjs</a><p>' + d.sentence + '</p></footer>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

function baseFiles() {
  return {
    'index.html': pageHtml('en'),
    'vi/index.html': pageHtml('vi'),
    '404.html': '<!doctype html><html lang="en"><head><title>404</title><link rel="stylesheet" href="/styles.css"></head><body><a href="/">Home</a><a href="/vi/">Trang chủ</a></body></html>',
    'styles.css': 'body{margin:0}\n',
    'favicon.svg': '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    'assets/spec-light.png': Buffer.alloc(1000),
    'assets/spec-dark.png': Buffer.alloc(1000),
    'assets/social-preview.png': Buffer.alloc(1000),
  };
}

/** Replaces text in a fixture file and fails loudly when it was not there, so a case cannot pass vacuously. */
function swap(files, rel, from, to) {
  assert.ok(files[rel].includes(from), 'fixture ' + rel + ' does not contain: ' + from);
  files[rel] = files[rel].replace(from, to);
}

async function failuresFor(files) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'site-check-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
      await writeFile(path.join(dir, rel), content);
    }
    return await check(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const failedChecks = (failures) => [...new Set(failures.map((f) => Number(/^check (\d+):/.exec(f)[1])))];

test('the fixture itself passes every check', async () => {
  assert.deepEqual(await failuresFor(baseFiles()), []);
});

const CASES = [
  [1, 'the Vietnamese page is missing (the 404 link to /vi/ breaks too)', (f) => delete f['vi/index.html'], [1, 5]],
  [1, 'a section is missing from the Vietnamese page', (f) => swap(f, 'vi/index.html', '<section id="why"><h2>why</h2></section>', '')],
  [1, 'sections are in a different order', (f) => swap(f, 'vi/index.html', '<section id="demo"><h2>demo</h2></section>\n<section id="why"><h2>why</h2></section>', '<section id="why"><h2>why</h2></section>\n<section id="demo"><h2>demo</h2></section>')],
  [2, 'wrong lang', (f) => swap(f, 'vi/index.html', '<html lang="vi">', '<html lang="en">')],
  [2, 'two h1', (f) => swap(f, 'index.html', '<h1>NotionRay</h1>', '<h1>NotionRay</h1><h1>Again</h1>')],
  [2, 'title over 65 characters', (f) => swap(f, 'index.html', '<title>NotionRay: open-source, local-first notes</title>', '<title>' + 'x'.repeat(66) + '</title>')],
  [2, 'description under 120 characters', (f) => swap(f, 'index.html', 'content="NotionRay is an open-source Notion alternative: local-first notes on a Yjs CRDT, self-hosted with Docker, with an MCP server for AI agents."', 'content="Too short."')],
  [2, 'canonical is relative', (f) => swap(f, 'index.html', '<link rel="canonical" href="https://notionray.com/">', '<link rel="canonical" href="/">')],
  [2, 'no x-default hreflang', (f) => swap(f, 'index.html', '<link rel="alternate" hreflang="x-default" href="https://notionray.com/">', '')],
  [2, 'description over 160 characters', (f) => swap(f, 'index.html', 'content="NotionRay is an open-source Notion alternative: local-first notes on a Yjs CRDT, self-hosted with Docker, with an MCP server for AI agents."', 'content="' + 'x'.repeat(161) + '"')],
  [2, 'og:url points at the other page', (f) => swap(f, 'index.html', '<meta property="og:url" content="https://notionray.com/">', '<meta property="og:url" content="https://notionray.com/vi/">')],
  [2, 'og:locale is the other language', (f) => swap(f, 'index.html', 'content="en_US"', 'content="vi_VN"')],
  [2, 'og:image size is wrong', (f) => swap(f, 'index.html', '<meta property="og:image:width" content="1280">', '<meta property="og:image:width" content="1200">')],
  [2, 'twitter:card is not summary_large_image', (f) => swap(f, 'index.html', 'content="summary_large_image"', 'content="summary"')],
  [2, 'the JSON-LD block is not valid JSON', (f) => swap(f, 'index.html', '"@type":"SoftwareApplication",', '"@type":"SoftwareApplication",,')],
  [2, 'the JSON-LD @type is wrong', (f) => swap(f, 'index.html', '"@type":"SoftwareApplication"', '"@type":"WebSite"')],
  [2, 'og:image is relative', (f) => swap(f, 'index.html', 'content="https://notionray.com/assets/social-preview.png"', 'content="/assets/social-preview.png"')],
  [3, 'the primary button points elsewhere', (f) => swap(f, 'index.html', '<a href="https://app.notionray.com">App</a>', '<a href="https://notionray.com/app">App</a>')],
  [3, 'the Vietnamese page links the English self-hosting guide', (f) => swap(f, 'vi/index.html', 'self-hosting.vi.md', 'self-hosting.md')],
  [4, 'the Vietnamese page carries the English sentence', (f) => { f['vi/index.html'] = f['vi/index.html'].split(DATA.vi.sentence).join(DATA.en.sentence); }],
  [4, 'the sentence is missing from the footer', (f) => swap(f, 'index.html', '<footer><a href="' + GITHUB + '">GitHub</a><a href="https://yjs.dev">Yjs</a><p>' + DATA.en.sentence + '</p></footer>', '<footer></footer>')],
  [5, 'a local link points at a missing file', (f) => swap(f, 'index.html', '<a href="#main">Skip</a>', '<a href="/nope.html">Skip</a>')],
  [5, 'a root-absolute image is missing', (f) => { delete f['assets/spec-dark.png']; }],
  [5, 'a fragment has no target', (f) => swap(f, 'index.html', '<a href="#main">Skip</a>', '<a href="#nowhere">Skip</a>')],
  [6, 'a host outside the allow-list', (f) => swap(f, 'index.html', '<a href="https://yjs.dev">Yjs</a>', '<a href="https://example.com/x">x</a>')],
  [6, 'a GitHub link outside the repository', (f) => swap(f, 'index.html', '<a href="https://yjs.dev">Yjs</a>', '<a href="https://github.com/someone-else/repo">x</a>')],
  [6, 'an IP literal in a link', (f) => swap(f, 'index.html', '<a href="https://yjs.dev">Yjs</a>', '<a href="https://203.0.113.7/x">x</a>')],
  [6, 'an IPv4 address in the page text', (f) => swap(f, 'index.html', '<p>' + DATA.en.sentence + '</p>\n</main>', '<p>' + DATA.en.sentence + '</p><p>203.0.113.7</p>\n</main>')],
  [6, 'an IPv4 address in an HTML comment', (f) => swap(f, 'index.html', '</body>', '<!-- staging 203.0.113.7 --></body>')],
  [6, 'an IPv4 address in robots.txt', (f) => { f['robots.txt'] = 'User-agent: *\nAllow: /\n# 203.0.113.7\n'; }],
  [6, 'an IPv4 address in _headers', (f) => { f['_headers'] = '/*\n  X-Origin: 203.0.113.7\n'; }],
  [6, 'a bracketed IPv6 address in the page text', (f) => swap(f, 'index.html', '</body>', '<p>[2001:db8::1]</p></body>')],
  [6, 'a bracketed IPv6 address that the bare pattern cannot see ([::])', (f) => swap(f, 'index.html', '</body>', '<p>listen [::]</p></body>')],
  [6, 'a bare IPv6 address in the page text', (f) => swap(f, 'index.html', '</body>', '<p>server 2001:db8::1</p></body>')],
  [6, 'a bare IPv6 address in robots.txt', (f) => { f['robots.txt'] = '# 2001:db8:85a3:0:0:8a2e:370:7334\n'; }],
  [6, 'a bad host in the JSON-LD block', (f) => swap(f, 'index.html', '"sameAs":"' + GITHUB + '"', '"sameAs":"https://evil.example/x"')],
  [7, 'a script', (f) => swap(f, 'index.html', '</body>', '<script>var a = 1;</script></body>')],
  [7, 'an inline style element', (f) => swap(f, 'index.html', '</head>', '<style>a{color:red}</style></head>')],
  [7, 'a style attribute', (f) => swap(f, 'index.html', '<p>' + DATA.en.sentence + '</p>\n</main>', '<p style="color:red">' + DATA.en.sentence + '</p>\n</main>')],
  [7, 'an external stylesheet', (f) => swap(f, 'index.html', '<link rel="stylesheet" href="/styles.css">', '<link rel="stylesheet" href="https://yjs.dev/x.css">')],
  [7, 'an @import in the stylesheet', (f) => { f['styles.css'] = '@import "x.css";\n'; }],
  [7, 'an @font-face in the stylesheet', (f) => { f['styles.css'] = '@font-face{font-family:x;src:url(f.woff2)}\n'; }],
  [7, 'a font loaded over https from the stylesheet', (f) => { f['styles.css'] = 'a{background:url(https://yjs.dev/f.woff2)}\n'; }],
  [7, 'a protocol-relative url() in the stylesheet', (f) => { f['styles.css'] = 'a{background:url(//yjs.dev/a.png)}\n'; }],
  [7, 'an external image on an allowed host', (f) => swap(f, 'index.html', '</main>', '<img src="https://yjs.dev/x.png" width="1" height="1" alt=""></main>')],
  [7, 'an external image in a srcset', (f) => swap(f, 'index.html', 'srcset="/assets/spec-dark.png"', 'srcset="https://yjs.dev/x.png 1x"')],
  [7, 'a meta refresh to another host', (f) => swap(f, 'index.html', '</head>', '<meta http-equiv="refresh" content="0;url=https://example.com"></head>')],
  [7, 'a meta refresh to the same site', (f) => swap(f, 'index.html', '</head>', '<meta http-equiv="refresh" content="5"></head>')],
  [8, 'an HTML file over 30 KB', (f) => swap(f, '404.html', '</body>', '<!--' + 'x'.repeat(31000) + '--></body>')],
  [8, 'a stylesheet over 20 KB', (f) => { f['styles.css'] = '/*' + 'x'.repeat(21000) + '*/'; }],
  [8, 'a first screen over 300 KB', (f) => { f['assets/spec-light.png'] = Buffer.alloc(310000); }],
];

for (const [n, label, mutate, expected = [n]] of CASES) {
  test('check ' + n + ': ' + label, async () => {
    const files = baseFiles();
    await mutate(files);
    const failures = await failuresFor(files);
    assert.deepEqual(failedChecks(failures), expected, failures.join('\n'));
  });
}

test('hasBareIpv6 flags IPv6 literals', () => {
  for (const s of ['2001:db8::1', 'at fe80::1 now', '::1', '2001:db8:85a3:0:0:8a2e:370:7334', '(2001:DB8::)']) assert.equal(hasBareIpv6(s), true, s);
});

test('hasBareIpv6 ignores times, ids, URLs and CSS-like text', () => {
  for (const s of ['12:30', 'at 12:30:45 today', 'https://notionray.com/', 'a:not(.b)', 'ab:cd', 'id="a:b"', 'std::string', 'color:#fff;margin:0 auto', 'Mon, 21 Dec 2026 10:00:00 GMT', 'a::before']) assert.equal(hasBareIpv6(s), false, s);
});

test('check 6: times and CSS pseudo selectors do not trip the IP rule', async () => {
  const files = baseFiles();
  swap(files, 'index.html', '</body>', '<p>Open 12:30 to 18:45, a:hover</p></body>');
  files['styles.css'] = 'a::before{content:""}a:not(.x){color:red}\n';
  assert.deepEqual(await failuresFor(files), []);
});

test('the real site/src builds with no failures', async () => {
  const dist = await mkdtemp(path.join(os.tmpdir(), 'site-real-'));
  try {
    await build({ srcDir: path.join(ROOT, 'site', 'src'), distDir: dist, repoRoot: ROOT });
    assert.deepEqual(await check(dist), []);
  } finally {
    await rm(dist, { recursive: true, force: true });
  }
});

test('both pages show the second brain, the prompt library and YouTube dubbing as app screenshots in #spotlight', async () => {
  const images = ['graph.webp', 'prompt-library.webp', 'dubbing.webp'];
  // The workspace in the screenshots is made up and the dub uses a CC BY film; both must be said on the page.
  const note = {
    'index.html': ['made-up demo workspace', 'Tears of Steel</i> © Blender Foundation', 'CC BY 3.0', 'World Economic Forum'],
    [path.join('vi', 'index.html')]: ['dữ liệu là bịa', 'Tears of Steel</i> © Blender Foundation', 'CC BY 3.0', 'World Economic Forum'],
  };
  for (const file of Object.keys(note)) {
    const html = await readFile(path.join(ROOT, 'site', 'src', file), 'utf8');
    const section = html.match(/<section id="spotlight"[\s\S]*?<\/section>/);
    assert.ok(section, file + ' has no #spotlight section');
    assert.doesNotMatch(section[0], /feature-|Illustration|minh hoạ/, file + ': #spotlight still points at the old illustrations');
    for (const name of images) {
      const fig = section[0].match(new RegExp('<figure class="win art">((?:(?!</figure>)[\\s\\S])*<img src="/assets/' + name.replace('.', '\\.') + '"[^>]*>)</figure>'));
      assert.ok(fig, file + ' #spotlight does not show ' + name + ' inside an app window frame');
      assert.match(fig[1], /<div class="wbar" aria-hidden="true">/, file + ': ' + name + ' frame has no window bar');
      const img = fig[1].match(/<img [^>]*>/)[0];
      assert.match(img, /loading="lazy"/, file + ': ' + name + ' is below the fold and must be lazy');
      assert.match(img, /width="1600" height="\d+"/, file + ': ' + name + ' needs explicit dimensions');
      assert.match(img, /alt="[^"]{60,}"/, file + ': ' + name + ' needs an alt that describes the screen');
    }
    for (const part of note[file]) assert.ok(section[0].includes(part), file + ': #spotlight note lacks "' + part + '"');
    // Each screenshot is backed by the same page in the public demo workspace, so a visitor can check it is real.
    const demo = 'https://app.notionray.com/p/notionray-demo-workspace';
    const rows = section[0].match(/<article class="row">[\s\S]*?<\/article>/g) ?? [];
    assert.equal(rows.length, 3, file + ': #spotlight should have three rows');
    for (const row of rows) assert.match(row, new RegExp('<a class="b3" href="' + demo + '/[0-9a-f-]{36}">'), file + ': a #spotlight row does not link to its demo page');
    assert.ok(section[0].includes('<a href="' + demo + '">'), file + ': #spotlight note does not link to the demo workspace');
    // The dubbing row opens the clip dubbed in every local voice, so a visitor can switch voices.
    assert.ok(rows[2].includes(demo + '/94b218b9-4890-45d8-a625-b8a7e39e3b16"'), file + ': the dubbing row does not open the five-voice clip');
  }
  for (const name of images) assert.ok(ASSETS.includes(name), name + ' is not copied by build()');
});

test('build() copies the docs/assets images and the two public icons', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'site-build-'));
  try {
    await mkdir(path.join(tmp, 'src'));
    await writeFile(path.join(tmp, 'src', 'index.html'), '<!doctype html>');
    await build({ srcDir: path.join(tmp, 'src'), distDir: path.join(tmp, 'dist'), repoRoot: ROOT });
    for (const name of ASSETS) assert.ok((await stat(path.join(tmp, 'dist', 'assets', name))).size > 0, name);
    for (const name of ICONS) assert.ok((await stat(path.join(tmp, 'dist', name))).size > 0, name);
    assert.equal(ASSETS.length, 9);
    assert.equal(ICONS.length, 2);
    assert.equal((await readFile(path.join(tmp, 'dist', 'index.html'), 'utf8')), '<!doctype html>');
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
