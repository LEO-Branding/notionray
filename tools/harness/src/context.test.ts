import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createContext } from "./context.js";

// Dùng repo git thật (chính repo này) — context là lớp mỏng quanh git.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

describe("createContext", () => {
  it("runCommand returns exitCode 0 for a valid command", async () => {
    const ctx = createContext(repoRoot);
    const res = await ctx.runCommand("git", ["--version"]);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain("git version");
  });

  it("changedFiles rejects loudly on a bad base ref (no silent empty diff)", async () => {
    const ctx = createContext(repoRoot, "definitely-not-a-ref");
    await expect(ctx.changedFiles()).rejects.toThrow(/git diff .* failed/);
  });

  it("changedFiles lists both sides of a rename and non-ASCII paths unquoted", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "harness-ctx-"));
    try {
      const git = (...args: string[]) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
          cwd: dir,
          stdio: "pipe",
        });
      git("init", "-q", "-b", "main");
      mkdirSync(path.join(dir, "protected"));
      writeFileSync(path.join(dir, "protected", "keep.txt"), "line one\nline two\nline three\n");
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      mkdirSync(path.join(dir, "elsewhere"));
      git("mv", "protected/keep.txt", "elsewhere/keep.txt");
      writeFileSync(path.join(dir, "ghi-chú.txt"), "x\n");
      git("add", "-A");
      git("commit", "-q", "-m", "move");
      writeFileSync(path.join(dir, "chưa-add.txt"), "y\n");

      const files = await createContext(dir, "HEAD~1").changedFiles();
      expect(files).toContain("protected/keep.txt");
      expect(files).toContain("elsewhere/keep.txt");
      expect(files).toContain("ghi-chú.txt");
      expect(files).toContain("chưa-add.txt");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("memoizes changedFiles (no repeated git spawns per run)", async () => {
    const ctx = createContext(repoRoot);
    const [a, b] = await Promise.all([ctx.changedFiles(), ctx.changedFiles()]);
    expect(a).toBe(b); // cùng một instance → cùng một promise được cache
  });

  it("runCommand chạy trong cwd con khi được truyền (tương đối so với repoRoot)", async () => {
    // Gate dependency-audit quét server/ dựa hoàn toàn vào hợp đồng này. Sai ở đây
    // nghĩa là audit vẫn chạy, vẫn báo xanh, nhưng quét nhầm thư mục.
    const ctx = createContext(repoRoot);
    const goc = await ctx.runCommand("node", ["-e", "process.stdout.write(process.cwd())"]);
    const con = await ctx.runCommand("node", ["-e", "process.stdout.write(process.cwd())"], {
      cwd: "server",
    });
    expect(goc.exitCode).toBe(0);
    expect(con.exitCode).toBe(0);
    expect(con.stdout).not.toBe(goc.stdout);
    expect(con.stdout.endsWith("server")).toBe(true);
  });
});
