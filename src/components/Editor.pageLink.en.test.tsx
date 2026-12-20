import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import * as Y from 'yjs'
import type { ReactNode } from 'react'
import { ThemeProvider } from '../theme/ThemeProvider'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import { clearPageLinkContext, setPageLinkContext } from '../blocknote/pageLinkBridge'

installBlocknotePolyfills()
installDefaultMatchMedia()

// Lấy getItems của menu "@" và editor thật mà Editor tạo ra; vẫn render bản thật cho mọi thứ khác.
const bat = vi.hoisted(() => ({
  getItems: {} as Record<string, (query: string) => Promise<unknown[]>>,
  editors: [] as { uploadFile?: (f: File) => Promise<string> }[],
}))
vi.mock('@blocknote/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@blocknote/react')>()
  return {
    ...actual,
    useCreateBlockNote: (...args: Parameters<typeof actual.useCreateBlockNote>) => {
      const editor = actual.useCreateBlockNote(...args)
      if (!bat.editors.includes(editor as never)) bat.editors.push(editor as never)
      return editor
    },
    SuggestionMenuController: (props: { triggerCharacter: string; getItems: (q: string) => Promise<unknown[]> }) => {
      bat.getItems[props.triggerCharacter] = props.getItems
      return null
    },
  }
})

const { default: Editor } = await import('./Editor')

function Boc({ children }: { children: ReactNode }) {
  return <ThemeProvider>{children}</ThemeProvider>
}

beforeEach(() => dungNgonNgu('en'))
afterEach(async () => {
  clearPageLinkContext()
  await dungNgonNgu('vi')
})

function dungEditor(extra: { onUploadError?: (m: string) => void; uploadFile?: (f: File) => Promise<string> } = {}) {
  const doc = new Y.Doc()
  render(
    <Editor fragment={doc.getXmlFragment('document-store')} provider={null} userName="Tab" userColor="#ff0000" {...extra} />,
    { wrapper: Boc },
  )
  return bat.editors[bat.editors.length - 1]
}

describe('Editor ở UI tiếng Anh', () => {
  it('mục page-link của menu @ có nhóm và chú thích tiếng Anh, trang chưa đặt tên đọc được', async () => {
    dungEditor()
    setPageLinkContext({
      getPages: () => [
        { id: 'p1', title: '' },
        { id: 'p2', title: 'Plans', icon: '🚀' },
      ],
      subscribe: () => () => {},
      navigate: () => {},
    })
    const muc = (await bat.getItems['@']('')) as { title: string; subtext: string; group: string }[]
    expect(muc.map((m) => m.title)).toEqual(['Untitled page', 'Plans'])
    for (const m of muc) {
      expect(m.group).toBe('Page')
      expect(m.subtext).toBe('Link to a page')
      khangDinhKhongConViet(m.title + m.subtext + m.group)
    }
  })

  it('upload ném giá trị không phải Error: báo câu tiếng Anh, rồi vẫn ném tiếp', async () => {
    const onUploadError = vi.fn()
    const editor = dungEditor({
      onUploadError,
      uploadFile: async () => {
        throw 'boom'
      },
    })
    await expect(editor.uploadFile!(new File(['x'], 'a.png'))).rejects.toBe('boom')
    expect(onUploadError).toHaveBeenCalledWith('File upload failed.')
  })
})
