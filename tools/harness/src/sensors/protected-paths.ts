import type { Sensor } from "../types.js";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Glob tối giản: hỗ trợ ** (mọi cấp), * (một cấp) và so khớp exact.
 * Lưu ý: `files` phải là đường dẫn tương đối dùng dấu `/` (đúng như output của git),
 * kể cả trên Windows.
 */
export function matchProtected(files: string[], patterns: string[]): string[] {
  const regexes = patterns.map((p) => {
    const escaped = p
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*/g, "§§")
      .replace(/\*/g, "[^/]*")
      .replace(/§§/g, ".*");
    return new RegExp(`^${escaped}$`);
  });
  return files.filter((f) => regexes.some((re) => re.test(f)));
}

export function protectedPathsSensor(
  rulesFile = "tools/harness/rules/protected-paths.json",
): Sensor {
  return {
    name: "protected-paths",
    category: "protected-paths",
    async run(ctx) {
      const rules = JSON.parse(await readFile(path.join(ctx.repoRoot, rulesFile), "utf8")) as {
        patterns: string[];
      };
      const touched = matchProtected(await ctx.changedFiles(), rules.patterns);
      if (touched.length === 0) return { status: "pass", summary: "no protected paths touched" };
      return {
        status: "pass", // không fail — chỉ nâng risk/approval, report builder xử lý
        summary: `${touched.length} protected path(s) touched — human approval required`,
        details: touched.join("\n"),
      };
    },
  };
}
