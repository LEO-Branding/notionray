import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildSummary, summaryToMarkdown } from './formSummaryText'
import { hienThiCauHoi } from './answerText'
import { EMPTY_QUESTION, type FormQuestionModel } from './formModel'
import type { CollectedQuestion } from './formCollect'

function hoi(id: string, model: Partial<FormQuestionModel>): CollectedQuestion {
  return { id, model: { ...EMPTY_QUESTION, ...model } }
}

const LUU_TRU = hoi('q1', {
  key: 'Lưu trữ',
  prompt: 'Dùng cơ sở dữ liệu nào?',
  kind: 'single',
  options: [
    { id: 'pg', label: 'Postgres' },
    { id: 'my', label: 'MySQL' },
  ],
  answer: ['pg'],
})

const XAC_THUC = hoi('q2', {
  key: 'Xác thực',
  kind: 'multi',
  options: [
    { id: 'oidc', label: 'OIDC' },
    { id: 'mk', label: 'Email+MK' },
    { id: 'ml', label: 'Magic link' },
  ],
  answer: ['oidc', 'mk'],
})

const RANG_BUOC = hoi('q3', {
  key: 'Ràng buộc',
  kind: 'text',
  answer: ['Phải chạy được trên VPS 2GB RAM'],
})

const CHUA_TRA_LOI = hoi('q4', { key: 'Ngân sách', kind: 'text', answer: [''] })

describe('buildSummary', () => {
  it('đếm đúng số câu đã trả lời trên tổng số', () => {
    const view = buildSummary([LUU_TRU, XAC_THUC, RANG_BUOC, CHUA_TRA_LOI])
    expect(view.answered).toBe(3)
    expect(view.total).toBe(4)
  })

  it('một lựa chọn hiện NHÃN của option, không hiện id', () => {
    const view = buildSummary([LUU_TRU])
    expect(view.lines).toEqual([
      { label: 'Lưu trữ', value: 'Postgres', multiline: false },
    ])
  })

  it('nhiều lựa chọn nối bằng dấu phẩy theo thứ tự khai báo option', () => {
    const view = buildSummary([XAC_THUC])
    expect(view.lines[0].value).toBe('OIDC, Email+MK')
  })

  it('văn bản dài giữ nguyên toàn văn và được đánh dấu multiline', () => {
    const view = buildSummary([RANG_BUOC])
    expect(view.lines[0]).toEqual({
      label: 'Ràng buộc',
      value: 'Phải chạy được trên VPS 2GB RAM',
      multiline: true,
    })
  })

  it('câu chưa trả lời không nằm trong lines, chỉ nằm trong unanswered', () => {
    const view = buildSummary([LUU_TRU, CHUA_TRA_LOI])
    expect(view.lines).toHaveLength(1)
    expect(view.unanswered).toEqual(['Ngân sách'])
  })

  it('key rỗng thì lấy prompt cắt ngắn làm nhãn', () => {
    const dai = 'a'.repeat(80)
    const view = buildSummary([hoi('q', { key: '', prompt: dai, kind: 'text', answer: ['x'] })])
    expect(view.lines[0].label).toBe(`${'a'.repeat(40)}…`)
  })

  it('key và prompt đều rỗng thì nhãn là "Câu hỏi chưa đặt tên"', () => {
    const view = buildSummary([hoi('q', { kind: 'text', answer: ['x'] })])
    expect(view.lines[0].label).toBe('Câu hỏi chưa đặt tên')
  })

  // Fallback "Câu hỏi chưa đặt tên" không được có BẢN
  // SAO RIÊNG ở đây, tách khỏi `hienThiCauHoi` — sửa câu chữ ở một nơi trôi
  // lệch khỏi nơi kia mà không test nào bắt được.
  //
  // Ca cũ so `label` với `hienThiCauHoi(model).cauHoi` KHÔNG canh được điều đó:
  // ở mọi input hợp lệ hai vế trùng giá trị, nên tái lập đúng bản sao (một
  // literal CÙNG chuỗi) vẫn xanh, còn kịch bản duy nhất nó bắt được (literal
  // KHÁC chuỗi) thì ca `key và prompt đều rỗng…` ngay trên đã bắt rồi — sức
  // phân biệt ròng bằng 0 (review m-2).
  //
  // Ràng buộc thật là về CÁCH VIẾT: chuỗi fallback chỉ được tồn tại ở MỘT nơi.
  // Quét mã nguồn là cách duy nhất quan sát được nó, cùng khuôn với lưới
  // `defaultValue` ở `FormQuestion.test.tsx`. Bóc comment trước khi quét vì
  // chính docstring của `nhanCua` trích nguyên văn chuỗi này để giải thích —
  // quét thẳng văn bản thô thì gate đỏ vì một câu giải thích chứ không vì mã.
  // Lấy chuỗi cần tìm TỪ `hienThiCauHoi` chứ không gõ lại: đổi câu chữ ở nguồn
  // chân lý thì lưới đi theo, không hoá đá thành bản sao thứ hai ngay trong test.
  it('formSummaryText.ts KHÔNG giữ bản sao riêng của chuỗi fallback', () => {
    const thuMuc = path.dirname(fileURLToPath(import.meta.url))
    // Cắt từ `//` tới hết dòng: file này không có `//` nào nằm trong chuỗi (đã
    // kiểm — không URL, không regex), nên phép cắt thô không ăn mất mã.
    const nguon = readFileSync(path.join(thuMuc, 'formSummaryText.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
    expect(nguon).not.toContain(hienThiCauHoi(EMPTY_QUESTION).cauHoi)
  })

  it('không có câu nào thì mọi con số là 0 và hai mảng rỗng', () => {
    expect(buildSummary([])).toEqual({ answered: 0, total: 0, lines: [], unanswered: [] })
  })
})

describe('buildSummary — tám kiểu', () => {
  it('tổng hợp hiển thị đúng từng kiểu mới', () => {
    const view = buildSummary([
      { id: '1', model: { ...EMPTY_QUESTION, key: 'Hạn', kind: 'date', answer: ['2026-08-20'] } },
      {
        id: '2',
        model: { ...EMPTY_QUESTION, key: 'Giờ', kind: 'number', answer: ['8'], unit: 'giờ' },
      },
      { id: '3', model: { ...EMPTY_QUESTION, key: 'Rủi ro', kind: 'scale', answer: ['4'] } },
      { id: '4', model: { ...EMPTY_QUESTION, key: 'Duyệt', kind: 'check', answer: ['1'] } },
    ])
    expect(view.lines.map((l) => `${l.label}=${l.value}`)).toEqual([
      'Hạn=20/08/2026',
      'Giờ=8 giờ',
      'Rủi ro=4/5',
      'Duyệt=Có',
    ])
    expect(view.lines.every((l) => l.multiline === false)).toBe(true)
  })

  it('ô xác nhận chưa tick vào danh sách còn trống', () => {
    const view = buildSummary([
      { id: '1', model: { ...EMPTY_QUESTION, key: 'Duyệt', kind: 'check', answer: [] } },
    ])
    expect(view.unanswered).toEqual(['Duyệt'])
  })
})

describe('summaryToMarkdown', () => {
  it('sinh tiêu đề, dòng đếm, gạch đầu dòng và mục chưa trả lời', () => {
    const view = buildSummary([LUU_TRU, RANG_BUOC, CHUA_TRA_LOI])
    expect(summaryToMarkdown(view, 'Tổng hợp kiến trúc')).toBe(
      [
        '## Tổng hợp kiến trúc',
        '',
        'Đã trả lời 2/3 câu · 1 câu còn trống',
        '',
        '- **Lưu trữ:** Postgres',
        '- **Ràng buộc:**',
        '  > Phải chạy được trên VPS 2GB RAM',
        '',
        '⚠ Chưa trả lời: Ngân sách',
      ].join('\n'),
    )
  })

  it('không còn câu trống thì bỏ hẳn dòng cảnh báo và phần đếm nói "đủ"', () => {
    const view = buildSummary([LUU_TRU])
    expect(summaryToMarkdown(view, 'Tóm tắt')).toBe(
      ['## Tóm tắt', '', 'Đã trả lời 1/1 câu', '', '- **Lưu trữ:** Postgres'].join('\n'),
    )
  })

  it('văn bản nhiều dòng được thụt vào dưới dạng trích dẫn từng dòng', () => {
    const view = buildSummary([hoi('q', { key: 'Ghi chú', kind: 'text', answer: ['dòng 1\ndòng 2'] })])
    expect(summaryToMarkdown(view, 'T')).toContain('  > dòng 1\n  > dòng 2')
  })

  // Trang chỉ có khối Tổng hợp, chưa có câu hỏi
  // nào: `dem` không được in "Đã trả lời 0/0 câu" (nhánh
  // `unanswered.length === 0` coi 0/0 như "đủ"), một câu ĐÚNG về mặt số học
  // nhưng SAI về ý nghĩa khi gửi cho người khác. Bản xuất in tiêu
  // đề + một dòng TRẦN THUẬT ngắn — KHÔNG chép câu hướng dẫn thao tác của màn
  // hình ("Thêm một khối câu hỏi để bắt đầu"), vì đó là copy UI lạc chỗ trong
  // file gửi đi; nhưng cũng không bỏ trắng, vì im lặng nuốt mất khối người
  // dùng đã chèn còn tệ hơn.
  it('không có câu hỏi nào thì in tiêu đề kèm một dòng trần thuật, không nói "Đã trả lời 0/0 câu"', () => {
    const view = buildSummary([])
    expect(summaryToMarkdown(view, 'Tổng hợp')).toBe(
      ['## Tổng hợp', '', 'Chưa có câu hỏi nào', ''].join('\n'),
    )
  })
})
