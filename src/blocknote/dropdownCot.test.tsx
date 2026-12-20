import { describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { TextSelection } from 'prosemirror-state'
import type { EditorState } from 'prosemirror-state'
import { schema } from './schema'
import { apDungLuaChon, cotDecorations, cotPluginKey, CotExtension } from './cotExtension'
import { setCauHinhCotContext } from './cot/cotContext'
import type { CauHinhCot } from './cot/cotModel'
import { readTables } from './formulaGrid'
import { installBlocknotePolyfills, installDefaultMatchMedia } from '../test/blocknoteJsdomPolyfills'

// Cho cụm "editor ĐÃ MOUNT" ở cuối file — các cụm state-trần bên trên không cần.
installBlocknotePolyfills()
installDefaultMatchMedia()

const CAU_HINH: CauHinhCot = {
  luat: [],
  luaChon: [{ cot: 'Trạng thái', luaChon: ['Chưa làm', 'Đang làm', 'Xong'] }],
}

/** Editor headless với đúng một bảng 3×2. */
function dungEditor() {
  return BlockNoteEditor.create({
    schema,
    initialContent: [
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [
            { cells: ['Hạng mục', 'Trạng thái'] },
            { cells: ['API', 'Trễ hạn'] },
            { cells: ['UI', ''] },
          ],
        },
      },
      // Đoạn văn đuôi để có chỗ đặt con trỏ NGOÀI bảng. Thiếu nó thì selection
      // mặc định của editor nằm sẵn trong ô (0, 0) và ca "ngoài bảng" xanh vì
      // lý do KHÁC (hàng tiêu đề) — đúng kiểu xanh rỗng ruột.
      { type: 'paragraph', content: 'Ghi chú ngoài bảng' },
    ],
  })
}

/** Con trỏ ở đoạn văn cuối tài liệu — ngoài mọi bảng. */
function caretNgoaiBang(editor: ReturnType<typeof dungEditor>): EditorState {
  const state = editor._tiptapEditor.state
  const cuoi = TextSelection.atEnd(state.doc)
  const bang = readTables(state.doc)
  expect(bang).toHaveLength(1)
  // Chốt rằng vị trí này THẬT SỰ ngoài mọi ô, không chỉ tình cờ không khớp.
  expect(bang[0].cells.some((c) => cuoi.from >= c.from && cuoi.from <= c.to)).toBe(false)
  return state.apply(state.tr.setSelection(cuoi))
}

/** Đặt con trỏ vào giữa nội dung ô (row, col) rồi trả về state mới. */
function caretVaoO(editor: ReturnType<typeof dungEditor>, row: number, col: number): EditorState {
  const state = editor._tiptapEditor.state
  const bang = readTables(state.doc)
  // Chốt TRƯỚC khi đọc ô: bảng rỗng làm mọi `find` trả undefined và ca test
  // xanh rỗng ruột — đúng hồi quy đã dính hai lần.
  expect(bang).toHaveLength(1)
  expect(bang[0].cells.length).toBeGreaterThanOrEqual(6)
  const o = bang[0].cells.find((c) => c.row === row && c.col === col)
  expect(o, `ô (${row}, ${col})`).toBeDefined()
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, o!.from)))
}

function oChon(decos: ReturnType<typeof cotDecorations>) {
  return decos.find(undefined, undefined, (spec) => spec.role === 'cot-o-chon')
}

/**
 * MỌI widget decoration trong tài liệu — không lọc theo `role`.
 *
 * Bản đầu của hàm này lọc `spec.role === 'cot-chon'`, mà role đó đã bị xoá khỏi
 * `CotDecorationRole` trong chính PR bỏ nút: chuỗi `'cot-chon'` giờ chỉ còn tồn
 * tại trong file test này. Bộ lọc do đó KHÔNG BAO GIỜ khớp và `toHaveLength(0)`
 * thành hằng đúng — đã đo: thêm một `Decoration.widget` nút thật vào MỌI ô mà
 * ca test vẫn xanh. Đây là lưới chính chống lại lỗi kiểm tay "nút che ký tự cuối
 * dòng ở cột hẹp", nên nó phải bắt được nút quay lại DƯỚI BẤT KỲ TÊN NÀO.
 *
 * Nhận diện bằng hình học thay vì bằng tên: widget decoration có `from === to`
 * (nó chèn vào một điểm), còn node/inline decoration luôn phủ một khoảng.
 */
function moiWidget(decos: ReturnType<typeof cotDecorations>) {
  return decos.find(undefined, undefined, () => true).filter((d) => d.from === d.to)
}

describe('đánh dấu ô có lựa chọn', () => {
  it('MỌI ô thân bảng của cột có lựa chọn đều được đánh dấu, không phụ thuộc con trỏ', () => {
    const editor = dungEditor()
    // Bảng có 3 hàng; hàng 0 là tiêu đề nên còn 2 ô thân bảng ở cột 1. Con trỏ
    // đang ở NGOÀI bảng mà vẫn phải đánh dấu đủ: bấm vào ô nào cũng mở được,
    // nên affordance không được phụ thuộc chỗ con trỏ đang đứng.
    expect(oChon(cotDecorations(caretNgoaiBang(editor), CAU_HINH))).toHaveLength(2)
  })

  it('KHÔNG còn widget nào trong ô — nút cũ che ký tự cuối dòng ở cột hẹp', () => {
    const editor = dungEditor()
    // Con trỏ ĐANG ở trong ô có lựa chọn: đúng điều kiện làm nút đời đầu hiện ra.
    expect(moiWidget(cotDecorations(caretVaoO(editor, 1, 1), CAU_HINH))).toHaveLength(0)
  })

  it('ô mang aria-haspopup để trình đọc màn hình biết có danh sách', () => {
    const editor = dungEditor()
    const deco = oChon(cotDecorations(caretVaoO(editor, 1, 1), CAU_HINH))[0]
    expect(deco).toBeDefined()
    // `attrs` là chi tiết nội bộ của `NodeType` trong prosemirror-view, không có
    // trong kiểu công khai — ép kiểu ở ĐÂY (test) chứ không mở nó ra ở
    // production chỉ để test đọc được, đúng quy ước đã ghi ở `CotDecorationRole`.
    const attrs = (deco as unknown as { type: { attrs: Record<string, string> } }).type.attrs
    expect(attrs['aria-haspopup']).toBe('listbox')
    expect(attrs.class).toBe('cot-o-chon')
  })

  /**
   * Vị trí bắt đầu của mọi decoration đánh dấu ô.
   *
   * So bằng `from` chứ KHÔNG dùng `decos.find(nodeFrom, nodeTo, …)`: `find`
   * trả về mọi decoration GIAO với khoảng, mà ô kề nhau chạm biên
   * (`nodeTo` của ô này = `nodeFrom` của ô sau) — hỏi "ô cột 0 có bị đánh dấu
   * không" bằng `find` sẽ nhận về decoration của ô cột 1 và ca test đọc ra kết
   * luận ngược hẳn.
   */
  function viTriDanhDau(decos: ReturnType<typeof cotDecorations>): number[] {
    return oChon(decos).map((d) => d.from)
  }

  it('cột KHÔNG khai lựa chọn → không ô nào của nó bị đánh dấu', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 1, 0)
    const oCot0 = readTables(state.doc)[0].cells.filter((c) => c.col === 0 && c.row > 0)
    expect(oCot0.length).toBeGreaterThan(0)
    const viTri = viTriDanhDau(cotDecorations(state, CAU_HINH))
    for (const cell of oCot0) expect(viTri).not.toContain(cell.nodeFrom)
  })

  it('HÀNG 0 (tiêu đề) không bao giờ được đánh dấu', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 0, 1)
    const tieuDe = readTables(state.doc)[0].cells.find((c) => c.row === 0 && c.col === 1)!
    expect(viTriDanhDau(cotDecorations(state, CAU_HINH))).not.toContain(tieuDe.nodeFrom)
  })

  it('chế độ chỉ đọc (trang công khai) → không đánh dấu ô nào', () => {
    const editor = dungEditor()
    expect(oChon(cotDecorations(caretVaoO(editor, 1, 1), CAU_HINH, false))).toHaveLength(0)
  })

  it('cấu hình không khai lựa chọn nào → không đánh dấu ô nào', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 1, 1)
    expect(oChon(cotDecorations(state, { luat: [], luaChon: [] }))).toHaveLength(0)
  })

  it('ô rỗng cũng được đánh dấu — đó là lúc lối tắt hữu ích nhất', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 2, 1)
    const oRong = readTables(state.doc)[0].cells.find((c) => c.row === 2 && c.col === 1)!
    expect(state.doc.textBetween(oRong.from, oRong.to)).toBe('')
    expect(viTriDanhDau(cotDecorations(state, CAU_HINH))).toContain(oRong.nodeFrom)
  })

  it('giá trị ô NGOÀI danh sách không bị coi là lỗi: vẫn đánh dấu và ô KHÔNG bị sửa', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 1, 1)
    expect(oChon(cotDecorations(state, CAU_HINH))).toHaveLength(2)
    // `decorations()` là hàm THUẦN — không được có side effect nào lên doc.
    expect(state.doc.textBetween(0, state.doc.content.size, ' ')).toContain('Trễ hạn')
  })
})

describe('giao giữa luật màu và lựa chọn trên CÙNG một bảng', () => {
  // Hai nửa của `cauHinh` (`luat` tô màu, `luaChon` mở dropdown) chỉ được test
  // RIÊNG RẼ ở trên và ở `cotExtension.test.tsx` — giao của chúng, một trang
  // khai CẢ HAI trên cùng một cột, thì chưa ca nào phủ. Guard thoát sớm mới của
  // `cotDecorations` (kiểm CẢ HAI mảng) và vòng lặp gọi `decorationChonO` độc
  // lập với nhánh tô màu là đúng chỗ một trong hai có thể vô tình che mất cái
  // còn lại nếu ai đó nối sai thứ tự `continue`/`push`.
  const CAU_HINH_CA_HAI: CauHinhCot = {
    luat: [{ cot: 'Trạng thái', phep: 'khongRong', giaTri: '', giaTri2: '', mau: '#d92d20', to: 'chu' }],
    luaChon: [{ cot: 'Trạng thái', luaChon: ['Chưa làm', 'Đang làm', 'Xong'] }],
  }

  it('CÙNG một ô vừa được tô màu vừa được đánh dấu có lựa chọn', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 1, 1)
    const o = readTables(state.doc)[0].cells.find((c) => c.row === 1 && c.col === 1)!
    const decos = cotDecorations(state, CAU_HINH_CA_HAI)
    // So bằng `from` — xem chú thích của `viTriDanhDau`: ô kề nhau chạm biên
    // nên `find(nodeFrom, nodeTo)` bắt sang cả decoration của ô bên cạnh.
    expect(decos.find(undefined, undefined, (s) => s.role === 'cot-cell').map((d) => d.from)).toContain(
      o.nodeFrom,
    )
    expect(decos.find(undefined, undefined, (s) => s.role === 'cot-o-chon').map((d) => d.from)).toContain(
      o.nodeFrom,
    )
  })
})

describe('apDungLuaChon', () => {
  it('thay nội dung ô trong ĐÚNG MỘT step', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 1, 1)
    const o = readTables(state.doc)[0].cells.find((c) => c.row === 1 && c.col === 1)!
    const tr = apDungLuaChon(state, o.to, 'Xong')
    expect(tr).not.toBeNull()
    expect(tr!.steps).toHaveLength(1)
    const sau = state.apply(tr!)
    const oSau = readTables(sau.doc)[0].cells.find((c) => c.row === 1 && c.col === 1)!
    expect(sau.doc.textBetween(oSau.from, oSau.to)).toBe('Xong')
  })

  it('điền được vào ô ĐANG RỖNG', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 2, 1)
    const o = readTables(state.doc)[0].cells.find((c) => c.row === 2 && c.col === 1)!
    const sau = state.apply(apDungLuaChon(state, o.to, 'Đang làm')!)
    const oSau = readTables(sau.doc)[0].cells.find((c) => c.row === 2 && c.col === 1)!
    expect(sau.doc.textBetween(oSau.from, oSau.to)).toBe('Đang làm')
  })

  it('đặt con trỏ ngay sau giá trị vừa chọn, để gõ tiếp được — ô ĐANG RỖNG', () => {
    // Ô rỗng (`o.from === o.to`) là nhánh KHÔNG kiểm được `tr.setSelection(...)`
    // của `apDungLuaChon`: `ReplaceStep` với `oldSize = 0` khiến `StepMap.map`
    // rơi đúng vào nhánh `side = assoc` (mặc định 1) nên selection CŨ tại
    // `o.from` tự trôi ra sau đoạn text vừa chèn — TRÙNG với kết quả mà dòng
    // `setSelection` tường minh tạo ra. Ca này một mình không đủ để khoá dòng
    // đó (đã đo: xoá `setSelection` ca này vẫn xanh) — xem ca kế bên, ô CÓ
    // CHỮ, mới là ca thật sự kiểm dòng đó.
    const editor = dungEditor()
    const state = caretVaoO(editor, 2, 1)
    const o = readTables(state.doc)[0].cells.find((c) => c.row === 2 && c.col === 1)!
    const tr = apDungLuaChon(state, o.to, 'Xong')!
    expect(tr.selection.from).toBe(o.from + 'Xong'.length)
    expect(tr.selection.empty).toBe(true)
  })

  it('đặt con trỏ ngay sau giá trị vừa chọn, để gõ tiếp được — ô ĐÃ CÓ CHỮ', () => {
    // Ô (1, 1) có sẵn 'Trễ hạn' nên `oldSize > 0`: `StepMap.map` rơi vào nhánh
    // `pos == start ? -1 : …`, TRẢ VỀ `-1` BẤT KỂ `assoc` — nghĩa là selection tự
    // động (không có dòng `setSelection`) sẽ tụt về ĐẦU ô thay vì đứng sau
    // 'Xong'. Đây mới là ca kiểm dòng `tr.setSelection(...)` là thật, không
    // phải mã chết — và cũng là kịch bản THƯỜNG GẶP NHẤT: đổi một giá trị đã có
    // sẵn trong ô.
    const editor = dungEditor()
    const state = caretVaoO(editor, 1, 1)
    const o = readTables(state.doc)[0].cells.find((c) => c.row === 1 && c.col === 1)!
    const tr = apDungLuaChon(state, o.to, 'Xong')!
    expect(tr.selection.from).toBe(o.from + 'Xong'.length)
    expect(tr.selection.empty).toBe(true)
  })

  it('KHÔNG chỉ đổi ô khác: các ô còn lại giữ nguyên', () => {
    const editor = dungEditor()
    const state = caretVaoO(editor, 1, 1)
    const o = readTables(state.doc)[0].cells.find((c) => c.row === 1 && c.col === 1)!
    const sau = state.apply(apDungLuaChon(state, o.to, 'Xong')!)
    const bang = readTables(sau.doc)[0]
    expect(bang.grid[0]).toEqual(['Hạng mục', 'Trạng thái'])
    expect(bang.grid[1][0]).toBe('API')
  })

  it('vị trí không thuộc ô nào → null, không ném', () => {
    const editor = dungEditor()
    const state = caretNgoaiBang(editor)
    expect(apDungLuaChon(state, undefined, 'Xong')).toBeNull()
    expect(apDungLuaChon(state, 0, 'Xong')).toBeNull()
    expect(apDungLuaChon(state, state.selection.from, 'Xong')).toBeNull()
  })

  it('giá trị RỖNG → null, không âm thầm xoá nội dung ô', () => {
    // `luaChonTheoCot` đã lọc mục rỗng nên đường UI không bao giờ gọi tới đây
    // với chuỗi rỗng — ca này khoá hợp đồng của hàm export cho người gọi TRỰC
    // TIẾP trong tương lai: `Transaction.insertText('', from, to)` tự rẽ sang
    // `deleteRange`, tức thiếu guard này thì ô đang có chữ sẽ bị xoá sạch.
    const editor = dungEditor()
    const state = caretVaoO(editor, 1, 1)
    const o = readTables(state.doc)[0].cells.find((c) => c.row === 1 && c.col === 1)!
    expect(apDungLuaChon(state, o.to, '')).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// Editor ĐÃ MOUNT — lấp đúng lỗ hồi quy từng dính với luật tô màu (xem
// Main.test.tsx "bảng THẬT đổi màu ô..."): mọi ca bên trên gọi `cotDecorations`
// trên state TRẦN nên không chứng minh được plugin thật nối được cú bấm vào ô
// với menu, cũng không chứng minh phím đi đúng đường `handleKeyDown`.
// ---------------------------------------------------------------------------

describe('mở danh sách bằng cú bấm vào ô — editor ĐÃ MOUNT', () => {
  /** Dựng + mount editor CÓ CotExtension, đặt cấu hình qua cầu nối module —
   *  đúng đường Editor.tsx đi trong production. Bên gọi PHẢI cleanup qua hàm
   *  trả về, kể cả khi assert ném. */
  function mountEditor() {
    setCauHinhCotContext(CAU_HINH)
    const editor = BlockNoteEditor.create({
      schema,
      extensions: [CotExtension()],
      initialContent: [
        {
          type: 'table',
          content: {
            type: 'tableContent',
            rows: [
              { cells: ['Hạng mục', 'Trạng thái'] },
              { cells: ['API', 'Trễ hạn'] },
            ],
          },
        },
        { type: 'paragraph', content: 'Ghi chú ngoài bảng' },
      ],
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    editor.mount(host)
    const view = editor._tiptapEditor.view
    // Tách `unmountEditor` khỏi `cleanup` (và chống gọi hai lần) để ca "unmount
    // dọn popover" đo được TRƯỚC lưới dọn — gộp chung thì lưới xoá popover ngay
    // trước assertion và ca đó xanh rỗng ruột.
    let daUnmount = false
    const unmountEditor = () => {
      if (daUnmount) return
      daUnmount = true
      editor.unmount()
    }
    const cleanup = () => {
      unmountEditor()
      host.remove()
      setCauHinhCotContext(null)
      // Lưới cuối cho chính test: popover mồ côi ở body sẽ lây sang test khác.
      document.body.querySelector('.cot-chon-popover')?.remove()
    }
    return { editor, view, host, unmountEditor, cleanup }
  }

  type View = ReturnType<typeof mountEditor>['view']

  function oTai(view: View, row: number, col: number) {
    const bang = readTables(view.state.doc)
    expect(bang).toHaveLength(1)
    const cell = bang[0].cells.find((c) => c.row === row && c.col === col)
    expect(cell, `ô (${row}, ${col})`).toBeDefined()
    return cell!
  }

  function caretVao(view: View, row: number, col: number): void {
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, oTai(view, row, col).from)),
    )
  }

  function goiHandleClick(view: View, pos: number, init: MouseEventInit = {}): boolean {
    const plugin = view.state.plugins.find((p) => p.spec.key === cotPluginKey)
    expect(plugin, 'plugin bn-cot phải nằm trong state').toBeDefined()
    const handler = plugin!.props.handleClick
    expect(handler, 'plugin phải khai handleClick').toBeTypeOf('function')
    const goi = handler as (v: View, p: number, e: MouseEvent) => boolean
    return goi.call(plugin, view, pos, new MouseEvent('click', { bubbles: true, ...init })) === true
  }

  /**
   * Gọi thẳng `handleClick` của plugin thay vì bắn chuột thật: ProseMirror suy
   * vị trí từ toạ độ chuột bằng `posAtCoords`, mà jsdom không tính layout nên
   * mọi cú `mousedown` tổng hợp đều rơi vào `pos` vô nghĩa. Đây vẫn là đúng
   * đường production đi — PM gọi chính prop này — chỉ bỏ khâu đo toạ độ.
   */
  function bamVaoO(view: View, row: number, col: number): boolean {
    const cell = oTai(view, row, col)
    // Cú bấm thật đặt luôn con trỏ vào ô; plugin đọc con trỏ khi neo popover.
    caretVao(view, row, col)
    return goiHandleClick(view, cell.from)
  }

  /**
   * Plugin `cot` có nuốt phím này không — hỏi THẲNG prop của nó.
   *
   * Không đo bằng `event.defaultPrevented` sau khi bắn vào `view.dom`: keymap
   * bảng của ProseMirror cũng `preventDefault` cho ↑/↓/Home/End/Enter, nên
   * `defaultPrevented` không phân biệt được "menu nuốt" với "ô xử lý xong" —
   * đúng thứ ta cần phân biệt ở đây.
   */
  function cotNuotPhim(view: View, key: string, init: KeyboardEventInit = {}): boolean {
    const plugin = view.state.plugins.find((p) => p.spec.key === cotPluginKey)!
    const goi = plugin.props.handleKeyDown as (v: View, e: KeyboardEvent) => boolean
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    return goi.call(plugin, view, event) === true
  }

  /** Phím đi ĐÚNG đường thật: ProseMirror nghe `keydown` trên `view.dom`. */
  function phim(view: View, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    view.dom.dispatchEvent(event)
    return event
  }

  function popover(): HTMLElement | null {
    return document.body.querySelector<HTMLElement>('.cot-chon-popover')
  }

  function chuO(view: View, row: number, col: number): string {
    const cell = oTai(view, row, col)
    return view.state.doc.textBetween(cell.from, cell.to)
  }

  it('bấm vào ô thuộc cột có lựa chọn → popover mở ở body với đúng danh sách', () => {
    const { view, cleanup } = mountEditor()
    try {
      expect(popover()).toBeNull()
      const chan = bamVaoO(view, 1, 1)
      expect(popover()).not.toBeNull()
      expect(
        Array.from(popover()!.querySelectorAll('.cot-chon-muc')).map((li) => li.textContent),
      ).toEqual(['Chưa làm', 'Đang làm', 'Xong'])
      // KHÔNG được chặn ProseMirror: chặn là cú bấm không đặt được con trỏ vào
      // ô, và người dùng mất luôn khả năng gõ tay ở chính ô vừa bấm.
      expect(chan).toBe(false)
    } finally {
      cleanup()
    }
  })

  /**
   * Đo trên trình duyệt: khi editor đang MẤT focus, cú bấm đầu
   * tiên vào ô không đặt được con trỏ vào ô (đo được `conTroTrongO === false`) —
   * ProseMirror dùng cú đó để lấy focus. Menu mở ra rồi bị chính nhánh "con trỏ
   * rời ô" đóng ngay, và người dùng phải bấm HAI lần mới thấy danh sách.
   */
  it('bấm khi con trỏ đang ở ngoài ô → plugin tự đặt con trỏ vào ô vừa bấm', () => {
    const { view, cleanup } = mountEditor()
    try {
      // Con trỏ ở đoạn văn cuối — cố ý KHÔNG đặt sẵn vào ô.
      view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
      const cell = oTai(view, 1, 1)
      goiHandleClick(view, cell.from)
      const sel = view.state.selection
      expect(sel.from, 'con trỏ phải nằm trong ô vừa bấm').toBeGreaterThanOrEqual(cell.from)
      expect(sel.from).toBeLessThanOrEqual(cell.to)
      expect(popover(), 'menu phải mở ngay ở cú bấm ĐẦU TIÊN').not.toBeNull()
    } finally {
      cleanup()
    }
  })

  it('đang bôi đen chữ TRONG ô → cú bấm không phá vùng bôi đen', () => {
    const { view, cleanup } = mountEditor()
    try {
      const cell = oTai(view, 1, 1)
      view.dispatch(
        view.state.tr.setSelection(TextSelection.create(view.state.doc, cell.from, cell.to)),
      )
      goiHandleClick(view, cell.from)
      const sel = view.state.selection
      expect(sel.from).toBe(cell.from)
      expect(sel.to).toBe(cell.to)
    } finally {
      cleanup()
    }
  })

  it('bấm vào ô của cột KHÔNG khai lựa chọn → không mở gì', () => {
    const { view, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 0)
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('bấm vào ô hàng tiêu đề → không mở gì', () => {
    const { view, cleanup } = mountEditor()
    try {
      bamVaoO(view, 0, 1)
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('bấm ra ngoài bảng → không mở gì', () => {
    const { view, cleanup } = mountEditor()
    try {
      goiHandleClick(view, TextSelection.atEnd(view.state.doc).from)
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('trang chỉ đọc → cú bấm không mở danh sách', () => {
    const { editor, view, cleanup } = mountEditor()
    try {
      editor.isEditable = false
      bamVaoO(view, 1, 1)
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('bấm một mục → ô đổi giá trị trong state LẪN DOM, menu đóng', () => {
    const { view, host, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 1)
      const muc = Array.from(popover()!.querySelectorAll<HTMLElement>('.cot-chon-muc')).find(
        (li) => li.textContent === 'Xong',
      )
      expect(muc).toBeDefined()
      muc!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      expect(popover()).toBeNull()
      expect(chuO(view, 1, 1)).toBe('Xong')
      expect(host.textContent).toContain('Xong')
    } finally {
      cleanup()
    }
  })

  it('mũi tên + Enter chọn được mà không cần chuột — sau khi mở bằng Alt+↓', () => {
    const { view, cleanup } = mountEditor()
    try {
      // PHẢI mở bằng bàn phím: menu mở bằng chuột cố ý KHÔNG giành phím của ô,
      // nếu không thì Enter xoá mất chữ người dùng vừa gõ tay (xem cụm cuối file).
      caretVao(view, 1, 1)
      phim(view, 'ArrowDown', { altKey: true })
      // Giá trị ô ('Trễ hạn') ngoài danh sách → mục hoạt động là mục đầu.
      const xuong = phim(view, 'ArrowDown')
      expect(xuong.defaultPrevented, 'menu phải nuốt ArrowDown').toBe(true)
      phim(view, 'Enter')
      expect(chuO(view, 1, 1)).toBe('Đang làm')
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('Escape đóng menu và KHÔNG làm mất chỗ đang gõ', () => {
    const { view, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 1)
      const truoc = document.activeElement
      phim(view, 'Escape')
      expect(popover()).toBeNull()
      expect(document.activeElement).toBe(truoc)
      expect(chuO(view, 1, 1)).toBe('Trễ hạn')
    } finally {
      cleanup()
    }
  })

  it('phím thường KHÔNG bị nuốt và menu vẫn mở — dropdown là lối tắt, không phải ràng buộc', () => {
    const { view, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 1)
      const event = phim(view, 'x')
      expect(event.defaultPrevented).toBe(false)
      expect(popover()).not.toBeNull()
    } finally {
      cleanup()
    }
  })

  it('Alt+ArrowDown mở danh sách bằng bàn phím — không còn nút thì đây là đường duy nhất', () => {
    const { view, cleanup } = mountEditor()
    try {
      caretVao(view, 1, 1)
      expect(popover()).toBeNull()
      phim(view, 'ArrowDown', { altKey: true })
      expect(popover()).not.toBeNull()
    } finally {
      cleanup()
    }
  })

  it('con trỏ rời ô → menu tự đóng, không để hộp lơ lửng', () => {
    const { view, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 1)
      expect(popover()).not.toBeNull()
      view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('unmount khi menu ĐANG MỞ → popover được dọn, không phần tử mồ côi ở body', () => {
    const { view, unmountEditor, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 1)
      expect(popover()).not.toBeNull()
      // Đo NGAY sau unmount, TRƯỚC lưới dọn của `cleanup` — đây mới là thứ
      // chứng minh chuỗi destroy chạy, không phải lưới của test.
      unmountEditor()
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  // ---------------------------------------------------------------------
  // Ba lỗi dưới đây đo được trên editor thật. Chúng chỉ
  // tồn tại vì không có nút: menu bung ra ở MỌI cú bấm vào ô, nên nó phải
  // chung sống với người dùng đang gõ tay chứ không còn là thứ họ chủ động mở.
  // ---------------------------------------------------------------------

  /** Gõ chữ vào ô tại đúng chỗ con trỏ đang đứng — như người dùng gõ thật. */
  function go(view: View, chu: string): void {
    const sel = view.state.selection
    view.dispatch(view.state.tr.insertText(chu, sel.from, sel.to))
  }

  it('gõ giá trị ngoài danh sách rồi Enter → chữ vừa gõ SỐNG SÓT', () => {
    const { view, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 1)
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, oTai(view, 1, 1).to)))
      go(view, ' gấp')
      expect(chuO(view, 1, 1)).toBe('Trễ hạn gấp')
      expect(cotNuotPhim(view, 'Enter'), 'Enter phải chảy vào ô, không bị menu nuốt').toBe(false)
      phim(view, 'Enter')
      expect(chuO(view, 1, 1), 'Enter đã ghi đè chữ người dùng vừa gõ').toBe('Trễ hạn gấp')
    } finally {
      cleanup()
    }
  })

  it('sau cú bấm chuột, Home/End/↑/↓ vẫn là phím của Ô', () => {
    const { view, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 1)
      for (const key of ['Home', 'End', 'ArrowUp', 'ArrowDown']) {
        expect(cotNuotPhim(view, key), `${key} bị menu nuốt`).toBe(false)
      }
    } finally {
      cleanup()
    }
  })

  it('chuột PHẢI không mở danh sách — menu ngữ cảnh của trình duyệt là của người dùng', () => {
    const { view, cleanup } = mountEditor()
    try {
      caretVao(view, 1, 1)
      goiHandleClick(view, oTai(view, 1, 1).from, { button: 2 })
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('↓ TRẦN không mở danh sách — nó là phím di chuyển con trỏ', () => {
    const { view, cleanup } = mountEditor()
    try {
      caretVao(view, 1, 1)
      phim(view, 'ArrowDown')
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  it('Alt+↓ ở trang chỉ đọc cũng không mở', () => {
    const { editor, view, cleanup } = mountEditor()
    try {
      caretVao(view, 1, 1)
      editor.isEditable = false
      phim(view, 'ArrowDown', { altKey: true })
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

  /**
   * ARIA của combobox phải nằm trên phần tử ĐANG GIỮ FOCUS — ở đây là chính
   * vùng contenteditable của ProseMirror. Menu cố ý không nhận focus, nên đặt
   * `aria-activedescendant` trên `<ul>` ở `body` như bản đầu là vô hiệu với
   * trình đọc màn hình.
   */
  it('mở menu thì view.dom mang aria-expanded và trỏ tới danh sách; đóng thì dọn sạch', () => {
    const { view, cleanup } = mountEditor()
    try {
      bamVaoO(view, 1, 1)
      const dom = view.dom as HTMLElement
      expect(dom.getAttribute('aria-expanded')).toBe('true')
      expect(dom.getAttribute('aria-controls')).toBe(popover()!.querySelector('.cot-chon-list')!.id)
      phim(view, 'Escape')
      expect(dom.hasAttribute('aria-expanded')).toBe(false)
      expect(dom.hasAttribute('aria-activedescendant')).toBe(false)
    } finally {
      cleanup()
    }
  })

  /**
   * Ô có xuống dòng mềm: `readTables` từng tính `to` theo `textContent.length`,
   * mà `hardBreak` chiếm một vị trí nhưng không góp ký tự nào — nên phép thay
   * `[from, to)` chừa lại đúng ký tự cuối và nó dính vào giá trị vừa chọn
   * ("Xong" + "n" = "Xongn"). Đo được trước khi vá.
   */
  it('ô có xuống dòng mềm: chọn một mục KHÔNG để lại đuôi rác', () => {
    const { view, cleanup } = mountEditor()
    try {
      const o = oTai(view, 1, 1)
      const tr = view.state.tr
      tr.insert(o.to, view.state.schema.nodes.hardBreak.create())
      tr.insertText('mai', o.to + 1)
      view.dispatch(tr)
      expect(chuO(view, 1, 1)).toBe('Trễ hạnmai')

      bamVaoO(view, 1, 1)
      const muc = Array.from(popover()!.querySelectorAll<HTMLElement>('.cot-chon-muc')).find(
        (li) => li.textContent === 'Xong',
      )!
      muc.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      expect(chuO(view, 1, 1)).toBe('Xong')
    } finally {
      cleanup()
    }
  })

  it('bấm vào CUỐI chữ trong ô → con trỏ ở đúng chỗ bấm, không bị kéo về đầu ô', () => {
    const { view, cleanup } = mountEditor()
    try {
      const cell = oTai(view, 1, 1)
      view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
      goiHandleClick(view, cell.to)
      expect(view.state.selection.from).toBe(cell.to)
      expect(popover(), 'bấm ở cuối chữ vẫn phải mở được danh sách').not.toBeNull()
    } finally {
      cleanup()
    }
  })


  /**
   * Đo trên production: bấm vào VÙNG TRỐNG trong ô thì
   * danh sách không bung.
   *
   * Hàng bảng cao theo ô dài nhất của hàng, nên một ô chữ ngắn có phần lớn diện
   * tích là khoảng trống — và bấm vào giữa ô là phản xạ tự nhiên. Đo trên ô
   * `[from=359, to=367]`: `posAtCoords` tại dòng có chữ trả 359–361 (mở được),
   * còn tại giữa ô / dòng dưới / khoảng trống bên phải trả 368 — vẫn nằm TRONG
   * node ô (`nodeFrom=357, nodeTo=369`) nhưng ngoài biên NỘI DUNG, nên
   * `timOCoLuaChon` trượt và menu im lặng không mở.
   *
   * Mọi ca sẵn có đều bấm `cell.from` hoặc `cell.to` — đều nằm trong biên nội
   * dung — nên không ca nào chạm tới lỗi này.
   */
  it('bấm vào vùng TRỐNG trong ô (ngoài biên chữ) vẫn mở được danh sách', () => {
    const { view, cleanup } = mountEditor()
    try {
      const cell = oTai(view, 1, 1)
      // Chốt rằng vị trí sắp bấm THẬT SỰ ngoài biên chữ mà vẫn trong node ô —
      // thiếu vế này thì ca test xanh vì lý do khác và không khoá được gì.
      const trong = cell.to + 1
      expect(trong).toBeGreaterThan(cell.to)
      expect(trong).toBeLessThan(cell.nodeTo)

      view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
      goiHandleClick(view, trong)
      expect(popover(), 'bấm vào khoảng trống của ô phải mở danh sách').not.toBeNull()
      // Con trỏ bị kẹp về cuối nội dung — không có chỗ nào xa hơn để đặt.
      expect(view.state.selection.from).toBe(cell.to)
    } finally {
      cleanup()
    }
  })

  /**
   * Hai ô kề nhau CHẠM biên: `nodeTo` của ô này bằng `nodeFrom` của ô sau (đo
   * trên production: cả hai bằng 369). Vì vậy khoảng nhận diện ô phải NỬA MỞ
   * `[nodeFrom, nodeTo)`; dùng `<=` là một `pos` khớp hai ô và ô nào thắng chỉ
   * còn tuỳ thứ tự duyệt.
   */
  it('vị trí biên giữa hai ô thuộc về ô SAU, không phải ô trước', () => {
    const { view, cleanup } = mountEditor()
    try {
      const oCot0 = oTai(view, 1, 0)
      const oCot1 = oTai(view, 1, 1)
      expect(oCot0.nodeTo, 'hai ô kề nhau phải chạm biên').toBe(oCot1.nodeFrom)

      // Biên đó thuộc ô cột 1 (CÓ lựa chọn) → mở.
      view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
      goiHandleClick(view, oCot1.nodeFrom)
      expect(popover(), 'biên phải thuộc ô sau — ô cột 1 có lựa chọn').not.toBeNull()
    } finally {
      cleanup()
    }
  })

  it('bấm vào khoảng trống của ô thuộc cột KHÔNG khai lựa chọn vẫn không mở', () => {
    const { view, cleanup } = mountEditor()
    try {
      const cell = oTai(view, 1, 0)
      goiHandleClick(view, cell.to + 1)
      expect(popover()).toBeNull()
    } finally {
      cleanup()
    }
  })

})
