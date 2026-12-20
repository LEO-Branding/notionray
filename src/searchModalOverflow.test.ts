// WHY file riêng thay vì thêm vào TrashModal.test.tsx: bug là ở RULE CSS dùng
// CHUNG (.search-modal trong App.css) — cả SearchModal lẫn TrashModal cùng
// dùng khung này, sửa/hỏng ở một nơi ảnh hưởng cả hai. jsdom không chạy layout
// engine thật (mọi getBoundingClientRect() trả về 0), nên test theo toạ độ
// trong một file .test.tsx render component sẽ luôn xanh bất kể CSS đúng hay
// sai — đúng kiểu "test xanh giả" đã gặp trước đây (xem uiFoundationTokens.test.ts,
// toastContrast.test.ts). Thay vào đó khoá THUỘC TÍNH CSS bằng postcss AST,
// cùng pattern hai file trên: đọc App.css thật, không đoán qua regex chuỗi.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss, { type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

const dir = path.dirname(fileURLToPath(import.meta.url))
const css = readFileSync(path.join(dir, 'App.css'), 'utf8')
const root = postcss.parse(css)

/** Rule `.search-modal` Ở KHỐI GỐC (không nằm trong @media) — nơi khai max-height: 60vh. */
function findBaseSearchModalRule(): Rule | undefined {
  let found: Rule | undefined
  root.walkRules((r) => {
    if (r.selector === '.search-modal' && r.parent?.type === 'root' && !found) found = r
  })
  return found
}

describe('.search-modal có max-height — bắt buộc tự xử lý tràn (fix modal-tràn Lớp 2)', () => {
  // Hồi quy thật: hộp có `max-height: 60vh` nhưng `overflow: visible` (mặc
  // định) khiến nội dung cao hơn trần (vd .empty-state minh hoạ SVG ~180px)
  // đổ ra ngoài khung, đè lên overlay phía sau thay vì bị cắt/cuộn. Test này
  // khoá: rule có max-height thì BẮT BUỘC cũng phải khai overflow-y khác
  // 'visible' — thiếu là tràn lại tái diễn, không cần chờ mắt người phát hiện.
  it('khai overflow-y khác "visible" trong CÙNG rule với max-height', () => {
    const rule = findBaseSearchModalRule()
    expect(rule, '.search-modal (khối gốc)').toBeDefined()

    const decls = new Map<string, string>()
    rule!.walkDecls((d) => {
      decls.set(d.prop, d.value)
    })

    expect(decls.get('max-height'), 'tiền đề: rule vẫn còn max-height').toBe('60vh')
    expect(decls.has('overflow-y'), 'phải khai overflow-y').toBe(true)
    expect(decls.get('overflow-y')).not.toBe('visible')
  })
})
