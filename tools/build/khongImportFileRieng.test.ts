import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Test này nằm ở phần công khai nên KHÔNG import khoiRieng.ts (file riêng): đọc danh sách và
// kiểm tiền tố ngay tại đây để bất biến sống sót sau bước xuất.
const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tepDanhSach = path.join(goc, "tools/xuat/danh-sach-rieng.json");
// Repo công khai đã xuất không còn danh sách (và không còn file riêng nào để import nhầm).
const coDanhSach = existsSync(tepDanhSach);

const duongDanRieng: string[] = coDanhSach ? (JSON.parse(readFileSync(tepDanhSach, "utf8")) as { duongDan: string[] }).duongDan : [];
const laRieng = (rel: string) => duongDanRieng.some((m) => (m.endsWith("/") ? rel.startsWith(m) : rel === m));

const DUOI_MA = /\.(ts|tsx|mts|mjs|js)$/;
const MAU_IMPORT = [
  /\b(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

/** Các đường dẫn tương đối (từ gốc repo) mà một specifier có thể trỏ tới. */
function ungVien(tuFile: string, spec: string): string[] {
  const co = path.posix.normalize(path.posix.join(path.posix.dirname(tuFile), spec));
  const ra = [co];
  const doi = co.replace(/\.js$/, ".ts");
  if (doi !== co) ra.push(doi, co.replace(/\.js$/, ".tsx"));
  for (const d of [".ts", ".tsx", ".mjs", ".js"]) ra.push(co + d, co + "/index" + d);
  return ra;
}

describe.skipIf(!coDanhSach)("file công khai không import file nằm trong danh sách riêng", () => {
  const tepTheoDoi = execFileSync("git", ["ls-files"], { cwd: goc, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\n")
    .filter(Boolean);
  const ma = tepTheoDoi.filter((f) => DUOI_MA.test(f) && !laRieng(f) && existsSync(path.join(goc, f)));

  it("đã quét đủ nhiều file (không vacuous)", () => {
    expect(ma.length).toBeGreaterThan(50);
    expect(duongDanRieng.length).toBeGreaterThan(0);
  });

  it("không có import tương đối nào trỏ vào mục riêng", () => {
    const viPham: string[] = [];
    for (const f of ma) {
      const nguon = readFileSync(path.join(goc, f), "utf8");
      for (const mau of MAU_IMPORT) {
        for (const m of nguon.matchAll(mau)) {
          // Vite cho đuôi `?raw`/`?url` sau đường dẫn file; bỏ đi để so với danh sách riêng.
          const spec = m[1].replace(/[?#].*$/, "");
          if (!spec.startsWith(".")) continue;
          const dich = ungVien(f, spec).find((c) => laRieng(c));
          if (dich) viPham.push(`${f} -> ${dich}`);
        }
      }
    }
    expect(viPham).toEqual([]);
  });
});
