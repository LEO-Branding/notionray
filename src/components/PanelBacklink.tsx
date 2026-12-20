import { useEffect, useRef, useState } from 'react'
import type { PageMeta } from '../collab/workspace'
import { t } from '../i18n/dich'

interface PanelBacklinkProps {
  pageId: string
  /** Trang SỐNG nhắc tới `pageId` — App tính bằng `backlinksCua`. */
  nguon: readonly PageMeta[]
  onSelectPage: (pageId: string) => void
  /** Đọc đoạn trích của một trang nguồn — tiêm từ App (mở doc, cần collab). */
  docTrich: (nguonId: string, pageId: string) => Promise<string[]>
  /**
   * Ẩn (không unmount) khi Main đang hiện lịch sử phiên bản thay vùng editor —
   * unmount là mất trạng thái mở/đóng lẫn cache đoạn trích, mỗi lần bật/tắt
   * lịch sử lại mở doc + provider của từng trang nguồn từ đầu.
   */
  an?: boolean
}

type TrangThaiTrich = { loai: 'dang' } | { loai: 'xong'; doan: string[] } | { loai: 'loi' }

/** Số nguồn được mở doc cùng một lúc — xem lý do ở effect tải bên dưới. */
const SO_NGUON_TAI_MOT_LUOT = 5

/**
 * "Được nhắc tới ở" — cuối nội dung trang.
 * Mặc định ĐÓNG (chủ dự án chốt). Đoạn trích chỉ tải khi mở, theo lô
 * `SO_NGUON_TAI_MOT_LUOT` nguồn một lượt, mỗi lô `allSettled`: một trang chưa
 * sync được không kéo sập panel, và trang "hub" nhiều backlink không bật hàng
 * chục provider trong một nhịp.
 */
export default function PanelBacklink({ pageId, nguon, onSelectPage, docTrich, an = false }: PanelBacklinkProps) {
  const [mo, setMo] = useState(false)
  const [trich, setTrich] = useState<Map<string, TrangThaiTrich>>(new Map())
  // Id đã yêu cầu tải (đang tải hoặc đã xong/lỗi) — dùng ref thay vì đưa `trich`
  // vào deps của effect dưới: `nguon` do App tính lại (useMemo theo `pages`)
  // nên đổi identity ở mỗi lượt Y.Doc mutate dù nội dung backlink không đổi;
  // nếu effect phụ thuộc `trich` thì mỗi lượt đó xoá sạch tiến độ đã tải và
  // gọi lại `docTrich` cho MỌI nguồn. `.oxlintrc.json` không có rule
  // `react-hooks/exhaustive-deps` nên không có eslint-disable để giữ lại
  // `trich` trong deps — ref là cách đúng, không phải cách né lint.
  const daYeuCauRef = useRef<Set<string>>(new Set())
  // "Thế hệ" tăng mỗi khi ĐỔI TRANG — một lượt tải trễ về sau khi đã sang
  // trang khác bị bỏ qua.
  //
  // KHÔNG dùng cờ `live` theo cleanup của effect tải: `nguon` do App tính lại (useMemo theo `pages`
  // sống) nên đổi IDENTITY rất thường dù nội dung backlink không đổi, khiến
  // effect tải chạy lại liên tục — nhánh `can.length === 0` thoát sớm, không
  // đăng ký cleanup mới, nhưng React vẫn gọi CLEANUP CỦA LƯỢT TRƯỚC trước khi
  // chạy lượt mới (huỷ `live` của promise đang bay). Khi promise đó settle
  // sau, `!live` chặn luôn kết quả THẬT — đoạn trích kẹt vĩnh viễn ở "đang
  // tải", dù nguồn không hề đổi và docTrich đã trả lời xong. Thế hệ chỉ đổi
  // khi `pageId` đổi — đúng ranh giới cần huỷ kết quả trễ.
  const theHeRef = useRef(0)

  // Đổi trang → tiến độ tải của trang CŨ vô nghĩa với trang MỚI; panel về
  // ĐÓNG ("mặc định đóng" áp cho MỌI trang,
  // không chỉ lần mount đầu, nếu không panel "nhớ" trạng thái mở của trang
  // trước sang trang sau).
  //
  // Chỉnh state NGAY TRONG RENDER (khuôn
  // chính thức "adjust state when a prop changes"), KHÔNG dùng effect
  // `[pageId]`: effect reset và effect tải chạy cùng một commit, nên effect
  // tải vẫn đọc `mo === true` của render vừa rồi (`setMo(false)` chỉ có hiệu
  // lực ở render SAU) trong khi `daYeuCauRef` đã bị xoá đồng bộ — panel dù
  // đang đóng vẫn mở doc tải đoạn trích cho toàn bộ nguồn của trang MỚI. Đặt
  // ở render phase thì React bỏ luôn kết quả render dở này và chạy lại với
  // `mo === false` trước khi bất kỳ effect nào chạy.
  const [trangTruoc, setTrangTruoc] = useState(pageId)
  if (trangTruoc !== pageId) {
    setTrangTruoc(pageId)
    theHeRef.current += 1
    daYeuCauRef.current = new Set()
    setTrich(new Map())
    setMo(false)
  }

  useEffect(() => {
    if (!mo) return
    const heLucGoi = theHeRef.current
    const can = nguon.filter((p) => !daYeuCauRef.current.has(p.id))
    if (can.length === 0) return
    for (const p of can) daYeuCauRef.current.add(p.id)
    setTrich((m) => {
      const n = new Map(m)
      for (const p of can) n.set(p.id, { loai: 'dang' })
      return n
    })
    void (async () => {
      // Tải theo LÔ, KHÔNG mở doc của mọi nguồn trong một nhịp: mỗi `docTrich`
      // mở một page doc, và `openDoc` dựng một IndexeddbPersistence + một
      // HocuspocusProvider cho mỗi doc, tất cả ghép kênh trên MỘT socket dùng
      // chung. Một trang "hub" (mục lục được 40-80 ghi chú `@` tới) thì
      // `nguon.length` bằng bấy nhiêu, mỗi cái chờ tới READ_SYNC_WAIT_MS.
      // Cùng lý do `xayLaiChiMucLienKet` quét tuần tự ("mở 300 doc cùng lúc là
      // 300 kết nối provider"): hàng đợi message của socket dùng chung vượt
      // ngưỡng thì server `terminate()` cả kết nối — mất đồng bộ TOÀN TÀI
      // KHOẢN, không riêng trang đang xem (xem docblock `openDoc`).
      for (let i = 0; i < can.length; i += SO_NGUON_TAI_MOT_LUOT) {
        const lo = can.slice(i, i + SO_NGUON_TAI_MOT_LUOT)
        const kq = await Promise.allSettled(lo.map((p) => docTrich(p.id, pageId)))
        // Đã sang trang khác từ lúc lượt này bắt đầu — state `trich` của trang
        // cũ đã bị nhánh đặt lại theo `pageId` (thì render) xoá sạch, không
        // còn ai đọc kết quả. Kiểm mỗi lô để dừng luôn các lô còn lại.
        if (theHeRef.current !== heLucGoi) return
        setTrich((m) => {
          const n = new Map(m)
          kq.forEach((r, j) => {
            if (r.status === 'fulfilled') {
              n.set(lo[j].id, { loai: 'xong', doan: r.value })
              return
            }
            // KHÔNG gỡ khỏi ref ngay ở đây:
            // `nguon` đổi identity liên tục trong lúc panel còn mở (mọi hoạt
            // động ghi tài liệu không liên quan khiến App tính lại mảng này) sẽ
            // re-arm nguồn lỗi ở NGAY lượt effect kế tiếp — gọi lại `docTrich`
            // vô hạn cho một nguồn lỗi bền vững, dù người dùng không làm gì.
            // Đường thử lại đúng là đóng/mở lại panel — xem `xuLyDongPanel`.
            n.set(lo[j].id, { loai: 'loi' })
          })
          return n
        })
      }
    })()
    // KHÔNG cleanup nào huỷ promise đang bay ở đây — xem giải thích ở
    // `theHeRef` phía trên.
  }, [mo, nguon, pageId, docTrich])

  // Đường DUY NHẤT thử lại nguồn lỗi: người dùng chủ động
  // đóng panel. Gỡ mọi id đang ở trạng thái `loi` khỏi `daYeuCauRef` — lần mở
  // lại kế tiếp, effect tải ở trên coi các id đó như CHƯA từng yêu cầu và tải
  // lại. KHÔNG gỡ khi `nguon` đổi identity (mọi cú đổi identity trong lúc panel còn MỞ
  // sẽ tự động re-arm nguồn lỗi).
  function xuLyDongPanel(): void {
    for (const [id, doan] of trich) {
      if (doan.loai === 'loi') daYeuCauRef.current.delete(id)
    }
  }

  if (nguon.length === 0) return null
  return (
    <details
      className="panel-backlink"
      hidden={an}
      open={mo}
      onToggle={(e) => {
        const dangMo = (e.target as HTMLDetailsElement).open
        if (!dangMo) xuLyDongPanel()
        setMo(dangMo)
      }}
    >
      <summary>{t('khung.trang.backlink.nhacToiO', { n: nguon.length })}</summary>
      <ul>
        {nguon.map((p) => {
          const ketQua = trich.get(p.id)
          return (
            <li key={p.id}>
              <button type="button" className="panel-backlink-ten" onClick={() => onSelectPage(p.id)}>
                {p.icon !== undefined ? <span className="page-icon">{p.icon}</span> : null}
                {p.title === '' ? t('khung.trang.khongTen') : p.title}
              </button>
              {ketQua?.loai === 'loi' ? <p className="panel-backlink-loi">{t('khung.trang.backlink.khongDocDuoc')}</p> : null}
              {ketQua?.loai === 'xong' ? ketQua.doan.map((d, i) => <p key={i} className="panel-backlink-doan">{d}</p>) : null}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
