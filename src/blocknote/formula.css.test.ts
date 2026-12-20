import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const EDITOR_PATH = path.join(DIR, '..', 'components', 'Editor.tsx')
const FORMULA_CSS_PATH = path.join(DIR, 'formula.css')

function read(filePath: string): string {
  return existsSync(filePath) ? readFileSync(filePath, 'utf8') : ''
}

/**
 * Bóc mọi comment `/* … *\/` trước khi soi CSS.
 *
 * BẮT BUỘC, không phải cho gọn: `formula.css` trích nguyên văn khai báo của
 * BlockNote (`.tableWrapper{ padding: 9px …; overflow-y: hidden }`) trong
 * comment để giải thích vì sao phải ghi đè. Soi thẳng vào văn bản thô thì regex
 * bắt phải bản trong comment và gate nói về một rule KHÔNG hề tồn tại — đúng
 * kiểu mù mà gate song sinh ở `codeBlock.css.test.ts` từng dính.
 */
function cssKhongComment(filePath: string): string {
  return read(filePath).replace(/\/\*[\s\S]*?\*\//g, '')
}

describe('formula.css — thứ tự nạp', () => {
  it('Editor nạp formula.css SAU blocknote-overrides.css', () => {
    // Cùng ràng buộc cascade với codeBlock.css (xem gate song sinh ở
    // codeBlock.css.test.ts): các rule ở đây chạm class của BlockNote ở CÙNG bậc
    // specificity, nên file đứng sau mới thắng. Ghim thứ tự import vì đảo hai
    // dòng này là kiểu hồi quy không có triệu chứng nào ngoài "giao diện tự
    // nhiên sai" — nhãn cột/hàng lệch khỏi ô mà không lỗi nào nổ.
    //
    // Tìm SPECIFIER CÓ NHÁY chứ không phải tên file trần: comment ngay trên dòng
    // import cũng nhắc tên file, và nó đứng TRƯỚC dòng import. Khớp chuỗi trần
    // thì `indexOf` bắt được chữ trong comment, nên gate xanh cả khi ai đó bê cả
    // cụm comment + import lên trước `blocknote-overrides.css` (cách việc này
    // thật sự xảy ra — không ai di chuyển import mà bỏ comment lại), lẫn khi xoá
    // hẳn dòng import mà giữ comment. Nháy đơn là thứ chỉ dòng import mới có.
    const editor = read(EDITOR_PATH)
    const overridesAt = editor.indexOf("'../blocknote/blocknote-overrides.css'")
    const formulaAt = editor.indexOf("'../blocknote/formula.css'")

    expect(overridesAt, 'Editor.tsx phải import blocknote-overrides.css').toBeGreaterThan(-1)
    expect(formulaAt, 'Editor.tsx phải import formula.css').toBeGreaterThan(-1)
    expect(formulaAt).toBeGreaterThan(overridesAt)
  })
})

describe('formula.css — nhãn phải thoát được vùng clip của BlockNote', () => {
  // VÌ SAO CẦN GATE NÀY: đây là lỗi mà KHÔNG test đơn vị nào bắt được. jsdom
  // không tính layout — `getBoundingClientRect()` trả 0 và `overflow` của tổ
  // tiên không hề được áp — nên `formulaDecorations` xanh, test mount view thật
  // cũng xanh (nó chỉ đọc `classList`), trong khi trên trình duyệt thật nhãn bị
  // cắt sạch và người dùng KHÔNG THẤY GÌ. Đúng ca đó đã lên tới production một
  // lần (đo tay: nhãn `A` ở y=143 trong khi `<table>` bắt đầu ở
  // y=161 và clip mọi thứ phía trên).
  //
  // Gate đọc CSS dạng văn bản là lưới cuối cùng còn lại.

  it('gỡ overflow:hidden của <table> cho bảng có ô công thức', () => {
    // `@blocknote/core` đặt `table{...;overflow:hidden}`. Nhãn vẽ ở `top`/`left`
    // ÂM nên nằm trọn ngoài mép clip đó. Không gỡ là nhãn vô hình.
    const css = cssKhongComment(FORMULA_CSS_PATH)
    expect(css, 'formula.css phải tồn tại').not.toBe('')
    expect(
      /table:has\(\.formula-cell\)[^{]*\{[^}]*overflow:\s*visible/.test(css),
      'phải có rule đặt overflow: visible cho <table> chứa .formula-cell',
    ).toBe(true)
  })

  it('nới lề cho MỌI .tableWrapper, không bó theo :has() — nếu không bảng sẽ nhảy', () => {
    // Hai điều kiện, cả hai đều bắt buộc:
    //
    // 1. Nới `padding` — vùng padding KHÔNG bị `overflow` cắt (clip xảy ra ở
    //    padding edge), nên đây là chỗ duy nhất nhãn có thể sống mà vẫn nằm
    //    trong `.tableWrapper` vốn có `overflow-y: hidden`. Lưu ý không thể
    //    chữa bằng `overflow-y: visible`: wrapper có `overflow-x: auto`, mà CSS
    //    ép một chiều thành `auto` khi chiều kia không `visible`.
    //
    // 2. Lề phải áp cho MỌI bảng, KHÔNG bó vào `:has(.formula-cell)`. Đây là
    //    chỗ dễ "tối ưu" hỏng nhất: bó lại trông có vẻ sạch hơn (bảng thường
    //    khỏi thụt vào vô ích) nhưng `.formula-cell` xuất hiện đúng lúc con trỏ
    //    vào bảng, nên lề bung ra ngay dưới tay người dùng — bảng nhích 17px
    //    xuống, 25px sang phải, rồi nhảy ngược khi bấm ra. Lề cố định còn giữ
    //    cho bảng có công thức và bảng thường THẲNG HÀNG với nhau.
    const css = cssKhongComment(FORMULA_CSS_PATH)
    const khop = /([^{}]*\.tableWrapper(?!:has)[^{]*)\{([^}]*)\}/.exec(css)
    expect(khop, 'phải có rule .tableWrapper KHÔNG kèm :has()').not.toBeNull()

    expect(
      /\.tableWrapper:has\([^)]*\)[^{]*\{[^}]*padding/.test(css),
      'không được bó lề vào :has() — bó lại là bảng nhảy khi bấm vào',
    ).toBe(false)

    // ĐỦ SỨC THẮNG CASCADE, không chỉ "có mặt trong file".
    //
    // BlockNote khai lề gốc bằng `.bn-editor [data-content-type="table"]
    // .tableWrapper` — specificity (0,3,0). Rút gọn của ta thành
    // `.bn-editor .tableWrapper` chỉ (0,2,0) nên THUA mà không có triệu chứng
    // nào: rule vẫn nằm trong file, chính gate này vẫn xanh, chỉ có lề là không
    // bao giờ áp và nhãn bị cắt trở lại. Đã dính thật một lần — đo trên preview
    // thấy `padding-left` ra 9px thay vì 34px.
    //
    // Gate đọc văn bản KHÔNG tính được cascade, nên đây là thứ gần nhất làm
    // được: đòi selector mang đúng mảnh `[data-content-type=...table...]` mà
    // BlockNote dùng, tức ngang specificity, và formula.css nạp sau nên thắng.
    const selector = khop![1]
    expect(
      /\[data-content-type\s*=\s*['"]?table['"]?\]/.test(selector),
      `selector lề phải kèm [data-content-type='table'] mới đủ specificity thắng BlockNote; đang là: ${selector.trim()}`,
    ).toBe(true)

    const than = khop![2]
    const top = /padding-top:\s*(\d+)px/.exec(than)
    const left = /padding-left:\s*(\d+)px/.exec(than)
    expect(top, 'phải khai padding-top').not.toBeNull()
    expect(left, 'phải khai padding-left').not.toBeNull()

    // Ngưỡng đo tay trên trình duyệt thật: nhãn cột cao 11px đặt ở -1.45rem
    // (~23px) tính từ mép ô, nhãn hàng đặt ở -2rem (32px) và phải tránh cả nút
    // kéo hàng của BlockNote. Nhỏ hơn các mốc này là nhãn thò ra ngoài vùng
    // padding và bị cắt lại.
    expect(Number(top![1]), 'padding-top phải đủ chỗ cho nhãn cột').toBeGreaterThanOrEqual(24)
    expect(Number(left![1]), 'padding-left phải đủ chỗ cho nhãn hàng').toBeGreaterThanOrEqual(32)
  })
})
