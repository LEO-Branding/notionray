import { urlCongKhai } from '../lib/gocServer'
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import {
  createPublicLink, revokePublicLink, laLinkDaBienMat, docLinkCongKhai, capNhatCauHinhLink,
  type CauHinhLink, type CheDoLink,
} from '../share/publicLinksApi'
import type { PhamVi } from '../share/phamVi'
import { duongDanCongKhai } from '../public/publicSlug'
import type { PageLayout } from '../collab/workspace'
import { ACCENT_MAC_DINH } from '../public/docAccent'
// Đường import RIÊNG, không gộp vào dòng trên: `docAccentChuanHoa` cố ý nằm
// ngoài đồ thị import của trang công khai (xem docblock của cả hai file).
import { chuanHoaAccent } from '../public/docAccentChuanHoa'
import { getTenCotHienTai } from '../blocknote/cot/cotContext'
import type { CauHinhCot } from '../blocknote/cot/cotModel'
import CauHinhCotPanel from './CauHinhCotPanel'
import LazyChunkBoundary from './LazyChunkBoundary'
import { t, tSo } from '../i18n/dich'
import { layTenDangNhap } from '../plugins/dangKy'

// Chunk lazy: ChiaSeTrangNoiDung nằm trong closure tải-ngay của app
// (bundleEntrySize gate), khối mời chỉ cần khi chủ chọn phạm vi đích danh.
const ChiaSeDichDanh = lazy(() => import('./ChiaSeDichDanh'))

/** Năm màu chủ đạo dựng sẵn. KHÔNG có tím: quy tắc palette của dự án — bản
 *  mẫu HTML dùng tím cho tag, bản trong app đổi sang màu chủ đạo. */
const PRESET_MAU = [
  { id: 'navy', mau: ACCENT_MAC_DINH, get ten() { return t('khung.chiaSe.trinhBay.mau.navy') } },
  { id: 'xanh-la', mau: '#067647', get ten() { return t('khung.chiaSe.trinhBay.mau.xanhLa') } },
  { id: 'do-dong', mau: '#b42318', get ten() { return t('khung.chiaSe.trinhBay.mau.doDong') } },
  { id: 'xam-than', mau: '#344054', get ten() { return t('khung.chiaSe.trinhBay.mau.xamThan') } },
  { id: 'vang', mau: '#8a6d00', get ten() { return t('khung.chiaSe.trinhBay.mau.vang') } },
]

/**
 * Màu đang lưu, hạ về chữ thường.
 *
 * `laMauHopLe` dùng cờ `i`, nên `#B42318` viết HOA vẫn hợp lệ và vẫn tới được
 * `PageMeta` — qua ô hex người dùng tự gõ, qua CRDT của máy khác, hoặc qua một
 * file backup nhập vào. Còn `chuanHoaAccent` thì LUÔN trả chữ thường (nó
 * `toLowerCase()` đầu vào), và `PRESET_MAU` cũng viết thường. So sánh thẳng
 * `accent` thô với hai thứ đó làm swatch mất trạng thái đã-chọn, và làm phép
 * "gõ lại đúng màu đang lưu" sinh một lượt ghi CRDT không đổi gì.
 */
function mauDangLuu(accent: string | null): string {
  return (accent ?? ACCENT_MAC_DINH).toLowerCase()
}

export interface ChiaSeTrangNoiDungProps {
  pageId: string
  title: string
  icon?: string
  /** Slug đang công khai, `null` = trang riêng tư. */
  slug: string | null
  /**
   * Số hậu duệ của trang này. Quyền đọc công khai suy từ CÂY ở server, nên bật
   * công tắc là mở luôn cả nhánh bên dưới — con số phải nằm ngay trên bảng chứ
   * không để người dùng tự đoán.
   */
  soTrangCon: number
  /** Kiểu trình bày hiện tại của trang (App đọc từ PageMeta). */
  layout: PageLayout
  /** Màu chủ đạo đã lưu, null = chưa đặt (dùng mặc định). */
  accent: string | null
  /** Trang này đang là form (App suy từ danh sách link) — dùng để chọn nhánh mô tả khi chưa nạp được cấu hình. */
  laForm: boolean
  onPublished: (pageId: string, slug: string, cheDo: CheDoLink) => void
  onRevoked: (pageId: string) => void
  onSetLayout: (pageId: string, layout: PageLayout, accent: string | null) => void
  /** Sau khi PATCH cheDo thành công (hoặc tạo link mới với cheDo). */
  onDoiCheDo: (pageId: string, cheDo: CheDoLink) => void
  /**
   * Sau khi PATCH phamVi thành công, VÀ mỗi lần nạp cấu
   * hình lúc mở bảng (link đổi phạm vi ở tab khác): App giữ tập link riêng để
   * vẽ badge và cắt nhánh cây công khai cùng luật với server. Bắt buộc, cùng
   * lý do `onDoiCheDo`.
   */
  onDoiPhamVi: (pageId: string, phamVi: PhamVi) => void
  /** Mở panel phản hồi (Main giữ state). */
  onMoPhanHoi: () => void
  /** Luật tô màu ô của trang đang mở — App đọc từ PageMeta, đã parse sẵn. */
  cauHinhCot: CauHinhCot
  /** `true` khi `cauHinhCot` chứa thứ bản này không hiểu (do bản mới hơn đặt)
   *  — App tính bằng `demMucBiBo`. Chuyển thẳng xuống `CauHinhCotPanel`. */
  cauHinhCotBiKhoa: boolean
  onGhiCauHinhCot: (pageId: string, cauHinh: CauHinhCot) => void
  /** Ghi ĐÈ lên cấu hình của bản mới hơn — đường thoát khỏi `cauHinhCotBiKhoa`.
   *  Tên riêng chứ không phải cờ trên `onGhiCauHinhCot`: xem docblock `onGhiDe`
   *  trong `CauHinhCotPanel`. */
  onGhiDeCauHinhCot: (pageId: string, cauHinh: CauHinhCot) => void
  onError: (message: string) => void
  /** Link đã biến mất phía server (404) — cha đóng panel, App gỡ trạng thái công khai. */
  onClose: () => void
}

/**
 * Tab "Trang này" của panel Chia sẻ (PanelChiaSe): công tắc công khai, URL,
 * chế độ/phạm vi, kiểu trình bày, luật tô màu cột. Là thân một side panel cùng vỏ
 * `.lich-su-panel` — Escape/đóng do vỏ và Main lo.
 *
 * Cha PHẢI `key` theo `pageId`: mọi state ở đây (cấu hình đã nạp, ô hex, bản
 * nháp màu) là của MỘT trang, và mount mới mỗi lần mở là thứ thay cho các
 * effect reset theo `mo` của bản popover cũ.
 */
export default function ChiaSeTrangNoiDung({
  pageId, title, icon, slug, soTrangCon, layout, accent, laForm, onPublished, onRevoked, onSetLayout,
  onDoiCheDo, onDoiPhamVi, onMoPhanHoi, cauHinhCot, cauHinhCotBiKhoa, onGhiCauHinhCot, onGhiDeCauHinhCot, onError, onClose,
}: ChiaSeTrangNoiDungProps) {
  const tenDangNhap = layTenDangNhap()
  const [dangChay, setDangChay] = useState(false)
  const [lanChep, setLanChep] = useState(0)
  const [hex, setHex] = useState(accent ?? ACCENT_MAC_DINH)
  const [daChinhMau, setDaChinhMau] = useState(false)
  // "Người dùng đã thật sự gõ vào ô hex kể từ lần áp màu gần nhất". Xem chỗ
  // đọc nó trong `ápHexTuNhap` — đây là thứ chặn hẳn đường ghi đè.
  // REF chứ không state: Escape phải huỷ bản nháp NGAY trong cùng sự kiện —
  // Main đóng panel rồi trả focus về nút topbar đồng bộ, tức ô hex nhận `blur`
  // trước khi một setState kịp render lại; đọc state ở đó vẫn thấy `true` và
  // màu vừa huỷ bị ghi. (Bản popover cũ không gặp vì Radix gỡ phần tử đang
  // focus mà không phát blur.)
  const daGo = useRef(false)
  // Nhãn "Công khai trang này" nằm ở div .share-toggle-text bên cạnh, không
  // ở trong button — role="switch" trơ trọi không có accessible name nếu
  // không nối bằng aria-labelledby (ưu tiên hơn aria-label để khỏi lặp chuỗi).
  const nhanId = useId()

  // `onRevoked` MỚI NHẤT qua ref — cùng khuôn `onLoiRef` của PanelPhanHoi: App
  // truyền `onRevoked` là arrow function inline (định danh mới mỗi lần App
  // render), nên đưa thẳng nó vào deps của effect nạp bên dưới sẽ nạp lại API
  // mỗi lần App render chứ không chỉ khi thật sự cần.
  const onRevokedRef = useRef(onRevoked)
  onRevokedRef.current = onRevoked
  const onDoiPhamViRef = useRef(onDoiPhamVi)
  onDoiPhamViRef.current = onDoiPhamVi
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // Cấu hình link (chế độ, hai công tắc, số phản hồi) nạp MỖI LẦN MỞ bảng khi
  // đang công khai (thân chỉ mount lúc mở) — không giữ ở App: chỉ bảng này cần,
  // và mở lại là muốn số mới.
  const [cauHinh, setCauHinh] = useState<CauHinhLink | 'dang-nap' | 'loi' | null>(null)
  useEffect(() => {
    if (slug === null) {
      setCauHinh(null)
      return
    }
    let huy = false
    setCauHinh('dang-nap')
    docLinkCongKhai(slug)
      .then((ch) => {
        if (huy) return
        setCauHinh(ch)
        // Đồng bộ phạm vi về App: `GET /api/public` lúc mount có thể đã cũ
        // (đổi ở tab khác), bảng này là nơi duy nhất đọc lại cấu hình.
        onDoiPhamViRef.current(pageId, ch.phamVi)
      })
      .catch((error: unknown) => {
        if (huy) return
        // 404 = link đã thu hồi ở tab/thiết bị khác: đóng bảng và để
        // App gỡ trạng thái công khai — không phải "không tải được cấu hình".
        if (laLinkDaBienMat(error)) { onCloseRef.current(); onRevokedRef.current(pageId); return }
        setCauHinh('loi')
      })
    return () => { huy = true }
  }, [slug, pageId])
  const chDaNap = cauHinh !== null && typeof cauHinh === 'object' ? cauHinh : null
  const dangLaForm = chDaNap === null ? laForm : chDaNap.cheDo === 'form'

  async function doiCauHinh(patch: { cheDo?: CheDoLink; yeuCauDanhTinh?: boolean; dongNhan?: boolean; phamVi?: PhamVi }) {
    if (slug === null || chDaNap === null) return
    // Giá trị CŨ của ĐÚNG những trường trong patch — không phải snapshot toàn
    // bộ `chDaNap`. Hai công tắc bấm chồng nhau (PATCH A còn bay, PATCH B đã
    // xong) mà rollback bằng snapshot cũ thì lượt B hỏng — nó ghi đè mất công
    // tắc B mà server đã cập nhật đúng.
    const cu: typeof patch = {}
    if (patch.cheDo !== undefined) cu.cheDo = chDaNap.cheDo
    if (patch.yeuCauDanhTinh !== undefined) cu.yeuCauDanhTinh = chDaNap.yeuCauDanhTinh
    if (patch.dongNhan !== undefined) cu.dongNhan = chDaNap.dongNhan
    if (patch.phamVi !== undefined) cu.phamVi = chDaNap.phamVi
    // Lạc quan: bật công tắc ngay, hỏng thì quay về — người dùng thấy phản hồi
    // tức thì. Cập nhật kiểu hàm: đọc state MỚI NHẤT tại lúc set, không phải
    // `chDaNap` đã đóng băng lúc gọi hàm này — tránh đè lượt bấm chồng khác.
    setCauHinh((c) => (c !== null && typeof c === 'object' ? { ...c, ...patch } : c))
    try {
      await capNhatCauHinhLink(slug, patch)
      if (patch.cheDo !== undefined) onDoiCheDo(pageId, patch.cheDo)
      if (patch.phamVi !== undefined) onDoiPhamVi(pageId, patch.phamVi)
    } catch (error) {
      // 404 = link đã thu hồi ở tab/thiết bị khác: đóng bảng và để
      // App gỡ trạng thái công khai — rollback/onError chỉ đúng khi link vẫn
      // còn sống mà PATCH hỏng vì lý do khác (mất mạng, 5xx…).
      if (laLinkDaBienMat(error)) { onClose(); onRevoked(pageId); return }
      setCauHinh((c) => (c !== null && typeof c === 'object' ? { ...c, ...cu } : c))
      onError(error instanceof Error ? error.message : t('khung.chiaSe.loi.capNhatCauHinh'))
    }
  }

  // Ô hex khởi tạo từ `accent` đúng MỘT lần lúc mount — và mount là mới mỗi
  // lần mở panel hay đổi trang (cha key theo `pageId`), nên không cần effect
  // đồng bộ lại. CỐ Ý không theo dõi `accent` sau đó: khi người dùng gõ hex và
  // blur, `onSetLayout` ghi vào doc rồi giá trị chảy ngược xuống thành prop
  // `accent` mới — đồng bộ theo nó là xoá luôn dòng báo "đã làm sẫm màu" trước
  // khi người dùng kịp đọc.
  //
  // Hệ quả phải sống chung: ô hex có thể mang màu CŨ khi máy khác đổi accent
  // qua CRDT lúc bảng đang mở. Thứ chặn lượt ghi đè trong ca đó là cờ `daGo` —
  // `onBlur` chạy vô điều kiện, nên chỉ bấm vào ô rồi bấm ra ngoài mà cũng ghi
  // thì màu vừa đổi bị quay ngược về giá trị cũ. `ápHexTuNhap` return sớm khi
  // `!daGo`: không gõ gì thì không có lượt ghi nào, dù ô đang hiển thị màu gì.

  // Ghép qua `duongDanCongKhai` chứ không nối chuỗi tại chỗ: hình dạng URL công
  // khai (và luật encode của nó) chỉ được định nghĩa ở một nơi, cạnh hàm parse.
  const url = slug === null ? '' : urlCongKhai(duongDanCongKhai(slug))

  async function batTat() {
    if (dangChay) return
    setDangChay(true)
    try {
      if (slug === null) {
        const kq = await createPublicLink(pageId, title, icon)
        onPublished(pageId, kq.slug, kq.cheDo)
      } else {
        try {
          await revokePublicLink(slug)
        } catch (error) {
          // 404 nghĩa là link đã bị thu hồi ở tab/thiết bị khác — đích đến của
          // thao tác này ĐÃ đạt được. Báo lỗi rồi giữ nguyên công tắc ở thế
          // "đang công khai" mới là sai: người dùng sẽ bấm lại mãi một link
          // không còn tồn tại.
          if (!laLinkDaBienMat(error)) throw error
        }
        onRevoked(pageId)
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : t('khung.chiaSe.loi.thaoTac'))
    } finally {
      setDangChay(false)
    }
  }

  // Counter thay boolean: bấm lần 2 khi ✓ đang hiện phải GIA HẠN — boolean
  // setDaChep(true) lúc đã true bị React bail-out, effect deps không chạy lại,
  // timer cũ nổ đúng hạn ban đầu (bug review L2).
  useEffect(() => {
    if (lanChep === 0) return
    const timer = setTimeout(() => setLanChep(0), 1500)
    return () => clearTimeout(timer)
  }, [lanChep])

  async function chep() {
    try {
      await navigator.clipboard.writeText(url)
      setLanChep((n) => n + 1)
    } catch {
      onError(t('khung.chiaSe.loi.khongSaoChep'))
    }
  }

  function ápMau(mau: string) {
    setDaChinhMau(false)
    daGo.current = false
    setHex(mau)
    onSetLayout(pageId, 'doc', mau)
  }

  function ápHexTuNhap() {
    // Chỉ focus vào ô rồi rời đi (không gõ gì) KHÔNG được sinh ra lượt ghi nào:
    // `onBlur` chạy vô điều kiện, và `hex` có thể đang mang màu cũ so với
    // `accent` (máy khác vừa đổi qua CRDT — xem effect đồng bộ theo `pageId`).
    // Ghi trong ca đó là quay ngược màu về giá trị cũ.
    if (!daGo.current) return
    const kq = chuanHoaAccent(hex)
    if (kq === null) {
      onError(t('khung.chiaSe.loi.maMau'))
      // Tiêu thụ bản nháp hỏng NGAY tại đây. Không dọn thì `daGo` ở nguyên
      // `true`, và mọi lượt blur sau — kể cả chỉ bấm vào ô rồi bấm ra — lại bắn
      // đúng toast này: người dùng bị mắng đi mắng lại vì một lỗi họ đã bỏ qua.
      // Trả ô về màu đang lưu để thứ nhìn thấy khớp với thứ đang thật sự áp,
      // thay vì giữ một chuỗi rác không tồn tại ở đâu khác.
      daGo.current = false
      setHex(accent ?? ACCENT_MAC_DINH)
      return
    }
    setHex(kq.mau)
    // Nội dung người dùng gõ đã được tiêu thụ xong: lượt blur kế tiếp mà họ
    // không gõ lại gì nữa phải im lặng, kể cả khi lượt này không ghi.
    daGo.current = false
    // Đặt cờ TRƯỚC phép so màu bên dưới: người gõ lại đúng một màu quá sáng
    // lần thứ hai (kết quả chuẩn hoá trùng màu đang lưu) vẫn phải thấy dòng
    // báo, dù lượt ghi bị bỏ qua ngay sau đây.
    setDaChinhMau(kq.daChinh)
    // Gõ lại đúng màu đang lưu thì không có gì để ghi. So qua `mauDangLuu` vì
    // `kq.mau` luôn chữ thường còn `accent` có thể chữ HOA — xem docstring hàm đó.
    if (kq.mau === mauDangLuu(accent)) return
    onSetLayout(pageId, 'doc', kq.mau)
  }

  return (
    <div className="share-panel" data-testid="share-panel">
      {/* Bốn khu có tiêu đề: Liên kết · Ai được xem · Trình bày · Form (testid
          `share-khu-*`). Chế độ Trang/Form là một công tắc `share-che-do-form`:
          bấm là lật giữa trang và form. */}
      <section className="share-khu" data-testid="share-khu-lien-ket">
        <h4 className="share-khu-tieu-de">{t('khung.chiaSe.lienKet.ten')}</h4>
      <div className="share-toggle-row">
        <button
          type="button"
          role="switch"
          aria-checked={slug !== null}
          aria-labelledby={nhanId}
          data-testid="share-toggle"
          className="share-switch"
          disabled={dangChay}
          onClick={batTat}
        >
          <span className="share-switch-thumb" aria-hidden="true" />
        </button>
        <div className="share-toggle-text">
          <span id={nhanId}>{t('khung.chiaSe.lienKet.congKhai')}</span>
          <p className="share-note">
            {dangLaForm
              ? t('khung.chiaSe.lienKet.moTaForm')
              : soTrangCon === 0
                ? t('khung.chiaSe.lienKet.moTaKhongCon')
                : tSo('khung.chiaSe.lienKet.moTaCoCon', soTrangCon)}
          </p>
        </div>
      </div>
        {slug !== null && (
          <>
          <div className="share-url-row">
            <input data-testid="share-url" className="share-url" readOnly value={url} />
            <button type="button" data-testid="share-copy" className="share-copy" onClick={chep}>
              {lanChep > 0 ? t('khung.chiaSe.lienKet.daChep') : t('khung.chiaSe.lienKet.saoChep')}
            </button>
          </div>
          {chDaNap?.phamVi === 'dich_danh' && (
            <p className="share-note" data-testid="share-note-dich-danh">
              {tenDangNhap !== undefined ? t('khung.chiaSe.lienKet.ghiChuDichDanh', { ten: tenDangNhap }) : t('khung.chiaSe.lienKet.ghiChuDichDanhKhongTen')}
            </p>
          )}
          <div className="share-actions">
            {/* <a> thật thay window.open: còn chuột giữa, chuột phải, chép
                địa chỉ. rel="noopener noreferrer" vì target="_blank" mặc
                định để tab mới giữ tham chiếu `window.opener` tới app. */}
            <a
              data-testid="share-open"
              className="share-open"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('khung.chiaSe.lienKet.moLienKet')}
            </a>
            <button
              type="button"
              data-testid="share-revoke"
              className="share-revoke"
              disabled={dangChay}
              onClick={batTat}
            >
              {t('khung.chiaSe.lienKet.thuHoi')}
            </button>
          </div>
          {cauHinh === 'loi' && <p className="share-note">{t('khung.chiaSe.lienKet.khongTaiCauHinh')}</p>}
          </>
        )}
      </section>
      {slug !== null && chDaNap !== null && (
        <section className="share-khu" data-testid="share-khu-ai-xem">
          <h4 className="share-khu-tieu-de">{t('khung.chiaSe.aiXem.ten')}</h4>
              <div className="share-layout-choices" role="radiogroup" aria-label={t('khung.chiaSe.aiXem.phamVi')}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={chDaNap.phamVi === 'cong_khai'}
                  data-testid="share-pham-vi-cong-khai"
                  className="share-layout-choice"
                  onClick={() => { if (chDaNap.phamVi !== 'cong_khai') void doiCauHinh({ phamVi: 'cong_khai' }) }}
                >
                  {t('khung.chiaSe.aiXem.aiCoLink')}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={chDaNap.phamVi === 'dich_danh'}
                  data-testid="share-pham-vi-dich-danh"
                  className="share-layout-choice"
                  onClick={() => { if (chDaNap.phamVi !== 'dich_danh') void doiCauHinh({ phamVi: 'dich_danh' }) }}
                >
                  {t('khung.chiaSe.aiXem.chiNguoiMoi')}
                </button>
              </div>
              {chDaNap.phamVi === 'dich_danh' && (
                // Chunk lazy: ChiaSeTrangNoiDung nằm trong closure tải-ngay của app
                // (bundleEntrySize), khối mời chỉ cần khi chủ chọn đích danh.
                <LazyChunkBoundary label={t('khung.chiaSe.panel.nhanKhoiMoi')} testid="share-moi-failed">
                  <Suspense fallback={<p className="share-note">{t('khung.chiaSe.panel.dangTai')}</p>}>
                    <ChiaSeDichDanh slug={chDaNap.slug} onLoi={onError} />
                  </Suspense>
                </LazyChunkBoundary>
              )}
        </section>
      )}
      {/* Shown for form pages too: PublicPage applies data-layout/--doc-accent
          to every page and publicPage.css has form × doc rules, so a layout
          chosen here keeps applying after form mode is on — hiding the section
          would leave that setting active but unreachable. */}
      {slug !== null && (
        <section className="share-khu" data-testid="share-khu-trinh-bay">
          <h4 className="share-khu-tieu-de">{t('khung.chiaSe.trinhBay.ten')}</h4>
          <div className="share-layout" data-testid="share-layout">
            <div className="share-layout-choices" role="radiogroup" aria-label={t('khung.chiaSe.trinhBay.kieu')}>
              <button
                type="button"
                role="radio"
                aria-checked={layout === 'note'}
                data-testid="share-layout-note"
                className="share-layout-choice"
                onClick={() => {
                  setDaChinhMau(false)
                  // GIỮ `accent` chứ không truyền `null`: so sánh hai kiểu
                  // (bật Tài liệu → chọn màu → xem thử → Ghi chú → Tài liệu
                  // lại) là thao tác tự nhiên nhất khi thử tính năng, và xoá
                  // màu ở bước áp chót làm bước cuối rơi về navy — mất lựa
                  // chọn người dùng đã bỏ công đặt, không một dòng nào báo.
                  // `accent` mồ côi vô hại: `PublicPage` chỉ đặt
                  // `--doc-accent` khi layout là 'doc'.
                  onSetLayout(pageId, 'note', accent)
                }}
              >
                {t('khung.chiaSe.trinhBay.ghiChu')}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={layout === 'doc'}
                data-testid="share-layout-doc"
                className="share-layout-choice"
                onClick={() => ápMau(accent ?? ACCENT_MAC_DINH)}
              >
                {t('khung.chiaSe.trinhBay.taiLieu')}
              </button>
            </div>
            {layout === 'doc' && (
              <>
                <div className="share-accent-row">
                  {PRESET_MAU.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="share-accent-swatch"
                      data-testid={`share-accent-${p.id}`}
                      data-mau={p.mau}
                      aria-label={t('khung.chiaSe.trinhBay.mauAria', { ten: p.ten })}
                      aria-pressed={mauDangLuu(accent) === p.mau}
                      style={{ background: p.mau }}
                      // `mousedown` phát TRƯỚC khi ô hex mất focus, nên đây
                      // là chỗ DUY NHẤT huỷ được bản nháp trước lượt `blur`
                      // mà React sắp gọi (React gọi onBlur trước onClick).
                      // Không huỷ thì gõ dở rồi bấm swatch cho ra: toast oan
                      // khi nháp không hợp lệ, hoặc HAI lượt ghi CRDT liên
                      // tiếp khi nháp hợp lệ — lượt sau đè lượt trước, tức
                      // người dùng thấy màu nhấp nháy một nhịp.
                      // KHÔNG `preventDefault`: giữ nguyên hành vi focus mặc
                      // định của nút, ở đây chỉ vứt bản nháp.
                      onMouseDown={() => { daGo.current = false }}
                      onClick={() => ápMau(p.mau)}
                    />
                  ))}
                  <input
                    className="share-accent-hex"
                    data-testid="share-accent-hex"
                    aria-label={t('khung.chiaSe.trinhBay.maHex')}
                    value={hex}
                    onChange={(e) => {
                      setHex(e.target.value)
                      daGo.current = true
                    }}
                    onBlur={ápHexTuNhap}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') ápHexTuNhap()
                      // Escape = huỷ nháp rồi để vỏ panel đóng (sự kiện nổi
                      // lên aside). Huỷ ở đây, trong CÙNG sự kiện, vì lượt
                      // blur do Main trả focus sẽ tới trước mọi render.
                      if (e.key === 'Escape') daGo.current = false
                    }}
                  />
                </div>
                {daChinhMau && (
                  <p className="share-note" data-testid="share-accent-note">
                    {t('khung.chiaSe.trinhBay.daLamSam')}
                  </p>
                )}
                <p className="share-note">{t('khung.chiaSe.trinhBay.nenSang')}</p>
              </>
            )}
          </div>
        </section>
      )}
      {slug !== null && chDaNap !== null && (
        <section className="share-khu" data-testid="share-khu-form">
          <h4 className="share-khu-tieu-de">{t('khung.chiaSe.form.ten')}</h4>
          {/* Công tắc thay radio Trang/Form: "form" là một TÍNH NĂNG bật lên
              trên link, không phải một trong hai kiểu ngang hàng — tắt thì khu
              này gọn còn một dòng, bật mới xổ tuỳ chọn con. */}
          <label className="share-switch-row">
            <button
              type="button"
              role="switch"
              aria-checked={chDaNap.cheDo === 'form'}
              data-testid="share-che-do-form"
              className="share-switch"
              onClick={() => void doiCauHinh({ cheDo: chDaNap.cheDo === 'form' ? 'trang' : 'form' })}
            >
              <span className="share-switch-thumb" aria-hidden="true" />
            </button>
            <span>{t('khung.chiaSe.form.dungLamForm')}</span>
          </label>
          {chDaNap.cheDo === 'form' && (
            <>
              <label className="share-switch-row">
                <button
                  type="button"
                  role="switch"
                  aria-checked={chDaNap.yeuCauDanhTinh}
                  data-testid="share-yeu-cau-danh-tinh"
                  className="share-switch"
                  onClick={() => void doiCauHinh({ yeuCauDanhTinh: !chDaNap.yeuCauDanhTinh })}
                >
                  <span className="share-switch-thumb" aria-hidden="true" />
                </button>
                <span>{t('khung.chiaSe.form.yeuCauDanhTinh')}</span>
              </label>
              <label className="share-switch-row">
                <button
                  type="button"
                  role="switch"
                  aria-checked={chDaNap.dongNhan}
                  data-testid="share-dong-nhan"
                  className="share-switch"
                  onClick={() => void doiCauHinh({ dongNhan: !chDaNap.dongNhan })}
                >
                  <span className="share-switch-thumb" aria-hidden="true" />
                </button>
                <span>{t('khung.chiaSe.form.dongNhan')}</span>
              </label>
              <button
                type="button"
                className="share-open"
                data-testid="share-xem-phan-hoi"
                onClick={onMoPhanHoi}
              >
                {tSo('khung.chiaSe.form.xemPhanHoi', chDaNap.soPhanHoi)}
              </button>
            </>
          )}
        </section>
      )}
      {slug !== null && (
        <p className="share-note">{t('khung.chiaSe.chamNhat')}</p>
      )}
      {/* NGOÀI khối `{slug !== null && …}` ở trên — cố ý: tô màu ô áp ngay
          lúc soạn riêng tư, kể cả trang chưa công khai bao giờ. Đặt bên
          trong khối đó làm panel biến mất với phần lớn trang.

          `getTenCotHienTai()` đọc thẳng lúc render thay vì nhận qua prop:
          App KHÔNG cầm `editor` dưới bất kỳ dạng nào, nên cầu nối cấp
          module mà `cotDecorations` ghi mỗi lượt vẽ là đường DUY NHẤT để
          panel biết trang đang có những cột nào. */}
      <CauHinhCotPanel
        cauHinh={cauHinhCot}
        tenCotTrongTrang={getTenCotHienTai()}
        biKhoa={cauHinhCotBiKhoa}
        onGhi={(c) => onGhiCauHinhCot(pageId, c)}
        onGhiDe={(c) => onGhiDeCauHinhCot(pageId, c)}
        onLoi={onError}
      />
    </div>
  )
}
