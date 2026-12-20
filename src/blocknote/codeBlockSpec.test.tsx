import { afterEach, describe, expect, it, vi } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { schema } from './schema'

// Mount editor THẬT (ProseMirror) chứ không gọi thẳng `render`: điều đáng nghi
// ngờ nhất ở lớp bọc này không phải "DOM có đúng không" mà là "ProseMirror có
// để yên cho thanh công cụ sống không".
installBlocknotePolyfills()

/**
 * Kiểu editor được SUY RA từ `BlockNoteEditor.create`, không viết tay.
 * `BlockNoteEditor<typeof schema.blockSchema>` viết tay trông tương đương nhưng
 * TS coi hai bên là hai type khác nhau (schema tự tham chiếu qua `render`), và
 * lỗi báo ra là một trang dài không đọc nổi.
 */
function createCodeBlockEditor(code: string, language: string) {
  return BlockNoteEditor.create({
    schema,
    initialContent: [
      {
        type: 'codeBlock',
        props: { language },
        content: code,
      },
    ],
  })
}

interface Mounted {
  editor: ReturnType<typeof createCodeBlockEditor>
  host: HTMLElement
  codeBlock: HTMLElement
  toolbar: HTMLElement
  unmount: () => void
}

function mountCodeBlock(code = 'Get-Date', language = 'powershell'): Mounted {
  const editor = createCodeBlockEditor(code, language)
  const host = document.createElement('div')
  document.body.appendChild(host)
  editor.mount(host)

  const codeBlock = host.querySelector<HTMLElement>('[data-content-type="codeBlock"]')!
  expect(codeBlock, 'phải render code block').not.toBeNull()

  return {
    editor,
    host,
    codeBlock,
    toolbar: codeBlock.querySelector<HTMLElement>('.code-block-toolbar')!,
    unmount: () => {
      editor.unmount()
      host.remove()
    },
  }
}

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('codeBlockSpec — lớp bọc thay <select> gốc', () => {
  it('nodeView không còn <select>, có thanh công cụ, và nó nằm NGOÀI vùng gõ', () => {
    mounted = mountCodeBlock()

    expect(mounted.codeBlock.querySelector('select')).toBeNull()
    expect(mounted.toolbar).not.toBeNull()

    // Thanh công cụ phải nằm trong `selectWrapper` của BlockNote (con trực tiếp
    // của block, contentEditable=false) — KHÔNG nằm trong `<pre>`, tức vùng
    // ProseMirror coi là nội dung. Đặt nhầm chỗ thì mỗi cú bấm là một lần đặt
    // caret vào giữa mã.
    //
    // Kiểm bằng CẤU TRÚC chứ không bằng `[contenteditable="false"]`: jsdom
    // không cài đặt contenteditable, `el.contentEditable = 'false'` của thư viện
    // không sinh ra attribute nào để selector khớp.
    expect(mounted.toolbar.parentElement!.parentElement).toBe(mounted.codeBlock)
    expect(mounted.codeBlock.querySelector('pre')!.contains(mounted.toolbar)).toBe(false)
  })

  it('chọn ngôn ngữ khác thì props.language của block ĐỔI THẬT', () => {
    // Đây là mắt xích duy nhất giữa UI tự dựng và dữ liệu. Test đơn vị của thanh
    // công cụ chỉ chứng minh nó GỌI callback; ca này chứng minh callback được
    // nối vào `editor.updateBlock` đúng block.
    mounted = mountCodeBlock()
    mounted.toolbar.querySelector<HTMLButtonElement>('.code-lang-trigger')!.click()

    document.body
      .querySelector<HTMLElement>('.code-lang-option[data-language="python"]')!
      .click()

    const [block] = mounted.editor.document
    expect((block.props as { language: string }).language).toBe('python')
  })

  it('nút chép lấy đúng mã trong block', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    // jsdom không có `navigator.clipboard`; định nghĩa hẳn property vì nó
    // read-only trên Navigator.
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    mounted = mountCodeBlock('Write-Host "xin chào"')
    mounted.toolbar.querySelector<HTMLButtonElement>('.code-copy-button')!.click()
    await Promise.resolve()
    await Promise.resolve()

    expect(writeText).toHaveBeenCalledWith('Write-Host "xin chào"')
  })

  it('phím trên thanh công cụ KHÔNG lọt vào ProseMirror', () => {
    // Code block của BlockNote khai phím tắt Enter (chèn "\n" vào mã). Nút bấm
    // nằm trong `view.dom`, nên nếu không có `stopEvent`, Enter khi focus đang ở
    // nút chép sẽ đi thẳng vào `keyboardShortcuts` và sửa MÃ NGUỒN của người
    // dùng. `eventBelongsToView` của prosemirror-view hỏi đúng `stopEvent` đó.
    mounted = mountCodeBlock('mot dong')
    const [block] = mounted.editor.document
    mounted.editor.setTextCursorPosition(block, 'end')

    const copyButton = mounted.toolbar.querySelector<HTMLButtonElement>('.code-copy-button')!
    copyButton.focus()
    copyButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    const [after] = mounted.editor.document
    expect(after.content).toEqual([{ type: 'text', text: 'mot dong', styles: {} }])
  })

  it('HTML nội bộ (đường copy block ra clipboard) vẫn dùng <select> gốc, không có thanh công cụ', async () => {
    // Lớp bọc chỉ chạm nhánh `renderType === 'nodeView'`. Nhánh `'dom'` là thứ
    // BlockNote dùng khi COPY block — ở đó nút bấm là rác, và giữ nguyên bản gốc
    // nghĩa là dữ liệu clipboard không đổi một byte so với trước.
    const editor = BlockNoteEditor.create({ schema })
    const html = await editor.blocksToFullHTML([
      { type: 'codeBlock', props: { language: 'python' }, content: 'x = 1' },
    ])

    expect(html).toContain('<select')
    expect(html).not.toContain('code-block-toolbar')
  })

  it('unmount editor thì popover không mồ côi lại ở body', () => {
    mounted = mountCodeBlock()
    mounted.toolbar.querySelector<HTMLButtonElement>('.code-lang-trigger')!.click()
    expect(document.body.querySelector('.code-lang-popover')).not.toBeNull()

    mounted.unmount()
    mounted = undefined

    // `destroy` của nodeView phải chạy tới `toolbar.destroy()`. Không có nó,
    // mỗi lần đổi trang để lại một popover ẩn trong body.
    expect(document.body.querySelector('.code-lang-popover')).toBeNull()
  })
})
