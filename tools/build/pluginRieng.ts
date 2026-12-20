import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ID_HOP_LE = /^[a-z0-9][a-z0-9-]*$/;

/** Cùng quy tắc với server (NOTIONRAY_PLUGINS): danh sách phẩy, cắt khoảng trắng, bỏ trùng và rỗng. */
export function docIdPlugin(tho: string | undefined): string[] {
  const ids: string[] = [];
  for (const phan of (tho ?? "").split(",")) {
    const id = phan.trim();
    if (!id) continue;
    if (!ID_HOP_LE.test(id)) throw new Error(`VITE_NOTIONRAY_PLUGINS: id plugin không hợp lệ "${id}"`);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Id bật mà thiếu thư mục thì build phải lỗi: client chỉ bỏ qua lặng lẽ, nên đây là chỗ duy nhất bắt được. */
export function kiemPluginKhaiBao(ids: string[], coThuMuc: (id: string) => boolean): void {
  const thieu = ids.filter((id) => !coThuMuc(id));
  if (thieu.length === 0) return;
  throw new Error(
    "VITE_NOTIONRAY_PLUGINS bật plugin không có thư mục: " +
      thieu.map((id) => `${id} (thiếu src/plugins/${id}/index.ts)`).join(", "),
  );
}

const THU_MUC_GOC_PLUGIN = ["server/src/plugins", "src/plugins"];

/** Thư mục plugin có plugin.json `"rieng": true` (đường dẫn tương đối gốc repo, dấu /). */
export function timThuMucPluginRieng(goc: string): string[] {
  const ketQua: string[] = [];
  for (const cha of THU_MUC_GOC_PLUGIN) {
    const dirCha = path.join(goc, cha);
    if (!existsSync(dirCha)) continue;
    for (const m of readdirSync(dirCha, { withFileTypes: true })) {
      if (!m.isDirectory()) continue;
      const file = path.join(dirCha, m.name, "plugin.json");
      if (!existsSync(file)) continue;
      const json = JSON.parse(readFileSync(file, "utf8")) as { rieng?: unknown };
      if (json.rieng !== undefined && typeof json.rieng !== "boolean") {
        throw new Error(`${cha}/${m.name}/plugin.json: "rieng" phải là true/false, nhận ${JSON.stringify(json.rieng)}`);
      }
      if (json.rieng === true) ketQua.push(`${cha}/${m.name}`);
    }
  }
  return ketQua;
}
