import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { schema } from '../blocknote/schema'
import { TEMPLATES, getTemplate } from './registry'
import { collectQuestions, type BlockLike } from '../blocknote/blocks/form/formCollect'
import { parseHero } from '../blocknote/blocks/doc/docHeroModel'
import { docPrompt } from '../blocknote/blocks/prompt/promptModel'
import type { PartialBlock } from '../blocknote/schema'

/**
 * Dựng tài liệu thật từ danh sách block của một template rồi trả về dạng
 * `BlockLike` để `collectQuestions` đọc.
 *
 * Đi qua `BlockNoteEditor.create` chứ không đọc thẳng mảng đầu vào: chỉ có
 * editor thật mới gán `block.id`, mà `collectQuestions` bỏ qua block thiếu id.
 */
function docCua(blocks: PartialBlock[]): BlockLike[] {
  return BlockNoteEditor.create({ schema, initialContent: blocks })
    .document as unknown as BlockLike[]
}

/** Mẫu không có hero: trang Learn chỉ là trình phát, phụ đề và lồng tiếng do worker nối vào sau. */
const MAU_KHONG_HERO = new Set(['learn'])

describe('registry', () => {
  it('có đúng sáu template', () => {
    expect(TEMPLATES).toHaveLength(6)
  })

  it('id của các template đôi một khác nhau', () => {
    // Suy TỪ độ dài thật thay vì gõ lại con số: hai ca này đo hai thứ khác nhau
    // (số lượng / tính duy nhất), và chép cùng một hằng vào cả hai làm ca thứ
    // hai đỏ oan mỗi lần thêm mẫu — che mất chính lỗi trùng id mà nó canh.
    expect(new Set(TEMPLATES.map((item) => item.id)).size).toBe(TEMPLATES.length)
  })

  it('mỗi template có tên, mô tả và icon không rỗng', () => {
    for (const template of TEMPLATES) {
      expect(template.name, template.id).not.toBe('')
      expect(template.description, template.id).not.toBe('')
      expect(template.icon, template.id).not.toBe('')
    }
  })

  it('getTemplate trả về đúng template theo id, undefined khi không có', () => {
    expect(getTemplate('bao-gia')?.id).toBe('bao-gia')
    expect(getTemplate('không-tồn-tại')).toBeUndefined()
  })

  it('mẫu learn: chỉ một block youtube rỗng', () => {
    const blocks = getTemplate('learn')!.build()
    expect(blocks.map((b) => b.type)).toEqual(['youtube'])
    expect((blocks[0] as { props: { source: string } }).props.source).toBe('')
  })

  it('mẫu kho prompt: hero, callout, khối lưới, ba thẻ prompt mẫu (ảnh, video, chat), heading Ghi chú', () => {
    const blocks = getTemplate('kho-prompt')!.build()
    // Khối lưới đứng TRƯỚC các thẻ: nó vẽ chúng, và thẻ nào cũng tự thu về
    // marker rỗng khi trang có lưới (luoiContext.ts).
    expect(blocks.map((b) => b.type)).toEqual(['docHero', 'callout', 'promptluoi', 'prompt', 'prompt', 'prompt', 'heading'])
    const loai = blocks.slice(3, 6).map((b) => docPrompt((b as { props: { source: string } }).props.source).loai)
    expect(loai).toEqual(['anh', 'video', 'chat'])
    for (const b of blocks.slice(3, 6)) {
      const m = docPrompt((b as { props: { source: string } }).props.source)
      expect(m.tieuDe).not.toBe('')
      expect(m.prompt).not.toBe('')
      expect(m.nguon).toBe('')
    }
  })

  it('build() gọi hai lần trả về hai mảng ĐỘC LẬP (không dùng chung tham chiếu)', () => {
    // Nếu build() trả về một hằng dùng chung, chèn template lần thứ hai sẽ chia
    // sẻ đúng object với lần đầu — sửa bảng ở trang này đổi luôn trang kia.
    for (const template of TEMPLATES) {
      const a = template.build()
      const b = template.build()
      expect(a, template.id).not.toBe(b)
      expect(a[0], template.id).not.toBe(b[0])
    }
  })

  it('cả sáu mẫu bật sẵn kiểu trình bày tài liệu', () => {
    // Mẫu nào cũng được thiết kế để xem ở kiểu tài liệu (hero ngoài card, mỗi
    // H2 một card). Bắt người dùng vào bảng chia sẻ bật tay sau mỗi lần tạo
    // trang là bắt họ làm lại một quyết định đã có sẵn câu trả lời đúng.
    for (const template of TEMPLATES) {
      expect(template.layout, `mẫu ${template.id}`).toBe('doc')
    }
  })

  // Đây là gate quan trọng nhất: block sai type/props sẽ nổ lúc chèn thật.
  it('mọi template dựng được thành editor hợp lệ', () => {
    for (const template of TEMPLATES) {
      const editor = BlockNoteEditor.create({ schema, initialContent: template.build() })
      expect(editor.document.length, template.id).toBeGreaterThan(0)
    }
  })
})

describe('mẫu kiến trúc sau khi dựng lại', () => {
  const blocks = getTemplate('kien-truc')!.build()

  it('mở đầu bằng hero, không còn heading cấp 1', () => {
    // Kiểu tài liệu đã có tiêu đề trang riêng; một h1 nữa trong thân bài là
    // hai tiêu đề chồng nhau.
    expect(blocks[0].type).toBe('docHero')
    expect(
      blocks.some(
        (b) => b.type === 'heading' && (b.props as { level?: number } | undefined)?.level === 1,
      ),
    ).toBe(false)
  })

  it('có ít nhất ba mục H2 để thành card ở kiểu tài liệu', () => {
    const h2 = blocks.filter(
      (b) => b.type === 'heading' && (b.props as { level?: number } | undefined)?.level === 2,
    )
    expect(h2.length).toBeGreaterThanOrEqual(3)
  })

  it('dùng đủ năm kiểu trường: single, multi, select, date, text', () => {
    // Mẫu này là chỗ duy nhất người dùng thấy được các kiểu trường trông thế
    // nào mà không phải tự chèn từng cái.
    const kinds = collectQuestions(docCua(blocks)).map((item) => item.model.kind)
    expect(new Set(kinds)).toEqual(new Set(['single', 'multi', 'select', 'date', 'text']))
  })

  it('câu trắc nghiệm có sẵn lựa chọn để bấm được ngay', () => {
    for (const item of collectQuestions(docCua(blocks))) {
      if (!['single', 'multi', 'select'].includes(item.model.kind)) continue
      expect(item.model.options.length, item.model.prompt).toBeGreaterThan(1)
    }
  })

  it('chưa câu nào có sẵn đáp án — người dùng tự trả lời', () => {
    for (const item of collectQuestions(docCua(blocks))) {
      expect(item.model.answer, item.model.prompt).toEqual([])
    }
  })

  it('có callout và nhãn mục — nói cùng ngôn ngữ trình bày với mẫu Đặc tả', () => {
    const types = new Set(blocks.map((b) => b.type))
    expect(types).toContain('callout')
    expect(types).toContain('docTag')
  })

  it('có đúng một khối tổng hợp, đứng cuối', () => {
    const types = blocks.map((block) => block.type)
    expect(types.filter((type) => type === 'formSummary')).toHaveLength(1)
    expect(types[types.length - 1]).toBe('formSummary')
  })
})

describe('mẫu báo giá sau khi dựng lại', () => {
  const blocks = getTemplate('bao-gia')!.build()

  it('không còn block bảng báo giá chuyên biệt', () => {
    expect(blocks.some((b) => b.type === 'quoteTable')).toBe(false)
  })

  it('ruột là bảng CHUẨN có công thức, thêm bớt cột được', () => {
    expect(blocks.find((b) => b.type === 'table')).toBeDefined()
  })

  it('mở đầu bằng hero, có callout nói về cách sửa công thức', () => {
    expect(blocks[0].type).toBe('docHero')
    expect(blocks.some((b) => b.type === 'callout')).toBe(true)
  })

  it('callout dạy cả luật CHÈN hàng — thêm hạng mục sai chỗ là tổng ra thiếu tiền', () => {
    // `=SUM(D2:D4)` KHÔNG giãn khi hàng mới nằm dưới dải. Đó là hành vi CỐ Ý,
    // khớp cách Google Sheet co dải và có `shiftFormula.test.ts` khoá — nên chỗ
    // sửa là lời dặn trong mẫu, không phải engine. Thêm hạng mục ở cuối bảng
    // thì Tạm tính đứng yên: không mã lỗi, chỉ là một tờ báo giá thiếu tiền.
    const callout = blocks.find((b) => b.type === 'callout')
    expect(JSON.stringify(callout?.content).toLowerCase()).toContain('chèn')
  })

  it('có ba trường cuối: ngày hiệu lực, phương án, ô duyệt', () => {
    const kinds = collectQuestions(docCua(blocks)).map((item) => item.model.kind)
    expect(kinds).toEqual(['date', 'select', 'check'])
  })

  it('chưa trường nào có sẵn đáp án', () => {
    for (const item of collectQuestions(docCua(blocks))) {
      expect(item.model.answer, item.model.prompt).toEqual([])
    }
  })
})

describe('mẫu tiến độ sau khi dựng lại', () => {
  const blocks = getTemplate('tien-do')!.build()
  const bang = blocks.filter((b) => b.type === 'table')

  it('không còn block bảng tiến độ chuyên biệt', () => {
    expect(blocks.some((b) => b.type === 'progressTable')).toBe(false)
  })

  it('có hai bảng: tổng quan và danh sách việc', () => {
    expect(bang).toHaveLength(2)
  })

  it('không việc mẫu nào có hạn cứng — hạn viết sẵn sẽ thành quá hạn theo thời gian', () => {
    // Hạn cứng trong mẫu thành quá hạn ngay khi ngày đó trôi qua, nên ai mở mẫu
    // sau mốc đó cũng thấy một bảng sai trước khi làm gì.
    const rows = (bang[1].content as { rows: { cells: { text?: string }[][] }[] }).rows
    const cotHan = rows.slice(1).map((r) => r.cells[3]?.map((p) => p.text ?? '').join('') ?? '')
    expect(cotHan.every((v) => v === '')).toBe(true)
  })

  it('có trường thang điểm và trường ngày', () => {
    const kinds = collectQuestions(docCua(blocks)).map((item) => item.model.kind)
    expect(kinds).toContain('scale')
    expect(kinds).toContain('date')
  })

  it('chưa trường nào có sẵn đáp án', () => {
    for (const item of collectQuestions(docCua(blocks))) {
      expect(item.model.answer, item.model.prompt).toEqual([])
    }
  })

  it('callout nói rõ bảng KHÔNG tự tô đỏ việc quá hạn', () => {
    // Đánh đổi khi bỏ block chuyên biệt: mất dropdown trạng thái, thanh phần
    // trăm và tô đỏ quá hạn. Người dùng phải đọc được điều đó trong chính mẫu,
    // không phải đoán ra khi bảng im lặng.
    const callout = blocks.find((b) => b.type === 'callout')
    expect(JSON.stringify(callout?.content)).toContain('quá hạn')
  })
})

describe('template "Đặc tả tính năng"', () => {
  const blocks = getTemplate('dac-ta-tinh-nang')?.build() ?? []

  it('có trong registry và dựng ra một cụm block', () => {
    expect(getTemplate('dac-ta-tinh-nang')).toBeDefined()
    expect(blocks.length).toBeGreaterThan(5)
  })

  it('dùng đủ BỐN thành phần trình bày mới', () => {
    // Đây là mẫu DUY NHẤT chứng minh bốn thành phần của đợt này hoạt động cùng
    // nhau. Thiếu một cái là mẫu không còn làm được việc nó sinh ra để làm.
    const types = new Set(blocks.map((b) => b.type))

    expect(types).toContain('docHero')
    expect(types).toContain('callout')
    expect(types).toContain('docTag')
    expect(types).toContain('columnList')
  })

  it('mở đầu bằng docHero và có ít nhất BA tiêu đề cấp 2 để sinh ba card', () => {
    // Kiểu tài liệu dựng card theo H2 (xem `publicPage.css`). Một mẫu không có
    // H2 nào bật lên trông y hệt trang ghi chú — tức nó không chứng minh được gì.
    expect(blocks[0].type).toBe('docHero')

    const h2 = blocks.filter(
      (b) => b.type === 'heading' && (b.props as { level?: number } | undefined)?.level === 2,
    )
    expect(h2.length).toBeGreaterThanOrEqual(3)
  })

  it('dựng được thành tài liệu THẬT qua BlockNoteEditor, không ném', () => {
    // Mẫu chèn ra một cây block; sai hình dạng ở bất kỳ tầng nào (ô bảng, con
    // của columnList) là `BlockNoteEditor.create` ném và người dùng thấy màn
    // trắng ngay khi bấm chèn mẫu.
    expect(() => docCua(blocks)).not.toThrow()
  })

  it('callout dùng đúng sắc thái hợp lệ, không phải chuỗi tự chế', () => {
    const tones = blocks
      .filter((b) => b.type === 'callout')
      .map((b) => (b.props as { tone?: string } | undefined)?.tone)

    expect(tones.length).toBeGreaterThan(0)
    for (const tone of tones) expect(['info', 'ok', 'warn']).toContain(tone)
  })

  it('không ô bảng nào điền sẵn câu trả lời — mẫu không được nói hộ người dùng', () => {
    // Cùng nguyên tắc với `buildKienTruc` (không câu hỏi nào có sẵn đáp án):
    // một mẫu mở ra đã "viết hộ" là mẫu nói dối.
    const bang = blocks.find((b) => b.type === 'table') as
      | { content: { rows: { cells: { text?: string }[][] }[] } }
      | undefined
    expect(bang).toBeDefined()

    // Bỏ hàng đầu (tiêu đề cột), mọi ô ở CỘT THỨ HAI phải rỗng.
    for (const row of bang?.content.rows.slice(1) ?? []) {
      expect(row.cells[1]).toEqual([])
    }
  })

  it('hai lần build cho hai cây block ĐỘC LẬP', () => {
    // Cùng bất biến mà `TemplateDef.build` khai: dùng chung tham chiếu thì sửa
    // bảng ở trang này đổi luôn trang kia.
    const a = getTemplate('dac-ta-tinh-nang')?.build()
    const b = getTemplate('dac-ta-tinh-nang')?.build()

    expect(a).toEqual(b)
    expect(a?.[0]).not.toBe(b?.[0])
  })
})

// ---------------------------------------------------------------------------
// Ba khẳng định áp cho MỌI mẫu. Mẫu thứ năm thêm sau sẽ tự động phải qua đây —
// đó là điểm khác giữa gate này và các nhóm ca riêng từng mẫu ở trên.
describe('gate chung cho mọi mẫu', () => {
  it('không mẫu nào còn dùng hai block đã khai tử', () => {
    // Hai block giữ trong schema để trang cũ đọc được, nhưng không mẫu nào được
    // sinh ra chúng nữa — mẫu là đường sinh mới duy nhất của chúng.
    for (const template of TEMPLATES) {
      const types = template.build().map((b) => b.type)
      expect(types, `mẫu ${template.id}`).not.toContain('quoteTable')
      expect(types, `mẫu ${template.id}`).not.toContain('progressTable')
    }
  })

  it('nhãn mục trong mẫu vừa với ô nhập của nó', () => {
    // `.doc-tag-input` rộng CỐ ĐỊNH `16ch` (docBlocks.css). Nhãn dài hơn vẫn
    // lưu đủ chữ nhưng ở chế độ soạn bị cắt giữa chừng — kiểm tay bắt được
    // "Cần chốt trước khi làm" hiện ra thành "Cần chốt trước kh".
    //
    // Ngưỡng đặt ở 16, không phải ở bề rộng đo bằng pixel: đây là hợp đồng với
    // con số trong CSS, và nhãn mục vốn là một TAG chứ không phải một câu.
    for (const template of TEMPLATES) {
      const nhan = template
        .build()
        .filter((b) => b.type === 'docTag')
        .map((b) => (b.props as { text?: string } | undefined)?.text ?? '')
      for (const text of nhan) {
        expect(text.length, `mẫu ${template.id} — nhãn "${text}"`).toBeLessThanOrEqual(16)
      }
    }
  })

  it('nhãn hero trong mẫu vừa với ô nhập của nó', () => {
    // Cùng lớp lỗi với ca trên nhưng ở `docHero`, và ca trên KHÔNG nói gì về
    // nó: ô nhập badge là selector khác (`.doc-hero-badge-input`) với bề rộng
    // riêng, hẹp hơn ô nhãn mục. Kiểm tay bắt "Có hiệu lực 30 ngày" hiện ra
    // thành "Có hiệu lực" — chỗ bị cắt đúng là phần mang nghĩa, trên một
    // chứng từ giá.
    //
    // Đọc THẲNG con số từ CSS thay vì gõ lại: chép cùng một hằng vào hai chỗ
    // thì ai thu bề rộng CSS lại sẽ có một gate vẫn xanh trong khi nhãn đã bị
    // cắt trên màn hình.
    //
    // Giới hạn đã biết: đếm KÝ TỰ chứ không đo pixel, mà `ch` là bề rộng chữ
    // `0`. Đo trên bản dựng thật: 20 ký tự chữ thường/hoa tiếng Việt còn dư
    // chỗ (nhãn dài nhất 130px trong ô 157px), nhưng 20 ký tự toàn chữ rộng
    // kiểu `M`/`W` cần ~252px và vẫn lọt gate. Cùng lớp bẫy DOM-vs-pixel đã
    // gặp ở nhãn cột bảng — chấp nhận vì nhãn hero là TAG ngắn, không phải câu.
    //
    // Đọc bằng `node:fs` từ gốc repo chứ KHÔNG `import ... ?raw`: Vitest mock
    // mọi import `.css` thành rỗng bất kể query string, nên `?raw` trả chuỗi
    // rỗng và regex dưới đây sẽ không khớp — đỏ vì lý do sai. Và không đi qua
    // `import.meta.url`: trong project `app` (jsdom) nó không mang scheme
    // `file:`, `fileURLToPath` ném ngay.
    const duongDan = path.join(process.cwd(), 'src', 'blocknote', 'docBlocks.css')
    const css = readFileSync(duongDan, 'utf8')
    const khop = /\.doc-hero-badge-input\s*\{[^}]*?width:\s*(\d+)ch/.exec(css)
    expect(khop, 'không đọc được `width` của .doc-hero-badge-input trong docBlocks.css').not.toBeNull()
    const soKyTu = Number(khop![1])

    let daDo = 0
    for (const template of TEMPLATES.filter((t) => !MAU_KHONG_HERO.has(t.id))) {
      const hero = template.build().find((b) => b.type === 'docHero')
      expect(hero, `mẫu ${template.id} thiếu block docHero`).toBeDefined()
      const badges = parseHero((hero!.props as { data?: unknown } | undefined)?.data).badges
      for (const text of badges) {
        daDo += 1
        expect(text.length, `mẫu ${template.id} — nhãn hero "${text}"`).toBeLessThanOrEqual(soKyTu)
      }
    }
    // Không có badge nào thì vòng lặp trên không chạy và ca này xanh rỗng ruột.
    expect(daDo).toBeGreaterThan(0)
  })

  it('mô tả mẫu không hứa tính năng của hai block đã khai tử', () => {
    // Mô tả là thứ người dùng đọc TRONG dialog chọn mẫu, trước khi thấy nội
    // dung. "Sinh bản cập nhật gửi khách" là nút `progress-copy` của
    // `progressTable`; "milestone" và "theo giai đoạn" là cấu trúc cây của hai
    // block cũ. Bỏ block mà giữ lời hứa là bán một thứ không còn tồn tại — và
    // đây là chỗ DUY NHẤT trong app còn nhắc tới chúng sau khi gỡ đường sinh.
    const DAU_VET_BLOCK_CU = ['milestone', 'bản cập nhật', 'theo giai đoạn']
    for (const template of TEMPLATES) {
      for (const cum of DAU_VET_BLOCK_CU) {
        expect(template.description.toLowerCase(), `mẫu ${template.id}`).not.toContain(cum)
      }
    }
  })

  it('mọi mẫu mở đầu bằng hero, trừ MAU_KHONG_HERO', () => {
    for (const template of TEMPLATES.filter((t) => !MAU_KHONG_HERO.has(t.id))) {
      expect(template.build()[0].type, `mẫu ${template.id}`).toBe('docHero')
    }
  })

  it('không mẫu nào có trường điền sẵn đáp án', () => {
    for (const template of TEMPLATES) {
      for (const item of collectQuestions(docCua(template.build()))) {
        expect(item.model.answer, `mẫu ${template.id} — ${item.model.prompt}`).toEqual([])
      }
    }
  })
})
