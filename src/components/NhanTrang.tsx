import { useId, useState } from 'react'
import { chuanHoaMotNhan, khoaNhan, kiemTraNhan } from '../collab/nhan'
import { t } from '../i18n/dich'

interface NhanTrangProps {
  pageId: string
  /** Nhãn hiện có của trang — nguồn sự thật là PageMeta (không giữ bản sao). */
  nhan: readonly string[] | undefined
  /** Mọi nhãn trong kho (gợi ý datalist) — App tính bằng `tatCaNhan`. */
  goiY: readonly string[]
  /** Ghi TOÀN BỘ danh sách mới; `null` = trang không còn nhãn nào. */
  onSetNhan: (pageId: string, nhan: string[] | null) => void
  /** Bấm chip → App đặt `nhanDangLoc`. */
  onLocNhan: (nhan: string) => void
  /** Lỗi trần/trùng — App đẩy lên toast (`baoLoi`). */
  onLoi: (message: string) => void
  readOnly?: boolean
}

/**
 * Hàng chip nhãn dưới tiêu đề trang. Không giữ
 * state danh sách: mỗi thao tác tính mảng mới từ prop `nhan` rồi giao cho
 * App ghi — cùng nếp "không nháp cục bộ đè prop mới" để tránh ghi đè lên dữ liệu vừa tới.
 * Chỉ ô nhập là state (chuỗi đang gõ).
 */
export default function NhanTrang({ pageId, nhan, goiY, onSetNhan, onLocNhan, onLoi, readOnly = false }: NhanTrangProps) {
  const [nhap, setNhap] = useState('')
  // id DOM phải DUY NHẤT theo instance — hardcode "nhan-goi-y" vỡ ngay khi có
  // hơn một <NhanTrang> cùng lúc (đã lộ trong test render 2 lần, và là bẫy
  // thật cho split view sau này: hai <datalist> trùng id, trình duyệt chỉ
  // nhận một, ô nhập của cái còn lại mất gợi ý).
  const idGoiY = useId()
  const hienCo = nhan ?? []
  const khoaHienCo = new Set(hienCo.map(khoaNhan))
  const goiYConLai = goiY.filter((g) => !khoaHienCo.has(khoaNhan(g)))

  function them() {
    const m = chuanHoaMotNhan(nhap)
    if (m === '') return
    const trung = hienCo.find((n) => khoaNhan(n) === khoaNhan(m))
    if (trung !== undefined) {
      onLoi(t('khung.sidebar.nhan.trang', { nhan: trung }))
      return
    }
    const moi = [...hienCo, m]
    const loi = kiemTraNhan(moi)
    if (loi !== null) {
      onLoi(
        loi.ma === 'quaTranMang' || loi.ma === 'quaTranMuc'
          ? t(`khung.sidebar.nhan.loi.${loi.ma}`, { tran: loi.tran })
          : t(`khung.sidebar.nhan.loi.${loi.ma}`),
      )
      return
    }
    onSetNhan(pageId, moi)
    setNhap('')
  }

  function go(index: number) {
    const moi = hienCo.filter((_, i) => i !== index)
    onSetNhan(pageId, moi.length === 0 ? null : moi)
  }

  return (
    <div className="nhan-trang" data-testid="nhan-trang">
      {hienCo.map((n, i) => (
        <span key={`${khoaNhan(n)}`} className="nhan-chip">
          <button
            type="button"
            className="nhan-chip-ten"
            data-testid={`nhan-chip-${i}`}
            title={t('khung.sidebar.nhan.locTrang', { nhan: n })}
            onClick={() => onLocNhan(n)}
          >
            #{n}
          </button>
          {!readOnly && (
            <button
              type="button"
              className="nhan-chip-go"
              data-testid={`nhan-go-${i}`}
              aria-label={t('khung.sidebar.nhan.go', { nhan: n })}
              onClick={() => go(i)}
            >
              ✕
            </button>
          )}
        </span>
      ))}
      {!readOnly && (
        <>
          <input
            className="nhan-nhap"
            data-testid="nhan-nhap"
            list={idGoiY}
            placeholder={t('khung.sidebar.nhan.themPh')}
            aria-label={t('khung.sidebar.nhan.them')}
            value={nhap}
            onChange={(e) => setNhap(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                them()
              } else if (e.key === 'Escape') {
                setNhap('')
              }
            }}
          />
          <datalist id={idGoiY}>
            {goiYConLai.map((g) => <option key={khoaNhan(g)} value={g} />)}
          </datalist>
        </>
      )}
    </div>
  )
}
