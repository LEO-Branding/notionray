import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import { SYNC_KEY } from '../sync/syncStore'
import ToastHost from './ToastHost'
import QuanLyAudioModal from './QuanLyAudioModal'

const TRANG_MO_DUOC: ReadonlySet<string> = new Set(['p1', 'p2', 'px', 'pz'])

function setup(
  onClose = () => {},
  laAdmin = false,
  onMoTrang: (id: string) => void = () => {},
  trangMoDuoc: ReadonlySet<string> = TRANG_MO_DUOC,
) {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <AppStoreProvider>
        <QuanLyAudioModal open onClose={onClose} laAdmin={laAdmin} onMoTrang={onMoTrang} trangMoDuoc={trangMoDuoc} />
        <ToastHost onUndoDelete={() => {}} />
      </AppStoreProvider>
    </Tooltip.Provider>,
  )
}

/** `fetch` giả định tuyến theo (method, url) — cùng khuôn ApiKeyModal.test.tsx. */
function fetchGia(handlers: Record<string, () => unknown>) {
  return vi.fn(async (url: string, init?: { method?: string }) => {
    const khoa = `${init?.method ?? 'GET'} ${url}`
    const handler = handlers[khoa]
    if (handler === undefined) throw new Error(`fetch không mong đợi: ${khoa}`)
    return handler()
  })
}

const ok = (body: unknown) => ({ ok: true, json: async () => body })

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

const MB = 1_048_576
const LEGACY = 'multi_female_richgirl_uranus_bigtts'

const tep = (id: string, size: number, moCoi: boolean, refs: unknown[], ngay = '2026-09-20T00:00:00.000Z') => ({
  id, name: `${id}.m4a`, mime: 'audio/mp4', size, createdAt: ngay, lastSeenAt: ngay, moCoi, refs,
})
const ref = (pageId: string, tieuDe: string | null, giong: string | null, song = true) => ({
  pageId, tieuDe, videoId: 'dQw4w9WgXcQ', giong, song,
})

const DUNG = { daDung: 8 * MB, tran: 200 * MB, heThong: { daDung: 125_000_000, tran: 1_073_741_824 } }

// Trang p1 "Bài TED": 3 tệp alloy (một bản 4 MB, tệp a1 còn được "Bản sao" dùng) + 1 tệp giọng local.
// Trang p2: 1 tệp giọng cũ. Mồ côi: b không ref nào; c ref chết.
const DANH_SACH = {
  files: [
    tep('a1', 2 * MB, false, [ref('p1', 'Bài TED', 'alloy'), ref('p2', 'Bản sao', 'alloy'), ref('p9', null, 'alloy', false)]),
    tep('a2', MB, false, [ref('p1', 'Bài TED', 'alloy')]),
    tep('a3', MB, false, [ref('p1', 'Bài TED', 'alloy')]),
    tep('l1', MB / 2, false, [ref('p1', 'Bài TED', 'local:pigago-dfzm')]),
    tep('n1', MB / 4, false, [ref('p2', 'Trang hai', LEGACY)]),
    tep('b', MB / 2, true, [], '2026-09-19T00:00:00.000Z'),
    tep('c', MB / 4, true, [ref('chet', 'Trang cũ', 'nova', false)], '2026-09-18T00:00:00.000Z'),
  ],
  dung: DUNG,
}

// File audio tải tay: server gán `videoId`/`giong` là `null` (refsTuThamChieu ở server/src/fileGc.ts).
const FILE_TAI_TAY = {
  files: [tep('d', 200_000, false, [{ pageId: 'p1', tieuDe: 'Tay', videoId: null, giong: null, song: true }])],
  dung: { daDung: 200_000, tran: 209_715_200 },
}

const CHI_MOT_BAN_DANG_DUNG = {
  files: [tep('x', 100_000, false, [ref('px', 'Trang X', 'nova')])],
  dung: { daDung: 100_000, tran: 209_715_200 },
}

const thuTuNhom = (): string[] =>
  [...document.querySelectorAll('section[data-testid^="audio-nhom-"]')].map((e) => e.getAttribute('data-testid')!)

const body = (fetchMock: ReturnType<typeof fetchGia>) => {
  const goi = fetchMock.mock.calls.find((c) => (c[1] as { method?: string } | undefined)?.method === 'DELETE')!
  return JSON.parse((goi[1] as { body: string }).body) as { ids: string[] }
}

describe('QuanLyAudioModal — danh sách theo bản lồng tiếng', () => {
  it('gom theo trang; hàng là MỘT bản: tên giọng dễ đọc, số phần, dung lượng cộng, không tên tệp, không id thô, không lặp tên trang', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    const hang = await screen.findByTestId('audio-row-a1')
    expect(screen.getByTestId('audio-nhom-p1')).toContainElement(hang)
    expect(hang).toHaveTextContent('alloy · OpenAI')
    expect(hang).toHaveTextContent('3 phần')
    expect(hang).toHaveTextContent('4 MB')
    expect(hang).toHaveTextContent('Đang dùng')
    expect(hang).toHaveTextContent('cũng dùng ở 1 trang khác')
    expect(hang).not.toHaveTextContent('a1.m4a')
    expect(hang).not.toHaveTextContent('Bài TED')
    // a2 và a3 gộp vào bản của a1: không có hàng riêng.
    expect(screen.queryByTestId('audio-row-a2')).toBeNull()
    expect(screen.queryByTestId('audio-row-a3')).toBeNull()
    // Giọng local khi chưa có danh sách tên: phần sau `local:`, không phải id thô.
    const local = screen.getByTestId('audio-row-l1')
    expect(local).toHaveTextContent('pigago-dfzm')
    expect(local).not.toHaveTextContent('local:')
    expect(local).not.toHaveTextContent('cũng dùng')
    // Giọng đã ngừng hỗ trợ: nhãn "Giọng cũ", không lộ id.
    expect(screen.getByTestId('audio-row-n1')).toHaveTextContent('Giọng cũ')
    expect(screen.getByTestId('audio-row-n1')).not.toHaveTextContent('uranus')
  })

  it('tên giọng local lấy từ danh sách giọng của app khi tải được', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'k', apiKeyId: null, deviceId: 'd', deviceLabel: null }))
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'GET /api/agent/giong-local': () => ok({ giong: [{ id: 'local:pigago-dfzm', ten: 'Pigago giọng nữ' }] }),
    }))
    setup()
    await waitFor(() => expect(screen.getByTestId('audio-row-l1')).toHaveTextContent('Pigago giọng nữ'))
  })

  it('danh sách giọng tải hỏng → vẫn hiện hàng với tên dự phòng', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'k', apiKeyId: null, deviceId: 'd', deviceLabel: null }))
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'GET /api/agent/giong-local': () => ({ ok: false, status: 403, json: async () => ({}) }),
    }))
    setup()
    expect(await screen.findByTestId('audio-row-l1')).toHaveTextContent('pigago-dfzm')
  })

  it('nhóm sắp theo dung lượng giảm dần, nhóm mồ côi CUỐI; trong nhóm bản lớn trước', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a1')
    expect(thuTuNhom()).toEqual(['audio-nhom-p1', 'audio-nhom-p2', 'audio-nhom-mo-coi'])
    const p1 = screen.getByTestId('audio-nhom-p1')
    const ids = [...p1.querySelectorAll('[data-testid^="audio-row-"]')].map((e) => e.getAttribute('data-testid'))
    expect(ids).toEqual(['audio-row-a1', 'audio-row-l1'])
    // Đầu nhóm: tên trang + tổng dung lượng của nhóm (4,5 MB).
    expect(within(p1).getByTestId('audio-mo-trang-p1')).toHaveTextContent('Bài TED')
    expect(p1).toHaveTextContent('4,5 MB')
  })

  it('nhóm mồ côi: bản ref chết ghi tên trang "(đã xoá)", tệp không ref nào lấy tên tệp làm tiêu đề, nhãn "Mồ côi"', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a1')
    const moCoi = screen.getByTestId('audio-nhom-mo-coi')
    expect(moCoi).toContainElement(screen.getByTestId('audio-row-b'))
    expect(moCoi).toContainElement(screen.getByTestId('audio-row-c'))
    expect(screen.getByTestId('audio-row-b')).toHaveTextContent('b.m4a')
    expect(screen.getByTestId('audio-row-b')).toHaveTextContent('Mồ côi')
    expect(screen.getByTestId('audio-row-c')).toHaveTextContent('Trang cũ (đã xoá)')
    expect(screen.getByTestId('audio-row-c')).toHaveTextContent('nova · OpenAI')
  })

  it('ref videoId/giong null (audio tải tay) vẫn hiện một bản đang dùng, tên tệp thay cho giọng', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(FILE_TAI_TAY) }))
    setup()
    const row = await screen.findByTestId('audio-row-d')
    expect(row).toHaveTextContent('d.m4a')
    expect(row).toHaveTextContent('Đang dùng')
    expect(screen.getByTestId('audio-nhom-p1')).toHaveTextContent('Tay')
  })

  it('bấm tên trang ở đầu nhóm → mở trang đó và đóng modal', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    const onClose = vi.fn()
    const onMoTrang = vi.fn()
    setup(onClose, false, onMoTrang)
    await userEvent.click(await screen.findByTestId('audio-mo-trang-p2'))
    expect(onMoTrang).toHaveBeenCalledWith('p2')
    expect(onClose).toHaveBeenCalled()
  })
})

describe('QuanLyAudioModal — lọc', () => {
  it('ba tab kèm số bản; "Mồ côi" chỉ giữ bản mồ côi, "Đang dùng" loại chúng; bàn phím chuyển được tab', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a1')
    expect(screen.getByRole('radiogroup')).toBeInTheDocument()
    expect(screen.getByTestId('audio-loc-tat-ca').closest('label')).toHaveTextContent('Tất cả')
    expect(screen.getByTestId('audio-loc-tat-ca').closest('label')).toHaveTextContent('5')
    expect(screen.getByTestId('audio-loc-dang-dung').closest('label')).toHaveTextContent('3')
    expect(screen.getByTestId('audio-loc-mo-coi').closest('label')).toHaveTextContent('2')
    await userEvent.click(screen.getByTestId('audio-loc-mo-coi'))
    expect(screen.queryByTestId('audio-row-a1')).toBeNull()
    expect(screen.getByTestId('audio-row-b')).not.toBeNull()
    expect(screen.getByTestId('audio-row-c')).not.toBeNull()
    await userEvent.click(screen.getByTestId('audio-loc-dang-dung'))
    expect(screen.queryByTestId('audio-row-b')).toBeNull()
    expect(screen.getByTestId('audio-row-a1')).not.toBeNull()
    screen.getByTestId('audio-loc-dang-dung').focus()
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByTestId('audio-loc-mo-coi')).toBeChecked()
  })

  it('lọc "Mồ côi" khi KHÔNG có bản mồ côi → "Không có bản mồ côi", KHÔNG phải audio-empty', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(CHI_MOT_BAN_DANG_DUNG) }))
    setup()
    await screen.findByTestId('audio-row-x')
    await userEvent.click(screen.getByTestId('audio-loc-mo-coi'))
    expect(screen.queryByTestId('audio-row-x')).toBeNull()
    expect(screen.queryByTestId('audio-empty')).toBeNull()
    expect(screen.getByTestId('audio-loc-rong')).not.toBeNull()
  })
})

describe('QuanLyAudioModal — chọn và xoá theo bản', () => {
  it('chọn một bản rồi xác nhận → DELETE gửi TẤT CẢ id tệp của bản; xác nhận đếm bản + tệp + trang đang dùng; cập nhật quota', async () => {
    const fetchMock = fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ok({ daXoa: 3, boQua: [], dung: { daDung: 4 * MB, tran: 200 * MB } }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByTestId('audio-row-a1')
    expect(screen.getByTestId('audio-xoa-da-chon')).toBeDisabled()
    await userEvent.click(screen.getByTestId('audio-check-a1'))
    expect(screen.getByTestId('audio-xoa-da-chon')).toHaveTextContent('Xoá đã chọn (1)')
    await userEvent.click(screen.getByTestId('audio-xoa-da-chon'))
    expect(screen.getByTestId('audio-xoa-xac-nhan')).toHaveTextContent('Xoá 1 bản (3 tệp) — 2 trang đang dùng?')
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByTestId('audio-row-a1')).toBeNull())
    expect(body(fetchMock)).toEqual({ ids: ['a1', 'a2', 'a3'] })
    expect(screen.getByTestId('audio-quota-owner')).toHaveTextContent('4 MB / 200 MB')
  })

  it('hộp chọn ghi tên bản (giọng), không ghi tên tệp', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a1')
    expect(screen.getByTestId('audio-check-a1')).toHaveAttribute('aria-label', 'Chọn alloy · OpenAI')
  })

  it('xoá bị bỏ qua một phần: bản giữ lại đúng tệp còn sống, toast nêu số bị bỏ qua', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ok({ daXoa: 2, boQua: ['a2'], dung: { daDung: 6 * MB, tran: 200 * MB } }),
    }))
    setup()
    await screen.findByTestId('audio-row-a1')
    await userEvent.click(screen.getByTestId('audio-check-a1'))
    await userEvent.click(screen.getByTestId('audio-xoa-da-chon'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    // Bản còn lại chỉ có a2 (1 phần, 1 MB).
    await waitFor(() => expect(screen.queryByTestId('audio-row-a1')).toBeNull())
    const con = screen.getByTestId('audio-row-a2')
    expect(con).toHaveTextContent('1 phần')
    expect(con).toHaveTextContent('1 MB')
    const toast = await screen.findByText(/Đã xoá/)
    expect(toast.textContent).toContain('2 tệp')
    expect(toast.textContent).toContain('bỏ qua')
  })

  it('"chọn cả nhóm": hộp nhóm chọn mọi bản của nhóm, thành lưng chừng khi chỉ chọn một phần', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a1')
    const nhom = screen.getByTestId('audio-chon-nhom-p1') as HTMLInputElement
    expect(nhom.checked).toBe(false)
    expect(nhom.indeterminate).toBe(false)
    await userEvent.click(screen.getByTestId('audio-check-l1'))
    expect(nhom.indeterminate).toBe(true)
    await userEvent.click(nhom)
    expect(nhom.checked).toBe(true)
    expect(nhom.indeterminate).toBe(false)
    expect(screen.getByTestId('audio-check-a1')).toBeChecked()
    expect(screen.getByTestId('audio-check-l1')).toBeChecked()
    expect(screen.getByTestId('audio-check-n1')).not.toBeChecked()
    expect(screen.getByTestId('audio-xoa-da-chon')).toHaveTextContent('(2)')
    await userEvent.click(nhom)
    expect(screen.getByTestId('audio-check-a1')).not.toBeChecked()
    expect(screen.getByTestId('audio-xoa-da-chon')).toHaveTextContent('(0)')
  })

  it('"Xoá mồ côi (n)" đếm bản, chọn đúng các bản mồ côi; huỷ giữ nguyên; xác nhận KHÔNG nêu trang đang dùng', async () => {
    const fetchMock = fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ok({ daXoa: 2, boQua: [], dung: { daDung: 7 * MB, tran: 200 * MB } }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByTestId('audio-row-a1')
    expect(screen.getByTestId('audio-xoa-mo-coi')).toHaveTextContent('Xoá mồ côi (2)')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    expect(screen.getByTestId('audio-xoa-xac-nhan')).toHaveTextContent('Xoá 2 bản (2 tệp)?')
    await userEvent.click(screen.getByTestId('audio-xoa-huy'))
    expect(screen.queryByTestId('audio-xoa-xac-nhan')).toBeNull()
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByTestId('audio-row-b')).toBeNull())
    expect(body(fetchMock)).toEqual({ ids: ['b', 'c'] })
  })

  // dub-worker POST sprite TRƯỚC rồi `/xong` mới nối nó vào trang, nên suốt lượt chạy file chưa có ref nào.
  // Nhãn "Mồ côi" vẫn nói thật (S10 đọc nhãn đó), nhưng nút xoá hàng loạt không được mời người dùng xoá
  // đúng sprite đang được tạo dở — ở mức BẢN: chỉ cần MỘT tệp của bản nằm trong cửa sổ là cả bản được miễn.
  it('"Xoá mồ côi" bỏ qua bản có BẤT KỲ tệp nào vừa tải lên (< 2 h): không đếm, không gửi id', async () => {
    const cu = '2026-09-01T00:00:00.000Z'
    const moi = new Date().toISOString()
    const chet = [ref('chet2', 'Trang chết', 'nova', false)]
    const fetchMock = fetchGia({
      'GET /api/files?loai=audio': () => ok({
        ...DANH_SACH,
        files: [
          ...DANH_SACH.files,
          tep('m1', 50_000, true, chet, cu),
          { ...tep('m2', 50_000, true, chet, cu), lastSeenAt: moi },
          tep('moi', 50_000, true, [], moi),
        ],
      }),
      'DELETE /api/files': () => ok({ daXoa: 2, boQua: [], dung: DUNG }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByTestId('audio-row-a1')
    // b và c (cũ) được đếm; bản m1+m2 và `moi` thì không, dù nhãn vẫn là "Mồ côi".
    expect(screen.getByTestId('audio-row-moi')).toHaveTextContent('Mồ côi')
    expect(screen.getByTestId('audio-row-m1')).toHaveTextContent('2 phần')
    expect(screen.getByTestId('audio-xoa-mo-coi')).toHaveTextContent('Xoá mồ côi (2)')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByTestId('audio-row-b')).toBeNull())
    expect(body(fetchMock)).toEqual({ ids: ['b', 'c'] })
    expect(screen.getByTestId('audio-row-moi')).not.toBeNull()
    expect(screen.getByTestId('audio-row-m1')).not.toBeNull()
  })

  it('DELETE lỗi → toast lỗi, hàng còn nguyên', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ({ ok: false, status: 500, json: async () => ({}) }),
    }))
    setup()
    await screen.findByTestId('audio-row-a1')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    expect(await screen.findByText(/Xoá thất bại/)).not.toBeNull()
    expect(screen.getByTestId('audio-row-b')).not.toBeNull()
  })

  it('nút xoá chỉ có kiểu nguy hiểm khi đang bật', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a1')
    const nut = screen.getByTestId('audio-xoa-da-chon')
    expect(nut).not.toHaveClass('audio-nut-nguy-hiem')
    await userEvent.click(screen.getByTestId('audio-check-a1'))
    expect(nut).toHaveClass('audio-nut-nguy-hiem')
  })
})

describe('QuanLyAudioModal — quota', () => {
  it('chưa chạm trần → không có cảnh báo, thanh không có kiểu nguy hiểm', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a1')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByTestId('audio-quota-vuot')).toBeNull()
  })

  it('vượt trần → cảnh báo nêu vượt bao nhiêu và lần lồng tiếng tới sẽ bị từ chối; thanh kiểu nguy hiểm', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok({ ...DANH_SACH, dung: { daDung: 291 * MB, tran: 200 * MB } }),
    }))
    setup()
    const canhBao = await screen.findByRole('alert')
    expect(canhBao).toHaveTextContent('91 MB')
    expect(canhBao).toHaveTextContent('từ chối')
    expect(screen.getByTestId('audio-quota-bar-owner')).toHaveClass('audio-quota-bar-vuot')
  })

  it('đúng bằng trần cũng cảnh báo; xoá xuống dưới trần thì cảnh báo biến mất', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok({ ...DANH_SACH, dung: { daDung: 200 * MB, tran: 200 * MB } }),
      'DELETE /api/files': () => ok({ daXoa: 2, boQua: [], dung: { daDung: 190 * MB, tran: 200 * MB } }),
    }))
    setup()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await screen.findByTestId('audio-row-a1')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('laAdmin → khối "Toàn hệ thống (admin)" tách riêng "119,2 MB / 1.024 MB"; không admin → không hiện', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup(() => {}, true)
    const khoi = await screen.findByTestId('audio-quota-he-thong')
    expect(khoi).toHaveTextContent('Toàn hệ thống (admin)')
    expect(khoi).toHaveTextContent('119,2 MB / 1.024 MB')
    expect(screen.getByTestId('audio-quota-owner')).not.toHaveTextContent('Toàn hệ thống')
    cleanup()
    setup(() => {}, false)
    await screen.findByTestId('audio-row-a1')
    expect(screen.queryByTestId('audio-quota-he-thong')).toBeNull()
  })
})

describe('QuanLyAudioModal — rỗng và lỗi', () => {
  it('danh sách rỗng → audio-empty; GET lỗi → toast, không hiện empty state', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok({ files: [], dung: { daDung: 0, tran: 209_715_200 } }) }))
    setup()
    expect(await screen.findByTestId('audio-empty')).not.toBeNull()
    cleanup()
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ({ ok: false, status: 500, json: async () => ({}) }) }))
    setup()
    expect(await screen.findByText(/Không tải được danh sách audio/)).not.toBeNull()
    expect(screen.queryByTestId('audio-empty')).toBeNull()
  })
})

describe('QuanLyAudioModal — rà soát', () => {
  it('trang không mở được (thùng rác) → tên nhóm là chữ thường, KHÔNG có nút mở trang', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup(() => {}, false, () => {}, new Set(['p2']))
    await screen.findByTestId('audio-row-a1')
    expect(screen.queryByTestId('audio-mo-trang-p1')).toBeNull()
    expect(screen.getByTestId('audio-nhom-p1')).toHaveTextContent('Bài TED')
    expect(screen.getByTestId('audio-mo-trang-p2')).not.toBeNull()
  })

  it('"Xoá mồ côi" bị tắt ở tab "Đang dùng", bật ở "Tất cả" và "Mồ côi"', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a1')
    expect(screen.getByTestId('audio-xoa-mo-coi')).toBeEnabled()
    await userEvent.click(screen.getByTestId('audio-loc-dang-dung'))
    expect(screen.getByTestId('audio-xoa-mo-coi')).toBeDisabled()
    await userEvent.click(screen.getByTestId('audio-loc-mo-coi'))
    expect(screen.getByTestId('audio-xoa-mo-coi')).toBeEnabled()
    await userEvent.click(screen.getByTestId('audio-loc-tat-ca'))
    expect(screen.getByTestId('audio-xoa-mo-coi')).toBeEnabled()
  })

  it('tiêu đề trang rỗng/khoảng trắng → dùng chữ "chưa đặt tên" ở đầu nhóm, nhãn hộp chọn, tooltip và dòng "(đã xoá)"', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok({
        files: [
          tep('u', MB, false, [ref('pz', '', 'alloy')]),
          tep('w', MB, true, [ref('chet', '   ', 'nova', false)]),
        ],
        dung: DUNG,
      }),
    }))
    setup()
    const nut = await screen.findByTestId('audio-mo-trang-pz')
    expect(nut).toHaveTextContent('Trang không tên')
    expect(nut).toHaveAttribute('title', 'Mở trang Trang không tên')
    expect(screen.getByTestId('audio-chon-nhom-pz')).toHaveAttribute('aria-label', 'Chọn cả nhóm Trang không tên')
    expect(screen.getByTestId('audio-row-w')).toHaveTextContent('Trang không tên (đã xoá)')
  })

  it('đang xoá: hai nút xoá bị tắt cho tới khi server trả lời (không xoá hai lần)', async () => {
    let xong: (v: unknown) => void = () => {}
    const cho = new Promise((r) => { xong = r })
    const fetchMock = fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => cho,
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByTestId('audio-row-a1')
    await userEvent.click(screen.getByTestId('audio-check-n1'))
    await userEvent.click(screen.getByTestId('audio-xoa-da-chon'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    expect(screen.getByTestId('audio-xoa-da-chon')).toBeDisabled()
    expect(screen.getByTestId('audio-xoa-mo-coi')).toBeDisabled()
    xong(ok({ daXoa: 1, boQua: [], dung: DUNG }))
    await waitFor(() => expect(screen.queryByTestId('audio-row-n1')).toBeNull())
    expect(screen.getByTestId('audio-xoa-mo-coi')).toBeEnabled()
    expect(fetchMock.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === 'DELETE')).toHaveLength(1)
  })

  it('đóng modal giữa lúc xoá → toast kết quả vẫn hiện khi server trả lời', async () => {
    let xong: (v: unknown) => void = () => {}
    const cho = new Promise((r) => { xong = r })
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => cho,
    }))
    const giao = (mo: boolean) => (
      <Tooltip.Provider delayDuration={0}>
        <AppStoreProvider>
          {mo && <QuanLyAudioModal open onClose={() => {}} laAdmin={false} onMoTrang={() => {}} trangMoDuoc={TRANG_MO_DUOC} />}
          <ToastHost onUndoDelete={() => {}} />
        </AppStoreProvider>
      </Tooltip.Provider>
    )
    const { rerender } = render(giao(true))
    await screen.findByTestId('audio-row-a1')
    await userEvent.click(screen.getByTestId('audio-check-n1'))
    await userEvent.click(screen.getByTestId('audio-xoa-da-chon'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    rerender(giao(false))
    expect(screen.queryByTestId('audio-row-n1')).toBeNull()
    xong(ok({ daXoa: 1, boQua: [], dung: DUNG }))
    expect(await screen.findByText(/Đã xoá 1 tệp/)).not.toBeNull()
  })

  it('chọn một bản rồi chuyển sang tab ẩn nó → nút "Xoá đã chọn" tắt và id bản ẩn KHÔNG bị gửi', async () => {
    const fetchMock = fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ok({ daXoa: 1, boQua: [], dung: DUNG }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByTestId('audio-row-a1')
    await userEvent.click(screen.getByTestId('audio-check-a1'))
    await userEvent.click(screen.getByTestId('audio-loc-mo-coi'))
    expect(screen.getByTestId('audio-xoa-da-chon')).toBeDisabled()
    await userEvent.click(screen.getByTestId('audio-check-b'))
    await userEvent.click(screen.getByTestId('audio-xoa-da-chon'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByTestId('audio-row-b')).toBeNull())
    expect(body(fetchMock)).toEqual({ ids: ['b'] })
  })

  it('danh sách giọng về SAU danh sách tệp → tên hàng được cập nhật; danh sách lỗi → giữ tên dự phòng', async () => {
    localStorage.setItem(SYNC_KEY, JSON.stringify({ apiKey: 'k', apiKeyId: null, deviceId: 'd', deviceLabel: null }))
    let xong: (v: unknown) => void = () => {}
    const cho = new Promise((r) => { xong = r })
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'GET /api/agent/giong-local': () => cho,
    }))
    setup()
    expect(await screen.findByTestId('audio-row-l1')).toHaveTextContent('pigago-dfzm')
    xong(ok({ giong: [{ id: 'local:pigago-dfzm', ten: 'Pigago giọng nữ' }] }))
    await waitFor(() => expect(screen.getByTestId('audio-row-l1')).toHaveTextContent('Pigago giọng nữ'))
    cleanup()
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'GET /api/agent/giong-local': () => { throw new Error('mạng lỗi') },
    }))
    setup()
    expect(await screen.findByTestId('audio-row-l1')).toHaveTextContent('pigago-dfzm')
  })
})
