import { useId, useState } from 'react'
import {
  laMauCotHopLe,
  MAX_KY_TU,
  MAX_LUAT,
  type CauHinhCot,
  type LuatMau,
  type PhepLuat,
} from '../blocknote/cot/cotModel'
import {
  chuTuongPhan,
  laChuDocDuocTrenNenSang,
  NEN_CONG_KHAI_SANG,
} from '../blocknote/cot/tinhMauO'
import { chuanHoaTenCot } from '../blocknote/cot/tenCot'
import { t } from '../i18n/dich'
import CotLuaChonNhom, { THONG_DIEP_KHONG_KHOP } from './CotLuaChonNhom'

/**
 * Khai luật tô màu cho các bảng trong trang.
 *
 * Tách khỏi `SharePopover` (đã 364 dòng) — popover chỉ điều phối.
 *
 * CONTROLLED hoàn toàn: mọi thay đổi báo lên qua `onGhi`, component KHÔNG giữ
 * bản sao cấu hình. Bản sao thứ hai sẽ lệch ngay khi máy khác sửa và CRDT đồng
 * bộ về — đúng lỗi "ô uncontrolled" mà bốn block template cũ đã mắc. Ngoại lệ
 * DUY NHẤT là bản nháp của ô mã màu đang gõ: `#12b` gõ dở không phải một màu
 * hợp lệ nào, không thể đẩy lên trên rồi chờ chảy ngược xuống.
 */

/**
 * Phép không cần tham số nào.
 *
 * `Record<PhepLuat, boolean>` chứ không mảng: thêm phép thứ mười một mà quên
 * khai ở đây thì `tsc` ĐỎ — cùng lập luận với `LA_PHEP_HOP_LE` của `cotModel`.
 */
const KHONG_THAM_SO: Record<PhepLuat, boolean> = {
  truocHomNay: true,
  sauHomNay: true,
  lonHon: false,
  nhoHon: false,
  giua: false,
  bang: false,
  chua: false,
  rong: true,
  khongRong: true,
  oLoi: true,
}

/**
 * Thứ tự phép trong dropdown là thứ tự khai ở `KHONG_THAM_SO`, nên dropdown không thể thiếu phép.
 * Id phép là dữ liệu lưu trong cấu hình; chỉ nhãn được dịch.
 */
const DANH_SACH_PHEP = Object.keys(KHONG_THAM_SO) as PhepLuat[]

/** Đỏ cảnh báo — màu hay dùng nhất cho ô quá hạn, đỡ người dùng một bước gõ. */
const MAU_MAC_DINH = '#d92d20'

interface Props {
  cauHinh: CauHinhCot
  /**
   * Tên cột (ô hàng đầu) của mọi bảng trong trang — để cảnh báo luật trỏ hụt.
   *
   * `null` = CHƯA BIẾT (chưa có editor nào chạy qua `cotDecorations`): không
   * cảnh báo gì, vì luật vẫn có thể đang trỏ đúng. Mảng rỗng = biết chắc trang
   * không có cột nào, lúc đó cảnh báo mới có căn cứ.
   */
  tenCotTrongTrang: string[] | null
  /**
   * `true` khi `cauHinh` chứa thứ bản này KHÔNG hiểu (do bản mới hơn đặt —
   * xem `demMucBiBo`). `setCauHinhCot` đã từ chối ghi ở tầng dưới, nhưng
   * nếu panel không nói gì thì mỗi phím gõ vẫn gọi `onGhi`, `handleGhiCauHinhCot`
   * lại nhận `'phien-ban-moi'` và bắn MỘT TOAST MỖI PHÍM (gõ "Trạng thái" ra 10
   * toast xếp chồng) trong khi ô nhập đứng im không rõ vì sao. `biKhoa` khoá cả
   * cụm này NGAY TRONG UI — ô nhập/nút `disabled`, kèm một dòng giải thích —
   * nên người dùng không còn cách nào gọi tới `onGhi` trong khi đang khoá.
   */
  biKhoa: boolean
  /**
   * Ghi ĐÈ lên cấu hình của bản mới hơn — đường thoát duy nhất khỏi `biKhoa`.
   *
   * Tách khỏi `onGhi` chứ không thêm cờ: hai lời gọi này có hệ quả khác hẳn
   * nhau (một cái bị chốt chặn, một cái xoá vĩnh viễn phần không đọc được),
   * nên chúng phải là hai cái tên khác nhau ở mọi tầng.
   *
   * Panel gửi lên CHÍNH `cauHinh` nó đang hiển thị. Đó là bản đã qua
   * `parseCauHinhCot` khoan dung, tức là đã mất phần bản mới hơn đặt — và đó
   * đúng là thứ người dùng vừa xác nhận đánh đổi.
   */
  onGhiDe: (cauHinh: CauHinhCot) => void
  onGhi: (cauHinh: CauHinhCot) => void
  onLoi: (message: string) => void
}

/**
 * Câu giải thích trạng thái khoá — CHỈ vẽ MỘT LẦN ở đây, dù `CotLuaChonNhom`
 * cũng nhận `biKhoa` và cũng khoá theo đúng lý do này: `CotLuaChonNhom` LUÔN
 * được render bên trong panel này (cùng một `.cot-panel`), nên một dải thông
 * báo chung là đủ cho cả hai cụm. Từng có bản mỗi cụm tự vẽ một dải — người
 * dùng đọc y hệt một câu hai lần cách nhau vài dòng, trông như lỗi render.
 *
 * EXPORT vì `App.tsx` dùng ĐÚNG câu này cho toast `'phien-ban-moi'` — hai mặt
 * UI của cùng một trạng thái phải nói cùng một câu. Đổi câu chữ thì sửa Ở ĐÂY,
 * không nhân bản sang `CotLuaChonNhom` hay chép literal vào `App.tsx`.
 */
export function THONG_DIEP_BI_KHOA(): string {
  return t('khung.cot.biKhoa')
}

/** Bản nháp mã màu đang gõ. Một ô duy nhất: chỉ một ô được focus mỗi lúc, nên
 *  không cần map theo index (và không có mục nào sót lại khi luật bị xoá). */
interface NhapMau {
  index: number
  text: string
}

export default function CauHinhCotPanel({
  cauHinh,
  tenCotTrongTrang,
  biKhoa,
  onGhi,
  onGhiDe,
  onLoi,
}: Props) {
  const [nhap, setNhap] = useState<NhapMau | null>(null)
  // Xác nhận hai bước INLINE, không `window.confirm` — cùng khuôn `TrashModal`
  // và `CategoryTabs`: dialog của trình duyệt chặn cả trang và không theo được
  // theme. Không giữ trong `NhapMau` vì hai thứ không liên quan gì nhau.
  const [dangXacNhanGhiDe, setDangXacNhanGhiDe] = useState(false)
  // Nhãn cụm nằm ở div bên cạnh, không bọc nội dung — `aria-labelledby` là cách
  // duy nhất nối nó vào nhóm mà không phải lặp lại chuỗi (cùng khuôn `nhanId`
  // của công tắc công khai trong `SharePopover`).
  const nhanId = useId()

  const coTrongTrang =
    tenCotTrongTrang === null ? null : new Set(tenCotTrongTrang.map(chuanHoaTenCot))
  const day = cauHinh.luat.length >= MAX_LUAT

  function suaLuat(index: number, patch: Partial<LuatMau>): void {
    onGhi({
      ...cauHinh,
      luat: cauHinh.luat.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    })
  }

  /**
   * Tiêu thụ bản nháp mã màu của dòng `index`.
   *
   * Không có bản nháp thì KHÔNG ghi gì: `onBlur` chạy vô điều kiện, nên chỉ bấm
   * vào ô rồi bấm ra ngoài mà cũng ghi là sinh một lượt CRDT không đổi gì (và
   * quay ngược màu nếu máy khác vừa sửa) — đúng cơ chế cờ `daGo` của ô hex màu
   * chủ đạo trong `SharePopover`.
   */
  function ápMauTuNhap(index: number, luat: LuatMau): void {
    if (nhap === null || nhap.index !== index) return
    const value = nhap.text.trim().toLowerCase()
    // Dọn bản nháp NGAY, trước mọi nhánh return: giữ lại thì lượt blur kế tiếp
    // (kể cả chỉ bấm vào ô rồi bấm ra) lại bắn đúng toast người dùng đã bỏ qua.
    // Dọn cũng là cách trả ô về màu đang lưu — ô đọc `luat.mau` khi không nháp,
    // nên không bao giờ hiện TRỐNG.
    setNhap(null)
    if (!laMauCotHopLe(value)) {
      onLoi(t('khung.cot.loiMaMau'))
      return
    }
    // Gõ lại đúng màu đang lưu thì không có gì để ghi. So bản đã hạ chữ thường
    // vì `laMauCotHopLe` dùng cờ `i` — `#D92D20` cũng hợp lệ và cũng tới được đây.
    if (value === luat.mau.toLowerCase()) return
    suaLuat(index, { mau: value })
  }

  return (
    <div className="cot-panel" data-testid="cot-panel" role="group" aria-labelledby={nhanId}>
      <div className="cot-panel-label" id={nhanId}>
        {t('khung.cot.ten')}
      </div>

      {biKhoa && (
        <div className="cot-khoa">
          <p className="share-note" data-testid="cot-bi-khoa">
            {THONG_DIEP_BI_KHOA()}
          </p>
          {dangXacNhanGhiDe ? (
            <>
              <p className="share-note cot-khoa-canh-bao">
                {t('khung.cot.ghiDeCanhBao')}
              </p>
              <div className="cot-khoa-nut">
                <button
                  type="button"
                  className="cot-them-luat cot-khoa-ghi-de"
                  data-testid="cot-ghi-de-xac-nhan"
                  onClick={() => {
                    setDangXacNhanGhiDe(false)
                    onGhiDe(cauHinh)
                  }}
                >
                  {t('khung.cot.ghiDeXacNhan')}
                </button>
                <button
                  type="button"
                  className="cot-them-luat"
                  data-testid="cot-ghi-de-huy"
                  onClick={() => setDangXacNhanGhiDe(false)}
                >
                  {t('khung.cot.ghiDeHuy')}
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="cot-them-luat"
              data-testid="cot-ghi-de"
              onClick={() => setDangXacNhanGhiDe(true)}
            >
              {t('khung.cot.ghiDe')}
            </button>
          )}
        </div>
      )}

      {cauHinh.luat.length === 0 && (
        <p className="share-note" data-testid="cot-trong">
          {t('khung.cot.chuaCoLuat')}
        </p>
      )}

      {cauHinh.luat.map((luat, index) => (
        // `key` theo index: luật không có id, và danh sách chỉ đổi ở đầu bên
        // trên (thêm vào cuối / xoá một dòng) rồi chảy ngược xuống thành prop
        // mới — không có thao tác sắp xếp lại nào trong panel này.
        <div
          className="cot-luat-dong"
          data-testid="cot-luat-dong"
          key={index}
          // Nhóm có tên: mọi dòng luật dùng chung một bộ nhãn ô ("Tên cột",
          // "Điều kiện"…), nên đọc bằng trình đọc màn hình mà không có tên
          // nhóm thì không phân biệt được đang ở luật nào.
          role="group"
          aria-label={t('khung.cot.luatAria', { n: index + 1 })}
        >
          <input
            className="cot-ten-cot"
            data-testid="cot-ten-cot"
            aria-label={t('khung.cot.tenCot')}
            type="text"
            maxLength={MAX_KY_TU}
            value={luat.cot}
            placeholder={t('khung.cot.tenCot')}
            disabled={biKhoa}
            onChange={(e) => suaLuat(index, { cot: e.currentTarget.value })}
          />

          <select
            className="cot-phep"
            data-testid="cot-phep"
            aria-label={t('khung.cot.dieuKien')}
            value={luat.phep}
            disabled={biKhoa}
            onChange={(e) => suaLuat(index, { phep: e.currentTarget.value as PhepLuat })}
          >
            {DANH_SACH_PHEP.map((phep) => (
              <option key={phep} value={phep}>
                {t(`khung.cot.phep.${phep}`)}
              </option>
            ))}
          </select>

          {!KHONG_THAM_SO[luat.phep] && (
            <input
              className="cot-gia-tri"
              data-testid="cot-gia-tri"
              aria-label={t('khung.cot.giaTriSoSanh')}
              type="text"
              maxLength={MAX_KY_TU}
              placeholder={luat.phep === 'giua' ? t('khung.cot.tu') : t('khung.cot.giaTri')}
              value={luat.giaTri}
              disabled={biKhoa}
              onChange={(e) => suaLuat(index, { giaTri: e.currentTarget.value })}
            />
          )}

          {/* Đổi phép KHÔNG dọn `giaTri`/`giaTri2` — CHỦ ĐÍCH, đừng "dọn cho
              sạch": đổi điều kiện qua lại để thử là thao tác tự nhiên nhất khi
              dùng tính năng này, và xoá tham số ở bước áp chót làm mất thứ
              người dùng đã gõ mà không một dòng nào báo. Tham số mồ côi vô hại:
              `tinhMauO` chỉ đọc tham số mà phép hiện tại cần. */}
          {luat.phep === 'giua' && (
            <input
              className="cot-gia-tri"
              data-testid="cot-gia-tri-2"
              aria-label={t('khung.cot.giaTriThuHai')}
              type="text"
              maxLength={MAX_KY_TU}
              placeholder={t('khung.cot.den')}
              value={luat.giaTri2}
              disabled={biKhoa}
              onChange={(e) => suaLuat(index, { giaTri2: e.currentTarget.value })}
            />
          )}

          <input
            className="cot-mau-hex"
            data-testid="cot-mau-hex"
            aria-label={t('khung.cot.maMau')}
            type="text"
            value={nhap !== null && nhap.index === index ? nhap.text : luat.mau}
            disabled={biKhoa}
            onChange={(e) => setNhap({ index, text: e.currentTarget.value })}
            onBlur={() => ápMauTuNhap(index, luat)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') ápMauTuNhap(index, luat)
            }}
          />

          <span
            className="cot-xem-truoc"
            data-testid="cot-xem-truoc"
            // Thuần thị giác: nội dung "Aa" không mang thông tin nào mà ô mã
            // màu bên cạnh chưa nói ra.
            aria-hidden="true"
            // Xem trước đọc `luat.mau` (màu ĐANG ÁP), không đọc bản nháp: nó là
            // ô đối chiếu, phải khớp với thứ bảng đang thật sự hiển thị.
            //
            // Nhánh tô chữ vẽ trên nền TRẮNG CỐ ĐỊNH, không để nền panel chảy
            // qua: trang công khai kiểu tài liệu khoá nền sáng bất kể chủ đề
            // người xem, nên chủ trang soạn ở chế độ tối mà xem trước cũng tối
            // thì màu chữ sáng trông rất rõ ở đây rồi biến mất trên `/p/`.
            style={
              luat.to === 'chu'
                ? { color: luat.mau, backgroundColor: NEN_CONG_KHAI_SANG }
                : { backgroundColor: luat.mau, color: chuTuongPhan(luat.mau) }
            }
          >
            Aa
          </span>

          <select
            className="cot-to"
            data-testid="cot-to"
            aria-label={t('khung.cot.toNenHayChu')}
            value={luat.to}
            disabled={biKhoa}
            onChange={(e) => suaLuat(index, { to: e.currentTarget.value === 'chu' ? 'chu' : 'nen' })}
          >
            <option value="nen">{t('khung.cot.nen')}</option>
            <option value="chu">{t('khung.cot.chu')}</option>
          </select>

          <button
            type="button"
            className="cot-xoa-luat"
            data-testid="cot-xoa-luat"
            aria-label={t('khung.cot.xoaLuatAria', { n: index + 1 })}
            disabled={biKhoa}
            onClick={() =>
              onGhi({ ...cauHinh, luat: cauHinh.luat.filter((_, i) => i !== index) })
            }
          >
            {t('khung.cot.xoa')}
          </button>

          {/* Chỉ cảnh báo khi BIẾT trang có những cột nào (`coTrongTrang !==
              null`) và luật đã điền tên cột: luật vừa thêm chưa kịp gõ tên là
              trạng thái đang soạn, không phải trỏ hụt. */}
          {coTrongTrang !== null &&
            luat.cot.trim() !== '' &&
            !coTrongTrang.has(chuanHoaTenCot(luat.cot)) && (
              <span className="cot-khong-khop" data-testid="cot-khong-khop">
                {THONG_DIEP_KHONG_KHOP()}
              </span>
            )}

          {/* CHỈ cảnh báo cho nhánh tô chữ: tô nền đã có `chuTuongPhan` đảo màu
              chữ nên không bao giờ vô hình. Ô xem trước bên trên đã vẽ trên nền
              trắng, nhưng nó nhỏ và người dùng dễ bỏ qua — dòng này nói thẳng
              hậu quả ở nơi họ không nhìn thấy được. */}
          {luat.to === 'chu' && !laChuDocDuocTrenNenSang(luat.mau) && (
            <span className="cot-chu-mo" data-testid="cot-chu-mo">
              {t('khung.cot.chuMo')}
            </span>
          )}
        </div>
      ))}

      <button
        type="button"
        className="cot-them-luat"
        data-testid="cot-them-luat"
        disabled={day || biKhoa}
        onClick={() =>
          onGhi({
            ...cauHinh,
            luat: [
              ...cauHinh.luat,
              // `khongRong` chứ KHÔNG `bang`: `bang` với `giaTri` rỗng khớp mọi
              // ô rỗng của cột, nên vừa gõ xong tên cột là màu nhảy ra ở các ô
              // trống, trước cả khi người dùng kịp khai điều kiện.
              { cot: '', phep: 'khongRong', giaTri: '', giaTri2: '', mau: MAU_MAC_DINH, to: 'nen' },
            ],
          })
        }
      >
        {t('khung.cot.themLuat')}
      </button>

      {day && (
        <p className="share-note" data-testid="cot-day">
          {t('khung.cot.day', { n: MAX_LUAT })}
        </p>
      )}

      <CotLuaChonNhom
        cauHinh={cauHinh}
        tenCotTrongTrang={tenCotTrongTrang}
        biKhoa={biKhoa}
        onGhi={onGhi}
      />
    </div>
  )
}
