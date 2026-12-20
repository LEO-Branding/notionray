import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useContext, useEffect } from 'react'
import { CheDoDienContext } from '../blocknote/blocks/form/cheDoDien'
import FormDien from './FormDien'
import { khoaNhap } from './formNhap'

/** Thay Editor: một ô ghi thẳng vào context, đủ để kiểm luồng nháp → nộp. */
function EditorGia() {
  const dien = useContext(CheDoDienContext)
  if (dien === null) return <div data-testid="khong-context" />
  return (
    <input
      data-testid="o-gia"
      data-loi={dien.loiBlockId ?? ''}
      data-loi-tat-ca={(dien.loiBlockIds ?? []).join(',')}
      value={dien.traLoi.q1?.[0] ?? ''}
      onChange={(e) => dien.dat('q1', e.currentTarget.value === '' ? [] : [e.currentTarget.value])}
    />
  )
}
const dung = (over: Partial<{ yeuCauDanhTinh: boolean; dongNhan: boolean; daNop: boolean; nguoiNop: { email: string } | null }> = {}) =>
  render(
    <FormDien slug="s" yeuCauDanhTinh={false} dongNhan={false} daNop={false} nguoiNop={null} {...over}>
      <EditorGia />
    </FormDien>,
  )
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  for (const el of document.querySelectorAll('[data-id="q1"]')) el.remove()
})

describe('FormDien', () => {
  it('cấp context cho editor; nháp ghi localStorage và sống qua remount', async () => {
    const { unmount } = dung()
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    await waitFor(() => expect(JSON.parse(localStorage.getItem(khoaNhap('s')) ?? '{}').traLoi).toEqual({ q1: ['x'] }))
    unmount()
    dung()
    expect(screen.getByTestId<HTMLInputElement>('o-gia').value).toBe('x')
  })
  it('yeuCauDanhTinh: hiện ô Tên/Email required; thiếu thì chặn ở client, không gọi fetch', () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    dung({ yeuCauDanhTinh: true })
    expect(screen.getByLabelText('Tên của bạn')).toBeRequired()
    expect(screen.getByLabelText('Email')).toBeRequired()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(f).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng nhập tên và email')
  })
  it('ẩn danh: không có ô Tên/Email', () => {
    dung()
    expect(screen.queryByLabelText('Tên của bạn')).toBeNull()
  })
  it('gửi thành công → màn cảm ơn, nháp bị xoá, "Gửi phản hồi khác" quay lại form trống', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: 'r1' }) }))
    dung()
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByTestId('form-dien-cam-on')).toBeInTheDocument()
    expect(localStorage.getItem(khoaNhap('s'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi khác' }))
    expect(screen.getByTestId<HTMLInputElement>('o-gia').value).toBe('')
  })
  it('dongNhan → banner, không có nút gửi, editor vẫn hiện', () => {
    dung({ dongNhan: true })
    expect(screen.getByTestId('form-dien-dong')).toHaveTextContent('Form đã đóng nhận phản hồi')
    expect(screen.queryByRole('button', { name: 'Gửi phản hồi' })).toBeNull()
    expect(screen.getByTestId('o-gia')).toBeInTheDocument()
  })
  it('409 lúc gửi → chuyển sang banner đóng; lỗi mạng → báo lỗi, giữ nháp', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'da-dong' }) }))
    dung()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByTestId('form-dien-dong')).toBeInTheDocument()
  })
  it('lỗi mạng → alert hứa "vẫn được giữ trên máy này", nháp còn nguyên', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('mạng')))
    dung()
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Không gửi được')
    expect(screen.getByRole('alert')).toHaveTextContent('vẫn được giữ trên máy này')
    expect(JSON.parse(localStorage.getItem(khoaNhap('s')) ?? '{}').traLoi).toEqual({ q1: ['x'] })
  })
  // localStorage bị chặn (Safari private) hay đầy quota → `ghiNhap`
  // nuốt lỗi, nhưng câu "vẫn được giữ trên máy này" là nói dối khách. Câu phải
  // đổi theo kết quả ghi thật.
  it('lỗi mạng khi KHÔNG lưu được nháp (storage ném) → alert KHÔNG hứa giữ trên máy, bảo đừng đóng trang', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('mạng')))
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    try {
      dung()
      fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
      fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Không gửi được')
      expect(alert).not.toHaveTextContent('vẫn được giữ trên máy này')
      expect(alert).toHaveTextContent('đừng đóng trang')
    } finally {
      setItem.mockRestore()
    }
  })
  // Hai thông điệp riêng, nút gửi vẫn còn (khách đăng nhập lại
  // ở tab khác rồi bấm gửi lại được), nháp giữ nguyên.
  it('401 lúc gửi → alert "đăng nhập lại"; 403 → alert "không có trong danh sách được mời"; nháp còn, nút Gửi còn', async () => {
    const f = vi.fn().mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: 'can-dang-nhap' }) })
    vi.stubGlobal('fetch', f)
    dung()
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/đăng nhập lại/)
    expect(screen.getByRole('alert')).not.toHaveTextContent('thử lại')
    expect(screen.getByRole('button', { name: 'Gửi phản hồi' })).toBeEnabled()
    f.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: 'khong-duoc-moi', email: 'a@x.vn' }) })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/danh sách được mời/))
    expect(JSON.parse(localStorage.getItem(khoaNhap('s')) ?? '{}').traLoi).toEqual({ q1: ['x'] })
  })
  it('400 tra-loi-sai → alert nêu câu lỗi, cuộn tới block, ĐÁNH DẤU block qua context; gõ lại thì bỏ dấu', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'tra-loi-sai', blockId: 'q1' }) }))
    const cuon = vi.fn()
    const el = document.createElement('div'); el.setAttribute('data-id', 'q1'); el.scrollIntoView = cuon; document.body.appendChild(el)
    dung()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Một câu trả lời không hợp lệ')
    expect(cuon).toHaveBeenCalled()
    // "câu được đánh dấu" phải có thật: context mang `loiBlockId` để formQuestion tô viền.
    expect(screen.getByTestId('o-gia')).toHaveAttribute('data-loi', 'q1')
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'sửa' } })
    expect(screen.getByTestId('o-gia')).toHaveAttribute('data-loi', '')
  })
  // Chủ xoá một câu SAU khi khách đã lưu nháp có giá trị cho câu đó: server
  // 400 `cau-hoi-la`. Không gỡ key mồ côi khỏi nháp thì khách kẹt vĩnh viễn —
  // không có UI nào xoá được nó, F5 vẫn còn trong localStorage.
  it('400 cau-hoi-la → gỡ key đó khỏi nháp (cả localStorage), alert bảo gửi lại', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'cau-hoi-la', blockId: 'q1' }) }))
    dung()
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    expect(JSON.parse(localStorage.getItem(khoaNhap('s')) ?? '{}').traLoi).toEqual({ q1: ['x'] })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('không còn trong form')
    expect(screen.getByTestId('o-gia')).toHaveValue('')
    expect(JSON.parse(localStorage.getItem(khoaNhap('s')) ?? '{}').traLoi).toEqual({})
  })
  // Server trả `blockIds` = mọi câu bắt buộc còn thiếu: tô hết một
  // lượt (khách sửa một vòng thay vì mỗi lần gửi lộ thêm một câu), cuộn tới câu
  // ĐẦU, sửa câu nào bỏ dấu câu đó — câu khác vẫn giữ dấu.
  it('400 thieu-bat-buoc có blockIds [q1,q2] → cả hai câu bị đánh dấu, cuộn tới q1; sửa q1 → chỉ còn q2', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'thieu-bat-buoc', blockId: 'q1', blockIds: ['q1', 'q2'] }) }))
    const cuon1 = vi.fn(); const cuon2 = vi.fn()
    for (const [id, cuon] of [['q1', cuon1], ['q2', cuon2]] as const) {
      const el = document.createElement('div'); el.setAttribute('data-id', id); el.scrollIntoView = cuon; document.body.appendChild(el)
    }
    try {
      dung()
      fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('bắt buộc')
      expect(screen.getByTestId('o-gia')).toHaveAttribute('data-loi-tat-ca', 'q1,q2')
      expect(screen.getByTestId('o-gia')).toHaveAttribute('data-loi', 'q1')
      expect(cuon1).toHaveBeenCalledTimes(1)
      expect(cuon2).not.toHaveBeenCalled()
      fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
      expect(screen.getByTestId('o-gia')).toHaveAttribute('data-loi-tat-ca', 'q2')
      expect(screen.getByTestId('o-gia')).toHaveAttribute('data-loi', 'q2')
    } finally {
      for (const el of document.querySelectorAll('[data-id="q2"]')) el.remove()
    }
  })
  it('400 thieu-bat-buoc → alert nêu câu bắt buộc, cuộn tới block, đánh dấu qua context', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'thieu-bat-buoc', blockId: 'q1' }) }))
    const cuon = vi.fn()
    const el = document.createElement('div'); el.setAttribute('data-id', 'q1'); el.scrollIntoView = cuon; document.body.appendChild(el)
    dung()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Câu hỏi bắt buộc chưa được trả lời')
    expect(cuon).toHaveBeenCalled()
    expect(screen.getByTestId('o-gia')).toHaveAttribute('data-loi', 'q1')
  })
  it('429 qua-tran → alert hiện message server (không gợi "thử lại"); 413 → bảo rút ngắn; 429 qua-tai → thử lại sau', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: 'qua-tran', message: 'Form này đã nhận đủ 1000 phản hồi — chủ form cần xoá bớt.' }) })
      .mockResolvedValueOnce({ ok: false, status: 413, json: async () => ({ error: 'qua-lon' }) })
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: 'qua-tai' }) }))
    dung()
    const nut = screen.getByRole('button', { name: 'Gửi phản hồi' })
    fireEvent.click(nut)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('đã nhận đủ số phản hồi cho phép')
    expect(alert).not.toHaveTextContent('thử lại')
    fireEvent.click(nut)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('rút ngắn'))
    fireEvent.click(nut)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('thử lại sau'))
  })
  // Chủ trang bật "yêu cầu danh tính" SAU khi khách đã mở trang (prop lúc
  // mount vẫn là `false`) — server phát hiện ở lượt gửi và trả về
  // `thieu-danh-tinh`. Không tự bật ô Tên/Email thì khách rơi vào ngõ cụt:
  // biết thiếu nhưng không có gì để điền.
  it('400 thieu-danh-tinh dù yeuCauDanhTinh=false lúc mount → tự hiện ô Tên/Email', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'thieu-danh-tinh' }) }))
    dung({ yeuCauDanhTinh: false })
    expect(screen.queryByLabelText('Tên của bạn')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    await screen.findByRole('alert')
    expect(screen.getByLabelText('Tên của bạn')).toBeInTheDocument()
  })
  // 404 là VĨNH VIỄN (link thu hồi / không còn form) — nút Gửi phải
  // biến mất, không để khách bấm lại và ăn 404 lần nữa. Nháp vẫn giữ.
  it('404 lúc gửi → banner status "không còn nhận", ẨN nút Gửi và ô danh tính, giữ nháp', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: 'not-found' }) }))
    dung({ yeuCauDanhTinh: true })
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText('Tên của bạn'), { target: { value: 'An' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'an@b.vn' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByTestId('form-dien-mat')).toHaveTextContent('Form này không còn nhận phản hồi')
    expect(screen.queryByRole('button', { name: 'Gửi phản hồi' })).toBeNull()
    expect(screen.queryByLabelText('Tên của bạn')).toBeNull()
    expect(screen.getByTestId('o-gia')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem(khoaNhap('s')) ?? '{}').traLoi).toEqual({ q1: ['x'] })
  })
  // Bug đã vá: `onChange={(e) => setNhap((n) => ({ ...n, ten: e.currentTarget.value }))}`
  // đọc `e.currentTarget` BÊN TRONG updater — React có thể hoãn rồi chạy lại
  // updater sau (StrictMode replay ở đây, hoặc còn việc chờ xử lý trên fiber ở
  // production), lúc đó sự kiện đã qua nên `currentTarget` là `null` và ném
  // TypeError (không có error boundary nào trong cây test này bắt nó, nên nếu
  // bug quay lại thì chính `fireEvent.change` dưới đây ném lỗi và test đỏ) —
  // khách gõ MỘT ký tự vào ô Tên là mất trắng cả form (bọc `LazyChunkBoundary`
  // ở `PublicPage` thật). Ca kế tiếp lặp lại KHÔNG StrictMode vì bug này đã
  // tái hiện được cả khi không replay (còn việc chờ xử lý trên fiber).
  it('StrictMode: gõ Tên rồi Email không ném lỗi, cả hai ô giữ đúng giá trị', () => {
    render(
      <StrictMode>
        <FormDien slug="s" yeuCauDanhTinh dongNhan={false} daNop={false} nguoiNop={null}>
          <EditorGia />
        </FormDien>
      </StrictMode>,
    )
    fireEvent.change(screen.getByLabelText('Tên của bạn'), { target: { value: 'An' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'an@x.vn' } })
    expect(screen.getByTestId('form-dien')).toBeInTheDocument()
    expect(screen.getByLabelText<HTMLInputElement>('Tên của bạn').value).toBe('An')
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('an@x.vn')
  })
  it('không StrictMode: gõ Tên rồi Email không ném lỗi (bug đã tái hiện cả ở đây)', () => {
    dung({ yeuCauDanhTinh: true })
    fireEvent.change(screen.getByLabelText('Tên của bạn'), { target: { value: 'An' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'an@x.vn' } })
    expect(screen.getByLabelText<HTMLInputElement>('Tên của bạn').value).toBe('An')
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('an@x.vn')
  })
})

/**
 * Hai câu bắt buộc giả (q1, q2) báo danh qua dangKy; q1 là ô nhập sẵn có.
 * Mô phỏng đúng hành vi thật của `FormQuestion`: báo danh `daTraLoi` là
 * BOOLEAN (không phải model), và huỷ-rồi-đăng-ký-lại khi câu trả lời của q1
 * đổi rỗng ↔ có nội dung — chỉ q1 nối với `dien.traLoi`, q2 luôn `false`.
 */
function EditorGiaBatBuoc({ soCau = 2 }: { soCau?: number }) {
  const dien = useContext(CheDoDienContext)
  const q1DaTraLoi = (dien?.traLoi.q1?.[0] ?? '') !== ''
  useEffect(() => {
    if (dien?.dangKy === undefined) return
    const huy = Array.from({ length: soCau }, (_, i) =>
      dien.dangKy!(`q${i + 1}`, i === 0 ? q1DaTraLoi : false),
    )
    return () => huy.forEach((h) => h())
  }, [dien?.dangKy, soCau, q1DaTraLoi])
  return <EditorGia />
}

describe('FormDien — tiến độ câu bắt buộc', () => {
  it('hai câu báo danh → "0/2"; trả lời q1 → "1/2"; bớt một câu → "1/1"', () => {
    const { rerender } = render(
      <FormDien slug="s" yeuCauDanhTinh={false} dongNhan={false} daNop={false} nguoiNop={null}><EditorGiaBatBuoc /></FormDien>,
    )
    expect(screen.getByTestId('form-dien-tien-do')).toHaveTextContent('0/2 câu bắt buộc')
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    expect(screen.getByTestId('form-dien-tien-do')).toHaveTextContent('1/2 câu bắt buộc')
    rerender(<FormDien slug="s" yeuCauDanhTinh={false} dongNhan={false} daNop={false} nguoiNop={null}><EditorGiaBatBuoc soCau={1} /></FormDien>)
    expect(screen.getByTestId('form-dien-tien-do')).toHaveTextContent('1/1 câu bắt buộc')
  })
  /** Thanh tiến độ là phần trăm `da/tong` đặt qua style inline — chỉ khoá text
   *  "n/m" thì mutant đảo `da`/`tong` hay hằng 0% vẫn sống. Đọc `style.width`
   *  của span trong `.form-dien-tien-do-thanh`, kèm chiều xoá câu trả lời
   *  (true → false) để cài đặt "dính" (đã true thì giữ true) không lọt. */
  it('thanh tiến độ: width 0% → 50% khi trả lời q1 → về 0% khi xoá câu trả lời', () => {
    render(<FormDien slug="s" yeuCauDanhTinh={false} dongNhan={false} daNop={false} nguoiNop={null}><EditorGiaBatBuoc /></FormDien>)
    const thanh = () => screen.getByTestId('form-dien-tien-do').querySelector<HTMLElement>('.form-dien-tien-do-thanh > span')
    expect(thanh()?.style.width).toBe('0%')
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    expect(thanh()?.style.width).toBe('50%')
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: '' } })
    expect(thanh()?.style.width).toBe('0%')
    expect(screen.getByTestId('form-dien-tien-do')).toHaveTextContent('0/2 câu bắt buộc')
  })
  // StrictMode mount effect hai lượt (mount → cleanup → mount);
  // `dangKy` là Map theo blockId nên lượt hai chỉ ghi đè, lượt huỷ giữa chừng
  // xoá rồi lượt hai đặt lại — mẫu số phải là 1, không phải 2.
  it('StrictMode: một câu bắt buộc báo danh → "0/1", không đếm đôi; trả lời → "1/1"', () => {
    render(
      <StrictMode>
        <FormDien slug="s" yeuCauDanhTinh={false} dongNhan={false} daNop={false} nguoiNop={null}><EditorGiaBatBuoc soCau={1} /></FormDien>
      </StrictMode>,
    )
    expect(screen.getByTestId('form-dien-tien-do')).toHaveTextContent('0/1 câu bắt buộc')
    fireEvent.change(screen.getByTestId('o-gia'), { target: { value: 'x' } })
    expect(screen.getByTestId('form-dien-tien-do')).toHaveTextContent('1/1 câu bắt buộc')
  })
  it('không câu bắt buộc → không render tiến độ', () => {
    dung()
    expect(screen.queryByTestId('form-dien-tien-do')).toBeNull()
  })
  it('0/2 vẫn bấm Gửi được — không tiền kiểm ở client (server trả 400 thieu-bat-buoc)', async () => {
    const fetchGia = vi.fn(async () => new Response(JSON.stringify({ error: 'thieu-bat-buoc', blockId: 'q1' }), { status: 400 }))
    vi.stubGlobal('fetch', fetchGia)
    render(<FormDien slug="s" yeuCauDanhTinh={false} dongNhan={false} daNop={false} nguoiNop={null}><EditorGiaBatBuoc /></FormDien>)
    const nut = screen.getByRole('button', { name: 'Gửi phản hồi' })
    expect(nut).not.toBeDisabled()
    fireEvent.click(nut)
    await waitFor(() => expect(fetchGia).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('alert')).toHaveTextContent('bắt buộc')
  })
  it('màn cảm ơn: vẫn nằm trong .form-dien (thẻ CSS :has không mất), nút "Gửi phản hồi khác" là nút phụ (is-phu)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'r1' }), { status: 201 })))
    dung()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    const nutPhu = await screen.findByRole('button', { name: 'Gửi phản hồi khác' })
    expect(nutPhu).toHaveClass('form-dien-nut', 'is-phu')
    expect(screen.getByTestId('form-dien-cam-on').closest('.form-dien')).not.toBeNull()
  })
})

describe('FormDien — đích danh', () => {
  it('nguoiNop có → KHÔNG có ô Tên/Email dù yeuCauDanhTinh, hiện "Nộp với tư cách <email>", gửi không đòi danh tính', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: 'r1' }) }))
    dung({ yeuCauDanhTinh: true, nguoiNop: { email: 'an@x.vn' } })
    expect(screen.queryByLabelText('Tên của bạn')).toBeNull()
    expect(screen.getByTestId('form-dien-nguoi-nop')).toHaveTextContent('Nộp với tư cách an@x.vn')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByTestId('form-dien-cam-on')).toBeInTheDocument()
  })
  it('daNop=true → thay toàn bộ form bằng "Bạn đã nộp form này." (không nút gửi, không câu hỏi)', () => {
    dung({ daNop: true, nguoiNop: { email: 'an@x.vn' } })
    expect(screen.getByTestId('form-dien-da-nop')).toHaveTextContent('Bạn đã nộp form này.')
    expect(screen.queryByRole('button', { name: 'Gửi phản hồi' })).toBeNull()
    expect(screen.queryByTestId('o-gia')).toBeNull()
  })
  it('409 da-nop khi gửi (đua hai tab) → cùng màn đã nộp và XOÁ nháp; 409 da-dong vẫn là "Form đã đóng"', async () => {
    localStorage.setItem('notion-test:form-nhap:s', JSON.stringify({ ten: '', email: '', traLoi: { q1: ['x'] } }))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'da-nop' }) }))
    dung({ nguoiNop: { email: 'an@x.vn' } })
    await userEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByTestId('form-dien-da-nop')).toBeInTheDocument()
    expect(localStorage.getItem('notion-test:form-nhap:s')).toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'da-dong' }) }))
    dung({})
    await userEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByTestId('form-dien-dong')).toBeInTheDocument()
  })
  it('nộp gửi Bearer khi có key trong localStorage, không có thì không header Authorization', async () => {
    const fetchGia = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ id: 'r1' }) })
    vi.stubGlobal('fetch', fetchGia)
    dung({})
    await userEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    await waitFor(() => expect(fetchGia).toHaveBeenCalled())
    expect((fetchGia.mock.calls[0][1] as RequestInit).headers).toEqual({ 'Content-Type': 'application/json' })
    localStorage.setItem('notion-test:sync', JSON.stringify({ apiKey: 'nk:U:x', deviceId: 'd' }))
    fetchGia.mockClear()
    dung({})
    // Form đầu đã sang màn "cam-on" (nút đổi tên "Gửi phản hồi khác") nên chỉ
    // còn ĐÚNG một nút "Gửi phản hồi" — của lượt dựng thứ hai này.
    await userEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    await waitFor(() => expect(fetchGia).toHaveBeenCalled())
    expect((fetchGia.mock.calls[0][1] as RequestInit).headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer nk:U:x' })
    localStorage.clear()
  })
})
