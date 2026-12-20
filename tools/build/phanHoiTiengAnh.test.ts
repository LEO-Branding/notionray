import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { timThuMucPluginRieng } from "./pluginRieng.js";

const goc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const THU_MUC_QUET = ["server/src", "mcp/src"];

// Mỗi mục là một ngoại lệ có lý do: máy vận hành đọc, không phải thân response gửi cho client.
const MIEN_TRU: Record<string, string> = {};

const TIENG_VIET = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const TEN_THUOC_TINH = new Set(["message", "error", "huongDan", "thongBao", "lyDo"]);
const TEN_GAN = new Set(["message", "huongDan", "thongBao", "lyDo"]);

const laChuoi = (n: ts.Node): n is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral | ts.TemplateExpression =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n);

// Chuỗi nằm trong biểu thức con (`a ? 'x' : 'y'`, `'x' + y`) cũng là thân response nên quét cả cây con.
function chuoiVietTrong(goc0: ts.Node): ts.Node[] {
  const ra: ts.Node[] = [];
  const tham = (n: ts.Node) => {
    if (laChuoi(n)) {
      if (TIENG_VIET.test(n.getText())) ra.push(n);
      return;
    }
    ts.forEachChild(n, tham);
  };
  tham(goc0);
  return ra;
}

const tenCuaTruyCap = (n: ts.Expression) => (ts.isPropertyAccessExpression(n) ? n.name.text : null);

/** Trả "dòng" của mọi chuỗi tiếng Việt nằm ở vị trí đi ra thân response. */
export function timViPham(nguon: string, ten = "x.ts"): number[] {
  const sf = ts.createSourceFile(ten, nguon, ts.ScriptTarget.Latest, true);
  const ra: ts.Node[] = [];
  const tham = (n: ts.Node) => {
    if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name)) && TEN_THUOC_TINH.has(n.name.text)) {
      ra.push(...chuoiVietTrong(n.initializer));
    } else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && TEN_GAN.has(n.name.text) && n.initializer) {
      ra.push(...chuoiVietTrong(n.initializer));
    } else if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      TEN_GAN.has(tenCuaTruyCap(n.left) ?? "")
    ) {
      ra.push(...chuoiVietTrong(n.right));
    } else if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "text" && n.arguments[0]) {
      ra.push(...chuoiVietTrong(n.arguments[0]));
    }
    ts.forEachChild(n, tham);
  };
  tham(sf);
  return [...new Set(ra.map((n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1))];
}

async function lietKe(dir: string): Promise<string[]> {
  let muc;
  try {
    muc = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const ketQua: string[] = [];
  for (const m of muc) {
    if (m.name === "node_modules" || m.name === "dist") continue;
    const p = path.join(dir, m.name);
    if (m.isDirectory()) ketQua.push(...(await lietKe(p)));
    else if (/\.ts$/.test(m.name) && !/\.(test|spec)\.ts$/.test(m.name)) ketQua.push(p);
  }
  return ketQua;
}

const rel = (f: string) => path.relative(goc, f).split(path.sep).join("/");
const laMienTru = (r: string) => Object.keys(MIEN_TRU).some((m) => (m.endsWith("/") ? r.startsWith(m) : r === m));

async function quet(thuMuc: string): Promise<string[]> {
  const thuMucRieng = timThuMucPluginRieng(goc);
  return (await lietKe(path.join(goc, thuMuc))).filter((f) => !thuMucRieng.some((t) => rel(f).startsWith(t + "/")));
}

describe("thân response và thông báo MCP bằng tiếng Anh", () => {
  it("không còn chuỗi tiếng Việt ở vị trí đi ra response", async () => {
    const viPham: string[] = [];
    for (const d of THU_MUC_QUET) {
      for (const f of await quet(d)) {
        const r = rel(f);
        if (laMienTru(r)) continue;
        for (const dong of timViPham(await readFile(f, "utf8"), r)) viPham.push(`${r}:${dong}`);
      }
    }
    expect(viPham).toEqual([]);
  });

  it("quét được file ở mỗi gốc và mỗi miễn trừ còn khớp một chuỗi", async () => {
    for (const d of THU_MUC_QUET) expect((await quet(d)).length).toBeGreaterThan(0);
    const thua: string[] = [];
    for (const m of Object.keys(MIEN_TRU)) {
      const files = (await Promise.all(THU_MUC_QUET.map(quet))).flat().filter((f) => (m.endsWith("/") ? rel(f).startsWith(m) : rel(f) === m));
      const coKhop = (await Promise.all(files.map(async (f) => timViPham(await readFile(f, "utf8"), rel(f)).length))).some((n) => n > 0);
      if (!coKhop) thua.push(m);
    }
    expect(thua).toEqual([]);
  });

  it("nhận ra đúng bốn dạng vi phạm và bỏ qua câu tiếng Anh", () => {
    expect(timViPham("c.json({ error: 'x', message: `Mỗi ${n}` })")).toHaveLength(1);
    expect(timViPham("than.huongDan = 'Thử lại'")).toHaveLength(1);
    expect(timViPham("c.text('Quá nhiều')")).toHaveLength(1);
    expect(timViPham("const thongBao = c ? 'Lỗi' : 'x'")).toHaveLength(1);
    expect(timViPham("({ message: 'Each account' })")).toHaveLength(0);
  });
});
