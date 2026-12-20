import { describe, expect, it, vi } from 'vitest'
import { dienSeo, lenDanY, type LenhBaiVietDeps } from './lenhBaiViet'
import { LoiAiDaDung } from './goiAiStream'

function deps(them: Partial<LenhBaiVietDeps> = {}) {
  const thongBao: Array<[string, string]> = []
  const chen = vi.fn(async () => 'ok' as const)
  const d: LenhBaiVietDeps = {
    goiAi: vi.fn(async () => '## Mở bài\n- ý'),
    api: { docMarkdown: () => '## Ý tưởng\nviết về X', chenDanY: chen, docBlocks: () => [], thayToanBo: vi.fn(), pageId: 'p1', conSong: () => true },
    tieuDe: 'Bài X',
    onThongBao: (m, t) => { thongBao.push([m, t]) },
    ...them,
  }
  return { d, thongBao, chen }
}

describe('lenDanY', () => {
  it('gửi cheDo dan_y với noiDung toàn trang + tieuDe, rồi chèn kết quả, báo ok', async () => {
    const { d, thongBao, chen } = deps()
    await lenDanY(d)
    expect(d.goiAi).toHaveBeenCalledWith(
      { cheDo: 'dan_y', yeuCau: '', noiDung: '## Ý tưởng\nviết về X', tieuDe: 'Bài X' },
      expect.any(Function), undefined,
    )
    expect(chen).toHaveBeenCalledWith('## Mở bài\n- ý')
    expect(thongBao).toEqual([['Đã chèn dàn ý vào trang.', 'ok']])
  })
  it('trang trống → báo lỗi, KHÔNG gọi AI', async () => {
    const { d, thongBao } = deps({ api: {
      docMarkdown: () => '  \n', chenDanY: vi.fn(async () => 'ok' as const),
      docBlocks: () => [], thayToanBo: vi.fn(), pageId: 'p1', conSong: () => true,
    } })
    await lenDanY(d)
    expect(d.goiAi).not.toHaveBeenCalled()
    expect(thongBao[0][1]).toBe('loi')
  })
  it('noiDung dài bị cắt 24.000 GIỮ ĐẦU', async () => {
    const { d } = deps({ api: {
      docMarkdown: () => 'A'.repeat(24_000) + 'CUỐI', chenDanY: vi.fn(async () => 'ok' as const),
      docBlocks: () => [], thayToanBo: vi.fn(), pageId: 'p1', conSong: () => true,
    } })
    await lenDanY(d)
    const body = (d.goiAi as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(body.noiDung).toHaveLength(24_000)
    expect(body.noiDung.endsWith('A')).toBe(true)
  })
  // Cùng lý do ca `ghiSeo ném` ở describe dưới: hai lời gọi vào editor
  // (`docMarkdown` của exporter BlockNote, `chenDanY` chạy trên markdown THÔ
  // của model) đều có thể ném, và cả hai đều nằm ngoài lưới bắt lỗi của `goi`.
  it('docMarkdown ném → báo lỗi, LUÔN resolve, KHÔNG gọi AI', async () => {
    const goiAi = vi.fn(async () => '## A')
    const { d, thongBao } = deps({
      goiAi,
      api: {
        docMarkdown: () => { throw new Error('Thiếu dictionary cho block lạ') }, chenDanY: vi.fn(async () => 'ok' as const),
        docBlocks: () => [], thayToanBo: vi.fn(), pageId: 'p1', conSong: () => true,
      },
    })
    await expect(lenDanY(d)).resolves.toBeUndefined()
    expect(goiAi).not.toHaveBeenCalled()
    expect(thongBao).toEqual([['Thiếu dictionary cho block lạ', 'loi']])
  })
  it('chenDanY ném → báo lỗi, LUÔN resolve', async () => {
    const { d, thongBao } = deps({
      api: {
        docMarkdown: () => '## Ý tưởng\nviết về X', chenDanY: vi.fn(async () => { throw new Error('parser sập') }),
        docBlocks: () => [], thayToanBo: vi.fn(), pageId: 'p1', conSong: () => true,
      },
    })
    await expect(lenDanY(d)).resolves.toBeUndefined()
    expect(thongBao).toEqual([['parser sập', 'loi']])
  })
  it('AI ném → báo message của lỗi, tone loi, không chèn; AI trả rỗng → báo lỗi', async () => {
    const { d, thongBao, chen } = deps({ goiAi: vi.fn(async () => { throw new Error('Đã dừng lượt AI.') }) })
    await lenDanY(d)
    expect(chen).not.toHaveBeenCalled()
    expect(thongBao).toEqual([['Đã dừng lượt AI.', 'loi']])
    const r = deps({ goiAi: vi.fn(async () => '   ') })
    await lenDanY(r.d)
    expect(r.chen).not.toHaveBeenCalled()
    expect(r.thongBao[0][1]).toBe('loi')
  })
  // Bấm Dừng đúng lúc token cuối vừa về → `goiAi` resolve BÌNH
  // THƯỜNG (không reject LoiAiDaDung) trong khi signal đã aborted. Không được
  // chèn, không toast 'ok' — người dùng vừa bảo dừng thì phải thấy "Đã dừng".
  it('signal aborted ngay sau token cuối (goiAi vẫn resolve) → KHÔNG chèn, KHÔNG toast ok, báo "tin"', async () => {
    const ac = new AbortController()
    const goiAi = vi.fn(async (_b: unknown, onToken: (t: string) => void) => {
      onToken('## A')
      ac.abort()
      return '## A'
    })
    const { d, thongBao, chen } = deps({ goiAi, signal: ac.signal })
    await lenDanY(d)
    expect(chen).not.toHaveBeenCalled()
    expect(thongBao).toEqual([['Đã dừng lượt AI.', 'tin']])
    const ghiSeo = vi.fn()
    const s = deps({ goiAi: vi.fn(async () => { ac.abort(); return '{"title":"T"}' }), signal: ac.signal })
    await dienSeo({ ...s.d, ghiSeo })
    expect(ghiSeo).not.toHaveBeenCalled()
    expect(s.thongBao).toEqual([['Đã dừng lượt AI.', 'tin']])
  })
  it('người dùng dừng (LoiAiDaDung) → báo tone "tin", không phải "loi"; lỗi thường vẫn "loi"', async () => {
    const { d, thongBao, chen } = deps({ goiAi: vi.fn(async () => { throw new LoiAiDaDung() }) })
    await lenDanY(d)
    expect(chen).not.toHaveBeenCalled()
    expect(thongBao).toEqual([['Đã dừng lượt AI.', 'tin']])
    const s = deps({ goiAi: vi.fn(async () => { throw new LoiAiDaDung() }) })
    await dienSeo({ ...s.d, ghiSeo: vi.fn() })
    expect(s.thongBao).toEqual([['Đã dừng lượt AI.', 'tin']])
  })
})

describe('dienSeo', () => {
  it('gửi cheDo seo, parse JSON, ghi qua ghiSeo, báo ok', async () => {
    const ghiSeo = vi.fn()
    const { d, thongBao } = deps({ goiAi: vi.fn(async () => '```json\n{"title":"T","tags":["a"]}\n```') })
    await dienSeo({ ...d, ghiSeo })
    expect((d.goiAi as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({ cheDo: 'seo', noiDung: '## Ý tưởng\nviết về X' })
    expect(ghiSeo).toHaveBeenCalledWith({ title: 'T', tags: ['a'] })
    expect(thongBao).toEqual([['Đã điền SEO từ AI — kiểm lại trong panel SEO.', 'ok']])
  })
  // Hợp đồng ở đầu file: "LUÔN resolve — mọi lỗi được bắt và báo qua
  // `onThongBao`". `MenuAiBaiViet` tin đúng lời đó (chỉ có try/finally, không
  // catch) và điểm gọi là `void chay(...)`, nên một lỗi thoát ra khỏi đây là
  // unhandled rejection: nút quay bận rồi về idle, không toast, không dấu vết.
  it('ghiSeo ném → báo lỗi, LUÔN resolve (không unhandled rejection)', async () => {
    const { d, thongBao } = deps({ goiAi: vi.fn(async () => '{"title":"T"}') })
    const ghiSeo = vi.fn(() => { throw new Error('Y.Doc từ chối ghi') })
    await expect(dienSeo({ ...d, ghiSeo })).resolves.toBeUndefined()
    expect(thongBao).toEqual([['Y.Doc từ chối ghi', 'loi']])
  })
  it('kết quả không parse được → báo lỗi, KHÔNG ghi', async () => {
    const ghiSeo = vi.fn()
    const { d, thongBao } = deps({ goiAi: vi.fn(async () => 'xin lỗi') })
    await dienSeo({ ...d, ghiSeo })
    expect(ghiSeo).not.toHaveBeenCalled()
    expect(thongBao).toEqual([['AI trả về không đúng định dạng — không ghi gì vào SEO.', 'loi']])
  })
})
