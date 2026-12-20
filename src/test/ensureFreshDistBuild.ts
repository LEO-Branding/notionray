import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

// Logic "đảm bảo dist/assets/*.js tồn tại và tươi" cho test kích thước bundle — TÁCH RIÊNG
// khỏi `src/blocknote/codeBlockLanguages.test.tsx` để chạy qua
// `test.globalSetup` của vitest (xem `src/test/globalSetupDist.ts` +
// `vite.config.ts`) thay vì trong `beforeAll` của một file test.
//
// WHY tách (đọc kèm giải thích ĐẦY ĐỦ + số đo chính trong vite.config.ts):
// giả thuyết BAN ĐẦU là "npx vite build (~15s, CPU-bound) chạy trong
// `beforeAll` của một worker, cạnh tranh CPU với các worker khác đang mount
// BlockNote thật (Editor.test.tsx, blocknote-overrides.css.test.tsx)". Đã ĐO
// và giả thuyết này chỉ đúng MỘT PHẦN: khi dist/ đã tươi (không build gì cả),
// hai test đó VẪN chạy 4493-4938ms dưới `maxWorkers` mặc định của vitest —
// tức nguyên nhân CHÍNH là oversubscription của pool fork (mặc định 15 worker
// trên máy đo chỉ có 8 lõi vật lý), không riêng gì tiến trình build. Root fix
// thật sự là `test.maxWorkers` trong vite.config.ts.
//
// Việc tách sang globalSetup ở ĐÂY vẫn có giá trị: khi build THẬT SỰ phải
// chạy (dist/ thiếu/cũ), nó là một tiến trình con CPU-bound ~15s — để trong
// `beforeAll` sẽ cộng dồn CÙNG LÚC với áp lực oversubscription của các worker
// khác, làm mọi thứ chậm thêm. Đã đo: cùng cấu hình `maxWorkers` đã hạ,
// Editor.test.tsx/blocknote-overrides.css.test.tsx còn 2448-2552ms khi dist/
// tươi (không build) so với 2448-2686ms khi dist/ phải build lại qua
// globalSetup — tức việc tách KHÔNG làm chậm thêm hai test đó, trong khi để
// build cạnh tranh trong beforeAll (thiết kế cũ) đẩy chúng lên tới 4938ms.
// `test.globalSetup` chạy trong tiến trình chính của vitest, TRƯỚC khi bất kỳ
// worker test nào được spawn, nên build (nếu cần) không còn chồng lấn với bất
// kỳ worker test nào khác.
const DIR = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.join(DIR, '..', '..')
export const DIST_ASSETS_DIR = path.join(REPO_ROOT, 'dist', 'assets')

/** Đường dẫn tuyệt đối tới mọi file JS trong dist/assets (rỗng nếu chưa từng build). */
export function listDistBundleFiles(): string[] {
  if (!existsSync(DIST_ASSETS_DIR)) return []
  return readdirSync(DIST_ASSETS_DIR)
    .filter((name) => name.endsWith('.js'))
    .map((name) => path.join(DIST_ASSETS_DIR, name))
}

/** File JS đã bundle trong dist/assets, kèm kích thước thật trên đĩa. */
export function readDistBundles(): Array<{ name: string; code: string; bytes: number }> {
  return listDistBundleFiles().map((filePath) => ({
    name: path.basename(filePath),
    code: readFileSync(filePath, 'utf8'),
    // statSync chứ không Buffer.byteLength(code): AC2 nói "kích thước
    // dist/assets/*.js" — tức byte trên đĩa, không phải byte sau khi decode.
    bytes: statSync(filePath).size,
  }))
}

/**
 * File trong `src/` KHÔNG bao giờ vào bundle nên đổi chúng không làm dist cũ đi.
 *
 * WHY loại trừ: `vite build` chỉ đi từ entry `index.html` -> `src/main.tsx`, nên
 * `*.test.ts(x)` và toàn bộ `src/test/` (setup + polyfill của vitest, và chính
 * module ensureFreshDistBuild.ts này) nằm ngoài đồ thị. Nếu tính chúng vào mốc
 * stale thì MỌI lần sửa test — tức mọi vòng lặp TDD bình thường — đều kích
 * hoạt rebuild ~15s vô nghĩa, đúng thứ mà cơ chế "chỉ build khi thiếu/stale"
 * sinh ra để tránh. Đã đo: full suite ~10s khi dist tươi so với ~25-27s khi
 * phải build lại.
 */
function isBundleIrrelevant(fullPath: string): boolean {
  const relative = path.relative(REPO_ROOT, fullPath).split(path.sep).join('/')
  return /\.test\.tsx?$/.test(relative) || relative.startsWith('src/test/')
}

/** mtime mới nhất trong một cây thư mục, bỏ qua file không vào bundle (0 nếu không tồn tại). */
function newestMtimeInDir(dir: string): number {
  if (!existsSync(dir)) return 0
  let newest = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (isBundleIrrelevant(full)) continue
    newest = Math.max(newest, entry.isDirectory() ? newestMtimeInDir(full) : statSync(full).mtimeMs)
  }
  return newest
}

/**
 * mtime mới nhất của các INPUT quyết định nội dung bundle.
 *
 * CẢNH BÁO PHẠM VI: danh sách dưới đây là XẤP XỈ CÓ CHỦ ĐÍCH, KHÔNG phải đồ thị
 * input đầy đủ của `vite build`. Đồ thị thật gồm cả nội dung từng file trong
 * `node_modules/` (hàng trăm nghìn file — quét mtime toàn bộ sẽ đắt hơn chính
 * lần build mà nó định tránh), plugin của vite, biến môi trường truyền từ shell,
 * v.v. Ta cố tình chỉ theo dõi những input ĐỔI THƯỜNG XUYÊN trong vòng lặp phát
 * triển bình thường. Hệ quả phải chấp nhận: một thay đổi ngoài danh sách này có
 * thể để lại `dist/` cũ mà không bị phát hiện — khi nghi ngờ, xoá `dist/` để ép
 * build lại từ đầu.
 */
function newestSourceMtime(): number {
  const rootFiles = [
    'index.html',
    'vite.config.ts',
    'package.json',
    'package-lock.json',
    // Bản kê những gì THỰC SỰ đang nằm trong node_modules — npm ghi lại mỗi lần
    // cài. Cần vì `package-lock.json` một mình không đủ: `npm ci` cài lại từ
    // đúng lock đó KHÔNG đổi mtime của lock, nhưng có thể thay toàn bộ cây
    // dependency (vd sau khi xoá node_modules, hoặc đổi nhánh rồi cài lại) —
    // tức bundle đổi mà mọi mốc khác đứng yên.
    'node_modules/.package-lock.json',
    // tsconfig*.json: liệt kê động vì repo có nhiều biến thể (app/node/base).
    ...readdirSync(REPO_ROOT).filter((name) => /^tsconfig.*\.json$/.test(name)),
    // `.env*` được vite đọc để thay `import.meta.env.*` lúc build, và `public/`
    // được copy nguyên vào dist — cả hai đều là input thật của `vite build`.
    ...readdirSync(REPO_ROOT).filter((name) => name.startsWith('.env')),
  ]
  const newestRootFile = rootFiles.reduce((newest, name) => {
    const full = path.join(REPO_ROOT, name)
    return existsSync(full) ? Math.max(newest, statSync(full).mtimeMs) : newest
  }, 0)

  return Math.max(
    newestRootFile,
    newestMtimeInDir(path.join(REPO_ROOT, 'src')),
    newestMtimeInDir(path.join(REPO_ROOT, 'public')),
  )
}

/**
 * Tên file JS mà `dist/index.html` khai là ENTRY (`<script type="module" src>`).
 * `null` nếu không có index.html hoặc không tìm thấy thẻ script nào.
 */
export function distEntryBundleName(): string | null {
  const indexHtmlPath = path.join(REPO_ROOT, 'dist', 'index.html')
  if (!existsSync(indexHtmlPath)) return null
  const match = /<script[^>]*\ssrc="\/assets\/([^"]+\.js)"/.exec(readFileSync(indexHtmlPath, 'utf8'))
  return match ? match[1] : null
}

/** Như `distEntryBundleName` nhưng cho entry thứ hai (`dist/public.html`). */
export function distPublicEntryBundleName(): string | null {
  const htmlPath = path.join(REPO_ROOT, 'dist', 'public.html')
  if (!existsSync(htmlPath)) return null
  const match = /<script[^>]*\ssrc="\/assets\/([^"]+\.js)"/.exec(readFileSync(htmlPath, 'utf8'))
  return match ? match[1] : null
}

/**
 * Mọi chunk mà trình duyệt PHẢI tải trước khi một entry chạy: chính nó cộng bao
 * đóng của các import TĨNH, đệ quy.
 *
 * WHY không đo mỗi file entry: rollup tách code theo cụm module, nên thứ bị kéo
 * vào đồ thị tĩnh thường hạ cánh ở một chunk KHÁC mang tên một module vô hại. Đo
 * riêng entry thì con số nhỏ đi mà lượng tải thật không đổi — đúng cách gate
 * `bundleEntrySize` từng xanh trong khi @blocknote/core + prosemirror nằm nguyên
 * trong đường tải đầu tiên, chỉ là ở chunk bên cạnh.
 *
 * WHY ở đây chứ không trong một file test: CẢ HAI entry của repo (app và trang
 * công khai) cần đúng phép đo này, và hai bản sao sẽ lệch nhau lặng lẽ — cùng lý
 * do `distEntryBundleName` sống ở đây thay vì mỗi test tự viết regex.
 *
 * `import(...)` động KHÔNG tính, đó chính là cơ chế hoãn mà bài toán này dùng —
 * và nó bị loại bởi CẤU TRÚC của regex, không phải bởi một mẹo riêng: cú pháp
 * động luôn có `(` ngay sau `import`, trong khi regex đòi kế đó phải là `from`
 * hoặc dấu nháy mở. Ai nới phần `from` sau này thì mất luôn lớp bảo vệ đó, nên
 * hãy đối chiếu lại với `<link rel="modulepreload">` trong dist/*.html — vite
 * liệt kê sẵn đúng tập tải-ngay ở đó.
 */
export function staticChunkClosure(entry: string): string[] {
  const seen = new Set<string>()
  const queue = [entry]
  while (queue.length > 0) {
    const name = queue.shift() as string
    if (seen.has(name)) continue
    seen.add(name)
    const code = readFileSync(path.join(DIST_ASSETS_DIR, name), 'utf8')
    for (const [, dep] of code.matchAll(
      /import\s*(?:[^"';]*?from\s*)?["']\.\/([A-Za-z0-9_.-]+\.js)["']/g,
    )) {
      if (!seen.has(dep)) queue.push(dep)
    }
  }
  return [...seen]
}

/** Tổng byte sau gzip của một tập chunk trong dist/assets. */
export function gzipBytesOf(chunkNames: readonly string[]): number {
  return chunkNames.reduce(
    (sum, name) => sum + gzipSync(readFileSync(path.join(DIST_ASSETS_DIR, name))).byteLength,
    0,
  )
}

/**
 * `dist/` có ĐẦY ĐỦ không, hay chỉ là một thư mục cụt.
 *
 * WHY cần ngoài phép so mtime: mtime chỉ trả lời "có tươi không", KHÔNG trả lời
 * "có đủ không". Đã tái hiện được xanh giả: xoá 60/65 file lớn nhất trong
 * dist/assets (giữ 5 chunk nhỏ nhất, tổng 959 B, không còn `index-*.js`) thì cả
 * hai test AC2 vẫn xanh — quét marker trên 959 B và đo kích thước của 959 B đều
 * "đạt" một cách rỗng ruột. Kịch bản thật: Ctrl-C giữa `vite build` (vite xoá
 * sạch outDir TRƯỚC rồi mới ghi dần), hoặc copy/rsync dở dang.
 *
 * Neo vào `dist/index.html` vì đó là manifest do chính vite phát ra: entry ghi
 * trong đó bắt buộc phải có mặt thì bundle mới dùng được.
 */
export function isDistComplete(): boolean {
  const entry = distEntryBundleName()
  if (entry === null) return false
  return existsSync(path.join(DIST_ASSETS_DIR, entry))
}

/**
 * Đảm bảo `dist/assets/*.js` TỒN TẠI và PHẢN ÁNH cây nguồn hiện tại, tự chạy
 * build nếu thiếu hoặc đã cũ.
 *
 * WHY phải build lại chứ không chỉ đọc dist có sẵn: `dist/` là artifact không
 * được version, hoàn toàn có thể cũ hơn HEAD (không ai bắt buộc build trước khi
 * chạy test). Assert trên một bundle cũ là bằng chứng vô giá trị cho AC2 — nó
 * chứng minh về một phiên bản code không còn tồn tại.
 *
 * WHY chỉ build khi thiếu/stale chứ không build mọi lần: `vite build` tốn ~15s,
 * trong khi gate `npx vitest run` chạy rất thường xuyên. So mtime cho ta bằng
 * chứng luôn tươi mà không đánh thuế 15s lên mỗi lần chạy test.
 *
 * WHY `npx vite build` chứ không `npm run build`: `npm run build` =
 * `tsc -b && vite build`. Chỉ `vite build` mới là giai đoạn THẬT SỰ sinh
 * `dist/assets/*.js` mà AC2 nói tới; `tsc -b` là type-check thuần, không liên
 * quan gì tới bundling. Gắn thêm `tsc -b` vào đây chỉ khiến một lỗi type ở bất
 * kỳ file nào cũng làm đỏ các test về NỘI DUNG BUNDLE vì lý do hoàn toàn không
 * liên quan, đồng thời cộng thêm thời gian vào một gate vốn chạy rất thường
 * xuyên. Việc canh `tsc` sạch là trách nhiệm riêng của gate build/CI.
 *
 * TÁC DỤNG PHỤ cần biết: khi phải build, hàm này XOÁ SẠCH rồi ghi lại `dist/`
 * (vite `emptyOutDir` mặc định bật). Ai đang chạy `npm run preview` trên dist cũ
 * sẽ bị đạp lên giữa chừng.
 */
export function ensureFreshDistBuild(): void {
  const existing = listDistBundleFiles()
  const oldestBundleMtime = existing.length
    ? Math.min(...existing.map((filePath) => statSync(filePath).mtimeMs))
    : 0
  // Ba điều kiện, thiếu bất kỳ điều nào cũng phải build lại: CÓ file, ĐỦ file
  // (entry trong dist/index.html phải hiện diện), và TƯƠI hơn nguồn.
  const upToDate =
    existing.length > 0 && isDistComplete() && oldestBundleMtime >= newestSourceMtime()
  if (upToDate) return

  const reason =
    existing.length === 0
      ? 'dist/assets chưa có file JS'
      : !isDistComplete()
        ? `dist/ không đầy đủ (thiếu entry ${distEntryBundleName() ?? '<không đọc được dist/index.html>'})`
        : 'dist/assets cũ hơn nguồn'
  // shell: true — trên Windows `npx` là npx.cmd, spawn trực tiếp sẽ ENOENT.
  //
  // NODE_ENV='production' là BẮT BUỘC, không phải trang trí: vitest đặt
  // NODE_ENV='test' cho tiến trình test, và tiến trình con thừa kế env đó. Đã ĐO:
  // cùng một cây nguồn, `vite build` với NODE_ENV=test cho tổng 5.456.377 B
  // (index-*.js 2.149.536 B) trong khi NODE_ENV=production cho 5.245.453 B
  // (index-*.js 1.938.612 B) — lệch 211 KB. Không ép thì bằng chứng kích thước
  // của AC2 nói về một bundle KHÔNG PHẢI bundle mà `npm run build` sinh ra.
  const result = spawnSync('npx', ['vite', 'build'], {
    cwd: REPO_ROOT,
    shell: true,
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production' },
  })

  // KHÔNG nuốt lỗi, KHÔNG fallback im lặng: build hỏng nghĩa là ta không có
  // artifact để làm bằng chứng, nên phải NÉM LỖI kèm stderr nguyên văn. Ném ở
  // globalSetup sẽ làm TOÀN BỘ `npx vitest run` đỏ ngay (không test file nào
  // chạy) — đúng ý nghĩa "không có build thật thì không có gì để kiểm chứng".
  if (result.error) {
    throw new Error(`Không chạy được "npx vite build" (${reason}): ${result.error.message}`)
  }
  if (result.status !== 0) {
    throw new Error(
      `"npx vite build" thất bại với exit code ${result.status} (${reason}).\n` +
        `--- stdout ---\n${result.stdout ?? ''}\n--- stderr ---\n${result.stderr ?? ''}`,
    )
  }
  if (listDistBundleFiles().length === 0) {
    throw new Error(
      `"npx vite build" báo thành công nhưng ${DIST_ASSETS_DIR} vẫn không có file .js nào.`,
    )
  }
  // Build xong mà artifact vẫn khuyết thì ĐỎ luôn, không assert trên đống dở dang.
  if (!isDistComplete()) {
    throw new Error(
      `"npx vite build" báo thành công nhưng dist/ vẫn không đầy đủ: entry ` +
        `${distEntryBundleName() ?? '<không đọc được dist/index.html>'} không có trong ${DIST_ASSETS_DIR}.`,
    )
  }
}
