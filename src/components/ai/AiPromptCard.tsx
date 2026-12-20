import { useRef, useState } from 'react'
import { t, tSo } from '../../i18n/dich'
import './AiPromptCard.css'

export interface AiPromptCardProps {
  cheDo: 'sinh' | 'sua' | 'nen'
  /** Tên block mất-mát trong vùng chọn (chỉ có nghĩa với 'sua'). Khác rỗng → card TỪ CHỐI. */
  matMat: string[]
  /**
   * Số block trong vùng chọn — CHỈ để hiển thị, chỉ có nghĩa với `cheDo='sua'`
   * (hai chế độ kia luôn truyền 0).
   *
   * Card không tự đếm được: lúc nó render thì `autoFocus` của textarea đã cướp
   * focus khỏi editor và trình duyệt đã bỏ vệt bôi đen, nên `window.getSelection()`
   * về rỗng (đo thật trên production). Con số phải được chụp ở
   * `Editor.moCardAi` TRƯỚC khi card tồn tại rồi truyền xuống.
   */
  soKhoi: number
  viTri: { top: number; left: number }
  /** Chạy một lượt AI: resolve = markdown trọn. Card tự cộng dồn token qua onToken. */
  onGui: (yeuCau: string, onToken: (text: string) => void, signal: AbortSignal) => Promise<string>
  /** Chỉ với cheDo='nen': gửi task nền rồi card tự đóng. */
  onGuiNen?: (yeuCau: string) => Promise<void>
  onChapNhan: (markdown: string) => void
  onDong: () => void
}

type TrangThai =
  | { buoc: 'nhap' }
  | { buoc: 'dangChay'; daNhan: string }
  | { buoc: 'coKetQua'; ketQua: string }
  /** `daNhan`: phần preview đã nhận được trước khi lỗi/đứt — rỗng nếu lỗi xảy
   *  ra trước token đầu tiên. Stream đứt giữa chừng GIỮ
   *  phần đã nhận, không ghi đè mất. */
  | { buoc: 'loi'; thongBao: string; daNhan: string }

export function AiPromptCard(props: AiPromptCardProps): JSX.Element {
  const { cheDo, matMat, soKhoi, viTri, onGui, onGuiNen, onChapNhan, onDong } = props
  const [yeuCau, setYeuCau] = useState('')
  const [trangThai, setTrangThai] = useState<TrangThai>({ buoc: 'nhap' })
  const controllerRef = useRef<AbortController | null>(null)
  // Theo dõi song song với `trangThai` (React state không đọc được đồng bộ
  // trong closure của `guiLuot`) — cần giá trị TƯƠI ngay trong nhánh `catch`
  // để không mất phần đã stream khi lỗi xảy ra giữa chừng.
  const daNhanRef = useRef('')
  // Cờ chặn setState sau khi card đã tự đóng (Esc/Huỷ → abort → onDong) —
  // Promise onGui reject sau đó với LoiAi('Đã dừng lượt AI.')
  // (hoặc AbortError thô nếu abort rất sớm), card phải nuốt, không setState.
  const daDongRef = useRef(false)

  function huyLuotDangChay() {
    controllerRef.current?.abort()
  }

  function dong() {
    if (daDongRef.current) return
    daDongRef.current = true
    huyLuotDangChay()
    onDong()
  }

  async function guiLuot() {
    if (cheDo === 'nen') {
      if (!onGuiNen) return
      // I3: khoá nút Gửi TRƯỚC await — không thì bấm đúp trong lúc onGuiNen
      // còn bay tạo HAI task viết bài (hai bài ghi vào cùng trang). Tái
      // dùng bước 'dangChay' sẵn có: nút Gửi biến mất (thay bằng Huỷ) cho
      // tới khi onGuiNen xong, không cần state riêng.
      setTrangThai({ buoc: 'dangChay', daNhan: '' })
      try {
        await onGuiNen(yeuCau)
      } catch {
        // onGuiNen (Editor.tsx) tự bắt lỗi nội bộ và báo qua toast riêng của
        // nó — LUÔN resolve theo hợp đồng hiện tại (xem comment tại
        // Editor.tsx nơi gọi). Nhánh này chỉ phòng hờ hợp đồng đổi trong
        // tương lai: đóng lặng lẽ thay vì hiện lỗi thứ hai đè lên toast đó.
      }
      dong()
      return
    }
    const controller = new AbortController()
    controllerRef.current = controller
    daNhanRef.current = ''
    setTrangThai({ buoc: 'dangChay', daNhan: '' })
    try {
      const ketQua = await onGui(
        yeuCau,
        (token) => {
          if (daDongRef.current) return
          daNhanRef.current += token
          setTrangThai((cu) => (cu.buoc === 'dangChay' ? { buoc: 'dangChay', daNhan: cu.daNhan + token } : cu))
        },
        controller.signal,
      )
      if (daDongRef.current) return
      // I2: stream xong nhưng KẾT QUẢ RỖNG — không vào 'coKetQua': ở chế độ
      // sửa, nút Chấp nhận sẽ thay trọn vùng chọn bằng rỗng, mất nội dung
      // im lặng (không có gì cảnh báo người dùng).
      if (ketQua.trim() === '') {
        // `daNhan: ''` chứ không phải `ketQua` — ketQua ở đây có thể toàn
        // khoảng trắng (trim() rỗng nhưng chuỗi khác ''), giữ nguyên sẽ vẽ
        // một khung preview trống trơn không có tác dụng gì.
        setTrangThai({ buoc: 'loi', thongBao: t('editor.ai.card.rong'), daNhan: '' })
        return
      }
      setTrangThai({ buoc: 'coKetQua', ketQua })
    } catch (error) {
      if (daDongRef.current) return
      const thongBao = error instanceof Error ? error.message : t('editor.ai.card.thatBai')
      setTrangThai({ buoc: 'loi', thongBao, daNhan: daNhanRef.current })
    }
  }

  function xuLyGui() {
    void guiLuot()
  }

  function xuLySinhLai() {
    setTrangThai({ buoc: 'nhap' })
  }

  function xuLyChapNhan() {
    if (trangThai.buoc === 'coKetQua') onChapNhan(trangThai.ketQua)
  }

  function xuLyPhimNhan(e: React.KeyboardEvent) {
    if (e.key === 'Escape') dong()
  }

  const tuChoi = cheDo === 'sua' && matMat.length > 0

  if (tuChoi) {
    return (
      <div className="ai-prompt-card" style={{ position: 'absolute', top: viTri.top, left: viTri.left }} onKeyDown={xuLyPhimNhan}>
        <p className="ai-prompt-card__tu-choi">
          {t('editor.ai.card.matMatTruoc')}
          <strong>{matMat.join(', ')}</strong>
          {t('editor.ai.card.matMatSau')}
        </p>
        <div className="ai-prompt-card__actions">
          <button type="button" onClick={dong}>
            {t('editor.chung.dong')}
          </button>
        </div>
      </div>
    )
  }

  // Dòng duy nhất nói cho người dùng biết AI sắp đụng vào cái gì. Bắt buộc
  // phải có: mở card là vệt bôi đen biến mất (autoFocus lấy focus khỏi editor),
  // nên nếu card im lặng thì ba chế độ trông y hệt nhau — người dùng không
  // phân biệt nổi "sửa đoạn tôi vừa chọn" với "viết mới tại con trỏ".
  // Đơn vị là KHỐI chứ không phải chữ đã bôi đen: thao tác theo block (bôi nửa đoạn thì cả đoạn vào vùng sửa, giống Notion AI), và chữ
  // "khối" ở đây là chỗ duy nhất trong UI nói ra điều đó.
  const moTaCheDo =
    cheDo === 'sua'
      ? tSo('editor.ai.card.sua', soKhoi)
      : cheDo === 'nen'
        ? t('editor.ai.card.nen')
        : t('editor.ai.card.sinh')

  return (
    <div className="ai-prompt-card" style={{ position: 'absolute', top: viTri.top, left: viTri.left }} onKeyDown={xuLyPhimNhan}>
      <p className="ai-prompt-card__che-do">{moTaCheDo}</p>
      <textarea
        className="ai-prompt-card__textarea"
        autoFocus
        value={yeuCau}
        onChange={(e) => setYeuCau(e.target.value)}
      />
      {trangThai.buoc === 'dangChay' && (
        <div className="ai-prompt-card__preview">{trangThai.daNhan}</div>
      )}
      {trangThai.buoc === 'coKetQua' && (
        <div className="ai-prompt-card__preview">{trangThai.ketQua}</div>
      )}
      {trangThai.buoc === 'loi' && trangThai.daNhan !== '' && (
        <div className="ai-prompt-card__preview">{trangThai.daNhan}</div>
      )}
      {trangThai.buoc === 'loi' && <p className="ai-prompt-card__loi">{trangThai.thongBao}</p>}
      <div className="ai-prompt-card__actions">
        {trangThai.buoc === 'nhap' && (
          <button type="button" onClick={xuLyGui}>
            {t('editor.ai.card.gui')}
          </button>
        )}
        {trangThai.buoc === 'dangChay' && (
          <button type="button" onClick={dong}>
            {t('editor.chung.huy')}
          </button>
        )}
        {trangThai.buoc === 'coKetQua' && (
          <>
            <button type="button" onClick={xuLyChapNhan}>
              {t('editor.ai.card.chapNhan')}
            </button>
            <button type="button" onClick={xuLySinhLai}>
              {t('editor.ai.card.sinhLai')}
            </button>
            <button type="button" onClick={dong}>
              {t('editor.chung.huy')}
            </button>
          </>
        )}
        {trangThai.buoc === 'loi' && (
          <>
            <button type="button" onClick={xuLySinhLai}>
              {t('editor.ai.card.sinhLai')}
            </button>
            <button type="button" onClick={dong}>
              {t('editor.chung.huy')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
