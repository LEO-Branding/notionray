import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { cellKey } from './formula/cellRef'
import { computeGrid } from './formula/computeGrid'
import { readTables, type CellPos, type TableSnapshot } from './formulaGrid'
import { getCauHinhCotContext, setTenCotHienTai } from './cot/cotContext'
import type { CauHinhCot } from './cot/cotModel'
import { chuanHoaDangUnicode } from './cot/tenCot'
import { tinhMauO } from './cot/tinhMauO'
import { luaChonTheoCot } from './cot/luaChonCot'
import { taoMenuChon, type MenuChon } from './cot/chonMenu'

/**
 * Lớp tô màu ô theo luật cấp trang.
 *
 * PLUGIN RIÊNG chứ không nhét vào `FormulaExtension`: file đó đã 431 dòng và
 * trộn hai khái niệm không liên quan (tính toán vs trình bày). Giá phải trả là
 * một lượt `readTables` nữa cho MỖI `view.update()` — cùng cấp chi phí với
 * lượt đang có ở `FormulaExtension`. Trong CHÍNH plugin này chỉ gọi
 * `readTables` ĐÚNG MỘT LẦN (xem `cotDecorations`) — gọi hai lần (một cho
 * `gomTenCot`, một cho vòng tô màu) từng là một hồi quy đã lọt: y hệt tài
 * liệu bị duyệt lại từ đầu (kể cả đọc `textContent` từng ô) mà không có gì
 * mới để tính.
 */
export const cotPluginKey = new PluginKey<number>('bn-cot')

/** Meta để ép ProseMirror vẽ lại khi luật đổi mà tài liệu thì không. */
export const COT_META_LAM_MOI = 'cot-lam-moi'

/**
 * Nhãn gắn vào `spec` decoration — CHỈ để `DecorationSet.find` lọc lại được,
 * KHÔNG BAO GIỜ render ra DOM (đúng quy ước đã ghi ở `formulaExtension.ts`,
 * xem `FormulaDecorationRole`). Đừng nhét `style`/màu thật vào đây — test cần
 * đọc style thì ép kiểu đọc `attrs` thật, không phải đổi production để lộ nó
 * qua `spec`.
 */
type CotDecorationRole = 'cot-cell' | 'cot-o-chon'

/**
 * Gom tên cột của MỌI bảng trong tài liệu, để ghi vào cầu nối `cotContext`.
 *
 * `trim()` + bỏ chuỗi rỗng + khử trùng lặp, GIỮ NGUYÊN chữ hoa/thường như
 * người dùng gõ — danh sách này hiện ra cho người dùng đọc trong panel cấu
 * hình luật, không dùng để so khớp (so khớp đã chuẩn hoá riêng ở
 * `tinhMauO`).
 *
 * Nhận `TableSnapshot[]` đã đọc sẵn, KHÔNG tự gọi `readTables` — bên gọi
 * (`cotDecorations`) đọc đúng một lần rồi dùng chung cho cả việc gom tên cột
 * lẫn tô màu.
 */
function gomTenCot(tables: TableSnapshot[]): string[] {
  const ten: string[] = []
  const daThay = new Set<string>()

  for (const table of tables) {
    const hangDau = table.grid[0]
    if (hangDau === undefined) continue
    for (const raw of hangDau) {
      // `chuanHoaDangUnicode` — DÙNG CHUNG với `chuanHoaTenCot` (xem docblock
      // của nó ở `tenCot.ts`), KHÔNG tự viết `trim().normalize('NFC')` riêng ở
      // đây: một bản chuẩn hoá song song là cơ chế trôi lệch. KHÔNG hạ chữ thường: danh sách này hiện ra
      // cho người dùng đọc trong panel nên phải giữ đúng chữ họ gõ.
      const t = chuanHoaDangUnicode(raw)
      if (t === '' || daThay.has(t)) continue
      daThay.add(t)
      ten.push(t)
    }
  }

  return ten
}

/**
 * Tìm ô chứa một vị trí.
 *
 * Đọc lại vị trí LÚC ÁP giá trị, không dùng vị trí ghi nhớ từ lúc mở menu: menu
 * sống qua nhiều lượt gõ và người dùng gõ thêm vào ô trong lúc nó đang mở là
 * chuyện bình thường — mọi vị trí phía sau đã dời đi từ lâu.
 */
function timOTaiVi(state: EditorState, pos: number): CellPos | null {
  for (const table of readTables(state.doc)) {
    for (const cell of table.cells) {
      if (pos >= cell.from && pos <= cell.to) return cell
    }
  }
  return null
}

/**
 * Transaction thay nội dung một ô bằng giá trị đã chọn.
 *
 * MỘT transaction, MỘT step. Hai transaction đòi hai lần Ctrl+Z và
 * người dùng sẽ thấy như hoàn tác bị hỏng.
 *
 * Tách khỏi widget (nhận `state` + `pos` thay vì đọc từ view) để test được bằng
 * một `EditorState` dựng tay, không phải mount view trong jsdom — cùng nếp
 * `formulaDecorations`.
 */
export function apDungLuaChon(
  state: EditorState,
  pos: number | undefined,
  giaTri: string,
): Transaction | null {
  if (pos === undefined) return null
  const o = timOTaiVi(state, pos)
  if (o === null) return null
  // `luaChonTheoCot` đã lọc mục rỗng nên đường UI không bao giờ gọi tới đây với
  // chuỗi rỗng — nhưng hàm này EXPORT công khai, và `Transaction.insertText`
  // rẽ nhánh `!text` thành `deleteRange`, tức truyền `''` sẽ ÂM THẦM XOÁ SẠCH
  // nội dung ô thay vì không làm gì. Với một hàm mà hợp đồng là "trả `null` khi
  // không làm được", im lặng xoá dữ liệu không phải hành vi mong đợi của người
  // gọi trực tiếp trong tương lai — chặn tường minh, không chờ tới lúc đó.
  if (giaTri === '') return null
  const tr = state.tr.insertText(giaTri, o.from, o.to)
  // Con trỏ về ngay sau giá trị vừa chọn: dropdown là LỐI TẮT, không phải ràng
  // buộc — người dùng phải gõ thêm được ngay tại chỗ mà không cần bấm lại.
  return tr.setSelection(TextSelection.create(tr.doc, o.from + giaTri.length))
}

/** Ô nằm tại một vị trí VÀ thuộc cột đã khai danh sách lựa chọn. */
interface OCoLuaChon {
  cell: CellPos
  luaChon: string[]
}

/**
 * Ô chứa `pos` nếu ô đó mở được danh sách: thuộc cột có khai lựa chọn và không
 * phải hàng tiêu đề (hàng 0 không bao giờ đụng tới).
 */
function timOCoLuaChon(state: EditorState, pos: number, cauHinh: CauHinhCot): OCoLuaChon | null {
  for (const table of readTables(state.doc)) {
    const theoCot = luaChonTheoCot(table.grid, cauHinh)
    if (theoCot.size === 0) continue
    for (const cell of table.cells) {
      // Nhận diện theo biên NODE, không theo biên NỘI DUNG: hàng bảng cao theo ô
      // dài nhất của hàng, nên một ô chữ ngắn có phần lớn diện tích là khoảng
      // trống — và `posAtCoords` ở khoảng trống đó trả vị trí NGAY SAU nội dung
      // (đo trên production: ô `[359, 367]` cho `pos = 368`), vẫn nằm trong node
      // ô nhưng ngoài `[from, to]`. Lọc theo nội dung là bấm vào giữa ô thì
      // danh sách im lặng không bung — kiểm tay bắt được, không test nào chạm.
      //
      // NỬA MỞ `[nodeFrom, nodeTo)` là bắt buộc: hai ô kề nhau chạm biên
      // (`nodeTo` ô này = `nodeFrom` ô sau), dùng `<=` là một `pos` khớp hai ô
      // và ô nào thắng chỉ còn tuỳ thứ tự duyệt.
      if (cell.row === 0 || pos < cell.nodeFrom || pos >= cell.nodeTo) continue
      const luaChon = theoCot.get(cell.col)
      return luaChon === undefined ? null : { cell, luaChon }
    }
  }
  return null
}

/**
 * Định danh ô đang mở menu.
 *
 * Mang CẢ danh sách lựa chọn, không riêng toạ độ: sửa danh sách trong panel
 * giữa lúc menu đang mở phải là một menu KHÁC, không được tái dùng cái đang
 * hiện (nó giữ `luaChon` cũ trong closure và sẽ áp giá trị của danh sách cũ).
 * Cùng lý do khoá widget của bản trước dùng `JSON.stringify` chứ không `join`.
 */
function khoaO(o: OCoLuaChon): string {
  return `${o.cell.row}:${o.cell.col}:${JSON.stringify(o.luaChon)}`
}

/** Rect của phần tử ô trong DOM — điểm neo cho popover. */
function rectCuaO(view: EditorView, cell: CellPos): DOMRect | null {
  const dom = view.nodeDOM(cell.nodeFrom) ?? view.domAtPos(cell.from).node
  const el = dom instanceof Element ? dom : (dom?.parentElement ?? null)
  const o = el?.closest('td, th') ?? el
  return o?.getBoundingClientRect() ?? null
}

/**
 * Đánh dấu MỌI ô thân bảng thuộc cột có lựa chọn.
 *
 * Không phụ thuộc chỗ con trỏ đang đứng — khác hẳn bản đầu, vốn chỉ vẽ một nút
 * ở đúng ô đang có con trỏ. Bấm vào ô nào cũng mở được danh sách, nên dấu hiệu
 * "ô này có danh sách" phải nằm sẵn ở mọi ô của cột.
 *
 * KHÔNG vẽ thêm gì vào trong ô (không nút, không mũi tên): đo bằng tay thấy bất kỳ thứ gì đặt ở mép phải ô cũng che ký tự cuối dòng khi cột hẹp,
 * và người dùng gặp đúng lúc đang gõ. `aria-haspopup` là để trình đọc màn hình
 * biết ô có danh sách mà không tốn một pixel nào của vùng chữ.
 */
function decorationChonO(table: TableSnapshot, cauHinh: CauHinhCot): Decoration[] {
  const theoCot = luaChonTheoCot(table.grid, cauHinh)
  if (theoCot.size === 0) return []

  const ra: Decoration[] = []
  for (const cell of table.cells) {
    // Hàng 0 là hàng tiêu đề, không bao giờ đụng.
    if (cell.row === 0 || !theoCot.has(cell.col)) continue
    ra.push(
      // Gắn trên CHÍNH node ô chứ không đoán tên class nội bộ của BlockNote —
      // `.bn-table-cell` KHÔNG tồn tại trong DOM và một lớp nhãn từng neo lệch
      // ra ngoài bảng vì tin vào nó.
      Decoration.node(
        cell.nodeFrom,
        cell.nodeTo,
        { class: 'cot-o-chon', 'aria-haspopup': 'listbox' },
        { role: 'cot-o-chon' satisfies CotDecorationRole },
      ),
    )
  }
  return ra
}

export function cotDecorations(
  state: EditorState,
  cauHinh: CauHinhCot,
  editable = true,
): DecorationSet {
  const tables = readTables(state.doc)

  // PHẢI ghi TRƯỚC guard thoát sớm bên dưới: trang chưa có luật nào (đúng lúc
  // người dùng mở panel để thêm luật ĐẦU TIÊN) vẫn cần biết trang có cột nào.
  // Ghi SAU guard thì trang chưa có luật sẽ không bao giờ báo được tên cột.
  setTenCotHienTai(gomTenCot(tables))

  // Guard thoát sớm cũ CHỈ còn áp cho lớp màu: trang có thể khai lựa chọn mà
  // không khai luật màu nào, và ngược lại.
  if (cauHinh.luat.length === 0 && cauHinh.luaChon.length === 0) return DecorationSet.empty

  const decorations: Decoration[] = []

  for (const table of tables) {
    // Dropdown CHỈ ở chế độ soạn: khách chỉ đọc, một danh sách không
    // bấm được là gây hiểu nhầm. Màu thì VẪN tô ở cả hai chế độ.
    if (editable) decorations.push(...decorationChonO(table, cauHinh))

    if (cauHinh.luat.length === 0) continue
    // `computeGrid` gọi lại ở đây thay vì đọc ké state của plugin công thức —
    // giữ hai plugin độc lập; bảng cỡ tài liệu thì chi phí không đáng kể.
    const mau = tinhMauO(table.grid, computeGrid(table.grid), cauHinh)
    if (mau.size === 0) continue

    for (const cell of table.cells) {
      const m = mau.get(cellKey({ row: cell.row, col: cell.col }))
      if (m === undefined) continue
      const style = m.nen === null ? `color: ${m.chu}` : `background-color: ${m.nen}; color: ${m.chu}`
      decorations.push(
        // Gắn TRÊN CHÍNH node ô (`nodeFrom`/`nodeTo`), không phải trên nội dung:
        // tô nền cả ô mới ra hình bảng, tô inline chỉ tô sau chữ.
        Decoration.node(
          cell.nodeFrom,
          cell.nodeTo,
          { class: 'cot-cell', style },
          { role: 'cot-cell' satisfies CotDecorationRole },
        ),
      )
    }
  }

  return DecorationSet.create(state.doc, decorations)
}

export const CotExtension = createExtension(({ editor }) => {
  /**
   * Menu đang mở của CHÍNH editor này, kèm khoá ô đã mở nó.
   *
   * Một biến closure chứ không phải plugin state: mở/đóng menu là chuyện của
   * DOM ngoài tài liệu, đưa vào state thì mỗi lượt mở phải dispatch một
   * transaction chỉ để đổi một cờ — thêm một nhịp vẽ lại ngay giữa cú bấm đang
   * mở menu. `createExtension` chạy một lần cho mỗi editor nên biến này không
   * bị hai editor dùng chung.
   */
  let dangMo: { menu: MenuChon; khoa: string } | null = null

  function dongMenu(): void {
    dangMo?.menu.destroy()
    dangMo = null
  }

  /** Ô đang chứa con trỏ, nếu ô đó có danh sách lựa chọn. */
  function oTheoConTro(view: EditorView): OCoLuaChon | null {
    return timOCoLuaChon(view.state, view.state.selection.from, getCauHinhCotContext())
  }

  /**
   * `dieuHuong` = mở bằng BÀN PHÍM (Alt+↓). Chỉ khi đó menu mới giành
   * ↑/↓/Home/End/Enter của ô; mở bằng chuột thì nó là bảng gợi ý bấm-để-chọn.
   * Lý do đầy đủ ở docblock `chonMenu.ts`.
   */
  function moMenu(view: EditorView, o: OCoLuaChon, dieuHuong = false): void {
    const khoa = khoaO(o)
    // Ô khác (hoặc cùng ô nhưng danh sách vừa đổi) → menu khác hẳn.
    if (dangMo !== null && dangMo.khoa !== khoa) dongMenu()

    if (dangMo === null) {
      // `posMo` là lưới an toàn cho việc neo: ProseMirror gọi `handleClick` ở
      // nhịp `mouseup`, và không có gì bảo đảm selection đã kịp nhảy vào ô
      // trước đó. Neo chỉ theo con trỏ thì menu mở ra rồi tự đóng ngay trong
      // cùng nhịp; neo chỉ theo `posMo` thì nó không biết con trỏ đã đi đâu.
      // Dùng con trỏ trước, `posMo` sau.
      const posMo = o.cell.from
      const menu = taoMenuChon({
        luaChon: o.luaChon,
        giaTriHienTai: () => {
          const hienTai = oTheoConTro(view)
          return hienTai === null
            ? ''
            : view.state.doc.textBetween(hienTai.cell.from, hienTai.cell.to)
        },
        onChon: (giaTri) => {
          // Đọc vị trí LÚC CHỌN, không dùng `posMo`: người dùng gõ thêm vào ô
          // giữa lúc menu mở là chuyện bình thường và nó dời mọi vị trí phía sau.
          const tr = apDungLuaChon(view.state, view.state.selection.from, giaTri)
          // `null` bị bỏ qua IM LẶNG có chủ đích: menu đã lọc mục rỗng và chỉ
          // mở khi con trỏ ở trong ô, nên nhánh này chỉ chạm được khi một
          // transaction khác (collab) xoá đúng ô này giữa cú bấm. Ca đó tự phục
          // hồi — mở lại là chọn được — còn toast cho một cú bấm không đổi gì
          // thì ồn hơn chính sự cố.
          if (tr !== null) view.dispatch(tr)
          // Trả focus về editor phòng khi một cú bấm khác đã kéo nó đi: menu
          // này cố ý KHÔNG nhận focus, nên bình thường focus vẫn ở nguyên đây.
          view.focus()
        },
        neo: () => {
          const theoConTro = oTheoConTro(view)
          const o2 =
            theoConTro !== null && khoaO(theoConTro) === khoa
              ? theoConTro
              : timOCoLuaChon(view.state, posMo, getCauHinhCotContext())
          return o2 === null || khoaO(o2) !== khoa ? null : rectCuaO(view, o2.cell)
        },
        // Phần tử đang giữ focus, nơi đặt ARIA của combobox: menu cố ý không
        // nhận focus nên `aria-activedescendant` phải nằm ở đây mới có tác dụng.
        phanTuAria: view.dom as HTMLElement,
      })
      dangMo = { menu, khoa }
    }
    dangMo.menu.mo(dieuHuong)
    dongNeuDaDong()
  }

  /**
   * Bỏ tham chiếu tới một menu đã đóng.
   *
   * `mo()` có thể không mở được (ô vừa biến mất khỏi DOM), và `onPointerDownNgoai`
   * có thể tự đóng menu mà bên này không hay. Gộp về MỘT chỗ thay vì viết tay ở
   * mỗi nơi — thiếu một nơi là `dangMo` treo một menu chết cho tới lượt phím sau.
   */
  function dongNeuDaDong(): void {
    if (dangMo !== null && !dangMo.menu.dangMo()) dangMo = null
  }

  return {
    key: 'cot',
    prosemirrorPlugins: [
      new Plugin<number>({
        key: cotPluginKey,
        state: {
          // Bộ đếm chứ không phải cấu hình: `decorations` đọc thẳng context, state
          // chỉ tồn tại để một transaction "làm mới" ép ProseMirror tính lại.
          init: () => 0,
          apply: (transaction, dem) =>
            transaction.getMeta(COT_META_LAM_MOI) === true ? dem + 1 : dem,
        },
        view: (view) => ({
          update: () => {
            if (dangMo === null) return
            // Con trỏ rời ô (hoặc danh sách của cột vừa đổi) → đóng. Không có
            // nhánh này thì menu treo lại đúng kiểu cái nút đời đầu đã bị bỏ.
            const o = oTheoConTro(view)
            if (o === null || khoaO(o) !== dangMo.khoa) {
              dongMenu()
              return
            }
            // Ô vừa đổi nội dung hoặc vừa dời chỗ: vẽ lại đánh dấu mục và neo lại.
            dangMo.menu.capNhat()
          },
          destroy: dongMenu,
        }),
        props: {
          decorations(state) {
            return cotDecorations(state, getCauHinhCotContext(), editor.isEditable)
          },

          /**
           * Bấm vào ô có danh sách → bung danh sách. KHÔNG có nút trung gian:
           * nút cũ (18×18 ở mép phải ô) che ký tự cuối dòng ở cột hẹp và còn
           * treo lại sau khi con trỏ đã đi — cả hai đều do kiểm tay bắt được.
           *
           * LUÔN trả `false`: trả `true` là nuốt cú bấm, ProseMirror không đặt
           * con trỏ vào ô nữa và người dùng mất khả năng gõ tay ở chính ô vừa bấm.
           */
          handleClick(view, pos, event) {
            // Chỉ chuột TRÁI. `prosemirror-view` gọi `handleSingleClick` cho mọi
            // nút chuột, nên thiếu guard này thì bấm chuột phải vừa bung danh
            // sách dưới menu ngữ cảnh của trình duyệt vừa dời con trỏ đi.
            if (event.button !== 0) return false
            if (!view.editable) return false
            const o = timOCoLuaChon(view.state, pos, getCauHinhCotContext())
            if (o === null) {
              dongMenu()
              return false
            }
            // Cú bấm ĐẦU TIÊN sau khi editor mất focus không đặt được con trỏ
            // vào ô — ProseMirror dùng chính cú đó để lấy focus (đo trên trình
            // duyệt: `selection` vẫn ở chỗ cũ khi `handleClick` chạy). Không đặt
            // tay thì menu vừa mở đã bị nhánh "con trỏ rời ô" đóng lại và người
            // dùng phải bấm hai lần. Vùng bôi đen SẴN TRONG ô thì để nguyên:
            // bấm-rồi-kéo để chọn chữ là thao tác riêng, không phải mở danh sách.
            const dang = view.state.selection
            if (!(dang.from >= o.cell.from && dang.to <= o.cell.to)) {
              const vao = Math.min(Math.max(pos, o.cell.from), o.cell.to)
              view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, vao)))
            }
            moMenu(view, o)
            return false
          },

          handleKeyDown(view, event) {
            if (dangMo !== null) {
              const nuot = dangMo.menu.xuLyPhim(event)
              // Menu tự đóng ở Escape/Tab/chọn xong — bỏ tham chiếu ngay để
              // lượt phím sau không hỏi một menu đã chết.
              dongNeuDaDong()
              if (nuot) return true
            }
            // Alt+↓ là cách mở bằng bàn phím theo đúng khuôn combobox của ARIA.
            // Không còn nút thì đây là đường DUY NHẤT cho người không dùng chuột;
            // ↓ trần thì không được — nó là phím di chuyển con trỏ trong bảng.
            if (event.altKey && event.key === 'ArrowDown' && view.editable) {
              const o = oTheoConTro(view)
              if (o !== null) {
                moMenu(view, o, true)
                // Chỉ nuốt khi menu THẬT SỰ mở ra: nuốt một phím không làm gì
                // là người dùng bấm Alt+↓ rồi ngồi nhìn không có phản hồi nào.
                return dangMo !== null
              }
            }
            return false
          },
        },
      }),
    ],
  }
})
