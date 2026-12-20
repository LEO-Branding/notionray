import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Y from 'yjs'
import Editor from '../components/Editor'
import { ThemeProvider } from '../theme/ThemeProvider'
import { blocksIntoFragment } from '../collab/conversion'
import { createPage } from '../models/factory'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { dungNgonNgu } from '../test/ngonNgu'
import { PageLinkInline } from './PageLinkSpec'
import { clearPageLinkContext, setPageLinkContext } from './pageLinkBridge'
import { MermaidBlockSpec } from './MermaidBlockSpec'
import { ChartBlockSpec } from './ChartBlockSpec'
import { createCodeBlockToolbar, type CodeBlockToolbar } from './codeBlockToolbar'
import { reportHighlighterFailure, setHighlighterErrorHandler } from './highlighterError'
import { taoMenuChon } from './cot/chonMenu'
import { rowLabel } from './blocks/rowLabel'
import { SUPPORTED_CODE_LANGUAGES } from './codeLanguages'
import type { Block } from '../models/types'

// Chrome của editor ở UI tiếng Anh: không còn chữ Việt, không lộ tên khoá catalog.

installBlocknotePolyfills()
installDefaultMatchMedia()

const KY_TU_VIET =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
const TEN_KHOA = /\beditor\.[a-zA-Z]/

function sach(chu: string, nhan = chu) {
  expect(chu, nhan).not.toMatch(KY_TU_VIET)
  expect(chu, nhan).not.toMatch(TEN_KHOA)
}

/** Mọi chữ người dùng thấy hoặc máy đọc được trong một cây DOM. */
function chuCuaCay(goc: Element): string {
  const ra: string[] = [goc.textContent ?? '']
  for (const e of [goc, ...goc.querySelectorAll('*')]) {
    for (const a of ['aria-label', 'title', 'placeholder']) {
      const v = e.getAttribute(a)
      if (v) ra.push(v)
    }
  }
  return ra.join(' | ')
}

beforeEach(() => dungNgonNgu('en'))
afterEach(async () => {
  clearPageLinkContext()
  setHighlighterErrorHandler(null)
  await dungNgonNgu('vi')
})

describe('PageLinkInline ở UI tiếng Anh', () => {
  const link = (pageId: string) => (
    <PageLinkInline inlineContent={{ type: 'pageLink', props: { pageId } }} />
  )

  it('trang đã xoá', () => {
    setPageLinkContext({ getPages: () => [], subscribe: () => () => {}, navigate: () => {} })
    const { container } = render(link('x'))
    sach(chuCuaCay(container))
    expect(container.textContent).toBe('Page deleted')
  })

  it('trang chưa đặt tên', () => {
    setPageLinkContext({
      getPages: () => [{ id: 'p1', title: '' }],
      subscribe: () => () => {},
      navigate: () => {},
    })
    const { container } = render(link('p1'))
    sach(chuCuaCay(container))
    expect(container.textContent).toBe('Untitled page')
  })

  it('công khai nhưng chưa chia sẻ, và công khai không tra được', () => {
    setPageLinkContext({
      getPages: () => [{ id: 'p1', title: 'Guide' }],
      subscribe: () => () => {},
      navigate: () => {},
      mode: 'public',
    })
    const a = render(link('p1'))
    sach(chuCuaCay(a.container))
    expect(a.container.querySelector('[title]')?.getAttribute('title')).toBe('This page is not shared publicly')
    a.unmount()
    const b = render(link('khac'))
    expect(b.container.textContent).toBe('Private page')
  })
})

describe('block rỗng ở UI tiếng Anh', () => {
  it('Mermaid và Chart rỗng', () => {
    const props = (source: string) => ({ block: { props: { source } }, editor: { updateBlock: vi.fn() } })
    const m = render(<MermaidBlockSpec {...(props('') as unknown as ComponentProps<typeof MermaidBlockSpec>)} />)
    sach(chuCuaCay(m.container))
    expect(screen.getByTestId('mermaid-empty').textContent).toContain('Empty diagram')
    m.unmount()
    const c = render(<ChartBlockSpec {...(props('') as unknown as ComponentProps<typeof ChartBlockSpec>)} />)
    sach(chuCuaCay(c.container))
    expect(screen.getByTestId('chart-empty').textContent).toContain('Empty chart')
  })
})

describe('toolbar code block ở UI tiếng Anh', () => {
  let toolbar: CodeBlockToolbar | undefined
  afterEach(() => toolbar?.destroy())

  it('nút, popover và thông báo chép', async () => {
    const writeClipboard = vi.fn().mockResolvedValue(undefined)
    let code = ''
    toolbar = createCodeBlockToolbar({
      languages: SUPPORTED_CODE_LANGUAGES,
      language: 'python',
      getCode: () => code,
      onLanguageChange: vi.fn(),
      writeClipboard,
    })
    document.body.appendChild(toolbar.element)
    const trigger = toolbar.element.querySelector<HTMLButtonElement>('.code-lang-trigger')!
    const copy = toolbar.element.querySelector<HTMLButtonElement>('.code-copy-button')!
    sach(chuCuaCay(toolbar.element))
    expect(trigger.getAttribute('aria-label')).toBe('Language: Python')

    fireEvent.click(copy)
    sach(chuCuaCay(toolbar.element), 'khi không có mã')
    expect(toolbar.element.querySelector('.code-toolbar-status')?.textContent).toBe('No code to copy')

    code = 'print(1)'
    fireEvent.click(copy)
    await waitFor(() => expect(copy.getAttribute('aria-label')).toBe('Code copied'))
    sach(chuCuaCay(toolbar.element), 'sau khi chép')

    fireEvent.click(trigger)
    const popover = document.body.querySelector('.code-lang-popover')!
    sach(chuCuaCay(popover), 'popover')
    const search = popover.querySelector<HTMLInputElement>('.code-lang-search')!
    fireEvent.input(search, { target: { value: 'zzzzzz' } })
    sach(chuCuaCay(popover), 'popover không khớp')
    expect(popover.querySelector('.code-lang-empty')?.textContent).toBe('No matching language')
  })

  it('tên hiển thị ngôn ngữ không còn chữ Việt', () => {
    for (const [id, { name }] of Object.entries(SUPPORTED_CODE_LANGUAGES)) sach(name, id)
  })
})

describe('thông báo, menu chọn và nhãn hàng ở UI tiếng Anh', () => {
  it('reportHighlighterFailure', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const toast = vi.fn()
    setHighlighterErrorHandler(toast)
    reportHighlighterFailure(new Error('x'))
    sach(String(toast.mock.calls[0][0]))
    expect(String(toast.mock.calls[0][0])).toMatch(/reload/i)
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/^[\x20-\x7e]+$/), expect.anything())
    vi.restoreAllMocks()
  })

  it('taoMenuChon gắn nhãn listbox bằng tiếng Anh', () => {
    const menu = taoMenuChon({
      luaChon: ['A', 'B'],
      giaTriHienTai: () => 'A',
      onChon: vi.fn(),
      neo: () => new DOMRect(0, 0, 10, 10),
    })
    menu.mo(false)
    const popover = document.querySelector('.cot-chon-popover')!
    sach(chuCuaCay(popover))
    expect(popover.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('Value for cell')
    menu.dong()
  })

  it('rowLabel hàng chưa đặt tên', () => {
    sach(rowLabel('', 3))
    expect(rowLabel('', 3)).toBe('unnamed, position 3')
    expect(rowLabel(' Việc ', 3)).toBe('Việc')
  })
})

describe('side menu ở UI tiếng Anh', () => {
  it('"Chuyển thành" và "Nhân đôi" đọc theo ngôn ngữ', async () => {
    const user = userEvent.setup()
    const page = createPage('T')
    page.blocks = [{ ...page.blocks[0], id: 'k0', content: [{ type: 'text', text: 'Một', styles: {} }], children: [] } as Block]
    const doc = new Y.Doc()
    const fragment = doc.getXmlFragment('document-store')
    blocksIntoFragment(page.blocks, fragment)
    const view = render(
      <Editor fragment={fragment} provider={null} userName="Tab" userColor="#ff0000" />,
      { wrapper: ThemeProvider },
    )
    const block = await waitFor(() => {
      const el = view.container.querySelector<HTMLElement>(
        '.bn-editor > .bn-block-group > [data-node-type="blockOuter"] > [data-node-type="blockContainer"]',
      )
      expect(el).toBeTruthy()
      return el!
    })
    document.elementsFromPoint = () => [block]
    fireEvent.mouseMove(block, { clientX: 0, clientY: 0 })
    const handle = await waitFor(() => {
      const b = document.querySelector('[data-test="dragHandle"]')?.closest('button')
      expect(b).toBeTruthy()
      return b as HTMLButtonElement
    })
    await user.click(handle)
    const menu = await waitFor(() => {
      const m = document.querySelector<HTMLElement>('.bn-drag-handle-menu')
      expect(m).toBeTruthy()
      return m!
    })
    const nhan = Array.from(menu.querySelectorAll('[role="menuitem"]')).map((i) => i.textContent?.trim() ?? '')
    expect(nhan).toContain('Turn into')
    expect(nhan).toContain('Duplicate')
    for (const n of nhan) sach(n)
  })
})
