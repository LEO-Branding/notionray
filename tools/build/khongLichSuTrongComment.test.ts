import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { timThamChieuLichSu, trichComment } from "./lichSuComment.js";
import { timThuMucPluginRieng } from "./pluginRieng.js";

// Đọc danh sách riêng trực tiếp (không import khoiRieng.ts) để test sống sót sau bước xuất.
const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tepDanhSach = path.join(goc, "tools/xuat/danh-sach-rieng.json");
const duongDanRieng: string[] = existsSync(tepDanhSach)
  ? (JSON.parse(readFileSync(tepDanhSach, "utf8")) as { duongDan: string[] }).duongDan
  : [];
const thuMucPluginRieng = timThuMucPluginRieng(goc).map((p) => p + "/");
const laRieng = (rel: string) =>
  duongDanRieng.some((m) => (m.endsWith("/") ? rel.startsWith(m) : rel === m)) || thuMucPluginRieng.some((p) => rel.startsWith(p));

/** Mỗi task dọn comment thêm phạm vi của nó vào đây; guard giữ cho phạm vi đã dọn không bị tái nhiễm. */
export const PHAM_VI: { tien: string; loai: "code" | "test" | "all" }[] = [
  { tien: "mcp/src/", loai: "all" },
  { tien: "e2e/", loai: "all" },
  { tien: "tools/", loai: "all" },
  { tien: "scripts/", loai: "all" },
  { tien: "server/src/", loai: "all" },
  { tien: "src/", loai: "all" },
];

const LA_FILE_TEST = /\.(test|spec)\.[cm]?[jt]sx?$/;
const DUOI_QUET = /\.(ts|tsx|mjs|js|css)$/;
// Chính các file định nghĩa và kiểm luật nên phải chứa mẫu lịch sử làm ví dụ.
const MIEN_TRU = new Set([
  "tools/build/lichSuComment.ts",
  "tools/build/lichSuComment.test.ts",
  "tools/build/khongLichSuTrongComment.test.ts",
  "tools/build/chiDoiComment.mjs",
]);

const tepTheoDoi = execFileSync("git", ["ls-files", "-z"], { cwd: goc, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
  .split("\0")
  .filter(Boolean)
  .map((f) => f.replace(/\\/g, "/"));

function fileTrongPhamVi(p: { tien: string; loai: "code" | "test" | "all" }): string[] {
  return tepTheoDoi.filter((f) => {
    if (!f.startsWith(p.tien) || !DUOI_QUET.test(f) || MIEN_TRU.has(f) || laRieng(f)) return false;
    if (/(^|\/)(node_modules|dist)\//.test(f) || !existsSync(path.join(goc, f))) return false;
    if (p.loai === "all") return true;
    return LA_FILE_TEST.test(f) === (p.loai === "test");
  });
}

describe("comment và tên test không kể lịch sử", () => {
  it.each(PHAM_VI)("$tien ($loai)", (p) => {
    const files = fileTrongPhamVi(p);
    expect(files.length).toBeGreaterThan(0);
    const viPham: string[] = [];
    for (const f of files) {
      const nguon = readFileSync(path.join(goc, f), "utf8");
      for (const c of trichComment(nguon, f)) {
        const loai = timThamChieuLichSu(c.text, f.endsWith(".css"));
        if (loai) viPham.push(`${f}:${c.dong} ${loai} ${c.text.replace(/\s+/g, " ").slice(0, 80)}`);
      }
    }
    expect(viPham).toEqual([]);
  });
});
