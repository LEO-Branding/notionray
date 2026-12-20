import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allSensors } from "./sensor-registry.js";
import type { SensorContext } from "./types.js";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// WHY thứ tự này quan trọng, không phải sở thích: sensor `test` chạy
// `npm test`, và project `dist` của vitest có globalSetup tự build khi dist/
// stale. Trên CI (checkout sạch, không có dist/) thứ tự cũ
// lint→typecheck→test→build khiến `vite build` chạy HAI lần: một lần trong
// globalSetup, một lần ở sensor `build`. Cho `build` chạy trước thì dist/ đã
// tươi và globalSetup chỉ so mtime (<10ms).
describe("registry sensor", () => {
  it("build chạy TRƯỚC test (nếu không, CI build hai lần)", () => {
    const names = allSensors().map((s) => s.name);
    expect(names.indexOf("build")).toBeLessThan(names.indexOf("test"));
  });

  it("giữ nguyên 11 sensor và mapping category của harness-spec §5 (+dependency-audit từ P4b)", () => {
    expect(allSensors().map((s) => [s.name, s.category])).toEqual([
      ["build", "build"],
      ["lint", "format-lint"],
      ["typecheck", "typecheck"],
      ["test", "test"],
      ["dependency-audit", "dependency-audit"],
      ["secret-scan", "secret-scan"],
      ["migration-check", "migration-check"],
      ["protected-paths", "protected-paths"],
      ["preview-health", "preview-health"],
      ["release-smoke", "release-smoke"],
      ["e2e", "e2e"],
    ]);
  });

  it("release-smoke probe HAI đường, preview-health chỉ MỘT — khoá dây nối extraPath", async () => {
    // Dây nối này từng KHÔNG có gì giữ: xoá `{ extraPath: "/api/health" }` khỏi
    // sensor-registry.ts thì toàn bộ suite vẫn xanh, và gate deploy lặng lẽ
    // quay về chỉ probe file TĨNH /version.json — đúng ca backend chết mà probe
    // báo xanh. http-health.test.ts không cứu được: nó TỰ DỰNG sensor nên không
    // bao giờ nhìn thấy registry. Chiều ngược lại cũng phải khoá: thêm extraPath
    // cho preview-health là bắt preview (frontend tĩnh, không backend) probe một
    // đường không bao giờ tồn tại.
    const daGoi: string[] = [];
    vi.stubGlobal("fetch", async (u: Parameters<typeof fetch>[0]) => {
      daGoi.push(new URL(String(u)).pathname);
      return new Response(JSON.stringify({ status: "ok", sha: "abcdef012345" }), { status: 200 });
    });
    vi.stubEnv("RELEASE_URL", "https://notes.example.com");
    vi.stubEnv("PREVIEW_URL", "https://notion-pr-3.example.com");
    // Xoá tường minh: nếu môi trường ngoài có sẵn EXPECTED_SHA khác, sensor sẽ
    // fail vì lệch sha và test đỏ vì lý do chẳng liên quan.
    vi.stubEnv("EXPECTED_SHA", undefined);

    const ctx = {} as SensorContext;
    const duongDaProbe = async (ten: string) => {
      daGoi.length = 0;
      const sensor = allSensors().find((s) => s.name === ten);
      if (sensor === undefined) throw new Error(`không tìm thấy sensor ${ten}`);
      expect((await sensor.run(ctx)).status).toBe("pass");
      return [...daGoi];
    };

    expect(await duongDaProbe("release-smoke")).toEqual(["/version.json", "/api/health"]);
    expect(await duongDaProbe("preview-health")).toEqual(["/version.json"]);
  });
});

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const APPROVAL_YML = path.resolve(SRC_DIR, "../../../.github/workflows/approval.yml");

// VÌ SAO (harness-spec §7(b)): approval.yml chỉ chạy tập sensor con qua --sensors.
// Sensor nào có thể đặt requiresApproval mà bị lọc khỏi tập đó thì cờ mất theo →
// humanApprovalRequired = false → PR cần duyệt lọt gate xanh mà không ai duyệt.
describe("approval gate — tập --sensors khớp registry (§7(b))", () => {
  const sensorsTrongYml = () => {
    const m = readFileSync(APPROVAL_YML, "utf8").match(/--sensors\s+"?([\w,-]+)"?/);
    expect(m, "approval.yml thiếu --sensors").not.toBeNull();
    return m![1]!.split(",");
  };

  it("mọi tên trong --sensors có trong registry (CLI chỉ warn rồi bỏ qua tên lạ)", () => {
    const known = new Set(allSensors().map((s) => s.name));
    expect(sensorsTrongYml().filter((n) => !known.has(n))).toEqual([]);
  });

  it("approval.yml chạy đúng protected-paths + mọi sensor mayRequireApproval", () => {
    const expected = new Set([
      "protected-paths",
      ...allSensors()
        .filter((s) => s.mayRequireApproval)
        .map((s) => s.name),
    ]);
    expect([...new Set(sensorsTrongYml())].sort()).toEqual([...expected].sort());
  });

  it("sensor nào gán requiresApproval (literal hay biến) thì phải khai mayRequireApproval", () => {
    const dir = path.join(SRC_DIR, "sensors");
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".ts") || f.endsWith(".test.ts")) continue;
      const src = readFileSync(path.join(dir, f), "utf8");
      if (/requiresApproval\s*:/.test(src))
        expect(src, `${f} đặt requiresApproval nhưng thiếu mayRequireApproval`).toMatch(
          /mayRequireApproval:\s*true/,
        );
    }
  });
});
