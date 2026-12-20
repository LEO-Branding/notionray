import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CommandResult, SensorContext } from "../types.js";
import { secretScanSensor } from "./secret-scan.js";
import { protectedPathsSensor } from "./protected-paths.js";

// Chặn readFile cho file "locked.ts" để mô phỏng EACCES (không tạo được EACCES thật
// một cách đáng tin cậy trên Windows); mọi path khác dùng fs thật.
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  const readFile = (async (file: unknown, opts: unknown) => {
    if (String(file).replace(/\\/g, "/").endsWith("/locked.ts")) {
      throw Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    }
    return actual.readFile(file as never, opts as never);
  }) as typeof actual.readFile;
  return { ...actual, readFile };
});

function ctxFor(repoRoot: string, files: string[]): SensorContext {
  return {
    repoRoot,
    async runCommand(): Promise<CommandResult> {
      return { exitCode: 0, stdout: "", stderr: "" };
    },
    async changedFiles() {
      return files;
    },
  };
}

let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "harness-sensors-"));
  await mkdir(path.join(root, "src"), { recursive: true });
  // Fixture ghép chuỗi để pattern secret KHÔNG xuất hiện nguyên văn trong file
  // test này — tránh secret-scan tự flag chính nó (cùng quy ước secret-scan.test.ts).
  const fakeKey = ["sk-ant-api03", "abc123def456ghi789"].join("-");
  await writeFile(path.join(root, "src", "app.ts"), `const k = "${fakeKey}";\n`, "utf8");
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("secretScanSensor.run", () => {
  it("scans changed files, skips deleted files and directories", async () => {
    const outcome = await secretScanSensor.run(
      ctxFor(root, ["src/app.ts", "deleted-in-diff.ts", "src"]),
    );
    expect(outcome.status).toBe("fail");
    expect(outcome.details).toContain("src/app.ts: anthropic-key");
  });

  it("rejects loudly on non-ENOENT read errors instead of passing", async () => {
    await expect(secretScanSensor.run(ctxFor(root, ["src/locked.ts"]))).rejects.toThrow(/EACCES/);
  });
});

describe("protectedPathsSensor (rules file)", () => {
  it("loads patterns from the rules file and reports touched paths", async () => {
    await writeFile(
      path.join(root, "rules.json"),
      JSON.stringify({ patterns: ["packages/auth/**"] }),
      "utf8",
    );
    const sensor = protectedPathsSensor("rules.json");
    const outcome = await sensor.run(
      ctxFor(root, ["packages/auth/src/auth.ts", "apps/web/page.tsx"]),
    );
    expect(outcome.status).toBe("pass");
    expect(outcome.summary).toContain("1 protected path(s) touched");
    expect(outcome.details).toBe("packages/auth/src/auth.ts");
  });
});
