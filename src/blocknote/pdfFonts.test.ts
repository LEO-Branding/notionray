import { describe, expect, it } from 'vitest'
import * as fontkit from 'fontkit'
import { MONO_FONT_FAMILY, monoFontDataUrls } from './pdfFonts'

// ---------------------------------------------------------------------------
// Khoá bất biến ĐÃ LÀ NGUYÊN NHÂN của một bug thật: font mono dùng cho code
// block trong PDF phải có ĐỦ glyph tiếng Việt.
//
// Bug gốc: `@blocknote/xl-pdf-exporter` hardcode `fontFamily: "GeistMono"` cho
// codeBlock (defaultSchema/blocks.tsx) và cho style `code`
// (defaultSchema/styles.tsx), mà GeistMono bundle kèm thư viện THIẾU glyph.
// ĐÃ ĐO bằng chính fontkit trên đúng TTF trích từ bundle của thư viện:
//   family: Geist Mono | numGlyphs: 849
//   thiếu: ệ ư ờ ắ ễ Ơ ả ạ
//   combining: U+0300 ✓ U+0301 ✓ U+0303 ✓ U+0309 ✗ U+0323 ✗
// Thiếu cả precomposed LẪN dấu hỏi/nặng dạng combining nên react-pdf không có
// đường nào ghép ra chữ — code block tiếng Việt in ra mất chữ loang lổ.
//
// Test đọc CHÍNH data URL được bundle nhúng (`monoFontDataUrls`), không đọc file
// trên đĩa: thứ tới tay người dùng là cái được nhúng. Đổi font, đổi đường import,
// hay lỡ trỏ `?inline` sang một file khác đều bị bắt tại đây.
// ---------------------------------------------------------------------------

/**
 * Tập ký tự phủ đủ 5 thanh điệu × các nguyên âm có dấu phụ của tiếng Việt, cộng
 * đ/Đ và ơ/ư (những ô mà GeistMono thủng). Không phải danh sách đầy đủ 134 ký
 * tự — đủ để một font thiếu phủ Vietnamese không thể lọt qua.
 */
const KY_TU_TIENG_VIET =
  'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ' +
  'ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ'

function moFont(dataUrl: string) {
  const base64 = dataUrl.split(',')[1]
  expect(base64, 'phải là data URL base64 (import bằng `?inline`)').toBeTruthy()
  return fontkit.create(Buffer.from(base64, 'base64')) as fontkit.Font
}

describe('font mono nhúng cho PDF', () => {
  it.each(Object.entries(monoFontDataUrls))(
    'biến thể "%s" có đủ glyph cho MỌI ký tự tiếng Việt có dấu',
    (_bienThe, dataUrl) => {
      const font = moFont(dataUrl)

      const thieu = [...new Set([...KY_TU_TIENG_VIET])].filter(
        (ky_tu) => !font.hasGlyphForCodePoint(ky_tu.codePointAt(0)!),
      )

      expect(thieu, `font "${font.familyName}" thiếu glyph: ${thieu.join(' ')}`).toEqual([])
    },
  )

  it.each(Object.entries(monoFontDataUrls))(
    'biến thể "%s" có glyph NBSP (U+00A0) — ký tự giữ chiều cao dòng rỗng',
    (_bienThe, dataUrl) => {
      // `codeFenceElement` in NBSP cho dòng rỗng (<Text> rỗng bị react-pdf ép
      // cao 0). Font trong repo đã được tỉa bằng `tools/fonts/subset-mono.sh`;
      // một lần tỉa hụt khoảng `latin` là mọi dòng trống trong code block hoá
      // thành ô vuông .notdef — hỏng lặng lẽ, không ai để ý cho tới lúc in.
      expect(moFont(dataUrl).hasGlyphForCodePoint(0x00a0)).toBe(true)
    },
  )

  it('là JetBrains Mono thật, và tên family đăng ký với react-pdf không lệch khỏi file', () => {
    // `MONO_FONT_FAMILY` là nhãn tự đặt khi `Font.register`, không bắt buộc
    // trùng tên trong file — nhưng để nó lệch hẳn khỏi font thật thì lần sau
    // đọc code không ai biết đang nhúng gì. Bỏ dấu cách của tên trong file.
    for (const dataUrl of Object.values(monoFontDataUrls)) {
      const font = moFont(dataUrl)
      expect(font.familyName.replace(/\s/g, '')).toContain(MONO_FONT_FAMILY)
    }
  })
})
