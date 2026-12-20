import { defineConfig, devices } from '@playwright/test'

// Yêu cầu chạy TAY trước khi npm run e2e (máy này không có Docker — dùng
// PostgreSQL portable user-mode thay vì `docker run`):
// 1. Postgres portable: initdb + pg_ctl start (port 5432) + createdb notion_test.
// 2. Server: đặt env (DATABASE_URL, COLLAB_PORT=8788, PORT=8787,
//    BASE_URL=http://localhost:8787,
//    NOTIONRAY_DUBBING=1 (kịch bản lồng tiếng cần module bật),
//    DATA_DIR=<thư mục ghi được>,
//    PUBLIC_SHELL_PATH=./public.html). Key seed thẳng vào DB. Kịch bản L4 tạo
//    key bằng `node server/dist/cli/taoKey.js` trên E2E_DATABASE_URL (đặt
//    bằng đúng DATABASE_URL của server), nên cần build server trước. Rồi:
//    npm run build --prefix server && node server/dist/index.js
// 3. Client: VITE_NOTIONRAY_DUBBING=1 npm run dev (mặc định cổng 5173; nếu bị chiếm, vite tự tăng dần
//    5174, 5175... — chỉnh PLAYWRIGHT_BASE_URL hoặc baseURL bên dưới khớp
//    cổng thực tế in ra khi `npm run dev` khởi động).
//    /p/* đi qua Node rồi được vite dev chạy lại qua
//    transformIndexHtml (middleware publicShellDev trong vite.config.ts, KHÔNG
//    phải proxy tĩnh — proxy tĩnh làm mất preamble @vitejs/plugin-react, xem
//    comment ở đó), nên server PHẢI chạy thì mọi spec chạm trang công khai mới
//    hoạt động.
//
// L4 projects `l4`/`l4-rate-limit` are what CI runs via the `e2e` sensor;
// `E2E_BASE_URL` wins over `PLAYWRIGHT_BASE_URL`.
export default defineConfig({
  testDir: '.',
  // Mặc định Playwright đặt outputDir theo cwd tiến trình chạy (thường là gốc
  // repo khi gọi `--config e2e/playwright.config.ts` từ root), không phải
  // cạnh config — chỉ định rõ để artifact luôn nằm trong e2e/test-results/,
  // đúng chỗ .gitignore đang bỏ qua.
  outputDir: 'test-results',
  timeout: 30_000,
  // Mọi spec trong thư mục này dùng CHUNG một server (DB thật, một doc
  // workspace) — chạy song song (mặc định Playwright) làm các spec ghi/đọc
  // đè lên nhau trên cùng dữ liệu, flaky không tái lập được. workers: 1 ép
  // chạy tuần tự, đổi lấy chậm hơn nhưng ổn định — chấp nhận được vì suite
  // E2E này nhỏ (2 tab, không phải ma trận lớn).
  workers: 1,
  // Chromium mặc định en-US nên UI sẽ ra tiếng Anh; các kịch bản khớp chữ tiếng Việt.
  use: { baseURL: process.env.E2E_BASE_URL ?? process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5173', locale: 'vi-VN' },
  projects: [
    // Legacy manual-stack specs — not part of Level 4 (see docs/agent/review-scenarios.md).
    { name: 'desktop', testIgnore: [/mobile-.*\.spec\.ts/, /S\d{2,}\.spec\.ts/] },
    { name: 'mobile', testMatch: /mobile-.*\.spec\.ts/, use: { ...devices['Pixel 7'] } },
    // Level 4 scenarios: file name = scenario id. Trace always on: the e2e sensor
    // copies trace.zip into e2e-artifacts/<id>/ as `behaviour.scenarios[].evidence`.
    { name: 'l4', testMatch: /S(?!07)\d{2,}\.spec\.ts/, use: {
        trace: 'on',
        // S14 needs a real WebGL2 context; headless Chromium has no GPU, so use the software rasteriser.
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
      },
    },
    // S07 exhausts the shared anonymous rate-limit bucket (300/min on /p/*,
    // /api/public/doc/*, /api/sso/exchange) — it must run after everything else.
    // No `dependencies: ['l4']` on purpose: Playwright skips a dependent project
    // when the dependency has any failure, which would drop S07's evidence. The
    // e2e sensor (tools/harness/src/sensors/e2e.ts) runs the two projects as two
    // sequential commands instead.
    { name: 'l4-rate-limit', testMatch: /S07\.spec\.ts/, use: { trace: 'on' } },
  ],
})
