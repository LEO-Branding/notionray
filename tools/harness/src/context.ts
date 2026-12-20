import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import type { CommandResult, SensorContext } from "./types.js";

const exec = promisify(execFile);

export function createContext(repoRoot: string, baseRef?: string): SensorContext {
  async function runCommand(
    cmd: string,
    args: string[],
    opts?: { timeoutMs?: number; cwd?: string },
  ): Promise<CommandResult> {
    try {
      const { stdout, stderr } = await exec(cmd, args, {
        // cwd tương đối so với repoRoot — nơi gọi không phải biết repoRoot nằm ở
        // đâu tuyệt đối, và không tự đi ra ngoài repo được bằng đường dẫn tuyệt đối.
        cwd: opts?.cwd === undefined ? repoRoot : join(repoRoot, opts.cwd),
        maxBuffer: 50 * 1024 * 1024,
        // Mặc định 15 phút — sensor treo không được treo harness. Lưu ý win32:
        // timeout kill cmd.exe wrapper (do shell:true) nhưng có thể bỏ rơi
        // (orphan) tiến trình cháu do wrapper spawn ra.
        timeout: opts?.timeoutMs ?? 15 * 60 * 1000,
        // SECURITY: shell chỉ bật trên Windows vì `npm`/`npx` là .cmd shim (execFile
        // không chạy trực tiếp được). Với shell:true, args được ghép vào command
        // line KHÔNG escape — mọi giá trị người dùng đưa vào phải được validate
        // trước. cmd names là hằng số nội bộ (git, npm); riêng baseRef LÀ user
        // input (--base) và đã được validate bằng whitelist regex tại biên CLI
        // (cli.ts) trước khi tới đây.
        shell: process.platform === "win32",
      });
      return { exitCode: 0, stdout, stderr };
    } catch (err) {
      const e = err as {
        code?: number | string;
        stdout?: string;
        stderr?: string;
        killed?: boolean;
      };
      return {
        exitCode: typeof e.code === "number" ? e.code : 1,
        stdout: e.stdout ?? "",
        stderr: (e.killed ? "[timeout] " : "") + (e.stderr ?? String(err)),
      };
    }
  }

  async function computeChangedFiles(): Promise<string[]> {
    // Ưu tiên so với base ref (CI truyền vào), fallback: diff HEAD + untracked.
    // Git lỗi (base ref sai/chưa fetch) phải FAIL TO TIẾNG — diff rỗng âm thầm
    // sẽ làm secret-scan/protected-paths/migration-check pass giả.
    const range = baseRef ? [`${baseRef}...HEAD`] : ["HEAD"];
    // --no-renames: a rename would otherwise list only the destination, so moving a file OUT of a
    // protected path would escape approval. quotePath=false: git quotes non-ASCII paths ("ghi-ch\303\272"),
    // which no pattern matches and no readFile finds.
    const diff = await runCommand("git", [
      "-c",
      "core.quotePath=false",
      "diff",
      "--name-only",
      "--no-renames",
      ...range,
    ]);
    if (diff.exitCode !== 0) {
      throw new Error(
        `git diff --name-only ${range.join(" ")} failed (exit ${diff.exitCode}): ${diff.stderr}`,
      );
    }
    const untracked = await runCommand("git", [
      "-c",
      "core.quotePath=false",
      "ls-files",
      "--others",
      "--exclude-standard",
    ]);
    if (untracked.exitCode !== 0) {
      throw new Error(
        `git ls-files --others failed (exit ${untracked.exitCode}): ${untracked.stderr}`,
      );
    }
    const all = `${diff.stdout}\n${untracked.stdout}`;
    return [
      ...new Set(
        all
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ];
  }

  // Memoize: nhiều sensor cùng gọi changedFiles trong một run — chỉ spawn git
  // một lần (rejection cũng được cache: fail thì fail nhất quán cho mọi sensor).
  let changedFilesPromise: Promise<string[]> | undefined;
  function changedFiles(): Promise<string[]> {
    changedFilesPromise ??= computeChangedFiles();
    return changedFilesPromise;
  }

  return { repoRoot, runCommand, changedFiles };
}
