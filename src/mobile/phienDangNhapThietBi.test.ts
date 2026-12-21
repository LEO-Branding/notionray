import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadApp } from '../sync/reloadApp'
import { readSyncSettings } from '../sync/syncStore'
import type { CauNative } from './cau'
import { batDauPhien, datLaiPhienChoTest, huyPhien, ngheTrangThaiPhien, trangThaiPhien } from './phienDangNhapThietBi'

vi.mock('../sync/reloadApp', () => ({ reloadApp: vi.fn() }))
// Cầu thật không nạp được ngoài vỏ: phiên không truyền `cau` phải báo lỗi riêng, không giả làm mất mạng.
vi.mock('./cau', () => {
  throw new Error('no native bridge')
})

const GOC = 'https://api.example.com'
const KEY = 'nk:u1:' + 'b'.repeat(64)

function server(poll: () => Response) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/api/device/start')) {
      return new Response(JSON.stringify({ deviceCode: 'a'.repeat(64), userCode: 'ABCD-2345', hetHanSauMs: 600000 }), { status: 200 })
    }
    if (url.endsWith('/api/device/poll')) return poll()
    throw new Error('unexpected ' + url)
  }))
}

function cauNghe() {
  let nghe: ((d: string | null) => void) | null = null
  const dongTrinhDuyet = vi.fn(async () => {})
  const cau: CauNative = {
    moTrinhDuyet: async () => {},
    dongTrinhDuyet,
    ngheQuayLai(fn) {
      nghe = fn
      return () => { nghe = null }
    },
  }
  return { cau, dongTrinhDuyet, quayLai: () => nghe?.('notionray://login'), dangNghe: () => nghe !== null }
}

describe('phienDangNhapThietBi', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(reloadApp).mockClear()
  })
  afterEach(() => {
    datLaiPhienChoTest()
    vi.unstubAllGlobals()
  })

  it('không nạp được cầu native → lỗi khong-mo-duoc', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      batDauPhien({ goc: GOC, nen: 'android' })
      await vi.waitFor(() => expect(trangThaiPhien()).toEqual({ kieu: 'loi', lyDo: 'khong-mo-duoc' }))
    } finally {
      err.mockRestore()
    }
  })

  it('báo người nghe khi mã tới, rồi lưu key và tải lại về returnTo hợp lệ', async () => {
    let daDuyet = false
    server(() => new Response(JSON.stringify(daDuyet ? { trangThai: 'san_sang', key: KEY, label: 'x', id: 'abcd1234' } : { trangThai: 'cho' }), { status: 200 }))
    const c = cauNghe()
    const nghe = vi.fn()
    ngheTrangThaiPhien(nghe)
    batDauPhien({ goc: GOC, nen: 'android', returnTo: '/dubbing', cau: c.cau })
    expect(trangThaiPhien()).toEqual({ kieu: 'dang-bat-dau' })
    await vi.waitFor(() => expect(trangThaiPhien()).toMatchObject({ kieu: 'dang-cho', userCode: 'ABCD-2345' }))
    expect(nghe).toHaveBeenCalled()
    daDuyet = true
    c.quayLai()
    await vi.waitFor(() => expect(vi.mocked(reloadApp)).toHaveBeenCalledWith('/dubbing'))
    expect(readSyncSettings().apiKey).toBe(KEY)
    // Có id thì "Tắt sync" thu hồi được chính key này trên server.
    expect(readSyncSettings().apiKeyId).toBe('abcd1234')
    expect(trangThaiPhien()).toEqual({ kieu: 'idle' })
  })

  it('Huỷ dừng vòng chờ, đóng trang duyệt và về idle', async () => {
    server(() => new Response(JSON.stringify({ trangThai: 'cho' }), { status: 200 }))
    const c = cauNghe()
    batDauPhien({ goc: GOC, nen: 'android', cau: c.cau })
    await vi.waitFor(() => expect(trangThaiPhien().kieu).toBe('dang-cho'))
    huyPhien()
    expect(trangThaiPhien()).toEqual({ kieu: 'idle' })
    await vi.waitFor(() => expect(c.dongTrinhDuyet).toHaveBeenCalled())
    expect(c.dangNghe()).toBe(false)
  })

  it('phiên mới thay phiên cũ: phiên cũ bị huỷ, kết quả của nó không ghi đè', async () => {
    server(() => new Response('', { status: 404 }))
    const cu = cauNghe()
    const moi = cauNghe()
    batDauPhien({ goc: GOC, nen: 'android', cau: cu.cau })
    batDauPhien({ goc: GOC, nen: 'ios', cau: moi.cau })
    await vi.waitFor(() => expect(trangThaiPhien().kieu).toBe('dang-cho'))
    await vi.waitFor(() => expect(moi.dangNghe()).toBe(true))
    moi.quayLai()
    await vi.waitFor(() => expect(trangThaiPhien()).toEqual({ kieu: 'loi', lyDo: 'ma-khong-con' }))
    expect(cu.dangNghe()).toBe(false)
  })
})
