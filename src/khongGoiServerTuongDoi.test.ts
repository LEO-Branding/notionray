import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// Mọi lời gọi REST/WebSocket của app đi qua src/lib/gocServer.ts để app chạy ở origin
// khác server vẫn gọi đúng. Guard này bắt literal /api, /sync viết trần, location.origin/host
// và WebSocket/EventSource dựng tay.

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)))

/** Miễn trừ theo file: mỗi mục một lý do. Mục không còn vi phạm thì test đỏ. */
const MIEN_TRU_FILE: Record<string, string> = {
  'lib/gocServer.ts': 'chỗ duy nhất dựng gốc server',
  'blocknote/blocks/youtube/youtubeModel.ts':
    'TIEN_TO_FILE là luật dữ liệu: URL file trong Y.Doc luôn tương đối, giải ra gốc server lúc tải qua urlTep',
  'blocknote/pdfExport.tsx': 'đường tương đối khác /api/files vẫn giải theo origin của trang cho exporter PDF',
  'mobile/dangNhapThietBi.ts':
    'URL dựng từ gốc server truyền vào tường minh (gốc đang kiểm trước khi lưu, hoặc phiên đăng nhập thiết bị), không bao giờ tương đối',
  'mobile/DangNhapApp.tsx':
    'URL dựng từ gốc server truyền vào tường minh (gốc đang kiểm trước khi lưu, hoặc phiên đăng nhập thiết bị), không bao giờ tương đối',
}

/** Miễn trừ theo thư mục. */
const MIEN_TRU_THU_MUC: Record<string, string> = {
  'public/':
    'entry /p/ do chính server phục vụ nên đường tương đối luôn trỏ đúng server; bundle /p/ chỉ đọc một khoá localStorage (PublicPage.tsx)',
}

const DUONG_SERVER = /^\/(api|sync)(\/|\?|$)/

function laUrlServerCall(node: ts.Node | undefined, con: ts.Node): boolean {
  return (
    !!node &&
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'urlServer' &&
    node.arguments[0] === con
  )
}

function namTrongUrlServer(node: ts.Node): boolean {
  let con: ts.Node = node
  let cha = node.parent
  while (cha) {
    const tiep =
      ts.isParenthesizedExpression(cha) ||
      ts.isTemplateSpan(cha) ||
      ts.isTemplateExpression(cha) ||
      ts.isAsExpression(cha) ||
      ts.isSatisfiesExpression(cha) ||
      (ts.isBinaryExpression(cha) && cha.operatorToken.kind === ts.SyntaxKind.PlusToken) ||
      (ts.isConditionalExpression(cha) && (cha.whenTrue === con || cha.whenFalse === con))
    if (!tiep) break
    con = cha
    cha = cha.parent
  }
  return laUrlServerCall(cha, con)
}

function laLocation(e: ts.Expression): boolean {
  if (ts.isIdentifier(e)) return e.text === 'location'
  return ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'window' && e.name.text === 'location'
}

function viPham(nguon: string, tsx: boolean): string[] {
  const sf = ts.createSourceFile('x.ts' + (tsx ? 'x' : ''), nguon, ts.ScriptTarget.Latest, true, tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const ra: string[] = []
  const them = (node: ts.Node, mota: string) => {
    ra.push(`${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}: ${mota}`)
  }
  const di = (node: ts.Node) => {
    let chu: string | null = null
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) chu = node.text
    else if (ts.isTemplateExpression(node)) chu = node.head.text
    if (chu !== null && DUONG_SERVER.test(chu) && !namTrongUrlServer(node)) {
      them(node, `literal ${JSON.stringify(chu)} ngoài urlServer(…)`)
    }
    if (ts.isPropertyAccessExpression(node) && laLocation(node.expression) && (node.name.text === 'origin' || node.name.text === 'host')) {
      them(node, `location.${node.name.text}`)
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && (node.expression.text === 'WebSocket' || node.expression.text === 'EventSource')) {
      them(node, `new ${node.expression.text}`)
    }
    ts.forEachChild(node, di)
  }
  di(sf)
  return ra
}

function layFile(dir: string, ra: string[] = []): string[] {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name)
    if (d.isDirectory()) {
      if (path.relative(SRC, p).replaceAll('\\', '/') === 'test') continue
      layFile(p, ra)
    } else if (/\.tsx?$/.test(d.name) && !/\.(test|spec)\.tsx?$/.test(d.name)) ra.push(p)
  }
  return ra
}

const tuongDoi = (p: string) => path.relative(SRC, p).replaceAll('\\', '/')

function giai(tu: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null
  const goc = path.resolve(path.dirname(tu), spec)
  for (const c of [goc, goc + '.ts', goc + '.tsx', path.join(goc, 'index.ts'), path.join(goc, 'index.tsx')]) {
    if (/\.tsx?$/.test(c) && existsSync(c)) return c
  }
  return null
}

/** Mọi file src/ mà `vao` import (bắc cầu, chỉ đường tương đối), tính cả `vao`. */
function duyet(vao: string): Set<string> {
  const thay = new Set<string>()
  const chuaDuyet = [path.resolve(SRC, '..', vao)]
  while (chuaDuyet.length) {
    const f = chuaDuyet.pop() as string
    if (thay.has(f)) continue
    thay.add(f)
    const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const di = (n: ts.Node) => {
      let spec: string | null = null
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) spec = n.moduleSpecifier.text
      else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) spec = n.arguments[0].text
      const r = spec === null ? null : giai(f, spec)
      if (r) chuaDuyet.push(r)
      ts.forEachChild(n, di)
    }
    di(sf)
  }
  return thay
}

const tatCa = layFile(SRC)

function viPhamFile(f: string): string[] {
  return viPham(readFileSync(f, 'utf8'), f.endsWith('x'))
}

describe('khongGoiServerTuongDoi', () => {
  it('không còn lời gọi server tương đối hay origin dựng tay ngoài miễn trừ', () => {
    const loi: string[] = []
    const dungMienTruFile = new Set<string>()
    const dungMienTruThuMuc = new Set<string>()
    for (const f of tatCa) {
      const t = tuongDoi(f)
      const vp = viPhamFile(f)
      if (!vp.length) continue
      if (t in MIEN_TRU_FILE) {
        dungMienTruFile.add(t)
        continue
      }
      const thuMuc = Object.keys(MIEN_TRU_THU_MUC).find((m) => t.startsWith(m))
      if (thuMuc) {
        dungMienTruThuMuc.add(thuMuc)
        continue
      }
      for (const v of vp) loi.push(`${t}:${v}`)
    }
    for (const k of Object.keys(MIEN_TRU_FILE)) if (!dungMienTruFile.has(k)) loi.push(`miễn trừ thừa: ${k}`)
    for (const k of Object.keys(MIEN_TRU_THU_MUC)) if (!dungMienTruThuMuc.has(k)) loi.push(`miễn trừ thừa: ${k}`)
    expect(loi).toEqual([])
  })

  it('quét đủ file, gồm các chỗ gọi server chính', () => {
    const ten = new Set(tatCa.map(tuongDoi))
    expect(tatCa.length).toBeGreaterThan(100)
    for (const f of ['sync/fetchCoKey.ts', 'share/publicLinksApi.ts', 'collab/connection.ts', 'components/DangNhapBangKey.tsx']) {
      expect(ten.has(f)).toBe(true)
    }
  })

  it('bắt đúng các dạng vi phạm và bỏ qua dạng hợp lệ', () => {
    const dem = (s: string) => viPham(s, false).length
    expect(dem(`fetch('/api/me')`)).toBe(1)
    expect(dem('fetchCoKey(`/api/keys/${id}`)')).toBe(1)
    expect(dem(`const d = c ? '/api/a' : '/api/b'`)).toBe(2)
    expect(dem(`const s = '/sync'`)).toBe(1)
    expect(dem('const u = `${location.origin}/p/x`')).toBe(1)
    expect(dem(`new WebSocket(u)`)).toBe(1)
    expect(dem(`fetch(urlServer('/api/me'))`)).toBe(0)
    expect(dem('fetch(urlServer(`/api/x/${a}` + q))')).toBe(0)
    expect(dem(`urlServer(c ? '/api/a' : '/api/b')`)).toBe(0)
    expect(dem(`'/apixyz'`)).toBe(0)
    expect(dem(`'/p/abc'`)).toBe(0)
  })

  it('bundle agent chạy ở server không kéo gocServer.ts nhưng vẫn kéo blocknote/', () => {
    const thay = [...duyet('src/agent/chuyenDoiHeadless.ts')].map(tuongDoi)
    expect(thay.some((t) => t === 'lib/gocServer.ts')).toBe(false)
    expect(thay.some((t) => t.startsWith('blocknote/'))).toBe(true)
  })

  it('miễn trừ public/ không che app chính', () => {
    const thay = [...duyet('src/main.tsx')]
    expect(thay.map(tuongDoi).some((t) => t.startsWith('public/'))).toBe(true)
    const loi = thay.filter((f) => tuongDoi(f).startsWith('public/')).filter((f) => viPhamFile(f).some((v) => v.includes('literal'))).map(tuongDoi)
    expect(loi).toEqual([])
  })
})
