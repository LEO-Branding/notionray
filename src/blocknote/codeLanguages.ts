import type { CodeBlockOptions } from '@blocknote/core';

// ---------------------------------------------------------------------------
// NGUỒN CHÂN LÝ DUY NHẤT cho tập ngôn ngữ code block.
//
// File này CỐ Ý chỉ chứa CHUỖI — không import gì từ `@shikijs/*`. Lý do là ràng
// buộc bundle thật, không phải sạch sẽ hình thức: `schema.ts` nằm trên đường
// import của entry chunk (đã đo: entry chứa cả `@blocknote/core` lẫn
// ProseMirror), nên bất cứ thứ gì file này import TĨNH cũng rơi thẳng vào entry.
// Grammar và engine của Shiki được nạp qua `import()` động trong
// `codeBlockHighlighter.ts` — xem giải thích đầy đủ ở đó.
//
// `supportedLanguages` phục vụ HAI việc trong @blocknote/core 0.52.1:
//  1. Mở cổng `if (options.supportedLanguages)` trong `createCodeBlockSpec` —
//     cổng duy nhất khiến `<select>` chọn ngôn ngữ được render.
//  2. Là bảng tra của `getLanguageId(options, name)`: nhãn fence gõ tay
//     (```py + space) và `<select>` đều giải qua đây; nhãn không tra được thì
//     giữ nguyên văn và KHÔNG được tô màu.
//
// ID KHÔNG ĐƯỢC ĐỔI TUỲ TIỆN: `props.language` của mọi code block đã lưu là một
// trong các id này. Đổi `bash` thành `shellscript` (như bản mặc định của
// @blocknote/code-block dùng) sẽ làm mọi code block bash đã lưu rơi ra ngoài
// danh sách và hiện `<select>` trống. Bảy id đầu tiên của dự án —
// javascript, typescript, python, bash, json, html, css — vì thế được GIỮ
// NGUYÊN VĂN khi mở rộng danh sách.
//
// CỐ Ý KHÔNG có `mermaid` và `chart` trong danh sách này, dù Shiki có grammar
// mermaid: hai nhãn đó là NHÃN FENCE CUSTOM của F018/F019, phải rơi vào nhánh
// "giữ nguyên văn" của `getLanguageId` thì `markdownImport.ts` và hook `parse`
// trong `schema.ts` mới đổi được chúng thành custom block. Đưa vào đây là mở
// đường cho một mục "Mermaid" trong dropdown code block chạy song song (và mâu
// thuẫn) với block Mermaid thật trong slash menu.
//
// THỨ TỰ = thứ tự `<option>` người dùng thấy: "Plain Text" đứng đầu vì nó là
// giá trị trung tính (và là `propSchema.language.default`), phần còn lại sắp
// theo TÊN HIỂN THỊ để dò trong danh sách ~60 mục không phải đọc từ đầu.
//
// Mỗi id ở đây PHẢI có một loader grammar tương ứng trong
// `codeBlockHighlighter.ts` — có test ghim hai bên khớp nhau, vì thiếu loader
// thì ngôn ngữ vẫn chọn được nhưng im lặng không tô màu.
// ---------------------------------------------------------------------------

export const SUPPORTED_CODE_LANGUAGES = {
  text: { name: 'Plain Text', aliases: ['txt', 'plain', 'plaintext'] },
  bash: { name: 'Bash', aliases: ['sh', 'shell', 'zsh'] },
  c: { name: 'C' },
  csharp: { name: 'C#', aliases: ['cs', 'c#'] },
  cpp: { name: 'C++', aliases: ['c++', 'cc'] },
  clojure: { name: 'Clojure', aliases: ['clj'] },
  css: { name: 'CSS' },
  dart: { name: 'Dart' },
  diff: { name: 'Diff' },
  dockerfile: { name: 'Dockerfile', aliases: ['docker'] },
  elixir: { name: 'Elixir', aliases: ['ex'] },
  erlang: { name: 'Erlang', aliases: ['erl'] },
  fsharp: { name: 'F#', aliases: ['fs', 'f#'] },
  go: { name: 'Go', aliases: ['golang'] },
  graphql: { name: 'GraphQL', aliases: ['gql'] },
  groovy: { name: 'Groovy' },
  haskell: { name: 'Haskell', aliases: ['hs'] },
  html: { name: 'HTML' },
  ini: { name: 'INI', aliases: ['properties'] },
  java: { name: 'Java' },
  javascript: { name: 'JavaScript', aliases: ['js'] },
  json: { name: 'JSON' },
  jsonc: { name: 'JSON with Comments' },
  jsx: { name: 'JSX' },
  julia: { name: 'Julia', aliases: ['jl'] },
  kotlin: { name: 'Kotlin', aliases: ['kt', 'kts'] },
  latex: { name: 'LaTeX', aliases: ['tex'] },
  less: { name: 'Less' },
  lua: { name: 'Lua' },
  makefile: { name: 'Makefile', aliases: ['make'] },
  markdown: { name: 'Markdown', aliases: ['md'] },
  mdx: { name: 'MDX' },
  nginx: { name: 'Nginx' },
  'objective-c': { name: 'Objective-C', aliases: ['objc'] },
  ocaml: { name: 'OCaml' },
  perl: { name: 'Perl', aliases: ['pl'] },
  php: { name: 'PHP' },
  powershell: { name: 'PowerShell', aliases: ['ps', 'ps1', 'pwsh'] },
  prisma: { name: 'Prisma' },
  protobuf: { name: 'Protocol Buffers', aliases: ['proto'] },
  python: { name: 'Python', aliases: ['py'] },
  r: { name: 'R' },
  regexp: { name: 'RegExp', aliases: ['regex'] },
  ruby: { name: 'Ruby', aliases: ['rb'] },
  rust: { name: 'Rust', aliases: ['rs'] },
  sass: { name: 'Sass' },
  scala: { name: 'Scala' },
  scss: { name: 'SCSS' },
  solidity: { name: 'Solidity', aliases: ['sol'] },
  sql: { name: 'SQL' },
  svelte: { name: 'Svelte' },
  swift: { name: 'Swift' },
  terraform: { name: 'Terraform', aliases: ['tf', 'hcl'] },
  toml: { name: 'TOML' },
  tsx: { name: 'TSX' },
  typescript: { name: 'TypeScript', aliases: ['ts'] },
  vue: { name: 'Vue' },
  wasm: { name: 'WebAssembly' },
  xml: { name: 'XML' },
  yaml: { name: 'YAML', aliases: ['yml'] },
  zig: { name: 'Zig' },
} satisfies NonNullable<CodeBlockOptions['supportedLanguages']>;

export type SupportedCodeLanguage = keyof typeof SUPPORTED_CODE_LANGUAGES;
