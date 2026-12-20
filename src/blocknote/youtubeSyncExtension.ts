import { createExtension } from '@blocknote/core'
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { Node as PMNode, ResolvedPos } from 'prosemirror-model'
import { docKhoang } from './blocks/youtube/thoiGian'
import { layChiSoHangHopLe, layHang, timDuLieu, type BlockLike } from './blocks/youtube/timDuLieu'
import { docNguonYoutube } from './blocks/youtube/youtubeModel'
import { onDoanDangPhat, yeuCauSeek } from './blocks/youtube/youtubeBus'

/**
 * Cầu nối hai chiều giữa bảng phụ đề và trình phát YouTube.
 *
 * Plugin RIÊNG chứ không nhét vào block `youtube`: một block chỉ vẽ được phần
 * DOM của chính nó, còn bảng phụ đề là một block KHÁC nằm sau nó trên cùng
 * trang. Muốn tô một hàng của bảng đó thì phải đứng ở cấp tài liệu, tức một
 * ProseMirror plugin — cùng lý do và cùng khuôn với `cotExtension.ts`.
 *
 * Trao đổi với trình phát CHỈ qua `youtubeBus`: plugin không biết gì về vòng
 * đời của player, player không biết gì về ProseMirror.
 */
export interface TrangThaiDongBo {
  /** Chỉ số đoạn đang phát, đếm trên các hàng HỢP LỆ của bảng. */
  i: number | null
}

export const youtubeSyncPluginKey = new PluginKey<TrangThaiDongBo>('bn-youtube-sync')

/**
 * Meta mang chỉ số đoạn từ bus vào state của plugin.
 *
 * KHÔNG export: khác `COT_META_LAM_MOI` (Editor dispatch nó để ép vẽ lại),
 * meta này chỉ có đúng một nơi đặt là đăng ký bus ngay dưới đây. Export ra là
 * mời gọi một đường thứ hai đổi `i` mà không đi qua bus.
 */
const YT_META_DOAN = 'yt-doan'

/** Class gắn lên `<tr>` đang phát. Rule tương ứng nằm ở `blocks/youtube/youtube.css`. */
export const CLASS_DONG_DANG_PHAT = 'dong-dang-phat'

/** Bảng phụ đề của trang (nếu có), theo đúng cách `YoutubeBlockUI` định vị nó. */
function timBangPhuDe(blocks: readonly BlockLike[]): { bangId: string; rows: unknown[] } | null {
  // MỘT block `youtube` mỗi trang — lấy cái đầu tiên. Nhiều hơn một
  // thì trình phát cũng chỉ có một, nên tô theo cái đầu là lựa chọn ổn định.
  const yt = blocks.find((b) => b.type === 'youtube')
  if (yt === undefined) return null
  const source = yt.props?.source
  const nguon = typeof source === 'string' ? docNguonYoutube(source) : null
  if (nguon === null) return null

  const { bangId } = timDuLieu(blocks, yt.id, nguon.videoId)
  if (bangId === null) return null
  // `layHang` của CHÍNH `timDuLieu.ts`: `layChiSoHangHopLe` bên dưới đọc `rows`
  // theo đúng khuôn đó, nên đọc bằng một hàm khác là mở đường cho hai cách hiểu
  // "rows" cùng tồn tại — bản sao sẽ trả `[]` trong im lặng nếu shape đổi.
  return { bangId, rows: layHang(blocks.find((b) => b.id === bangId)?.content) }
}

/** Vị trí `[from, to)` của hàng thứ `soHang` trong bảng mang id `bangId`. */
function viTriHang(doc: PMNode, bangId: string, soHang: number): { from: number; to: number } | null {
  let ra: { from: number; to: number } | null = null

  doc.descendants((node, pos, parent) => {
    if (ra !== null) return false
    if (node.type.name !== 'table') return true
    // Id của block nằm trên `blockContainer` BỌC NGOÀI, không trên chính node
    // `table` (đo trên BlockNote 0.52: attrs của `table` chỉ có `textColor`).
    if (parent?.attrs.id !== bangId) return false
    node.forEach((row, offset, index) => {
      if (index !== soHang || row.type.name !== 'tableRow') return
      ra = { from: pos + 1 + offset, to: pos + 1 + offset + row.nodeSize }
    })
    // Bảng không lồng bảng.
    return false
  })

  return ra
}

/**
 * Decoration tô hàng ứng với đoạn `i`.
 *
 * Tách khỏi plugin (nhận `state` + `blocks` thay vì đọc từ view) để test được
 * mà không phụ thuộc thứ tự dispatch — cùng nếp `cotDecorations`/`formulaDecorations`.
 */
export function youtubeSyncDecorations(
  state: EditorState,
  i: number | null,
  blocks: readonly BlockLike[],
): DecorationSet {
  if (i === null) return DecorationSet.empty

  const bang = timBangPhuDe(blocks)
  if (bang === null) return DecorationSet.empty

  // `i` đếm trên hàng HỢP LỆ, không phải hàng bảng: bảng có thể xen hàng người
  // dùng gõ dở mà thời gian chưa đọc được, và `timDuLieu` đã bỏ qua chúng khi
  // dựng `doan`. Lấy thẳng `i + 1` là tô lệch ngay hàng hỏng đầu tiên.
  const soHang = layChiSoHangHopLe(bang.rows)[i]
  if (soHang === undefined) return DecorationSet.empty

  const viTri = viTriHang(state.doc, bang.bangId, soHang)
  if (viTri === null) return DecorationSet.empty

  // Gắn trên chính node `tableRow`: nền của cả hàng mới ra hình, decoration
  // inline chỉ tô sau chữ.
  return DecorationSet.create(state.doc, [
    Decoration.node(viTri.from, viTri.to, { class: CLASS_DONG_DANG_PHAT }),
  ])
}

/** Vị trí đã resolve có nằm trong một bảng nào đó không. */
function trongBang($pos: ResolvedPos): boolean {
  for (let d = $pos.depth; d > 0; d--) {
    if ($pos.node(d).type.name === 'table') return true
  }
  return false
}

/**
 * Mốc bắt đầu của hàng chứa `pos`, nếu `pos` nằm trong ô ĐẦU (cột thời gian)
 * của một hàng thuộc bảng phụ đề.
 *
 * Đọc chữ từ chính node ProseMirror chứ không qua `editor.document`: hàm này
 * chạy trong cú bấm, và `textContent` của node ô là nguồn gần nhất với thứ
 * người dùng vừa nhìn thấy.
 */
export function posSangSeekMs(doc: PMNode, bangId: string, pos: number): number | null {
  let ra: number | null = null

  doc.descendants((node, tablePos, parent) => {
    if (ra !== null) return false
    if (node.type.name !== 'table') return true
    if (parent?.attrs.id !== bangId) return false

    node.forEach((row, rowOffset) => {
      const o = row.firstChild
      if (o === null) return
      // +1 vào trong hàng: ô đầu mở ra ngay tại đó.
      const oFrom = tablePos + 1 + rowOffset + 1
      // NỬA MỞ `[from, to)`: hai ô kề nhau chạm biên, dùng `<=` thì một `pos`
      // khớp hai ô (bẫy đã đo ở `cotExtension.timOCoLuaChon`).
      if (pos < oFrom || pos >= oFrom + o.nodeSize) return
      // Hàng tiêu đề và hàng giờ gõ dở rơi vào đây và `docKhoang` trả `null`:
      // đủ để loại chúng ra mà không cần biết riêng hàng nào là hàng tiêu đề.
      ra = docKhoang(o.textContent)?.batDauMs ?? null
    })

    return false
  })

  return ra
}

export const YoutubeSyncExtension = createExtension(({ editor, options }) => {
  /**
   * Bản xem lịch sử phiên bản (`Editor.tsx`'s `laBanXem`) mount MỘT extension
   * riêng của NÓ, nên đây là một tham số ở lời gọi, không phải cầu nối cấp
   * module — hai Editor sống song song mỗi lúc cần một giá trị khác nhau
   * (ba cầu nối cấp module hiện có). Bảng của
   * bản xem thuộc một snapshot cũ, không phải bảng sống: tua hay tô hàng theo
   * chỉ số của TRANG SỐNG (tới qua bus chung) là sai hàng, và một cú bấm ở đó
   * cũng không được phép tua video của trang sống.
   */
  const laBanXem = Boolean((options as { laBanXem?: boolean } | undefined)?.laBanXem)
  /**
   * Bộ nhớ tạm một ô cho lượt tính decoration gần nhất.
   *
   * `props.decorations` chạy ở MỌI lượt cập nhật state (kể cả dời con trỏ), và
   * mỗi lượt phải dựng lại `editor.document` — chuyển cả tài liệu ProseMirror
   * sang block. Đoạn đang phát thì đổi vài giây một lần, còn tài liệu thì gần
   * như đứng yên, nên khoá theo cặp (doc, i) cắt gần hết số lượt đó.
   */
  let daTinh: { doc: PMNode; i: number; deco: DecorationSet } | null = null

  return {
    key: 'youtube-sync',
    // Đọc bởi `YoutubeBlockUI` qua `editor.getExtension(YoutubeSyncExtension)`
    // — dùng registry CÓ SẴN của BlockNote thay vì thêm một bridge cấp module
    // thứ năm.
    laBanXem,
    prosemirrorPlugins: [
      new Plugin<TrangThaiDongBo>({
        key: youtubeSyncPluginKey,
        state: {
          init: () => ({ i: null }),
          apply: (tr, truoc) => {
            const meta = tr.getMeta(YT_META_DOAN)
            if (meta === undefined) return truoc
            const i = typeof meta === 'number' ? meta : null
            // Giữ NGUYÊN object khi giá trị không đổi: state mới bằng nhau về
            // nội dung vẫn là một tham chiếu khác và ProseMirror sẽ coi là có
            // thay đổi.
            return i === truoc.i ? truoc : { i }
          },
        },
        view: (view) => {
          // Bản xem không đăng ký bus: không dispatch nào tới nữa nên state.i
          // đứng ở `null` mãi và `decorations` dưới trả tập rỗng — bảng của
          // snapshot không bao giờ tô sai hàng theo chỉ số của trang sống.
          if (laBanXem) return {}
          let song = true
          const boDangKy = onDoanDangPhat((i) => {
            // Bus sống ở module scope, lâu hơn view: một tin đến sau khi view
            // đã destroy mà vẫn dispatch thì ProseMirror ném ngay.
            if (!song) return
            // Cùng một đoạn phát suốt vài giây và trình phát báo theo nhịp
            // `timeupdate` — bỏ tin trùng để không dispatch một transaction
            // rỗng mỗi nhịp.
            if (youtubeSyncPluginKey.getState(view.state)?.i === i) return
            view.dispatch(view.state.tr.setMeta(YT_META_DOAN, i))
          })
          return {
            destroy: () => {
              song = false
              boDangKy()
            },
          }
        },
        props: {
          decorations(state) {
            const i = youtubeSyncPluginKey.getState(state)?.i ?? null
            if (i === null) {
              daTinh = null
              return DecorationSet.empty
            }
            if (daTinh !== null && daTinh.doc === state.doc && daTinh.i === i) return daTinh.deco
            const deco = youtubeSyncDecorations(state, i, editor.document as unknown as BlockLike[])
            daTinh = { doc: state.doc, i, deco }
            return deco
          },

          /**
           * Bấm ô thời gian → tua video tới mốc của hàng đó.
           *
           * LUÔN trả `false`: trả `true` là nuốt cú bấm, ProseMirror không đặt
           * con trỏ vào ô nữa và người dùng mất khả năng sửa tay chính ô vừa
           * bấm (bẫy đã ghi ở `cotExtension.handleClick`).
           *
           * KHÔNG guard theo `view.editable`: trang chỉ đọc (trang công khai)
           * vẫn phát video, và tua theo phụ đề là thao tác xem chứ không phải
           * sửa — CHỈ bản xem lịch sử (`laBanXem`) bị chặn, vì bảng của nó
           * không phải bảng của trang sống mà bus đang mang chỉ số.
           */
          handleClick(view, pos, event) {
            if (laBanXem) return false
            // Chỉ cú bấm TRÁI trần. `prosemirror-view` gọi `handleSingleClick`
            // cho mọi nút chuột, còn Ctrl/Cmd/Shift+bấm là thao tác chọn của hệ
            // điều hành và trình duyệt — tua video giữa chừng là cướp phím tắt.
            if (event.button !== 0) return false
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false

            // Thoát sớm cho cú bấm NGOÀI bảng — tức gần như mọi cú bấm trong
            // một trang soạn thảo. Nhánh dưới dựng lại `editor.document` (cả
            // tài liệu ProseMirror → block) và trả tiền đó cho mỗi lần đặt con
            // trỏ vào một đoạn văn là lãng phí thuần. Không đổi hành vi: một
            // `pos` cho ra mốc thời gian thì bắt buộc nằm trong ô của bảng.
            if (!trongBang(view.state.doc.resolve(pos))) return false

            const bang = timBangPhuDe(editor.document as unknown as BlockLike[])
            if (bang === null) return false
            const ms = posSangSeekMs(view.state.doc, bang.bangId, pos)
            if (ms !== null) yeuCauSeek(ms)
            return false
          },
        },
      }),
    ],
  }
})
