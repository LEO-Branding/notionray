import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type AtRule, type Rule } from 'postcss'
import { beforeEach, describe, expect, it } from 'vitest'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const CSS = readFileSync(path.join(DIR, 'publicPage.css'), 'utf8')
const CSS_CODE_BLOCK = readFileSync(path.join(DIR, '..', 'blocknote', 'codeBlock.css'), 'utf8')
const CSS_INDEX = readFileSync(path.join(DIR, '..', 'index.css'), 'utf8')
const CSS_DOC_BLOCKS = readFileSync(path.join(DIR, '..', 'blocknote', 'docBlocks.css'), 'utf8')

/**
 * Rule đứng ngay sau comment marker cùng tên.
 *
 * Đọc từ FILE THẬT thay vì chép selector vào test: chép là tạo bản sao thứ hai
 * trôi lệch trong im lặng — sửa CSS mà quên sửa test thì test vẫn xanh và vẫn
 * đang kiểm một selector không còn tồn tại.
 */
function ruleTheoMarker(marker: string): Rule {
  const ketQua: Rule[] = []
  postcss.parse(CSS).walkComments((comment) => {
    if (comment.text.trim() !== marker) return
    const next = comment.next()
    if (next?.type === 'rule') ketQua.push(next as Rule)
  })
  const dauTien = ketQua[0]
  if (dauTien === undefined) {
    throw new Error(`Không tìm thấy rule mang marker "${marker}" trong publicPage.css`)
  }
  return dauTien
}

/**
 * Selector của rule đứng ngay sau một comment marker.
 *
 * Nhận CẢ tên trần (`'moc'` → `card:moc`, giữ nguyên mọi lời gọi sẵn có) lẫn
 * marker đầy đủ có tiền tố (`'tag:ke'`).
 */
function selectorTheoMarker(ten: string): string {
  const marker = ten.includes(':') ? ten : `card:${ten}`
  return ruleTheoMarker(marker).selector.replace(/\s+/g, ' ').trim()
}

/** Mọi khai báo của một rule, dạng tên → giá trị đã cắt khoảng trắng. */
function khaiBaoCuaRule(rule: Rule, giu: (prop: string) => boolean): Map<string, string> {
  const ra = new Map<string, string>()
  rule.walkDecls((decl) => {
    if (giu(decl.prop)) ra.set(decl.prop, decl.value.trim())
  })
  return ra
}

/**
 * Khối `:root` MẶC ĐỊNH (bản sáng) của `codeBlock.css` — không phải khối trong
 * `@media (prefers-color-scheme: dark)` hay `[data-theme=…]`.
 */
function rootSangCuaCodeBlock(): Rule {
  const ketQua: Rule[] = []
  postcss.parse(CSS_CODE_BLOCK).walkRules((rule) => {
    if (rule.selector.trim() === ':root' && rule.parent?.type === 'root') ketQua.push(rule)
  })
  const dauTien = ketQua[0]
  if (dauTien === undefined) {
    throw new Error('Không tìm thấy khối `:root` mặc định trong codeBlock.css')
  }
  return dauTien
}

/**
 * Khối `:root` MẶC ĐỊNH (bản sáng) của `index.css` — nguồn giá trị sáng chuẩn
 * của mọi token app. Ba khối tối (`@media (prefers-color-scheme: dark)`,
 * `:root[data-theme='dark']`) và khối `:root[data-theme='light']` đều nằm ngoài.
 */
function rootSangCuaIndex(): Rule {
  const ketQua: Rule[] = []
  postcss.parse(CSS_INDEX).walkRules((rule) => {
    if (rule.selector.trim() === ':root' && rule.parent?.type === 'root') ketQua.push(rule)
  })
  const dauTien = ketQua[0]
  if (dauTien === undefined) throw new Error('Không tìm thấy khối `:root` mặc định trong index.css')
  return dauTien
}

/**
 * Khối TỐI tường minh của `index.css` — `:root[data-theme='dark']`, tức bản mà
 * người dùng chọn tay. Bản `@media (prefers-color-scheme: dark)` phải khai cùng
 * giá trị và đã có gate riêng canh chuyện đó.
 */
function khoiToiCuaIndex(): Rule {
  const ketQua: Rule[] = []
  postcss.parse(CSS_INDEX).walkRules((rule) => {
    if (rule.selector.replace(/["']/g, '').trim() === ':root[data-theme=dark]') ketQua.push(rule)
  })
  const dauTien = ketQua[0]
  if (dauTien === undefined) {
    throw new Error("Không tìm thấy khối `:root[data-theme='dark']` trong index.css")
  }
  return dauTien
}

/*
 * VÌ SAO các ca dưới đây không gọi thẳng `element.matches(selector)` cho mọi
 * selector — đo trên chính `node_modules` của repo
 * (jsdom 26.1.0 / nwsapi 2.2.24, dựng DOM thật rồi gọi `matches()`):
 *
 *   | Dạng selector                        | Kết quả trong jsdom            |
 *   | ------------------------------------ | ------------------------------ |
 *   | X:has(> A > B)                       | chạy đúng                      |
 *   | X:has(> A > B) ~ Y                   | chạy đúng                      |
 *   | X:has(+ Y)  (đối số MỘT compound)    | chạy đúng                      |
 *   | X:has(+ Y > Z)  (có combinator sau +)| trả `false` IM LẶNG, không ném |
 *   | X:not(:has(...))                     | NÉM SyntaxError                |
 *
 * Nên selector `card:than` (chứa `:not(:has(...))`) sẽ NÉM, và `card:day`
 * (chứa `:has(+ … > … > …)`) sẽ trả `false` im lặng — đảo assertion cho nó xanh
 * là tạo một test xanh sai. CSS giữ nguyên vì cả hai dạng đúng chuẩn và chạy
 * đúng ở mọi trình duyệt đích; thứ phải nhân nhượng là cách test.
 *
 * Cách thay thế: tách selector đọc-từ-file thành hai mảnh, chạy `matches()` với
 * mảnh jsdom hiểu được và khẳng định mảnh còn lại bằng chính selector khác đọc
 * từ file. Cả hai nửa vẫn đến từ file, không nửa nào bị chép tay vào test.
 *
 * ĐỪNG "sửa" ngược lại thành `matches()` trên selector đầy đủ.
 */

/** Tách mệnh đề `:not( … )` ở cuối selector: [phần còn lại, đối số của :not]. */
const RE_NOT_CUOI = /^(.+):not\((.+)\)$/

/** Mảnh `:has(...)` nhận diện H2, lấy từ chính selector `card:moc` trong file. */
function manhHasH2(): string {
  const moc = selectorTheoMarker('moc')
  const viTri = moc.indexOf(':has(')
  expect(viTri).toBeGreaterThan(-1)
  return moc.slice(viTri).trim()
}

/** Đối số BÊN TRONG `:has(...)` của `card:moc` — mảnh chỉ "block này là H2". */
function noiDungHasH2(): string {
  const manh = manhHasH2()
  return manh.slice(':has('.length, manh.lastIndexOf(')')).trim()
}

/**
 * Compound cuối của phần đứng trước `:has(` trong `card:moc` — mảnh chỉ "một
 * block". Lấy từ file thay vì gõ thẳng tên class vào test: mọi mảnh selector ở
 * đây đều phải đến từ CSS, không nửa nào chép tay.
 */
function compoundBlock(): string {
  const moc = selectorTheoMarker('moc')
  const truoc = moc.slice(0, moc.indexOf(':has(')).trim()
  const cuoi = truoc.split(' ').at(-1) ?? ''
  expect(cuoi.startsWith('.')).toBe(true)
  return cuoi
}

/** Hai nửa của `card:than`, đã khẳng định tách được (tức `:not` còn nguyên). */
function tachThan(): { conLai: string; doiSoNot: string } {
  const m = RE_NOT_CUOI.exec(selectorTheoMarker('than'))
  // Khẳng định tách thành công: ai bỏ `:not(...)` khỏi CSS thì test đỏ to chứ
  // không âm thầm đổi nghĩa.
  expect(m).not.toBeNull()
  return { conLai: m?.[1].trim() ?? '', doiSoNot: m?.[2].trim() ?? '' }
}

/**
 * Hai nửa của `card:day`: phần trước cụm `:has(` CUỐI và đối số bên trong nó.
 *
 * `lastIndexOf` chứ không phải `indexOf`: selector có HAI cụm `:has(` — cụm đầu
 * nhận diện "có một H2 anh em đứng trước" (dạng jsdom chạy đúng, nên nó thuộc về
 * nửa `truoc`), cụm sau là mệnh đề "block liền sau là H2" (dạng jsdom trả false
 * im lặng, nên nó phải được khoá bằng so chuỗi). Lấy `indexOf` là tách nhầm ở
 * cụm đầu: `truoc` mất luôn điều kiện H2-đứng-trước và ca kiểm hero hoá vô hiệu.
 */
function tachDay(): { truoc: string; doiSoHas: string } {
  const day = selectorTheoMarker('day')
  const viTri = day.lastIndexOf(':has(')
  expect(viTri).toBeGreaterThan(-1)
  return {
    truoc: day.slice(0, viTri).trim(),
    doiSoHas: day.slice(viTri + ':has('.length, day.lastIndexOf(')')).trim(),
  }
}

/**
 * Block dựng bằng `createReactBlockSpec` — tiptap chèn THÊM một tầng
 * `.react-renderer.node-<type>` giữa `.bn-block` và `.bn-block-content`.
 *
 * Tầng này là lý do một selector `:has(> .bn-block > .bn-block-content[...])`
 * chạy đúng với heading/paragraph nhưng KHÔNG BAO GIỜ khớp block tự viết. Đo
 * trên production: hai rule `tag:ke`/`tag:ke-dau` khớp 0 phần tử,
 * tức đường kẻ ngăn của nhãn mục chưa từng hiện — trong khi bộ test này vẫn
 * xanh, vì DOM giả ở đây từng dựng thiếu đúng tầng đó.
 */
const BLOCK_REACT: ReadonlySet<string> = new Set([
  'mermaid',
  'chart',
  'formQuestion',
  'formSummary',
  'quoteTable',
  'progressTable',
  'callout',
  'docHero',
  'docTag',
])

/**
 * Dựng đúng hình dạng DOM mà BlockNote 0.52 sinh ra.
 *
 * Hai hình dạng KHÁC nhau, không phải một:
 *  - block thường và block React: bọc trong `.bn-block-outer`, chỉ khác ở tầng
 *    `.react-renderer` nêu trên;
 *  - `columnList` của `@blocknote/xl-multi-column`: **KHÔNG** có `.bn-block-outer`
 *    nào bọc ngoài, `.bn-block-column-list` là con TRỰC TIẾP của
 *    `.bn-block-group`. Mọi rule card nhắm `.bn-block-outer` vì thế trượt qua
 *    nó, và lưới hai cột rơi ra ngoài card.
 */
function dungTrang(loai: readonly string[]): HTMLElement[] {
  const root = document.createElement('div')
  root.className = 'public-layout'
  root.dataset.layout = 'doc'
  const blocks = loai
    .map((t, i) => {
      if (t === 'columnList') {
        return (
          `<div class="bn-block-column-list" data-i="${i}">` +
          `<div class="bn-block-column"></div><div class="bn-block-column"></div>` +
          `</div>`
        )
      }
      const cap = /^h(\d)$/.exec(t)?.[1]
      const contentType = cap === undefined ? t : 'heading'
      const thuocTinhCap = cap === undefined ? '' : ` data-level="${cap}"`
      const noiDung = `<div class="bn-block-content" data-content-type="${contentType}"${thuocTinhCap}></div>`
      const than = BLOCK_REACT.has(contentType)
        ? `<div class="react-renderer node-${contentType} bn-react-node-view-renderer">${noiDung}</div>`
        : noiDung
      return `<div class="bn-block-outer" data-i="${i}"><div class="bn-block">${than}</div></div>`
    })
    .join('')
  root.innerHTML = `<div class="bn-editor"><div class="bn-block-group">${blocks}</div></div>`
  document.body.append(root)
  return [...root.querySelectorAll<HTMLElement>('.bn-editor > .bn-block-group > *')]
}

describe('CSS card của kiểu tài liệu', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('mốc chỉ khớp H2, không khớp đoạn văn hay heading cấp khác', () => {
    const blocks = dungTrang(['paragraph', 'h2', 'paragraph', 'h3'])
    const moc = selectorTheoMarker('moc')
    expect(blocks[1].matches(moc)).toBe(true)
    expect(blocks[0].matches(moc)).toBe(false)
    expect(blocks[2].matches(moc)).toBe(false)
    expect(blocks[3].matches(moc)).toBe(false)
  })

  it('thân khớp mọi block sau H2 đầu tiên, KHÔNG khớp phần hero đứng trước', () => {
    // Hero (mọi thứ trước H2 đầu) phải nằm ngoài card — đúng bố cục bản mẫu.
    const blocks = dungTrang(['paragraph', 'h2', 'paragraph'])
    const { conLai, doiSoNot } = tachThan()
    expect(doiSoNot).toBe(manhHasH2())
    expect(blocks[0].matches(conLai)).toBe(false)
    expect(blocks[2].matches(conLai)).toBe(true)
  })

  it('thân KHÔNG khớp chính các H2 sau đó — mốc và thân không chồng nhau', () => {
    const blocks = dungTrang(['h2', 'paragraph', 'h2'])
    const h2Sau = blocks[2]
    const { conLai, doiSoNot } = tachThan()
    expect(doiSoNot).toBe(manhHasH2())
    // Hai vế của cùng một khẳng định: H2 phía sau LỌT phần trước `:not`, và
    // chính nó khớp `card:moc` — nên đúng mệnh đề `:not` là thứ loại nó ra.
    expect(h2Sau.matches(conLai)).toBe(true)
    expect(h2Sau.matches(selectorTheoMarker('moc'))).toBe(true)
  })

  it('đáy khớp block đứng ngay trước một H2', () => {
    const blocks = dungTrang(['h2', 'paragraph', 'h2', 'paragraph'])
    const cuoiCard = blocks[1]
    const { truoc, doiSoHas } = tachDay()
    // Khoá TRỌN đối số của `:has()`, không chỉ mỗi dấu `+`. `card:day` là rule
    // duy nhất jsdom không chạy được ngữ nghĩa (xem bảng đo trên), nên chuỗi
    // selector là guard duy nhất của nó — khoá một ký tự là gần như không khoá.
    // Đối số phải đọc đúng là "block LIỀN SAU, và block đó là H2", ghép từ hai
    // mảnh lấy ngay trong `card:moc` nên không nửa nào bị chép tay vào test.
    expect(doiSoHas).toBe(`+ ${compoundBlock()} ${noiDungHasH2()}`)
    expect(cuoiCard.matches(truoc)).toBe(true)
    expect(cuoiCard.nextElementSibling?.matches(selectorTheoMarker('moc'))).toBe(true)
  })

  it('đáy KHÔNG khớp đoạn mở đầu đứng ngay trước H2 đầu tiên', () => {
    // Bố cục PHỔ BIẾN NHẤT: vài đoạn mở đầu rồi mới tới mục đầu tiên. Phần mở
    // đầu nằm NGOÀI mọi card (luật thân đã cố ý loại nó), nên nó không có nền
    // trắng lẫn viền hai bên. Vẽ viền dưới + bo góc + đổ bóng cho nó là một
    // đường kẻ và vệt bóng lơ lửng trên nền xám — đúng lớp lỗi mà
    // `card:day-cuoi` đã chặn, còn `card:day` từng bỏ sót vì chỉ đòi "block kế
    // tiếp là H2" mà không đòi "đã có một H2 mở card trước đó".
    const blocks = dungTrang(['paragraph', 'h2', 'paragraph'])
    const { truoc } = tachDay()
    expect(blocks[0].matches(truoc)).toBe(false)
  })

  it('block cuối trang cũng đóng card', () => {
    const blocks = dungTrang(['h2', 'paragraph'])
    expect(blocks[blocks.length - 1].matches(selectorTheoMarker('day-cuoi'))).toBe(true)
  })

  it('H2 là block cuối cùng → vẫn tự đóng card của chính nó', () => {
    // Card do H2 mở ra mà không có gì đứng sau: nếu luật đáy chỉ nhận block
    // ĐỨNG SAU một H2 thì card này không bao giờ có viền dưới, hở đáy giữa nền
    // xám.
    const blocks = dungTrang(['paragraph', 'h2'])
    expect(blocks[1].matches(selectorTheoMarker('day-cuoi'))).toBe(true)
  })

  it('trang KHÔNG có H2 nào → block cuối không bị vẽ đáy card lơ lửng', () => {
    // Bật kiểu Tài liệu cho một trang chỉ có đoạn văn (ca phổ biến nhất khi
    // người dùng thử tính năng) thì không block nào có nền trắng. Vẽ viền dưới
    // + bo góc + đổ bóng cho đoạn cuối là một đường kẻ và vệt bóng lơ lửng trên
    // nền xám, không thuộc card nào.
    const blocks = dungTrang(['paragraph', 'paragraph'])
    expect(blocks[1].matches(selectorTheoMarker('day-cuoi'))).toBe(false)
  })

  it('block LỒNG trong block khác không bị vẽ nền chồng', () => {
    // Block con sống trong .bn-block-group riêng nên không phải anh em của H2.
    // Nếu luật thân bắt cả nó, nền card sẽ vẽ hai lớp lệch nhau.
    const root = document.createElement('div')
    root.className = 'public-layout'
    root.dataset.layout = 'doc'
    root.innerHTML =
      `<div class="bn-editor"><div class="bn-block-group">` +
      `<div class="bn-block-outer"><div class="bn-block"><div class="bn-block-content" data-content-type="heading" data-level="2"></div></div></div>` +
      `<div class="bn-block-outer"><div class="bn-block"><div class="bn-block-content" data-content-type="bulletListItem"></div></div>` +
      `<div class="bn-block-group"><div class="bn-block-outer" id="con"><div class="bn-block"><div class="bn-block-content" data-content-type="paragraph"></div></div></div></div>` +
      `</div></div></div>`
    document.body.append(root)
    const con = root.querySelector<HTMLElement>('#con')
    const { conLai, doiSoNot } = tachThan()
    expect(doiSoNot).toBe(manhHasH2())
    expect(con?.matches(conLai)).toBe(false)
  })

  it('nhãn mục có đường kẻ ngăn, TRỪ viên đứng ngay sau H2', () => {
    // Nhãn mục mở một mục con bên trong card nên cần đường kẻ ngăn với mục con
    // phía trên. Nhưng viên ĐẦU TIÊN của card đứng ngay dưới tiêu đề mục — một
    // đường kẻ ở đó là kẻ ngay dưới chính tiêu đề, tức hai vạch ngăn dính nhau,
    // cộng thêm khoảng trống chồng lên `padding: 24px …` mà `card:moc` vừa đặt.
    const blocks = dungTrang(['h2', 'docTag', 'paragraph', 'docTag'])
    const ke = selectorTheoMarker('tag:ke')
    const keDau = selectorTheoMarker('tag:ke-dau')

    expect(blocks[1].matches(ke), 'nhãn đầu card phải khớp luật kẻ chung').toBe(true)
    expect(blocks[3].matches(ke), 'nhãn giữa card phải khớp luật kẻ chung').toBe(true)
    // …rồi CHỈ viên đứng ngay sau H2 bị luật thứ hai gỡ kẻ.
    expect(blocks[1].matches(keDau), 'nhãn ngay sau H2 phải bị gỡ kẻ').toBe(true)
    expect(blocks[3].matches(keDau), 'nhãn giữa card KHÔNG được gỡ kẻ').toBe(false)
  })

  it('luật gỡ kẻ đứng SAU luật kẻ trong file — thứ tự quyết định ai thắng', () => {
    // Hai rule cùng bậc specificity (đếm ra bằng nhau), nên thứ tự nguồn là thứ
    // duy nhất quyết định. Đảo chỗ chúng là nhãn đầu card có kẻ trở lại, mà
    // không ca `matches()` nào thấy được.
    expect(CSS.indexOf('/* tag:ke-dau */')).toBeGreaterThan(CSS.indexOf('/* tag:ke */'))
  })

  it('lưới hai cột nằm TRONG card, không rơi ra nền xám', () => {
    // `.bn-block-column-list` không có `.bn-block-outer` bọc ngoài, nên mọi rule
    // card nhắm `.bn-block-outer` đều trượt qua nó. Hậu quả đo được trên
    // production: card "2. Tính năng A" bị cắt làm hai mảnh với một
    // dải xám chứa hai cột nằm giữa — thấy ngay bằng mắt trên trang gửi khách.
    const blocks = dungTrang(['h2', 'paragraph', 'columnList', 'paragraph'])

    expect(blocks[2].classList.contains('bn-block-column-list')).toBe(true)
    expect(
      blocks[2].matches(selectorTheoMarker('card:than-cot')),
      'lưới cột phải khớp luật thân card',
    ).toBe(true)
  })

  it('lưới cột xếp dọc ở màn hẹp, không ép hai cột 109px cạnh nhau', () => {
    // Đo trên production ở bề rộng 390px: hai cột không tràn ngang
    // nhưng mỗi cột chỉ còn 109px — chật tới mức mỗi dòng vỡ ra vài chữ.
    const rule = ruleTheoMarker('cot:mobile')
    const khai = khaiBaoCuaRule(rule, () => true)

    expect(khai.get('flex-direction')).toBe('column')
    // Rule PHẢI nằm trong một `@media (max-width: …)`: đặt ngoài là mọi màn hình
    // mất bố cục hai cột, đúng thứ nó sinh ra để giữ.
    expect(rule.parent?.type).toBe('atrule')
    expect((rule.parent as { params?: string }).params).toMatch(/max-width:\s*767px/)
  })

  it.each([
    ['card:than', 'card:than-cot'],
    ['card:day', 'card:day-cot'],
  ])('rule %s và bản cho lưới cột %s không trôi lệch khỏi nhau', (goc, cot) => {
    // Hai rule phải vẽ RA CÙNG MỘT card; sửa một bên mà quên bên kia là lưới cột
    // lệch tông ngay giữa mục, và không ca `matches()` nào thấy được.
    const a = khaiBaoCuaRule(ruleTheoMarker(goc), () => true)
    const b = khaiBaoCuaRule(ruleTheoMarker(cot), () => true)
    expect([...b.entries()]).toEqual([...a.entries()])
  })

  it('lưới hai cột đứng cuối trang vẫn đóng được đáy card', () => {
    const blocks = dungTrang(['h2', 'paragraph', 'columnList'])
    expect(blocks[2].matches(selectorTheoMarker('day-cuoi'))).toBe(true)
  })

  it('không rule card nào áp khi trang ở kiểu ghi chú', () => {
    const blocks = dungTrang(['paragraph', 'h2', 'paragraph'])
    // `[data-layout='doc']` là công tắc bật/tắt CẢ bố cục, nên phải phủ đủ BỐN
    // rule chứ không riêng `card:moc`: đánh rơi nó ở một rule bất kỳ là rule đó
    // rò sang trang kiểu ghi chú. Bốn dạng dưới đều là dạng jsdom chạy đúng —
    // hai rule khó thì lấy phần trước `:not` / trước `:has(`.
    const kiem: readonly (readonly [string, HTMLElement, string])[] = [
      ['card:moc', blocks[1], selectorTheoMarker('moc')],
      ['card:than', blocks[2], tachThan().conLai],
      // blocks[2] chứ không phải hero: nửa `truoc` của `card:day` đòi có một H2
      // anh em đứng trước, nên hero không khớp kể cả ở kiểu tài liệu — lấy nó
      // làm mẫu ở đây là ca kiểm luôn "false", không còn đo được công tắc.
      ['card:day', blocks[2], tachDay().truoc],
      ['card:day-cuoi', blocks[2], selectorTheoMarker('day-cuoi')],
    ]
    // So chuỗi có kèm tên rule để khi đỏ biết ngay rule nào rò, thay vì chỉ
    // thấy `expected false to be true`.
    for (const [ten, el, sel] of kiem) {
      expect(`${ten}=${el.matches(sel)}`).toBe(`${ten}=true`)
    }

    const layout = blocks[0].closest('.public-layout') as HTMLElement
    layout.dataset.layout = 'note'
    for (const [ten, el, sel] of kiem) {
      expect(`${ten}=${el.matches(sel)}`).toBe(`${ten}=false`)
    }
  })
})

/*
 * "Khoá sáng" của kiểu tài liệu = khối `token:doc` KHAI LẠI token màu của app
 * bằng giá trị sáng cố định. Bất kỳ token nào CSS trên đường render trang công
 * khai còn đọc mà khối đó bỏ sót sẽ tiếp tục lấy giá trị từ `:root` — tức theo
 * theme của NGƯỜI XEM, ngay giữa một trang cố tình khoá sáng. Hỏng nặng nhất ở
 * bảng màu tô cú pháp: nền code khoá sáng cộng chữ syntax bản tối cho tương
 * phản ~1,3:1.
 */
describe('khoá sáng của kiểu tài liệu', () => {
  it('phủ TRỌN bảng màu shiki bản sáng, không token nào rơi về theme người xem', () => {
    // Danh sách biến TRÍCH TỪ `codeBlock.css`, không chép vào test: bảng màu
    // shiki đổi (thêm/bớt/đổi giá trị token) mà bản sao trong `publicPage.css`
    // đứng yên chính là kiểu trôi lệch câm lặng mà ca này sinh ra để bắt.
    const sang = khaiBaoCuaRule(rootSangCuaCodeBlock(), (prop) => prop.startsWith('--shiki-'))
    // Chống xanh rỗng ruột: đổi cách khai ở codeBlock.css mà không ai để ý thì
    // phép so bên dưới sẽ so hai tập rỗng và luôn đạt.
    expect(sang.size).toBeGreaterThan(5)

    const doc = khaiBaoCuaRule(ruleTheoMarker('token:doc'), () => true)
    const thieu = [...sang.keys()].filter((ten) => !doc.has(ten))
    expect(thieu, `Khối khoá sáng thiếu token: ${thieu.join(', ')}`).toEqual([])

    const lech = [...sang]
      .filter(([ten, giaTri]) => doc.get(ten) !== giaTri)
      .map(([ten, giaTri]) => `${ten}: ${doc.get(ten) ?? '<thiếu>'} ≠ ${giaTri}`)
    expect(lech, `Bản sao đã trôi lệch khỏi bản sáng: ${lech.join(' | ')}`).toEqual([])
  })

  it('khoá color-scheme sáng cả trên .bn-mantine — BlockNote đặt lại theo theme hệ thống', () => {
    // `@blocknote/mantine` có `.bn-mantine { color-scheme: var(--mantine-color-scheme) }`
    // nằm giữa layout và input: thiếu rule này, máy tối mở form tài liệu sáng
    // thấy radio/checkbox tô đen như đã chọn.
    const rule = ruleTheoMarker('doc:mantine-scheme')
    expect(rule.selector).toBe(".public-layout[data-layout='doc'] .bn-mantine")
    expect(khaiBaoCuaRule(rule, () => true).get('color-scheme')).toBe('light')
  })

  it('khoá luôn --bg-hover — blocknote-overrides.css đọc nó trên trang công khai', () => {
    const doc = khaiBaoCuaRule(ruleTheoMarker('token:doc'), () => true)
    expect(doc.has('--bg-hover')).toBe(true)
  })

  it('khoá luôn --doc-block-nen — ba block trình bày nằm TRÊN card, không trên nền xám', () => {
    // `docBlocks.css` pha nền nhạt của callout/badge/tag bằng
    // `color-mix(… , var(--doc-block-nen))`, và mặc định của nó ở đó là
    // `var(--bg)`. Nhưng trên trang tài liệu `--bg` là nền XÁM của cả cột editor
    // (xem ghi chú ngay trong khối `token:doc`), trong khi ba block đó thật sự
    // nằm trên nền TRẮNG của card. Không khai lại ở đây thì nền nhạt pha trên
    // sai bề mặt và lộ ra thành một mảng xám lệch tông giữa card trắng.
    const doc = khaiBaoCuaRule(ruleTheoMarker('token:doc'), () => true)
    expect(doc.get('--doc-block-nen')).toBe('var(--doc-card)')
  })

  it('docBlocks.css KHÔNG khai --doc-block-nen trên chính ba block đó', () => {
    // Ca trên chỉ chứng minh khai báo CÓ MẶT trong file; ca này chứng minh nó
    // THẮNG ở phần tử — hai chuyện khác nhau, và thiếu ca này thì gate kia mù.
    //
    // Custom property được chốt TẠI phần tử: khi chính `.doc-callout` mang một
    // khai báo `--doc-block-nen`, giá trị kế thừa từ `.public-layout` không bao
    // giờ được hỏi tới. Khai báo trong khối `token:doc` thành CODE CHẾT và ba
    // block lại pha nền trên nền XÁM của cột editor — đúng cái hỏng mà token
    // này sinh ra để chặn. Mặc định "trong app" vì thế phải nằm ở dạng FALLBACK
    // của chính lời gọi `var()`, không phải một khai báo cấp phần tử.
    const khaiTrenBlock = postcss
      .parse(CSS_DOC_BLOCKS)
      .nodes.filter(
        (node): node is Rule =>
          node.type === 'rule' &&
          /\.doc-callout|\.doc-hero-badge|\.doc-tag/.test(node.selector) &&
          node.nodes.some((decl) => decl.type === 'decl' && decl.prop === '--doc-block-nen'),
      )

    expect(khaiTrenBlock.map((rule) => rule.selector)).toEqual([])
  })

  it('sắc thái "Lưu ý" phân biệt được với "Thông tin" ở CẢ hai theme', () => {
    // Callout `info` mang `--accent`, `warn` mang `--status-warn`. Hai token đó
    // từng gần trùng nhau trong app (sáng #8a6d00 vs #9a6700 — cách nhau 17
    // đơn vị RGB), khiến hai sắc thái mang nghĩa khác hẳn nhau lại nhìn như một.
    // `App.css` đã biết chuyện này từ trước và né bằng cách KHÔNG dùng
    // `--status-warn` cho trạng thái mất kết nối.
    //
    // Gate đo KHOẢNG CÁCH chứ không ghim giá trị: ai đổi palette vẫn tự do, chỉ
    // không được đưa hai sắc thái về gần nhau trở lại.
    // Đo bằng ΔE trên Lab (CIE76) chứ không phải khoảng cách RGB: RGB coi
    // #8a6d00 và #9a6700 cách nhau 17 còn #8a6d00 và #b54708 cách nhau 58 — hai
    // con số không nói lên được rằng cặp đầu nhìn như một màu còn cặp sau thì
    // không. Lab xấp xỉ cảm nhận của mắt, và ΔE > 15 là ngưỡng "khác rõ" quen
    // dùng (ΔE ~2 mới chỉ vừa nhận ra).
    const doc = (rgb: string): [number, number, number] => {
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(rgb.trim())
      expect(m, `không đọc được màu ${rgb}`).not.toBeNull()
      return [1, 2, 3].map((i) => parseInt(m![i], 16)) as [number, number, number]
    }
    const sangLab = (rgb: string): [number, number, number] => {
      const [r, g, b] = doc(rgb).map((v) => {
        const c = v / 255
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
      })
      // sRGB → XYZ (D65), rồi XYZ → Lab.
      const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
      const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089
      const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
      return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
    }
    const khoangCach = (a: string, b: string): number => {
      const [x, y] = [sangLab(a), sangLab(b)]
      return Math.round(Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]))
    }

    const sang = khaiBaoCuaRule(rootSangCuaIndex(), () => true)
    const toi = khaiBaoCuaRule(khoiToiCuaIndex(), () => true)

    for (const [ten, khai] of [
      ['sáng', sang],
      ['tối', toi],
    ] as const) {
      const accent = khai.get('--accent')
      const warn = khai.get('--status-warn')
      expect(accent, `khối ${ten} phải khai --accent`).toBeDefined()
      expect(warn, `khối ${ten} phải khai --status-warn`).toBeDefined()
      expect(
        khoangCach(accent!, warn!),
        `khối ${ten}: --accent ${accent} và --status-warn ${warn} quá gần nhau`,
      ).toBeGreaterThan(15)
    }
  })

  it('rule của hero thắng được reset .bn-default-styles của BlockNote', () => {
    // BlockNote reset `.bn-default-styles p, … li, …` với `padding: 0` và
    // `font-size: inherit`. Selector đó là class + TÊN THẺ, tức specificity
    // (0,1,1) — cao hơn một class trần (0,1,0), nên nó thắng bất kể thứ tự
    // nguồn. Đo trên production: `.doc-hero-badge` (thẻ `li`) ra
    // `padding: 0px` và `font-size: 16px` thay vì `2px 10px` / `0.82em`; các
    // viên badge dính sát nhau và to bằng chữ thân bài. `.doc-tag` thoát vì nó
    // là `span`, không nằm trong danh sách reset — nên đây KHÔNG phải lỗi thứ
    // tự import, và đổi chỗ import sẽ không sửa được gì.
    const dacHieu = (sel: string): number => {
      const phan = sel.trim().split(/\s+|>|\+|~/).filter(Boolean).join('')
      const lop = (phan.match(/\.[\w-]+|\[[^\]]+\]|:[\w-]+\(?/g) ?? []).length
      const the = (phan.match(/(^|[\s>+~])[a-z]+[\w-]*/g) ?? []).length
      return lop * 10 + the
    }
    const reset = dacHieu('.bn-default-styles li')

    for (const lop of ['.doc-hero-badge', '.doc-hero-desc']) {
      const rule = postcss
        .parse(CSS_DOC_BLOCKS)
        .nodes.filter((n): n is Rule => n.type === 'rule')
        .find((n) => n.selector.split(',').some((s) => s.trim().endsWith(lop)))
      expect(rule, `phải có rule cho ${lop}`).toBeDefined()
      const manh = rule!.selector.split(',').find((s) => s.trim().endsWith(lop))!
      expect(dacHieu(manh), `${lop} phải đặc hiệu hơn reset của BlockNote`).toBeGreaterThan(reset)
    }
  })

  it('ba chỗ pha nền của docBlocks.css mang mặc định ở dạng fallback', () => {
    // `var(--doc-block-nen, var(--bg))`: trên trang tài liệu token đã có giá trị
    // kế thừa nên fallback không dùng tới; trong app không ai khai nên rơi về
    // `--bg` theo theme. Một lời gọi `var(--doc-block-nen)` trần là dấu hiệu ai
    // đó vừa khôi phục lại khai báo cấp phần tử.
    // Duyệt KHAI BÁO thật thay vì so chuỗi cả file: chính docstring đầu
    // `docBlocks.css` cũng nhắc dạng viết đúng, nên phép đếm theo văn bản đọc
    // luôn cả comment và nói dối.
    const coFallback: string[] = []
    const conTran: string[] = []
    postcss.parse(CSS_DOC_BLOCKS).walkDecls((decl) => {
      if (!decl.value.includes('--doc-block-nen')) return
      const dich = decl.value.includes('var(--doc-block-nen, var(--bg))') ? coFallback : conTran
      dich.push(`${(decl.parent as Rule).selector} { ${decl.prop} }`)
    })

    expect(coFallback).toHaveLength(3)
    expect(conTran).toEqual([])
  })

  /*
   * Token app (ngoài bảng shiki) mà trang công khai CÒN ĐỌC ĐƯỢC ở chế độ chỉ
   * xem, và `index.css` khai lại ở khối tối. Thiếu bất kỳ cái nào trong
   * `token:doc` là người xem để máy ở dark mode nhận giá trị TỐI giữa một trang
   * cố tình khoá sáng.
   *
   * Danh sách tường minh chứ không quét tự động: quét mọi `var(--x)` trong
   * `App.css` sẽ kéo theo hàng chục token của chrome app (sidebar, modal, toast)
   * mà trang công khai không bao giờ render — một gate ồn tới mức người ta sẽ
   * tắt nó. Mỗi mục dưới đây kèm ĐƯỜNG TỚI đã truy được, nên khi ai đó xoá một
   * dòng khỏi `token:doc` thì lý do vì sao nó ở đó nằm ngay cạnh.
   *
   * Giá trị đúng TRÍCH TỪ `:root` bản sáng của `index.css`, không chép tay: đổi
   * bảng màu ở đó mà bản sao trong `publicPage.css` đứng yên cũng là trôi lệch.
   */
  const TOKEN_PHAI_KHOA: readonly (readonly [string, string])[] = [
    ['--status-ok', "codeBlock.css `.code-copy-button[data-state='copied']` — nút chép CÓ render ở chế độ chỉ đọc"],
    ['--status-err', "codeBlock.css `.code-copy-button[data-state='error']`"],
    ['--shadow-2', 'App.css `.public-toc-fab` và `.public-toc:hover` — mục lục nằm TRONG .public-layout'],
    ['--error-bg', 'App.css `.lazy-chunk-failed` — PublicPage bọc hai LazyChunkBoundary'],
    ['--error-text', 'App.css `.lazy-chunk-failed`'],
    ['--error-border', 'App.css `.lazy-chunk-failed`'],
    ['--status-warn', "docBlocks.css `.doc-callout[data-tone='warn']` — sắc thái Lưu ý"],
  ]

  it('khoá luôn token app mà trang công khai còn đọc ở chế độ chỉ xem', () => {
    const sang = khaiBaoCuaRule(rootSangCuaIndex(), () => true)
    const doc = khaiBaoCuaRule(ruleTheoMarker('token:doc'), () => true)

    // Chống xanh rỗng ruột: token bị đổi tên ở index.css thì phép so bên dưới
    // sẽ so `undefined` với `undefined` và luôn đạt.
    const khongCoNguon = TOKEN_PHAI_KHOA.filter(([ten]) => !sang.has(ten)).map(([ten]) => ten)
    expect(khongCoNguon, `Không còn trong :root sáng của index.css: ${khongCoNguon.join(', ')}`).toEqual([])

    const thieu = TOKEN_PHAI_KHOA.filter(([ten]) => !doc.has(ten)).map(
      ([ten, viSao]) => `${ten} (${viSao})`,
    )
    expect(thieu, `Khối khoá sáng thiếu token:\n  ${thieu.join('\n  ')}`).toEqual([])

    const lech = TOKEN_PHAI_KHOA.filter(([ten]) => doc.get(ten) !== sang.get(ten)).map(
      ([ten]) => `${ten}: ${doc.get(ten)} ≠ ${sang.get(ten)}`,
    )
    expect(lech, `Đã trôi lệch khỏi bản sáng của index.css: ${lech.join(' | ')}`).toEqual([])
  })
})

/*
 * Bốn rule card chỉ được kiểm SELECTOR ở khối trên. Selector đúng mà khai báo
 * sai thì card vẫn hỏng — và đó chính là cách hai lỗi hiển thị lọt qua vòng
 * review tự động: `background` biến mất khỏi `card:than` thì mọi ca selector vẫn
 * xanh, card vẫn mất nền trắng.
 */
describe('khai báo của bốn rule card', () => {
  it('mốc và thân dựng đủ nền + viền — card không thể trong suốt', () => {
    const moc = khaiBaoCuaRule(ruleTheoMarker('card:moc'), () => true)
    expect(moc.get('background'), 'card:moc phải có nền trắng').toBeDefined()
    expect(moc.get('border'), 'card:moc phải có viền quanh').toBeDefined()

    const than = khaiBaoCuaRule(ruleTheoMarker('card:than'), () => true)
    expect(than.get('background'), 'card:than phải có nền trắng').toBeDefined()
    expect(than.get('border-left'), 'card:than phải có viền trái').toBeDefined()
    expect(than.get('border-right'), 'card:than phải có viền phải').toBeDefined()
  })

  it('hai rule đáy card không trôi lệch khỏi nhau', () => {
    // `card:day` và `card:day-cuoi` vẽ CÙNG một thứ (đáy của một card) cho hai
    // ca khác nhau. Chúng chép tay cùng bộ khai báo, nên sửa một mà quên cái
    // kia là card đóng bằng hai kiểu khác nhau tuỳ vị trí trong trang.
    const day = khaiBaoCuaRule(ruleTheoMarker('card:day'), () => true)
    const cuoi = khaiBaoCuaRule(ruleTheoMarker('card:day-cuoi'), () => true)
    expect(day.size).toBeGreaterThan(2)
    expect(Object.fromEntries(cuoi)).toEqual(Object.fromEntries(day))
  })

  it('đáy card KHÔNG dùng border-radius shorthand — nó xoá bo góc trên của mốc', () => {
    // `card:moc` bo hai góc TRÊN. Một block có thể khớp cả mốc lẫn đáy (card
    // gồm đúng một H2, hoặc H2 nằm giữa hai H2 khác), và shorthand
    // `border-radius: 0 0 R R` ghi đè TRỌN bốn góc — hai góc trên thành vuông
    // trong khi ba cạnh viền vẫn đủ, tức một card méo. Longhand chỉ chạm hai
    // góc dưới nên hai rule chồng nhau mà không giẫm chân.
    for (const marker of ['card:day', 'card:day-cuoi']) {
      const decl = khaiBaoCuaRule(ruleTheoMarker(marker), () => true)
      expect(decl.has('border-radius'), `${marker} còn dùng shorthand border-radius`).toBe(false)
      expect(decl.has('border-bottom-left-radius'), `${marker} thiếu bo góc dưới-trái`).toBe(true)
      expect(decl.has('border-bottom-right-radius'), `${marker} thiếu bo góc dưới-phải`).toBe(true)
    }
  })

  it('cột editor giữ nền xám của trang, không lấy màu card', () => {
    // Khẳng định GIÁN TIẾP, vì chuỗi thật là: `--bg` (khối này) →
    // `--bn-colors-editor-background` (`blocknote-overrides.css:28`) → nền của
    // `.bn-editor`. jsdom không dựng được chuỗi đó (không có cascade lẫn
    // `var()` thật), nên thứ khoá được ở đây là chính khai báo trong file.
    //
    // Đặt `--bg` bằng màu card thì CẢ cột nội dung thành trắng: card trắng nằm
    // trên nền trắng, khoảng giữa hai card cũng trắng, và nền xám chỉ còn thấy
    // ở hai bên lề ngoài editor — không phải bố cục "card nổi trên nền xám".
    // Ba rule card tự đặt `background: var(--doc-card)` nên card vẫn trắng.
    const doc = khaiBaoCuaRule(ruleTheoMarker('token:doc'), () => true)
    const nenTrang = doc.get('background')
    // Chống xanh rỗng ruột: hai vế cùng `undefined` cũng "bằng nhau".
    expect(nenTrang, 'khối token:doc phải tự khai `background`').toBeDefined()
    expect(doc.get('--bg')).toBe(nenTrang)
    expect(doc.get('--bg')).not.toBe(doc.get('--doc-card'))
    expect(doc.get('--bg')).not.toBe('var(--doc-card)')
  })
})

describe('trang form: một thẻ bằng :has, vô hiệu card H2 bên trong', () => {
  it('rule thẻ nhắm .public-page có .form-dien, dựng nền + viền + bo + dải accent', () => {
    const the = ruleTheoMarker('form:the')
    expect(the.selector).toBe('.public-page:has(> div > .form-dien)')
    const kb = khaiBaoCuaRule(the, () => true)
    expect(kb.get('position')).toBe('relative')
    expect(kb.get('background')).toContain('--doc-card')
    expect(kb.get('border')).toContain('--border')
    expect(kb.get('--text-h')).toBe('var(--text)')
    // Thẻ có viền + bóng nên cần lề NGOÀI — thiếu nó thẻ dán sát mép
    // viewport, dải accent nằm đúng y=0, góc bo trên bị cắt.
    expect(kb.get('margin')).toContain('auto')
    // Lề ngoài của thẻ không được sập qua layout (dải canvas trên đầu trang).
    const bfc = ruleTheoMarker('form:layout-bfc')
    expect(bfc.selector).toBe('.public-layout:has(> .public-page > div > .form-dien)')
    expect(khaiBaoCuaRule(bfc, () => true).get('display')).toBe('flow-root')
    const dai = ruleTheoMarker('form:dai')
    expect(dai.selector).toBe('.public-page:has(> div > .form-dien)::before')
    expect(khaiBaoCuaRule(dai, () => true).get('background')).toBe('var(--accent)')
  })
  it('rule ghim bề rộng thắng được max-width:none khi data-width=full', () => {
    // `.public-page` (App.css) đã 900px sẵn, chỉ bị `.public-layout[data-width='full']
    // .public-page { max-width: none }` (App.css:1686, specificity (0,3,0)) gỡ khi
    // khách đã bật full-width — pref lưu localStorage DÙNG CHUNG toàn origin
    // (`publicPrefs.ts`), và nút để tắt đã bị `form:an-toggle` ẩn ngay trên trang
    // form. `.public-page:has(> div > .form-dien)` một mình chỉ (0,2,1), thua cột
    // thứ hai (2 < 3) nên cần rule riêng cộng thêm `.public-layout[data-width='full']`
    // để lên (0,4,1) mới thắng chắc.
    const full = ruleTheoMarker('form:the-full')
    expect(full.selector).toBe(".public-layout[data-width='full'] .public-page:has(> div > .form-dien)")
    const kbFull = khaiBaoCuaRule(full, () => true)
    expect(kbFull.get('max-width')).toBe('900px')
    // `App.css` ≥1024px đẩy `padding-right: 72px` với (0,3,0) — thắng shorthand
    // `padding` của `form:the`; thiếu dòng này thẻ full-width lệch lề phải 72px.
    expect(kbFull.get('padding-right')).toBe('var(--doc-pad-x, 28px)')
  })
  it('rule huỷ card đứng SAU bốn rule card và vô hiệu đủ nền/viền/bóng/padding', () => {
    const huy = ruleTheoMarker('form:huy-card')
    const dayCuoi = ruleTheoMarker('card:day-cuoi')
    expect(huy.source!.start!.line).toBeGreaterThan(dayCuoi.source!.start!.line)
    const kb = khaiBaoCuaRule(huy, () => true)
    for (const [p, v] of [['background', 'none'], ['border-left', '0'], ['border-right', '0'], ['border-bottom', '0'], ['box-shadow', 'none'], ['border-radius', '0'], ['padding-left', '0'], ['padding-right', '0'], ['padding-bottom', '0']] as const) {
      expect(`${p}=${kb.get(p)}`).toBe(`${p}=${v}`)
    }
    // Specificity của rule này (0,7,1) THUA bốn rule card ((0,9,0)…(0,15,0)) —
    // chỉ `!important` mới thắng; thiếu một khai báo là card-trong-card quay lại.
    const quanTrong: string[] = []
    huy.walkDecls((d) => { if (d.important) quanTrong.push(d.prop) })
    expect([...new Set(quanTrong)].sort()).toEqual(['background', 'border-bottom', 'border-left', 'border-radius', 'border-right', 'box-shadow', 'padding-bottom', 'padding-left', 'padding-right'])
    expect(huy.selector).toContain(".public-layout[data-layout='doc'] .public-page:has(> div > .form-dien) .bn-editor > .bn-block-group > .bn-block-outer")
    // Ba khai báo MÉP TRÊN tách sang rule riêng và CHỪA block
    // docTag — `tag:ke` (kẻ ngăn trên dãy nhãn) cũng đặt đúng ba thuộc tính đó
    // với specificity thấp hơn, nên rule huỷ chung xoá luôn nó. `padding-top`
    // bắt buộc có mặt: `card:moc` đặt `padding: 24px … 0` trên chính block H2
    // mà không rule nào khác huỷ — 24px đó cộng dồn với `form:h2`.
    const tren = ruleTheoMarker('form:huy-card-tren')
    expect(tren.source!.start!.line).toBeGreaterThan(huy.source!.start!.line)
    const kbTren = khaiBaoCuaRule(tren, () => true)
    expect([...kbTren.entries()].sort()).toEqual([['border-top', '0'], ['margin-top', '0'], ['padding-top', '0']])
    const quanTrongTren: string[] = []
    tren.walkDecls((d) => { if (d.important) quanTrongTren.push(d.prop) })
    expect(quanTrongTren.sort()).toEqual(['border-top', 'margin-top', 'padding-top'])
    expect(tren.selector).toContain(":not(:has(> .bn-block > .react-renderer > .bn-block-content[data-content-type='docTag']))")
    // `tag:ke-dau` không được mang `!important` — hai rule huỷ ở trên là chỗ
    // DUY NHẤT trong file dùng nó (docstring khối form).
    const keDau = ruleTheoMarker('tag:ke-dau')
    keDau.walkDecls((d) => expect(d.important).toBeFalsy())
  })
  it('nút mở rộng cột bị ẩn trong form', () => {
    const an = ruleTheoMarker('form:an-toggle')
    expect(an.selector).toBe('.public-page:has(> div > .form-dien) .public-width-toggle')
    expect(khaiBaoCuaRule(an, () => true).get('display')).toBe('none')
  })
  it('câu hỏi ở chế độ điền: bỏ ô xám, full-width, có số thứ tự bằng counter', () => {
    const cau = ruleTheoMarker('form:cau')
    expect(cau.selector).toBe('.form-dien .form-question.is-dien')
    const kb = khaiBaoCuaRule(cau, () => true)
    expect(kb.get('border')).toBe('0')
    expect(kb.get('background')).toBe('none')
    expect(kb.get('counter-increment')).toBe('cau')
    // `.bn-block-content` là flex container: thiếu `width: 100%` thì block co
    // theo nội dung — kẻ phân cách so le, textarea hẹp bằng placeholder.
    expect(kb.get('width')).toBe('100%')
    // MỘT rule cho cả prompt lẫn nhãn ô tick; số thứ tự
    // dùng cú pháp alt-text `counter(cau) / ''` để KHÔNG lọt vào accessible name
    // của ô tick ("1. Họ tên" → "Họ tên"), kèm fallback `counter(cau)` đứng
    // TRƯỚC cho trình duyệt chưa hiểu dấu `/` (khai báo không hiểu bị bỏ, khai
    // báo trước vẫn còn số).
    const so = ruleTheoMarker('form:so')
    expect(so.selector.replace(/\s+/g, ' ')).toBe(
      '.form-dien .form-question.is-dien > .form-question-prompt::before, .form-dien .form-question.is-dien > .form-question-check-row::before',
    )
    const contentSo: string[] = []
    so.walkDecls('content', (d) => { contentSo.push(d.value) })
    expect(contentSo).toEqual(['counter(cau)', "counter(cau) / ''"])
    // Chỉ còn đúng MỘT rule `::before` số thứ tự ngoài khối mobile (S1: hai bản
    // gần trùng đã gộp) và không còn khai lại `.form-question-unit-text` (đã có
    // ở templateBlocks.css).
    const cacRuleSo: Rule[] = []
    postcss.parse(CSS).walkRules((r) => { if (r.selector.includes('.form-question-check-row::before') && r.parent?.type === 'root') cacRuleSo.push(r) })
    expect(cacRuleSo).toHaveLength(1)
    expect(CSS.includes('.form-dien .form-question-unit-text')).toBe(false)
  })
  it('câu hỏi đứng NGAY SAU heading H2 không có kẻ trên (hai vạch dính nhau)', () => {
    const sauH2 = ruleTheoMarker('form:cau-sau-h2')
    expect(sauH2.selector.replace(/\s+/g, ' ')).toBe(
      ".form-dien .bn-block-outer:has(> .bn-block > .bn-block-content[data-content-type='heading'][data-level='2']) + .bn-block-outer .form-question.is-dien",
    )
    expect(khaiBaoCuaRule(sauH2, () => true).get('border-top')).toBe('0')
    expect(sauH2.source!.start!.line).toBeGreaterThan(ruleTheoMarker('form:cau').source!.start!.line)
  })
  it('kiểu ghi chú: thẻ form có nền/viền pha accent để không lẫn vào nền trang', () => {
    const ghiChu = ruleTheoMarker('form:the-ghi-chu')
    expect(ghiChu.selector).toBe(".public-layout[data-layout='note'] .public-page:has(> div > .form-dien)")
    const kb = khaiBaoCuaRule(ghiChu, () => true)
    // Pha từ `--accent` (kiểu ghi chú: vàng đất của app) trên
    // token nền/viền — không hex mới, dark theme tự đúng qua token.
    expect(kb.get('background')).toBe('color-mix(in srgb, var(--accent) 4%, var(--bg))')
    expect(kb.get('border-color')).toBe('color-mix(in srgb, var(--accent) 30%, var(--border))')
    expect(ghiChu.source!.start!.line).toBeGreaterThan(ruleTheoMarker('form:the').source!.start!.line)
  })
  it('dấu tick màn cảm ơn là trang trí: content mang alt-text rỗng, có fallback', () => {
    const camOn = ruleTheoMarker('form:cam-on')
    expect(camOn.selector).toBe('.form-dien-cam-on')
    const tick = camOn.next()
    expect(tick?.type === 'rule' ? tick.selector : null).toBe('.form-dien-cam-on::before')
    const contentTick: string[] = []
    ;(tick as Rule).walkDecls('content', (d) => { contentTick.push(d.value) })
    expect(contentTick).toEqual(["'\u2713'", "'\u2713' / ''"])
  })
  it('kiểu tài liệu: cột nội dung trong form cùng bề mặt với thẻ (không panel xám)', () => {
    const cot = ruleTheoMarker('form:cot-nen')
    expect(cot.selector).toBe(".public-layout[data-layout='doc'] .public-page:has(> div > .form-dien)")
    expect(khaiBaoCuaRule(cot, () => true).get('--bg')).toBe('var(--doc-card)')
  })
  it('lựa chọn dạng thẻ: đang chọn đổi viền accent; focus dùng --focus-ring', () => {
    const chon = ruleTheoMarker('form:lua-chon-chon')
    expect(chon.selector).toContain(':has(input:checked)')
    expect(khaiBaoCuaRule(chon, () => true).get('border-color')).toBe('var(--accent)')
    const focus = ruleTheoMarker('form:lua-chon-focus')
    expect(khaiBaoCuaRule(focus, () => true).get('outline')).toBe('1px solid var(--focus-ring)')
    // Thẻ đã là chỉ báo focus duy nhất — chính ô tick bên trong phải tắt
    // ring riêng của nó (`input[type='checkbox']:focus-visible` ở App.css và
    // ring toàn cục của radio ở index.css), nếu không hai vòng vàng lồng nhau.
    const sel = selectorTheoMarker('form:lua-chon-focus-input')
    expect(sel).toBe(
      '.form-dien .form-question-option input:focus-visible, .form-dien .form-question-check-row input:focus-visible',
    )
    const ruleFocusInput = ruleTheoMarker('form:lua-chon-focus-input')
    const focusInput = khaiBaoCuaRule(ruleFocusInput, () => true)
    expect(focusInput.get('outline')).toBe('none')
    // Tắt ring riêng phải nằm trong `@supports selector(:has(a))`: rule vẽ vòng
    // quanh thẻ dùng `:has()`, trình duyệt không hiểu mà vẫn tắt ring là mất
    // hẳn chỉ báo focus bàn phím.
    const cha = ruleFocusInput.parent as AtRule | undefined
    expect(cha?.type === 'atrule' && cha.name === 'supports' ? cha.params : null).toBe('selector(:has(a))')
  })
  it('pill thang điểm đang chọn: nền accent, chữ --bg (tương phản đã đo ở .form-dien-nut)', () => {
    const pill = ruleTheoMarker('form:pill-chon')
    expect(pill.selector).toBe(".form-dien .form-question-scale button[aria-pressed='true']")
    const kb = khaiBaoCuaRule(pill, () => true)
    expect(kb.get('background')).toBe('var(--accent)')
    expect(kb.get('color')).toBe('var(--bg)')
  })
  it('rule tinh chỉnh theo kiểu control (textarea/số/ngày/select) mang .is-dien để hoà (0,4,1) với rule :is() chung', () => {
    // Rule chung `.form-dien .form-question :is(input:not(…):not(…), select, textarea)` luôn
    // (0,4,1) DÙ nó đang khớp select/textarea, vì specificity của `:is()` lấy nhánh CAO NHẤT
    // trong danh sách đối số bất kể nhánh nào thật sự khớp phần tử (CSS Selectors L4). Bốn rule
    // tinh chỉnh theo kiểu cụ thể thiếu `.is-dien` chỉ đạt (0,3,1) — luôn thua rule chung bất kể
    // đứng trước hay sau trong file, nên `max-width`/`background-image` riêng của chúng bị đè.
    const tuKhoa = ['form-question-text', 'form-question-number-row', 'form-question-date', 'form-question-select']
    let soRule = 0
    postcss.parse(CSS).walkRules((rule) => {
      if (!rule.selector.includes('.form-dien')) return
      if (!tuKhoa.some((k) => rule.selector.includes(k))) return
      soRule += 1
      expect(rule.selector).toContain('.form-question.is-dien')
    })
    expect(soRule).toBeGreaterThanOrEqual(4)
  })
  it('ô Tên/Email: nhãn giữ cỡ caption, input kế thừa cỡ chữ thân trang', () => {
    const nhan = ruleTheoMarker('form:danh-tinh-nhan')
    expect(nhan.selector).toBe('.form-dien-truong > span')
    const kb = khaiBaoCuaRule(nhan, () => true)
    expect(kb.get('font-size')).toBe('var(--text-caption-size)')
    expect(kb.get('font-weight')).toBe('600')
    expect(kb.get('color')).toBe('var(--text-secondary)')

    // AST: không rule nào còn đặt font-size lên chính `.form-dien-truong` (cái
    // BỌC input) — trước bản vá, input ăn nguyên 12px qua `font: inherit` vì
    // nhãn và input dùng chung một `<label>`, nhỏ hơn mọi control khác trên
    // trang và còn kích Safari iOS phóng to khi focus.
    const roLech: string[] = []
    postcss.parse(CSS).walkRules((rule) => {
      if (!rule.selector.includes('form-dien-truong')) return
      if (rule.selector.includes('> span')) return
      if (rule.nodes.some((n) => n.type === 'decl' && n.prop === 'font-size')) {
        roLech.push(rule.selector)
      }
    })
    expect(roLech).toEqual([])
  })
  it('chân form không còn sticky; tiến độ có thanh accent; nút phụ kiểu outline', () => {
    const chan = ruleTheoMarker('form:chan')
    const kb = khaiBaoCuaRule(chan, () => true)
    expect(kb.get('position')).toBeUndefined()
    expect(kb.get('border-top')).toContain('--border')
    expect(CSS).not.toMatch(/\.public-layout\[data-layout='doc'\]\s+\.form-dien-chan/)
    const thanh = ruleTheoMarker('form:tien-do-thanh')
    expect(thanh.selector).toBe('.form-dien-tien-do-thanh > span')
    expect(khaiBaoCuaRule(thanh, () => true).get('background')).toBe('var(--accent)')
    const phu = ruleTheoMarker('form:nut-phu')
    expect(phu.selector).toBe('.form-dien-nut.is-phu')
    expect(khaiBaoCuaRule(phu, () => true).get('background')).toBe('none')
  })
  it('mobile ≤767px (mốc của App.css): nút gửi full-width, thẻ bớt padding, lề ngoài co lại, pref full không lệch lề', () => {
    const mq = postcss
      .parse(CSS)
      .nodes.find(
        (n): n is AtRule =>
          n.type === 'atrule' && n.params.includes('max-width: 767px') && n.toString().includes('form-dien-chan-hang'),
      )
    expect(mq).toBeDefined()
    const the = mq!.nodes!.find((n): n is Rule => n.type === 'rule' && n.selector.includes('.form-dien)'))
    expect(the, 'không tìm thấy rule thẻ trong khối mobile').toBeDefined()
    const kb = khaiBaoCuaRule(the!, () => true)
    // Lề ngoài co từ --space-6 (desktop, `form:the`) xuống --space-3 ở
    // mobile — mép hẹp nên lề bằng desktop ăn quá nhiều bề rộng chữ.
    expect(kb.get('margin')).toBe('var(--space-3)')
    // Khách đã lưu pref "Mở rộng cột nội dung" (localStorage dùng chung
    // toàn origin) rồi mở form trên điện thoại vẫn mang theo data-width='full'
    // — rule padding-right 28px của `form:the-full` (0,4,1), không có media,
    // sẽ ghim lệch phải nếu selector này không cộng thêm chính điều kiện đó để
    // hoà specificity rồi thắng nhờ đứng sau trong file.
    expect(the!.selector).toContain("[data-width='full']")
  })
})

// Rail mục lục (≥1024px) và mini player YouTube nổi cùng neo góc phải. Đo
// bằng CSS thật: 1024×768 chồng từ ~13 heading, 1440×900 từ ~27 heading.
describe('rail mục lục né mini player YouTube', () => {
  const CSS_YOUTUBE = readFileSync(path.join(DIR, '..', 'blocknote', 'blocks', 'youtube', 'youtube.css'), 'utf8')
  const zCuaPlayerNoi = (): number => {
    let z: number | undefined
    postcss.parse(CSS_YOUTUBE).walkRules((rule) => {
      if (rule.selector.trim() !== ".youtube-hop[data-noi='true']") return
      rule.walkDecls('z-index', (d) => {
        z = Number(d.value)
      })
    })
    if (z === undefined) throw new Error("youtube.css mất z-index của .youtube-hop[data-noi='true']")
    return z
  }
  const trongMediaRail = (rule: Rule): boolean =>
    rule.parent?.type === 'atrule' && (rule.parent as AtRule).params.includes('min-width: 1024px')

  it('player nổi dời sang trái rail, chỉ trên trang có mục lục và chỉ ở dải rail', () => {
    const r = ruleTheoMarker('toc:ne-player')
    expect(r.selector.replace(/\s+/g, ' ').trim()).toBe(
      ".public-layout:has(.public-toc) .youtube-hop[data-noi='true']",
    )
    expect(trongMediaRail(r)).toBe(true)
    const kb = khaiBaoCuaRule(r, () => true)
    expect(kb.get('right')).toMatch(/var\(--space-4\).*\d+px.*var\(--space-3\)/)
    expect(kb.get('max-width')).toMatch(/100vw/)
  })

  it('rail đang nở (hover/focus) nổi trên player nhưng dưới lớp phủ 100', () => {
    const r = ruleTheoMarker('toc:no-tren-player')
    expect(trongMediaRail(r)).toBe(true)
    expect(r.selector).toContain('.public-toc:hover')
    expect(r.selector).toContain('.public-toc:focus-within')
    const z = Number(khaiBaoCuaRule(r, (p) => p === 'z-index').get('z-index'))
    expect(z).toBeGreaterThan(zCuaPlayerNoi())
    expect(z).toBeLessThan(100)
  })
})
