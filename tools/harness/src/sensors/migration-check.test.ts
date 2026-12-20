import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CommandResult, SensorContext } from "../types.js";
import { migrationCheckSensor, STORAGE_FILE } from "./migration-check.js";

/**
 * Fake ctx: chặn đúng hai lệnh git mà sensor dùng (`git show`, `git log`);
 * mọi lệnh khác là bug của sensor → ném để test đỏ rõ ràng.
 */
function gitCtx(
  repoRoot: string,
  files: string[],
  opts: { baseContent?: string; log?: string },
): SensorContext {
  return {
    repoRoot,
    async runCommand(cmd, args): Promise<CommandResult> {
      if (cmd === "git" && args[0] === "show") {
        return opts.baseContent === undefined
          ? { exitCode: 128, stdout: "", stderr: "fatal: path not in ref" }
          : { exitCode: 0, stdout: opts.baseContent, stderr: "" };
      }
      if (cmd === "git" && args[0] === "log") {
        return { exitCode: 0, stdout: opts.log ?? "", stderr: "" };
      }
      throw new Error(`lệnh không mong đợi: ${cmd} ${args.join(" ")}`);
    },
    async changedFiles() {
      return files;
    },
  };
}

const V2_SOURCE = "export const CURRENT_VERSION = 2;\n";
const V3_SOURCE = "export const CURRENT_VERSION = 3;\n";

let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "harness-migration-"));
  await mkdir(path.join(root, "src", "persistence"), { recursive: true });
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

/** Ghi storage.ts + một file test fixture vào cây làm việc giả. */
async function seed(workingSource: string, fixtureContent: string): Promise<void> {
  await writeFile(path.join(root, STORAGE_FILE), workingSource, "utf8");
  await writeFile(
    path.join(root, "src", "persistence", "storage.test.ts"),
    fixtureContent,
    "utf8",
  );
}

describe("migrationCheckSensor", () => {
  it("storage.ts không nằm trong diff → skipped", async () => {
    const outcome = await migrationCheckSensor("origin/main").run(
      gitCtx(root, ["src/App.tsx"], {}),
    );
    expect(outcome.status).toBe("skipped");
  });

  it("đụng storage.ts nhưng CURRENT_VERSION giữ nguyên → pass", async () => {
    await seed(V2_SOURCE, "expect(fixture.version).toBe(1);");
    const outcome = await migrationCheckSensor("origin/main").run(
      gitCtx(root, [STORAGE_FILE], { baseContent: V2_SOURCE }),
    );
    expect(outcome.status).toBe("pass");
    expect(outcome.summary).toContain("giữ nguyên");
  });

  it("version đổi + có ghi chú migration + có fixture dữ liệu version cũ → pass", async () => {
    await seed(V3_SOURCE, "const fixtureV2Input = { version: 2, pages: [] };");
    const outcome = await migrationCheckSensor("origin/main").run(
      gitCtx(root, [STORAGE_FILE], {
        baseContent: V2_SOURCE,
        log: "feat: nâng schema v3\n\nmigration: thêm field mới; rollback: hạ version là đủ",
      }),
    );
    expect(outcome.status).toBe("pass");
  });

  it("oldVersion không đọc được (file/repo mới) → bỏ điều kiện fixture, chỉ cần ghi chú migration → pass", async () => {
    await seed(V3_SOURCE, "expect(loaded.version).toBe(CURRENT_VERSION);");
    const outcome = await migrationCheckSensor("origin/main").run(
      gitCtx(root, [STORAGE_FILE], {
        log: "feat: khởi tạo schema v3\n\nmigration: dữ liệu mới, không cần rollback",
      }),
    );
    expect(outcome.status).toBe("pass");
  });

  it("version đổi nhưng commit message thiếu từ khóa migration/rollback → fail nêu rõ", async () => {
    await seed(V3_SOURCE, "const fixtureV3 = { version: 3, pages: [] };");
    const outcome = await migrationCheckSensor("origin/main").run(
      gitCtx(root, [STORAGE_FILE], { baseContent: V2_SOURCE, log: "feat: đổi schema" }),
    );
    expect(outcome.status).toBe("fail");
    expect(outcome.details).toContain("commit message");
  });

  it("version đổi nhưng không fixture nào chứa dữ liệu version cũ → fail nêu rõ", async () => {
    await seed(V3_SOURCE, "expect(loaded.version).toBe(CURRENT_VERSION);");
    const outcome = await migrationCheckSensor("origin/main").run(
      gitCtx(root, [STORAGE_FILE], {
        baseContent: V2_SOURCE,
        log: "feat: có migration và rollback plan",
      }),
    );
    expect(outcome.status).toBe("fail");
    expect(outcome.details).toContain("fixture");
  });

  it("working tree không còn CURRENT_VERSION đọc được → fail (sensor mù là fail, không pass)", async () => {
    await seed("export const KHONG_CO_VERSION = true;\n", "x");
    const outcome = await migrationCheckSensor("origin/main").run(
      gitCtx(root, [STORAGE_FILE], { baseContent: V2_SOURCE }),
    );
    expect(outcome.status).toBe("fail");
    expect(outcome.summary).toContain("CURRENT_VERSION");
  });

  it("storage.ts bị xóa khỏi working tree → fail", async () => {
    await rm(path.join(root, STORAGE_FILE), { force: true });
    const outcome = await migrationCheckSensor("origin/main").run(
      gitCtx(root, [STORAGE_FILE], { baseContent: V2_SOURCE }),
    );
    expect(outcome.status).toBe("fail");
    expect(outcome.summary).toContain("bị xóa");
  });
});
