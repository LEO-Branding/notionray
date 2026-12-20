import { useEffect, useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import type { PageMeta } from '../collab/workspace'
import { t } from '../i18n/dich'
import { prepareSearchEntries, searchPrepared, type SearchHit } from '../utils/searchPages'
import { SearchResultsSkeleton } from './Skeleton'
import EmptyState from './EmptyState'
import { ArtNoResults } from './emptyStateArt'

interface SearchModalProps {
  open: boolean
  pages: readonly PageMeta[]
  getPageText: (pageId: string) => Promise<string>
  onSelectPage: (pageId: string) => void
  onClose: () => void
}

function Snippet({ hit }: { hit: SearchHit }) {
  // Guard bổ sung `matchStart >= snippet.length`: với nội
  // dung Hangul/kana có dakuten, matchStart có thể vượt quá độ dài snippet do
  // lệch tọa độ NFD — slice ra ngoài biên không crash nhưng cho highlight sai,
  // nên loại bỏ luôn thay vì hiện mark rỗng/lệch.
  if (hit.snippet === '' || hit.matchStart < 0 || hit.matchStart >= hit.snippet.length) return null
  const truoc = hit.snippet.slice(0, hit.matchStart)
  const khop = hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength)
  const sau = hit.snippet.slice(hit.matchStart + hit.matchLength)
  return (
    <span className="search-snippet">
      {truoc}
      <mark>{khop}</mark>
      {sau}
    </span>
  )
}

export default function SearchModal({ open, pages, getPageText, onSelectPage, onClose }: SearchModalProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  // Trên nền CRDT, `pages` chỉ mang PageMeta (không có `blocks`) — văn bản của
  // từng trang phải nạp BẤT ĐỒNG BỘ qua `getPageText` (mở Y.Doc của trang đó).
  // `bodies === null` = đang nạp. Nạp lại MỖI lần [pages] đổi (trang mới/xoá/
  // đổi tên) — modal chỉ mở trong thời gian ngắn nên chi phí này chấp nhận được.
  const [bodies, setBodies] = useState<Map<string, string> | null>(null)
  // true khi ÍT NHẤT MỘT trang nạp lỗi (vd readPageBlocks throw vì server chưa
  // kịp đồng bộ) — allSettled thay vì Promise.all: một trang lỗi không được
  // kéo sập luôn kết quả tìm kiếm của những trang nạp thành công.
  const [loadError, setLoadError] = useState(false)
  useEffect(() => {
    // Root LUÔN mounted (App render vô điều kiện) — không nạp khi đóng,
    // kẻo mở Y.Doc của mọi trang mỗi lần [pages]/[getPageText] đổi identity
    // trong lúc modal còn ẩn.
    if (!open) return
    let live = true
    setBodies(null)
    setLoadError(false)
    void (async () => {
      const results = await Promise.allSettled(
        pages.map(async (p) => [p.id, await getPageText(p.id)] as const),
      )
      if (!live) return
      const entries = new Map<string, string>()
      let hasError = false
      for (const r of results) {
        if (r.status === 'fulfilled') entries.set(r.value[0], r.value[1])
        else hasError = true
      }
      // Không để kẹt "Đang nạp…" vĩnh viễn khi có trang lỗi: luôn set bodies
      // (dù có thể thiếu vài trang) để dangNap chuyển false, kèm banner báo lỗi.
      setBodies(entries)
      if (hasError) {
        console.error('[SearchModal] Could not load the content of some pages.')
        setLoadError(true)
      }
    })()
    return () => {
      live = false
    }
  }, [open, pages, getPageText])

  // Đóng modal = trạng thái về như unmount cũ: query/bodies không được sống
  // qua lần mở sau (hành vi cũ do conditional-mount tạo ra, giữ nguyên) —
  // NHƯNG không được reset ĐỒNG BỘ ngay khi `open` chuyển false: Radix
  // Presence giữ Dialog.Content sống thêm ~180ms (--motion-base) để chạy
  // hoạt ảnh đóng `modal-pop-out` (App.css), nên reset ngay lập tức làm
  // người dùng thấy ô tìm kiếm trống trơn và kết quả biến mất TRƯỚC khi hộp
  // kịp mờ. Hai đường ra như ToastHost.tsx: onAnimationEnd lọc đúng tên hoạt
  // ảnh (đường thật) trên <Dialog.Content> bên dưới + fallback setTimeout ở
  // đây (đường jsdom/tab ẩn không chạy CSS animation — 400ms = --motion-base
  // 180ms + dư an toàn, đổi token nhớ đổi cả đây). Cleanup của effect này tự
  // huỷ timer nếu `open` bật lại trước khi timer nổ.
  useEffect(() => {
    if (open) return
    const timer = setTimeout(resetSauKhiDong, 400)
    return () => clearTimeout(timer)
  }, [open])

  function resetSauKhiDong() {
    setQuery('')
    setActiveIndex(0)
    setBodies(null)
    setLoadError(false)
  }

  // Hai tầng memo: trích + chuẩn hóa theo [pages, bodies] MỘT lần;
  // mỗi phím gõ chỉ chạy phần so khớp chuỗi. Giữ NGUYÊN chất lượng tìm kiếm cũ
  // (chuẩn hoá bỏ dấu + xếp hạng tiêu đề + snippet highlight qua searchPages.ts)
  // thay vì hạ xuống so khớp chuỗi con đơn giản — đổi hành vi tìm kiếm đã có
  // test khoá (SearchModal.test.tsx) sẽ là một hồi quy.
  const prepared = useMemo(
    () => prepareSearchEntries(pages.map((p) => ({ id: p.id, title: p.title, body: bodies?.get(p.id) ?? '' }))),
    [pages, bodies],
  )
  const hits = useMemo(() => searchPrepared(prepared, query), [prepared, query])
  const active = Math.min(activeIndex, Math.max(0, hits.length - 1))
  const dangNap = bodies === null
  // Icon hiển thị trong kết quả — tra theo pageId, không đi qua `prepared` (chỉ
  // mang title/body cho việc so khớp chuỗi).
  const iconById = useMemo(() => new Map(pages.map((p) => [p.id, p.icon])), [pages])

  function chon(hit: SearchHit | undefined) {
    if (!hit) return
    onSelectPage(hit.pageId)
    onClose()
  }
  function handleKeyDown(event: React.KeyboardEvent) {
    // Escape do Radix Dialog tự lo (đóng qua onOpenChange → onClose bên dưới).
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, hits.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter') {
      // handleKeyDown gắn ở <div> cha nên bắt cả keydown bubble từ nút kết quả.
      // Khi focus đang ở một nút (sau khi Tab), `active` — chỉ đổi bằng ↑/↓ —
      // KHÔNG còn trỏ đúng thứ người dùng đang chọn. Nhường cho activation mặc
      // định của <button> (Enter → click → chon(hit) đúng nút đang focus).
      if ((event.target as HTMLElement).closest('.search-result-item')) return
      event.preventDefault()
      chon(hits[active])
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <Dialog.Overlay className="search-overlay" data-testid="search-overlay">
        {/* Không Portal — pattern "scrollable overlay" chính chủ của Radix:
            Content nằm TRONG Overlay để CSS flex-centering hiện có dùng lại
            nguyên vẹn (.search-overlay căn giữa .search-modal qua flex). */}
        <Dialog.Content
          className="search-modal"
          aria-label={t('khung.trang.timKiem.ten')}
          aria-describedby={undefined}
          onKeyDown={handleKeyDown}
          onAnimationEnd={(e) => {
            // Đường thật (trình duyệt thật): hoạt ảnh đóng `modal-pop-out`
            // (App.css) kết thúc thì reset ngay, không cần chờ hết fallback
            // 400ms ở effect phía trên — cùng cặp lý luận với ToastHost.tsx.
            if (e.animationName === 'modal-pop-out') resetSauKhiDong()
          }}
        >
          <Dialog.Title className="sr-only">{t('khung.trang.timKiem.ten')}</Dialog.Title>
          {/* autoFocus vẫn giữ làm lưới dự phòng jsdom — Radix FocusScope tự
              focus phần tử tabbable đầu tiên (chính input) khi Content mount.
              type="search" tự có role ngầm `searchbox` — không khai role thừa.
              onKeyDown chuyển lên <Dialog.Content> (thay vì gắn ở input): sau
              khi Tab ra khỏi input, focus rơi vào nút của kết quả — nếu chỉ
              gắn ở input thì ↑/↓ chết ngay khi đó. Event vẫn bubble từ input
              lên nên hành vi cũ không đổi, chỉ mở rộng thêm cho các phần tử con. */}
          <input
            autoFocus
            type="search"
            className="search-input"
            placeholder={t('khung.trang.timKiem.placeholder')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
          />
          {loadError && (
            <p className="search-load-error" role="status">
              {t('khung.trang.timKiem.loiTai')}
            </p>
          )}
          <ul className="search-results" role="listbox" aria-label={t('khung.trang.timKiem.ketQua')}>
            {hits.map((hit, i) => (
              <li key={hit.pageId} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={i === active ? 'search-result-item active' : 'search-result-item'}
                  onClick={() => chon(hit)}
                >
                  <span className="search-result-title">
                    {iconById.get(hit.pageId) !== undefined && (
                      <span className="page-icon">{iconById.get(hit.pageId)}</span>
                    )}
                    {hit.title}
                  </span>
                  <Snippet hit={hit} />
                </button>
              </li>
            ))}
            {query.trim() !== '' && dangNap && hits.length === 0 && (
              /* Giữ <li> vì cha là <ul> — thả <div> vào đây là markup sai. */
              <li className="search-loading">
                <SearchResultsSkeleton />
              </li>
            )}
            {query.trim() !== '' && !dangNap && hits.length === 0 && (
              /* Giữ <li> vì cha là <ul>. */
              <li className="search-empty">
                <EmptyState
                  art={<ArtNoResults />}
                  title={t('khung.trang.timKiem.khongThay')}
                  description={t('khung.trang.timKiem.thuNgan')}
                  size="sm"
                />
              </li>
            )}
          </ul>
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Root>
  )
}
