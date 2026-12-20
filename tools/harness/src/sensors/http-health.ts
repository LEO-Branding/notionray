import type { Sensor, SensorCategory } from "../types.js";

export interface HttpHealthDeps {
  fetchFn: typeof fetch;
  sleep: (ms: number) => Promise<void>;
}

const ATTEMPTS = 5;
const RETRY_DELAY_MS = 10_000;
const TIMEOUT_MS = 10_000;

const defaultDeps: HttpHealthDeps = {
  // Gọi lại qua lambda chứ KHÔNG giữ thẳng tham chiếu `fetch`: giữ thẳng là bắt
  // giữ hàm ngay lúc nạp module, nên `vi.stubGlobal("fetch", ...)` không chen
  // vào được và dây nối ở sensor-registry.ts (sensor nào probe mấy đường) không
  // còn cách nào kiểm được — chính là lỗ đã để `extraPath` không có gì giữ.
  fetchFn: (...args: Parameters<typeof fetch>) => fetch(...args),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/**
 * Sensor probe HTTP cho deploy: GET <urlEnv>/version.json từ CI
 * runner — đúng góc nhìn người dùng thật (qua DNS + TLS thật). PASS đòi status
 * "ok" VÀ (nếu có EXPECTED_SHA) sha khớp commit vừa deploy — chống pass giả nhờ
 * bản cũ còn cache. Retry 5×10s: đủ chờ Caddy xin cert HTTP-01 lần đầu của
 * hostname preview mới. Thiếu env URL → SKIP hợp lệ (verify local không cần mạng).
 *
 * EXPECTED_SHA là OPTIONAL — thiếu thì
 * chỉ kiểm HTTP 200 + status "ok" (phục vụ probe tay không biết sha); cả 2
 * workflow deploy LUÔN truyền EXPECTED_SHA nên đường CI vẫn kiểm đủ.
 */
export function httpHealthSensor(
  name: string,
  category: SensorCategory,
  urlEnvVar: string,
  options: { extraPath?: string; deps?: HttpHealthDeps } = {},
): Sensor {
  const deps = options.deps ?? defaultDeps;
  return {
    name,
    category,
    async run() {
      const base = process.env[urlEnvVar];
      if (!base) {
        return {
          status: "skipped",
          summary: `thiếu env ${urlEnvVar} — sensor chỉ chạy trong workflow deploy`,
        };
      }
      const expectedSha = process.env.EXPECTED_SHA;
      const url = new URL("/version.json", base).toString();
      let lastErr = "";
      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        if (attempt > 1) await deps.sleep(RETRY_DELAY_MS);
        try {
          const res = await deps.fetchFn(url, {
            signal: AbortSignal.timeout(TIMEOUT_MS),
            cache: "no-store",
          });
          if (!res.ok) {
            lastErr = `HTTP ${res.status}`;
            continue;
          }
          const body = (await res.json()) as { status?: string; sha?: string };
          if (body.status !== "ok") {
            lastErr = `version.json status="${body.status}" (mong "ok")`;
            continue;
          }
          if (expectedSha && body.sha !== expectedSha) {
            lastErr = `sha "${body.sha}" ≠ expected "${expectedSha}" — có thể đang phục vụ bản cũ`;
            continue;
          }
          // Probe thứ hai (tuỳ chọn) nằm TRONG cùng vòng thử lại: backend đang
          // khởi động được đúng khoảng ân hạn như lúc Caddy xin cert HTTP-01.
          //
          // WHY tồn tại: /version.json là file TĨNH do Caddy phục vụ, và trường
          // `status` của nó là hằng số biên dịch (tools/build/generate-version.ts).
          // Nó không bao giờ phản ánh việc process Node còn sống hay không.
          if (options.extraPath !== undefined) {
            const extraUrl = new URL(options.extraPath, base).toString();
            const extraRes = await deps.fetchFn(extraUrl, {
              signal: AbortSignal.timeout(TIMEOUT_MS),
              cache: "no-store",
            });
            if (!extraRes.ok) {
              lastErr = `${extraUrl} → HTTP ${extraRes.status}`;
              continue;
            }
            // Đọc CẢ thân phản hồi, không dừng ở mã trạng thái — cùng lý lẽ đã
            // áp cho /version.json phía trên. Khối `handle /api/*` trong
            // Caddyfile của reverse proxy mà hỏng thì /api/health rơi xuống
            // `try_files {path} /index.html`, và Caddy trả HTTP 200 kèm vỏ HTML
            // của SPA: chỉ kiểm `.ok` là probe PASS trong khi notion-sync đã
            // chết — đúng lỗ hổng probe này sinh ra để bịt.
            const extraBody = (await extraRes.json().catch(() => null)) as {
              status?: string;
            } | null;
            if (extraBody?.status !== "ok") {
              lastErr = `${extraUrl} → HTTP 200 nhưng thân không phải {status:"ok"} — nhiều khả năng Caddy đang trả vỏ SPA thay vì Node`;
              continue;
            }
          }
          return {
            status: "pass" as const,
            summary: `${url}${options.extraPath === undefined ? "" : ` + ${options.extraPath}`} ok${expectedSha ? `, sha ${body.sha}` : ""} (lần thử ${attempt}/${ATTEMPTS})`,
          };
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
        }
      }
      return {
        status: "fail" as const,
        summary: `${url} không khoẻ sau ${ATTEMPTS} lần thử`,
        details: lastErr,
      };
    },
  };
}
