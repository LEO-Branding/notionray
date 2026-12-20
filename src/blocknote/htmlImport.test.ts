import { describe, expect, it } from 'vitest'
import { htmlImportEditor, importHtmlToBlocks, sanitizeImportedHtml } from './htmlImport'

describe('sanitizeImportedHtml', () => {
  it('xoá <script> nhưng giữ nội dung lành', () => {
    const out = sanitizeImportedHtml('<p>an toàn</p><script>window.__x = 1</script>')
    expect(out).toContain('an toàn')
    expect(out).not.toContain('script')
    expect(out).not.toContain('__x')
  })

  it('xoá attribute on* (img onerror là đường XSS thật với element rời)', () => {
    const out = sanitizeImportedHtml('<img src="x.png" onerror="alert(1)">')
    expect(out).toContain('img')
    expect(out).toContain('x.png')
    expect(out).not.toContain('onerror')
    expect(out).not.toContain('alert')
  })

  it('xoá href javascript: và src data:text/html', () => {
    const out = sanitizeImportedHtml(
      '<a href="javascript:alert(1)">liên kết</a><iframe src="data:text/html,x"></iframe>',
    )
    expect(out).toContain('liên kết')
    expect(out).not.toContain('javascript:')
    expect(out).not.toContain('iframe')
  })

  it('xoá cả script/style nằm TRONG namespace SVG (tagName ở đó là chữ thường)', () => {
    // <svg><script> parse ra SVGScriptElement với tagName 'script' (không phải
    // 'SCRIPT') — so khớp bằng danh sách chữ hoa sẽ cho nó lọt nguyên văn.
    const out = sanitizeImportedHtml('<svg><script>window.__svgx = 1</script><style>a{}</style></svg><p>giữ</p>')
    expect(out).toContain('giữ')
    expect(out).not.toContain('__svgx')
    expect(out).not.toContain('script')
    expect(out).not.toContain('style')
  })

  it('chặn scheme nguy hiểm bị chèn TAB/ký tự điều khiển giữa chừng (java\\tscript:)', () => {
    // Trình duyệt bỏ qua TAB/newline/control char khi phân giải scheme, nên
    // "java\tscript:alert(1)" chạy y như "javascript:" — regex chỉ neo ^\s* là
    // không đủ.
    const out = sanitizeImportedHtml('<a href="java\tscript:alert(1)">liên kết</a><img src="javascript:x">')
    expect(out).toContain('liên kết')
    expect(out).not.toContain('alert(1)')
    expect(out).not.toContain('script:x')
  })

  it('xoá style/link/meta/object/embed nhưng giữ cấu trúc còn lại', () => {
    const out = sanitizeImportedHtml(
      '<style>p{color:red}</style><meta charset="utf-8"><p>giữ lại</p><object data="x"></object>',
    )
    expect(out).toContain('giữ lại')
    expect(out).not.toContain('style')
    expect(out).not.toContain('meta')
    expect(out).not.toContain('object')
  })
})

describe('importHtmlToBlocks', () => {
  it('<h1> → heading cấp 1, <ul><li> → bulletListItem', () => {
    const blocks = importHtmlToBlocks('<h1>Tiêu đề</h1><ul><li>một</li><li>hai</li></ul>')
    expect(blocks[0]).toMatchObject({ type: 'heading', props: { level: 1 } })
    const listItems = blocks.filter((b) => b.type === 'bulletListItem')
    expect(listItems).toHaveLength(2)
  })

  it('<pre><code data-language="mermaid"> → block mermaid (hook parse của schema chạy ở tầng HTML→block)', () => {
    // Hành vi NGẦM đến từ hook `parse` + `runsBefore: ['codeBlock']` trong
    // schema.ts, không phải từ code htmlImport — ghim ở đây để ai gỡ hook đó
    // biết ngay import HTML mất custom block.
    const blocks = importHtmlToBlocks(
      '<pre><code data-language="mermaid">graph TD;\n  A--&gt;B;</code></pre>',
    )
    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toMatchObject({ type: 'mermaid', props: { source: 'graph TD;\n  A-->B;' } })
  })

  it('script bị lọc trước khi parse — không rò nội dung script vào block nào', () => {
    const blocks = importHtmlToBlocks('<p>nội dung</p><script>window.__evil = 1</script>')
    expect(JSON.stringify(blocks)).not.toContain('__evil')
  })

  // Hợp đồng về editor dùng chung — cùng khuôn hai invariant đã ghim cho
  // importEditor/exportEditor trong markdown.test.ts / markdownExport.test.ts.
  it('hai lần gọi liên tiếp độc lập, editor headless không giữ state', () => {
    const a = importHtmlToBlocks('<p>lần một</p>')
    const b = importHtmlToBlocks('<p>lần hai</p>')
    expect(JSON.stringify(a)).toContain('lần một')
    expect(JSON.stringify(b)).toContain('lần hai')
    expect(JSON.stringify(b)).not.toContain('lần một')
    expect(htmlImportEditor.document).toHaveLength(1)
    expect(htmlImportEditor.headless).toBe(true)
  })
})
