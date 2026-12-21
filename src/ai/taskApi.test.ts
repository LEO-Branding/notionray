// src/ai/taskApi.test.ts
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { docGiongLocal, docGiongLocalKemTrangThai, guiTask, guiTaskAi, guiTaskPhuDeChuoi, layTasksTrang, theoDoiTaskAi, thongDiepLoiTask, timTaskLongTiengDangChay, type YeuCauTask } from './taskApi'

/** Fixture dùng chung với `server/src/duLieuTask.test.ts` (ở đó `kiemTask`
 *  phải nhận từng mẫu). Bản chép tay dưới đây mang kiểu `YeuCauTask`, nên một
 *  mẫu lệch kiểu client đỏ ở typecheck, còn mẫu lệch fixture đỏ ở `toEqual`. */
const MAU_YEU_CAU = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../tools/fixtures/task-requests.json'), 'utf8'),
) as unknown
const MAU_CO_KIEU: YeuCauTask[] = [
  { loai: 'viet_bai', pageId: 'page-1', prompt: 'viết bài về X' },
  { loai: 'phu_de', pageId: 'page-1', duLieu: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' } },
  { loai: 'long_tieng', pageId: 'page-1', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } },
  { loai: 'long_tieng', pageId: 'page-1', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'local:giong-mau' } },
]

// Mock ĐỔI ĐƯỢC giữa các test (không phải hằng số): hai nhánh `apiKey === null`
// trong taskApi.ts chỉ chạy được khi mock trả null giữa chừng — mô phỏng người
// dùng tắt Đồng bộ (= THU HỒI khoá) trong lúc worker còn đang chạy.
const { khoa } = vi.hoisted(() => ({ khoa: { hienTai: 'nk:leo:abc' as string | null } }))
vi.mock('../sync/syncStore', () => ({
  readSyncSettings: () => ({ apiKey: khoa.hienTai, apiKeyId: 'i', deviceId: 'd', deviceLabel: null }),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  khoa.hienTai = 'nk:leo:abc'
})

describe('hợp đồng YeuCauTask ⇄ kiemTask (fixture task-requests.json)', () => {
  it('mẫu có kiểu YeuCauTask ≡ fixture server kiểm', () => {
    expect(MAU_CO_KIEU).toEqual(MAU_YEU_CAU)
  })
  it.each(MAU_CO_KIEU)('guiTask gửi nguyên văn thân $loai', async (mau) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 't1' }), { status: 201 })))
    await guiTask(mau)
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(JSON.parse(String(init.body))).toEqual(mau)
  })
})

describe('guiTaskAi', () => {
  it('POST đúng body + Bearer, trả id', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 't1' }), { status: 201 })))
    expect(await guiTaskAi('page-1', 'viết bài về X')).toBe('t1')
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(url).toBe('/api/agent/tasks')
    expect(JSON.parse(String(init.body))).toEqual({ loai: 'viet_bai', pageId: 'page-1', prompt: 'viết bài về X' })
    expect(init.headers.Authorization).toBe('Bearer nk:leo:abc')
  })

  it('lỗi HTTP → ném LoiAi', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_body' }), { status: 400 })))
    await expect(guiTaskAi('page-1', 'x')).rejects.toThrow()
  })

  it('chưa có khoá API → ném LoiAi, KHÔNG gọi fetch', async () => {
    khoa.hienTai = null
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    await expect(guiTaskAi('page-1', 'x')).rejects.toThrow(/Chưa kết nối đồng bộ/)
    expect(spy).not.toHaveBeenCalled()
  })

  it('server trả 201 mà thiếu id → ném LoiAi, không trả undefined', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ oops: true }), { status: 201 })))
    await expect(guiTaskAi('page-1', 'x')).rejects.toThrow(/không hợp lệ/)
  })
})

describe('guiTask', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('gửi loai/pageId/duLieu nguyên vẹn, trả id', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 't9' }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const id = await guiTask({ loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } })
    expect(id).toBe('t9')
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body).toEqual({ loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } })
  })
  it('guiTaskAi vẫn gửi { loai: viet_bai, pageId, prompt }', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 't1' }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    await guiTaskAi('p1', 'viết đi')
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(body).toEqual({ loai: 'viet_bai', pageId: 'p1', prompt: 'viết đi' })
  })

  // Bốn nhánh lỗi: mã HTTP kèm error code, offline, non-JSON 2xx, 401.
  it('400 kèm error code → dịch qua COPY_LOI_TASK thay vì chỉ "HTTP 400"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_body' }), { status: 400 })))
    await expect(guiTask({ loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } }))
      .rejects.toThrow('Dữ liệu gửi lên không hợp lệ.')
  })

  it('400 với error code LẠ (server mới hơn client) → rơi về HTTP nnn, không mất thông tin', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'ma_moi_chua_biet' }), { status: 400 })))
    await expect(guiTask({ loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } }))
      .rejects.toThrow('Gửi task AI thất bại (HTTP 400).')
  })

  it('LoiAi giữ mã lỗi server ở `ma` — cả mã đã dịch lẫn mã lạ; không có mã → null', async () => {
    const yc: YeuCauTask = { loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } }
    for (const ma of ['invalid_body', 'ma_moi_chua_biet']) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: ma }), { status: 400 })))
      await expect(guiTask(yc)).rejects.toMatchObject({ name: 'LoiAi', ma })
    }
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 502 })))
    await expect(guiTask(yc)).rejects.toMatchObject({ name: 'LoiAi', ma: null })
  })

  it('mất mạng (fetch ném TypeError) → LoiAi tiếng Việt, không lọt "Failed to fetch"', async () => {
    const loiGoc = new TypeError('Failed to fetch')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => { throw loiGoc }))
    await expect(guiTask({ loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } }))
      .rejects.toThrow('Không gọi được máy chủ')
    // Câu tiếng Việt không phân biệt được offline thật với CSP/header hỏng ném
    // cùng TypeError — lỗi GỐC phải còn lại ở console để chẩn đoán.
    expect(spy).toHaveBeenCalledWith(expect.any(String), loiGoc)
  })

  it('mã lỗi trùng tên thuộc tính có sẵn của Object (constructor/toString) → rơi về câu chung, không lộ Function', async () => {
    for (const ma of ['constructor', 'toString', 'hasOwnProperty']) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: ma }), { status: 400 })))
      await expect(guiTask({ loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } }))
        .rejects.toThrow('Gửi task AI thất bại (HTTP 400).')
    }
  })

  it('2xx nhưng thân không phải JSON → LoiAi, không lọt SyntaxError thô', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>không phải json</html>', { status: 201 })))
    await expect(guiTask({ loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } }))
      .rejects.toThrow(/không đọc được/)
  })

  it('401 vẫn giữ câu riêng "khoá API không còn hợp lệ", không qua COPY_LOI_TASK', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })))
    await expect(guiTask({ loai: 'phu_de', pageId: 'p1', duLieu: { url: 'u', videoId: 'dQw4w9WgXcQ' } }))
      .rejects.toThrow(/Khoá API không còn hợp lệ/)
  })
})

describe('guiTask giong_local_khong_con', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('400 giong_local_khong_con → LoiAi mang câu tiếng Việt', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'giong_local_khong_con' }), { status: 400 })))
    await expect(guiTask({ loai: 'long_tieng', pageId: 'p1', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'local:x' } }))
      .rejects.toMatchObject({ name: 'LoiAi', message: 'Giọng local không còn — chọn giọng khác rồi thử lại.' })
  })
})

describe('guiTask lỗi của chế độ dubbing', () => {
  afterEach(() => vi.unstubAllGlobals())
  it.each([
    [429, 'het_luot_ngay', 'Bạn đã dùng hết lượt lồng tiếng hôm nay, thử lại sau 24 giờ.'],
    [403, 'giong_chi_admin', 'Giọng OpenAI chỉ dành cho quản trị viên.'],
    [404, 'dubbing_tat', 'Lồng tiếng đang tắt trên máy chủ này.'],
  ])('%i %s → LoiAi mang câu tiếng Việt', async (status, error, message) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error }), { status })))
    await expect(guiTask({ loai: 'long_tieng', pageId: 'p1', duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } }))
      .rejects.toMatchObject({ name: 'LoiAi', message })
  })
})

describe('docGiongLocal', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('GET /api/agent/giong-local với Bearer, trả {id,ten} theo thứ tự, bỏ moTa', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ giong: [
      { id: 'a', ten: 'Giọng A', moTa: 'm1' },
      { id: 'b', ten: 'Giọng B', moTa: 'm2' },
    ] }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await docGiongLocal()).toEqual([{ id: 'a', ten: 'Giọng A' }, { id: 'b', ten: 'Giọng B' }])
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/agent/giong-local')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer nk:leo:abc')
  })
  it.each([401, 500])('HTTP %i → []', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status })))
    expect(await docGiongLocal()).toEqual([])
  })
  it('fetch ném → [] và log console.error', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    expect(await docGiongLocal()).toEqual([])
    expect(spy).toHaveBeenCalled()
  })
  it('thân sai hình dạng → []; thân không phải JSON → []', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ giong: 'x' }), { status: 200 })))
    expect(await docGiongLocal()).toEqual([])
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })))
    expect(await docGiongLocal()).toEqual([])
  })
  it('thân JSON là null → []', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('null', { status: 200 })))
    expect(await docGiongLocal()).toEqual([])
  })
  it('mục thiếu id/ten dạng chuỗi bị bỏ', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ giong: [
      { id: 1 }, null, { id: 'a', ten: 5 }, { id: 'ok', ten: 'Ok' },
    ] }), { status: 200 })))
    expect(await docGiongLocal()).toEqual([{ id: 'ok', ten: 'Ok' }])
  })
  it('chưa có khoá API → [], không fetch', async () => {
    khoa.hienTai = null
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    expect(await docGiongLocal()).toEqual([])
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('docGiongLocalKemTrangThai', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('danh sách rỗng thật → taiDuoc true', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ giong: [] }), { status: 200 })))
    expect(await docGiongLocalKemTrangThai()).toEqual({ ds: [], taiDuoc: true })
  })
  it('HTTP 500, fetch ném, thân hỏng → taiDuoc false', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    expect(await docGiongLocalKemTrangThai()).toEqual({ ds: [], taiDuoc: false })
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    expect(await docGiongLocalKemTrangThai()).toEqual({ ds: [], taiDuoc: false })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 200 })))
    expect(await docGiongLocalKemTrangThai()).toEqual({ ds: [], taiDuoc: false })
  })
})

describe('theoDoiTaskAi', () => {
  // Bẫy fake timer đã biết trong repo (memory): KHÔNG dùng vi.runAllTimers với
  // vòng lặp vô hạn — chỉ advance từng nấc.
  it('poll đến khi xong thì gọi onKetThuc rồi tự dừng', async () => {
    vi.useFakeTimers()
    const trangThais = ['dang_chay', 'xong']
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ task: { trangThai: trangThais.shift() ?? 'xong', loi: null } }), { status: 200 })))
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onKetThuc).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(onKetThuc).toHaveBeenCalledWith({ loai: 'xong' })
    await vi.advanceTimersByTimeAsync(5000)
    expect(onKetThuc).toHaveBeenCalledTimes(1)
  })

  it('onTienDo: cùng ketQuaTam hai lượt → gọi một lần; đổi → gọi lại; sau xong không gọi nữa', async () => {
    vi.useFakeTimers()
    const tam = (n: number) => ({ segments: Array.from({ length: n }, (_, i) => i) })
    const luot = [
      { trangThai: 'dang_chay', ketQuaTam: tam(1) },
      { trangThai: 'dang_chay', ketQuaTam: tam(1) },
      { trangThai: 'dang_chay', ketQuaTam: tam(2) },
      { trangThai: 'xong', ketQuaTam: tam(3) },
    ]
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ task: { loi: null, ...(luot.shift() ?? { trangThai: 'xong' }) } }), { status: 200 })))
    const onKetThuc = vi.fn()
    const onTienDo = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000, onTienDo)
    for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(1000)
    expect(onTienDo.mock.calls).toEqual([[tam(1)], [tam(2)]])
    expect(onKetThuc).toHaveBeenCalledTimes(1)
  })

  it('onTienDo: dang_chay không có ketQuaTam → không gọi', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ task: { trangThai: 'dang_chay', loi: null, ketQuaTam: null } }), { status: 200 })))
    const onTienDo = vi.fn()
    theoDoiTaskAi('t1', vi.fn(), 1000, onTienDo)
    await vi.advanceTimersByTimeAsync(2000)
    expect(onTienDo).not.toHaveBeenCalled()
  })

  it('onTienDo: phản hồi dang_chay cũ về SAU khi đã xong → không gọi onTienDo', async () => {
    vi.useFakeTimers()
    const tam = (n: number) => ({ n })
    const chuaTraLoi: Array<() => void> = []
    const body = (task: object) => new Response(JSON.stringify({ task: { loi: null, ...task } }), { status: 200 })
    let lan = 0
    vi.stubGlobal('fetch', vi.fn(() => {
      lan += 1
      if (lan === 1) return new Promise<Response>((r) => chuaTraLoi.push(() => r(body({ trangThai: 'dang_chay', ketQuaTam: tam(1) }))))
      return Promise.resolve(body({ trangThai: 'xong' }))
    }))
    const onKetThuc = vi.fn()
    const onTienDo = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000, onTienDo)
    await vi.advanceTimersByTimeAsync(2000)
    expect(onKetThuc).toHaveBeenCalledTimes(1)
    chuaTraLoi[0]?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(onTienDo).not.toHaveBeenCalled()
  })

  it('hàm huỷ: phản hồi về muộn sau khi huỷ → không gọi onTienDo lẫn onKetThuc', async () => {
    vi.useFakeTimers()
    const chuaTraLoi: Array<(r: Response) => void> = []
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => chuaTraLoi.push(r))))
    const onKetThuc = vi.fn()
    const onTienDo = vi.fn()
    const huy = theoDoiTaskAi('t1', onKetThuc, 1000, onTienDo)
    await vi.advanceTimersByTimeAsync(2000)
    expect(chuaTraLoi).toHaveLength(2)
    huy()
    chuaTraLoi[0]?.(new Response(JSON.stringify({ task: { trangThai: 'dang_chay', loi: null, ketQuaTam: { n: 1 } } }), { status: 200 }))
    chuaTraLoi[1]?.(new Response(JSON.stringify({ task: { trangThai: 'xong', loi: null } }), { status: 200 }))
    await vi.advanceTimersByTimeAsync(0)
    expect(onTienDo).not.toHaveBeenCalled()
    expect(onKetThuc).not.toHaveBeenCalled()
  })

  it('hàm huỷ dừng poll', async () => {
    vi.useFakeTimers()
    const spy = vi.fn(async () => new Response(JSON.stringify({ task: { trangThai: 'dang_chay', loi: null } }), { status: 200 }))
    vi.stubGlobal('fetch', spy)
    const huy = theoDoiTaskAi('t1', vi.fn(), 1000)
    await vi.advanceTimersByTimeAsync(1000)
    huy()
    await vi.advanceTimersByTimeAsync(5000)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('lỗi mạng giữa chừng → im lặng thử lượt sau, không gọi onKetThuc', async () => {
    vi.useFakeTimers()
    const spy = vi.fn(async () => { throw new Error('network down') })
    vi.stubGlobal('fetch', spy)
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onKetThuc).not.toHaveBeenCalled()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  // Lỗi VĨNH VIỄN khác lỗi mạng tạm thời: 401 không bao giờ tự khỏi (khoá đã bị
  // thu hồi), nên nuốt im lặng như lỗi mạng nghĩa là poll chạy vô hạn và người
  // dùng KHÔNG BAO GIỜ biết task xong hay hỏng.
  it('401 (khoá bị thu hồi) → dừng poll ngay và báo qua onKetThuc', async () => {
    vi.useFakeTimers()
    const spy = vi.fn(async () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }))
    vi.stubGlobal('fetch', spy)
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onKetThuc).toHaveBeenCalledTimes(1)
    expect(onKetThuc.mock.calls[0][0].loai).toBe('boTheoDoi')
    await vi.advanceTimersByTimeAsync(5000)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('5xx là tạm thời → vẫn thử lượt sau, không gọi onKetThuc', async () => {
    vi.useFakeTimers()
    const spy = vi.fn(async () => new Response('bùng', { status: 503 }))
    vi.stubGlobal('fetch', spy)
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(3000)
    expect(onKetThuc).not.toHaveBeenCalled()
    expect(spy).toHaveBeenCalledTimes(3)
  })

  // Không có ngưỡng thì response lệch hình dạng (bug server, proxy chèn HTML)
  // làm `setInterval` quay mãi mãi mà không log gì — treo im lặng vĩnh viễn.
  it('response lệch hình dạng mãi → dừng sau ngưỡng thay vì poll vĩnh viễn', async () => {
    vi.useFakeTimers()
    const spy = vi.fn(async () => new Response(JSON.stringify({ task: { loi: null } }), { status: 200 }))
    vi.stubGlobal('fetch', spy)
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(1000 * 60)
    expect(onKetThuc).toHaveBeenCalledTimes(1)
    expect(onKetThuc.mock.calls[0][0].loai).toBe('boTheoDoi')
    const soLuot = spy.mock.calls.length
    await vi.advanceTimersByTimeAsync(1000 * 30)
    expect(spy).toHaveBeenCalledTimes(soLuot)
  })

  it('một lượt hỏng xen giữa không reset thành công: hỏng rồi xong vẫn báo xong', async () => {
    vi.useFakeTimers()
    const ketQua = [null, { trangThai: 'xong', loi: null }]
    vi.stubGlobal('fetch', vi.fn(async () => {
      const ke = ketQua.shift()
      return ke === null || ke === undefined
        ? new Response('lỗi tạm', { status: 502 })
        : new Response(JSON.stringify({ task: ke }), { status: 200 })
    }))
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(2000)
    expect(onKetThuc).toHaveBeenCalledWith({ loai: 'xong' })
  })

  // `task.loi` mang mã (`store_failed`, `trang_da_xoa`…), không phải
  // câu người đọc được — phải dịch trước khi tới `thongBao` của caller.
  it('trangThai loi kèm mã đã biết → thongBao là câu tiếng Việt, không phải mã thô', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ task: { trangThai: 'loi', loi: 'trang_da_xoa' } }), { status: 200 })))
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onKetThuc).toHaveBeenCalledWith({ loai: 'loi', thongBao: 'Trang đã bị xoá trước khi worker ghi xong.' })
  })

  it('trangThai loi kèm mã LẠ (worker mới hơn client) → giữ nguyên mã, không rơi về "không rõ"', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ task: { trangThai: 'loi', loi: 'ma_moi_chua_biet' } }), { status: 200 })))
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onKetThuc).toHaveBeenCalledWith({ loai: 'loi', thongBao: 'ma_moi_chua_biet' })
  })

  it('legacy sweeper text "Flywheel không phản hồi" → shown as the current "Worker không phản hồi"', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ task: { trangThai: 'loi', loi: 'Flywheel không phản hồi' } }), { status: 200 })))
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onKetThuc).toHaveBeenCalledWith({ loai: 'loi', thongBao: 'Worker không phản hồi' })
  })

  it('task.loi trùng tên thuộc tính có sẵn của Object (constructor) → giữ nguyên mã, không phải hàm prototype', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ task: { trangThai: 'loi', loi: 'constructor' } }), { status: 200 })))
    const onKetThuc = vi.fn()
    theoDoiTaskAi('t1', onKetThuc, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(onKetThuc).toHaveBeenCalledWith({ loai: 'loi', thongBao: 'constructor' })
  })

  it('mặc định poll 30_000ms khi không truyền intervalMs', async () => {
    vi.useFakeTimers()
    const spy = vi.fn(async () => new Response(JSON.stringify({ task: { trangThai: 'dang_chay', loi: null } }), { status: 200 }))
    vi.stubGlobal('fetch', spy)
    theoDoiTaskAi('t1', vi.fn())
    await vi.advanceTimersByTimeAsync(29_999)
    expect(spy).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('layTasksTrang', () => {
  it('GET /api/ai/tasks?pageId= với Bearer, lọc hình dạng từng task', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ tasks: [
      { id: 't1', loai: 'viet_bai', trangThai: 'dang_chay', loi: null, createdAt: '2026-09-07T00:00:00.000Z' },
      { id: 't2', trangThai: 'la_lam', loi: null, createdAt: 'x' },
      { id: 3, trangThai: 'xong' },
    ] }), { status: 200 })))
    const ds = await layTasksTrang('p 1')
    expect(ds).toEqual([{ id: 't1', loai: 'viet_bai', trangThai: 'dang_chay', loi: null, createdAt: '2026-09-07T00:00:00.000Z' }])
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(url).toBe('/api/ai/tasks?pageId=p%201')
    expect(init.headers.Authorization).toBe('Bearer nk:leo:abc')
  })
  it('HTTP lỗi hoặc thân sai hình dạng → ném LoiAi; chưa có khoá → ném, không fetch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    await expect(layTasksTrang('p1')).rejects.toThrow()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"tasks":"x"}', { status: 200 })))
    await expect(layTasksTrang('p1')).rejects.toThrow()
    khoa.hienTai = null
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    await expect(layTasksTrang('p1')).rejects.toThrow(/Chưa kết nối đồng bộ/)
    expect(spy).not.toHaveBeenCalled()
  })
  it('401 → thông điệp "Khoá API không còn hợp lệ" (khác lỗi chung), 500 → thông điệp chung kèm mã', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })))
    await expect(layTasksTrang('p1')).rejects.toThrow(/Khoá API không còn hợp lệ/)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    await expect(layTasksTrang('p1')).rejects.toThrow(/HTTP 500/)
  })
})

describe('timTaskLongTiengDangChay', () => {
  const ds = (tasks: unknown[]) => new Response(JSON.stringify({ tasks }), { status: 200 })
  const mot = (task: unknown) => new Response(JSON.stringify({ task }), { status: 200 })
  const lt = (id: string, trangThai: string) => ({ id, loai: 'long_tieng', trangThai, loi: null, createdAt: '2026-10-24T00:00:00.000Z' })

  it('newest running long_tieng task of this page whose duLieu.videoId matches', async () => {
    const f = vi.fn(async (url: string) => {
      if (url.startsWith('/api/ai/tasks?')) return ds([
        lt('t-xong', 'xong'),
        { id: 't-pd', loai: 'phu_de', trangThai: 'dang_chay', loi: null, createdAt: 'x' },
        lt('t-khac', 'dang_chay'),
        lt('t-dung', 'cho'),
        lt('t-cu', 'dang_chay'),
      ])
      if (url === '/api/agent/tasks/t-khac') return mot({ ...lt('t-khac', 'dang_chay'), duLieu: { videoId: 'khacVideo00', giong: 'alloy' } })
      if (url === '/api/agent/tasks/t-dung') return mot({ ...lt('t-dung', 'cho'), duLieu: { videoId: 'dQw4w9WgXcQ', giong: 'alloy' } })
      throw new Error(`unexpected ${url}`)
    })
    vi.stubGlobal('fetch', f)
    expect(await timTaskLongTiengDangChay('p 1', 'dQw4w9WgXcQ')).toBe('t-dung')
    expect(f.mock.calls.map((c) => c[0])).toEqual(['/api/ai/tasks?pageId=p%201', '/api/agent/tasks/t-khac', '/api/agent/tasks/t-dung'])
    for (const c of f.mock.calls) expect((c as unknown as [string, RequestInit])[1].headers).toEqual({ Authorization: 'Bearer nk:leo:abc' })
  })

  it('no running long_tieng task → null without reading any task', async () => {
    const f = vi.fn(async () => ds([lt('t1', 'xong'), lt('t2', 'loi')]))
    vi.stubGlobal('fetch', f)
    expect(await timTaskLongTiengDangChay('p1', 'dQw4w9WgXcQ')).toBeNull()
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('a task that finished between the list and the read is not resumed', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.startsWith('/api/ai/tasks?') ? ds([lt('t1', 'dang_chay')]) : mot({ ...lt('t1', 'xong'), duLieu: { videoId: 'dQw4w9WgXcQ' } })))
    expect(await timTaskLongTiengDangChay('p1', 'dQw4w9WgXcQ')).toBeNull()
  })

  it('best effort: HTTP error, bad body or network failure → null, never throws; no key → no fetch', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    expect(await timTaskLongTiengDangChay('p1', 'dQw4w9WgXcQ')).toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"tasks":"x"}', { status: 200 })))
    expect(await timTaskLongTiengDangChay('p1', 'dQw4w9WgXcQ')).toBeNull()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.startsWith('/api/ai/tasks?')) return ds([lt('t1', 'dang_chay')])
      throw new TypeError('Failed to fetch')
    }))
    expect(await timTaskLongTiengDangChay('p1', 'dQw4w9WgXcQ')).toBeNull()
    khoa.hienTai = null
    const spy = vi.fn()
    vi.stubGlobal('fetch', spy)
    expect(await timTaskLongTiengDangChay('p1', 'dQw4w9WgXcQ')).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('guiTaskPhuDeChuoi', () => {
  const URL_YT = 'https://youtu.be/dQw4w9WgXcQ'
  it('posts one phu_de task carrying longTiengSau and echoes the server flag', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 't1', longTiengSau: true }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(guiTaskPhuDeChuoi('p1', URL_YT, 'dQw4w9WgXcQ', 'alloy')).resolves.toEqual({ id: 't1', longTiengSau: true })
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(JSON.parse(init.body as string)).toEqual({
      loai: 'phu_de', pageId: 'p1',
      duLieu: { url: URL_YT, videoId: 'dQw4w9WgXcQ', longTiengSau: { giong: 'alloy' } },
    })
  })
  it('an old server answering { id } means longTiengSau false', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 't1' }), { status: 201 })))
    await expect(guiTaskPhuDeChuoi('p1', URL_YT, 'dQw4w9WgXcQ', 'alloy')).resolves.toEqual({ id: 't1', longTiengSau: false })
  })
  it('maps the daily-limit error code to its sentence', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'het_luot_ngay' }), { status: 429 })))
    await expect(guiTaskPhuDeChuoi('p1', URL_YT, 'dQw4w9WgXcQ', 'alloy')).rejects.toMatchObject({
      ma: 'het_luot_ngay', message: 'Bạn đã dùng hết lượt lồng tiếng hôm nay, thử lại sau 24 giờ.',
    })
  })
})

describe('thongDiepLoiTask', () => {
  it('known code → sentence; unknown or prototype-named code passes through', () => {
    expect(thongDiepLoiTask('giong_chi_admin')).toBe('Giọng OpenAI chỉ dành cho quản trị viên.')
    // Stored on the failed long_tieng row the phu_de chain writes when the module is off.
    expect(thongDiepLoiTask('dubbing_tat')).toBe('Lồng tiếng đang tắt trên máy chủ này.')
    expect(thongDiepLoiTask('la')).toBe('la')
    expect(thongDiepLoiTask('constructor')).toBe('constructor')
  })
})
