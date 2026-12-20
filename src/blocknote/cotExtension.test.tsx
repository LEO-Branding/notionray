import { describe, it, expect, beforeEach } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import type { Decoration } from 'prosemirror-view'
import { schema } from './schema'
import { cotDecorations } from './cotExtension'
import {
  setCauHinhCotContext,
  getCauHinhCotContext,
  setTenCotHienTai,
  getTenCotHienTai,
} from './cot/cotContext'
import { CAU_HINH_RONG, type CauHinhCot } from './cot/cotModel'

const DO = '#d92d20'

/**
 * `Decoration` của prosemirror-view không public hoá `attrs`/`type` trong kiểu
 * (chỉ `.spec`, `.from`, `.to`) — nhưng `prosemirror-view` CHÍNH nó đọc
 * `outerDeco[i].type.attrs` lúc dựng DOM, nên shape này có thật lúc chạy.
 * `spec` của decoration sản xuất chỉ chứa `role` để lọc lại (đúng quy ước
 * `formulaExtension.ts:22-24` — `spec` không bao giờ render ra DOM), nên đọc
 * style thật phải ép kiểu tại chỗ trong TEST thay vì đổi production.
 */
function layStyle(deco: Decoration): string {
  return String((deco as unknown as { type: { attrs: { style?: string } } }).type.attrs.style)
}

function cauHinh(to: 'nen' | 'chu' = 'nen'): CauHinhCot {
  return {
    luat: [{ cot: 'Trạng thái', phep: 'bang', giaTri: 'Trễ', giaTri2: '', mau: DO, to }],
    luaChon: [],
  }
}

/** Editor headless với đúng một bảng 2×2. */
function dungEditor() {
  const editor = BlockNoteEditor.create({
    schema,
    initialContent: [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [{ cells: ['Hạng mục', 'Trạng thái'] }, { cells: ['API', 'Trễ'] }],
        },
      },
    ],
  })
  return editor
}

describe('cotDecorations', () => {
  it('sinh decoration cho đúng ô khớp luật', () => {
    const editor = dungEditor()
    const decos = cotDecorations(editor._tiptapEditor.state, cauHinh())
    const found = decos.find()
    expect(found).toHaveLength(1)
    expect(found[0].spec.role).toBe('cot-cell')
  })

  it('cấu hình rỗng → không decoration nào', () => {
    const editor = dungEditor()
    expect(cotDecorations(editor._tiptapEditor.state, CAU_HINH_RONG).find()).toHaveLength(0)
  })

  it("to: 'chu' không đặt nền", () => {
    const editor = dungEditor()
    const found = cotDecorations(editor._tiptapEditor.state, cauHinh('chu')).find()
    expect(found).toHaveLength(1)
    const style = layStyle(found[0])
    expect(style).toContain(`color: ${DO}`)
    expect(style).not.toContain('background')
  })

  it("to: 'nen' đặt CẢ nền lẫn màu chữ", () => {
    const editor = dungEditor()
    const found = cotDecorations(editor._tiptapEditor.state, cauHinh('nen')).find()
    expect(found).toHaveLength(1)
    const style = layStyle(found[0])
    expect(style).toContain('background-color')
    expect(style).toContain(`color: `)
  })

  it('cấu hình RỖNG vẫn ghi được tên cột hiện tại (ghi TRƯỚC guard thoát sớm)', () => {
    // Đây chính xác là lúc người dùng mở panel để thêm luật ĐẦU TIÊN — panel
    // cần biết trang có những cột nào dù chưa có luật nào tô màu.
    setTenCotHienTai(null)
    const editor = dungEditor()
    cotDecorations(editor._tiptapEditor.state, CAU_HINH_RONG)
    expect(getTenCotHienTai()).toEqual(['Hạng mục', 'Trạng thái'])
  })

  it('trim, bỏ chuỗi rỗng, khử trùng lặp — kể cả trùng giữa hai bảng khác nhau', () => {
    setTenCotHienTai(null)
    const editor = BlockNoteEditor.create({
      schema,
      initialContent: [
        {
          type: 'table',
          content: {
            type: 'tableContent',
            rows: [{ cells: ['Hạng mục', 'Trạng thái'] }, { cells: ['API', 'Trễ'] }],
          },
        },
        {
          type: 'table',
          content: {
            type: 'tableContent',
            // '  Trạng thái  ' trùng cột đã gom ở bảng trên sau khi trim; ô rỗng
            // giữa hai cột bị bỏ; 'Số lượng' là cột mới.
            rows: [{ cells: ['  Trạng thái  ', '', 'Số lượng'] }, { cells: ['1', '', '2'] }],
          },
        },
      ],
    })
    cotDecorations(editor._tiptapEditor.state, CAU_HINH_RONG)
    expect(getTenCotHienTai()).toEqual(['Hạng mục', 'Trạng thái', 'Số lượng'])
  })
})

describe('cotContext — cấu hình luật', () => {
  beforeEach(() => setCauHinhCotContext(null))

  it('chưa đặt gì → cấu hình rỗng, không ném', () => {
    expect(getCauHinhCotContext()).toEqual(CAU_HINH_RONG)
  })

  it('đặt rồi đọc lại đúng cấu hình', () => {
    setCauHinhCotContext(cauHinh())
    expect(getCauHinhCotContext().luat).toHaveLength(1)
  })
})

describe('cotContext — tên cột hiện tại', () => {
  beforeEach(() => setTenCotHienTai(null))

  it('chưa đặt gì → null (chưa có editor nào chạy)', () => {
    expect(getTenCotHienTai()).toBeNull()
  })

  it('đặt rồi đọc lại đúng danh sách', () => {
    setTenCotHienTai(['Hạng mục', 'Trạng thái'])
    expect(getTenCotHienTai()).toEqual(['Hạng mục', 'Trạng thái'])
  })

  it('nội dung KHÔNG đổi → giữ nguyên THAM CHIẾU cũ (tránh vòng lặp render vô hạn phía panel dùng useSyncExternalStore)', () => {
    setTenCotHienTai(['Hạng mục', 'Trạng thái'])
    const lanDau = getTenCotHienTai()
    // Mảng MỚI, khác tham chiếu, nhưng CÙNG nội dung theo đúng thứ tự.
    setTenCotHienTai(['Hạng mục', 'Trạng thái'])
    expect(getTenCotHienTai()).toBe(lanDau)
  })

  it('nội dung ĐỔI → tham chiếu mới', () => {
    setTenCotHienTai(['Hạng mục', 'Trạng thái'])
    const lanDau = getTenCotHienTai()
    setTenCotHienTai(['Hạng mục', 'Trạng thái', 'Số lượng'])
    expect(getTenCotHienTai()).not.toBe(lanDau)
    expect(getTenCotHienTai()).toEqual(['Hạng mục', 'Trạng thái', 'Số lượng'])
  })
})
