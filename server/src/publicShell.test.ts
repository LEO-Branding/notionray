import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  HTML_LOI_TOI_GIAN,
  TIEU_DE,
  htmlLoiToiGian,
  TIEU_DE_KHONG_TIM_THAY,
  TIEU_DE_TRONG,
  renderShell,
} from './publicShell.js'

// Vỏ tối giản mang đúng hai mốc mà renderShell dựa vào, cộng thẻ noindex —
// khớp cấu trúc thật của public.html (đã đối chiếu dist/public.html @ cb7fd51).
const VO = `<!doctype html>
<html lang="vi">
  <head>
    <meta name="robots" content="noindex" />
    <title>Trang công khai</title>
    <script type="module" crossorigin src="/assets/public-AfmMQ1gR.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`

const meta = (over: Partial<Parameters<typeof renderShell>[1]> = {}) => ({
  title: 'Ghi chú của tôi',
  icon: null,
  ogUrl: 'https://notes.example.com/p/ghi-chu-cua-toi',
  ...over,
})

describe('renderShell', () => {
  it('thay tiêu đề tĩnh của vỏ bằng tiêu đề trang', () => {
    const out = renderShell(VO, meta())
    expect(out).toContain('<title>Ghi chú của tôi</title>')
    expect(out).not.toContain('<title>Trang công khai</title>')
  })

  it('giữ nguyên thẻ script của bản build — vỏ không được hỏng', () => {
    expect(renderShell(VO, meta())).toContain('/assets/public-AfmMQ1gR.js')
  })

  it('giữ nguyên noindex: nới robots.txt nhưng KHÔNG cho lập chỉ mục', () => {
    expect(renderShell(VO, meta())).toContain('content="noindex"')
  })

  it('icon có → đứng trước tiêu đề; icon null → không thừa khoảng trắng', () => {
    expect(renderShell(VO, meta({ icon: '📘' }))).toContain('<title>📘 Ghi chú của tôi</title>')
    expect(renderShell(VO, meta())).toContain('<title>Ghi chú của tôi</title>')
  })

  it('tiêu đề rỗng → "Trang không tên", khớp chữ PublicPage đang hiện', () => {
    expect(renderShell(VO, meta({ title: '' }))).toContain(`<title>${TIEU_DE_TRONG}</title>`)
  })

  it('sinh đủ bộ thẻ og khi có ogUrl', () => {
    const out = renderShell(VO, meta())
    expect(out).toContain('property="og:title"')
    expect(out).toContain('content="article"')
    expect(out).toContain('content="https://notes.example.com/p/ghi-chu-cua-toi"')
    expect(out).toContain('name="twitter:card"')
  })

  it('ogUrl null → KHÔNG sinh thẻ og nào (ca 404: link chết không có preview)', () => {
    const out = renderShell(VO, meta({ title: TIEU_DE_KHONG_TIM_THAY, ogUrl: null }))
    expect(out).toContain(`<title>${TIEU_DE_KHONG_TIM_THAY}</title>`)
    expect(out).not.toContain('og:title')
  })

  it('escape nội dung phần tử — tiêu đề không mở được thẻ mới', () => {
    // Trang này phục vụ NGƯỜI LẠ. Tiêu đề là dữ liệu người dùng đi thẳng vào
    // HTML, nên đây là lằn ranh XSS thật, không phải sạch sẽ hình thức.
    const out = renderShell(VO, meta({ title: '"><script>alert(1)</script>' }))
    expect(out).not.toContain('<script>alert(1)</script>')
    expect(out).toContain('&lt;script&gt;')
  })

  it('escape giá trị thuộc tính — dấu nháy kép không thoát khỏi content=""', () => {
    const out = renderShell(VO, meta({ title: 'a"b' }))
    expect(out).toContain('content="a&quot;b"')
  })

  it('vỏ thiếu </head> → NÉM, không trả HTML thiếu meta một cách im lặng', () => {
    expect(() => renderShell('<html><body>x</body></html>', meta())).toThrow(/head/)
  })

  it('HTML lỗi tối giản không tham chiếu asset nào', () => {
    // Nhánh này chạy đúng lúc ta KHÔNG biết bundle nào đang hiện hành.
    expect(HTML_LOI_TOI_GIAN).not.toContain('/assets/')
    expect(HTML_LOI_TOI_GIAN).toContain('noindex')
  })

  it('tiêu đề chứa mẫu $` và $& ra đúng dạng đã escape, không kéo byte nào của vỏ vào', () => {
    // Tham số 2 của String.replace là replacement STRING: $&, $`, $', $$ đều
    // bị diễn giải kể cả khi pattern là chuỗi thường (không phải regex). Nếu
    // renderShell dùng chuỗi thay vì hàm cho replacement, $` sẽ chèn nguyên
    // phần vỏ đứng trước </head> vào giữa <title>/content="..." — escapeText/
    // escapeAttr không đụng tới ký tự $ nên không chặn được kênh này.
    const out = renderShell(VO, meta({ title: 'a$`b$&c' }))
    const titleMatch = out.match(/<title>([\s\S]*?)<\/title>/)
    const contentMatch = out.match(/<meta property="og:title" content="([\s\S]*?)">/)
    expect(titleMatch?.[1]).toBe('a$`b$&amp;c')
    expect(contentMatch?.[1]).toBe('a$`b$&amp;c')
  })
})

describe('theo ngôn ngữ', () => {
  it('en: tiêu đề trống và 404 bằng tiếng Anh', () => {
    expect(renderShell(VO, meta({ title: '' }), 'en')).toContain('<title>Untitled page</title>')
    expect(renderShell(VO, meta({ title: TIEU_DE.en.khongTimThay, ogUrl: null }), 'en')).toContain('<title>Page not found</title>')
    expect(TIEU_DE.en.chiaSeRieng).toBe('Privately shared page — NotionRay')
  })

  it('<html lang> theo ngôn ngữ đã chọn, kể cả khi vỏ gốc mang lang khác', () => {
    expect(renderShell(VO, meta(), 'vi')).toContain('<html lang="vi">')
    expect(renderShell(VO, meta(), 'en')).toContain('<html lang="en">')
    expect(renderShell(VO.replace('lang="vi"', 'lang="en" class="x"'), meta(), 'vi')).toContain('<html lang="vi" class="x">')
  })

  it('mặc định vi, alias vi giữ nguyên', () => {
    expect(renderShell(VO, meta({ title: '' }))).toContain('<title>Trang không tên</title>')
    expect(htmlLoiToiGian('vi')).toBe(HTML_LOI_TOI_GIAN)
  })

  it('503 en: html lang, tiêu đề và câu tiếng Anh, không còn chữ Việt', () => {
    const html = htmlLoiToiGian('en')
    expect(html).toContain('<html lang="en">')
    expect(html).toContain('<title>Could not open the page</title>')
    expect(html).toContain('The page could not be loaded right now. Try again in a few minutes.')
    expect(html).not.toMatch(/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i)
  })
})

describe('chẵn lẻ với catalog client /p/', () => {
  const DIR = path.dirname(fileURLToPath(import.meta.url))
  const doc = (l: 'vi' | 'en') => readFileSync(path.join(DIR, '..', '..', 'src', 'i18n', l, 'congKhai.ts'), 'utf8')
  const lay = (src: string, re: RegExp) => {
    const m = re.exec(src)
    if (m === null) throw new Error('không thấy ' + String(re))
    return m[1]
  }
  for (const l of ['vi', 'en'] as const) {
    it(`${l}: tiêu đề trùng congKhai.ts`, () => {
      const src = doc(l)
      expect(TIEU_DE[l].trong).toBe(lay(src, /trangKhongTen: '([^']*)'/))
      expect(TIEU_DE[l].khongTimThay).toBe(lay(src, /khongTimThay: \{\s*tieuDe: '([^']*)'/))
      expect(TIEU_DE[l].loi).toBe(lay(src, /\bloi: \{\s*tieuDe: '([^']*)'/))
      expect(htmlLoiToiGian(l)).toContain(`<title>${TIEU_DE[l].loi}</title>`)
    })
  }
})
