import { readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { pathToFileURL } from "node:url";

const execFileAsync = promisify(execFile);

export interface VersionJson {
  status: "ok";
  sha: string;
  version: string;
  builtAt: string;
}

/** Chuẩn hoá sha về 12 ký tự hex thường — sensor và script triển khai so khớp đúng chuỗi này. */
export function normalizeSha(raw: string | undefined): string {
  const sha = (raw ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{12,40}$/.test(sha)) throw new Error(`sha không hợp lệ: "${raw ?? ""}"`);
  return sha.slice(0, 12);
}

export function buildVersionJson(sha: string, version: string, builtAt: Date): VersionJson {
  return { status: "ok", sha, version, builtAt: builtAt.toISOString() };
}

/**
 * Sinh dist/version.json — health endpoint của release/preview.
 * Ưu tiên env GIT_SHA (CI truyền vào — checkout của CI có thể là merge commit,
 * env mới là sha muốn công bố); fallback `git rev-parse HEAD` cho build local.
 */
export async function generateVersion(repoRoot: string): Promise<string> {
  const envSha = process.env.GIT_SHA;
  const sha = normalizeSha(
    envSha ?? (await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: repoRoot })).stdout,
  );
  const pkg = JSON.parse(await readFile(path.join(repoRoot, "package.json"), "utf8")) as {
    version: string;
  };
  const outPath = path.join(repoRoot, "dist", "version.json");
  try {
    await writeFile(outPath, JSON.stringify(buildVersionJson(sha, pkg.version, new Date()), null, 2) + "\n");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("dist/ chưa tồn tại — chạy vite build trước khi sinh version.json");
    }
    throw err;
  }
  return outPath;
}

// Chạy trực tiếp (npm run build): sinh file rồi thoát; import từ test thì không tự chạy.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  generateVersion(process.cwd())
    .then((p) => console.log(`đã ghi ${p}`))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
