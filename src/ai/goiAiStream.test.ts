import { afterEach, describe, expect, it, vi } from 'vitest'
import { goiAiStream, LoiAi, LoiAiDaDung } from './goiAiStream'

// Mock cấu hình được: ca "chưa có apiKey" cần readSyncSettings trả apiKey
// null, các ca khác cần key thật — dùng vi.hoisted để có state mutable mà
// factory của vi.mock (bị hoist lên đầu file) vẫn truy cập được.
const { layApiKey, datApiKey } = vi.hoisted(() => {
  let apiKey: string | null = 'nk:leo:abc'
  return {
    layApiKey: () => apiKey,
    datApiKey: (v: string | null) => { apiKey = v },
  }
})

vi.mock('../sync/syncStore', () => ({
  readSyncSettings: () => ({ apiKey: layApiKey(), apiKeyId: 'id', deviceId: 'd', deviceLabel: null }),
}))

function sse(text: string, status = 200): Response {
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) { ctrl.enqueue(new TextEncoder().encode(text)); ctrl.close() },
  })
  return new Response(body, { status })
}

/** Phát một chunk rồi treo vĩnh viễn (không đóng, không enqueue tiếp) — giả
 *  lập kết nối đang chờ token kế tiếp lúc người dùng bấm Dừng. */
function sseTreo(text: string): Response {
  let daPhat = false
  const body = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      if (!daPhat) {
        daPhat = true
        ctrl.enqueue(new TextEncoder().encode(text))
        return
      }
      return new Promise<void>(() => {}) // không bao giờ resolve
    },
  })
  return new Response(body, { status: 200 })
}

afterEach(() => {
  vi.restoreAllMocks()
  datApiKey('nk:leo:abc') // khôi phục mặc định cho ca sau
})

describe('goiAiStream', () => {
  it('ráp token theo thứ tự và resolve markdown trọn khi gặp event xong', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse(
      'event: token\ndata: {"text":"# Tiêu "}\n\n' +
      'event: token\ndata: {"text":"đề"}\n\n' +
      'event: xong\ndata: {"inputTokens":1,"outputTokens":2}\n\n',
    )))
    const tokens: string[] = []
    const ketQua = await goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, (t) => tokens.push(t))
    expect(ketQua).toBe('# Tiêu đề')
    expect(tokens).toEqual(['# Tiêu ', 'đề'])
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer nk:leo:abc')
  })

  it('event loi giữa stream → reject LoiAi mang thongBao của server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse(
      'event: token\ndata: {"text":"dở "}\n\n' +
      'event: loi\ndata: {"thongBao":"Gọi AI thất bại — thử lại."}\n\n',
    )))
    await expect(goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})).rejects.toMatchObject({
      thongBao: 'Gọi AI thất bại — thử lại.',
    })
  })

  it('429 tran_ai_ngay → copy nêu trần làm mới 07:00 sáng', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: 'tran_ai_ngay', daDung: 9, tran: 9 }), { status: 429 })))
    await expect(goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})).rejects.toSatisfy(
      (e: unknown) => e instanceof LoiAi && e.thongBao.includes('07:00') && e.ma === 'tran_ai_ngay',
    )
  })

  it('mã lỗi trùng tên thuộc tính của Object (constructor) → câu chung, không lộ Function', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: 'constructor' }), { status: 400 })))
    await expect(goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})).rejects.toMatchObject({
      thongBao: 'Gọi AI thất bại (HTTP 400).', ma: 'constructor',
    })
  })

  it('mã lỗi lạ → câu chung kèm HTTP, nhưng mã vẫn còn ở LoiAi.ma', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: 'ma_moi' }), { status: 400 })))
    await expect(goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})).rejects.toMatchObject({ ma: 'ma_moi' })
  })

  it('503 ai_chua_cau_hinh → copy nêu AI chưa cấu hình', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: 'ai_chua_cau_hinh' }), { status: 503 })))
    await expect(goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})).rejects.toSatisfy(
      (e: unknown) => e instanceof LoiAi && e.thongBao.includes('chưa được cấu hình'),
    )
  })

  it('401 → reject LoiAi "khoá API không còn hợp lệ"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: 'khong_ro' }), { status: 401 })))
    await expect(goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})).rejects.toSatisfy(
      (e: unknown) => e instanceof LoiAi && e.thongBao === 'Khoá API không còn hợp lệ — hãy tạo khoá mới ở mục Đồng bộ.',
    )
  })

  it('chưa kết nối đồng bộ (apiKey null) → reject LoiAi trước khi gọi fetch', async () => {
    datApiKey(null)
    const fetchGia = vi.fn()
    vi.stubGlobal('fetch', fetchGia)
    await expect(goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})).rejects.toSatisfy(
      (e: unknown) => e instanceof LoiAi && e.thongBao.includes('Chưa kết nối đồng bộ'),
    )
    expect(fetchGia).not.toHaveBeenCalled()
  })

  it('abort giữa stream → reject LoiAi "Đã dừng lượt AI." thay vì lỗi abort thô', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sseTreo('event: token\ndata: {"text":"dở "}\n\n')))
    const dieuKhien = new AbortController()
    const promise = goiAiStream(
      { cheDo: 'sinh', yeuCau: 'x' },
      () => { dieuKhien.abort() }, // dừng ngay sau khi nhận token đầu
      dieuKhien.signal,
    )
    await expect(promise).rejects.toSatisfy(
      (e: unknown) => e instanceof LoiAi && e.thongBao === 'Đã dừng lượt AI.',
    )
    // Người dùng chủ động dừng phải là LoiAiDaDung, không phải
    // LoiAi trơn — caller phân biệt bằng `instanceof` để chọn tone toast.
    await expect(promise).rejects.toBeInstanceOf(LoiAiDaDung)
  })

  it('abort TRƯỚC khi fetch resolve → reject LoiAiDaDung "Đã dừng lượt AI."', async () => {
    // `fetch` không bao giờ tự resolve/reject — chỉ phản ứng khi `signal` bắn
    // 'abort', đúng như fetch thật làm khi controller.abort() được gọi giữa
    // lúc đang chờ máy chủ trả header đầu tiên (goiAiStream.ts:44-56).
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => { reject(new DOMException('x', 'AbortError')) })
    })))
    const dieuKhien = new AbortController()
    const promise = goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {}, dieuKhien.signal)
    dieuKhien.abort()
    await expect(promise).rejects.toBeInstanceOf(LoiAiDaDung)
    await expect(promise).rejects.toMatchObject({ thongBao: 'Đã dừng lượt AI.' })
  })

  // Hợp đồng của file này là "mọi đường hỏng đều reject LoiAi" (xem comment
  // trong nhánh catch của goiAiStream.ts). Ba ca dưới là những lối thoát còn
  // để lọt lỗi THÔ ra UI — người dùng thấy chuỗi tiếng Anh của trình duyệt
  // ("Unexpected token", "Failed to fetch") thay vì copy tiếng Việt.
  // Hai ca dưới còn phải loại trừ `LoiAiDaDung`: nó KẾ THỪA `LoiAi` nên
  // `instanceof LoiAi` một mình đúng với cả hai lớp — nới điều kiện phát hiện
  // abort ở `goiAiStream.ts` (vd bắt luôn mọi lỗi trong catch) sẽ biến lỗi
  // mạng/JSON hỏng thành "người dùng dừng" → toast 'info' hiền lành nuốt mất
  // lỗi thật, mà assertion cũ vẫn xanh.
  it('data: JSON hỏng → reject LoiAi (KHÔNG phải LoiAiDaDung), không phải SyntaxError thô', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse('event: token\ndata: {khong-phai-json\n\n')))
    const promise = goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})
    await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof LoiAi)
    await expect(promise).rejects.not.toBeInstanceOf(LoiAiDaDung)
  })

  it('fetch tự ném (mất mạng/DNS) → reject LoiAi (KHÔNG phải LoiAiDaDung), không phải TypeError thô', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const promise = goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})
    await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof LoiAi)
    await expect(promise).rejects.not.toBeInstanceOf(LoiAiDaDung)
  })

  // "signal đã aborted" KHÔNG đủ để kết luận "người dùng dừng" —
  // signal có thể được compose thêm timeout hay dùng chung nhiều lý do. Chỉ
  // bản thân lỗi mang tên AbortError mới là dừng; lỗi mạng/JSON hỏng xảy ra
  // trong lúc signal đã aborted vẫn phải là LoiAi thường (toast lỗi), không
  // phải LoiAiDaDung (toast 'tin' hiền lành nuốt mất lỗi thật).
  it('fetch ném TypeError khi signal ĐÃ aborted → LoiAi mạng, KHÔNG phải LoiAiDaDung', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const dieuKhien = new AbortController()
    dieuKhien.abort()
    const promise = goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {}, dieuKhien.signal)
    await expect(promise).rejects.not.toBeInstanceOf(LoiAiDaDung)
    await expect(promise).rejects.toMatchObject({ thongBao: expect.stringContaining('kiểm tra kết nối mạng') })
  })

  it('JSON hỏng ở block kế tiếp ngay sau khi abort trong onToken → LoiAi "không đọc được", KHÔNG phải LoiAiDaDung', async () => {
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    // Hai block trong CÙNG một chunk: token đầu gọi abort, block thứ hai hỏng
    // JSON và ném TRƯỚC khi vòng lặp quay lại `Promise.race` với `choAbort`.
    vi.stubGlobal('fetch', vi.fn(async () => sseTreo(
      'event: token\ndata: {"text":"a"}\n\n' +
      'event: token\ndata: {khong-phai-json\n\n',
    )))
    const dieuKhien = new AbortController()
    const promise = goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => { dieuKhien.abort() }, dieuKhien.signal)
    await expect(promise).rejects.not.toBeInstanceOf(LoiAiDaDung)
    await expect(promise).rejects.toMatchObject({ thongBao: 'Phản hồi AI không đọc được — thử lại.' })
    expect(loi).toHaveBeenCalledTimes(1)
  })

  it('reader.read() ném Error tên AbortError (không phải DOMException) → vẫn là LoiAiDaDung', async () => {
    // fetch thật ở vài runtime (undici, polyfill) reject bằng Error thường
    // mang `name === 'AbortError'` chứ không phải DOMException.
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => { reject(Object.assign(new Error('aborted'), { name: 'AbortError' })) })
    })))
    const dieuKhien = new AbortController()
    const promise = goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {}, dieuKhien.signal)
    dieuKhien.abort()
    await expect(promise).rejects.toBeInstanceOf(LoiAiDaDung)
  })

  it('stream đóng mà không có event xong/loi → reject LoiAi "đứt giữa chừng"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse('event: token\ndata: {"text":"dở dang"}\n\n')))
    await expect(goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})).rejects.toSatisfy(
      (e: unknown) => e instanceof LoiAi && e.thongBao.includes('đứt giữa chừng'),
    )
  })
})
