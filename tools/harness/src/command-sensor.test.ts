import { describe, expect, it } from "vitest";
import { commandSensor } from "./command-sensor.js";
import type { SensorContext } from "./types.js";

function ctx(exitCode: number, stderr = ""): SensorContext {
  return {
    repoRoot: "/repo",
    runCommand: async () => ({ exitCode, stdout: "out", stderr }),
    changedFiles: async () => [],
  };
}

describe("commandSensor", () => {
  it("passes when command exits 0", async () => {
    const s = commandSensor("lint", "format-lint", "npm", ["run", "lint"]);
    expect((await s.run(ctx(0))).status).toBe("pass");
  });
  it("fails with stderr in details when command exits non-zero", async () => {
    const s = commandSensor("lint", "format-lint", "npm", ["run", "lint"]);
    const r = await s.run(ctx(1, "eslint error"));
    expect(r.status).toBe("fail");
    expect(r.details).toContain("eslint error");
  });
  it("prefixes a truncation marker when output exceeds 4000 chars", async () => {
    const s = commandSensor("lint", "format-lint", "npm", ["run", "lint"]);
    const r = await s.run(ctx(1, "x".repeat(8000)));
    expect(r.details).toMatch(/^…\(truncated\) /);
    expect(r.details!.length).toBeLessThanOrEqual(4020);
  });
  it("forwards timeoutMs to runCommand", async () => {
    let seen: { timeoutMs?: number } | undefined;
    const context: SensorContext = {
      repoRoot: "/repo",
      runCommand: async (_cmd, _args, opts) => {
        seen = opts;
        return { exitCode: 0, stdout: "", stderr: "" };
      },
      changedFiles: async () => [],
    };
    const s = commandSensor("build", "build", "npm", ["run", "build"], { timeoutMs: 60_000 });
    await s.run(context);
    expect(seen).toEqual({ timeoutMs: 60_000 });
  });
});
