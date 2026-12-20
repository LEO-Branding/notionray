import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createContext } from "./context.js";
import { buildReport, renderMarkdown } from "./report.js";
import { chayMotSensor } from "./run-sensor.js";
import { matchProtected } from "./sensors/protected-paths.js";
import { allSensors } from "./sensor-registry.js";
import type { SensorResult } from "./types.js";

// Whitelist cho --base: chỉ ký tự hợp lệ của git ref (chống injection — trên
// win32 runCommand chạy qua shell, args KHÔNG được escape; xem context.ts).
// CỐ Ý loại `^`: cmd.exe coi `^` là ký tự escape, `HEAD^...HEAD` bị nuốt thành
// `HEAD...HEAD` → diff RỖNG → secret-scan/protected-paths pass GIẢ trên Windows.
// Dùng `HEAD~1` (tương đương first-parent, `~` không phải meta của cmd) thay cho
// `HEAD^`. Bộ ký tự còn lại không chứa metachar nào của cmd (& | < > ( ) % ").
const BASE_REF_RE = /^[\w./@~-]+$/;

// Nháy quanh `--` là CỐ Ý, đừng "dọn" cho gọn: PowerShell 7 coi `--` trần là
// end-of-parsing token và XOÁ nó, nên `npm run verify -- --base x` chạy trong PS
// thành `npm run verify --base x` → npm nuốt flag → CLI không thấy `--base` →
// fallback diff-với-HEAD → `Files changed: 0` → PASS GIẢ, im lặng. Dạng có nháy
// chạy đúng ở cả PowerShell lẫn bash (bash bóc nháy, npm vẫn nhận `--`).
function usage(msg: string): never {
  console.error(msg);
  console.error(
    "Usage:\n" +
      '  npm run verify "--" [--sensors a,b] [--base <git-ref>] [--report <file.json>] [--task <text>]',
  );
  process.exit(2);
}

// Đọc 1 flag `--<name> <value>` từ mảng args.
function argOf(rest: string[], name: string): string | undefined {
  const i = rest.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = rest[i + 1];
  // Flag có mặt nhưng thiếu giá trị (hết args hoặc dính flag kế tiếp) → lỗi
  // rõ ràng thay vì âm thầm nuốt flag kế / chạy toàn bộ sensors.
  if (v === undefined || v.startsWith("--")) usage(`--${name} requires a value`);
  return v;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "verify") return runVerify(rest);
  usage(`unknown command: ${cmd ?? "(none)"}`);
}

async function runVerify(rest: string[]) {
  // src/cli.ts → tools/harness/src → repo root (fileURLToPath thay vì
  // import.meta.dirname để tương thích Node < 20.11)
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
  const baseRef = argOf(rest, "base");
  if (baseRef !== undefined && !BASE_REF_RE.test(baseRef)) {
    usage(`invalid --base ref: ${baseRef}`);
  }
  const ctx = createContext(repoRoot, baseRef);
  const registry = allSensors(baseRef);
  const only = argOf(rest, "sensors")?.split(",");
  if (only) {
    const known = new Set(registry.map((s) => s.name));
    const unknown = only.filter((n) => !known.has(n));
    if (unknown.length > 0) console.warn(`unknown sensors ignored: ${unknown.join(", ")}`);
  }
  const sensors = only ? registry.filter((s) => only.includes(s.name)) : registry;
  if (sensors.length === 0) usage("no sensors selected — check --sensors value");

  // Validate --report sớm (trước khi chạy sensors) để fail nhanh khi sai.
  const out = argOf(rest, "report") ?? "verification-report.json";
  if (!out.endsWith(".json")) {
    // Bắt buộc .json để file .md sinh kèm không ghi đè chính file json.
    usage(`--report must end with .json, got: ${out}`);
  }
  const outPath = path.resolve(repoRoot, out);
  if (!outPath.startsWith(repoRoot + path.sep)) {
    usage(`--report must resolve inside the repo, got: ${out}`);
  }

  const results: SensorResult[] = [];
  for (const s of sensors) {
    results.push(await chayMotSensor(s, ctx));
  }

  const branch = (await ctx.runCommand("git", ["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
  const commit = (await ctx.runCommand("git", ["rev-parse", "--short", "HEAD"])).stdout.trim();
  const changed = await ctx.changedFiles();
  const rules = JSON.parse(
    await readFile(path.join(repoRoot, "tools/harness/rules/protected-paths.json"), "utf8"),
  ) as { patterns: string[] };

  const report = buildReport({
    branch,
    commit,
    filesChanged: changed.length,
    results,
    // Cố ý match lại ở đây (trùng logic với protected-paths sensor): report giữ
    // đúng risk/approval kể cả khi sensor đó bị loại bởi --sensors.
    protectedPathsTouched: matchProtected(changed, rules.patterns),
    task: argOf(rest, "task"),
    previewUrl: process.env.PREVIEW_URL || undefined,
  });

  await writeFile(outPath, JSON.stringify(report, null, 2));
  await writeFile(outPath.replace(/\.json$/, ".md"), renderMarkdown(report));

  console.log(`\n${renderMarkdown(report)}`);
  process.exit(report.passed ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
