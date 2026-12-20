import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

// Chạy CLI thật qua subprocess (node + tsx) để chốt HỢP ĐỒNG exit-code §2 của
// harness-spec: usage error / verb lạ → exit 2. Fork này chỉ còn verb `verify`
// (persist/release-record bị bỏ — không có app DB); test khóa việc các verb cũ
// giờ là verb lạ, không âm thầm làm gì đó khác.
const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const tsxCli = require.resolve("tsx/cli"); // dist/cli.mjs — chạy được bằng node, không cần shell
const cliPath = fileURLToPath(new URL("./cli.ts", import.meta.url));

/** Spawn `node tsx src/cli.ts <args>` và trả về đúng exit code (kể cả khác 0). */
async function runCli(args: string[]): Promise<number> {
  try {
    await execFileAsync(process.execPath, [tsxCli, cliPath, ...args]);
    return 0;
  } catch (err) {
    // execFile reject khi child exit != 0; err.code = exit code (số).
    const code = (err as { code?: unknown }).code;
    return typeof code === "number" ? code : 1;
  }
}

describe("harness CLI (usage contract §2)", () => {
  it("exits 2 khi không có verb", async () => {
    expect(await runCli([])).toBe(2);
  }, 30_000);

  it("exits 2 với verb lạ (persist đã bị bỏ khỏi fork này)", async () => {
    expect(await runCli(["persist", "--report", "x.json"])).toBe(2);
  }, 30_000);

  it("exits 2 khi flag thiếu giá trị (verify --sensors)", async () => {
    expect(await runCli(["verify", "--sensors"])).toBe(2);
  }, 30_000);

  it("exits 2 khi --report không phải .json", async () => {
    // --sensors lint để nếu validate hỏng thì cũng không chạy full suite;
    // validate --report xảy ra TRƯỚC khi sensor nào chạy nên vẫn nhanh.
    expect(await runCli(["verify", "--sensors", "lint", "--report", "out.txt"])).toBe(2);
  }, 30_000);
});

// BASE_REF_RE là whitelist chống injection (win32 runCommand shell:true không
// escape args). Validate --base xảy ra TRƯỚC mọi sensor nên các case reject nhanh.
describe("harness CLI — validate --base (chống injection + caret win32)", () => {
  it.each([["origin/main; rm -rf /"], ["a`id`"], ["$(id)"], ["a|b"], ["a b"], ["a&b"]])(
    "exits 2 với --base %j (ký tự shell không hợp lệ)",
    async (ref) => {
      expect(await runCli(["verify", "--sensors", "lint", "--base", ref])).toBe(2);
    },
    30_000,
  );

  it("exits 2 với --base HEAD^ (caret bị cmd.exe nuốt → cấm; dùng HEAD~1)", async () => {
    expect(await runCli(["verify", "--sensors", "lint", "--base", "HEAD^"])).toBe(2);
  }, 30_000);
});
