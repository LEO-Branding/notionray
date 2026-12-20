import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey, type EditorState, type Transaction } from 'prosemirror-state'
import { Mapping } from 'prosemirror-transform'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { ySyncPluginKey } from 'y-prosemirror'
import { cellKey, shiftFormulaRows, type RowMap } from './formula/cellRef'
import { computeGrid, isFormula } from './formula/computeGrid'
import type { CellResult } from './formula/types'
import { thayCongThucBangKetQua } from './formulaCopy'
import { readTables, type CellPos } from './formulaGrid'

/**
 * State của plugin là một cờ DUY NHẤT: trình soạn thảo có đang được focus không.
 *
 * Phải giữ trong plugin state chứ không đọc `view.hasFocus()` ngay lúc dựng
 * decoration, vì `props.decorations(state)` chỉ nhận `EditorState` — không có
 * `view` để hỏi.
 */
export const formulaPluginKey = new PluginKey<boolean>('bn-formula')

/**
 * Nhãn gắn vào `spec` (tham số THỨ TƯ của `Decoration.inline`/`Decoration.node`,
 * tham số thứ ba — cùng `side` — của `Decoration.widget`) — KHÔNG phải `attrs`
 * (tham số dựng DOM). `spec` không bao giờ render ra DOM, nó chỉ tồn tại để
 * `DecorationSet.find(from, to, predicate)` lọc lại được đúng loại decoration,
 * đúng API mà `prosemirror-view` thiết kế cho việc này — dùng nó thay vì test
 * đọc thuộc tính nội bộ `type.attrs` không có trong kiểu công khai.
 */
type FormulaDecorationRole =
  | 'formula-source'
  | 'formula-result'
  | 'formula-col-label'
  | 'formula-row-label'
  | 'formula-cell'

function colLetters(col: number): string {
  return cellKey({ row: 0, col }).replace(/\d+$/, '')
}

function labelWidget(text: string, className: string): () => HTMLElement {
  return () => {
    const span = document.createElement('span')
    span.className = className
    span.textContent = text
    // ProseMirror không quản lý nội dung widget; đánh dấu để nó không coi các
    // thay đổi bên trong là mutation của tài liệu.
    span.setAttribute('contenteditable', 'false')
    return span
  }
}

function resultWidget(text: string, isError: boolean, title: string) {
  return () => {
    const span = document.createElement('span')
    span.className = isError ? 'formula-result formula-result-error' : 'formula-result'
    span.textContent = text
    span.setAttribute('contenteditable', 'false')
    if (title !== '') span.title = title
    return span
  }
}

/**
 * Không bảng nào không có công thức lại cần một Map kết quả riêng.
 *
 * `ReadonlyMap` chứ không phải `Map`: singleton này sống suốt vòng đời module,
 * nên MỌI bảng không công thức trong MỌI tài liệu đều đang dùng chung đúng một
 * object. Một lần `.set()` lỡ tay ở đây là rò kết quả từ bảng này sang bảng
 * khác — con số sai lặng lẽ, không lỗi, không cảnh báo. Kiểu readonly biến lỗi
 * đó thành lỗi biên dịch thay vì để nó ra tới bảng của người dùng.
 */
const EMPTY_RESULTS: ReadonlyMap<string, CellResult> = new Map()

/**
 * Dựng decoration cho mọi bảng trong tài liệu.
 *
 * Tách khỏi plugin (nhận `state` + `editable` thay vì đọc từ view) để test
 * được bằng một `EditorState` dựng tay, không phải mount view trong jsdom.
 */
export function formulaDecorations(
  state: EditorState,
  editable: boolean,
  editorHasFocus = true,
): DecorationSet {
  const decorations: Decoration[] = []
  const selectionFrom = state.selection.from
  const selectionTo = state.selection.to

  for (const table of readTables(state.doc)) {
    // Nhãn chỉ hiện khi con trỏ đang ở trong CHÍNH bảng này. Dùng thẳng
    // `nodeFrom`/`nodeTo` đã đo được của từng ô — không cộng/trừ hằng số nào
    // để đoán độ sâu lớp bọc (`tableCell > tableParagraph`), vì độ sâu đó chỉ
    // tình cờ cố định ở cấu trúc ô hiện tại.
    const selectionInsideTable = table.cells.some(
      (cell) => selectionFrom >= cell.nodeFrom && selectionTo <= cell.nodeTo,
    )
    const showLabels = editable && selectionInsideTable

    const hasFormula = table.grid.some((row) => row.some((cell) => isFormula(cell)))
    // Bảng thường không phải trả giá TÍNH TOÁN — nhưng vẫn được đánh nhãn khi
    // con trỏ ở trong nó. Bỏ cả nhãn thì thành vòng luẩn quẩn: người dùng cần
    // nhãn để biết ô nào là `A2` TRƯỚC khi viết được công thức đầu tiên.
    //
    // Nhánh này chỉ đứng vững nhờ `formula.css` đã nới lề cho MỌI
    // `.tableWrapper`, không riêng bảng có công thức: chỗ trống cho nhãn lúc
    // nào cũng sẵn nên nhãn bật lên không đẩy gì cả. Thu lề đó lại là bảng
    // nhích 17px/25px ngay lúc người dùng bấm vào.
    if (!hasFormula && !showLabels) continue

    const results = hasFormula ? computeGrid(table.grid) : EMPTY_RESULTS
    const columnCount = Math.max(...table.grid.map((row) => row.length), 0)

    // Mọi ô nhận một widget `position: absolute` bên trong nó (kết quả công
    // thức hay nhãn cột/hàng) cần chính nó là gốc toạ độ — nếu không, nhãn sẽ
    // neo vào tổ tiên `position: relative` gần nhất, có thể ở tận ngoài bảng.
    // Gom vào một Set rồi phát decoration MỘT LẦN cho mỗi ô, tránh lặp lại
    // cùng một `Decoration.node` khi một ô vừa có công thức vừa nằm ở hàng/cột
    // đầu (vừa cần neo cho kết quả, vừa cần neo cho nhãn).
    const anchoredCells = new Set<CellPos>()

    for (const cell of table.cells) {
      const key = cellKey({ row: cell.row, col: cell.col })
      const result = results.get(key)
      if (result === undefined) continue

      // Con trỏ (hay vùng bôi đen) phải nằm TRỌN trong ô mới coi là "đang sửa
      // ô này". Dùng chồng-lấn (`selectionFrom <= cell.to && selectionTo >=
      // cell.from`) sẽ sai khi bôi đen NGUYÊN BẢNG để copy: mọi ô công thức
      // đồng loạt bị coi là đang focus và phơi text nguồn ra hết.
      //
      // `editable &&` KHÔNG PHẢI thừa — đây là chỗ chặn một lỗ hổng riêng, xoá
      // đi là mở lại lỗ đó: `contenteditable="false"` (chế độ chỉ đọc, trang
      // công khai) chỉ chặn SỬA, không chặn trình duyệt đặt con trỏ vào nội
      // dung (đó chính là cách khách bôi đen để copy). Khách bấm vào ô công
      // thức vẫn cập nhật `state.selection` như bình thường, nên thiếu vế
      // `editable` thì `isFocused` vẫn hoá `true` và lộ nguyên văn công thức
      // cho khách xem trang công khai — phá tính chất bắt buộc là khách không
      // thấy nguyên văn. Ở chế độ chỉ đọc không hề có khái niệm "đang sửa ô",
      // nên không ô nào được phép rớt decoration vì lý do đó.
      //
      // `editorHasFocus &&` cũng KHÔNG thừa, và vì lý do khác hẳn: "đang sửa ô
      // này" đòi CẢ HAI — con trỏ trong ô VÀ trình soạn thảo đang được focus.
      // Click ra sidebar (hay ra ngoài trang) không dời con trỏ ProseMirror đi
      // đâu cả, nên thiếu vế này thì ô vẫn bị coi là đang sửa sau khi người
      // dùng đã rời đi hẳn, kết quả không bao giờ hiện lại và họ phải F5.
      const isFocused =
        editable && editorHasFocus && selectionFrom >= cell.from && selectionTo <= cell.to
      if (isFocused) continue

      decorations.push(
        Decoration.inline(
          cell.from,
          cell.to,
          { class: 'formula-source' },
          { role: 'formula-source' satisfies FormulaDecorationRole },
        ),
      )
      decorations.push(
        Decoration.widget(
          cell.to,
          result.kind === 'value'
            ? resultWidget(result.text, false, '')
            : resultWidget(result.code, true, result.message),
          { side: 1, role: 'formula-result' satisfies FormulaDecorationRole },
        ),
      )
      anchoredCells.add(cell)
    }

    if (showLabels) {
      for (const cell of table.cells) {
        if (cell.row === 0 && cell.col < columnCount) {
          decorations.push(
            Decoration.widget(cell.from, labelWidget(colLetters(cell.col), 'formula-col-label'), {
              side: -1,
              role: 'formula-col-label' satisfies FormulaDecorationRole,
            }),
          )
          anchoredCells.add(cell)
        }
        if (cell.col === 0) {
          decorations.push(
            Decoration.widget(cell.from, labelWidget(String(cell.row + 1), 'formula-row-label'), {
              side: -1,
              role: 'formula-row-label' satisfies FormulaDecorationRole,
            }),
          )
          anchoredCells.add(cell)
        }
      }
    }

    // Neo CSS cho các widget ở trên. KHÔNG dùng class `bn-table-cell` — class
    // đó không tồn tại trong DOM của BlockNote (chỉ có `bn-table-cell-handle`,
    // hoàn toàn khác thứ), nên rule `position: relative` nhắm vào nó sẽ
    // không bao giờ áp dụng và mọi nhãn neo lệch ra ngoài bảng. Gắn decoration TRÊN
    // CHÍNH node `<td>`/`<th>` thay vì đoán tên class nội bộ của thư viện.
    for (const cell of anchoredCells) {
      decorations.push(
        Decoration.node(
          cell.nodeFrom,
          cell.nodeTo,
          { class: 'formula-cell' },
          { role: 'formula-cell' satisfies FormulaDecorationRole },
        ),
      )
    }
  }

  return DecorationSet.create(state.doc, decorations)
}

/**
 * Dựng ánh xạ hàng cũ → hàng mới cho MỘT bảng, dùng `mapping` gộp của chính
 * các transaction vừa xảy ra.
 *
 * Dùng mapping chứ không đếm số hàng trước/sau: đếm chỉ cho biết CÓ thay đổi,
 * không cho biết thay đổi Ở ĐÂU — mà chèn hàng trên dải và chèn dưới dải cho
 * hai kết quả khác nhau.
 *
 * Trả `null` khi KHÔNG CẦN (hay không thể) dịch: bảng biến mất, bảng rỗng, hoặc
 * cấu trúc hàng giữ nguyên. Gộp cả ba vào một lối thoát vì bên gọi xử lý y hệt
 * nhau — bỏ qua bảng này.
 */
function buildRowMap(
  oldState: EditorState,
  tablePos: number,
  mapping: Mapping,
  newState: EditorState,
): RowMap | null {
  const tableNode = oldState.doc.nodeAt(tablePos)
  if (tableNode === null) return null

  const newRowPositions: (number | null)[] = []
  tableNode.forEach((_rowNode, rowOffset) => {
    const mapped = mapping.mapResult(tablePos + 1 + rowOffset)
    newRowPositions.push(mapped.deleted ? null : mapped.pos)
  })
  if (newRowPositions.length === 0) return null

  // Vị trí hàng trong bảng MỚI, theo thứ tự, để quy vị trí về chỉ số.
  const newTablePos = mapping.map(tablePos)
  const newTable = newState.doc.nodeAt(newTablePos)
  // Kiểm cả TÊN NODE: khi bảng bị xoá hẳn, vị trí cũ vẫn map ra một node nào đó
  // (đoạn văn kế bên chẳng hạn) và duyệt con của nó sẽ cho ra một bộ vị trí
  // hàng bịa đặt thay vì lộ ra là bảng đã mất.
  if (newTable === null || newTable.type.name !== 'table') return null

  const newRowIndexByPos = new Map<number, number>()
  newTable.forEach((_rowNode, rowOffset, rowIndex) => {
    newRowIndexByPos.set(newTablePos + 1 + rowOffset, rowIndex)
  })

  const newRowIndexes = newRowPositions.map((pos) =>
    pos === null ? null : (newRowIndexByPos.get(pos) ?? null),
  )

  // Mọi hàng cũ vẫn ở đúng chỉ số cũ → không có gì để dịch. Thoát sớm ở đây là
  // BẮT BUỘC chứ không phải tối ưu: `appendTransaction` chạy trên MỌI thay đổi
  // tài liệu (gõ một chữ ở đoạn văn cách đó ba trang cũng vào tới đây), còn
  // đường viết lại bên dưới KHÔNG phải phép đồng nhất — nó viết hoa lại địa chỉ
  // người dùng gõ thường (`=a1*2` → `=A1*2`). Không chặn thì mỗi phím gõ là một
  // lần âm thầm sửa text người dùng.
  if (newRowIndexes.every((rowIndex, oldRow) => rowIndex === oldRow)) return null

  // Hàng cuối CÒN SỐNG, dùng để suy tiếp cho các hàng nằm NGOÀI bảng cũ.
  let lastOldRow = -1
  let lastNewRow = -1
  for (let row = newRowIndexes.length - 1; row >= 0; row -= 1) {
    const rowIndex = newRowIndexes[row]
    if (rowIndex !== null) {
      lastOldRow = row
      lastNewRow = rowIndex
      break
    }
  }

  return (oldRow: number) => {
    if (oldRow < newRowIndexes.length) return newRowIndexes[oldRow]
    // Địa chỉ trỏ quá cuối bảng (`=A9` trong bảng 2 hàng) chưa bao giờ tồn tại
    // nên cũng chưa bao giờ bị xoá — trả `null` ở đây là biến nó thành `#REF`,
    // tức phá text người dùng vì một hàng chèn ở tận trên. Suy tiếp theo cùng
    // độ dịch của hàng cuối còn sống, đúng cách bảng tính dịch địa chỉ ngoài
    // vùng dữ liệu.
    if (lastOldRow < 0) return null
    return lastNewRow + (oldRow - lastOldRow)
  }
}

/**
 * Sau khi bảng thêm/bớt hàng, viết lại địa chỉ trong các ô công thức — TRONG
 * CÙNG transaction, để một lần Ctrl+Z hoàn tác cả hai. Hai transaction riêng
 * đòi hai lần undo và người dùng sẽ thấy như hoàn tác bị hỏng.
 *
 * CHỈ DỊCH HÀNG. Thao tác CỘT cố ý nằm ngoài phạm vi đợt này và giới hạn đó
 * KHÔNG vô hại như "chưa làm": chèn một cột trước cột A giữ nguyên text
 * `=SUM(A1:A2)` trong khi chính công thức đã dời sang cột B, nên `A1:A2` giờ
 * trỏ vào cột trống vừa chèn và ra 0 — không `#REF`, không cảnh báo, chỉ một
 * con số sai. Đường dữ liệu vẫn an toàn (ánh xạ hàng thấy chỉ số hàng không
 * đổi nên trả `null`, không ghi gì), nhưng đừng đọc `buildRowMap` rồi tưởng
 * cột đã được xử lý.
 */
export function formulaAppendTransaction(
  transactions: readonly Transaction[],
  oldState: EditorState,
  newState: EditorState,
): Transaction | null {
  const docChanged = transactions.some((transaction) => transaction.docChanged)
  if (!docChanged) return null

  // RÀNG BUỘC BẮT BUỘC: thay đổi đến từ Yjs đã được máy gốc dịch địa chỉ rồi.
  // Dịch thêm lần nữa ở đây là dịch HAI LẦN — sai số âm thầm trên bảng thật.
  const fromYjs = transactions.some(
    (transaction) => transaction.getMeta(ySyncPluginKey)?.isChangeOrigin === true,
  )
  if (fromYjs) return null

  const oldTables = readTables(oldState.doc)
  if (oldTables.length === 0) return null

  // Gộp mapping của TẤT CẢ transaction trong đợt, theo đúng thứ tự áp. Lấy mỗi
  // mapping của transaction cuối là sai khi một đợt có nhiều transaction (một
  // command dispatch nối tiếp, một plugin khác cũng append): vị trí đọc được
  // đều thuộc `oldState`, nên chúng phải đi qua CẢ chuỗi mới tới `newState`.
  const mapping = new Mapping()
  for (const transaction of transactions) mapping.appendMapping(transaction.mapping)

  const tr = newState.tr
  let changed = false

  // Đi NGƯỢC từ bảng CUỐI tài liệu lên. Mọi vị trí dùng để ghi đều tính từ
  // `mapping` (tức trong `newState`), nhưng mỗi `insertText` lại làm dịch các
  // vị trí SAU nó trong chính `tr`. Cùng với vòng lặp ô cũng đi ngược bên dưới,
  // toàn bộ thứ tự ghi giảm dần nên mọi vị trí chưa dùng đều nằm TRƯỚC chỗ vừa
  // ghi và vẫn còn đúng.
  //
  // Duyệt bảng XUÔI làm hỏng mọi bảng SAU bảng đầu tiên được sửa, lệch đúng
  // bằng chênh lệch độ dài text vừa ghi (`=A10+A12` ở bảng sau ra `=A10+A121`).
  // Guard so text bên dưới KHÔNG cứu được vì nó đọc `newState.doc` — bản bất
  // biến, không mang các step đã cộng vào `tr`.
  for (const table of [...oldTables].reverse()) {
    const hasFormula = table.grid.some((row) => row.some((cell) => isFormula(cell)))
    // Bảng thường không phải trả giá gì.
    if (!hasFormula) continue

    const rowMap = buildRowMap(oldState, table.pos, mapping, newState)
    if (rowMap === null) continue

    const formulaCells = table.cells.filter((cell) =>
      isFormula(table.grid[cell.row]?.[cell.col] ?? ''),
    )
    // Nửa còn lại của thứ tự ghi giảm dần (xem comment ở vòng lặp bảng):
    // `table.cells` xếp theo hàng rồi cột nên đảo lại là vị trí giảm dần.
    for (const cell of [...formulaCells].reverse()) {
      const source = table.grid[cell.row][cell.col]
      const shifted = shiftFormulaRows(source, rowMap)
      if (shifted === source) continue

      const from = mapping.mapResult(cell.from)
      const to = mapping.mapResult(cell.to)
      // Ô công thức bị xoá cùng hàng của nó → không còn chỗ nào để viết lại.
      if (from.deleted || to.deleted) continue
      // Chốt rằng chỗ sắp ghi đè đúng là công thức ta vừa đọc. Cùng một đợt
      // transaction có thể vừa chèn hàng vừa sửa text ô (dán một mảng chẳng
      // hạn); lúc đó `source` đã cũ và ghi đè bằng nó là nuốt mất thay đổi của
      // người dùng.
      if (newState.doc.textBetween(from.pos, to.pos) !== source) continue

      tr.insertText(shifted, from.pos, to.pos)
      changed = true
    }
  }

  return changed ? tr : null
}

/**
 * Ghi cờ focus vào plugin state.
 *
 * Nhận/mất focus KHÔNG làm đổi `EditorState`, nên ProseMirror không có lý do gì
 * để gọi lại `decorations` — phải tự đẩy một transaction thì kết quả mới được
 * vẽ lại. Transaction này không đụng `doc`: Yjs không có gì để đồng bộ đi máy
 * khác, `appendTransaction` của chính plugin này bỏ qua nó ngay ở chốt
 * `!docChanged`, và `addToHistory: false` giữ cho undo không mọc thêm bước
 * trống mà người dùng phải bấm hai lần mới lùi được một thao tác thật.
 *
 * Luôn trả `false` để không nuốt sự kiện DOM của bất kỳ ai khác.
 */
function ghiCoFocus(view: EditorView, coFocus: boolean): boolean {
  if ((formulaPluginKey.getState(view.state) ?? false) === coFocus) return false
  view.dispatch(view.state.tr.setMeta(formulaPluginKey, coFocus).setMeta('addToHistory', false))
  return false
}

export const FormulaExtension = createExtension(({ editor }) => ({
  key: 'formula',
  prosemirrorPlugins: [
    new Plugin<boolean>({
      key: formulaPluginKey,
      state: {
        // Khởi tạo `false`: một tài liệu vừa mở mà chưa ai bấm vào thì không ô
        // nào đang được sửa, nên mọi công thức phải hiện kết quả ngay.
        init: () => false,
        apply(transaction, coFocus) {
          const meta = transaction.getMeta(formulaPluginKey)
          return typeof meta === 'boolean' ? meta : coFocus
        },
      },
      appendTransaction(transactions, oldState, newState) {
        return formulaAppendTransaction(transactions, oldState, newState)
      },
      props: {
        decorations(state) {
          return formulaDecorations(
            state,
            editor.isEditable,
            formulaPluginKey.getState(state) ?? false,
          )
        },
        // Chỉ đổi ở chế độ chỉ đọc — xem docstring của `thayCongThucBangKetQua`.
        transformCopied(slice, view) {
          return editor.isEditable ? slice : thayCongThucBangKetQua(slice, view.state)
        },
        handleDOMEvents: {
          focus: (view) => ghiCoFocus(view, true),
          blur: (view) => ghiCoFocus(view, false),
        },
      },
    }),
  ],
}))
