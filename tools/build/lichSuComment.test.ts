import { describe, expect, it } from "vitest";
import { timThamChieuLichSu, trichComment } from "./lichSuComment.js";

describe("timThamChieuLichSu", () => {
  it.each([
    ["PR #28", "so-pr"],
    ["xem #121 mục 3", "so-pr"],
    ["(nợ #148)", "so-pr"],
    ["memory PR #133", "so-pr"],
    ["Review PR 149", "so-pr"],
    ["ruling 15/09", "ruling"],
    ["đo 26/10", "ngay"],
    ["đo 2026-10-26", "ngay"],
    ["đo thực 14/09", "ngay"],
    ["bug production 05/09", "ngay"],
    ["chủ dự án 16/09", "ngay"],
    ["bản trước 14/09", "ngay"],
    ["kiểm tay 14/09", "ngay"],
    ["Nghiệm thu 15/09", "ngay"],
    ["link tạo 05/08", "ngay"],
    ["spec 2026-09-21 §5.4", "ngay"],
    ["Spec: docs/superpowers/specs/x.md", "superpowers"],
    ["theo ruling của chủ", "ruling"],
    ["don't repeat this: see PR #12, it doesn't help", "so-pr"],
    ["it doesn't help, ruling 15/09 says so", "ruling"],
    ["don't dùng 'x' rồi đo 2026-10-26, doesn't", "ngay"],
  ] as const)("bắt %s", (text, loai) => {
    expect(timThamChieuLichSu(text)).toBe(loai);
  });

  it("CSS chỉ bắt số PR có từ khoá đứng trước", () => {
    expect(timThamChieuLichSu("màu #333", true)).toBeNull();
    expect(timThamChieuLichSu("nợ #12", true)).toBe("so-pr");
  });

  it.each([
    "color:#000",
    'href="/p/x#12"',
    "&#8203;",
    "tỉ lệ 16/9",
    "30/02",
    "29/02/2028",
    "ngày hợp lệ nhất là 01/03 hoặc 7/5 hoặc 9/10 trong ví dụ",
    "định dạng YYYY-MM-DD",
    "từng dòng một",
    "#e6c34a",
    "`'2026-08-13'` → `'13/08/2026'`",
    "chuỗi '2026-02-30' không hợp lệ",
  ])("bỏ qua %s", (text) => {
    expect(timThamChieuLichSu(text)).toBeNull();
  });
});

describe("trichComment", () => {
  const nguon = [
    "// a", // 1
    "/** b", // 2
    " * c */", // 3
    "const x = (", // 4
    "  <div>", // 5
    "    {/* d */}", // 6
    "    <p> // k #12</p>", // 7
    "  </div>", // 8
    ");", // 9
    "it('e', () => {});", // 10
    "describe.each([])('f', () => {});", // 11
    "it.skipIf(x)('g', () => {});", // 12
    "test(`h ${n}`, () => {});", // 13
    "const t = `x ${b} y`; // i", // 14
    "const r = /\\/\\*/; // j", // 15
    "const u = `https://a.b/?v=${v}`;", // 16
    "const s = '// không phải comment';", // 17
  ].join("\n");

  const kq = trichComment(nguon, "x.tsx");
  const theoDong = (d: number) => kq.filter((c) => c.dong === d).map((c) => c.text);

  it("trả comment dòng, khối, JSX, sau template và sau regex", () => {
    expect(theoDong(1).join()).toContain("a");
    expect(theoDong(2).join()).toMatch(/b[\s\S]*c/);
    expect(theoDong(6).join()).toContain("d");
    expect(theoDong(14).join()).toContain("i");
    expect(theoDong(15).join()).toContain("j");
  });

  it("trả tên test từ it/describe.each/it.skipIf/test", () => {
    expect(theoDong(10).join()).toContain("e");
    expect(theoDong(11).join()).toContain("f");
    expect(theoDong(12).join()).toContain("g");
    expect(theoDong(13).join()).toContain("h");
  });

  it("không trả URL trong template, JsxText hay chuỗi thường", () => {
    expect(theoDong(7)).toEqual([]);
    expect(theoDong(16)).toEqual([]);
    expect(theoDong(17)).toEqual([]);
    expect(kq.some((c) => c.text.includes("k #12"))).toBe(false);
  });

  it("tên test được trả không kèm nháy bao quanh để guard còn thấy số PR trong đó", () => {
    const [ten] = trichComment("it('liên kết chết (#12)', () => {});", "x.test.ts");
    expect(ten).toEqual({ dong: 1, text: "liên kết chết (#12)" });
    expect(timThamChieuLichSu(ten.text)).toBe("so-pr");
  });

  it("CSS lấy comment khối với số dòng đúng", () => {
    expect(trichComment("a{}\n/* PR #3 */\nb{}", "x.css")).toEqual([{ dong: 2, text: "/* PR #3 */" }]);
  });
});
