import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { KY_TU_VIET } from '../test/khangDinhEn'

// Bánh cóc: số chuỗi tiếng Việt viết thẳng trong mỗi file src/ chỉ được giảm.
// Hạ mức nền bằng CHUOI_CUNG_GHI=1 sau khi chuyển chuỗi sang catalog; không bao giờ nâng.

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASELINE = path.join(SRC, 'i18n', 'chuoi-cung-baseline.json')

/** Miễn trừ theo file: chỉ thêm mục cho chữ là dữ liệu hoặc tên riêng, mỗi mục một lý do. */
const MIEN_TRU_FILE: Record<string, string> = {
  'blocknote/formula/format.ts': 'định dạng số là dữ liệu, không đổi theo ngôn ngữ UI',
  'blocknote/formula/numberParse.ts': 'dấu thập phân của công thức là dữ liệu, không đổi theo UI',
  'blocknote/blocks/quoteTable/quoteModel.ts': "DINH_DANG_VND và nhãn mặc định 'Chiết khấu' lưu trong block là hợp đồng dữ liệu",
  'blocknote/formula/types.ts': "FormulaErrorCode: mã lỗi '#VÒNG', '#SỐ' là dữ liệu hiện trong ô, không phải câu chữ UI",
  'blocknote/directiveMarker.ts': 'TOGGLE_DEFAULT_TITLE là hằng hợp đồng với blog nhận bài xuất, phải giữ nguyên chữ',
  'blocknote/blocks/youtube/giongCapcut.ts': 'tên riêng do CapCut đặt',
  'blocknote/chuXuat.ts': 'nội dung xuất markdown/HTML là hợp đồng dữ liệu với agent và blog',
  'i18n/nhanCoDinh.ts': 'chữ song ngữ cố định, hoặc chữ của màn cứu chạy khi catalog không nạp được',
}

/** Miễn trừ theo thư mục: catalog tiếng Việt là nơi chuỗi Việt được phép nằm. */
const MIEN_TRU_THU_MUC: Record<string, string> = {
  'i18n/vi/': 'catalog tiếng Việt',
}

/** Plugin riêng không xuất ra repo công khai; nhận diện qua plugin.json, không viết cứng id. */
function thuMucPluginRieng(): string[] {
  const goc = path.join(SRC, 'plugins')
  if (!existsSync(goc)) return []
  const ra: string[] = []
  for (const d of readdirSync(goc, { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    const f = path.join(goc, d.name, 'plugin.json')
    if (!existsSync(f)) continue
    try {
      if ((JSON.parse(readFileSync(f, 'utf8')) as { rieng?: unknown }).rieng === true) {
        ra.push(`plugins/${d.name}/`)
      }
    } catch {
      // plugin.json hỏng thì không miễn trừ: không im lặng nới gate
    }
  }
  return ra
}

/** Alias tìm kiếm của slash menu là dữ liệu: `aliases: ['sơ đồ']`. */
function laPhanTuAliases(node: ts.Node): boolean {
  const mang = node.parent
  if (!mang || !ts.isArrayLiteralExpression(mang)) return false
  const prop = mang.parent
  return (
    !!prop &&
    ts.isPropertyAssignment(prop) &&
    (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
    prop.name.text === 'aliases'
  )
}

/** Số chuỗi/literal có ký tự tiếng Việt trong một nguồn TS/TSX. */
function demChuoiViet(nguon: string, tsx: boolean): number {
  const sf = ts.createSourceFile(
    tsx ? 'x.tsx' : 'x.ts',
    nguon,
    ts.ScriptTarget.Latest,
    true,
    tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  let dem = 0
  const di = (node: ts.Node) => {
    if (ts.isStringLiteral(node)) {
      if (KY_TU_VIET.test(node.text) && !laPhanTuAliases(node)) dem++
    } else if (ts.isNoSubstitutionTemplateLiteral(node)) {
      if (KY_TU_VIET.test(node.text)) dem++
    } else if (ts.isTemplateExpression(node)) {
      const chu = node.head.text + node.templateSpans.map((s) => s.literal.text).join('')
      if (KY_TU_VIET.test(chu)) dem++
    } else if (ts.isJsxText(node)) {
      if (KY_TU_VIET.test(node.text)) dem++
    }
    ts.forEachChild(node, di)
  }
  di(sf)
  return dem
}

function lietKeFile(thuMuc: string, ra: string[] = []): string[] {
  for (const d of readdirSync(thuMuc, { withFileTypes: true })) {
    const p = path.join(thuMuc, d.name)
    if (d.isDirectory()) {
      if (d.name === 'node_modules') continue
      lietKeFile(p, ra)
    } else if (/\.tsx?$/.test(d.name) && !/\.(test|spec)\./.test(d.name)) {
      ra.push(p)
    }
  }
  return ra
}

function quet(): { tong: number; dem: Record<string, number> } {
  const rieng = thuMucPluginRieng()
  const dem: Record<string, number> = {}
  let tong = 0
  for (const f of lietKeFile(SRC)) {
    const rel = path.relative(SRC, f).replace(/\\/g, '/')
    if (rel.startsWith('test/')) continue
    tong++
    if (rel in MIEN_TRU_FILE) continue
    if (Object.keys(MIEN_TRU_THU_MUC).some((t) => rel.startsWith(t))) continue
    if (rieng.some((t) => rel.startsWith(t))) continue
    const n = demChuoiViet(readFileSync(f, 'utf8'), f.endsWith('.tsx'))
    if (n > 0) dem[rel] = n
  }
  return { tong, dem }
}

/** Chế độ ghi chỉ được hạ mức nền: trả lý do từ chối khi một file tăng hoặc xuất hiện mới. */
export function lyDoTuChoiGhi(nen: Record<string, number>, dem: Record<string, number>): string[] {
  const ra: string[] = []
  for (const [f, n] of Object.entries(dem)) {
    if (!(f in nen)) ra.push(`${f}: file mới có ${n} chuỗi`)
    else if (n > nen[f]) ra.push(`${f}: ${n} > mức nền ${nen[f]}`)
  }
  return ra
}

const sapXep = (o: Record<string, number>) =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))

/** Lời nhắc khi mức nền đã rỗng mà vẫn còn file có chuỗi Việt cứng; rỗng thì trả mảng rỗng. */
export function chuoiVietConSot(dem: Record<string, number>): string[] {
  return Object.entries(dem).map(
    ([f, n]) =>
      `${f}: ${n} chuỗi Việt viết thẳng. Đặt vào catalog \`vi\` (src/i18n/vi/<vùng>.ts, khoá mới ở en/<vùng>.ts) và gọi t(); ` +
      'nếu là dữ liệu máy so khớp thì vào bảng cố định đã miễn trừ (blocknote/chuXuat.ts, i18n/nhanCoDinh.ts), không thêm file vào mức nền.',
  )
}

describe('bánh cóc chuỗi tiếng Việt viết thẳng', () => {
  it('lời nhắc chỉ chỗ đặt chuỗi khi còn file sót', () => {
    const loi = chuoiVietConSot({ 'a/b.ts': 2 })
    expect(loi).toHaveLength(1)
    expect(loi[0]).toContain('catalog')
    expect(loi[0]).toContain('chuXuat.ts')
    expect(chuoiVietConSot({})).toEqual([])
  })

  it('mức nền đã rỗng: mọi chuỗi Việt mới phải vào catalog `vi` hoặc bảng cố định có miễn trừ', () => {
    const nen = JSON.parse(readFileSync(BASELINE, 'utf8')) as Record<string, number>
    expect(nen, 'mức nền phải là {}: không nâng, không thêm file').toEqual({})
    expect(chuoiVietConSot(quet().dem)).toEqual([])
  })

  it('đếm đúng: aliases được miễn, title thì không', () => {
    const nguon = `const a = { title: 'Sơ đồ', aliases: ['sơ đồ', 'so do'] }`
    expect(demChuoiViet(nguon, true)).toBe(1)
  })

  it('đếm JSX text, template và chuỗi thường', () => {
    const nguon = 'const a = <p title="Xóa">Lưu thay đổi</p>; const b = `Đã ${1} mục`; const c = "abc"'
    expect(demChuoiViet(nguon, true)).toBe(3)
  })

  it('chế độ ghi từ chối nâng mức nền hoặc thêm file, cho phép hạ và xoá', () => {
    expect(lyDoTuChoiGhi({ 'a.ts': 3, 'b.ts': 2 }, { 'a.ts': 2 })).toEqual([])
    expect(lyDoTuChoiGhi({ 'a.ts': 3 }, { 'a.ts': 4 })).toHaveLength(1)
    expect(lyDoTuChoiGhi({ 'a.ts': 3 }, { 'a.ts': 3, 'c.ts': 1 })).toHaveLength(1)
  })

  it('không vượt và không thấp hơn mức nền', () => {
    const { tong, dem } = quet()
    const nen = JSON.parse(readFileSync(BASELINE, 'utf8')) as Record<string, number>
    if (process.env.CHUOI_CUNG_GHI === '1') {
      const tuChoi = lyDoTuChoiGhi(nen, dem)
      expect(tuChoi, 'CHUOI_CUNG_GHI chỉ hạ mức nền, không nâng và không thêm file').toEqual([])
      writeFileSync(BASELINE, JSON.stringify(sapXep(dem), null, 2) + '\n')
      return
    }

    // Chống pass rỗng: quét hỏng thì cả hai phía rỗng và test xanh vô nghĩa.
    expect(tong, 'quét được quá ít file').toBeGreaterThan(300)
    if (Object.keys(nen).length > 0) {
      expect(Object.values(dem).reduce((a, b) => a + b, 0)).toBeGreaterThan(0)
    }

    const vuot: string[] = []
    const thap: string[] = []
    const mat: string[] = []
    for (const [f, n] of Object.entries(dem)) {
      const m = nen[f]
      if (m === undefined) vuot.push(`${f}: ${n} chuỗi, chưa có trong mức nền`)
      else if (n > m) vuot.push(`${f}: ${n} > mức nền ${m}`)
      else if (n < m) thap.push(`${f}: ${n} < mức nền ${m}`)
    }
    for (const [f, m] of Object.entries(nen)) {
      if (!existsSync(path.join(SRC, f))) mat.push(f)
      else if (!(f in dem)) thap.push(`${f}: 0 < mức nền ${m}`)
    }
    expect(vuot, 'Chuỗi tiếng Việt viết thẳng mới: dùng t() và catalog').toEqual([])
    expect(mat, 'Mức nền có file không còn tồn tại: chạy CHUOI_CUNG_GHI=1').toEqual([])
    expect(thap, 'Đã giảm chuỗi cứng: hạ mức nền bằng CHUOI_CUNG_GHI=1').toEqual([])
  })
})
