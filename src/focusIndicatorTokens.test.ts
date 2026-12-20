import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// WHY: mọi CHỈ BÁO FOCUS dùng CHUNG một token `--focus-ring`
// (= `var(--border)`: xám mảnh, nhạt, 1px) — giống ô tiêu đề trang. Ring vàng
// 2px `--accent-bar` bung ra ở ô email / select của panel chia sẻ là nặng nề,
// và không thể nhớ được ô nào tắt ô nào giữ.
//
// `--accent-bar` KHÔNG mất: nó vẫn là vạch trang đang chọn ở sidebar và gạch
// dưới tab đang mở — đó là chỉ báo TRẠNG THÁI, không phải focus. `--accent` vẫn
// giữ nguyên ở những chỗ nó làm NỀN có chữ/núm đè lên (menu BlockNote, công tắc
// chia sẻ, checkbox) hoặc làm chấm đồ hoạ cần tách khỏi nền sidebar. Gate này
// khoá cả hai chiều: không rule :focus nào được dùng hai token vàng, và các nền
// vàng không bị "dọn cho đồng bộ" sang xám.
const srcDir = path.dirname(fileURLToPath(import.meta.url))
// Bỏ comment trước khi quét: comment giải thích thường chứa chính chuỗi
// `outline: none` / `--accent-bar` đang bị cấm, quét thô sẽ đỏ giả.
const read = (p: string) =>
  readFileSync(path.resolve(srcDir, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const appCss = read('./App.css')
const indexCss = read('./index.css')
const codeBlockCss = read('./blocknote/codeBlock.css')
const bnCss = read('./blocknote/blocknote-overrides.css')
const publicCss = read('./public/publicPage.css')

/** Thân của rule đầu tiên có selector khớp — so khớp trên chuỗi selector thô. */
function ruleBody(css: string, selectorPart: string): string {
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  const hit = blocks.find((b) => b[1].includes(selectorPart))
  return hit?.[2] ?? ''
}

// Derived from the file system, not hand-listed: a stylesheet missing from a
// hand list is a green gate while the invariant is broken in exactly that
// file (templateBlocks.css, formula.css and AiPromptCard.css each sat
// outside such a list once). No exclusions: every .css under
// src/ is scanned.
const MOI_STYLESHEET: (readonly [string, string])[] = (readdirSync(srcDir, { recursive: true }) as string[])
  .filter((f) => f.endsWith('.css'))
  .map((f) => f.replaceAll('\\', '/'))
  .sort()
  .map((f) => [f, read('./' + f)] as const)

describe('chỉ báo focus dùng CHUNG token --focus-ring: xám mảnh 1px', () => {
  it('ring focus toàn cục (index.css): 1px solid var(--focus-ring)', () => {
    const body = ruleBody(indexCss, '[tabindex]:not([contenteditable]):focus-visible')
    expect(body).not.toBe('')
    expect(body).toMatch(/outline:\s*1px solid var\(--focus-ring\)/)
  })

  it.each([
    // [tên gọi, css, mảnh selector] — các rule khai riêng vì ring toàn cục
    // không phủ tới (<a>, <li>, panel tabIndex -1, thẻ :has()).
    ['ring focus checkbox', appCss, "input[type='checkbox']:focus-visible"],
    ['badge trang công khai (<a>)', appCss, '.page-public-badge:focus-visible'],
    ['link mở trang chia sẻ (<a>)', appCss, '.share-open:focus-visible'],
    ['panel lịch sử', appCss, '.lich-su-panel:focus-visible'],
    ['listbox lịch sử', appCss, '.lich-su-listbox:focus-visible'],
    ['thẻ lựa chọn form công khai', publicCss, '.form-dien .form-question-option:has(input:focus-visible)'],
  ])('%s', (_ten, css, selector) => {
    const body = ruleBody(css, selector)
    expect(body, `không tìm thấy rule ${selector}`).not.toBe('')
    expect(body).toMatch(/outline:\s*1px solid var\(--focus-ring\)/)
  })

  // Lưới quét TỔNG QUÁT: bắt cả rule focus mới thêm sau này mà quên đổi token,
  // hoặc ai đó "khôi phục" ring vàng ở một ô lẻ. Không có ngoại lệ nào.
  it('KHÔNG rule :focus nào trong app còn dùng var(--accent) hay var(--accent-bar)', () => {
    const sotLai: string[] = []
    for (const [ten, css] of MOI_STYLESHEET) {
      for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!selector.includes(':focus')) continue
        if (/var\(--accent(-bar)?\)/.test(body)) sotLai.push(`${ten}: ${selector.trim()}`)
      }
    }
    expect(sotLai).toEqual([])
  })

  // Đã có ring toàn cục thì mọi rule :focus khai `outline` riêng đều phải cùng
  // độ dày và token — một chỗ 2px hay màu khác là chỗ DUY NHẤT lệch, đúng thứ
  // quy ước ring chung muốn xoá. `outline: none` vẫn được phép khi rule đó CỐ Ý tắt
  // ring lồng nhau (ô tick bên trong thẻ đã có ring ở publicPage.css).
  it('mọi rule :focus khai outline đều là 1px var(--focus-ring) hoặc none', () => {
    const lech: string[] = []
    for (const [ten, css] of MOI_STYLESHEET) {
      for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!selector.includes(':focus')) continue
        const outline = body.match(/outline:\s*([^;]+);/)?.[1]?.trim()
        if (!outline) continue
        if (outline !== 'none' && outline !== '1px solid var(--focus-ring)') {
          lech.push(`${ten}: ${selector.trim()} → ${outline}`)
        }
      }
    }
    expect(lech).toEqual([])
  })
})

describe('các ô không có ring riêng mà dùng ring toàn cục', () => {
  // WHY: ba ô này (tiêu đề trang, ô tìm kiếm, hai ô ở hàng tab) không được có
  // chỉ báo focus RIÊNG. Ring toàn cục là xám mảnh nên một ngoại lệ riêng không
  // có lý do tồn tại — giữ lại là lệch nhau về sau. Gate này chặn việc chúng lặng lẽ quay lại.
  it.each([
    '.page-title-input:focus-visible',
    '.search-input:focus-visible',
    '.category-picker-input:focus-visible',
    '.category-name-input:focus-visible',
  ])('%s không còn rule riêng', (selector) => {
    expect(ruleBody(appCss, selector)).toBe('')
  })

  it('.page-title-input:focus chỉ tắt nền hover, không vẽ ring riêng', () => {
    const body = ruleBody(appCss, '.page-title-input:focus')
    expect(body).toMatch(/background:\s*transparent/)
    expect(body).not.toMatch(/box-shadow|outline/)
  })

  it('.code-lang-search không còn rule :focus riêng', () => {
    expect(ruleBody(codeBlockCss, '.code-lang-search:focus')).toBe('')
  })
})

describe('--accent GIỮ NGUYÊN ở nơi làm nền/đồ hoạ cần tương phản', () => {
  // Bốn chỗ dưới đây KHÔNG được gộp sang --focus-ring. Ba chỗ đầu đã có gate
  // riêng (syncStatusColors, legacyEditorRemoval, blocknote-overrides) nhưng
  // liệt kê lại ở đây để người đọc thấy trọn ranh giới tại MỘT chỗ.
  it('công tắc chia sẻ bật: núm TRẮNG nằm trên nền này nên cần vàng đất sẫm', () => {
    const body = ruleBody(appCss, ".share-switch[aria-checked='true']")
    expect(body).toContain('var(--accent)')
  })

  it('accent-color checkbox: dấu tick do trình duyệt vẽ màu trắng', () => {
    expect(appCss).toMatch(/accent-color:\s*var\(--accent\)/)
  })

  it('nền mục đang chọn của BlockNote: chữ lấy màu --bg (trắng ở light)', () => {
    expect(bnCss).toMatch(/--bn-colors-selected-background:\s*var\(--accent\)/)
  })

  it('chấm sync "connecting": phải tách được khỏi nền sidebar (≥3:1)', () => {
    const body = ruleBody(appCss, ".sync-dot[data-status='connecting']")
    expect(body).toContain('var(--accent)')
  })

  // Mốc thả drag-and-drop, không phải focus: nền của nó là --bg-sidebar-hover,
  // đúng nền .category-tab:hover đã dùng, nên cần vàng đất sẫm để tách ra.
  it('viền mốc thả khi kéo trang lên tab: cần tách khỏi nền hover', () => {
    const body = ruleBody(appCss, '.category-tab-wrap.drop-target')
    expect(body).toContain('var(--accent)')
  })
})

describe('--accent-bar còn lại đúng vai trò chỉ báo TRẠNG THÁI', () => {
  it('vạch trang đang chọn ở sidebar vẫn dùng --accent-bar', () => {
    expect(appCss).toMatch(/box-shadow:\s*inset 3px 0 0 var\(--accent-bar\)/)
  })

  it('token --accent-bar khai đủ ở cả 4 khối theme của index.css', () => {
    expect(indexCss.match(/--accent-bar:/g)?.length).toBe(4)
  })
})

describe('token --focus-ring', () => {
  it('khai MỘT lần ở :root và trỏ sang var(--border) để tự theo theme lẫn layout doc', () => {
    // publicPage.css layout doc đổi `--border: var(--doc-line)`; trỏ theo biến
    // thay vì mã màu để ring focus đi theo mà không phải khai lại ở đó.
    expect(indexCss.match(/--focus-ring:/g)?.length).toBe(1)
    expect(indexCss).toMatch(/--focus-ring:\s*var\(--border\)/)
  })

  it('không còn tên cũ --accent-sidebar-bar sót lại', () => {
    expect(indexCss).not.toContain('--accent-sidebar-bar')
    expect(appCss).not.toContain('--accent-sidebar-bar')
  })
})
