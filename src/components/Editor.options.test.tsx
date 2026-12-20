import { afterEach, describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import * as Y from 'yjs'
import type { BlockNoteEditor } from '@blocknote/core'
import { ThemeProvider } from '../theme/ThemeProvider'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'
import { createNotionPasteEvent } from '../test/notionClipboardFixture'
import { reportHighlighterFailure } from '../blocknote/highlighterError'
// uploadFile giờ là prop tiêm vào (không còn import tĩnh trong Editor.tsx) —
// test tự wire hàm thật của app, giống Main.tsx, để ca "upload lỗi" bên dưới
// vẫn đi qua đúng đường đọc localStorage của fileUpload.ts.
import { uploadFile } from '../files/fileUpload'
import { dungNgonNgu } from '../test/ngonNgu'

installBlocknotePolyfills()
installDefaultMatchMedia()

// Bọc useCreateBlockNote để BẮT editor thật mà Editor.tsx tạo ra — settings của
// editor là nơi duy nhất kiểm chứng được option `tables` đã đi tới đích (không
// có prop/DOM nào lộ nó ra ngoài). Vẫn gọi bản thật nên editor render đầy đủ,
// test không assert lên mock.
const createdEditors: BlockNoteEditor[] = []
vi.mock('@blocknote/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@blocknote/react')>()
  return {
    ...actual,
    useCreateBlockNote: (...args: Parameters<typeof actual.useCreateBlockNote>) => {
      const editor = actual.useCreateBlockNote(...args)
      if (!createdEditors.includes(editor)) createdEditors.push(editor)
      return editor
    },
  }
})

// Import SAU vi.mock để Editor nhận bản @blocknote/react đã bọc.
const { default: Editor } = await import('./Editor')

function renderEditor(
  extraProps: {
    onUploadError?: (message: string) => void
    uploadFile?: (file: File) => Promise<string>
  } = {},
) {
  const doc = new Y.Doc()
  render(
    <ThemeProvider>
      <Editor
        fragment={doc.getXmlFragment('document-store')}
        provider={null}
        userName="Tab test"
        userColor="#ff0000"
        {...extraProps}
      />
    </ThemeProvider>,
  )
  expect(createdEditors.length).toBeGreaterThan(0)
  return createdEditors[createdEditors.length - 1]
}

describe('Editor — option truyền vào useCreateBlockNote', () => {
  it('bật đủ 4 tính năng table (splitCells, headers, màu nền/chữ ô) trên editor thật', () => {
    expect(renderEditor().settings.tables).toEqual({
      splitCells: true,
      headers: true,
      cellBackgroundColor: true,
      cellTextColor: true,
    })
  })

  it('KHÔNG truyền prop uploadFile → option undefined (BlockNote tắt hẳn upload UI)', () => {
    // Trang công khai render Editor mà không có khoá API nào — mọi đường upload
    // phải tắt, không được rơi vào hàm đọc localStorage.
    expect(renderEditor().uploadFile).toBeUndefined()
  })

  it('truyền prop uploadFile → option gọi đúng hàm đó', async () => {
    const goi = vi.fn(async () => '/api/files/abc')
    const editor = renderEditor({ uploadFile: goi })
    await (editor.uploadFile as (f: File) => Promise<string>)(new File(['x'], 'a.png'))
    expect(goi).toHaveBeenCalledTimes(1)
  })

  it('uploadFile ném → onUploadError nhận message rồi lỗi vẫn được ném tiếp', async () => {
    const onUploadError = vi.fn()
    const editor = renderEditor({
      onUploadError,
      uploadFile: async () => {
        throw new Error('Hết dung lượng lưu trữ.')
      },
    })
    await expect(
      (editor.uploadFile as (f: File) => Promise<string>)(new File(['x'], 'a.png')),
    ).rejects.toThrow('Hết dung lượng lưu trữ.')
    expect(onUploadError).toHaveBeenCalledWith('Hết dung lượng lưu trữ.')
  })

  it('upload lỗi (đường thật của app) → message tiếng Việt được báo qua onUploadError RỒI mới rethrow', async () => {
    // BlockNote NUỐT lỗi upload (paste/drop gọi uploadFile không await/.catch;
    // FilePanel bare-catch chỉ hiện chuỗi tĩnh 3 giây) — toast của app qua
    // onUploadError là đường duy nhất đưa lý do thật tới người dùng. Ca thật:
    // máy chưa có API key (trạng thái mặc định) dán ảnh vào. Truyền `uploadFile`
    // thật của app (như Main.tsx làm) để bài test còn chứng minh được đường đọc
    // localStorage của fileUpload.ts, dù giờ nó không còn được Editor tự import.
    localStorage.clear()
    const onUploadError = vi.fn()
    const editor = renderEditor({ onUploadError, uploadFile })
    await expect(
      (editor.uploadFile as (f: File) => Promise<string>)(
        new File(['x'], 'a.png', { type: 'image/png' }),
      ),
    ).rejects.toThrow()
    expect(onUploadError).toHaveBeenCalledTimes(1)
    expect(onUploadError.mock.calls[0][0]).toContain('Đồng bộ')
  })

  it('lỗi bộ tô màu cú pháp cũng đi ra toast, không chỉ nằm trong console', () => {
    // `createHighlighter` là hằng cấp module trong schema.ts nên không thấy props
    // React — `highlighterError.ts` là cầu nối duy nhất. Không đăng ký ở đây thì
    // toàn bộ mắt xích báo tin đứt ở đoạn cuối và lỗi lại im lặng như cũ.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onUploadError = vi.fn()
    renderEditor({ onUploadError })

    reportHighlighterFailure(new Error('chunk 404'))

    expect(onUploadError).toHaveBeenCalledOnce()
    expect(onUploadError.mock.calls[0][0]).toMatch(/tải lại/i)
  })

  it('ưu tiên text/html của Notion: text/plain hỏng hoàn toàn vẫn ra đúng', () => {
    // Bằng chứng đanh nhất cho `prioritizeMarkdownOverHTML: false`. `text/plain`
    // bị đầu độc thành một dòng rác không còn tí cú pháp markdown nào; nếu nhánh
    // markdown còn được chọn thì tài liệu sẽ chỉ có đúng một paragraph rác. Ra
    // đủ heading + codeBlock + 2 bullet nghĩa là `text/html` đã thắng.
    const editor = renderEditor()
    editor.prosemirrorView!.dom.dispatchEvent(
      createNotionPasteEvent({ plainText: 'RÁC KHÔNG PHẢI MARKDOWN' }),
    )

    const types = editor.document.map((block) => block.type)
    expect(types).toContain('codeBlock')
    expect(types.filter((type) => type === 'bulletListItem')).toHaveLength(2)
    expect(JSON.stringify(editor.document)).not.toContain('RÁC KHÔNG PHẢI MARKDOWN')
  })

  it('HTML parse ra rỗng thì vẫn giữ được chữ, không mất trắng cú dán', () => {
    // Ca hỏng thật của `ExportManager.pasteHTML`: `n && view?.pasteHTML(n)` —
    // HTML không ra block nào thì bỏ qua lặng lẽ, mà `preventDefault()` đã chạy
    // nên trình duyệt cũng không dán hộ. Chạy trên editor THẬT vì đây là điều
    // duy nhất unit test với editor giả không chứng minh được: rằng chuỗi HTML
    // này thật sự khiến thư viện không tạo block nào.
    const editor = renderEditor()
    const before = JSON.stringify(editor.document)

    editor.prosemirrorView!.dom.dispatchEvent(
      createNotionPasteEvent({ html: '<meta charset="utf-8">', plainText: 'chữ phải còn lại' }),
    )

    expect(JSON.stringify(editor.document), 'tài liệu không đổi = cú dán mất trắng').not.toBe(before)
    expect(JSON.stringify(editor.document)).toContain('chữ phải còn lại')
  })

  it('dán clipboard THẬT của Notion (CRLF) ra code block + đủ 2 bullet', () => {
    // Test END-TO-END của `pasteHandler`, chạy trên editor thật đã mount: bắn
    // đúng sự kiện `paste` mà trình duyệt bắn, với đúng nội dung clipboard đã bắt
    // được từ notion.com. Đây là chỗ DUY NHẤT chứng minh option `pasteHandler` đã
    // tới được thư viện — `pasteHandler` không được lưu lại trên editor
    // (`extensions.ts` tiêu thụ thẳng vào ProseMirror plugin), nên không có
    // thuộc tính nào để assert như `settings.tables` ở trên.
    //
    // Trước khi có bản vá, cùng sự kiện này cho ra: KHÔNG có codeBlock (3
    // paragraph chứa nguyên văn dấu backtick) và chỉ 1 bulletListItem (mục cuối,
    // dòng duy nhất không có `\r` ở đuôi).
    const editor = renderEditor()
    editor.prosemirrorView!.dom.dispatchEvent(createNotionPasteEvent())

    const types = editor.document.map((block) => block.type)
    expect(types).toContain('codeBlock')
    expect(types.filter((type) => type === 'bulletListItem')).toHaveLength(2)
    // Không còn backtick lọt ra thành text thường ở bất kỳ block nào.
    expect(JSON.stringify(editor.document)).not.toContain('```')
  })
})

describe('Editor — từ điển BlockNote theo ngôn ngữ giao diện', () => {
  afterEach(() => dungNgonNgu('vi'))

  it('en → slash menu tiếng Anh, vi → không phải tiếng Anh', async () => {
    await dungNgonNgu('en')
    expect(renderEditor().dictionary.slash_menu.heading.title).toBe('Heading 1')
    await dungNgonNgu('vi')
    expect(renderEditor().dictionary.slash_menu.heading.title).not.toBe('Heading 1')
  })
})
