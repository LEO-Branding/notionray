import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { CauHinhCot, LuatMau, PhepLuat } from '../blocknote/cot/cotModel'
import {
  TRAN_DICH_MANG, TRAN_DICH_MUC, TRAN_SEO_DESCRIPTION, TRAN_SEO_MANG, TRAN_SEO_MUC, TRAN_SEO_TITLE,
  kiemTraSeoBai,
} from '../collab/baiBlog'
import { dungNgonNgu } from '../test/ngonNgu'
import { khangDinhKhongConViet } from '../test/khangDinhEn'
import CauHinhCotPanel, { THONG_DIEP_BI_KHOA } from './CauHinhCotPanel'
import CotLuaChonNhom, { THONG_DIEP_KHONG_KHOP } from './CotLuaChonNhom'
import PanelSeo from './PanelSeo'
import { thongDiepLoiSeo } from './loiSeo'

beforeEach(() => dungNgonNgu('en'))
afterEach(() => dungNgonNgu('vi'))

const PHEP: Record<PhepLuat, string> = {
  truocHomNay: 'before today',
  sauHomNay: 'after today',
  lonHon: 'greater than',
  nhoHon: 'less than',
  giua: 'between',
  bang: 'equal to',
  chua: 'contains',
  rong: 'empty',
  khongRong: 'not empty',
  oLoi: 'error cell',
}

const luat = (over: Partial<LuatMau> = {}): LuatMau => ({
  cot: 'Due', phep: 'giua', giaTri: '1', giaTri2: '2', mau: '#d92d20', to: 'nen', ...over,
})

function dungPanel(cauHinh: CauHinhCot, over: Partial<React.ComponentProps<typeof CauHinhCotPanel>> = {}) {
  return render(
    <CauHinhCotPanel
      cauHinh={cauHinh}
      tenCotTrongTrang={['Other']}
      biKhoa={false}
      onGhi={vi.fn()}
      onGhiDe={vi.fn()}
      onLoi={vi.fn()}
      {...over}
    />,
  )
}

describe('Cấu hình cột ở UI tiếng Anh', () => {
  it('panel rỗng: nhãn, ghi chú trống, nút thêm', () => {
    const { container } = dungPanel({ luat: [], luaChon: [] })
    expect(screen.getByRole('group', { name: 'Color table cells' })).toBeInTheDocument()
    expect(screen.getByTestId('cot-trong')).toHaveTextContent('No rules yet.')
    expect(screen.getByTestId('cot-them-luat')).toHaveTextContent('Add rule')
    expect(screen.getByTestId('cot-lua-chon-nhom')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Dropdown choices in cells' })).toBeInTheDocument()
    expect(screen.getByTestId('cot-them-cot-lua-chon')).toHaveTextContent('Add column with choices')
    khangDinhKhongConViet(container)
  })

  it('đủ mười phép: nhãn tiếng Anh, id phép (dữ liệu) giữ nguyên', () => {
    const { container } = dungPanel({ luat: [luat()], luaChon: [] })
    const chon = screen.getByTestId('cot-phep')
    const opts = within(chon).getAllByRole('option')
    expect(opts.map((o) => (o as HTMLOptionElement).value)).toEqual(Object.keys(PHEP))
    expect(opts.map((o) => o.textContent)).toEqual(Object.values(PHEP))
    expect(screen.getByRole('group', { name: 'Rule 1' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Column name' })).toHaveAttribute('placeholder', 'Column name')
    expect(screen.getByRole('textbox', { name: 'Comparison value' })).toHaveAttribute('placeholder', 'From')
    expect(screen.getByRole('textbox', { name: 'Second value' })).toHaveAttribute('placeholder', 'To')
    expect(screen.getByRole('textbox', { name: 'Color code' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Color the background or the text' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete rule 1' })).toHaveTextContent('Delete')
    expect(screen.getByTestId('cot-khong-khop')).toHaveTextContent(THONG_DIEP_KHONG_KHOP())
    khangDinhKhongConViet(container)
  })

  it('phép "greater than": placeholder "Value"; tô chữ màu nhạt hiện cảnh báo bằng tiếng Anh', () => {
    const { container } = dungPanel({ luat: [luat({ phep: 'lonHon', to: 'chu', mau: '#ffff00' })], luaChon: [] })
    expect(screen.getByRole('textbox', { name: 'Comparison value' })).toHaveAttribute('placeholder', 'Value')
    expect(screen.getByTestId('cot-chu-mo')).toHaveTextContent('too light')
    khangDinhKhongConViet(container)
  })

  it('mã màu sai: onLoi nhận câu tiếng Anh', async () => {
    const onLoi = vi.fn()
    dungPanel({ luat: [luat({ phep: 'rong' })], luaChon: [] }, { onLoi })
    await userEvent.type(screen.getByTestId('cot-mau-hex'), 'zz{Enter}')
    expect(onLoi).toHaveBeenCalledWith('The color code must look like #rrggbb, for example #d92d20.')
  })

  it('đủ trần 20 luật: ghi chú "All 20 rules are used"', () => {
    const { container } = dungPanel({ luat: Array.from({ length: 20 }, () => luat({ phep: 'rong' })), luaChon: [] })
    expect(screen.getByTestId('cot-day')).toHaveTextContent('All 20 rules are used')
    khangDinhKhongConViet(container)
  })

  it('bị khoá: câu khoá, hai bước ghi đè', async () => {
    const { container } = dungPanel({ luat: [], luaChon: [] }, { biKhoa: true })
    expect(screen.getByTestId('cot-bi-khoa')).toHaveTextContent(THONG_DIEP_BI_KHOA())
    expect(THONG_DIEP_BI_KHOA()).toBe('This page has settings written by a newer version — reload the page before editing.')
    expect(screen.getByTestId('cot-ghi-de')).toHaveTextContent('Overwrite with the settings shown')
    await userEvent.click(screen.getByTestId('cot-ghi-de'))
    expect(screen.getByTestId('cot-ghi-de-xac-nhan')).toHaveTextContent('Overwrite anyway')
    expect(screen.getByTestId('cot-ghi-de-huy')).toHaveTextContent('Cancel')
    khangDinhKhongConViet(container)
  })

  it('danh sách chọn: cột, mục, aria, trần, và cảnh báo không khớp', () => {
    const cauHinh: CauHinhCot = {
      luat: [],
      luaChon: [
        { cot: 'Status', luaChon: ['a', 'b'] },
        ...Array.from({ length: 19 }, (_, i) => ({ cot: 'c' + i, luaChon: [''] })),
      ],
    }
    const { container } = render(
      <CotLuaChonNhom cauHinh={cauHinh} tenCotTrongTrang={['Other']} biKhoa={false} onGhi={vi.fn()} />,
    )
    expect(screen.getAllByRole('group', { name: 'Column with choices 1' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Delete column with choices 1' })[0]).toHaveTextContent('Delete column')
    expect(screen.getByRole('textbox', { name: 'Choice 2 of column 1' })).toHaveAttribute('placeholder', 'Value')
    expect(screen.getByRole('button', { name: 'Delete choice 2 of column 1' })).toBeInTheDocument()
    expect(screen.getAllByTestId('cot-them-muc')[0]).toHaveTextContent('Add choice')
    expect(screen.getAllByTestId('cot-lua-chon-khong-khop')[0]).toHaveTextContent(THONG_DIEP_KHONG_KHOP())
    expect(screen.getByTestId('cot-lua-chon-day')).toHaveTextContent('All 20 columns are used')
    khangDinhKhongConViet(container)
  })

  it('cột chưa có: ghi chú trống bằng tiếng Anh', () => {
    const { container } = render(
      <CotLuaChonNhom cauHinh={{ luat: [], luaChon: [] }} tenCotTrongTrang={null} biKhoa={false} onGhi={vi.fn()} />,
    )
    expect(screen.getByTestId('cot-lua-chon-trong')).toHaveTextContent('No columns yet.')
    khangDinhKhongConViet(container)
  })
})

describe('SEO ở UI tiếng Anh', () => {
  function dungSeo(over: Partial<React.ComponentProps<typeof PanelSeo>> = {}) {
    return render(
      <PanelSeo
        pageId="p1"
        seo={{ title: 'T' }}
        onPatchSeo={vi.fn()}
        dichPhatHanh={['a']}
        onSetDichPhatHanh={vi.fn()}
        {...over}
      />,
    )
  }

  it('nhãn: Tags / Keywords, không còn chữ Việt', () => {
    const { container } = dungSeo()
    expect(screen.getByText('SEO · Publishing')).toBeInTheDocument()
    expect(screen.getByText('Tags (comma-separated)')).toBeInTheDocument()
    expect(screen.getByText('Keywords (comma-separated)')).toBeInTheDocument()
    expect(screen.getByText('SEO title')).toBeInTheDocument()
    expect(screen.getByText('Description')).toBeInTheDocument()
    khangDinhKhongConViet(container)
  })

  it('tiêu đề vượt trần: lỗi tiếng Anh có số trần', async () => {
    const { container } = dungSeo()
    await userEvent.click(screen.getByTestId('seo-title'))
    await userEvent.paste('x'.repeat(TRAN_SEO_TITLE + 1))
    expect(screen.getByTestId('loi-seo')).toHaveTextContent('The SEO title can have at most 70 characters.')
    khangDinhKhongConViet(container)
  })

  it('tag quá dài: câu riêng cho Tags', async () => {
    dungSeo()
    await userEvent.click(screen.getByTestId('seo-tags'))
    await userEvent.paste('x'.repeat(TRAN_SEO_MUC + 1))
    expect(screen.getByTestId('loi-seo')).toHaveTextContent('Each tag can have at most 50 characters.')
  })

  it('đích sai dạng: lỗi tiếng Anh', async () => {
    const { container } = dungSeo({ dichPhatHanh: undefined })
    await userEvent.type(screen.getByTestId('dich-phat-hanh'), 'Leo')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('lowercase a-z')
    khangDinhKhongConViet(container)
  })

  it('mọi mã lỗi của kiemTraSeoBai / kiemTraDichPhatHanh đều có câu tiếng Anh', () => {
    const loiSeo = [
      kiemTraSeoBai({ title: 'x'.repeat(TRAN_SEO_TITLE + 1) }),
      kiemTraSeoBai({ description: 'x'.repeat(TRAN_SEO_DESCRIPTION + 1) }),
      kiemTraSeoBai({ tags: Array.from({ length: TRAN_SEO_MANG + 1 }, (_, i) => 't' + i) }),
      kiemTraSeoBai({ tags: [''] }),
      kiemTraSeoBai({ tags: ['x'.repeat(TRAN_SEO_MUC + 1)] }),
      kiemTraSeoBai({ tuKhoa: Array.from({ length: TRAN_SEO_MANG + 1 }, (_, i) => 'k' + i) }),
      kiemTraSeoBai({ tuKhoa: [''] }),
      kiemTraSeoBai({ tuKhoa: ['x'.repeat(TRAN_SEO_MUC + 1)] }),
    ]
    const cau = loiSeo.map((l) => thongDiepLoiSeo(l!))
    expect(cau).toEqual([
      'The SEO title can have at most 70 characters.',
      'The SEO description can have at most 200 characters.',
      'Tags can have at most 10 items.',
      'Tags cannot contain an empty item.',
      'Each tag can have at most 50 characters.',
      'Keywords can have at most 10 items.',
      'Keywords cannot contain an empty item.',
      'Each keyword can have at most 50 characters.',
    ])
    for (const c of cau) khangDinhKhongConViet(c)
  })

  it('đích quá trần và trùng: panel hiện câu tiếng Anh', async () => {
    const { container } = dungSeo({ dichPhatHanh: undefined })
    await userEvent.click(screen.getByTestId('dich-phat-hanh'))
    await userEvent.paste(Array.from({ length: TRAN_DICH_MANG + 1 }, (_, i) => 'd' + i).join(','))
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('At most 10 publishing targets are allowed.')
    await userEvent.clear(screen.getByTestId('dich-phat-hanh'))
    await userEvent.paste('a,a')
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('A target name is duplicated.')
    await userEvent.clear(screen.getByTestId('dich-phat-hanh'))
    await userEvent.paste('x'.repeat(TRAN_DICH_MUC + 1))
    expect(screen.getByTestId('loi-dich-phat-hanh')).toHaveTextContent('Each target name can have at most 50 characters.')
    khangDinhKhongConViet(container)
  })
})
