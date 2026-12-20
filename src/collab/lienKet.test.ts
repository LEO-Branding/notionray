import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { blocksIntoFragment, fragmentToBlocks } from './conversion'
import type { Block } from './../models/types'
import { chuanHoaLienKet, lienKetKhac, timLienKetTrongFragment, trichDoanCoLink } from './lienKet'

// Dựng fragment bằng BlockNote THẬT (blocksIntoFragment) — cùng cách
// src/pageLinkWireFormat.test.ts khoá wire format, để scanner được kiểm
// chứng ngược trên dữ liệu thật chứ không phải trên Y.XmlElement tự dựng.
function fragmentTu(blocks: unknown[]): Y.XmlFragment {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('document-store')
  blocksIntoFragment(blocks as Block[], fragment)
  return fragment
}
const chu = (text: string) => ({ type: 'text', text, styles: {} })
const link = (pageId: string) => ({ type: 'pageLink', props: { pageId } })
const doan = (id: string, content: unknown[], children: unknown[] = []) => ({
  id, type: 'paragraph', props: {}, content, children,
})

describe('timLienKetTrongFragment', () => {
  it('lấy pageId ở đoạn văn, list lồng và ô bảng; duy nhất; theo thứ tự xuất hiện', () => {
    const fragment = fragmentTu([
      doan('b1', [chu('Xem '), link('B'), chu(' và '), link('A')]),
      {
        id: 'b2', type: 'bulletListItem', props: {}, content: [chu('ngoài')],
        children: [doan('b3', [link('C'), link('B')])],
      },
      {
        id: 'b4', type: 'table', props: {},
        content: {
          type: 'tableContent',
          rows: [{ cells: [[link('D')], [chu('1')]] }],
        },
        children: [],
      },
    ])
    expect(timLienKetTrongFragment(fragment)).toEqual(['B', 'A', 'C', 'D'])
  })

  it('fragment rỗng → []; không có pageLink → []', () => {
    expect(timLienKetTrongFragment(new Y.Doc().getXmlFragment('document-store'))).toEqual([])
    expect(timLienKetTrongFragment(fragmentTu([doan('b1', [chu('chỉ chữ')])]))).toEqual([])
  })

  it('bỏ pageId rỗng', () => {
    expect(timLienKetTrongFragment(fragmentTu([doan('b1', [link(''), link('X')])]))).toEqual(['X'])
  })
})

describe('lienKetKhac', () => {
  it('cùng tập khác thứ tự → false; undefined = []', () => {
    expect(lienKetKhac(['a', 'b'], ['b', 'a'])).toBe(false)
    expect(lienKetKhac(undefined, [])).toBe(false)
  })
  it('khác phần tử hoặc khác độ dài → true', () => {
    expect(lienKetKhac(['a'], ['a', 'b'])).toBe(true)
    expect(lienKetKhac(['a'], ['c'])).toBe(true)
    expect(lienKetKhac(undefined, ['a'])).toBe(true)
  })
})

describe('chuanHoaLienKet', () => {
  it('giữ chuỗi không rỗng, bỏ trùng, trả mảng mới', () => {
    const goc = ['a', '', 3, 'a', 'b']
    const ra = chuanHoaLienKet(goc)
    expect(ra).toEqual(['a', 'b'])
    expect(ra).not.toBe(goc)
  })
  it('không phải mảy hoặc rỗng → undefined', () => {
    expect(chuanHoaLienKet('a')).toBeUndefined()
    expect(chuanHoaLienKet([])).toBeUndefined()
    expect(chuanHoaLienKet([''])).toBeUndefined()
  })
})

describe('trichDoanCoLink', () => {
  const blocks = [
    doan('b1', [chu('Mở đầu không link')]),
    doan('b2', [chu('Xem thêm '), link('X'), chu(' để rõ.')]),
    {
      id: 'b3', type: 'bulletListItem', props: {}, content: [chu('ngoài')],
      children: [doan('b4', [chu('trong nhắc '), link('X')])],
    },
    doan('b5', [chu('lần ba '), link('X')]),
  ] as unknown as Block[]

  it('trả text thuần của block chứa link, đệ quy con, tối đa gioiHan', () => {
    expect(trichDoanCoLink(blocks, 'X')).toEqual(['Xem thêm  để rõ.', 'trong nhắc '])
    expect(trichDoanCoLink(blocks, 'X', 3)).toHaveLength(3)
  })

  // Các ca quanh đây dựng block bằng object tay rồi `as unknown as Block[]`,
  // nên docblock "kiểm chứng ngược bằng BlockNote thật" ở đầu file chỉ đúng
  // với scanner XML, KHÔNG đúng với hàm này. Đường THẬT là
  // `readPageBlocks` → `fragmentToBlocks`. Neo nó lại một lần: thân hàm
  // duck-type qua `unknown` nên `tsc` không bắt được khi BlockNote đổi hình —
  // đúng cách hàm này từng lặng lẽ trả rỗng khi 0.52.1 đổi cách bọc ô bảng.
  it('đọc được block do CHÍNH BlockNote sinh ra, không chỉ object tự dựng', () => {
    const blocksThat = fragmentToBlocks(fragmentTu([
      doan('b1', [chu('Mở đầu không link')]),
      doan('b2', [chu('Xem thêm '), link('X'), chu(' để rõ.')]),
    ]))
    expect(trichDoanCoLink(blocksThat, 'X')).toEqual(['Xem thêm  để rõ.'])
    expect(trichDoanCoLink(blocksThat, 'KHONG')).toEqual([])
  })
  // Nhánh Ô BẢNG (`content` là object `{rows}`,
  // không phải mảng inline) cần ca riêng. BlockNote 0.52.1
  // bọc mỗi ô thành object `{type:'tableCell', content:[...]}`, còn dữ liệu cũ để trần
  // mảng inline — `trichDoanCoLink` phải đọc được CẢ HAI hình (cùng hai hình
  // mà `searchPages`/`blocksPlainText` xử lý). Mất nhánh object thì mọi đoạn
  // trích nằm trong bảng biến thành rỗng, im lặng.
  it('trích được đoạn nằm trong Ô BẢNG — cả ô object tableCell lẫn ô mảng trần', () => {
    const bang = (cells: unknown[]) =>
      [{
        id: 'b1', type: 'table', props: {},
        content: { type: 'tableContent', rows: [{ cells }] },
        children: [],
      }] as unknown as Block[]

    const oObject = bang([
      { type: 'tableCell', props: {}, content: [chu('trước '), link('X')] },
      { type: 'tableCell', props: {}, content: [chu('sau')] },
    ])
    // Mỗi ô được nối thêm một dấu cách ngăn cách — chữ của CẢ HÀNG vào đoạn trích.
    expect(trichDoanCoLink(oObject, 'X')).toEqual(['trước  sau '])
    expect(trichDoanCoLink(oObject, 'KHONG')).toEqual([])

    const oMangTran = bang([[chu('cũ '), link('X')]])
    expect(trichDoanCoLink(oMangTran, 'X')).toEqual(['cũ  '])
  })

  it('không có block nào → []; cắt 160 ký tự', () => {
    expect(trichDoanCoLink(blocks, 'KHONG')).toEqual([])
    const dai = [doan('b1', [chu('a'.repeat(300)), link('X')])] as unknown as Block[]
    expect(trichDoanCoLink(dai, 'X')[0]).toHaveLength(160)
  })
})
