import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { timThuMucPluginRieng } from "./pluginRieng.js";

const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const THU_MUC_QUET = ["src", "server/src", "tools", "e2e"];

async function lietKeFileTs(dir: string): Promise<string[]> {
  const ketQua: string[] = [];
  let muc;
  try {
    muc = await readdir(dir, { withFileTypes: true });
  } catch {
    return ketQua;
  }
  for (const m of muc) {
    if (m.name === "node_modules" || m.name === "dist") continue;
    const p = path.join(dir, m.name);
    if (m.isDirectory()) ketQua.push(...(await lietKeFileTs(p)));
    else if (/\.tsx?$/.test(m.name)) ketQua.push(p);
  }
  return ketQua;
}

const TEST_NAY = "tools/build/khongPhuThuocPluginRieng.test.ts";

// Khớp cả `./plugins/<id>` không có dấu / cuối (import thư mục) lẫn glob/import() động trỏ vào thư mục.
async function timViPham(thuMucGoc: string): Promise<string[]> {
  const thuMucRieng = timThuMucPluginRieng(thuMucGoc);
  const viPham: string[] = [];
  const files = (await Promise.all(THU_MUC_QUET.map((d) => lietKeFileTs(path.join(thuMucGoc, d))))).flat();
  for (const f of files) {
    const tuongDoi = path.relative(thuMucGoc, f).split(path.sep).join("/");
    // File test này tự nêu mẫu nên không quét chính nó.
    if (tuongDoi === TEST_NAY) continue;
    if (thuMucRieng.some((t) => tuongDoi.startsWith(t + "/"))) continue;
    const noiDung = await readFile(f, "utf8");
    for (const t of thuMucRieng) {
      const id = t.split("/").pop()!;
      if (new RegExp("plugins/" + id + "[/'\"`]").test(noiDung)) viPham.push(tuongDoi + " -> " + t);
    }
  }
  return viPham;
}

// Job core-only xoá thư mục plugin riêng tư rồi build/test: lõi mà import vào đó thì vỡ ở CI, nên chặn từ đây.
describe("lõi không phụ thuộc plugin riêng tư", () => {
  it("không file nào ngoài thư mục plugin riêng import đường dẫn plugins/<id>", async () => {
    expect(await timViPham(goc)).toEqual([]);
  });

  it("báo vi phạm khi lõi import thư mục plugin riêng, kể cả không có dấu / cuối", async () => {
    const tam = await mkdtemp(path.join(tmpdir(), "plugin-rieng-"));
    try {
      await mkdir(path.join(tam, "src/plugins/rieng-x"), { recursive: true });
      await writeFile(path.join(tam, "src/plugins/rieng-x/plugin.json"), JSON.stringify({ id: "rieng-x", rieng: true }));
      await writeFile(path.join(tam, "src/plugins/rieng-x/index.ts"), "export const x = 1;\n");
      await writeFile(path.join(tam, "src/loi.ts"), "import { x } from './plugins/rieng-x'\n");
      await writeFile(path.join(tam, "src/sach.ts"), "export const y = 2;\n");
      expect(await timViPham(tam)).toEqual(["src/loi.ts -> src/plugins/rieng-x"]);
    } finally {
      await rm(tam, { recursive: true, force: true });
    }
  });
});
