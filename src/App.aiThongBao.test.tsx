// src/App.aiThongBao.test.tsx
//
// `handleAiThongBao` (App.tsx) ánh xạ tone → toast. Không có test hiện hữu
// nào chạm hàm này ở App*.test.tsx/Main.test.tsx (đã grep), nên đây là ca
// nhỏ: dừng CHỦ ĐỘNG (`tone: 'tin'`) phải lên toast
// tone 'info' — không phải 'error' (lỗi) hay 'success' (thành công).
//
// `Main` bị mock TOÀN BỘ CHỈ TRONG FILE NÀY (module registry của vitest tách
// theo file) để không phải dựng BlockNote/editor thật lẫn vai trò admin chỉ
// để chạm một hàm ba dòng if/else của App — App chỉ cần workspace mở xong là
// gọi `Main` với đúng prop `onAiThongBao`, và đó là tất cả những gì ca này
// cần quan sát. `ToastHost` KHÔNG nằm trong `Main` (App.tsx render nó như
// sibling) nên toast thật vẫn lên bình thường dù Main giả.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import 'fake-indexeddb/auto'
import App from './App'
import { installDefaultMatchMedia } from './test/blocknoteJsdomPolyfills'

// `ThemeProvider` (App.tsx bọc ngoài `Main`) đọc `window.matchMedia` vô điều
// kiện — jsdom không có, cùng lý do App.test.tsx cần polyfill này.
installDefaultMatchMedia()

const mainMock = vi.hoisted(() => ({
  props: [] as Array<{
    onAiThongBao?: (message: string, tone: string) => void
    onToastHanhDong?: (message: string, hanhDong: { nhan: string; khiBam: () => void }) => void
  }>,
}))
vi.mock('./components/Main', () => ({
  default: (props: {
    onAiThongBao?: (message: string, tone: string) => void
    onToastHanhDong?: (message: string, hanhDong: { nhan: string; khiBam: () => void }) => void
  }) => {
    mainMock.props.push(props)
    return null
  },
}))

async function resetWorkspaceIndexedDb(): Promise<void> {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('notion-test:workspace')
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}

beforeEach(async () => {
  mainMock.props.length = 0
  await resetWorkspaceIndexedDb()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('App — handleAiThongBao', () => {
  // Phủ CẢ BA tone chứ không riêng 'tin': đây là chỗ duy nhất chạm
  // `handleAiThongBao`, nên nếu chỉ khoá 'tin' thì một bản ánh xạ mọi tone về
  // `baoThongTin` vẫn xanh — mất luôn răng của ca đối chứng.
  it.each([
    ['tin', 'info', 'Đã dừng lượt AI.'],
    ['ok', 'success', 'Đã điền SEO từ AI.'],
    ['loi', 'error', 'Mạng hỏng.'],
  ])('tone "%s" → toast data-tone="%s"', async (tone, toneToast, loiNhan) => {
    render(<App />)
    await waitFor(() => expect(mainMock.props.length).toBeGreaterThan(0))
    const onAiThongBao = mainMock.props.at(-1)?.onAiThongBao
    expect(onAiThongBao).toBeTypeOf('function')

    act(() => { onAiThongBao?.(loiNhan, tone) })

    const toast = await screen.findByText(loiNhan)
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', toneToast)
  })

  // `const _phuDu: never = tone` chỉ là hàng rào biên dịch. Một
  // tone lạ lọt qua ranh giới không kiểu (JSON, module cũ) mà nhánh default
  // không toast gì thì thông điệp BIẾN MẤT — tệ hơn bản if/else cũ (sai tone
  // nhưng còn chữ). Phải vẫn hiện, tone trung tính.
  it('tone LẠ (ngoài union, ép kiểu qua unknown) → vẫn hiện toast info, không nuốt chữ', async () => {
    render(<App />)
    await waitFor(() => expect(mainMock.props.length).toBeGreaterThan(0))
    const onAiThongBao = mainMock.props.at(-1)?.onAiThongBao
    act(() => { onAiThongBao?.('Chữ không được mất.', 'tone-la' as unknown as string) })
    const toast = await screen.findByText('Chữ không được mất.')
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', 'info')
  })

  it('onToastHanhDong → toast info kèm nút hành động; bấm gọi khiBam', async () => {
    render(<App />)
    await waitFor(() => expect(mainMock.props.length).toBeGreaterThan(0))
    const khiBam = vi.fn()
    const goi = mainMock.props.at(-1)?.onToastHanhDong
    expect(goi).toBeTypeOf('function')
    act(() => { goi?.('Đã khôi phục bản Hôm nay 14:00.', { nhan: 'Hoàn tác', khiBam }) })
    const toast = await screen.findByText('Đã khôi phục bản Hôm nay 14:00.')
    expect(toast.closest('[data-tone]')).toHaveAttribute('data-tone', 'info')
    await act(async () => { screen.getByRole('button', { name: 'Hoàn tác' }).click() })
    expect(khiBam).toHaveBeenCalledTimes(1)
  })
})
