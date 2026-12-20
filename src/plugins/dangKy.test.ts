import { afterEach, describe, expect, it, vi } from 'vitest'
import { layDangNhap, layHieuUngApp, layPluginDangBat } from './dangKy'
import { layDangNhapCongKhai } from './dangKyCongKhai'

afterEach(() => vi.unstubAllEnvs())

// CI đặt biến này ở cấp job, nên test "không có plugin" phải tự xoá nó.
describe('registry plugin client', () => {
  it('không bật plugin nào thì không có gì được nạp', () => {
    vi.stubEnv('VITE_NOTIONRAY_PLUGINS', '')
    expect(layPluginDangBat()).toEqual([])
    expect(layDangNhap()).toBeNull()
    expect(layHieuUngApp()).toEqual([])
    expect(layDangNhapCongKhai()).toBeNull()
  })

  it('id không có thư mục thì client không ném (việc chặn là của build)', () => {
    vi.stubEnv('VITE_NOTIONRAY_PLUGINS', 'khong-co')
    expect(layPluginDangBat()).toEqual([])
    expect(layDangNhap()).toBeNull()
    expect(layDangNhapCongKhai()).toBeNull()
  })
})
