/// <reference types="vitest/config" />
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { visualizer } from 'rollup-plugin-visualizer'
import type { Plugin } from 'vite'
import { docIdPlugin, kiemPluginKhaiBao } from './tools/build/pluginRieng.js'

// F020 — chống flaky của gate `npx vitest run` (điều tra đầy đủ trong
// src/test/ensureFreshDistBuild.ts). TÓM TẮT NGUYÊN NHÂN THẬT — quan trọng vì
// khác với giả thuyết ban đầu ("vite build cạnh tranh CPU với test khác"):
//
// Máy đo có 8 lõi vật lý / 16 lõi luận lý (hyperthreading). Vitest mặc định
// (pool "forks", `vitest run`) đặt `maxWorkers = số lõi luận lý - 1` = 15 —
// tức tới 15 tiến trình con chạy song song cho 27 file test, tranh CPU với
// nhau trên chỉ 8 lõi vật lý. ĐÃ ĐO trực tiếp, KHÔNG hề có build nào chạy
// (dist/ sẵn tươi, globalSetup no-op <10ms): với maxWorkers mặc định (15),
// hai test mount BlockNote thật vẫn tốn 4493-4938ms — áp sát ngưỡng
// `testTimeout` mặc định 5000ms; giới hạn `maxWorkers=8` (bằng số lõi vật lý)
// hạ chúng xuống còn 2448-2552ms. Vậy nguyên nhân CHÍNH là OVERSUBSCRIPTION
// của pool fork, không phải riêng tiến trình `vite build` — dù build (khi
// phải chạy) cộng thêm áp lực CPU cùng lúc nếu không tách khỏi worker (xem
// `globalSetup` bên dưới), số đo cho thấy suite vẫn áp sát 5s NGAY CẢ KHI
// không có build nào diễn ra.
//
// `Math.floor(logicalCpus / 2)` xấp xỉ số lõi VẬT LÝ khi có hyperthreading mà
// không cần biết trước phần cứng máy chạy gate — trên máy không có
// hyperthreading, con số này hơi bảo thủ (chạy chậm hơn một chút) nhưng không
// gây flaky; ưu tiên ổn định hơn tốc độ cho một gate bắt buộc.
//
// Sàn là 2, KHÔNG phải 1: trên runner CI 2 vCPU, `Math.floor(2 / 2)` = 1 sẽ ép
// cả 27 file test chạy TUẦN TỰ trong một worker duy nhất — chậm hơn nhiều mà
// không đổi lấy được sự ổn định nào (một worker thì làm gì có tranh chấp để
// tránh). Trên máy đo hiện tại (16 lõi luận lý -> 8) sàn này không đổi gì.
//
// `VITEST_MAX_WORKERS` cho phép ép tay khi heuristic đoán sai phần cứng (vd
// container bị giới hạn cgroup mà `availableParallelism` không thấy). Parse an
// toàn: mọi giá trị không phải số nguyên dương đều bị BỎ QUA lặng lẽ và rơi về
// heuristic — cấu hình sai không được phép làm hỏng cả lần chạy test.
const maxWorkersOverride = Number(process.env.VITEST_MAX_WORKERS)
const maxWorkers =
  Number.isInteger(maxWorkersOverride) && maxWorkersOverride > 0
    ? maxWorkersOverride
    : Math.max(2, Math.floor((os.availableParallelism?.() ?? os.cpus().length) / 2))

/**
 * Dev-only: `/p/<slug>` phải đi CÙNG đường với production (Node dựng vỏ
 * title/og theo slug) NHƯNG vỏ đó vẫn phải chảy qua pipeline HTML của Vite.
 *
 * KHÔNG dùng proxy tĩnh (`server.proxy['/p/']` trỏ thẳng sang Node) — ĐÃ THỬ
 * và ĐÃ ĐO: route `/p/:slug` phía Node đọc `PUBLIC_SHELL_PATH` (ở dev là
 * `./public.html` NGUỒN, xem server/src/config.ts) thẳng từ đĩa, không đụng
 * gì tới Vite. Một phản hồi bỏ qua Vite hoàn toàn thì không bao giờ chạy qua
 * `transformIndexHtml` — mà chính bước đó là nơi `@vitejs/plugin-react` chèn
 * script "preamble" (thiết lập `window.$RefreshReg$` /
 * `window.__vite_plugin_react_preamble_installed__`) mà MỌI module `.tsx`
 * được Vite transform ở dev đều cần. Thiếu preamble, module đầu tiên import
 * bởi main-public.tsx ném "can't detect preamble" ngay khi evaluate → React
 * không mount được GÌ CẢ ở dev khi vào qua `/p/*` — nặng hơn nhiều so với
 * đánh đổi "mất hot-reload" (đã đối chứng: mở thẳng
 * `/public.html` không qua proxy thì render đúng, không lỗi).
 *
 * Vẫn PHẢI đi qua Node (không quay lại rewrite tĩnh sang `/public.html` như
 * bản trước Task 8) — dev cần khớp prod về title/og THẬT theo slug + đúng
 * status code (200/404/503) thì e2e (bằng chứng DUY NHẤT của tầng định
 * tuyến) mới kiểm được đúng thứ trình unfurl thấy.
 *
 * Nên: fetch thẳng từ Node rồi tự tay chạy `server.transformIndexHtml()`
 * trên kết quả trước khi trả về trình duyệt — vừa giữ đúng nội dung/status
 * của Node, vừa có preamble do Vite chèn.
 */
function publicShellDev(): Plugin {
  return {
    name: 'notion-test-public-shell-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        // CHỈ '/p/', không phải '/p' trần: '/public.html' cũng bắt đầu bằng
        // '/p' nhưng ký tự thứ ba là 'u' chứ không phải '/', nên startsWith
        // này không nuốt nhầm nó (không cần regex loại trừ riêng).
        if (req.url === undefined || !req.url.startsWith('/p/')) {
          next()
          return
        }
        try {
          const upstream = await fetch(`http://localhost:8787${req.url}`)
          let html = await upstream.text()
          html = await server.transformIndexHtml(req.url, html)
          res.statusCode = upstream.status
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(html)
        } catch (error) {
          // Server backend (server/dist/index.js) chưa chạy — báo rõ nguyên
          // nhân thay vì để trình duyệt thấy ECONNREFUSED khó hiểu.
          console.error('[publicShellDev] Không gọi được server backend tại :8787.', error)
          res.statusCode = 502
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end('Không kết nối được server backend tại cổng 8787 — hãy chạy `node server/dist/index.js` trước.')
        }
      })
    },
  }
}

// Build lỗi khi VITE_NOTIONRAY_PLUGINS bật id không có thư mục: client im lặng bỏ qua id lạ nên không ai khác bắt được.
// config.env là env đã nạp theo mode (shell lẫn file .env), cùng nguồn với import.meta.env của client.
// Dạng config là object (không phải hàm) vì vitestProjects.test.ts đọc thẳng test.projects.
function kiemPluginDangBat(): Plugin {
  let tho: string | undefined
  return {
    name: 'notion-test-kiem-plugin-dang-bat',
    configResolved(config) {
      tho = config.env.VITE_NOTIONRAY_PLUGINS
    },
    buildStart() {
      const ids = docIdPlugin(tho)
      kiemPluginKhaiBao(ids, (id) => existsSync(fileURLToPath(new URL(`./src/plugins/${id}/index.ts`, import.meta.url))))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    kiemPluginDangBat(),
    react(),
    // Soi thành phần entry bundle: `ANALYZE=1 npm run build` (Git Bash) →
    // dist/stats.html (treemap, kích thước gzip). Không bật mặc định vì plugin
    // này tốn thời gian phân tích thêm mỗi lần build — chỉ cần khi đo/điều tra.
    ...(process.env.ANALYZE ? [visualizer({ filename: 'dist/stats.html', gzipSize: true })] : []),
    publicShellDev(),
  ],
  resolve: {
    // three-render-objects imports WebGPURenderer statically although `useWebGPU` is
    // unreachable from this app; the stub keeps the WebGPU backend out of the 3D chunk.
    alias: [
      {
        find: /^three\/webgpu$/,
        replacement: fileURLToPath(new URL('./src/components/DoThi/stubWebGPU.ts', import.meta.url)),
      },
    ],
  },
  server: {
    // Dev-only: forward /api/* và /sync (WebSocket Hocuspocus) sang server cục
    // bộ cổng 8787/8788, tránh CORS khi phát triển UI sync. `/p/*` KHÔNG nằm ở
    // đây — nó cần chảy qua transformIndexHtml nên đi bằng middleware riêng
    // (`publicShellDev` ở trên), không phải proxy tĩnh.
    proxy: {
      '/api': 'http://localhost:8787',
      '/sync': { target: 'ws://localhost:8788', ws: true },
    },
  },
  // CI e2e (verify.yml) serves the built dist/ with `vite preview` and needs the
  // same routing Caddy gives production: /api and /p/* to Node, /sync as WebSocket.
  preview: {
    port: 4173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/p/': 'http://127.0.0.1:8787',
      '/sync': { target: 'ws://127.0.0.1:8788', ws: true },
    },
  },
  build: {
    rollupOptions: {
      // Hai entry: app chính và trang công khai chỉ đọc. Tách ở tầng BUILD chứ
      // không phải router trong một bundle — đó là cách duy nhất bảo đảm code
      // sync/persistence không có đường lọt sang bundle khách vãng lai
      // (khoá bằng src/publicBundleIsolation.test.ts).
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        public: fileURLToPath(new URL('./public.html', import.meta.url)),
      },
    },
  },
  test: {
    maxWorkers,
    // Đảm bảo dist/assets/*.js tươi TRƯỚC khi bất kỳ worker test nào chạy,
    // thay vì trong `beforeAll` của codeBlockLanguages.test.tsx. Bản thân
    // việc này KHÔNG phải nguyên nhân chính của flaky (xem giải thích ở
    // trên) nhưng vẫn đáng tách: nếu để trong `beforeAll`, tiến trình con
    // `npx vite build` (~15s, CPU-bound) cộng dồn CÙNG LÚC với áp lực
    // oversubscription phía trên, làm việc chẩn đoán/đo đạc rối hơn và cộng
    // thêm một nguồn tranh CPU không cần thiết. globalSetup chạy tách biệt
    // khỏi pool worker (trước khi worker nào được spawn) nên build (nếu
    // cần) không còn chồng lấn với bất kỳ test nào khác.
    //
    // CÁI GIÁ PHẢI TRẢ — nói thẳng, đây là đánh đổi CÓ CHỦ ĐÍCH chứ không
    // phải bữa trưa miễn phí: khi `dist/` đang stale, lần chạy nào chạm tới
    // project `dist` phải gánh trọn ~15-17s build trước khi test đầu tiên
    // bắt đầu. Khoản này nay CHỈ rơi vào project `dist` (hai file thật sự
    // đọc `dist/`) — muốn đảo ngược thì gộp `include` của `dist` vào `app`.
    // Khi `dist/` đã tươi, globalSetup chỉ so vài mtime (<10ms) nên không ai
    // phải trả gì.
    //
    // WHY vẫn giữ, dù cái giá đó là thật:
    // (1) Ở GATE (chạy full suite, luôn gồm codeBlockLanguages.test.tsx) thì
    //     `vite build` DÙ SAO cũng phải xảy ra — tổng chi phí gate không đổi
    //     giữa hai phương án, chỉ khác chỗ trả giá. Phần thiệt chỉ rơi vào
    //     vòng lặp TDD chạy SUBSET không liên quan.
    // (2) Trả `ensureFreshDistBuild()` về `beforeAll` là tái lập ĐÚNG kịch
    //     bản `vite build` spawn TRONG một worker song song với các worker
    //     khác — chính sự cộng hưởng đã làm một attempt trước của F020 fail
    //     vì timeout. Đổi một khoản chờ dự đoán được lấy một nguồn flaky là
    //     giao dịch tệ.
    // NẾU muốn đảo ngược: bỏ dòng `globalSetup` này và gọi lại
    // `ensureFreshDistBuild()` trong `beforeAll` của
    // codeBlockLanguages.test.tsx (`maxWorkers` ở trên mới là root fix của
    // flaky nên PHẢI giữ), chấp nhận lại rủi ro contention ở (2).
    // `testTimeout`/`hookTimeout` nâng lên 30_000ms cho TOÀN SUITE (không chỉ
    // các file nặng) — KHÔNG phải để che bug: không assertion nào sai, không
    // test nào treo vô hạn, mọi test đều RESOLVE bình thường, chỉ là chậm hơn
    // ngưỡng mặc định của vitest khi máy bận.
    //
    // WHY 5000ms mặc định của vitest không hợp với suite này: `maxWorkers`
    // (ở trên) chỉ giới hạn số tiến trình CHÍNH VITEST sinh ra — nó không và
    // không thể kiểm soát tải từ NGOÀI tiến trình vitest (build khác, subagent
    // khác, IDE, virus scanner...). Harness Flywheel chạy gate trên máy dùng
    // chung với nhiều tiến trình khác nên tải nền là biến số ngoài tầm với.
    // Đã tái hiện: dưới tải CPU giả (N tiến trình bận, N = số lõi luận lý,
    // chạy song song với `npx vitest run`), 2 test mount ProseMirror/BlockNote
    // THẬT (Editor.test.tsx "render nội dung khớp với page.blocks", và
    // blocknote-overrides.css.test.tsx "selector nhánh sáng/tối...") vượt hẳn
    // 5000ms dù không có build nào chạy và `maxWorkers` đã bị giới hạn — số đo
    // chi tiết (2 lần, kèm lệnh tạo tải) nằm trong log/report của F020, không
    // chép lại ở đây để tránh lệch khi tái đo trên máy khác.
    //
    // WHY áp cho TOÀN SUITE thay vì chỉ đánh dấu riêng từng test nặng: (1)
    // đơn giản — không ai phải nhớ gắn `{ timeout: N }` cho mỗi test mount
    // editor thật trong tương lai (rất dễ quên, và quên thì lại flaky); (2)
    // ngưỡng 30s vẫn cực kỳ an toàn cho unit test thuần (chúng chạy <50ms,
    // không lo che giấu một test treo thật — 30s là đủ dài để lộ ra rõ ràng
    // trong log, không phải vô hạn); (3) một hằng số duy nhất dễ audit hơn
    // rải rác nhiều override cục bộ.
    //
    // `hookTimeout` nâng cùng mức vì `beforeAll` của
    // codeBlockLanguages.test.tsx có thể phải chạy `npx vite build` thật
    // (nhánh hiếm — dist bị mất tươi giữa lúc globalSetup xong và test này
    // chạy, xem comment trong ensureFreshDistBuild.ts) — nhánh đó vốn đã có
    // override `300_000` riêng ở lời gọi `beforeAll(..., 300_000)` nên không
    // bị ảnh hưởng, nhưng các `beforeAll`/`afterEach` khác (vd
    // `installBlocknotePolyfills`, polyfill mount) cũng mount DOM nặng nên
    // cần cùng biên an toàn với `testTimeout`.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Ba project. `app` (jsdom) cho src/** TRỪ hai file đọc `dist/`; `dist`
    // (jsdom) đúng hai file đó và là project DUY NHẤT mang globalSetup build;
    // `harness` (node) cho tools/**.
    //
    // WHY tách: globalSetup build lại dist khi stale (~15-17s) và nó chạy cho
    // MỌI lần `vitest run` của project mang nó. Đã đo: chạy riêng
    // `src/models/factory.test.ts` sau khi chạm src/main.tsx mất 17,04s cho
    // 23ms test thật. Khoanh globalSetup vào đúng hai file cần nó thì vòng lặp
    // TDD không còn phải trả khoản đó, trong khi `npm test` vẫn chạy đủ cả ba
    // project nên không có guard nào bị bỏ quên.
    //
    // `extends: true` để mỗi project thừa kế cấu hình root (plugins,
    // maxWorkers, timeout) thay vì định nghĩa lại.
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          environment: 'jsdom',
          setupFiles: './src/test/setup.ts',
          include: ['src/**/*.{test,spec}.{ts,tsx}'],
          exclude: [
            ...configDefaults.exclude,
            'src/bundleEntrySize.test.ts',
            'src/publicEntrySize.test.ts',
            'src/blocknote/codeBlockLanguages.test.tsx',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'dist',
          environment: 'jsdom',
          setupFiles: './src/test/setup.ts',
          globalSetup: './src/test/globalSetupDist.ts',
          include: ['src/bundleEntrySize.test.ts', 'src/publicEntrySize.test.ts', 'src/blocknote/codeBlockLanguages.test.tsx'],
        },
      },
      {
        extends: true,
        test: {
          name: 'harness',
          environment: 'node',
          include: ['tools/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          include: ['server/src/**/*.test.ts'],
          // Các file test chạm Postgres (db.test.ts, migrateDocOwner.test.ts)
          // dùng CHUNG một database và mỗi file tự TRUNCATE trong beforeEach.
          // Chạy song song thì file này xoá sạch dữ liệu file kia giữa chừng —
          // đã quan sát trực tiếp: migrate báo đổi tên 2 hàng nhưng ngay sau đó
          // fetch trả null, vì bảng vừa bị file khác truncate. Tuần tự theo FILE
          // là ranh giới đúng (các test trong cùng file vốn đã tuần tự).
          fileParallelism: false,
        },
      },
      {
        extends: true,
        test: {
          name: 'mcp',
          environment: 'node',
          include: ['mcp/src/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'nhap',
          // jsdom chứ không phải node: Task 5 import thẳng module BlockNote
          // (htmlImport dựng editor ở module scope, cần `document`). Các test
          // khác của project này không dùng DOM nhưng chạy jsdom vẫn đúng.
          environment: 'jsdom',
          include: ['scripts/nhap-*/**/*.test.ts'],
        },
      },
    ],
  },
})
