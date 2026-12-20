// Panel SEO + phát hành của trang thuộc luồng blog:
// 4 trường meta VI mà dispatcher dùng NGUYÊN khi publish, cộng danh sách đích.
//
// Nháp cục bộ (`nhap`) tồn tại vì `ghi()` KHÔNG ghi giá trị vượt trần: không có
// nháp thì ô nhập đứng im khi người dùng gõ quá 70 ký tự. Cái giá là nháp và
// prop có thể lệch nhau, nên hai chiều phải được xử lý TÁCH BẠCH:
//   • đang gõ trong panel → prop KHÔNG đè nháp (với 4 ô SEO thì mỗi phím hợp lệ
//     tự ghi CRDT và prop quay lại ngay render sau — ô đích KHÁC, xem đoạn dưới;
//     đè vô điều kiện là giật chữ dưới tay);
//   • không gõ → prop ĐÈ nháp, bắt buộc. Bỏ chiều này thì agent PATCH khối SEO
//     qua API (hoặc tab thứ hai mở bằng deep link `?page=<id>`) đổi dữ liệu mà
//     panel vẫn hiện giá trị cũ, rồi phím kế tiếp ghi đè sạch — mất dữ liệu im
//     lặng, đúng luồng vận hành của dispatcher.
//   • đang gõ mà prop đổi → lượt đó bị bỏ qua, NHƯNG được ghi nhớ
//     (`canDongBoLai`) và bù khi focus rời hẳn panel; không có lượt bỏ lỡ thì
//     rời panel không đụng nháp (giữ cả nháp đang lỗi để người dùng quay lại
//     sửa).
// Ô "Đích phát hành" đi cùng cơ chế nháp/gate focus đó nhưng ghi qua setter
// RIÊNG (`onSetDichPhatHanh`) — đích không thuộc khối seo, dispatcher PATCH
// hai thứ độc lập. Tên đích sai dạng báo lỗi, KHÔNG tự chuyển chữ thường: tên là
// địa chỉ cấu hình, sửa hộ im lặng là đổi địa chỉ.
// Và ô đích CHỐT LÚC RỜI Ô / Enter, không ghi từng phím như 4 ô SEO: với chữ hiển thị thì mọi trạng thái gõ dở đều vô hại, còn với địa chỉ
// thì mỗi tiền tố hợp dạng LÀ một địa chỉ khác — `, blog-c` gõ dở từng lọt
// ra CRDT thành đích thật tên `p`, và dispatcher poll đúng lúc đó thì bài lên
// sai chỗ mà không cảnh báo nào. Cái giá là phần đang gõ chưa vào CRDT khi đóng
// tab, nên panel chặn `beforeunload` chừng nào nháp đích còn lệch.
// Đổi trang thì `Main` remount RIÊNG component này qua `key={`seo-${id}`}` —
// bản thân `<Main>` không có key và KHÔNG remount (App.tsx dựng nó không key).
import { useEffect, useRef, useState, type FocusEvent } from 'react'
import {
  kiemTraSeoBai, laSeoRong, serializeSeoBai, kiemTraDichPhatHanh, gopTruongSeo,
  type SeoBai, type PatchSeo,
} from '../collab/baiBlog'
import { t } from '../i18n/dich'
import { thongDiepLoiDich, thongDiepLoiSeo } from './loiSeo'

interface PanelSeoProps {
  pageId: string
  seo: SeoBai | undefined
  onPatchSeo: (pageId: string, patch: PatchSeo) => void
  dichPhatHanh: string[] | undefined
  onSetDichPhatHanh: (pageId: string, dich: string[] | null) => void
}

/** Dạng nháp trên form — mảng giữ nguyên chuỗi người dùng gõ (tách phẩy khi ghi). */
interface NhapSeo {
  title: string
  description: string
  tags: string
  tuKhoa: string
  dich: string
}

const tachMang = (v: string): string[] =>
  v.split(',').map((m) => m.trim()).filter((m) => m.length > 0)

type TruongSeo = PatchSeo['truong']

/** `khong-doi` = người dùng không sửa gì ở ô đích (panel được phép nhận giá trị
 *  ngoài); `giu-nhap` = có nháp chưa ghi hoặc vừa báo xung đột, đừng đụng vào;
 *  `da-ghi` = vừa ghi xong. */
type KetQuaChot = 'khong-doi' | 'giu-nhap' | 'da-ghi'

/** Khối SEO theo đúng NHÁP — chỉ để validate/hiển thị lỗi, KHÔNG phải thứ được
 *  ghi ra: ghi cả khối từ nháp chính là đường mất dữ liệu. */
const seoTuNhap = (n: NhapSeo): SeoBai => {
  const tags = tachMang(n.tags)
  const tuKhoa = tachMang(n.tuKhoa)
  return {
    ...(n.title !== '' ? { title: n.title } : {}),
    ...(n.description !== '' ? { description: n.description } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(tuKhoa.length > 0 ? { tuKhoa } : {}),
  }
}

const tuProp = (seo: SeoBai | undefined, dich: string[] | undefined): NhapSeo => ({
  title: seo?.title ?? '',
  description: seo?.description ?? '',
  tags: (seo?.tags ?? []).join(', '),
  tuKhoa: (seo?.tuKhoa ?? []).join(', '),
  dich: (dich ?? []).join(', '),
})

function PanelSeo({ pageId, seo, onPatchSeo, dichPhatHanh, onSetDichPhatHanh }: PanelSeoProps) {
  const [nhap, setNhap] = useState<NhapSeo>(() => tuProp(seo, dichPhatHanh))
  // Hai state lỗi TÁCH BIỆT: một `loi` dùng chung làm
  // lỗi của ô đích biến mất khi gõ một phím HỢP LỆ vào ô SEO bất kỳ (và ngược
  // lại), vì hai đường ghi gọi `setLoi(null)` vô điều kiện khi validate qua.
  // `loiSeo` chỉ `ghi()` đụng tới, `loiDich` chỉ `goDich()`/`chotDich()` đụng tới.
  const [loiSeo, setLoiSeo] = useState<string | null>(null)
  const [loiDich, setLoiDich] = useState<string | null>(null)
  const goc = useRef<HTMLDetailsElement>(null)
  // Chữ ký CHUỖI, không phải identity: `pageMeta.seo`/`dichPhatHanh` được
  // `listPages()` dựng MỚI mỗi lần Y.Doc phát tín hiệu, nên dep theo object sẽ
  // chạy effect ở mọi render dù nội dung y nguyên. `serializeSeoBai` có thứ tự
  // khoá cố định nên chữ ký ổn định — ca "thứ tự khoá cố định" trong
  // baiBlog.test.ts giữ nó; đích là mảng phẳng nên join là đủ.
  const chuKySeo = seo === undefined ? '' : serializeSeoBai(seo)
  const chuKyDich = (dichPhatHanh ?? []).join(',')
  // Ghép qua JSON.stringify, KHÔNG nối chuỗi bằng một dấu phân tách: chữ ký seo
  // là JSON tự do nên mọi ký tự phân tách đều có thể xuất hiện trong đó.
  const chuKy = JSON.stringify([chuKySeo, chuKyDich])
  // Chữ ký mà nháp ĐÃ phản ánh — kể cả lượt do CHÍNH panel vừa ghi ra. Thiếu nó
  // thì mọi phím hợp lệ đều bật `canDongBoLai` (ghi CRDT → prop quay lại →
  // effect gặp tiêu điểm còn trong panel), và lượt rời panel kế tiếp xoá sạch
  // nháp đang lỗi cùng dòng cảnh báo — mất chữ vừa gõ, im lặng. Lượt arm do
  // chính panel ghi vốn chẳng bảo vệ gì: nháp đã bằng prop rồi.
  const chuKyDaBiet = useRef(chuKy)
  // Cờ "có lượt đồng bộ bị gate bỏ lỡ" — chỉ khi cờ bật thì rời panel mới kéo
  // prop về; không cờ thì nháp (kể cả nháp đang lỗi) giữ nguyên khi tab ra ngoài.
  const canDongBoLai = useRef(false)
  // Danh sách đích mà panel tin là đang nằm trong CRDT — KHÔNG suy lại từ prop
  // mỗi render: lượt chốt gọi setter rồi `roiPanel` chạy ngay sau đó trong CÙNG
  // một lượt sự kiện, lúc prop còn là giá trị CŨ. Đọc prop ở đó là kéo giá trị
  // cũ đè lên thứ vừa chốt. Ref chỉ đổi ở ba chỗ nhận sự thật: lượt chốt, lượt
  // đồng bộ của effect, và lượt đồng bộ bù khi rời panel.
  const dichHienHanh = useRef<string[]>(dichPhatHanh ?? [])
  // Lượt đổi ĐÍCH từ ngoài mà gate đã bỏ lỡ, `null` = không có. Phải tách khỏi
  // `canDongBoLai`: cờ đó bật cho MỌI trường, nên không phân biệt được "agent
  // PATCH đích" với "agent PATCH tiêu đề SEO". Và KHÔNG được suy bằng cách so
  // prop với `dichHienHanh` — hai thứ đó còn lệch nhau một nhịp ngay sau lượt
  // ghi của chính panel, so như vậy là báo xung đột GIẢ.
  const dichNgoaiBoLo = useRef<string[] | null>(null)
  // "Đã báo xung đột, đang chờ người dùng quyết". Mốc gỡ cờ là một THAO TÁC MỚI
  // (gõ tiếp, hoặc nhấn Enter lần nữa) chứ không phải nội dung nháp: blur phát
  // ra HAI lượt chốt trong cùng một sự kiện (onBlur của input rồi roiPanel của
  // details), và nếu chỉ so nháp thì lượt thứ hai sẽ ghi đè đúng cái mà lượt
  // thứ nhất vừa từ chối.
  const daBaoXungDot = useRef(false)
  useEffect(() => {
    // Thay đổi do chính panel ghi ra: nháp đã là nguồn của nó, không phải lượt
    // bỏ lỡ. Chỉ thay đổi từ NGOÀI (agent PATCH, tab thứ hai) mới cần bù.
    if (chuKy === chuKyDaBiet.current) return
    if (goc.current?.contains(document.activeElement) === true) {
      canDongBoLai.current = true
      if (chuKyDich !== dichHienHanh.current.join(',')) {
        dichNgoaiBoLo.current = dichPhatHanh ?? []
        daBaoXungDot.current = false
      }
      return
    }
    setNhap(tuProp(seo, dichPhatHanh))
    setLoiSeo(null)
    setLoiDich(null)
    canDongBoLai.current = false
    dichNgoaiBoLo.current = null
    daBaoXungDot.current = false
    dichHienHanh.current = dichPhatHanh ?? []
    chuKyDaBiet.current = chuKy
    // `seo`/`dichPhatHanh` cố ý ĐỨNG NGOÀI dep: hai chữ ký đã đại diện trọn nội
    // dung, còn identity thì đổi mỗi render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chuKySeo, chuKyDich])

  // Focus rời HẲN panel (relatedTarget ngoài `goc`) và có lượt bị bỏ lỡ → đồng
  // bộ bù. React dùng focusout cho onBlur nên blur của input con nổi lên tới
  // details, roiPanel chỉ hành động khi tiêu điểm thật sự thoát khỏi panel
  // (di chuyển giữa các ô trong panel không kích hoạt).
  function roiPanel(e: FocusEvent<HTMLDetailsElement>) {
    if (goc.current?.contains(e.relatedTarget as Node | null) === true) return
    // Chốt TRƯỚC lượt đồng bộ bù: nếu ô đích có nháp chưa ghi thì lượt bù không
    // được phép đụng vào nó, và chỉ `chotDich` mới biết điều đó.
    const ketQua = chotDich()
    if (!canDongBoLai.current) return
    canDongBoLai.current = false
    // Chỉ kéo giá trị ngoài về cho ô đích khi người dùng KHÔNG có gì đang dở ở
    // đó. Kéo vô điều kiện là xoá nháp (kể cả nháp đang lỗi cùng dòng cảnh báo)
    // mà chẳng cần thay đổi từ ngoài nào liên quan tới đích — cờ bật do một
    // trường SEO bất kỳ đổi là đủ.
    const nhanDichNgoai = ketQua === 'khong-doi'
    const nhapMoi = tuProp(seo, dichPhatHanh)
    if (!nhanDichNgoai) nhapMoi.dich = nhap.dich
    setNhap(nhapMoi)
    setLoiSeo(null)
    if (nhanDichNgoai) {
      setLoiDich(null)
      dichNgoaiBoLo.current = null
      daBaoXungDot.current = false
      dichHienHanh.current = dichPhatHanh ?? []
    }
    // Dựng từ `dichHienHanh` chứ KHÔNG từ `chuKy` (prop): lượt chốt vừa rồi có
    // thể đã đổi đích mà prop chưa kịp phản ánh — ghi nhầm chữ ký ở đây thì
    // render kế tiếp coi chính lượt ghi của mình là "thay đổi từ ngoài".
    chuKyDaBiet.current = JSON.stringify([chuKySeo, dichHienHanh.current.join(',')])
  }

  function chotDich(): KetQuaChot {
    const dich = tachMang(nhap.dich)
    if (dich.join(',') === dichHienHanh.current.join(',')) return 'khong-doi'
    // Đã báo xung đột mà người dùng chưa thao tác gì thêm → giữ nguyên, đừng
    // ghi. Lượt chốt thứ hai của cùng một sự kiện blur rơi vào đây.
    if (daBaoXungDot.current) return 'giu-nhap'
    // Đích đã đổi ở nơi khác trong lúc người dùng gõ (đúng lượt mà gate cố ý bỏ
    // lỡ để không giật chữ). KHÔNG ghi đè: đây là ĐỊA CHỈ, không phải chữ hiển
    // thị — mất một đích là bài không bao giờ lên một web, và tên còn hợp dạng
    // nên chẳng có lỗi nào bật lên. Hấp thụ giá trị ngoài rồi báo cho người
    // dùng; lượt chốt KẾ TIẾP ghi được, tức ghi đè có ý thức.
    const dichNgoai = dichNgoaiBoLo.current
    if (dichNgoai !== null) {
      dichHienHanh.current = dichNgoai
      dichNgoaiBoLo.current = null
      daBaoXungDot.current = true
      setLoiDich(t('khung.seo.xungDot', { dich: dichNgoai.join(', ') }))
      return 'giu-nhap'
    }
    const loi = kiemTraDichPhatHanh(dich)
    setLoiDich(loi === null ? null : thongDiepLoiDich(loi))
    if (loi !== null) return 'giu-nhap'
    dichHienHanh.current = dich
    chuKyDaBiet.current = JSON.stringify([chuKySeo, dich.join(',')])
    onSetDichPhatHanh(pageId, dich.length > 0 ? dich : null)
    return 'da-ghi'
  }

  // Unmount KHÔNG phải lúc nào cũng đi qua blur, và `beforeunload` chỉ che đóng
  // tab/reload. Panel biến mất khi đổi trang (Main remount qua key) hoặc khi
  // trang rời luồng blog — trường hợp sau do agent/tab khác gây ra, không hề
  // đụng tiêu điểm. Không có lượt chốt ở đây thì phần đang gõ mất im lặng, tức
  // việc chốt muộn chỉ đổi một đường mất dữ liệu lấy một đường khác.
  const chotDichRef = useRef(chotDich)
  chotDichRef.current = chotDich
  useEffect(() => () => { chotDichRef.current() }, [])

  // Chốt muộn nghĩa là có một khoảng phần đang gõ chưa vào CRDT. Đóng tab trong
  // khoảng đó phải được hỏi — bằng không việc chốt muộn chỉ đổi một đường mất dữ
  // liệu im lặng lấy một đường khác.
  // Chỉ chặn khi nháp CÓ THỂ ghi được. Nháp sai dạng bị `kiemTraDichPhatHanh`
  // từ chối vĩnh viễn, nên chặn vì nó là hỏi người dùng về một giá trị không bao
  // giờ vào được CRDT — và vì nháp lỗi được giữ lại có chủ đích, hộp thoại đó sẽ
  // bật ở MỌI lần reload sau đó. Nháp lỗi đã có dòng `role="alert"` của riêng nó.
  const dichNhapHienTai = tachMang(nhap.dich)
  const dichChuaChot = dichNhapHienTai.join(',') !== dichHienHanh.current.join(',')
    && kiemTraDichPhatHanh(dichNhapHienTai) === null
  useEffect(() => {
    if (!dichChuaChot) return
    const chan = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', chan)
    return () => window.removeEventListener('beforeunload', chan)
  }, [dichChuaChot])
  // Chốt MỘT LẦN lúc mount, KHÔNG tính lại theo prop mỗi render: xoá ô cuối →
  // prop về undefined → nếu `open` tính lại từ prop, `<details>` đóng sập ngay
  // giữa lúc người dùng còn đang gõ, mất focus.
  const [moSan] = useState(() => !laSeoRong(seo ?? {}) || (dichPhatHanh?.length ?? 0) > 0)

  function ghi(truong: TruongSeo, tho: string) {
    const nhapMoi = { ...nhap, [truong]: tho }
    setNhap(nhapMoi)
    // Validate TOÀN khối dựng từ NHÁP, cố ý: một ô hỏng thì mọi ô dừng ghi và
    // dòng cảnh báo không biến mất khi người dùng gõ sang ô bên cạnh.
    const loi = kiemTraSeoBai(seoTuNhap(nhapMoi))
    setLoiSeo(loi === null ? null : thongDiepLoiSeo(loi))
    // Giá trị hỏng KHÔNG ghi — nháp giữ nguyên để người dùng sửa tiếp; giá trị
    // hợp lệ ghi ngay từng phím (CRDT gộp, cùng triết lý input tiêu đề trang).
    if (loi !== null) return
    const patch: PatchSeo = truong === 'tags' || truong === 'tuKhoa'
      ? { truong, giaTri: tachMang(tho) }
      : { truong, giaTri: tho }
    // Chữ ký DỰ KIẾN dựng từ PROP + trường vừa gõ, KHÔNG từ nháp: nếu có thay
    // đổi từ ngoài chen vào thì đoán này sai, effect coi lượt tới là "từ ngoài"
    // và bù khi rời panel — đúng điều ta muốn. Ghi nhận TRƯỚC khi gọi setter:
    // prop quay lại ở render kế, effect phải nhận ra đó là lượt của chính mình.
    const seoDuKien = gopTruongSeo(seo ?? {}, patch)
    chuKyDaBiet.current = JSON.stringify([
      laSeoRong(seoDuKien) ? '' : serializeSeoBai(seoDuKien), chuKyDich,
    ])
    onPatchSeo(pageId, patch)
  }

  /** Gõ ở ô đích chỉ đổi nháp + dòng lỗi; lượt ghi CRDT do `chotDich` lo. Vẫn
   *  validate ngay từng phím để người dùng thấy tên sai dạng tại chỗ. */
  function goDich(tho: string) {
    daBaoXungDot.current = false
    setNhap({ ...nhap, dich: tho })
    const loi = kiemTraDichPhatHanh(tachMang(tho))
    setLoiDich(loi === null ? null : thongDiepLoiDich(loi))
  }

  return (
    <details
      className="panel-seo"
      data-testid="panel-seo"
      open={moSan}
      ref={goc}
      onBlur={roiPanel}
    >
      <summary className="panel-seo__tieu-de">{t('khung.seo.tieuDe')}</summary>
      <div className="panel-seo__luoi">
        <label>
          {t('khung.seo.tieuDeSeo')}
          <input
            data-testid="seo-title"
            value={nhap.title}
            onChange={(e) => ghi('title', e.target.value)}
          />
        </label>
        <label>
          {t('khung.seo.moTa')}
          <textarea
            data-testid="seo-description"
            rows={2}
            value={nhap.description}
            onChange={(e) => ghi('description', e.target.value)}
          />
        </label>
        <label>
          {t('khung.seo.tags')}
          <input
            data-testid="seo-tags"
            value={nhap.tags}
            onChange={(e) => ghi('tags', e.target.value)}
          />
        </label>
        <label>
          {t('khung.seo.tuKhoa')}
          <input
            data-testid="seo-tu-khoa"
            value={nhap.tuKhoa}
            onChange={(e) => ghi('tuKhoa', e.target.value)}
          />
        </label>
        <label className="panel-seo__dich">
          {t('khung.seo.dich')}
          <input
            data-testid="dich-phat-hanh"
            value={nhap.dich}
            onChange={(e) => goDich(e.target.value)}
            onBlur={() => chotDich()}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              // Enter sau một cảnh báo xung đột LÀ câu trả lời của người dùng.
              daBaoXungDot.current = false
              chotDich()
            }}
          />
        </label>
        {loiDich !== null && (
          <p
            className="panel-seo__loi panel-seo__loi--dich"
            data-testid="loi-dich-phat-hanh"
            role="alert"
          >
            {loiDich}
          </p>
        )}
      </div>
      {loiSeo !== null && (
        <p className="panel-seo__loi" data-testid="loi-seo" role="alert">
          {loiSeo}
        </p>
      )}
    </details>
  )
}

export default PanelSeo
