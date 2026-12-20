import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { installBlocknotePolyfills } from '../test/blocknoteJsdomPolyfills'
import { schema } from './schema'

// ---------------------------------------------------------------------------
// MỐI NỐI GIỮA HAI ĐẦU CỦA TÍNH NĂNG TÔ MÀU — chỗ duy nhất kiểm cả chuỗi
// `codeBlockOptions.createHighlighter` → `lazyShikiPlugin` → decoration → CSS.
//
// VÌ SAO PHẢI CÓ RIÊNG FILE NÀY: hai đầu đã có test, nhưng KHÔNG đầu nào chạm
// đầu kia.
//   - `codeBlockHighlighter.test.ts` chỉ khẳng định màu khớp `/^var\(--shiki-/`
//     — TIỀN TỐ, không phải tên đầy đủ.
//   - `codeBlock.css.test.ts` chỉ khẳng định TẬP KHOÁ giữa 4 khối theme bằng
//     nhau — đổi tên đồng loạt thì 4 tập vẫn bằng nhau.
// Không ai hỏi: tên biến Shiki PHÁT RA có nằm trong tập tên CSS KHAI không.
// Mutation đã đo thật: đổi nhất quán `--shiki-token-keyword` thành
// `--shiki-token-kw` ở cả 8 chỗ khai làm MỌI từ khoá mất màu ở CẢ sáng lẫn tối,
// mà 56/56 test cũ vẫn xanh.
//
// Test này cũng là chỗ duy nhất chứng minh `createHighlighter` thật sự sinh ra
// decoration trong một editor THẬT — trước đó mắt xích đó hoàn toàn không được
// khẳng định ở đâu.
// ---------------------------------------------------------------------------

installBlocknotePolyfills()

const DIR = path.dirname(fileURLToPath(import.meta.url))

/** Tập tên biến `--shiki-*` được KHAI trong CSS của app (cả hai file đều có phần). */
const DECLARED = new Set(
  ['codeBlock.css', 'blocknote-overrides.css']
    .map((name) => path.join(DIR, name))
    .filter((file) => existsSync(file))
    .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/(--shiki-[\w-]+)\s*:/g)])
    .map((match) => match[1]),
)

interface Mounted {
  editor: ReturnType<typeof mountEditor>['editor']
  unmount: () => void
}

function mountEditor(code: string, language: string) {
  const editor = BlockNoteEditor.create({
    schema,
    initialContent: [{ type: 'codeBlock', props: { language }, content: code }],
  })
  const host = document.createElement('div')
  document.body.appendChild(host)
  editor.mount(host)
  return { editor, host }
}

/**
 * Chờ Shiki nạp xong grammar rồi vẽ decoration.
 *
 * Không dùng số nhịp cố định: `createHighlighter` → `import()` engine → nạp
 * grammar → `refresh()` dispatch transaction là một chuỗi promise dài và số
 * nhịp của nó là chi tiết cài đặt của thư viện. Poll tới khi thấy span màu là
 * cách duy nhất không mong manh.
 */
async function waitForHighlight(host: HTMLElement): Promise<HTMLElement[]> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const spans = [...host.querySelectorAll<HTMLElement>('span[style*="--shiki-"]')]
    if (spans.length > 0) return spans
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  return []
}

let mounted: Mounted | undefined

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  document.body.replaceChildren()
})

describe('tô màu cú pháp — mối nối schema → Shiki → CSS', () => {
  it('mọi biến màu Shiki phát ra đều được CSS của app khai', async () => {
    const { editor, host } = mountEditor('Write-Host "xin chào" -ForegroundColor Green', 'powershell')
    mounted = { editor, unmount: () => (editor.unmount(), host.remove()) }

    const spans = await waitForHighlight(host)
    // Vế này bắt đứt gãy ở nửa ĐẦU chuỗi: createHighlighter không được gọi,
    // import() hỏng, hay plugin không gắn — tất cả đều ra 0 span.
    expect(spans.length, 'không có span màu nào: mắt xích tô màu đã đứt').toBeGreaterThan(0)

    const emitted = new Set(
      spans.flatMap((span) => [...span.style.color.matchAll(/(--shiki-[\w-]+)/g)].map((m) => m[1])),
    )
    expect(emitted.size, 'span có mặt nhưng không dùng biến CSS nào').toBeGreaterThan(0)

    // Vế này bắt đứt gãy ở nửa SAU: đổi tên biến trong CSS mà quên phía Shiki
    // (hoặc ngược lại) thì token rơi về màu kế thừa — lỗi CHỈ thấy bằng mắt.
    const missing = [...emitted].filter((name) => !DECLARED.has(name))
    expect(missing, `biến Shiki phát ra nhưng CSS không khai: ${missing.join(', ')}`).toEqual([])
  }, 20_000)
})
