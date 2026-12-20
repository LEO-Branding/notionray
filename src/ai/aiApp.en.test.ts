import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { dungNgonNgu } from '../test/ngonNgu'
import { goiAiStream } from './goiAiStream'
import { moTaLyDo } from './guiTaskNen'
import { COPY_LOI_TASK, thongDiepLoiTask } from './taskApi'
import { chuHienThiLoiTask } from './taskTrang'

vi.mock('../sync/syncStore', () => ({
  readSyncSettings: () => ({ apiKey: 'nk:leo:abc', apiKeyId: 'id', deviceId: 'd', deviceLabel: null }),
}))

function sse(text: string): Response {
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) { ctrl.enqueue(new TextEncoder().encode(text)); ctrl.close() },
  })
  return new Response(body, { status: 200 })
}

async function loiCuaSse(payload: object): Promise<string> {
  vi.stubGlobal('fetch', vi.fn(async () => sse(`event: loi\ndata: ${JSON.stringify(payload)}\n\n`)))
  try {
    await goiAiStream({ cheDo: 'sinh', yeuCau: 'x' }, () => {})
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('goiAiStream phải ném')
}

afterEach(() => {
  vi.unstubAllGlobals()
  return dungNgonNgu('vi')
})

describe('AI phía app ở en', () => {
  beforeEach(() => dungNgonNgu('en'))

  it('mã lỗi task dịch theo ngôn ngữ UI', () => {
    expect(COPY_LOI_TASK.het_luot_ngay).toBe("You have used up today's dubbing quota — try again in 24 hours.")
    expect(COPY_LOI_TASK.forbidden).toBe('This feature is for administrators only.')
    expect(thongDiepLoiTask('het_luot_ngay')).toBe(COPY_LOI_TASK.het_luot_ngay)
    for (const ma of Object.keys(COPY_LOI_TASK)) khangDinhKhongConViet(COPY_LOI_TASK[ma])
  })

  it('chuHienThiLoiTask: chữ lưu → câu en, chữ lạ đi thẳng, null → unknown', () => {
    const chuaCo = chuHienThiLoiTask('Chưa có worker nhận việc')
    expect(chuaCo).toBe('No worker has picked this up yet')
    expect(chuHienThiLoiTask('Flywheel không phản hồi')).toBe(chuHienThiLoiTask('Worker không phản hồi'))
    expect(chuHienThiLoiTask('Worker không phản hồi')).toBe('The worker is not responding')
    expect(chuHienThiLoiTask('boom')).toBe('boom')
    expect(chuHienThiLoiTask(null)).toBe('unknown')
    khangDinhKhongConViet(chuaCo)
  })

  it('moTaLyDo chứa mã HTTP và không còn chữ Việt', () => {
    const http = moTaLyDo({ viSao: 'http', maHttp: 502 })
    expect(http).toContain('502')
    for (const viSao of ['tat_dong_bo', 'key_het_han', 'trang_thai_hong', 'mang'] as const)
      khangDinhKhongConViet(moTaLyDo({ viSao }))
    khangDinhKhongConViet(http)
  })

  it('SSE loi có ma → câu en; chỉ có thongBao → thongBao; không có gì → goiLoi', async () => {
    const quaTai = await loiCuaSse({ ma: 'llm_qua_tai', thongBao: 'X' })
    expect(quaTai).toBe('The AI provider is overloaded — try again in a few minutes.')
    khangDinhKhongConViet(quaTai)
    expect(await loiCuaSse({ thongBao: 'X' })).toBe('X')
    expect(await loiCuaSse({ ma: 'ma_la', thongBao: 'X' })).toBe('X')
    const trong = await loiCuaSse({})
    expect(trong).toBe('The AI request failed — try again.')
    khangDinhKhongConViet(trong)
  })
})

describe('AI phía app ở vi', () => {
  it('moTaLyDo giữ byte cũ', async () => {
    await dungNgonNgu('vi')
    expect(moTaLyDo({ viSao: 'tat_dong_bo' })).toBe('đã tắt đồng bộ')
    expect(moTaLyDo({ viSao: 'http', maHttp: 500 })).toBe('server trả HTTP 500')
    expect(await loiCuaSse({ ma: 'llm_qua_tai', thongBao: 'X' })).toBe('Nhà cung cấp AI đang quá tải — thử lại sau ít phút.')
  })
})
