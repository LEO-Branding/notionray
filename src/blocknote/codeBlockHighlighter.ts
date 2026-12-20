import type { HighlighterGeneric } from '@shikijs/types';

// ---------------------------------------------------------------------------
// TÔ MÀU CÚ PHÁP CHO CODE BLOCK — toàn bộ Shiki nằm SAU `import()` động.
//
// RÀNG BUỘC BUNDLE (lý do file này tồn tại tách rời): `schema.ts` nằm trên
// đường import của ENTRY chunk — đã đo trên `dist/` thật, entry chứa cả
// `@blocknote/core` lẫn ProseMirror. Trần entry là 280.000 B gzip
// (`src/bundleEntrySize.test.ts`) và số đo trước thay đổi này đã là ~240.000 B,
// tức chỉ còn ~40.000 B dư. Import TĨNH `@shikijs/core` (12,3 KB gzip) cộng
// engine cộng theme vào entry là ăn gần hết khoản dư đó mà KHÔNG ai được lợi:
// người dùng không mở trang có code block vẫn phải tải.
//
// Nên: `schema.ts` chỉ giữ một hàm `createHighlighter` gọi `import()` tới file
// này; file này lại chỉ `import()` Shiki bên trong thân hàm. Kết quả: entry
// không đổi, còn engine + theme + grammar rơi vào chunk lazy, tải lần đầu khi
// một code block thật sự được render. Đây đúng pattern lazy-load mà dự án đã
// dùng cho mermaid và chart.js.
//
// BlockNote gọi hàm này ĐÚNG MỘT LẦN cho cả ứng dụng: `lazyShikiPlugin`
// (@blocknote/core, blocks/Code/shiki.ts) cache promise vào
// `globalThis[Symbol.for('blocknote.shikiHighlighterPromise')]`. Không cần tự
// memo hoá ở đây.
//
// MỖI GRAMMAR LÀ MỘT CHUNK RIÊNG: bản đồ dưới đây phải là literal tĩnh với
// `import()` viết thẳng chuỗi đường dẫn — bundler chỉ tách được chunk khi nhìn
// thấy chuỗi literal. Sinh bằng vòng lặp (`import('@shikijs/langs-precompiled/'
// + id)`) sẽ khiến Vite gộp TOÀN BỘ ~360 grammar vào một chunk khổng lồ. Đã
// ghim bằng test đọc `dist/` thật.
//
// BlockNote tự gọi `highlighter.loadLanguage(<id>)` đúng lúc một ngôn ngữ lần
// đầu xuất hiện trong tài liệu, nên mở trang có code block PowerShell chỉ tải
// grammar PowerShell.
// ---------------------------------------------------------------------------

/** Tên theme nội bộ; không hiện ra UI, chỉ để Shiki tra cứu. */
export const CSS_VARIABLES_THEME = 'notion-test-css-variables';

// Bản đồ id ngôn ngữ -> loader grammar. PHẢI khớp 1-1 với
// `SUPPORTED_CODE_LANGUAGES` trong `codeLanguages.ts` (trừ `text`, vốn được
// BlockNote xử lý riêng là "không tô màu") — có test ghim hai bên khớp nhau.
const GRAMMAR_LOADERS = {
  bash: () => import('@shikijs/langs-precompiled/bash'),
  c: () => import('@shikijs/langs-precompiled/c'),
  cpp: () => import('@shikijs/langs-precompiled/cpp'),
  csharp: () => import('@shikijs/langs-precompiled/csharp'),
  clojure: () => import('@shikijs/langs-precompiled/clojure'),
  css: () => import('@shikijs/langs-precompiled/css'),
  dart: () => import('@shikijs/langs-precompiled/dart'),
  diff: () => import('@shikijs/langs-precompiled/diff'),
  dockerfile: () => import('@shikijs/langs-precompiled/dockerfile'),
  elixir: () => import('@shikijs/langs-precompiled/elixir'),
  erlang: () => import('@shikijs/langs-precompiled/erlang'),
  fsharp: () => import('@shikijs/langs-precompiled/fsharp'),
  go: () => import('@shikijs/langs-precompiled/go'),
  graphql: () => import('@shikijs/langs-precompiled/graphql'),
  groovy: () => import('@shikijs/langs-precompiled/groovy'),
  haskell: () => import('@shikijs/langs-precompiled/haskell'),
  html: () => import('@shikijs/langs-precompiled/html'),
  ini: () => import('@shikijs/langs-precompiled/ini'),
  java: () => import('@shikijs/langs-precompiled/java'),
  javascript: () => import('@shikijs/langs-precompiled/javascript'),
  json: () => import('@shikijs/langs-precompiled/json'),
  jsonc: () => import('@shikijs/langs-precompiled/jsonc'),
  jsx: () => import('@shikijs/langs-precompiled/jsx'),
  julia: () => import('@shikijs/langs-precompiled/julia'),
  kotlin: () => import('@shikijs/langs-precompiled/kotlin'),
  latex: () => import('@shikijs/langs-precompiled/latex'),
  less: () => import('@shikijs/langs-precompiled/less'),
  lua: () => import('@shikijs/langs-precompiled/lua'),
  makefile: () => import('@shikijs/langs-precompiled/makefile'),
  markdown: () => import('@shikijs/langs-precompiled/markdown'),
  mdx: () => import('@shikijs/langs-precompiled/mdx'),
  nginx: () => import('@shikijs/langs-precompiled/nginx'),
  'objective-c': () => import('@shikijs/langs-precompiled/objective-c'),
  ocaml: () => import('@shikijs/langs-precompiled/ocaml'),
  perl: () => import('@shikijs/langs-precompiled/perl'),
  php: () => import('@shikijs/langs-precompiled/php'),
  powershell: () => import('@shikijs/langs-precompiled/powershell'),
  prisma: () => import('@shikijs/langs-precompiled/prisma'),
  protobuf: () => import('@shikijs/langs-precompiled/protobuf'),
  python: () => import('@shikijs/langs-precompiled/python'),
  r: () => import('@shikijs/langs-precompiled/r'),
  regexp: () => import('@shikijs/langs-precompiled/regexp'),
  ruby: () => import('@shikijs/langs-precompiled/ruby'),
  rust: () => import('@shikijs/langs-precompiled/rust'),
  sass: () => import('@shikijs/langs-precompiled/sass'),
  scala: () => import('@shikijs/langs-precompiled/scala'),
  scss: () => import('@shikijs/langs-precompiled/scss'),
  solidity: () => import('@shikijs/langs-precompiled/solidity'),
  sql: () => import('@shikijs/langs-precompiled/sql'),
  svelte: () => import('@shikijs/langs-precompiled/svelte'),
  swift: () => import('@shikijs/langs-precompiled/swift'),
  terraform: () => import('@shikijs/langs-precompiled/terraform'),
  toml: () => import('@shikijs/langs-precompiled/toml'),
  tsx: () => import('@shikijs/langs-precompiled/tsx'),
  typescript: () => import('@shikijs/langs-precompiled/typescript'),
  vue: () => import('@shikijs/langs-precompiled/vue'),
  wasm: () => import('@shikijs/langs-precompiled/wasm'),
  xml: () => import('@shikijs/langs-precompiled/xml'),
  yaml: () => import('@shikijs/langs-precompiled/yaml'),
  zig: () => import('@shikijs/langs-precompiled/zig'),} as const;

/**
 * Dựng highlighter Shiki cho code block.
 *
 * VÌ SAO DÙNG `createCssVariablesTheme` THAY VÌ MỘT THEME CÓ SẴN
 * (github-light/github-dark): BlockNote KHÔNG có đường truyền theme sáng/tối
 * song song. `lazyShikiPlugin` gọi `createParser(highlighter)` KHÔNG kèm
 * options, nên `prosemirror-highlight/shiki` rơi vào nhánh mặc định
 * `{ theme: highlighter.getLoadedThemes()[0] }` — luôn là theme ĐẦU TIÊN, cố
 * định từ lúc dựng và không đổi theo dark-mode của app. Nạp 2 theme cũng vô
 * ích: theme thứ hai không bao giờ được dùng.
 *
 * Theme "css variables" giải đúng nút thắt đó: mọi màu token phát ra dưới dạng
 * `var(--shiki-token-*)` thay vì mã hex chết, nên việc chọn màu chuyển hẳn sang
 * CSS — nơi app vốn đã có cơ chế sáng/tối. Bảng 13 biến được định nghĩa cho cả
 * hai chế độ trong `blocknote-overrides.css`.
 *
 * `createJavaScriptRegexEngine` (không phải Oniguruma/WASM): grammar dùng ở đây
 * là bản `@shikijs/langs-precompiled` đã biên dịch sẵn regex sang cú pháp
 * JavaScript, nên không cần nạp WASM ~500 KB.
 */
export async function createCodeBlockHighlighter(): Promise<HighlighterGeneric<string, string>> {
  const [{ createBundledHighlighter, createCssVariablesTheme }, { createJavaScriptRegexEngine }] =
    await Promise.all([import('@shikijs/core'), import('@shikijs/engine-javascript')]);

  const createHighlighter = createBundledHighlighter<keyof typeof GRAMMAR_LOADERS, never>({
    langs: GRAMMAR_LOADERS,
    // Bản đồ theme để RỖNG có chủ đích: theme của ta được dựng tại chỗ ngay
    // dưới đây và truyền thẳng vào `createHighlighter` dưới dạng OBJECT, nên
    // không có gì để tra cứu theo tên trong bundle.
    themes: {},
    engine: () => createJavaScriptRegexEngine(),
  });

  return createHighlighter({
    themes: [createCssVariablesTheme({ name: CSS_VARIABLES_THEME, variablePrefix: '--shiki-' })],
    // Không nạp sẵn ngôn ngữ nào: BlockNote tự `loadLanguage` theo nhu cầu.
    langs: [],
  }) as Promise<HighlighterGeneric<string, string>>;
}

/** @internal chỉ để test ghim bản đồ loader khớp với danh sách ngôn ngữ. */
export const GRAMMAR_LOADER_IDS = Object.keys(GRAMMAR_LOADERS);
