import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AppStoreProvider } from '../store/AppStoreProvider'
import ToastHost from './ToastHost'
import QuanLyAudioModal from './QuanLyAudioModal'

function setup(onClose = () => {}, laAdmin = false) {
  return render(
    <Tooltip.Provider delayDuration={0}>
      <AppStoreProvider>
        <QuanLyAudioModal open onClose={onClose} laAdmin={laAdmin} />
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

const DANH_SACH = {
  files: [
    { id: 'a', name: 'v-1.m4a', mime: 'audio/mp4', size: 700_000, createdAt: '2026-09-20T00:00:00.000Z', lastSeenAt: '2026-09-21T00:00:00.000Z', moCoi: false,
      refs: [{ pageId: 'p1', tieuDe: 'Bài TED', videoId: 'dQw4w9WgXcQ', giong: 'alloy', song: true }, { pageId: 'p2', tieuDe: 'Bản sao', videoId: 'dQw4w9WgXcQ', giong: 'alloy', song: true }, { pageId: 'p9', tieuDe: null, videoId: 'dQw4w9WgXcQ', giong: 'alloy', song: false }] },
    { id: 'b', name: 'v-2.m4a', mime: 'audio/mp4', size: 300_000, createdAt: '2026-09-19T00:00:00.000Z', lastSeenAt: '2026-09-19T00:00:00.000Z', moCoi: true, refs: [] },
    { id: 'c', name: 'v-3.m4a', mime: 'audio/mp4', size: 100_000, createdAt: '2026-09-18T00:00:00.000Z', lastSeenAt: '2026-09-18T00:00:00.000Z', moCoi: true, refs: [{ pageId: 'chet', tieuDe: null, videoId: 'x', giong: 'nova', song: false }] },
  ],
  dung: { daDung: 1_100_000, tran: 209_715_200, heThong: { daDung: 125_000_000, tran: 1_073_741_824 } },
}

// File audio tải tay (không qua dub-worker): server gán `videoId`/`giong` là
// `null` cho ref này (`refsTuThamChieu` ở server/src/fileGc.ts, đọc từ
// `docThamChieuFile` — khối audio/image/video/file thường không có videoId/giong).
const FILE_TAI_TAY = {
  files: [
    { id: 'd', name: 'tay-upload.m4a', mime: 'audio/mp4', size: 200_000, createdAt: '2026-09-20T00:00:00.000Z', lastSeenAt: '2026-09-21T00:00:00.000Z', moCoi: false,
      refs: [{ pageId: 'p1', tieuDe: 'Tay', videoId: null, giong: null, song: true }] },
  ],
  dung: { daDung: 200_000, tran: 209_715_200 },
}

const CHI_MOT_FILE_DANG_DUNG = {
  files: [
    { id: 'x', name: 'x.m4a', mime: 'audio/mp4', size: 100_000, createdAt: '2026-09-20T00:00:00.000Z', lastSeenAt: '2026-09-20T00:00:00.000Z', moCoi: false,
      refs: [{ pageId: 'px', tieuDe: 'Trang X', videoId: 'v', giong: 'nova', song: true }] },
  ],
  dung: { daDung: 100_000, tran: 209_715_200 },
}

describe('QuanLyAudioModal', () => {
  it('gom theo trang; mồ côi (kể cả có ref chết) vào nhóm "Không rõ trang / mồ côi"; hiện giọng, dung lượng, trạng thái', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    expect(await screen.findByText('Bài TED')).not.toBeNull()
    expect(screen.getByTestId('audio-nhom-p1')).toContainElement(screen.getByTestId('audio-row-a'))
    const moCoi = screen.getByTestId('audio-nhom-mo-coi')
    expect(moCoi).toContainElement(screen.getByTestId('audio-row-b'))
    expect(moCoi).toContainElement(screen.getByTestId('audio-row-c'))
    expect(screen.getByTestId('audio-row-a')).toHaveTextContent('alloy')
    expect(screen.getByTestId('audio-row-a')).toHaveTextContent('0,7 MB')
    expect(screen.getByTestId('audio-row-a')).toHaveTextContent('Đang dùng')
    expect(screen.getByTestId('audio-row-b')).toHaveTextContent('Mồ côi')
  })

  it('hàng liệt kê ĐỦ mọi trang đang trỏ, trang chết ghi "(đã xoá)"', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    const row = await screen.findByTestId('audio-row-a')
    expect(row).toHaveTextContent('Bài TED')
    expect(row).toHaveTextContent('Bản sao')
    expect(row).toHaveTextContent('(đã xoá)')
  })

  it('lọc "Chỉ mồ côi" chỉ giữ hàng mồ côi; nút "Xoá tất cả mồ côi" đếm đúng', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup()
    await screen.findByTestId('audio-row-a')
    expect(screen.getByTestId('audio-xoa-mo-coi')).toHaveTextContent('2')
    await userEvent.click(screen.getByTestId('audio-loc-mo-coi'))
    expect(screen.queryByTestId('audio-row-a')).toBeNull()
    expect(screen.getByTestId('audio-row-b')).not.toBeNull()
    expect(screen.getByTestId('audio-row-c')).not.toBeNull()
  })

  it('lọc "Chỉ mồ côi" khi KHÔNG có tệp mồ côi nào → báo "Không có tệp mồ côi", KHÔNG phải audio-empty (chủ vẫn còn audio, chỉ bộ lọc không khớp)', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(CHI_MOT_FILE_DANG_DUNG) }))
    setup()
    await screen.findByTestId('audio-row-x')
    await userEvent.click(screen.getByTestId('audio-loc-mo-coi'))
    expect(screen.queryByTestId('audio-row-x')).toBeNull()
    expect(screen.queryByTestId('audio-empty')).toBeNull()
    expect(screen.getByTestId('audio-loc-rong')).not.toBeNull()
  })

  it('xoá đã chọn: xác nhận hai bước, dòng xác nhận nêu "2 trang đang dùng", gọi DELETE với ids, cập nhật quota từ phản hồi', async () => {
    const fetchMock = fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ok({ daXoa: 1, boQua: [], dung: { daDung: 300_000, tran: 209_715_200 } }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByTestId('audio-row-a')
    expect(screen.getByLabelText('Chọn v-1.m4a')).toBe(screen.getByTestId('audio-check-a'))
    await userEvent.click(screen.getByTestId('audio-check-a'))
    expect(screen.getByTestId('audio-xoa-da-chon')).toHaveTextContent('1')
    await userEvent.click(screen.getByTestId('audio-xoa-da-chon'))
    expect(screen.getByTestId('audio-xoa-xac-nhan')).toHaveTextContent('Chắc chắn xoá 1 tệp — 2 trang đang dùng?')
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByTestId('audio-row-a')).toBeNull())
    const goi = fetchMock.mock.calls.find((c) => (c[1] as { method?: string } | undefined)?.method === 'DELETE')!
    expect(JSON.parse((goi[1] as { body: string }).body)).toEqual({ ids: ['a'] })
    expect(screen.getByTestId('audio-quota-owner')).toHaveTextContent('0,3 MB / 200 MB')
  })

  it('"Xoá tất cả mồ côi" chọn đúng b và c; dòng xác nhận KHÔNG nêu trang đang dùng; huỷ giữ nguyên', async () => {
    const fetchMock = fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ok({ daXoa: 2, boQua: [], dung: { daDung: 700_000, tran: 209_715_200 } }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByTestId('audio-row-a')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    expect(screen.getByTestId('audio-xoa-xac-nhan')).toHaveTextContent('Chắc chắn xoá 2 tệp?')
    await userEvent.click(screen.getByTestId('audio-xoa-huy'))
    expect(screen.queryByTestId('audio-xoa-xac-nhan')).toBeNull()
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByTestId('audio-row-b')).toBeNull())
    const goi = fetchMock.mock.calls.find((c) => (c[1] as { method?: string } | undefined)?.method === 'DELETE')!
    expect(JSON.parse((goi[1] as { body: string }).body)).toEqual({ ids: ['b', 'c'] })
  })

  // dub-worker POST sprite TRƯỚC rồi
  // `/xong` mới nối nó vào trang, nên suốt lượt chạy file chưa có ref nào.
  // Nhãn "Mồ côi" vẫn nói thật (S10 đọc nhãn đó), nhưng nút xoá hàng loạt
  // không được mời người dùng xoá đúng sprite đang được tạo dở.
  it('"Xoá tất cả mồ côi" bỏ qua tệp mồ côi vừa tải lên (< 2 h): không đếm, không gửi id', async () => {
    const moi = {
      id: 'moi', name: 'moi.m4a', mime: 'audio/mp4', size: 50_000,
      createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      lastSeenAt: new Date().toISOString(), moCoi: true, refs: [],
    }
    const fetchMock = fetchGia({
      'GET /api/files?loai=audio': () => ok({ ...DANH_SACH, files: [...DANH_SACH.files, moi] }),
      'DELETE /api/files': () => ok({ daXoa: 2, boQua: [], dung: { daDung: 700_000, tran: 209_715_200 } }),
    })
    vi.stubGlobal('fetch', fetchMock)
    setup()
    await screen.findByTestId('audio-row-a')
    // b và c (cũ) được đếm; `moi` thì không, dù nhãn của nó vẫn là "Mồ côi".
    expect(screen.getByTestId('audio-row-moi')).toHaveTextContent('Mồ côi')
    expect(screen.getByTestId('audio-xoa-mo-coi')).toHaveTextContent('Xoá tất cả mồ côi (2)')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByTestId('audio-row-b')).toBeNull())
    const goi = fetchMock.mock.calls.find((c) => (c[1] as { method?: string } | undefined)?.method === 'DELETE')!
    expect(JSON.parse((goi[1] as { body: string }).body)).toEqual({ ids: ['b', 'c'] })
    expect(screen.getByTestId('audio-row-moi')).not.toBeNull()
  })

  // Server trả `daXoa` + `boQua` (id nó KHÔNG xoá — của owner
  // khác, hoặc đã biến mất). Bỏ hàng theo `ids` đã gửi đi là nói dối người
  // dùng: tệp vẫn còn, vẫn tính quota, nhưng biến mất khỏi danh sách cho tới
  // lần mở lại.
  it('DELETE trả boQua → chỉ bỏ hàng server THỰC SỰ xoá, toast nêu số bị bỏ qua', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ok({ daXoa: 1, boQua: ['c'], dung: { daDung: 1_000_000, tran: 209_715_200 } }),
    }))
    setup()
    await screen.findByTestId('audio-row-a')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi')) // chọn b và c
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    await waitFor(() => expect(screen.queryByTestId('audio-row-b')).toBeNull())
    expect(screen.getByTestId('audio-row-c')).not.toBeNull()
    const toast = await screen.findByText(/Đã xoá/)
    expect(toast.textContent).toContain('1 tệp')
    expect(toast.textContent).toContain('bỏ qua')
  })

  it('DELETE lỗi → toast lỗi, hàng còn nguyên', async () => {
    vi.stubGlobal('fetch', fetchGia({
      'GET /api/files?loai=audio': () => ok(DANH_SACH),
      'DELETE /api/files': () => ({ ok: false, status: 500, json: async () => ({}) }),
    }))
    setup()
    await screen.findByTestId('audio-row-a')
    await userEvent.click(screen.getByTestId('audio-xoa-mo-coi'))
    await userEvent.click(screen.getByTestId('audio-xoa-xac-nhan'))
    expect(await screen.findByText(/Xoá thất bại/)).not.toBeNull()
    expect(screen.getByTestId('audio-row-b')).not.toBeNull()
  })

  // Chống tái phát: `laRefTrang` từng đòi `videoId`/`giong` là string, nên ref
  // của file tải tay (server gán null cho hai trường này) bị loại — cả FILE
  // biến mất khỏi danh sách dù vẫn tính vào quota và không xoá được.
  it('ref videoId/giong null (audio tải tay) vẫn hiện dòng, giọng "—", "Đang dùng"', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(FILE_TAI_TAY) }))
    setup()
    const row = await screen.findByTestId('audio-row-d')
    expect(row).toHaveTextContent('—')
    expect(row).toHaveTextContent('Đang dùng')
    expect(row).toHaveTextContent('Tay')
  })

  it('laAdmin → hiện thanh hệ thống "119,2 MB / 1.024 MB"; không admin → không hiện', async () => {
    vi.stubGlobal('fetch', fetchGia({ 'GET /api/files?loai=audio': () => ok(DANH_SACH) }))
    setup(() => {}, true)
    expect(await screen.findByTestId('audio-quota-he-thong')).toHaveTextContent('119,2 MB / 1.024 MB')
    cleanup()
    setup(() => {}, false)
    await screen.findByTestId('audio-row-a')
    expect(screen.queryByTestId('audio-quota-he-thong')).toBeNull()
  })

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
