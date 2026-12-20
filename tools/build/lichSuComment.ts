import ts from "typescript";

export type LoaiLichSu = "so-pr" | "ngay" | "ruling" | "superpowers";

const boCodeSpan = (text: string): string => text.replace(/`[^`]*`/g, " ");

// Chuỗi trong nháy và code span chứa ngày ví dụ ('2026-08-13'), không phải lịch sử. Nháy đơn chỉ mở khi
// không đứng sau chữ/số, để dấu nháy trong từ tiếng Anh (don't ... doesn't) không nuốt cả đoạn giữa.
function boVanBanTrich(text: string): string {
  return boCodeSpan(text).replace(/(?<![\p{L}\p{N}])'[^'\n]*'/gu, " ").replace(/"[^"\n]*"/g, " ");
}

/** Loại tham chiếu lịch sử (số PR, ngày, ruling, docs/superpowers) trong một comment hoặc tên test; null nếu sạch. */
export function timThamChieuLichSu(text: string, laCss = false): LoaiLichSu | null {
  if (/docs\/superpowers\//.test(text)) return "superpowers";
  // Số PR và "ruling" tìm trên chữ gần nguyên bản: chỉ ngày mới có ví dụ hợp lệ trong nháy.
  const khongCode = boCodeSpan(text);
  const mauSoPr = laCss ? /\b(nợ|issue|review)\s*#\d+/iu : /(?<![\w&/])#[1-9]\d{0,3}(?![\w])/;
  if (/\bPR\s*#?\d+/i.test(khongCode) || mauSoPr.test(khongCode)) return "so-pr";
  if (/(?<![\p{L}\p{N}_])ruling(?![\p{L}\p{N}_])/iu.test(text)) return "ruling";
  const sach = boVanBanTrich(text);
  if (/\b20\d\d-(0[1-9]|1[0-2])\b/.test(sach)) return "ngay";
  if (/(?<![\p{L}\p{N}_])(ruling|ngày|đo|chốt|from|since|thực|tay|production|nghiệm thu|dự án|trước|tạo)\s+\d{1,2}\/\d{1,2}\b/iu.test(sach)) return "ngay";
  return null;
}

const TEN_GOC_TEST = new Set(["it", "test", "describe"]);
const MODIFIER_CO_LY_DO = new Set(["skip", "fixme", "fail", "slow"]);

// Gỡ chuỗi property-access và call để describe.each([])(…) và it.skipIf(x)(…) về định danh gốc.
function dinhDanhGoc(e: ts.Expression): string | null {
  let cur = e;
  while (ts.isCallExpression(cur) || ts.isPropertyAccessExpression(cur)) cur = cur.expression;
  return ts.isIdentifier(cur) ? cur.text : null;
}

function kieuScript(duongDan: string): ts.ScriptKind {
  if (duongDan.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (duongDan.endsWith(".ts")) return ts.ScriptKind.TS;
  return ts.ScriptKind.JS;
}

/**
 * Comment và tên test (đối số đầu của it/test/describe) của một file, dòng 1-based.
 * Dùng parser vì scanner trần lạc mode sau `${…}` và regex.
 */
export function trichComment(nguon: string, duongDan: string): { dong: number; text: string }[] {
  const dongCua = (pos: number) => {
    let d = 1;
    for (let i = nguon.indexOf("\n"); i !== -1 && i < pos; i = nguon.indexOf("\n", i + 1)) d++;
    return d;
  };
  if (duongDan.endsWith(".css")) {
    return [...nguon.matchAll(/\/\*[\s\S]*?\*\//g)].map((m) => ({ dong: dongCua(m.index), text: m[0] }));
  }
  const sf = ts.createSourceFile(duongDan, nguon, ts.ScriptTarget.Latest, true, kieuScript(duongDan));
  const kq = new Map<number, { dong: number; text: string }>();
  const jsxText: [number, number][] = [];
  const ghi = (pos: number, end: number) => {
    if (!kq.has(pos)) kq.set(pos, { dong: dongCua(pos), text: nguon.slice(pos, end) });
  };
  const duyet = (n: ts.Node) => {
    if (n.kind === ts.SyntaxKind.JsxText) jsxText.push([n.pos, n.end]);
    for (const c of ts.getLeadingCommentRanges(nguon, n.pos) ?? []) ghi(c.pos, c.end);
    for (const c of ts.getTrailingCommentRanges(nguon, n.end) ?? []) ghi(c.pos, c.end);
    if (ts.isCallExpression(n) && n.arguments.length > 0 && TEN_GOC_TEST.has(dinhDanhGoc(n.expression) ?? "")) {
      // Chuỗi lý do của modifier (test.skip(cond, "lý do")) cũng là chữ cho người đọc.
      const coLyDo = ts.isPropertyAccessExpression(n.expression) && MODIFIER_CO_LY_DO.has(n.expression.name.text);
      n.arguments.forEach((a, i) => {
        if (i > 0 && !coLyDo) return;
        if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a) || ts.isTemplateExpression(a)) {
          // Bỏ nháy bao quanh: guard xoá chuỗi trong nháy trước khi tìm ngày, nên tên test phải đến đó trần.
          ghi(a.getStart(sf) + 1, a.end - 1);
        }
      });
    }
    for (const c of n.getChildren(sf)) duyet(c);
  };
  duyet(sf);
  // "// x" trong JsxText là chữ, không phải comment; range trailing/leading của node kề có thể trỏ vào đó.
  return [...kq.entries()]
    .filter(([pos, v]) => v.text.startsWith("/") ? !jsxText.some(([a, b]) => pos >= a && pos < b) : true)
    .sort((x, y) => x[0] - y[0])
    .map(([, v]) => v);
}
