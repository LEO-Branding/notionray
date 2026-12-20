import { describe, expect, it } from 'vitest'
import { gomNhom, KHOA_KHAC, nhomCua, tenNhom } from './nhomPrompt'
import type { PromptModel } from './promptModel'

function mau(p: Partial<PromptModel> = {}): PromptModel {
  return { tieuDe: '', loai: 'anh', prompt: '', anh: '', anhMo: '', the: [], nguon: '', moHinh: '', ...p }
}

describe('tenNhom', () => {
  it('maps a leo-studio feature slug to its Vietnamese label', () => {
    expect(tenNhom('batch-thumbnail')).toBe('Thumbnail')
    expect(tenNhom('generate')).toBe('Tạo ảnh tự do')
  })

  it('falls back to the slug itself for a tag nobody mapped', () => {
    expect(tenNhom('mot-nhom-la')).toBe('mot-nhom-la')
  })

  it('names the catch-all group', () => {
    expect(tenNhom(KHOA_KHAC)).toBe('Khác')
  })
})

describe('nhomCua', () => {
  it('groups by the first tag', () => {
    expect(nhomCua(mau({ the: ['batch-logo', '1:1'] }))).toBe('batch-logo')
  })

  it('a card with no tag falls into the catch-all group', () => {
    expect(nhomCua(mau())).toBe(KHOA_KHAC)
  })

  it('a blank first tag does not become a group of its own', () => {
    expect(nhomCua(mau({ the: ['  ', 'x'] }))).toBe(KHOA_KHAC)
  })
})

describe('gomNhom', () => {
  it('counts each group and keeps the order the groups first appear in', () => {
    expect(
      gomNhom([
        mau({ the: ['batch-logo'] }),
        mau({ the: ['generate'] }),
        mau({ the: ['batch-logo'] }),
        mau(),
      ]),
    ).toEqual([
      { khoa: 'batch-logo', ten: 'Logo', so: 2 },
      { khoa: 'generate', ten: 'Tạo ảnh tự do', so: 1 },
      { khoa: KHOA_KHAC, ten: 'Khác', so: 1 },
    ])
  })

  it('no card, no group', () => {
    expect(gomNhom([])).toEqual([])
  })
})
