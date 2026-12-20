import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CO_XOA_DU_LIEU_KEY, danhDauXoaDuLieuCucBo, xoaDuLieuCucBoNeuDanhDau } from './xoaDuLieuCucBo'
import { STORAGE_BACKUP_KEY, STORAGE_KEY } from './storage'

vi.mock('../collab/rescue', () => ({ listRescueDocNames: vi.fn(async () => ['workspace', 'page:tu-workspace']) }))

function moDb(name: string, giuMo = false): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('s')
    req.onsuccess = () => { if (!giuMo) req.result.close(); resolve(req.result) }
    req.onerror = () => reject(req.error)
  })
}
async function tenCacDb(): Promise<string[]> {
  return (await indexedDB.databases()).map((d) => d.name ?? '').sort()
}

describe('xoaDuLieuCucBo', () => {
  afterEach(async () => {
    localStorage.clear()
    vi.restoreAllMocks()
    for (const n of await tenCacDb()) indexedDB.deleteDatabase(n)
  })

  it('không có dấu → không đụng gì', async () => {
    await moDb('notion-test:workspace')
    localStorage.setItem(STORAGE_KEY, '{"version":2}')
    await xoaDuLieuCucBoNeuDanhDau()
    expect(await tenCacDb()).toEqual(['notion-test:workspace'])
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull()
  })

  it('có dấu → xoá MỌI IndexedDB tiền tố notion-test:, giữ db khác, rồi gỡ dấu', async () => {
    await moDb('notion-test:workspace')
    await moDb('notion-test:page:abc')
    await moDb('ung-dung-khac')
    danhDauXoaDuLieuCucBo()
    expect(localStorage.getItem(CO_XOA_DU_LIEU_KEY)).not.toBeNull()
    await xoaDuLieuCucBoNeuDanhDau()
    expect(await tenCacDb()).toEqual(['ung-dung-khac'])
    expect(localStorage.getItem(CO_XOA_DU_LIEU_KEY)).toBeNull()
  })

  // Ghi chú thời tiền-CRDT nằm ở localStorage
  // `notion-test:app-state`; giữ nó lại thì `migrateLegacyIfNeeded` (App.tsx)
  // thấy workspace chủ MỚI trống và đẩy trang của chủ CŨ vào — đúng lối rò
  // hộp xác nhận hứa không xảy ra.
  it('có dấu → xoá cả localStorage app-state (+ bản :corrupt) của chủ cũ, không đụng khoá khác', async () => {
    localStorage.setItem(STORAGE_KEY, '{"version":2,"pages":[{"id":"cu"}]}')
    localStorage.setItem(STORAGE_BACKUP_KEY, 'rác')
    localStorage.setItem('notion-test:sync', '{"apiKey":"nk:U2:moi"}')
    danhDauXoaDuLieuCucBo()
    await xoaDuLieuCucBoNeuDanhDau()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(STORAGE_BACKUP_KEY)).toBeNull()
    expect(localStorage.getItem('notion-test:sync')).not.toBeNull()
  })

  // Trình duyệt không có `indexedDB.databases()` (repo đã có đường vòng ở
  // rescue.ts) — không được gỡ dấu rồi bỏ cuộc im lặng.
  it('thiếu indexedDB.databases() → suy tên doc từ listRescueDocNames (rescue.ts), xoá, gỡ dấu', async () => {
    await moDb('notion-test:workspace')
    await moDb('notion-test:page:tu-workspace')
    const goc = indexedDB.databases
    // @ts-expect-error — giả lập trình duyệt thiếu API
    indexedDB.databases = undefined
    try {
      danhDauXoaDuLieuCucBo()
      await xoaDuLieuCucBoNeuDanhDau()
    } finally {
      indexedDB.databases = goc
    }
    expect(await tenCacDb()).toEqual([])
    expect(localStorage.getItem(CO_XOA_DU_LIEU_KEY)).toBeNull()
  })

  // Tab khác còn giữ kết nối → deleteDatabase bị `blocked`, chưa chắc xoá được
  // trước khi tab này đóng — phải GIỮ dấu để lượt mở sau thử lại.
  it('deleteDatabase bị blocked (tab khác đang mở db) → không treo, GIỮ dấu', async () => {
    const dangMo = await moDb('notion-test:workspace', true)
    danhDauXoaDuLieuCucBo()
    const loiError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await xoaDuLieuCucBoNeuDanhDau()
      expect(localStorage.getItem(CO_XOA_DU_LIEU_KEY)).not.toBeNull()
      expect(loiError).toHaveBeenCalled()
    } finally {
      dangMo.close()
    }
  })

  it('localStorage ném (storage bị chặn) → KHÔNG reject (main.tsx phải render được)', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bị chặn') })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(xoaDuLieuCucBoNeuDanhDau()).resolves.toBeUndefined()
  })
})
