import { describe, expect, it, vi } from "vitest";
import { chayMotSensor } from "./run-sensor.js";
import type { Sensor, SensorContext } from "./types.js";

const ctx: SensorContext = { repoRoot: "/repo", runCommand: vi.fn(), changedFiles: vi.fn(async () => []) };

describe("chayMotSensor", () => {
  it("trả outcome của sensor kèm name/category/durationMs khi chạy thành công", async () => {
    const s: Sensor = { name: "lint", category: "format-lint", run: async () => ({ status: "pass", summary: "ok" }) };
    const r = await chayMotSensor(s, ctx);
    expect(r).toMatchObject({ name: "lint", category: "format-lint", status: "pass", summary: "ok" });
    expect(r.durationMs).toBeGreaterThanOrEqual(0);
  });

  // harness-spec §3: verification-report.json must ALWAYS exist — a sensor that
  // throws (a bug, not a deliberate fail) must not take the whole verify run down.
  it("sensor ném Error → thành SensorResult fail thay vì làm sập verify", async () => {
    const s: Sensor = {
      name: "boom",
      category: "custom",
      run: async () => { throw new Error("kaboom"); },
    };
    const r = await chayMotSensor(s, ctx);
    expect(r.status).toBe("fail");
    expect(r.summary).toContain("kaboom");
    expect(r.name).toBe("boom");
    expect(r.category).toBe("custom");
    expect(r.details).toContain("kaboom");
  });

  it("sensor ném giá trị không phải Error vẫn thành SensorResult fail", async () => {
    const s: Sensor = {
      name: "weird",
      category: "custom",
      run: async () => { throw "not an Error"; },
    };
    const r = await chayMotSensor(s, ctx);
    expect(r.status).toBe("fail");
    expect(r.summary).toContain("not an Error");
  });
});
