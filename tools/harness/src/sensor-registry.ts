import { commandSensor } from "./command-sensor.js";
import { protectedPathsSensor } from "./sensors/protected-paths.js";
import { secretScanSensor } from "./sensors/secret-scan.js";
import { migrationCheckSensor } from "./sensors/migration-check.js";
import { httpHealthSensor } from "./sensors/http-health.js";
import { dependencyAuditSensor } from "./sensors/dependency-audit.js";
import { e2eSensor } from "./sensors/e2e.js";
import type { Sensor } from "./types.js";

// Registry là HÀM vì migration-check cần baseRef (đọc CURRENT_VERSION ở base).
// Các sensor category bắt buộc của harness-spec §5 + dependency-audit (bật lại
// ở P4b với parser tối giản), mapping 1-1 (bảng chính thức nằm ở AGENTS.md
// §Mapping). 2 sensor cuối (P2) probe HTTP sau deploy — SKIP hợp lệ khi thiếu
// env URL nên verify local vẫn như cũ.
//
// THỨ TỰ: `build` đứng đầu, KHÔNG phải `lint`. Sensor `test` chạy `npm test`,
// và project `dist` của vitest tự build khi dist/ stale; trên CI checkout sạch
// thứ tự cũ làm `vite build` chạy hai lần (~17s thừa). Đánh đổi đã cân nhắc:
// một lỗi type nay làm verify đỏ ở `build` trước khi `lint` kịp chạy, nên
// thông báo đầu tiên người vận hành thấy sẽ khác trước.
//
// Tách khỏi cli.ts để test được: cli.ts gọi `main()` ở top-level nên import nó
// từ test sẽ chạy luôn CLI.
export function allSensors(baseRef?: string): Sensor[] {
  return [
    commandSensor("build", "build", "npm", ["run", "build"]),
    commandSensor("lint", "format-lint", "npm", ["run", "lint"]),
    commandSensor("typecheck", "typecheck", "npm", ["run", "typecheck"]),
    commandSensor("test", "test", "npm", ["test"]),
    dependencyAuditSensor(),
    secretScanSensor,
    migrationCheckSensor(baseRef),
    protectedPathsSensor(),
    httpHealthSensor("preview-health", "preview-health", "PREVIEW_URL"),
    // release-smoke probe THÊM /api/health: preview chỉ là frontend tĩnh (không
    // có backend riêng) nên preview-health giữ nguyên một đường probe.
    httpHealthSensor("release-smoke", "release-smoke", "RELEASE_URL", { extraPath: "/api/health" }),
    // L4 (§9): skipped without E2E_BASE_URL, so local verify is unchanged; CI sets the env after booting the stack.
    // Must stay LAST: the `build` sensor rewrites dist/ while `vite preview` and the
    // server (PUBLIC_SHELL_PATH=./dist/public.html) are serving it to Playwright.
    e2eSensor(),
  ];
}
