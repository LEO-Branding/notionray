import { afterEach, describe, expect, it, vi } from 'vitest'
import { updateSyncSettings } from '../sync/syncStore'
import { PublicLinkError } from './publicLinksApi'
import { layChiaSeVoiToi, layDanhSachNguoiDung } from './chiaSeApi'

describe('chiaSeApi', () => {
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })
  it('layChiaSeVoiToi trả items; layDanhSachNguoiDung trả items; 403 → PublicLinkError status 403 kèm ma forbidden', async () => {
    updateSyncSettings({ apiKey: 'nk:U:x' })
    const items = [{ slug: 's', pageId: 'p', title: 'T', icon: null, cheDo: 'form', chuEmail: 'leo@x.vn' }]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items }) }))
    // Server cũ không trả `khongCoEmail` → false.
    expect(await layChiaSeVoiToi()).toEqual({ items, khongCoEmail: false })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [], khongCoEmail: true }) }))
    expect(await layChiaSeVoiToi()).toEqual({ items: [], khongCoEmail: true })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: 'forbidden', message: 'Tính năng này chỉ dành cho quản trị viên.' }) }))
    await expect(layDanhSachNguoiDung()).rejects.toMatchObject({ status: 403, ma: 'forbidden' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ items: [{ id: 'U1', email: 'a@x.vn' }] }) }))
    expect(await layDanhSachNguoiDung()).toEqual([{ id: 'U1', email: 'a@x.vn' }])
    expect(PublicLinkError).toBeDefined()
  })
})
