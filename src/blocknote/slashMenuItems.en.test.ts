import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { filterSuggestionItems } from '@blocknote/core/extensions'
import { getDefaultReactSlashMenuItems } from '@blocknote/react'
import { schema } from './schema'
import { layTuDien } from './dictionary'
import { getCustomSlashMenuItems, withContiguousGroups } from './slashMenuItems'
import { dungNgonNgu } from '../test/ngonNgu'

const KY_TU_VIET =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
const TEN_KHOA = /\beditor\.[a-zA-Z]/

const editor = BlockNoteEditor.create({ schema })

const loc = (query: string) => filterSuggestionItems(getCustomSlashMenuItems(editor), query)

beforeEach(() => dungNgonNgu('en'))
afterEach(() => dungNgonNgu('vi'))

describe('slash menu ở UI tiếng Anh', () => {
  it('title, subtext và group của mọi item tuỳ biến không còn chữ Việt hay tên khoá', () => {
    for (const item of getCustomSlashMenuItems(editor)) {
      for (const chu of [item.title, item.subtext ?? '', item.group ?? '']) {
        expect(chu, item.title).not.toMatch(KY_TU_VIET)
        expect(chu, item.title).not.toMatch(TEN_KHOA)
      }
    }
  })

  it('nhóm của item Mermaid trùng nhóm "Bảng" của BlockNote ở cả en và vi', async () => {
    for (const lang of ['en', 'vi'] as const) {
      await dungNgonNgu(lang)
      const mermaid = getCustomSlashMenuItems(editor).find((i) => i.aliases?.includes('mermaid'))
      expect(mermaid?.group, lang).toBe(layTuDien(lang).slash_menu.table.group)
    }
  })

  it('tìm bằng tiếng Việt không dấu vẫn ra đúng item tuỳ biến', () => {
    const tieuDe = (q: string) => loc(q).map((i) => i.title)
    expect(tieuDe('truong nhap')).toContain('Input field')
    expect(tieuDe('bieu do')).toContain('Chart')
    expect(tieuDe('nhan manh')).toContain('Callout')
    expect(tieuDe('mo dau')).toContain('Hero section')
    expect(tieuDe('luoi')).toContain('Prompt library grid')
    expect(tieuDe('mau').length).toBeGreaterThan(0)
  })

  it('ở UI tiếng Việt, tìm bằng tiếng Anh vẫn ra đúng item tuỳ biến', async () => {
    await dungNgonNgu('vi')
    const tieuDe = (q: string) => loc(q).map((i) => i.title)
    expect(tieuDe('question')).toContain('Trường nhập')
    expect(tieuDe('chart')).toContain('Biểu đồ')
    expect(tieuDe('callout')).toContain('Khối nhấn mạnh')
    expect(tieuDe('hero')).toContain('Phần mở đầu')
    expect(tieuDe('grid')).toContain('Lưới kho prompt')
    expect(tieuDe('template').length).toBeGreaterThan(0)
  })

  it('mẫu tài liệu tìm được bằng cả hai dạng bí danh ở en và vi', async () => {
    const mau = (q: string) => loc(q).filter((i) => i.group === getCustomSlashMenuItems(editor).find((x) => x.aliases?.includes('bao-gia'))?.group)
    for (const lang of ['en', 'vi'] as const) {
      await dungNgonNgu(lang)
      const idCuaItem = (q: string) => mau(q).flatMap((i) => i.aliases ?? [])
      expect(idCuaItem('bao gia'), lang).toContain('bao-gia')
      expect(idCuaItem('quote'), lang).toContain('bao-gia')
      expect(idCuaItem('tien do'), lang).toContain('tien-do')
      expect(idCuaItem('progress'), lang).toContain('tien-do')
    }
  })

  it('ghép với item mặc định ở en chỉ còn một nhóm "Advanced" chứa cả Table và Mermaid', () => {
    const enEditor = BlockNoteEditor.create({ schema, dictionary: layTuDien('en') })
    const gop = withContiguousGroups([
      ...getDefaultReactSlashMenuItems(enEditor),
      ...getCustomSlashMenuItems(enEditor),
    ])
    const nhom = gop.filter((i) => i.group === layTuDien('en').slash_menu.table.group)
    expect(nhom.some((i) => i.title === layTuDien('en').slash_menu.table.title)).toBe(true)
    expect(nhom.some((i) => i.aliases?.includes('mermaid'))).toBe(true)
    const thuTu = gop.map((i) => i.group)
    const dau = thuTu.indexOf('Advanced')
    expect(thuTu.lastIndexOf('Advanced') - dau + 1).toBe(thuTu.filter((g) => g === 'Advanced').length)
  })
})
