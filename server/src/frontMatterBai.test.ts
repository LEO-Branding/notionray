import { describe, expect, it } from 'vitest'
import { tachFrontMatter } from './frontMatterBai.js'

const MO_TA = 'Bảy sai lầm thường gặp khi thiết kế website bán hàng và cách LEO Branding xử lý từng lỗi để giữ khách ở lại lâu hơn.'
const KHOI = [
  '---',
  'tieu_de: Thiết kế website bán hàng: 7 sai lầm khiến khách rời đi',
  'seo_title: Thiết kế website bán hàng: 7 sai lầm cần tránh',
  `seo_description: ${MO_TA}`,
  'tu_khoa: ["thiết kế website bán hàng", "website bán hàng"]',
  'tags: ["thiết kế website", "thương hiệu"]',
  '---',
]
const BAI = '## Mở bài\nNội dung'

describe('tachFrontMatter', () => {
  it('valid block maps every key and strips it from the article', () => {
    const kq = tachFrontMatter([...KHOI, BAI].join('\n'))
    expect(kq.meta.title).toBe('Thiết kế website bán hàng: 7 sai lầm khiến khách rời đi')
    expect(kq.meta.seo).toEqual({
      title: 'Thiết kế website bán hàng: 7 sai lầm cần tránh',
      description: MO_TA,
      tuKhoa: ['thiết kế website bán hàng', 'website bán hàng'],
      tags: ['thiết kế website', 'thương hiệu'],
    })
    expect(kq.baiViet).toBe(BAI)
    expect(kq.canhBao).toEqual([])
  })

  it.each([
    ['tieu_de', 'tieu_de: '],
    ['tieu_de', `tieu_de: ${'a'.repeat(201)}`],
    ['seo_title', `seo_title: ${'a'.repeat(71)}`],
    ['seo_description', `seo_description: ${'a'.repeat(201)}`],
    ['tu_khoa', 'tu_khoa: not json'],
    ['tu_khoa', 'tu_khoa: ["a", 1]'],
    ['tags', `tags: ${JSON.stringify(Array.from({ length: 11 }, (_, i) => `t${i}`))}`],
    ['tags', `tags: ${JSON.stringify(['a'.repeat(51)])}`],
    ['tags', 'tags: [""]'],
  ])('each invalid field is skipped with a warning, the rest applies (%s: %s)', (khoa, dong) => {
    const khac = khoa === 'seo_description' ? 'seo_title: Còn lại' : `seo_description: ${MO_TA}`
    const kq = tachFrontMatter(['---', dong, khac, '---', BAI].join('\n'))
    expect(kq.canhBao).toEqual([`front_matter_${khoa}_invalid`])
    const anh: Record<string, unknown> = {
      tieu_de: kq.meta.title, seo_title: kq.meta.seo.title, seo_description: kq.meta.seo.description,
      tu_khoa: kq.meta.seo.tuKhoa, tags: kq.meta.seo.tags,
    }
    expect(anh[khoa]).toBeUndefined()
    if (khoa === 'seo_description') expect(kq.meta.seo.title).toBe('Còn lại')
    else expect(kq.meta.seo.description).toBe(MO_TA)
    expect(kq.baiViet).toBe(BAI)
  })

  it('no front matter: whole body is the article', () => {
    expect(tachFrontMatter('## A\ntext')).toEqual({ meta: { seo: {} }, baiViet: '## A\ntext', canhBao: [] })
  })

  it('unterminated block: whole body is the article, warned', () => {
    const md = '---\ntieu_de: X\n## A'
    expect(tachFrontMatter(md)).toEqual({ meta: { seo: {} }, baiViet: md, canhBao: ['front_matter_unterminated'] })
  })

  it('a horizontal rule later in the article is content', () => {
    const md = '## A\n\n---\n\ntext'
    expect(tachFrontMatter(md)).toEqual({ meta: { seo: {} }, baiViet: md, canhBao: [] })
  })

  it('CRLF block parses like LF', () => {
    const lf = tachFrontMatter([...KHOI, BAI].join('\n'))
    const crlf = tachFrontMatter([...KHOI, BAI].join('\r\n'))
    expect(crlf.meta).toEqual(lf.meta)
    expect(crlf.baiViet.replace(/\r\n/g, '\n')).toBe(BAI)
    expect(crlf.canhBao).toEqual([])
  })

  it('plain body (no block, H1 first) is untouched', () => {
    const md = '# Tiêu đề\n\nĐoạn'
    expect(tachFrontMatter(md)).toEqual({ meta: { seo: {} }, baiViet: md, canhBao: [] })
  })

  it('unknown keys are ignored', () => {
    expect(tachFrontMatter('---\nfoo: bar\ntieu_de: T\n---\nX')).toEqual({ meta: { title: 'T', seo: {} }, baiViet: 'X', canhBao: [] })
  })

  it('blank lines between the block and the article are dropped', () => {
    expect(tachFrontMatter('---\ntieu_de: T\n---\n\n\n## A').baiViet).toBe('## A')
  })
})

describe('tachFrontMatter — review fixes', () => {
  it('a leading BOM or blank lines before the block are tolerated', () => {
    const BOM = String.fromCharCode(0xfeff)
    for (const dau of [BOM, '\n', '\n\n', `${BOM}\n`]) {
      const kq = tachFrontMatter(`${dau}---\ntieu_de: T\n---\n## A`)
      expect(kq).toEqual({ meta: { title: 'T', seo: {} }, baiViet: '## A', canhBao: [] })
    }
  })

  it('a missing closing line never swallows the article up to a later rule', () => {
    const md = '---\ntieu_de: T\n## Phần 1\nNội dung\n\n---\n\nPhần sau'
    expect(tachFrontMatter(md)).toEqual({ meta: { seo: {} }, baiViet: md, canhBao: ['front_matter_unterminated'] })
  })

  it('one pair of surrounding quotes is stripped from string values', () => {
    const kq = tachFrontMatter('---\ntieu_de: "Website: 7 sai lầm"\nseo_title: \'Ngắn\'\n---\nX')
    expect(kq.meta).toEqual({ title: 'Website: 7 sai lầm', seo: { title: 'Ngắn' } })
  })
})
