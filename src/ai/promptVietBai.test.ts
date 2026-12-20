import { describe, expect, it } from 'vitest'
import { dungPromptVietBai } from './promptVietBai'
import { khangDinhKhongConViet } from '../test/khangDinhEn'

describe('dungPromptVietBai — prompt task nặng theo khuôn thẻ', () => {
  it('dữ liệu trong thẻ, yêu cầu ở CUỐI, không nhãn trần', () => {
    const p = dungPromptVietBai({ tieuDe: 'Bài X', markdown: '## Ý tưởng\nviết về X\n\n## Dàn ý\n- a', tuKhoa: ['seo', 'blog'] })
    expect(p).toContain('<tieu_de>\nBài X\n</tieu_de>')
    expect(p).toContain('<noi_dung>\n## Ý tưởng\nviết về X\n\n## Dàn ý\n- a\n</noi_dung>')
    expect(p).toContain('<tu_khoa>\nseo, blog\n</tu_khoa>')
    expect(p.lastIndexOf('<yeu_cau>')).toBeGreaterThan(p.lastIndexOf('</noi_dung>'))
    expect(p).not.toMatch(/^(Tiêu đề|Nội dung|Từ khoá):/m)
  })

  it('chỉ dẫn viết tiếng Anh, đầu ra theo ngôn ngữ của ý tưởng và dàn ý', () => {
    const p = dungPromptVietBai({ tieuDe: 'T', markdown: 'x' })
    expect(p).toMatch(/same language as the idea/i)
    expect(p).toMatch(/unless the idea asks for a specific language/i)
    khangDinhKhongConViet(p.slice(p.lastIndexOf('<yeu_cau>')))
  })

  it('không có tuKhoa hoặc mảng rỗng → bỏ hẳn thẻ <tu_khoa>', () => {
    expect(dungPromptVietBai({ tieuDe: 'T', markdown: 'x' })).not.toContain('<tu_khoa>')
    expect(dungPromptVietBai({ tieuDe: 'T', markdown: 'x', tuKhoa: [] })).not.toContain('<tu_khoa>')
  })

  it('markdown quá 22.000 ký tự bị cắt GIỮ ĐẦU; tổng prompt dưới trần 24.000 của server', () => {
    const md = 'A'.repeat(22_000) + 'CUỐI'
    const p = dungPromptVietBai({ tieuDe: 'T'.repeat(200), markdown: md, tuKhoa: Array.from({ length: 10 }, () => 'k'.repeat(50)) })
    expect(p).not.toContain('CUỐI')
    expect(p).toContain('A'.repeat(22_000))
    expect(p.length).toBeLessThan(24_000)
  })

  it('tiêu đề quá 200 ký tự bị cắt; tổng prompt dưới trần 24.000 của server', () => {
    const md = 'A'.repeat(22_000)
    const p = dungPromptVietBai({ tieuDe: 'T'.repeat(5_000), markdown: md, tuKhoa: Array.from({ length: 10 }, () => 'k'.repeat(50)) })
    expect(p).toContain('<tieu_de>\n' + 'T'.repeat(200) + '\n</tieu_de>')
    expect(p).not.toContain('T'.repeat(201))
    expect(p.length).toBeLessThan(24_000)
  })
})
