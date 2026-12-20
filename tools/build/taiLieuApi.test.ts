import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TAI_LIEU_API = ["docs/agent-api.md", "docs/dubbing-worker.md"];
const TAI_LIEU = ["architecture", "agent-api", "dubbing-worker", "plugins"].flatMap((t) => [`docs/${t}.md`, `docs/${t}.vi.md`]);

// Route đăng ký bằng chuỗi ghép (không có literal đầy đủ trong server/src) thì khai ở đây, kèm lý do.
// Khoá: "METHOD /api/..." đúng như viết trong tài liệu. Mỗi mục phải còn xuất hiện trong tài liệu.
const NGOAI_LE: Record<string, string> = {
  "GET /api/me": "đăng ký trong vòng lặp qua ['/api/me', '/api/sso/me'] nên literal không đứng ngay sau app.get(",
};

const MAU_ROUTE = /\b(GET|POST|PUT|PATCH|DELETE) (\/api\/[^\s`'")]+)/g;

/** Bỏ query, dấu câu cuối và "/" cuối; mọi đoạn <x>, {x}, :x thành :p. */
function chuanHoa(duongDan: string): string {
  const khongQuery = duongDan.split("?")[0].replace(/[.,;:|]+$/, "").replace(/\/+$/, "");
  return khongQuery
    .split("/")
    .map((doan) => (/^(<[^>]+>|\{[^}]+\}|:[A-Za-z_]\w*)$/.test(doan) ? ":p" : doan))
    .join("/");
}

interface Route {
  method: string;
  duongDan: string;
  goc: string;
}

async function docRoute(tep: string): Promise<Route[]> {
  const van = await readFile(path.join(goc, tep), "utf8");
  return [...van.matchAll(MAU_ROUTE)].map((m) => ({ method: m[1], duongDan: chuanHoa(m[2]), goc: `${m[1]} ${m[2]}` }));
}

async function lietKeServer(dir: string): Promise<string[]> {
  const ketQua: string[] = [];
  for (const m of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, m.name);
    if (m.isDirectory()) ketQua.push(...(await lietKeServer(p)));
    else if (/\.ts$/.test(m.name) && !/\.(test|fixture)\.ts$/.test(m.name)) ketQua.push(p);
  }
  return ketQua;
}

/** Mọi literal '/api/...' (không nội suy) trong mã server, kèm method đăng ký nếu literal đứng ngay sau .get( .post( ... */
async function docServer(): Promise<{ duongDan: Set<string>; theoMethod: Set<string> }> {
  const duongDan = new Set<string>();
  const theoMethod = new Set<string>();
  for (const f of await lietKeServer(path.join(goc, "server/src"))) {
    const van = await readFile(f, "utf8");
    for (const m of van.matchAll(/(['"`])(\/api\/[^'"`$]*)\1/g)) duongDan.add(chuanHoa(m[2]));
    for (const m of van.matchAll(/\.(get|post|put|patch|delete)\(\s*(['"`])(\/api\/[^'"`$]*)\2/g)) {
      theoMethod.add(`${m[1].toUpperCase()} ${chuanHoa(m[3])}`);
    }
  }
  return { duongDan, theoMethod };
}

describe("tài liệu API khớp mã server", () => {
  it("cả hai tài liệu tồn tại", () => {
    for (const tep of TAI_LIEU_API) expect(existsSync(path.join(goc, tep)), tep).toBe(true);
  });

  it("mọi METHOD /api/... trong tài liệu có literal tương ứng trong server/src", async () => {
    const server = await docServer();
    const khongCo: string[] = [];
    for (const tep of TAI_LIEU_API) {
      for (const r of await docRoute(tep)) {
        if (r.goc in NGOAI_LE) continue;
        if (!server.duongDan.has(r.duongDan)) khongCo.push(`${tep}: ${r.goc}`);
      }
    }
    expect(khongCo).toEqual([]);
  });

  it("method của route khớp lệnh đăng ký (app.get/post/put/patch/delete) trong server/src", async () => {
    const server = await docServer();
    const lech: string[] = [];
    for (const tep of TAI_LIEU_API) {
      for (const r of await docRoute(tep)) {
        if (r.goc in NGOAI_LE) continue;
        if (!server.theoMethod.has(`${r.method} ${r.duongDan}`)) lech.push(`${tep}: ${r.goc}`);
      }
    }
    expect(lech).toEqual([]);
  });

  it("mục ngoại lệ còn xuất hiện trong tài liệu", async () => {
    const trongTaiLieu = new Set((await Promise.all(TAI_LIEU_API.map(docRoute))).flat().map((r) => r.goc));
    for (const khoa of Object.keys(NGOAI_LE)) expect(trongTaiLieu.has(khoa), khoa).toBe(true);
  });

  it("đủ số route khác nhau để không phải tài liệu rỗng", async () => {
    const dem = async (tep: string) => new Set((await docRoute(tep)).map((r) => `${r.method} ${r.duongDan}`)).size;
    expect(await dem("docs/agent-api.md")).toBeGreaterThanOrEqual(10);
    expect(await dem("docs/dubbing-worker.md")).toBeGreaterThanOrEqual(5);
  });

  it("route viết đầy đủ, không dùng dạng viết tắt …/nhan", async () => {
    const viPham: string[] = [];
    for (const tep of TAI_LIEU_API) {
      const dong = (await readFile(path.join(goc, tep), "utf8")).split(/\r?\n/);
      dong.forEach((d, i) => {
        if (/(…|\.\.\.)\/\p{L}/u.test(d)) viPham.push(`${tep}:${i + 1}: ${d.trim()}`);
      });
    }
    expect(viPham).toEqual([]);
  });
});

describe("tài liệu công khai ở docs/", () => {
  it("đủ bốn tài liệu và bản dịch, có dòng chuyển ngôn ngữ ngay sau tiêu đề", async () => {
    for (const tep of TAI_LIEU) {
      expect(existsSync(path.join(goc, tep)), tep).toBe(true);
      const dong = (await readFile(path.join(goc, tep), "utf8")).split(/\r?\n/).filter((d) => d.trim() !== "");
      const ten = path.basename(tep).replace(/\.vi\.md$|\.md$/, "");
      expect(dong[0], tep).toMatch(/^# /);
      expect(dong[1], tep).toBe(
        tep.endsWith(".vi.md") ? `[English](${ten}.md) | Tiếng Việt` : `English | [Tiếng Việt](${ten}.vi.md)`,
      );
    }
  });
});
