import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Y from 'yjs'
import { createPage } from '../models/factory'
import type { Block } from '../models/types'
import { blocksIntoFragment, fragmentToBlocks } from '../collab/conversion'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { ThemeProvider } from '../theme/ThemeProvider'

installBlocknotePolyfills()
installDefaultMatchMedia()

afterEach(() => {
  vi.restoreAllMocks()
})

/** Hình dạng thân yêu cầu AI mà Editor gửi đi — chép lại `YeuCauAiEditor`
 *  (không export được vì cùng lý do cách ly bundle công khai). */
type ThanAi = {
  cheDo: 'sinh' | 'sua'
  yeuCau: string
  vungChon?: string
  nguCanh?: string
  tieuDe?: string
}

function fragmentCoChu(text: string): Y.XmlFragment {
  const fragment = new Y.Doc().getXmlFragment('document-store')
  const page = createPage('Trang test')
  page.blocks = [{ ...page.blocks[0], content: [{ type: 'text', text, styles: {} }] } as Block]
  blocksIntoFragment(page.blocks, fragment)
  return fragment
}

describe('Editor — dây nối AI (glue chưa từng có test tích hợp)', () => {
  it('Ctrl+J mở card AI khi đã tiêm goiAi và có khoá', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung có sẵn')
    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        goiAi={async () => '# Kết quả'}
        daCoApiKey={() => true}
      />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    await userEvent.keyboard('{Control>}j{/Control}')

    expect(await screen.findByRole('button', { name: 'Gửi' })).toBeInTheDocument()
  })

  it('chưa có khoá API → Ctrl+J KHÔNG mở card', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung có sẵn')
    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        goiAi={async () => '# Kết quả'}
        daCoApiKey={() => false}
      />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    await userEvent.keyboard('{Control>}j{/Control}')

    expect(screen.queryByRole('button', { name: 'Gửi' })).not.toBeInTheDocument()
  })

  it('goiAi vắng mặt (trang công khai) → Ctrl+J là no-op', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung có sẵn')
    render(
      <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" editable={false} />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    await userEvent.keyboard('{Control>}j{/Control}')

    expect(screen.queryByRole('button', { name: 'Gửi' })).not.toBeInTheDocument()
  })

  // Nhãn chế độ do Editor tính rồi TRUYỀN XUỐNG card (card không tự đếm được,
  // xem docstring `soKhoi`). Test ở AiPromptCard chỉ chứng minh card vẽ đúng
  // con số nó nhận — truyền nhầm 0 hay nhầm chế độ thì vẫn xanh, nên dây nối
  // phải có ca riêng ở đây.
  it('Ctrl+J không có vùng chọn → card nói đang viết tại con trỏ', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung có sẵn')
    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        goiAi={async () => '# Kết quả'}
        daCoApiKey={() => true}
      />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    await userEvent.keyboard('{Control>}j{/Control}')

    expect(await screen.findByText('Viết tại vị trí con trỏ')).toBeInTheDocument()
  })

  // Đi qua `moAi('sua')` — đúng đường mà nút "AI sửa" trên formatting toolbar
  // dùng. Không có vùng chọn thì `moCardAi` lấy block đang đặt con trỏ, nên số
  // khối là 1: đủ để bắt lỗi truyền cứng 0 hoặc quên truyền `vungChonIds`.
  it('chế độ sửa → card đếm đúng số khối trong vùng chọn', async () => {
    const { default: Editor } = await import('./Editor')
    const { moAi } = await import('../ai/aiBus')
    const fragment = fragmentCoChu('nội dung có sẵn')
    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        goiAi={async () => '# Kết quả'}
        daCoApiKey={() => true}
      />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    act(() => moAi('sua'))

    expect(await screen.findByText('Sửa 1 khối đã chọn')).toBeInTheDocument()
  })

  // Ca xương sống: trigger → card → gọi AI → Chấp nhận → Y.XmlFragment THẬT.
  // Mọi test AI khác trong PR đều dừng ở hàm thuần hoặc ở card cô lập, nên nếu
  // `chapNhan` nối nhầm tham số thì không gì đỏ.
  it('gửi rồi Chấp nhận ghi kết quả AI vào fragment thật', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung có sẵn')
    // Ghi lại tham số bằng mảng thường thay vì `vi.fn().mock.calls`: `vi.fn`
    // suy kiểu tham số từ implementation, nên `calls[0][0]` là tuple RỖNG và
    // `tsc` đỏ TS2493 dù test chạy đúng.
    const goiCalls: ThanAi[] = []
    const goiAi = async (body: ThanAi): Promise<string> => {
      goiCalls.push(body)
      return 'Đoạn AI viết ra'
    }
    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        pageTitle="Tiêu đề trang"
        goiAi={goiAi}
        daCoApiKey={() => true}
      />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    await userEvent.keyboard('{Control>}j{/Control}')
    const oNhap = document.querySelector('.ai-prompt-card__textarea') as HTMLTextAreaElement
    await userEvent.type(oNhap, 'viết giúp tôi')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))

    const nutChapNhan = await screen.findByRole('button', { name: 'Chấp nhận' })
    await userEvent.click(nutChapNhan)

    await waitFor(() => {
      expect(JSON.stringify(fragmentToBlocks(fragment))).toContain('Đoạn AI viết ra')
    })
    // Tiêu đề trang phải được gửi kèm làm ngữ cảnh — dây nối `pageTitle` không
    // có chỗ nào khác kiểm.
    expect(goiCalls[0]).toMatchObject({ tieuDe: 'Tiêu đề trang', yeuCau: 'viết giúp tôi' })
  })
})

// Nhánh 'nen' (AI viết bài chạy nền) chưa có test tích hợp nào — mọi test
// trước dừng ở `guiTaskNen` cô lập, nên guard ở Editor.tsx là vùng mù.
describe('Editor — nhánh AI viết bài chạy nền', () => {
  it('thiếu pageId → báo ra ngoài chứ không đóng câm', async () => {
    const { default: Editor } = await import('./Editor')
    const { moAi } = await import('../ai/aiBus')
    const fragment = fragmentCoChu('nội dung có sẵn')
    const thongBao: Array<[string, string]> = []
    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        goiAi={async () => '# Kết quả'}
        daCoApiKey={() => true}
        guiTaskAi={async () => 'task-1'}
        theoDoiTaskAi={() => () => {}}
        onAiThongBao={(m, tone) => thongBao.push([m, tone])}
        // pageId CỐ Ý vắng mặt — trang chưa có id (đang dựng, hoặc caller quên
        // truyền). Nhánh này không được `return` lặng lẽ: card đóng, không toast.
      />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    act(() => moAi('nen'))
    const oNhap = document.querySelector('.ai-prompt-card__textarea') as HTMLTextAreaElement
    await userEvent.type(oNhap, 'viết bài về mèo')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))

    await waitFor(() => expect(thongBao.length).toBeGreaterThan(0))
    expect(thongBao[0][1]).toBe('loi')
  })

  it('đủ điều kiện → gửi task với đúng pageId và yêu cầu', async () => {
    const { default: Editor } = await import('./Editor')
    const { moAi } = await import('../ai/aiBus')
    const fragment = fragmentCoChu('nội dung có sẵn')
    const guiCalls: Array<[string, string]> = []
    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        pageId="page-42"
        goiAi={async () => '# Kết quả'}
        daCoApiKey={() => true}
        guiTaskAi={async (pageId, yeuCau) => {
          guiCalls.push([pageId, yeuCau])
          return 'task-1'
        }}
        theoDoiTaskAi={() => () => {}}
        onAiThongBao={() => {}}
      />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    act(() => moAi('nen'))
    const oNhap = document.querySelector('.ai-prompt-card__textarea') as HTMLTextAreaElement
    await userEvent.type(oNhap, 'viết bài về mèo')
    await userEvent.click(screen.getByRole('button', { name: 'Gửi' }))

    await waitFor(() => expect(guiCalls).toEqual([['page-42', 'viết bài về mèo']]))
  })
})

// `daCoApiKey` nằm trong deps của `moCardAi` và của hai useEffect gắn
// `keydown`. Truyền arrow inline (Main.tsx từng làm vậy) khiến cả ba gỡ/gắn
// lại listener mỗi lần cha render — không sai, chỉ là công vô ích mỗi phím gõ.
// Ca này ghim hành vi ĐÚNG; nó không đỏ trước khi sửa Main.tsx vì lỗi nằm ở
// phía truyền prop, còn ở đây prop vốn đã ổn định.
describe('Editor — không gắn lại listener khi props ổn định', () => {
  it('render lại với cùng props → số lần addEventListener("keydown") không tăng', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung có sẵn')
    const goiAi = async (): Promise<string> => '# Kết quả'
    const daCoApiKey = (): boolean => true
    const props = {
      fragment, provider: null, userName: 'Tab test', userColor: '#ff0000', goiAi, daCoApiKey,
    }
    const { rerender } = render(<Editor {...props} />, { wrapper: ThemeProvider })
    await screen.findByText('nội dung có sẵn')

    const spy = vi.spyOn(window, 'addEventListener')
    rerender(<Editor {...props} />)
    const soLanKeydown = spy.mock.calls.filter(([ten]) => ten === 'keydown').length
    spy.mockRestore()

    expect(soLanKeydown).toBe(0)
  })
})

// Hàm thuần `boQuaPhimAi` có test riêng ở `ai/aiTrigger.test.ts`; ca này khoá
// DÂY NỐI — listener `keydown` gắn trên `window` phải thật sự hỏi nó trước khi
// nuốt phím.
describe('Editor — Ctrl+J không cướp phím của ô nhập khác', () => {
  it('đang gõ trong input ngoài editor → Ctrl+J không mở card', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung có sẵn')
    render(
      <>
        <input data-testid="o-tieu-de" />
        <Editor
          fragment={fragment}
          provider={null}
          userName="Tab test"
          userColor="#ff0000"
          goiAi={async () => '# Kết quả'}
          daCoApiKey={() => true}
        />
      </>,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    const o = screen.getByTestId('o-tieu-de')
    o.focus()
    await userEvent.keyboard('{Control>}j{/Control}')

    expect(screen.queryByRole('button', { name: 'Gửi' })).not.toBeInTheDocument()
  })

  // Ngược lại: không có ô nhập nào giành focus thì phím tắt vẫn toàn cục như
  // thiết kế — bản vá không được siết chặt hơn mức cần.
  it('focus ở ngoài mọi ô nhập → Ctrl+J vẫn mở card', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung có sẵn')
    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        goiAi={async () => '# Kết quả'}
        daCoApiKey={() => true}
      />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung có sẵn')

    document.body.focus()
    await userEvent.keyboard('{Control>}j{/Control}')

    expect(await screen.findByRole('button', { name: 'Gửi' })).toBeInTheDocument()
  })
})

describe('Editor — đăng ký ApiBaiViet cho nút "AI bài viết"', () => {
  it('mount → nhận api đọc được markdown và chèn dàn ý vào fragment thật; unmount → null', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('ý tưởng gốc')
    const nhan: unknown[] = []
    const { unmount } = render(
      <Editor fragment={fragment} provider={null} userName="Tab" userColor="#f00" pageId="p1"
        onDangKyApiBaiViet={(api) => nhan.push(api)} />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('ý tưởng gốc')
    await waitFor(() => expect(nhan.length).toBeGreaterThan(0))
    const api = nhan[nhan.length - 1] as { docMarkdown(): string; chenDanY(md: string): Promise<string>; pageId: string; conSong(): boolean }
    expect(api).not.toBeNull()
    expect(api.docMarkdown()).toContain('ý tưởng gốc')
    // API mang `pageId` của trang và tự biết editor còn sống —
    // "Hoàn tác" của lịch sử phiên bản so theo hai thứ này, không theo object.
    expect(api.pageId).toBe('p1')
    expect(api.conSong()).toBe(true)

    await act(async () => { expect(await api.chenDanY('## Mở bài\n\n- ý 1')).toBe('ok') })
    await waitFor(() => {
      const blocks = fragmentToBlocks(fragment)
      expect(blocks.some((b) => b.type === 'heading')).toBe(true)
    })

    unmount()
    expect(nhan[nhan.length - 1]).toBeNull()
    expect(api.conSong()).toBe(false)
  })

  it('không truyền prop → không lỗi (trang công khai)', async () => {
    const { default: Editor } = await import('./Editor')
    render(<Editor fragment={fragmentCoChu('x')} provider={null} userName="T" userColor="#f00" />, { wrapper: ThemeProvider })
    expect(await screen.findByText('x')).toBeInTheDocument()
  })

  it('docBlocks trả BẢN SAO; thayToanBo thay toàn trang qua ProseMirror (origin là plugin, không phải null)', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = fragmentCoChu('nội dung cũ')
    const doc = fragment.doc as Y.Doc
    const nhan: unknown[] = []
    render(
      <Editor fragment={fragment} provider={null} userName="Tab" userColor="#f00" pageId="p1"
        onDangKyApiBaiViet={(api) => nhan.push(api)} />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('nội dung cũ')
    await waitFor(() => expect(nhan.length).toBeGreaterThan(0))
    const api = nhan[nhan.length - 1] as { docBlocks(): Block[]; thayToanBo(b: Block[]): void }

    const truoc = api.docBlocks()
    expect(truoc.some((b) => JSON.stringify(b).includes('nội dung cũ'))).toBe(true)
    // Bản sao: sửa kết quả không đổi editor.
    ;(truoc[0] as { content: unknown }).content = []
    expect(api.docBlocks().some((b) => JSON.stringify(b).includes('nội dung cũ'))).toBe(true)

    // Origin của transaction Yjs: đi qua ProseMirror thì y-prosemirror gắn
    // `ySyncPluginKey` (một object), còn ghi thẳng bằng conversion là null.
    // Đây là điều kiện để UndoManager của BlockNote (Ctrl+Z) ghi nhận — nên kiểm origin
    // thay cho mô phỏng Ctrl+Z trong jsdom.
    const origins: unknown[] = []
    doc.on('update', (_u: Uint8Array, origin: unknown) => { origins.push(origin) })
    const moi = fragmentToBlocks(fragmentCoChu('nội dung mới'))
    await act(async () => { api.thayToanBo(moi) })
    expect(await screen.findByText('nội dung mới')).toBeInTheDocument()
    expect(screen.queryByText('nội dung cũ')).not.toBeInTheDocument()
    expect(origins.length).toBeGreaterThan(0)
    expect(origins.every((o) => o !== null && typeof o === 'object')).toBe(true)

    // Mảng rỗng → không ném, trang còn đúng một paragraph rỗng.
    await act(async () => { api.thayToanBo([]) })
    await waitFor(() => {
      const blocks = fragmentToBlocks(fragment)
      expect(blocks).toHaveLength(1)
      expect(blocks[0].type).toBe('paragraph')
    })
  })
})

describe('Editor — bản xem (laBanXem) không đụng cầu nối module-level của trang sống', () => {
  it('mount rồi unmount bản xem → luật cột, tên cột và handler highlighter của trang sống giữ nguyên', async () => {
    const { default: Editor } = await import('./Editor')
    const { getCauHinhCotContext, setCauHinhCotContext, getTenCotHienTai, setTenCotHienTai } =
      await import('../blocknote/cot/cotContext')
    const { setHighlighterErrorHandler, reportHighlighterFailure } = await import('../blocknote/highlighterError')
    // Trạng thái "trang sống đang mở": luật riêng, tên cột đã biết, handler đã gắn.
    const luatSong = { luat: [], luaChon: [{ cot: 'Trạng thái', luaChon: ['A'] }] } as never
    const handlerSong = vi.fn()
    setCauHinhCotContext(luatSong)
    setTenCotHienTai(['Trạng thái'])
    setHighlighterErrorHandler(handlerSong)
    const spyConsole = vi.spyOn(console, 'error').mockImplementation(() => {})

    const { unmount } = render(
      <Editor fragment={fragmentCoChu('bản cũ')} provider={null} editable={false} laBanXem
        userName="" userColor="" cauHinhCot={luatSong} />,
      { wrapper: ThemeProvider },
    )
    await screen.findByText('bản cũ')
    // Lúc bản xem đang mount: handler của trang sống vẫn nhận báo lỗi.
    reportHighlighterFailure(new Error('x'))
    expect(handlerSong).toHaveBeenCalledTimes(1)
    unmount()

    // Sau khi bản xem unmount: không cầu nối nào bị xoá về null/rỗng.
    expect(getCauHinhCotContext()).toBe(luatSong)
    expect(getTenCotHienTai()).not.toBeNull()
    reportHighlighterFailure(new Error('y'))
    expect(handlerSong).toHaveBeenCalledTimes(2)

    setCauHinhCotContext(null)
    setTenCotHienTai(null)
    setHighlighterErrorHandler(null)
    spyConsole.mockRestore()
  })

  it('thayToanBo ném khi fragment SỐNG rỗng (chưa nạp từ IndexedDB/provider) và không ghi gì', async () => {
    const { default: Editor } = await import('./Editor')
    const fragment = new Y.Doc().getXmlFragment('document-store')
    const nhan: unknown[] = []
    render(
      <Editor fragment={fragment} provider={null} userName="Tab" userColor="#f00" pageId="p1"
        onDangKyApiBaiViet={(api) => nhan.push(api)} />,
      { wrapper: ThemeProvider },
    )
    await waitFor(() => expect(nhan.length).toBeGreaterThan(0))
    const api = nhan[nhan.length - 1] as { thayToanBo(b: Block[]): void }
    const moi = fragmentToBlocks(fragmentCoChu('bản cũ'))
    expect(() => api.thayToanBo(moi)).toThrow(/chưa nạp/)
    expect(fragment.length).toBe(0)
  })
})
