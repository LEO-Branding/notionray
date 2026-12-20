import { afterEach, describe, expect, it, vi } from "vitest";
import { httpHealthSensor, type HttpHealthDeps } from "./http-health.js";
import type { SensorContext } from "../types.js";

afterEach(() => vi.unstubAllEnvs());

// Sensor không dùng ctx (probe thuần HTTP) — stub rỗng cho chữ ký run(ctx).
const ctx = {} as SensorContext;

function deps(fetchFn: HttpHealthDeps["fetchFn"]): HttpHealthDeps & { sleeps: number[] } {
  const sleeps: number[] = [];
  return {
    fetchFn,
    sleep: (ms: number) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
    sleeps,
  };
}

const okBody = JSON.stringify({ status: "ok", sha: "abcdef012345", version: "0.1.0" });

describe("httpHealthSensor", () => {
  it("SKIP khi thiếu env URL — verify local không cần mạng", async () => {
    const s = httpHealthSensor("preview-health", "preview-health", "PREVIEW_URL");
    const out = await s.run(ctx);
    expect(out.status).toBe("skipped");
    expect(out.summary).toContain("PREVIEW_URL");
  });

  it("PASS khi 200 + status ok + sha khớp EXPECTED_SHA", async () => {
    vi.stubEnv("RELEASE_URL", "https://notes.example.com");
    vi.stubEnv("EXPECTED_SHA", "abcdef012345");
    const d = deps(vi.fn(async () => new Response(okBody, { status: 200 })));
    const s = httpHealthSensor("release-smoke", "release-smoke", "RELEASE_URL", { deps: d });
    const out = await s.run(ctx);
    expect(out.status).toBe("pass");
    expect(d.fetchFn).toHaveBeenCalledWith(
      "https://notes.example.com/version.json",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("retry rồi PASS khi lần đầu lỗi mạng (chờ cert HTTP-01)", async () => {
    vi.stubEnv("PREVIEW_URL", "https://notion-pr-3.example.com");
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNREFUSED"))
      .mockResolvedValue(new Response(okBody, { status: 200 }));
    const d = deps(fetchFn);
    const s = httpHealthSensor("preview-health", "preview-health", "PREVIEW_URL", { deps: d });
    const out = await s.run(ctx);
    expect(out.status).toBe("pass");
    expect(d.sleeps).toEqual([10_000]); // ngủ đúng 1 lần trước attempt 2
  });

  it("FAIL sau 5 lần khi sha không khớp (bản cũ) — details nêu sha", async () => {
    vi.stubEnv("PREVIEW_URL", "https://notion-pr-3.example.com");
    vi.stubEnv("EXPECTED_SHA", "abcdef012345");
    const stale = JSON.stringify({ status: "ok", sha: "000000000000" });
    const d = deps(vi.fn(async () => new Response(stale, { status: 200 })));
    const s = httpHealthSensor("preview-health", "preview-health", "PREVIEW_URL", { deps: d });
    const out = await s.run(ctx);
    expect(out.status).toBe("fail");
    expect(d.fetchFn).toHaveBeenCalledTimes(5);
    expect(out.details).toContain("000000000000");
  });

  it("FAIL khi HTTP 404 suốt 5 lần", async () => {
    vi.stubEnv("RELEASE_URL", "https://notes.example.com");
    const d = deps(vi.fn(async () => new Response("not found", { status: 404 })));
    const s = httpHealthSensor("release-smoke", "release-smoke", "RELEASE_URL", { deps: d });
    const out = await s.run(ctx);
    expect(out.status).toBe("fail");
    expect(out.details).toContain("404");
  });

  it("PASS khi version.json ok VÀ đường thứ hai 200", async () => {
    vi.stubEnv("RELEASE_URL", "https://notes.example.com");
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response(okBody, { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "ok", db: true }), { status: 200 }));
    const d = deps(fetchFn);
    const s = httpHealthSensor("release-smoke", "release-smoke", "RELEASE_URL", {
      extraPath: "/api/health",
      deps: d,
    });
    const out = await s.run(ctx);
    expect(out.status).toBe("pass");
    expect(fetchFn).toHaveBeenNthCalledWith(
      2,
      "https://notes.example.com/api/health",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("FAIL khi version.json ok nhưng đường thứ hai 503 — ĐÂY là ca backend chết", async () => {
    vi.stubEnv("RELEASE_URL", "https://notes.example.com");
    // version.json là file TĨNH nên vẫn 200 kể cả khi process Node đã chết.
    // Không có đường probe thứ hai thì deploy báo xanh trong đúng ca này.
    // Tham số lấy trực tiếp từ tham số đầu của `typeof fetch` — project harness
    // không bật lib "dom" nên type `RequestInfo` không tồn tại như global ở đây.
    const fetchFn = vi.fn(async (u: Parameters<typeof fetch>[0]) =>
      String(u).endsWith("/api/health")
        ? new Response(JSON.stringify({ status: "degraded", db: false }), { status: 503 })
        : new Response(okBody, { status: 200 }),
    );
    const d = deps(fetchFn);
    const s = httpHealthSensor("release-smoke", "release-smoke", "RELEASE_URL", {
      extraPath: "/api/health",
      deps: d,
    });
    const out = await s.run(ctx);
    expect(out.status).toBe("fail");
    expect(out.details).toContain("503");
  });

  it("không cấu hình extraPath → chỉ MỘT URL được gọi (preview-health không đổi hành vi)", async () => {
    vi.stubEnv("PREVIEW_URL", "https://notion-pr-3.example.com");
    const d = deps(vi.fn(async () => new Response(okBody, { status: 200 })));
    const s = httpHealthSensor("preview-health", "preview-health", "PREVIEW_URL", { deps: d });
    const out = await s.run(ctx);
    expect(out.status).toBe("pass");
    expect(d.fetchFn).toHaveBeenCalledTimes(1);
  });

  it("đường thứ hai hỏng lần 1 rồi ổn — hai probe dùng CHUNG vòng thử lại", async () => {
    vi.stubEnv("RELEASE_URL", "https://notes.example.com");
    let lanHealth = 0;
    const fetchFn = vi.fn(async (u: Parameters<typeof fetch>[0]) => {
      if (!String(u).endsWith("/api/health")) return new Response(okBody, { status: 200 });
      lanHealth += 1;
      return lanHealth === 1
        ? new Response("", { status: 503 })
        : new Response(JSON.stringify({ status: "ok", db: true }), { status: 200 });
    });
    const d = deps(fetchFn);
    const s = httpHealthSensor("release-smoke", "release-smoke", "RELEASE_URL", {
      extraPath: "/api/health",
      deps: d,
    });
    const out = await s.run(ctx);
    expect(out.status).toBe("pass");
    expect(d.sleeps).toEqual([10_000]);
  });

  it("FAIL khi đường thứ hai trả 200 kèm vỏ SPA — mã trạng thái một mình là chưa đủ", async () => {
    vi.stubEnv("RELEASE_URL", "https://notes.example.com");
    // Khối `handle /api/*` trong Caddyfile của reverse proxy mà hỏng thì
    // /api/health rơi xuống `try_files {path} /index.html`: Caddy trả 200 kèm
    // vỏ HTML, notion-sync có chết cũng không ai biết. Chỉ đọc thân phản hồi
    // mới phân biệt được "Node trả lời" với "Caddy trả file tĩnh".
    const fetchFn = vi.fn(async (u: Parameters<typeof fetch>[0]) =>
      String(u).endsWith("/api/health")
        ? new Response("<!doctype html><html><body>app</body></html>", { status: 200 })
        : new Response(okBody, { status: 200 }),
    );
    const d = deps(fetchFn);
    const s = httpHealthSensor("release-smoke", "release-smoke", "RELEASE_URL", {
      extraPath: "/api/health",
      deps: d,
    });
    const out = await s.run(ctx);
    expect(out.status).toBe("fail");
    expect(out.details).toContain("vỏ SPA");
  });

  it("FAIL khi đường thứ hai trả JSON hợp lệ nhưng status khác 'ok'", async () => {
    vi.stubEnv("RELEASE_URL", "https://notes.example.com");
    const fetchFn = vi.fn(async (u: Parameters<typeof fetch>[0]) =>
      String(u).endsWith("/api/health")
        ? // 200 kèm {status:"degraded"} không phải ca thật của /api/health hôm
          // nay (nó trả 503), nhưng probe không được phụ thuộc vào chuyện đó:
          // ai đó đổi health thành "200 kèm cờ" là gate mù trở lại ngay.
          new Response(JSON.stringify({ status: "degraded", db: false }), { status: 200 })
        : new Response(okBody, { status: 200 }),
    );
    const s = httpHealthSensor("release-smoke", "release-smoke", "RELEASE_URL", {
      extraPath: "/api/health",
      deps: deps(fetchFn),
    });
    expect((await s.run(ctx)).status).toBe("fail");
  });
});
