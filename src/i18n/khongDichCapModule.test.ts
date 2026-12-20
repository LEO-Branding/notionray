import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// Nhiều module (schema, registry, các model) được import tĩnh từ main.tsx, tức chạy TRƯỚC khi
// khoiDongNgonNgu nạp xong catalog. t() gọi ở cấp module khi đó trả tên khoá cho mọi người
// dùng. Test tiếng Việt không thấy lỗi này vì setup.ts nạp catalog trước khi import module.

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const PHUONG_THUC_CHAY_NGAY = new Set([
  'map', 'filter', 'forEach', 'reduce', 'flatMap', 'find', 'findIndex', 'some', 'every', 'sort',
])

const LA_MODULE_DICH = /(^|\/)i18n(\/dich|\/index)?$|^\.\/(dich|index)$|^\.\.?$/

/** Vị trí các lời gọi t()/tSo() chạy ngay lúc nạp module. */
function lietKeViPham(nguon: string, tsx: boolean, tenFile = tsx ? 'x.tsx' : 'x.ts'): string[] {
  const sf = ts.createSourceFile(tenFile, nguon, ts.ScriptTarget.Latest, true, tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const tenCuc = new Set<string>()
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue
    if (!LA_MODULE_DICH.test(st.moduleSpecifier.text)) continue
    const nhom = st.importClause?.namedBindings
    if (!nhom || !ts.isNamedImports(nhom)) continue
    for (const e of nhom.elements) {
      const goc = (e.propertyName ?? e.name).text
      if (goc === 't' || goc === 'tSo') tenCuc.add(e.name.text)
    }
  }
  if (tenCuc.size === 0) return []

  const laHam = (n: ts.Node): n is ts.ArrowFunction | ts.FunctionExpression =>
    ts.isArrowFunction(n) || ts.isFunctionExpression(n)

  // Arrow/function expression mà ai đó gọi ngay lúc nạp module: đối số của method mảng hay
  // Object.fromEntries, hoặc IIFE. Chỉ đúng khi chính lời gọi bọc nó cũng chạy ở cấp module,
  // nhờ vậy `const f = () => [1].map(() => t(..))` vẫn sạch. memo/forwardRef/lazy không nằm
  // trong danh sách nên không bị bắt. Giới hạn đã biết: đọc một getter có t() ở cấp module
  // thì guard không thấy.
  const chayNgayLucNap = (n: ts.Node): boolean => {
    if (!laHam(n)) return false
    let goc: ts.Node = n
    while (ts.isParenthesizedExpression(goc.parent)) goc = goc.parent
    const cha = goc.parent
    if (!ts.isCallExpression(cha)) return false
    if (cha.expression === goc) return true
    const f = cha.expression
    if (!ts.isPropertyAccessExpression(f)) return false
    if (PHUONG_THUC_CHAY_NGAY.has(f.name.text)) return true
    return ts.isIdentifier(f.expression) && f.expression.text === 'Object' && f.name.text === 'fromEntries'
  }

  const chayLucGoi = (n: ts.Node): boolean =>
    ts.isFunctionDeclaration(n) ||
    ts.isFunctionExpression(n) ||
    ts.isArrowFunction(n) ||
    ts.isMethodDeclaration(n) ||
    ts.isGetAccessorDeclaration(n) ||
    ts.isSetAccessorDeclaration(n) ||
    ts.isConstructorDeclaration(n) ||
    // Trường class không static khởi tạo lúc new, không phải lúc nạp module.
    (ts.isPropertyDeclaration(n) && !n.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword))

  const ra: string[] = []
  const di = (node: ts.Node, trongHam: boolean) => {
    const trong = trongHam || (chayLucGoi(node) && !chayNgayLucNap(node))
    if (
      !trong &&
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      tenCuc.has(node.expression.text)
    ) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
      ra.push(`${tenFile}:${line + 1}`)
    }
    ts.forEachChild(node, (c) => di(c, trong))
  }
  di(sf, false)
  return ra
}

function lietKeFile(thuMuc: string, ra: string[] = []): string[] {
  for (const d of readdirSync(thuMuc, { withFileTypes: true })) {
    const p = path.join(thuMuc, d.name)
    if (d.isDirectory()) {
      if (d.name !== 'node_modules') lietKeFile(p, ra)
    } else if (/\.tsx?$/.test(d.name) && !/\.(test|spec)\./.test(d.name)) {
      ra.push(p)
    }
  }
  return ra
}

describe('không gọi t()/tSo() ở cấp module', () => {
  it('nguồn mẫu: const A = t(...) là một vi phạm', () => {
    const nguon = "import { t } from './i18n/dich'\nconst A = t('chung.thuNoiSuy')\n"
    expect(lietKeViPham(nguon, false)).toHaveLength(1)
  })

  it('nguồn mẫu: gọi trong arrow function hoặc getter thì không vi phạm', () => {
    const nguon = [
      "import { t, tSo as dem } from '../i18n/dich'",
      "const f = () => t('chung.thuNoiSuy')",
      "const o = { get nhan() { return t('chung.thuNoiSuy') } }",
      "export function g(n: number) { return dem('chung.x', n) }",
      "class K { nhan = t('chung.thuNoiSuy'); m() { return t('chung.thuNoiSuy') } }",
      '',
    ].join('\n')
    expect(lietKeViPham(nguon, false)).toEqual([])
  })

  it('nguồn mẫu: alias và static class field vẫn bị bắt', () => {
    const nguon = "import { tSo as dem } from '../i18n/dich'\nconst A = dem('x', 1)\nclass K { static a = dem('x', 1) }\n"
    expect(lietKeViPham(nguon, false)).toHaveLength(2)
  })

  it('nguồn mẫu: callback của method mảng, Object.fromEntries và IIFE ở cấp module bị bắt', () => {
    const dau = "import { t } from './i18n/dich'\n"
    expect(lietKeViPham(dau + "const X = [1].map(() => t('x'))", false)).toHaveLength(1)
    expect(lietKeViPham(dau + "const Y = (() => t('x'))()", false)).toHaveLength(1)
    expect(lietKeViPham(dau + "const Y2 = (function () { return t('x') })()", false)).toHaveLength(1)
    expect(lietKeViPham(dau + "export const Z = Object.fromEntries(['a'].map((k) => [k, t('x')]))", false)).toHaveLength(1)
  })

  it('nguồn mẫu: callback trong hàm, hoặc bọc memo/forwardRef/lazy, thì không vi phạm', () => {
    const dau = "import { t } from './i18n/dich'\n"
    expect(lietKeViPham(dau + "const f = () => [1].map(() => t('x'))", false)).toEqual([])
    expect(lietKeViPham(dau + "const C = memo(() => t('x'))", false)).toEqual([])
  })

  it('không file nguồn nào trong src/ gọi t()/tSo() ở cấp module', () => {
    const vp: string[] = []
    for (const f of lietKeFile(SRC)) {
      const rel = path.relative(SRC, f).replace(/\\/g, '/')
      if (rel.startsWith('test/')) continue
      vp.push(...lietKeViPham(readFileSync(f, 'utf8'), f.endsWith('.tsx'), rel))
    }
    expect(vp).toEqual([])
  })
})
