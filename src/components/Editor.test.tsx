import { StrictMode, type ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Y from 'yjs'
import { createPage } from '../models/factory'
import { viDictionary } from '../blocknote/dictionary'
import type { Block } from '../models/types'
import { blocksIntoFragment, fragmentToBlocks } from '../collab/conversion'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { ThemeProvider } from '../theme/ThemeProvider'
import { clearPendingTemplate, setPendingTemplate } from '../blocknote/templatePending'
import { getTemplate } from '../templates/registry'
import { getTenCotHienTai, setTenCotHienTai } from '../blocknote/cot/cotContext'

// Polyfill jsdom cho ProseMirror/BlockNote — dùng chung với App.integration.test.tsx.
// Gọi 1 lần ở top-level (không phải beforeEach): các bản vá là TOÀN CỤC trên
// prototype và không bị gỡ giữa các test, nên vá lại mỗi test chỉ là việc thừa.
// File này KHÔNG gọi installDefaultMatchMedia(): mỗi test bên dưới tự dựng bản
// mock matchMedia giàu tính năng riêng qua installMatchMediaMock().
installBlocknotePolyfills()

// ---------------------------------------------------------------------------
// Mock '@blocknote/mantine' để bọc BlockNoteView thật bằng 1 spy ghi lại prop
// `theme` mà nó thực sự nhận được — KHÔNG chỉ nhìn DOM, vì BlockNoteView có
// fallback nội bộ (usePrefersColorScheme) đọc CÙNG matchMedia, nên DOM có thể
// "vô tình" đúng màu dù Editor.tsx không truyền prop theme gì cả.
// ---------------------------------------------------------------------------
const { themeSpy } = vi.hoisted(() => ({ themeSpy: vi.fn() }))

vi.mock('@blocknote/mantine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@blocknote/mantine')>()
  // Lấy đúng kiểu props của BlockNoteView thật (thay vì Record<string, unknown>
  // + `as never`): `never` không phải object type nên spread nó là lỗi TS2698,
  // và nó cũng làm mù type-check ở đúng chỗ cần được kiểm.
  function SpiedBlockNoteView(props: ComponentProps<typeof actual.BlockNoteView>) {
    themeSpy(props.theme)
    return <actual.BlockNoteView {...props} />
  }
  return { ...actual, BlockNoteView: SpiedBlockNoteView }
})

// ---------------------------------------------------------------------------
// Bọc useCreateBlockNote để ghi lại MỌI lần gọi editor.replaceBlocks — canh
// đường "áp template chờ" ở describe cuối file. Ghi vào MỘT mảng
// dùng chung (không phải vi.spyOn trên một instance) vì StrictMode có thể
// double-render và tạo hơn một editor instance lúc mount — patch MỌI instance
// được useCreateBlockNote trả ra (WeakSet chặn patch trùng khi useMemo trả lại
// đúng instance cũ ở lần render sau), nên đếm được đúng tổng số lần gọi THẬT
// bất kể bao nhiêu instance đã tồn tại. Vẫn gọi hàm gốc (original) nên editor
// hoạt động đầy đủ như thật — cùng tinh thần "không mock giả, bọc thật" với
// Editor.options.test.tsx, chỉ đổi mục tiêu theo dõi.
// ---------------------------------------------------------------------------
const patchedEditors = new WeakSet<object>()
let replaceBlocksCalls: unknown[][] = []
vi.mock('@blocknote/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@blocknote/react')>()
  return {
    ...actual,
    useCreateBlockNote: (...args: Parameters<typeof actual.useCreateBlockNote>) => {
      const editor = actual.useCreateBlockNote(...args)
      if (!patchedEditors.has(editor)) {
        patchedEditors.add(editor)
        const original = editor.replaceBlocks.bind(editor)
        editor.replaceBlocks = ((...callArgs: Parameters<typeof editor.replaceBlocks>) => {
          replaceBlocksCalls.push(callArgs)
          return original(...callArgs)
        }) as typeof editor.replaceBlocks
      }
      return editor
    },
  }
})

// ---------------------------------------------------------------------------
// Mock matchMedia có thể trigger sự kiện 'change' thủ công trong test, đồng
// thời ghi lại mọi listener đã đăng ký qua addEventListener để kiểm tra cleanup.
// ---------------------------------------------------------------------------
function installMatchMediaMock(initialMatches: boolean) {
  let matches = initialMatches
  const changeListeners: Array<(event: MediaQueryListEvent) => void> = []
  const addEventListener = vi.fn((event: string, listener: (event: MediaQueryListEvent) => void) => {
    if (event === 'change') changeListeners.push(listener)
  })
  const removeEventListener = vi.fn()

  const mql = {
    get matches() {
      return matches
    },
    media: '(prefers-color-scheme: dark)',
    addEventListener,
    removeEventListener,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
  } as unknown as MediaQueryList

  window.matchMedia = vi.fn().mockReturnValue(mql)

  return {
    addEventListener,
    removeEventListener,
    triggerChange(newMatches: boolean) {
      matches = newMatches
      changeListeners.forEach((listener) => listener({ matches: newMatches } as MediaQueryListEvent))
    },
  }
}

/**
 * Dựng một `Y.XmlFragment` mới, sẵn nội dung `text` trong đúng MỘT paragraph —
 * thay cho `page.blocks`/`initialContent` (nội dung sống trong Yjs).
 * Dùng `blocksIntoFragment` (conversion.ts) thay vì dựng tay cây XML: đây chính
 * là hàm production sẽ dùng để nạp nội dung cũ vào Yjs lúc migrate,
 * nên test ở đây cũng chốt luôn đường đó còn chạy đúng.
 */
function makeFragmentWithText(text: string): Y.XmlFragment {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('document-store')
  const page = createPage('Trang test')
  page.blocks = [
    {
      ...page.blocks[0],
      content: [{ type: 'text', text, styles: {} }],
    } as Block,
  ]
  blocksIntoFragment(page.blocks, fragment)
  return fragment
}

function makeEmptyFragment(): Y.XmlFragment {
  return new Y.Doc().getXmlFragment('document-store')
}

afterEach(() => {
  vi.restoreAllMocks()
  clearPendingTemplate()
  replaceBlocksCalls = []
})

describe('Editor', () => {
  it('render nội dung khớp với fragment đã nạp sẵn (blocksIntoFragment)', async () => {
    installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const fragment = makeFragmentWithText('Xin chào BlockNote')

    render(<Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />, {
      wrapper: ThemeProvider,
    })

    expect(await screen.findByText('Xin chào BlockNote')).toBeInTheDocument()
  })

  it('theme ban đầu là dark khi matchMedia(prefers-color-scheme: dark).matches = true', async () => {
    installMatchMediaMock(true)
    const { default: Editor } = await import('./Editor')
    const fragment = makeEmptyFragment()

    render(<Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />, {
      wrapper: ThemeProvider,
    })

    await waitFor(() => {
      expect(themeSpy).toHaveBeenCalledWith('dark')
    })
  })

  it('theme ban đầu là light khi matchMedia(prefers-color-scheme: dark).matches = false', async () => {
    installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const fragment = makeEmptyFragment()

    render(<Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />, {
      wrapper: ThemeProvider,
    })

    await waitFor(() => {
      expect(themeSpy).toHaveBeenCalledWith('light')
    })
  })

  it('theme cập nhật đúng khi matchMedia bắn sự kiện change (cả 2 chiều dark <-> light)', async () => {
    const mock = installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const fragment = makeEmptyFragment()

    render(<Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />, {
      wrapper: ThemeProvider,
    })

    await waitFor(() => {
      expect(themeSpy).toHaveBeenCalledWith('light')
    })

    themeSpy.mockClear()
    mock.triggerChange(true)
    await waitFor(() => {
      expect(themeSpy).toHaveBeenCalledWith('dark')
    })

    themeSpy.mockClear()
    mock.triggerChange(false)
    await waitFor(() => {
      expect(themeSpy).toHaveBeenCalledWith('light')
    })
  })

  it('unmount: listener change được cleanup qua removeEventListener', async () => {
    const mock = installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const fragment = makeEmptyFragment()

    const { unmount } = render(
      <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />,
      { wrapper: ThemeProvider },
    )

    await waitFor(() => {
      expect(mock.addEventListener).toHaveBeenCalled()
    })
    const registeredListeners = mock.addEventListener.mock.calls
      .filter(([event]) => event === 'change')
      .map(([, listener]) => listener)
    expect(registeredListeners.length).toBeGreaterThan(0)

    unmount()

    for (const listener of registeredListeners) {
      expect(mock.removeEventListener).toHaveBeenCalledWith('change', listener)
    }
  })

  it('unmount: gỡ tên cột khỏi cotContext (vòng đời KHÁC luật — effect riêng, deps rỗng)', async () => {
    installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const fragment = makeEmptyFragment()

    setTenCotHienTai(null)
    const { unmount } = render(
      <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />,
      { wrapper: ThemeProvider },
    )

    // Lượt vẽ đầu của ProseMirror gọi `cotDecorations`, ghi tên cột (mảng
    // rỗng vì tài liệu không có bảng nào — vẫn là MỘT MẢNG, khác `null`, đủ để
    // chứng minh plugin đã chạy qua ít nhất một lượt).
    await waitFor(() => {
      expect(getTenCotHienTai()).not.toBeNull()
    })

    unmount()
    expect(getTenCotHienTai()).toBeNull()
  })

  it('gõ nội dung vào editor ghi thẳng vào Y.XmlFragment (không còn onChange, CRDT tự hội tụ)', async () => {
    installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const user = userEvent.setup()
    const fragment = makeEmptyFragment()

    const { container } = render(
      <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />,
      { wrapper: ThemeProvider },
    )

    const editable = container.querySelector('[contenteditable="true"]') as HTMLElement
    expect(editable).toBeTruthy()

    await user.click(editable)
    await user.type(editable, 'Nội dung mới')

    await waitFor(() => {
      const blocks = fragmentToBlocks(fragment)
      const hasTypedText = blocks.some((block: { content?: unknown }) =>
        JSON.stringify(block.content ?? '').includes('Nội dung mới'),
      )
      expect(hasTypedText).toBe(true)
    })
  })

  it('gõ "/" hiện cả slash-menu item mặc định lẫn 2 item custom (Sơ đồ Mermaid, Biểu đồ)', async () => {
    installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const user = userEvent.setup()
    const fragment = makeEmptyFragment()

    const { container } = render(
      <Editor fragment={fragment} provider={null} userName="Tab test" userColor="#ff0000" />,
      { wrapper: ThemeProvider },
    )

    const editable = container.querySelector('[contenteditable="true"]') as HTMLElement
    await user.click(editable)
    await user.type(editable, '/')

    // Nhãn mục mặc định đọc từ `viDictionary` — chính dictionary mà component
    // này truyền vào `useCreateBlockNote` — thay vì hardcode chuỗi.
    expect(await screen.findByText(viDictionary.slash_menu.heading.title)).toBeInTheDocument()
    expect(await screen.findByText('Sơ đồ Mermaid')).toBeInTheDocument()
    expect(await screen.findByText('Biểu đồ')).toBeInTheDocument()
  })
})

/** Tổng số lần replaceBlocks thật sự chạy, cộng dồn qua MỌI editor instance đã tạo. */
function tongSoLanGoiReplaceBlocks(): number {
  return replaceBlocksCalls.length
}

// ---------------------------------------------------------------------------
// Effect áp template chờ (Editor.tsx, sau useCreateBlockNote) là
// phần rủi ro nhất của cả tính năng — nó có thể GHI ĐÈ nội dung người dùng nếu
// lưới an toàn "chỉ ghi khi tài liệu rỗng" hỏng. `templatePending.test.ts` chỉ
// canh hàm bridge thuần (không dựng Editor thật); ba ca dưới đây canh đúng
// hiệu ứng phụ THẬT trên một editor thật.
// ---------------------------------------------------------------------------
describe('Editor — áp template chờ khi mount (bridge templatePending)', () => {
  it('tài liệu rỗng + có pending khớp trang → replaceBlocks được gọi với đúng block của template', async () => {
    installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const fragment = makeEmptyFragment()
    setPendingTemplate('trang-1', 'bao-gia')

    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        pageId="trang-1"
      />,
      { wrapper: ThemeProvider },
    )

    await waitFor(() => {
      expect(tongSoLanGoiReplaceBlocks()).toBe(1)
    })
    const template = getTemplate('bao-gia')
    expect(template).toBeDefined()
    // callArgs = [document hiện tại, blocks mới] — chỉ blocks mới (tham số
    // thứ hai) là thứ cần khớp đúng nội dung template.
    const [, blocksMoi] = replaceBlocksCalls[0]
    expect(blocksMoi).toEqual(template?.build())
  })

  it('tài liệu ĐÃ có nội dung → replaceBlocks KHÔNG được gọi, không đè bài viết của người dùng', async () => {
    installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const fragment = makeFragmentWithText('Nội dung đã có sẵn')
    setPendingTemplate('trang-2', 'bao-gia')

    render(
      <Editor
        fragment={fragment}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        pageId="trang-2"
      />,
      { wrapper: ThemeProvider },
    )

    // Chờ tới khi tài liệu render xong (bằng chứng effect đã có cơ hội chạy —
    // mount và effect đầu tiên nằm trong cùng một lượt commit) rồi mới khẳng
    // định replaceBlocks không hề được gọi.
    await screen.findByText('Nội dung đã có sẵn')
    expect(tongSoLanGoiReplaceBlocks()).toBe(0)
  })

  it('StrictMode double-invoke effect vẫn chỉ áp template ĐÚNG MỘT LẦN', async () => {
    installMatchMediaMock(false)
    const { default: Editor } = await import('./Editor')
    const fragment = makeEmptyFragment()
    setPendingTemplate('trang-3', 'bao-gia')

    render(
      <StrictMode>
        <Editor
          fragment={fragment}
          provider={null}
          userName="Tab test"
          userColor="#ff0000"
          pageId="trang-3"
        />
      </StrictMode>,
      { wrapper: ThemeProvider },
    )

    await waitFor(() => {
      expect(tongSoLanGoiReplaceBlocks()).toBeGreaterThan(0)
    })
    // Không phải 2, dù StrictMode thật sự chạy effect body hai lần (đã tự
    // kiểm bằng console.log tạm thời lúc viết ca này — không giữ lại trong
    // code). Lượt thứ hai bị chặn bởi MỘT TRONG HAI lưới, tuỳ thời điểm: hoặc
    // `takePendingTemplate` đã tiêu thụ pending ở lượt đầu nên lượt hai thấy
    // null và thoát ngay; hoặc nếu lượt đầu đã kịp `replaceBlocks` thì tài
    // liệu không còn "rỗng" nữa, lưới `rong` chặn lượt hai lại. Test này cố
    // tình không phân biệt cơ chế nào — điều cần đúng là kết quả người dùng
    // thấy: không bao giờ bị áp template hai lần.
    expect(tongSoLanGoiReplaceBlocks()).toBe(1)
  })
})
