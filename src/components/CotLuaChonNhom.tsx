import { useId } from 'react'
import {
  MAX_COT_LUA_CHON,
  MAX_KY_TU,
  MAX_LUA_CHON,
  type CauHinhCot,
  type CotLuaChon,
} from '../blocknote/cot/cotModel'
import { chuanHoaTenCot } from '../blocknote/cot/tenCot'
import { t } from '../i18n/dich'

/**
 * Khai danh sách lựa chọn của ô, theo tên cột.
 *
 * TÁCH KHỎI `CauHinhCotPanel` (đã 326 dòng): luật màu và danh sách lựa chọn là
 * hai khái niệm khác nhau, chỉ tình cờ lưu chung một field.
 *
 * CONTROLLED hoàn toàn, cùng lý do đã ghi ở `CauHinhCotPanel`: mọi thay đổi báo
 * lên qua `onGhi`, component KHÔNG giữ bản sao. Ở đây không có ngoại lệ nào
 * (không có ô mã màu), nên không có `useState` nào cả.
 *
 * MỘT ô nhập cho MỘT lựa chọn, không phải một ô "ngăn cách bằng dấu phẩy":
 * cách gộp không cho phép lựa chọn chứa dấu phẩy, không chặn được `MAX_KY_TU`
 * cho từng mục, và tách-rồi-ghép trên input controlled sinh lại đúng lớp bug
 * "ô nhập nuốt ký tự đang gõ" mà nợ A1 vừa trả.
 */

/**
 * Câu cảnh báo trỏ-hụt, DÙNG CHUNG với `CauHinhCotPanel` (import từ đây vì
 * chiều panel→nhóm đã có sẵn; chiều ngược là vòng import). Kiểm tay bắt được:
 * người dùng đọc nhãn toạ độ A/B/C xám phía trên bảng rồi khai "A" làm tên cột
 * — câu cũ "Không bảng nào trong trang có cột này" chính xác nhưng không nói
 * "cột" nghĩa là gì, nên phải chỉ thẳng hành động sửa. Đổi câu chữ thì sửa Ở
 * ĐÂY, không nhân bản literal về từng component.
 */
export function THONG_DIEP_KHONG_KHOP(): string {
  return t('khung.cot.khongKhop')
}

interface Props {
  cauHinh: CauHinhCot
  /** Tên cột của mọi bảng trong trang. `null` = CHƯA BIẾT → không cảnh báo gì. */
  tenCotTrongTrang: string[] | null
  /**
   * Xem docblock của cùng tên ở `CauHinhCotPanel.tsx` — cụm này khoá theo
   * ĐÚNG lý do đó, không phải một trạng thái khoá riêng.
   *
   * CỐ Ý KHÔNG tự vẽ dải thông báo khoá ở đây, dù VẪN `disabled` mọi ô nhập/
   * nút khi `biKhoa`: `CotLuaChonNhom` LUÔN được `CauHinhCotPanel` render bên
   * trong cùng một `.cot-panel`, và dải thông báo của `CauHinhCotPanel` đã phủ
   * cả hai cụm. Từng có bản vẽ HAI dải giống hệt nhau cách nhau vài dòng trong
   * cùng một panel rộng 20rem — đọc như lỗi render. ĐỪNG thêm dải ở đây "cho
   * đủ": nơi duy nhất cần sửa nếu thông điệp phải đổi là `CauHinhCotPanel.tsx`.
   */
  biKhoa: boolean
  onGhi: (cauHinh: CauHinhCot) => void
}

export default function CotLuaChonNhom({ cauHinh, tenCotTrongTrang, biKhoa, onGhi }: Props) {
  const nhanId = useId()
  const coTrongTrang =
    tenCotTrongTrang === null ? null : new Set(tenCotTrongTrang.map(chuanHoaTenCot))
  const dayCot = cauHinh.luaChon.length >= MAX_COT_LUA_CHON

  function ghiLuaChon(luaChon: CotLuaChon[]): void {
    onGhi({ ...cauHinh, luaChon })
  }

  function suaCot(index: number, patch: Partial<CotLuaChon>): void {
    ghiLuaChon(cauHinh.luaChon.map((c, i) => (i === index ? { ...c, ...patch } : c)))
  }

  function suaMuc(index: number, iMuc: number, value: string): void {
    suaCot(index, {
      luaChon: cauHinh.luaChon[index].luaChon.map((m, j) => (j === iMuc ? value : m)),
    })
  }

  return (
    <div className="cot-lua-chon-nhom" data-testid="cot-lua-chon-nhom" role="group" aria-labelledby={nhanId}>
      <div className="cot-panel-label" id={nhanId}>
        {t('khung.cot.nhom.ten')}
      </div>

      {cauHinh.luaChon.length === 0 && (
        <p className="share-note" data-testid="cot-lua-chon-trong">
          {t('khung.cot.nhom.chuaCo')}
        </p>
      )}

      {cauHinh.luaChon.map((cot, index) => {
        const dayMuc = cot.luaChon.length >= MAX_LUA_CHON
        return (
          // `key` theo index: cột không có id, và danh sách chỉ đổi ở đầu bên
          // trên (thêm vào cuối / xoá một dòng) rồi chảy ngược xuống thành prop
          // mới — không có thao tác sắp xếp lại nào trong cụm này.
          <div
            className="cot-lua-chon-dong"
            data-testid="cot-lua-chon-dong"
            key={index}
            role="group"
            aria-label={t('khung.cot.nhom.cotAria', { n: index + 1 })}
          >
            <input
              className="cot-ten-cot"
              data-testid="cot-lua-chon-ten-cot"
              aria-label={t('khung.cot.tenCot')}
              type="text"
              maxLength={MAX_KY_TU}
              placeholder={t('khung.cot.tenCot')}
              value={cot.cot}
              disabled={biKhoa}
              onChange={(e) => suaCot(index, { cot: e.currentTarget.value })}
            />

            <button
              type="button"
              className="cot-xoa-luat"
              data-testid="cot-xoa-cot-lua-chon"
              aria-label={t('khung.cot.nhom.xoaCotAria', { n: index + 1 })}
              disabled={biKhoa}
              onClick={() => ghiLuaChon(cauHinh.luaChon.filter((_, i) => i !== index))}
            >
              {t('khung.cot.nhom.xoaCot')}
            </button>

            {cot.luaChon.map((muc, iMuc) => (
              <div className="cot-muc-dong" key={iMuc}>
                <input
                  className="cot-gia-tri"
                  data-testid="cot-muc"
                  aria-label={t('khung.cot.nhom.mucAria', { muc: iMuc + 1, cot: index + 1 })}
                  type="text"
                  maxLength={MAX_KY_TU}
                  placeholder={t('khung.cot.giaTri')}
                  value={muc}
                  disabled={biKhoa}
                  onChange={(e) => suaMuc(index, iMuc, e.currentTarget.value)}
                />
                <button
                  type="button"
                  className="cot-xoa-muc"
                  data-testid="cot-xoa-muc"
                  aria-label={t('khung.cot.nhom.xoaMucAria', { muc: iMuc + 1, cot: index + 1 })}
                  disabled={biKhoa}
                  onClick={() =>
                    suaCot(index, { luaChon: cot.luaChon.filter((_, j) => j !== iMuc) })
                  }
                >
                  {t('khung.cot.xoa')}
                </button>
              </div>
            ))}

            <button
              type="button"
              className="cot-them-luat"
              data-testid="cot-them-muc"
              disabled={dayMuc || biKhoa}
              onClick={() => suaCot(index, { luaChon: [...cot.luaChon, ''] })}
            >
              {t('khung.cot.nhom.themMuc')}
            </button>

            {dayMuc && (
              <p className="share-note" data-testid="cot-muc-day">
                {t('khung.cot.nhom.mucDay', { n: MAX_LUA_CHON })}
              </p>
            )}

            {/* Chỉ cảnh báo khi BIẾT trang có những cột nào và cột đã điền tên:
                cột vừa thêm chưa kịp gõ tên là trạng thái đang soạn. */}
            {coTrongTrang !== null &&
              cot.cot.trim() !== '' &&
              !coTrongTrang.has(chuanHoaTenCot(cot.cot)) && (
                <span className="cot-khong-khop" data-testid="cot-lua-chon-khong-khop">
                  {THONG_DIEP_KHONG_KHOP()}
                </span>
              )}
          </div>
        )
      })}

      <button
        type="button"
        className="cot-them-luat"
        data-testid="cot-them-cot-lua-chon"
        disabled={dayCot || biKhoa}
        // Kèm sẵn MỘT mục rỗng: cột không có mục nào thì không có chỗ nào để gõ,
        // và người dùng phải đoán ra là còn một nút nữa phải bấm.
        onClick={() => ghiLuaChon([...cauHinh.luaChon, { cot: '', luaChon: [''] }])}
      >
        {t('khung.cot.nhom.themCot')}
      </button>

      {dayCot && (
        <p className="share-note" data-testid="cot-lua-chon-day">
          {t('khung.cot.nhom.cotDay', { n: MAX_COT_LUA_CHON })}
        </p>
      )}
    </div>
  )
}
