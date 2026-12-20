import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { docIdPlugin, kiemPluginKhaiBao, timThuMucPluginRieng } from "./pluginRieng.js";

describe("kiemPluginKhaiBao", () => {
  it("ném khi id được bật mà thiếu thư mục, nêu đường dẫn index.ts", () => {
    expect(() => kiemPluginKhaiBao(["a"], () => false)).toThrow("src/plugins/a/index.ts");
  });

  it("không ném khi không bật id nào hoặc thư mục có mặt", () => {
    expect(() => kiemPluginKhaiBao([], () => false)).not.toThrow();
    expect(() => kiemPluginKhaiBao(["a"], () => true)).not.toThrow();
  });
});

describe("docIdPlugin", () => {
  it("tách theo dấu phẩy, cắt khoảng trắng, bỏ trùng và rỗng", () => {
    expect(docIdPlugin(" a, b ,,a")).toEqual(["a", "b"]);
    expect(docIdPlugin(undefined)).toEqual([]);
    expect(docIdPlugin("")).toEqual([]);
  });

  it("ném khi id không hợp lệ", () => {
    expect(() => docIdPlugin("Sai_Id")).toThrow("Sai_Id");
  });
});

describe("timThuMucPluginRieng", () => {
  it("chỉ trả thư mục có plugin.json rieng:true, đường dẫn tương đối dấu /", async () => {
    const goc = await mkdtemp(path.join(tmpdir(), "plugin-rieng-"));
    for (const [dir, json] of [
      ["src/plugins/p", { id: "p", rieng: true }],
      ["src/plugins/q", { id: "q", rieng: false }],
      ["server/src/plugins/p", { id: "p", rieng: true }],
    ] as const) {
      await mkdir(path.join(goc, dir), { recursive: true });
      await writeFile(path.join(goc, dir, "plugin.json"), JSON.stringify(json));
    }
    expect(timThuMucPluginRieng(goc).sort()).toEqual(["server/src/plugins/p", "src/plugins/p"]);
  });

  // Khoá chính tả của plugin.json: "rieng": "true" mà bị đọc thành "không riêng" thì job core-only không xoá gì mà vẫn xanh.
  it("rieng có mặt mà không phải boolean → ném, nêu file", async () => {
    const goc = await mkdtemp(path.join(tmpdir(), "plugin-rieng-"));
    await mkdir(path.join(goc, "src/plugins/p"), { recursive: true });
    await writeFile(path.join(goc, "src/plugins/p/plugin.json"), JSON.stringify({ id: "p", rieng: "true" }));
    expect(() => timThuMucPluginRieng(goc)).toThrow("src/plugins/p/plugin.json");
  });

  it("thiếu thư mục plugins thì trả rỗng", async () => {
    const goc = await mkdtemp(path.join(tmpdir(), "plugin-rieng-"));
    expect(timThuMucPluginRieng(goc)).toEqual([]);
  });
});
