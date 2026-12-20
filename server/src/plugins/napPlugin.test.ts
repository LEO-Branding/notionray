import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { chonXacMinhDangNhap, docDanhSachPlugin, khoiTaoPlugin, napPlugin, thongBaoKhoiDong } from './napPlugin.js'
import type { PluginDaNap, ServerPlugin, XacMinhDangNhap } from './kieu.js'

const pluginTrong = (id: string): ServerPlugin => ({ id, docCauHinh: () => ({}) })
const xacMinhGia: XacMinhDangNhap = async () => {
  throw new Error('không dùng')
}

describe('docDanhSachPlugin', () => {
  it('thiếu biến → rỗng', () => {
    expect(docDanhSachPlugin({})).toEqual([])
  })

  it('cắt khoảng trắng, bỏ trùng', () => {
    expect(docDanhSachPlugin({ NOTIONRAY_PLUGINS: ' a , b,a ' })).toEqual(['a', 'b'])
  })

  it('id sai dạng → ném, nêu id', () => {
    expect(() => docDanhSachPlugin({ NOTIONRAY_PLUGINS: 'Sso' })).toThrow(/Sso/)
  })
})

describe('napPlugin', () => {
  it('loader mặc định: thiếu thư mục → lỗi nêu id và đường dẫn', async () => {
    const loi = await napPlugin(['khong-ton-tai']).then(
      () => null,
      (e: unknown) => e as Error,
    )
    expect(loi).toBeInstanceOf(Error)
    expect(loi!.message).toContain('khong-ton-tai')
    expect(loi!.message).toContain('server/src/plugins/khong-ton-tai')
  })

  // Đọc thư mục thay vì ghi tên plugin: lõi không được nhắc tới plugin riêng tư, và bản core-only không còn thư mục nào.
  const thuMucPlugin = path.dirname(fileURLToPath(import.meta.url))
  const idCoMat = readdirSync(thuMucPlugin, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(thuMucPlugin, d.name, 'index.ts')))
    .map((d) => d.name)

  it.skipIf(idCoMat.length === 0)('loader mặc định nạp được mọi plugin có mặt, id khớp thư mục', async () => {
    const r = await napPlugin(idCoMat)
    expect(r.map((p) => p.id)).toEqual(idCoMat)
  })

  it('nap tiêm trả plugin → mảng một phần tử', async () => {
    const r = await napPlugin(['x'], async () => ({ plugin: pluginTrong('x') }))
    expect(r.map((p) => p.id)).toEqual(['x'])
  })

  it('module không có export plugin → báo thiếu export, nêu id và thư mục', async () => {
    const loi = await napPlugin(['x'], (async () => ({})) as never).then(
      () => null,
      (e: unknown) => e as Error,
    )
    expect(loi).toBeInstanceOf(Error)
    expect(loi!.message).toContain('"x"')
    expect(loi!.message).toContain('server/src/plugins/x')
    expect(loi!.message).toContain('export')
    expect(loi!.message).not.toContain('undefined')
  })

  it('id plugin lệch tên thư mục → reject', async () => {
    await expect(napPlugin(['x'], async () => ({ plugin: pluginTrong('y') }))).rejects.toThrow(/"x".*"y"|"y".*"x"/)
  })
})

describe('khoiTaoPlugin', () => {
  it('docCauHinh ném → lỗi nêu id plugin', () => {
    const hong: ServerPlugin = {
      id: 'hong',
      docCauHinh: () => {
        throw new Error('thiếu BIEN_X')
      },
    }
    expect(() => khoiTaoPlugin([hong], {})).toThrow(/hong/)
  })

  it('trả cấu hình đọc được kèm plugin', () => {
    const p: ServerPlugin<{ a: number }> = { id: 'ok', docCauHinh: () => ({ a: 1 }) }
    const r = khoiTaoPlugin([p as ServerPlugin], {})
    expect(r).toHaveLength(1)
    expect(r[0].cauHinh).toEqual({ a: 1 })
  })
})

describe('chonXacMinhDangNhap', () => {
  const daNap = (id: string, co: boolean): PluginDaNap => ({
    plugin: { id, docCauHinh: () => ({}), ...(co ? { taoXacMinhDangNhap: () => xacMinhGia } : {}) },
    cauHinh: {},
  })

  it('không plugin nào cung cấp → null', () => {
    expect(chonXacMinhDangNhap([daNap('a', false)])).toBeNull()
    expect(chonXacMinhDangNhap([])).toBeNull()
  })

  it('một plugin → hàm của nó', () => {
    expect(chonXacMinhDangNhap([daNap('a', false), daNap('b', true)])).toBe(xacMinhGia)
  })

  it('hai plugin → ném, nêu cả hai id', () => {
    expect(() => chonXacMinhDangNhap([daNap('a', true), daNap('b', true)])).toThrow(/a.*b/)
  })
})

describe('thongBaoKhoiDong', () => {
  it('không bật plugin nào → cảnh báo, nêu NOTIONRAY_PLUGINS và route đổi token tắt', () => {
    const tb = thongBaoKhoiDong([], false)
    expect(tb.canhBao).toBe(true)
    expect(tb.dong).toContain('NOTIONRAY_PLUGINS')
    expect(tb.dong).toContain('/api/sso/exchange')
  })

  it('có plugin nhưng không plugin nào đăng nhập → cảnh báo, nêu id đã bật', () => {
    const tb = thongBaoKhoiDong(['a', 'b'], false)
    expect(tb.canhBao).toBe(true)
    expect(tb.dong).toContain('a, b')
    expect(tb.dong).toContain('/api/sso/exchange')
  })

  it('có plugin đăng nhập → dòng thường, nêu id', () => {
    const tb = thongBaoKhoiDong(['a'], true)
    expect(tb.canhBao).toBe(false)
    expect(tb.dong).toContain('a')
  })
})
