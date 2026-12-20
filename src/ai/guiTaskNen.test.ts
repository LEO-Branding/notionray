// src/ai/guiTaskNen.test.ts
import { describe, expect, it, vi } from 'vitest'
import { guiTaskNen, type KetQuaTask } from './guiTaskNen'

function deps(overrides: Partial<Parameters<typeof guiTaskNen>[2]> = {}) {
  return {
    guiTaskAi: vi.fn(async () => 't1'),
    theoDoiTaskAi: vi.fn(() => vi.fn()),
    onThongBao: vi.fn(),
    daThao: vi.fn(() => false),
    ...overrides,
  }
}

describe('guiTaskNen', () => {
  it('gửi thành công + còn sống → toast "đã gửi" rồi bắt đầu theo dõi, trả hàm huỷ', async () => {
    const huy = vi.fn()
    const d = deps({ theoDoiTaskAi: vi.fn(() => huy) })

    const ketQua = await guiTaskNen('page-1', 'viết bài về X', d)

    expect(d.guiTaskAi).toHaveBeenCalledWith('page-1', 'viết bài về X')
    expect(d.onThongBao).toHaveBeenCalledWith(
      'Đã gửi cho Agent — bài viết sẽ thay nội dung trang, bản cũ giữ ở trang con "Bản trước".',
      'ok',
    )
    expect(d.theoDoiTaskAi).toHaveBeenCalledWith('t1', expect.any(Function))
    expect(ketQua).toBe(huy)
  })

  // Race chính: component gọi `guiTaskNen` (Editor.tsx)
  // unmount NGAY TRONG LÚC `guiTaskAi` còn đang bay (đổi trang khi vừa bấm
  // Gửi) — `daThao()` chuyển true SAU khi lời gọi `guiTaskAi` đã bắt đầu.
  // Không guard: promise resolve muộn sẽ toast sai ngữ cảnh + bắt đầu poll
  // mà không ai còn cầm handle để huỷ (rò `setInterval` vĩnh viễn).
  it('unmount TRONG LÚC guiTaskAi còn đang bay → không toast, không theo dõi, trả null', async () => {
    let daUnmount = false
    const d = deps({
      guiTaskAi: vi.fn(async () => {
        daUnmount = true // mô phỏng: unmount xảy ra đúng lúc đang chờ guiTaskAi
        return 't1'
      }),
      daThao: vi.fn(() => daUnmount),
    })

    const ketQua = await guiTaskNen('page-1', 'x', d)

    expect(d.onThongBao).not.toHaveBeenCalled()
    expect(d.theoDoiTaskAi).not.toHaveBeenCalled()
    expect(ketQua).toBeNull()
  })

  it('guiTaskAi ném lỗi + còn sống → toast lỗi với message, trả null', async () => {
    const d = deps({ guiTaskAi: vi.fn(async () => { throw new Error('mạng hỏng') }) })

    const ketQua = await guiTaskNen('page-1', 'x', d)

    expect(d.onThongBao).toHaveBeenCalledWith('mạng hỏng', 'loi')
    expect(d.theoDoiTaskAi).not.toHaveBeenCalled()
    expect(ketQua).toBeNull()
  })

  it('guiTaskAi ném lỗi KHÔNG PHẢI Error + còn sống → toast copy mặc định', async () => {
    const d = deps({ guiTaskAi: vi.fn(async () => { throw 'chuỗi lỗi thô' }) })

    await guiTaskNen('page-1', 'x', d)

    expect(d.onThongBao).toHaveBeenCalledWith('Gửi task AI thất bại — thử lại.', 'loi')
  })

  it('guiTaskAi ném lỗi NHƯNG đã unmount → không toast, trả null', async () => {
    const d = deps({
      guiTaskAi: vi.fn(async () => { throw new Error('mạng hỏng') }),
      daThao: vi.fn(() => true),
    })

    const ketQua = await guiTaskNen('page-1', 'x', d)

    expect(d.onThongBao).not.toHaveBeenCalled()
    expect(ketQua).toBeNull()
  })

  it('callback onKetThuc: xong → toast "đã viết xong"', async () => {
    let ketThuc: ((kq: KetQuaTask) => void) | undefined
    const d = deps({
      theoDoiTaskAi: vi.fn((_id, onKetThuc) => {
        ketThuc = onKetThuc
        return vi.fn()
      }),
    })

    await guiTaskNen('page-1', 'x', d)
    ketThuc?.({ loai: 'xong' })

    expect(d.onThongBao).toHaveBeenCalledWith('Agent đã viết xong — bài đã vào trang, bản cũ (nếu có) ở trang con "Bản trước".', 'ok')
  })

  it('callback onKetThuc: loi → toast kèm nội dung lỗi', async () => {
    let ketThuc: ((kq: KetQuaTask) => void) | undefined
    const d = deps({
      theoDoiTaskAi: vi.fn((_id, onKetThuc) => {
        ketThuc = onKetThuc
        return vi.fn()
      }),
    })

    await guiTaskNen('page-1', 'x', d)
    ketThuc?.({ loai: 'loi', thongBao: 'quá tải' })
    expect(d.onThongBao).toHaveBeenCalledWith('Agent báo lỗi: quá tải', 'loi')
  })

  // "Bỏ theo dõi" không được đi chung nhánh với "task lỗi", nên toast đọc
  // thành *"Agent báo lỗi: không theo dõi được task nữa…"* — nghịch nghĩa,
  // vì worker không báo gì cả: chính client mới là bên mất dấu (khoá bị thu
  // hồi, mạng hỏng kéo dài). Hai chuyện khác nhau về nguyên nhân LẪN việc
  // người dùng nên làm tiếp, nên phải là hai nhánh.
  it('callback onKetThuc: boTheoDoi → KHÔNG đổ lỗi cho Agent', async () => {
    let ketThuc: ((kq: KetQuaTask) => void) | undefined
    const d = deps({
      theoDoiTaskAi: vi.fn((_id, onKetThuc) => {
        ketThuc = onKetThuc
        return vi.fn()
      }),
    })

    await guiTaskNen('page-1', 'x', d)
    ketThuc?.({ loai: 'boTheoDoi', viSao: 'tat_dong_bo' })

    expect(d.onThongBao).not.toHaveBeenCalledWith(expect.stringContaining('báo lỗi'), 'loi')
    expect(d.onThongBao).toHaveBeenCalledWith(expect.stringContaining('đã tắt đồng bộ'), 'loi')
    // Task vẫn có thể đang chạy tốt ở server — nói rõ để người dùng không
    // tưởng bài đã mất và gửi lại lần nữa.
    expect(d.onThongBao).toHaveBeenCalledWith(expect.stringContaining('vẫn có thể tự về trang'), 'loi')
  })

  // Race PHỤ (window hẹp hơn, không phải trọng tâm review nhưng cùng cơ chế
  // guard): interval đã bị `clearInterval` ở cleanup, nhưng một lượt fetch
  // TRONG LÚC đó vẫn có thể đang bay và gọi `onKetThuc` sau khi component đã
  // unmount — `daThao()` lúc callback chạy phải chặn được toast.
  it('callback onKetThuc chạy SAU KHI đã unmount → không toast', async () => {
    let ketThuc: ((kq: KetQuaTask) => void) | undefined
    let daUnmount = false
    const d = deps({
      theoDoiTaskAi: vi.fn((_id, onKetThuc) => {
        ketThuc = onKetThuc
        return vi.fn()
      }),
      daThao: vi.fn(() => daUnmount),
    })

    await guiTaskNen('page-1', 'x', d)
    // Bỏ lượt gọi "đã gửi" hợp lệ trước đó, chỉ xét callback. Cast vì `d`
    // (kiểu `GuiTaskNenDeps`, do `overrides: Partial<GuiTaskNenDeps>` mở rộng
    // kiểu field khi spread) không còn giữ kiểu `Mock` cụ thể ở đây.
    ;(d.onThongBao as ReturnType<typeof vi.fn>).mockClear()
    daUnmount = true
    ketThuc?.({ loai: 'xong' })

    expect(d.onThongBao).not.toHaveBeenCalled()
  })
})
