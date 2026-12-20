// Cổng của các task dọn comment: mọi file code đổi giữa <base-sha> và HEAD chỉ được khác ở comment,
// tên test và dòng trống. Chạy bằng node trần nên không import được lichSuComment.ts; phần nhận diện
// it/test/describe được viết lại tại đây và phải giữ khớp với trichComment.
import { execFileSync } from "node:child_process";
import ts from "typescript";

const base = process.argv[2];
if (!base) {
  console.error("Dùng: node tools/build/chiDoiComment.mjs <base-sha>");
  process.exit(2);
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const LA_CODE = /\.(ts|tsx|mjs|js)$/;
const LA_CSS = /\.css$/;

const TEN_GOC_TEST = new Set(["it", "test", "describe"]);
const MODIFIER_CO_LY_DO = new Set(["skip", "fixme", "fail", "slow"]);

function dinhDanhGoc(e) {
  let cur = e;
  while (ts.isCallExpression(cur) || ts.isPropertyAccessExpression(cur)) cur = cur.expression;
  return ts.isIdentifier(cur) ? cur.text : null;
}

const laChuoi = (a) => ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a) || ts.isTemplateExpression(a);

// Chuỗi tên test và chuỗi lý do của modifier (test.skip(cond, "lý do")) là chữ cho người đọc, không phải hành vi.
function chuoiTen(n) {
  if (!TEN_GOC_TEST.has(dinhDanhGoc(n.expression) ?? "")) return [];
  const chi = new Set([0]);
  if (ts.isPropertyAccessExpression(n.expression) && MODIFIER_CO_LY_DO.has(n.expression.name.text)) {
    for (let i = 1; i < n.arguments.length; i++) chi.add(i);
  }
  return [...chi].filter((i) => i < n.arguments.length && laChuoi(n.arguments[i]));
}

// JSX transform bỏ `{/* */}` rỗng và text chỉ có khoảng trắng kèm xuống dòng, nên xoá chúng không đổi hành vi.
const laJsxRac = (c) =>
  (ts.isJsxExpression(c) && !c.expression) || (ts.isJsxText(c) && /^\s*$/.test(c.text) && c.text.includes("\n"));

function chuanHoa(nguon, duongDan) {
  const kind = duongDan.endsWith(".tsx") ? ts.ScriptKind.TSX : duongDan.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(duongDan, nguon, ts.ScriptTarget.Latest, true, kind);
  const f = ts.factory;
  const boTen = (ctx) => {
    const visit = (node) => {
      let n = ts.visitEachChild(node, visit, ctx);
      if (ts.isCallExpression(n)) {
        const chi = chuoiTen(n);
        if (chi.length > 0) {
          const args = n.arguments.map((a, i) => (chi.includes(i) ? f.createStringLiteral("") : a));
          n = f.updateCallExpression(n, n.expression, n.typeArguments, args);
        }
      } else if (ts.isJsxElement(n)) {
        n = f.updateJsxElement(n, n.openingElement, n.children.filter((c) => !laJsxRac(c)), n.closingElement);
      } else if (ts.isJsxFragment(n)) {
        n = f.updateJsxFragment(n, n.openingFragment, n.children.filter((c) => !laJsxRac(c)), n.closingFragment);
      }
      return n;
    };
    return (root) => ts.visitNode(root, visit);
  };
  const ra = ts.transform(sf, [boTen]);
  const text = ts.createPrinter({ removeComments: true }).printFile(ra.transformed[0]);
  ra.dispose();
  return text;
}

const chuanHoaCss = (nguon) => nguon.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, "");

const dong = git("diff", "--no-renames", "--name-status", "-z", base, "HEAD").split("\0").filter(Boolean);
// Diff rỗng (base sai, hoặc base = HEAD) không chứng minh gì: báo lỗi thay vì "OK: 0 file".
if (dong.length === 0) {
  console.error(`Diff rỗng giữa ${base} và HEAD — không có gì để so.`);
  process.exit(2);
}
const doi = [];
const them = [];
const xoa = [];
const boQua = [];
for (let i = 0; i + 1 < dong.length; i += 2) {
  const [trangThai, p] = [dong[i], dong[i + 1]];
  if (!LA_CODE.test(p) && !LA_CSS.test(p)) {
    boQua.push(p);
    continue;
  }
  if (trangThai === "A") them.push(p);
  else if (trangThai === "D") xoa.push(p);
  else doi.push(p);
}

const viPham = [];
for (const p of doi) {
  const truoc = git("show", `${base}:${p}`);
  const sau = git("show", `HEAD:${p}`);
  const khac = LA_CSS.test(p) ? chuanHoaCss(truoc) !== chuanHoaCss(sau) : chuanHoa(truoc, p) !== chuanHoa(sau, p);
  if (khac) viPham.push(p);
}

if (them.length) console.log(`File thêm mới (${them.length}):\n  ` + them.join("\n  "));
if (xoa.length) console.log(`File xoá (${xoa.length}):\n  ` + xoa.join("\n  "));
// Đuôi script không so được: "OK" bên dưới không nói gì về chúng, người chạy phải tự xem.
if (boQua.length) console.log(`Không so (đuôi ngoài code/CSS, tự kiểm tay) (${boQua.length}):\n  ` + boQua.join("\n  "));
if (viPham.length) {
  console.log(`Đổi ngoài comment (${viPham.length}):\n  ` + viPham.join("\n  "));
  process.exit(1);
}
console.log(`OK: ${doi.length} file đổi, chỉ khác ở comment và tên test.`);
