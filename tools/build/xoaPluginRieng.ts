import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { timThuMucPluginRieng } from "./pluginRieng.js";

// Job CI core-only dùng để dựng bản không có plugin riêng tư.
const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const daXoa = timThuMucPluginRieng(goc);
for (const dir of daXoa) rmSync(path.join(goc, dir), { recursive: true, force: true });
console.log(daXoa.length ? `Đã xoá:\n${daXoa.join("\n")}` : "Không có thư mục plugin riêng nào để xoá.");
