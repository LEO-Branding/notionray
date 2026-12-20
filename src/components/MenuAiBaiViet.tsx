// src/components/MenuAiBaiViet.tsx
//
// Nút "AI bài viết" trên header trang blog — ba
// hành động prompt-đóng-gói trên hạ tầng AI sẵn có. Mọi logic nằm ở
// `src/ai/lenhBaiViet.ts` + `guiTaskNen.ts` (thuần, có test riêng); component
// này chỉ giữ state mở/bận, AbortController và vòng đời theo dõi task. CHỈ
// Main.tsx import file này (nó chạm `collab/baiBlog` kiểu và nhận hàm sync qua
// prop) — không được lọt vào đồ thị bundle công khai.
import { t } from '../i18n/dich'
import { useEffect, useRef, useState } from 'react'
import type { ApiBaiViet } from '../ai/apDungDanY'
import { dienSeo, docNoiDungTrang, lenDanY, toneCuaLoi, type GoiAiBaiViet, type ToneThongBao } from '../ai/lenhBaiViet'
import { guiTaskNen, type GuiTaskNenDeps } from '../ai/guiTaskNen'
import { dungPromptVietBai } from '../ai/promptVietBai'
import type { SeoBai } from '../collab/baiBlog'
import { useDongKhiBamNgoai } from './useDongKhiBamNgoai'

type HanhDong = 'dan_y' | 'viet' | 'seo'

interface MenuAiBaiVietProps {
  pageId: string
  tieuDe: string
  tuKhoa: readonly string[] | undefined
  /** `null` = Editor chưa đăng ký (đang tải chunk) → nút disabled, không ngõ cụt câm. */
  api: ApiBaiViet | null
  goiAi: GoiAiBaiViet
  guiTaskAi: GuiTaskNenDeps['guiTaskAi']
  theoDoiTaskAi: GuiTaskNenDeps['theoDoiTaskAi']
  onDienSeo: (pageId: string, seo: SeoBai) => void
  onThongBao: (message: string, tone: ToneThongBao) => void
  /** Gọi sau khi task nặng đã gửi thành công — Main làm mới chip. */
  onDaGuiTask: () => void
}

const KHOA_NHAN_BAN = {
  dan_y: 'khung.ai.menu.banDanY',
  seo: 'khung.ai.menu.banSeo',
  viet: 'khung.ai.menu.banViet',
} as const satisfies Record<HanhDong, string>

// Tooltip chuột khi bận: nhánh 'viet' cố ý KHÔNG mời dừng, khớp comment ở
// `bamNutChinh` (gửi task nền, không có gì để huỷ). CHỈ dùng cho `title` —
// KHÔNG đặt làm `aria-label`: nút đã có chữ hiển thị (`KHOA_NHAN_BAN`), mà
// `aria-label` ghi đè accessible name bằng chuỗi KHÁC chữ đó thì vỡ WCAG
// 2.5.3 "Label in Name" (người dùng Voice Control đọc chữ nhìn thấy sẽ không
// khớp tên, mất luôn đường dừng bằng giọng nói). `title` không ghi đè
// accessible name khi phần tử có chữ, nên an toàn.
const KHOA_TOOLTIP_BAN = {
  dan_y: 'khung.ai.menu.tipDanY',
  seo: 'khung.ai.menu.tipSeo',
  viet: 'khung.ai.menu.tipViet',
} as const satisfies Record<HanhDong, string>

function MenuAiBaiViet({
  pageId, tieuDe, tuKhoa, api, goiAi, guiTaskAi, theoDoiTaskAi, onDienSeo, onThongBao, onDaGuiTask,
}: MenuAiBaiVietProps) {
  const [mo, setMo] = useState(false)
  const [ban, setBan] = useState<HanhDong | null>(null)
  const goc = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  // Cùng lý do `daThaoRef`/`huyTheoDoiRef` trong Editor.tsx: promise gửi task
  // có thể resolve sau khi Main remount component này (key theo pageId).
  const daThaoRef = useRef(false)
  const huyTheoDoiRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    daThaoRef.current = false
    return () => {
      daThaoRef.current = true
      abortRef.current?.abort()
      huyTheoDoiRef.current?.()
      huyTheoDoiRef.current = null
    }
  }, [])

  useDongKhiBamNgoai(goc, mo, () => setMo(false))

  const baoNeuConSong = (message: string, tone: ToneThongBao): void => {
    if (!daThaoRef.current) onThongBao(message, tone)
  }

  async function chay(hanhDong: HanhDong): Promise<void> {
    if (api === null) return
    setMo(false)
    setBan(hanhDong)
    const ac = new AbortController()
    abortRef.current = ac
    try {
      if (hanhDong === 'dan_y') {
        await lenDanY({ goiAi, api, tieuDe, onThongBao: baoNeuConSong, signal: ac.signal })
      } else if (hanhDong === 'seo') {
        await dienSeo({
          goiAi, api, tieuDe, onThongBao: baoNeuConSong, signal: ac.signal,
          ghiSeo: (seo) => { if (!daThaoRef.current) onDienSeo(pageId, seo) },
        })
      } else {
        // Cùng cửa `docNoiDungTrang` như hai nhánh kia: nếu không, trang trắng
        // vẫn gửi được task (prompt khác rỗng nhờ thẻ <yeu_cau> nên guard
        // `prompt.length === 0` của server không đỡ) và worker ghi một
        // bài bịa từ hư không vào trang.
        const markdown = docNoiDungTrang(api, baoNeuConSong)
        if (markdown === null) return
        huyTheoDoiRef.current?.()
        huyTheoDoiRef.current = null
        huyTheoDoiRef.current = await guiTaskNen(pageId, dungPromptVietBai({ tieuDe, markdown, tuKhoa }), {
          guiTaskAi, theoDoiTaskAi, onThongBao: baoNeuConSong, daThao: () => daThaoRef.current,
        })
        if (huyTheoDoiRef.current !== null && !daThaoRef.current) onDaGuiTask()
      }
    } catch (error) {
      // Lưới cuối: `lenhBaiViet` hứa "luôn resolve" nhưng component không được
      // dựa vào lời hứa của module khác — điểm gọi là `void chay(...)` và app
      // không có handler `unhandledrejection`, nên một lỗi lọt ra khỏi đây là
      // biến mất hoàn toàn (nút quay bận rồi về idle, không toast).
      baoNeuConSong(
        error instanceof Error && error.message !== '' ? error.message : t('khung.ai.menu.thatBai'),
        toneCuaLoi(error),
      )
    } finally {
      abortRef.current = null
      if (!daThaoRef.current) setBan(null)
    }
  }

  function bamNutChinh(): void {
    if (ban !== null) {
      // Abort chỉ có nghĩa với 'dan_y'/'seo' — hai nhánh đó truyền `ac.signal`
      // cho `goiAi`. Nhánh 'viet' gửi task NỀN qua `guiTaskNen`, không nhận
      // signal nào, nên nút bị `disabled` suốt lúc gửi (không nhận click) —
      // nhãn "Đang gửi Agent…" cố ý KHÔNG mời dừng (không có nút để dừng
      // một task đã sang tay worker).
      abortRef.current?.abort()
      return
    }
    setMo((v) => !v)
  }

  return (
    <div className="menu-ai-bai-viet" ref={goc}>
      <button
        type="button"
        className="menu-ai-bai-viet__nut"
        data-testid="nut-ai-bai-viet"
        data-ban={ban ?? undefined}
        disabled={api === null || ban === 'viet'}
        {...(ban === null ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': mo } : {})}
        title={api === null ? t('khung.ai.menu.editorDangTai') : ban !== null ? t(KHOA_TOOLTIP_BAN[ban]) : t('khung.ai.menu.goiY')}
        onClick={bamNutChinh}
      >
        {ban === null ? t('khung.ai.menu.nut') : t(KHOA_NHAN_BAN[ban])}
      </button>
      {mo && (
        <div className="menu-ai-bai-viet__menu" role="menu" aria-label={t('khung.ai.menu.tieuDe')} data-testid="menu-ai-bai-viet">
          <button type="button" role="menuitem" data-testid="ai-len-dan-y" onClick={() => { void chay('dan_y') }}>
            {t('khung.ai.menu.lenDanY')}
          </button>
          <button type="button" role="menuitem" data-testid="ai-viet-day-du" onClick={() => { void chay('viet') }}>
            {t('khung.ai.menu.vietDayDu')}
          </button>
          <button type="button" role="menuitem" data-testid="ai-dien-seo" onClick={() => { void chay('seo') }}>
            {t('khung.ai.menu.dienSeo')}
          </button>
        </div>
      )}
    </div>
  )
}

export default MenuAiBaiViet
