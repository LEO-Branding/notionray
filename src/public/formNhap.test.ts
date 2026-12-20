import { describe, expect, it, vi } from 'vitest'
import { NHAP_RONG, docNhap, ghiNhap, khoaNhap, nopForm, xoaNhap } from './formNhap'

function storageGia(): Storage {
  const m = new Map<string, string>()
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v) }, removeItem: (k) => { m.delete(k) },
    clear: () => m.clear(), key: () => null, get length() { return m.size },
  }
}

describe('nháp form', () => {
  it('khoá theo slug; đọc rỗng khi chưa có; ghi rồi đọc lại; xoá', () => {
    const s = storageGia()
    expect(khoaNhap('abc')).toBe('notion-test:form-nhap:abc')
    expect(docNhap('abc', s)).toEqual(NHAP_RONG)
    ghiNhap('abc', { ten: 'An', email: '', traLoi: { q1: ['o1'] } }, s)
    expect(docNhap('abc', s)).toEqual({ ten: 'An', email: '', traLoi: { q1: ['o1'] } })
    xoaNhap('abc', s)
    expect(docNhap('abc', s)).toEqual(NHAP_RONG)
  })
  it('nháp hỏng (JSON rác / sai hình) → rỗng, không ném', () => {
    const s = storageGia()
    s.setItem(khoaNhap('x'), '{rác')
    expect(docNhap('x', s)).toEqual(NHAP_RONG)
    s.setItem(khoaNhap('x'), JSON.stringify({ ten: 5, traLoi: [1] }))
    expect(docNhap('x', s)).toEqual(NHAP_RONG)
  })
  it('storage ném (Safari private) → đọc rỗng, ghi/xoá không ném', () => {
    const s = { ...storageGia(), getItem: () => { throw new Error('bị chặn') }, setItem: () => { throw new Error('bị chặn') } } as Storage
    expect(docNhap('x', s)).toEqual(NHAP_RONG)
    expect(() => ghiNhap('x', NHAP_RONG, s)).not.toThrow()
  })
  // UI hứa "câu trả lời vẫn được giữ trên máy này" — lời hứa đó chỉ
  // đúng khi setItem thật sự thành công; storage bị chặn/đầy quota phải báo về.
  it('ghiNhap trả true khi ghi được, false khi storage ném (quota / private mode)', () => {
    expect(ghiNhap('x', NHAP_RONG, storageGia())).toBe(true)
    const biChan = { ...storageGia(), setItem: () => { throw new Error('QuotaExceededError') } } as Storage
    expect(ghiNhap('x', NHAP_RONG, biChan)).toBe(false)
  })
})

describe('nopForm', () => {
  const nhap = { ten: ' An ', email: 'an@x.vn', traLoi: { q1: ['o1'] } }
  const res = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as Response
  it('gửi POST JSON đúng đường, trim tên; 201 → xong', async () => {
    const f = vi.fn().mockResolvedValue(res(201, { id: 'r1' }))
    expect(await nopForm('s l', nhap, f)).toEqual({ kind: 'xong', id: 'r1' })
    expect(f.mock.calls[0][0]).toBe('/api/public/form/s%20l/nop')
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ ten: 'An', email: 'an@x.vn', traLoi: { q1: ['o1'] } })
  })
  it('409 → da-dong; 404 → khong-ton-tai; 400 cau-hoi-la/tra-loi-sai/thieu-bat-buoc → loi-cau kèm blockId; 400 thieu-danh-tinh; 413 → qua-lon; 429 qua-tran/qua-tai tách; 5xx/mạng → loi', async () => {
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(409, { error: 'da-dong' })))).toEqual({ kind: 'da-dong' })
    // Link bị thu hồi hoặc chủ đã chuyển về chế độ Trang giữa lúc khách điền.
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(404, { error: 'not-found' })))).toEqual({ kind: 'khong-ton-tai' })
    // 404 `chua-dong-bo` = doc chưa tới server (chủ vừa phát hành, đang đồng bộ) —
    // tạm thời, KHÔNG khoá form vĩnh viễn như link đã mất: khách cần nút Gửi để
    // thử lại. Body không đọc được vẫn là "mất" (server cũ / proxy).
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(404, { error: 'chua-dong-bo' })))).toEqual({ kind: 'loi' })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => { throw new Error('html') } } as unknown as Response))).toEqual({ kind: 'khong-ton-tai' })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(400, { error: 'tra-loi-sai', blockId: 'q1' })))).toEqual({ kind: 'loi-cau', blockId: 'q1', ma: 'tra-loi-sai' })
    // Câu bắt buộc đầu tiên chưa trả lời — server kiểm SAU khi kiểm mọi câu đã gửi.
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(400, { error: 'thieu-bat-buoc', blockId: 'q1' })))).toEqual({ kind: 'loi-cau', blockId: 'q1', ma: 'thieu-bat-buoc', blockIds: ['q1'] })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(400, { error: 'thieu-danh-tinh' })))).toEqual({ kind: 'thieu-danh-tinh' })
    // Ba lỗi khác hẳn nhau về việc khách nên làm gì: 413 → rút ngắn câu trả
    // lời; 429 `qua-tran` → form ĐẦY vĩnh viễn, thử lại vô ích (hiện message
    // server); 429 `qua-tai` → rate-limit, thử lại sau. Gộp là bảo khách "thử
    // lại sau ít phút" với một form không bao giờ nhận nữa.
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(413, { error: 'qua-lon' })))).toEqual({ kind: 'qua-lon' })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(429, { error: 'qua-tran', message: 'Form này đã nhận đủ 1000 phản hồi.' })))).toEqual({ kind: 'qua-tran', message: 'Form này đã nhận đủ 1000 phản hồi.' })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(429, { error: 'qua-tran' })))).toEqual({ kind: 'qua-tran', message: null })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(429, { error: 'qua-tai' })))).toEqual({ kind: 'qua-tai' })
    // `tra-loi-sai-dang` (traLoi không phải object) không xảy ra qua UI — rơi về lỗi chung có chủ đích.
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(400, { error: 'tra-loi-sai-dang' })))).toEqual({ kind: 'loi' })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(503, { error: 'unavailable' })))).toEqual({ kind: 'loi' })
    expect(await nopForm('s', nhap, vi.fn().mockRejectedValue(new Error('mạng')))).toEqual({ kind: 'loi' })
  })
  // Body `thieu-bat-buoc` mang thêm `blockIds` (MỌI câu thiếu,
  // thứ tự tài liệu; `blockId` = phần tử đầu). Client dùng đủ danh sách khi có,
  // rơi về `[blockId]` với server cũ; phần tử không phải chuỗi bị bỏ.
  it('400 thieu-bat-buoc có blockIds → giữ đủ danh sách; thiếu → [blockId]; blockId null → []', async () => {
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(400, { error: 'thieu-bat-buoc', blockId: 'q1', blockIds: ['q1', 'q3', 7, 'q2'] }))))
      .toEqual({ kind: 'loi-cau', blockId: 'q1', ma: 'thieu-bat-buoc', blockIds: ['q1', 'q3', 'q2'] })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(400, { error: 'thieu-bat-buoc' }))))
      .toEqual({ kind: 'loi-cau', blockId: null, ma: 'thieu-bat-buoc', blockIds: [] })
    // Mã khác vẫn một block — `blockIds` không có mặt.
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(400, { error: 'tra-loi-sai', blockId: 'q1', blockIds: ['q1', 'q2'] }))))
      .toEqual({ kind: 'loi-cau', blockId: 'q1', ma: 'tra-loi-sai' })
  })
  // Form đích danh — khoá hết hạn giữa chừng (401) hay chủ vừa
  // gỡ email khỏi danh sách mời (403) không phải "thử lại": khách phải đăng
  // nhập lại / biết mình không được mời. Gộp về `loi` là bảo "thử lại" vô ích.
  it('401 → can-dang-nhap; 403 → khong-duoc-moi (không rơi về loi chung)', async () => {
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(401, { error: 'can-dang-nhap' })))).toEqual({ kind: 'can-dang-nhap' })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(401, { error: 'unauthorized' })))).toEqual({ kind: 'can-dang-nhap' })
    expect(await nopForm('s', nhap, vi.fn().mockResolvedValue(res(403, { error: 'khong-duoc-moi', email: 'a@x.vn' })))).toEqual({ kind: 'khong-duoc-moi' })
  })
})
