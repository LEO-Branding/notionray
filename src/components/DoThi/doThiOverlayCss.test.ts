import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type AtRule, type Declaration, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

// WHY: DoThiDialog mang class "search-overlay do-thi-overlay" và khối khai
// riêng của `.do-thi-overlay` (nền mờ, z-index, hoạt ảnh) đã bị GỠ vì trùng.
// `toHaveClass` trong DoThiDialog.test.tsx chỉ chứng minh chuỗi class có mặt —
// jsdom không áp stylesheet, nên nếu `.search-overlay` bị đổi tên hay mất mấy
// khai báo đó thì overlay đồ thị thành trong suốt, đè lên app mà không gate
// nào đỏ. Đọc thẳng App.css theo nếp blocknote-overrides.css.test.tsx.

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'App.css'),
  'utf8',
)
const root = postcss.parse(css)

/** Chỉ lấy rule ở CẤP GỐC: `walkRules` đi xuyên vào trong `@media`, mà khối
 *  mobile cũng khai lại `.search-overlay` với giá trị khác. */
function khaiBaoGoc(selector: string): Map<string, string> {
  const out = new Map<string, string>()
  root.walkRules((rule: Rule) => {
    if (rule.selector !== selector || rule.parent?.type !== 'root') return
    rule.walkDecls((d: Declaration) => {
      out.set(d.prop, d.value)
    })
  })
  return out
}

describe('overlay đồ thị dùng lại khung .search-overlay', () => {
  const chung = khaiBaoGoc('.search-overlay')
  const rieng = khaiBaoGoc('.do-thi-overlay')

  it('.search-overlay còn giữ đủ phần khung mà .do-thi-overlay dựa vào', () => {
    expect(chung.get('position')).toBe('fixed')
    expect(chung.get('inset')).toBe('0')
    expect(chung.get('background')).toBe('var(--overlay-bg)')
    expect(chung.get('display')).toBe('flex')
    expect(chung.get('z-index')).toBe('110')
    expect(chung.get('animation')).toContain('overlay-fade-in')
  })

  it('.do-thi-overlay CHỈ ghi đè phần canh, không chép lại khung', () => {
    // Chép lại là quay về đúng lỗi trùng lặp cần tránh: hai khối lệch nhau âm thầm.
    expect([...rieng.keys()].sort()).toEqual(['align-items', 'padding-top'])
    // Đồ thị tràn viền, không phải hộp căn giữa cách đỉnh 15vh như search.
    expect(chung.get('align-items')).toBe('flex-start')
    expect(rieng.get('align-items')).toBe('stretch')
    expect(rieng.get('padding-top')).toBe('0')
  })

  it('hoạt ảnh ĐÓNG đi kèm khung chung — đồ thị nhận luôn, không cần khai riêng', () => {
    expect(khaiBaoGoc(".search-overlay[data-state='closed']").get('animation')).toContain('overlay-fade-out')
  })
})

// The toolbar must fit phones without a sideways scroll and keep clear of the search box, card
// and hint at every width. jsdom applies no stylesheet, so the CSS rules are read from the source.
const doThiCss = postcss.parse(
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'doThi.css'), 'utf8'),
)

function khaiBaoTrongMedia(params: string, selector: string): Map<string, string> {
  const out = new Map<string, string>()
  doThiCss.walkAtRules('media', (at: AtRule) => {
    if (at.params !== params) return
    at.walkRules((rule: Rule) => {
      if (rule.selectors.join(', ') !== selector) return
      rule.walkDecls((d: Declaration) => {
        out.set(d.prop, d.value)
      })
    })
  })
  return out
}

const DAY = 'calc(var(--do-thi-thanh-day, 56px) + 10px)'

describe('thanh công cụ đồ thị: lớp phủ nằm dưới đáy ĐO ĐƯỢC của thanh', () => {
  const DIEN_THOAI = '(max-width: 639px)'

  it('điện thoại: thanh xuống dòng, không cuộn ngang, nút đủ cao để bấm', () => {
    const thanh = khaiBaoTrongMedia(DIEN_THOAI, '.do-thi-thanh')
    expect(thanh.get('flex-wrap')).toBe('wrap')
    expect(thanh.has('overflow-x')).toBe(false)
    expect(khaiBaoTrongMedia(DIEN_THOAI, '.do-thi-thanh .do-thi-chon').get('min-height')).toBe('32px')
  })

  it('zoom (điện thoại), thẻ và gợi ý neo vào biến đáy thanh, không phải số cứng', () => {
    expect(khaiBaoTrongMedia(DIEN_THOAI, '.do-thi-zoom').get('top')).toBe(DAY)
    expect(khaiBaoGocDoThi('.do-thi-the').get('top')).toBe(DAY)
    expect(khaiBaoGocDoThi('.do-thi-goi-y').get('top')).toBe(DAY)
  })

  it('thanh chừa khe 8px cho ô tìm ở mọi bề rộng', () => {
    expect(khaiBaoGocDoThi('.do-thi-thanh').get('max-width')).toBe('calc(100% - clamp(150px, 26vw, 280px) - 114px)')
  })

  it('gợi ý canh trái và dừng trước thẻ; điện thoại (thẻ ở đáy) canh giữa lại', () => {
    const g = khaiBaoGocDoThi('.do-thi-goi-y')
    expect(g.get('left')).toBe('14px')
    expect(g.get('max-width')).toBe('calc(100% - 296px)')
    expect(khaiBaoTrongMedia(DIEN_THOAI, '.do-thi-goi-y').get('left')).toBe('50%')
  })

  it('thẻ không bao giờ chạm cột zoom: trần chiều cao theo đáy thanh + chỗ chừa cho zoom, cuộn khi dài', () => {
    const the = khaiBaoGocDoThi('.do-thi-the')
    expect(the.get('max-height')).toBe('calc(100% - var(--do-thi-thanh-day, 56px) - 10px - 132px)')
    expect(the.get('overflow')).toBe('hidden')
    // The repo has no global box-sizing reset: with content-box the 14px padding and 1px border
    // add ~30px on top of max-height and the capped card reaches back into the zoom pad.
    expect(the.get('box-sizing')).toBe('border-box')
    expect(the.get('width')).toBe('290px')
  })

  it('chỉ phần thân thẻ cuộn; nút "Mở trang" được ghim', () => {
    const than = khaiBaoGocDoThi('.do-thi-the-than')
    expect(than.get('overflow-y')).toBe('auto')
    expect(than.get('min-height')).toBe('0')
    expect(khaiBaoGocDoThi('.do-thi-the-mo').get('flex')).toBe('none')
  })

  it('màn hình thấp: zoom nằm ngang (thấp hơn) và trần của thẻ chừa đúng chiều cao đó', () => {
    const THAP = '(max-height: 480px)'
    expect(khaiBaoTrongMedia(THAP, '.do-thi-zoom').get('flex-direction')).toBe('row')
    expect(khaiBaoTrongMedia(THAP, '.do-thi-the').get('max-height')).toBe('calc(100% - var(--do-thi-thanh-day, 56px) - 10px - 68px)')
  })
})

describe('thanh công cụ đồ thị: bố cục điện thoại và máy tính bảng', () => {
  it('điện thoại: thanh bị ẩn (vẫn giữ chỗ để đáy đo được) khi ô tìm đang mở, không thò hàng thứ hai ra dưới ô tìm', () => {
    const an = khaiBaoTrongMedia('(max-width: 639px)', '.do-thi-tim:not(.do-thi-tim-thu) ~ .do-thi-thanh')
    // visibility, not display: --do-thi-thanh-day keeps its measured value, so the zoom pad and card do not jump.
    expect(an.get('visibility')).toBe('hidden')
  })

  it('điện thoại: thẻ chỉ chừa đúng cột zoom nằm dưới thanh (110px + khe 8px), không chừa chỗ của cột zoom ở đáy', () => {
    expect(khaiBaoTrongMedia('(max-width: 639px)', '.do-thi-the').get('max-height')).toBe(
      'calc(100% - var(--do-thi-thanh-day, 56px) - 10px - 118px)',
    )
    // Landscape phone: the zoom pad lies down (40px) under the toolbar.
    expect(khaiBaoTrongMedia('(max-width: 639px) and (max-height: 480px)', '.do-thi-the').get('max-height')).toBe(
      'calc(100% - var(--do-thi-thanh-day, 56px) - 10px - 48px)',
    )
  })

  it('máy tính bảng 640–860px: nút gọn lại để "Cha–con" không rơi một mình xuống hàng hai', () => {
    const TABLET = '(min-width: 640px) and (max-width: 860px)'
    expect(khaiBaoTrongMedia(TABLET, '.do-thi-thanh .do-thi-chon').get('padding')).toBe('6px')
    const thanh = khaiBaoTrongMedia(TABLET, '.do-thi-thanh')
    expect(thanh.get('gap')).toBe('4px')
    expect(thanh.get('padding')).toBe('3px')
  })
})

function khaiBaoGocDoThi(selector: string): Map<string, string> {
  const out = new Map<string, string>()
  doThiCss.each((n) => {
    if (n.type !== 'rule' || n.selectors.join(', ') !== selector) return
    n.walkDecls((d: Declaration) => {
      out.set(d.prop, d.value)
    })
  })
  return out
}
