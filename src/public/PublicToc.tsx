import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useHeadings, type Heading } from './useHeadings'
import { t } from '../i18n/dich'

/** Thụt lề tối đa 3 bậc: BlockNote cho tới cấp 6, nhưng mục lục rộng 240px mà
 * thụt 6 bậc thì chữ chỉ còn vài ký tự mỗi dòng. */
const MAX_INDENT_LEVEL = 3

/**
 * Tìm block theo id.
 *
 * Duyệt tay thay vì `querySelector('[data-id="…"]')`: id lắp thẳng vào selector
 * phải được escape, mà `CSS.escape` KHÔNG tồn tại trong jsdom (đã đo) — dùng nó
 * là mọi test của mục lục chết bằng TypeError. So sánh `dataset.id` cũng miễn
 * nhiễm hoàn toàn với ký tự đặc biệt trong id.
 */
function findBlock(id: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>('[data-id]')) {
    if (el.dataset.id === id) return el
  }
  return null
}

function scrollToBlock(id: string): void {
  findBlock(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/**
 * Ghi id mục đang xem vào URL mà KHÔNG đẻ entry history mới.
 *
 * `location.hash = id` đẩy một entry history mới mỗi lần gọi — đọc bài dài rồi
 * bấm qua nhiều mục xong bấm Back thì phải bấm hàng chục lần mới rời được
 * trang. `history.replaceState` sửa entry hiện tại nên URL vẫn đổi (copy link
 * vẫn đúng chỗ) mà không rác history. Fallback gán thẳng `location.hash` phòng
 * môi trường không có `history.replaceState`.
 */
function setHashInPlace(id: string): void {
  if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
    history.replaceState(null, '', '#' + id)
  } else {
    location.hash = id
  }
}

interface TocListProps {
  headings: readonly Heading[]
  activeId: string | null
  onSelect: (id: string) => void
}

function TocList({ headings, activeId, onSelect }: TocListProps) {
  return (
    <ul className="public-toc-list">
      {headings.map((h) => (
        <li key={h.id}>
          <button
            type="button"
            className="public-toc-item"
            data-level={Math.min(h.level, MAX_INDENT_LEVEL)}
            // aria-current cho screen reader biết đang đọc tới đâu — thông tin
            // này chỉ có màu sắc thì người dùng screen reader mất hẳn.
            aria-current={h.id === activeId ? 'true' : undefined}
            // aria-label lặp lại `h.text` KHÔNG thừa: ở dải rail (≥1024px, chưa
            // hover) `.public-toc-text` bị `display: none`, mà phần tử ẩn kiểu
            // đó không góp vào accessible name — thiếu aria-label thì mỗi mục
            // chỉ còn là một nút không tên với screen reader.
            aria-label={h.text}
            onClick={() => onSelect(h.id)}
          >
            {/* Hai hình thái của CÙNG một nút, CSS chọn cái nào hiện (xem
                App.css): gạch ngang khi rail thu gọn, chữ khi rail nở hoặc khi
                đang ở lớp phủ mobile. Tách thành hai nút riêng là tách luôn
                thứ tự tab và trạng thái focus làm đôi. */}
            <span className="public-toc-dash" aria-hidden="true" />
            <span className="public-toc-text">{h.text}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Mục lục tự động của trang công khai.
 *
 * Hai hình thái, cắt theo CSS tại 1024px (xem App.css):
 *  - ≥1024px: dải gạch cố định ở lề phải, hover/focus mới nở thành danh sách chữ.
 *  - <1024px: nút nổi mở lớp phủ.
 * Cả hai cùng render; CSS quyết định cái nào hiện. Làm vậy để không phải đọc
 * kích thước cửa sổ bằng JS (một nguồn lệch trạng thái khi người dùng đổi cỡ
 * cửa sổ hoặc xoay máy).
 *
 * Rail nở/thu HOÀN TOÀN bằng CSS (`:hover`, `:focus-within`) — không có state
 * React nào cho việc đó, và cũng không lưu tuỳ chọn nào: dải gạch đã là hình
 * thái thu gọn thường trực, nên một trạng thái "ghim mở" nữa chỉ là thứ để
 * người đọc lỡ tay bật rồi không biết tắt ở đâu.
 */
export default function PublicToc({ contentRef }: { contentRef: RefObject<HTMLElement | null> }) {
  const headings = useHeadings(contentRef)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const didJumpToHash = useRef(false)
  // Hash CHỤP MỘT LẦN lúc mount, không đọc lại `location.hash` ở các lượt sau:
  // người đọc bấm một mục thì `setHashInPlace` ghi hash mới, và nếu heading còn
  // tới thêm một nhịp ngay sau đó thì effect dưới sẽ cuộn theo hash mới ấy —
  // cướp quyền điều khiển. Chụp một lần nên deep-link chỉ bám đúng ý định lúc
  // mở trang.
  //
  // Hash tới từ URL, mà URL trang CÔNG KHAI thì ai cũng gõ/sửa được —
  // `decodeURIComponent` ném URIError với chuỗi phần trăm hỏng (vd `#%zz`).
  // Hash hỏng coi như không có, KHÔNG được để lỗi làm trắng trang của người xem
  // hoàn toàn không liên quan tới lỗi đó.
  const [initialHash] = useState(() => {
    try {
      return decodeURIComponent(location.hash.slice(1))
    } catch {
      return ''
    }
  })
  // Phần tử giữ focus trước khi mở lớp phủ (thường là FAB) — trả lại khi đóng.
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const closeButtonRef = useRef<HTMLButtonElement | null>(null)

  // Cuộn tới mục ghi trong hash khi mở trang (link chia sẻ tới một phần bài).
  // Chỉ cuộn MỘT lần: những lần cập nhật heading sau đó là do người đọc đang
  // thao tác, kéo họ về đầu bài lúc ấy là cướp quyền điều khiển.
  useEffect(() => {
    if (didJumpToHash.current || initialHash === '' || headings.length === 0) return
    const target = findBlock(initialHash)
    // KHÔNG khoá guard khi chưa cuộn được. `Editor` nạp bằng `lazy()` và
    // MutationObserver bắn nhiều nhịp trong lúc ProseMirror dựng cây (xem
    // useHeadings.ts), nên đợt heading đầu tiên có thể chưa chứa mục mà hash
    // trỏ tới. Khoá sớm là link chia sẻ tới một mục nằm cuối bài không bao giờ
    // cuộn tới đâu cả, im lặng — mà đó đúng là công dụng chính của tính năng.
    // Mục tiêu không bao giờ xuất hiện (heading đã bị xoá khỏi bài sau khi
    // link được chia sẻ) thì effect chỉ chạy lại theo mỗi lượt `headings` đổi,
    // và `headings` đứng yên ngay khi cây dựng xong.
    if (target === null) return
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    didJumpToHash.current = true
  }, [headings, initialHash])

  // Scroll-spy: mục nào đang trong khung nhìn thì sáng lên trong mục lục.
  useEffect(() => {
    if (headings.length === 0) return
    // jsdom không cài IntersectionObserver. Vắng nó thì mục lục vẫn bấm/cuộn
    // được, chỉ mất phần tô sáng — không đáng để crash cả trang.
    if (typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting)
        if (visible.length === 0) return
        const topmost = visible.reduce((a, b) =>
          a.boundingClientRect.top <= b.boundingClientRect.top ? a : b,
        )
        const id = (topmost.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id
        if (id !== undefined) setActiveId(id)
      },
      // Dải hẹp gần đỉnh khung nhìn: mục "đang đọc" là mục vừa trôi qua đầu
      // màn hình, không phải mục nằm giữa.
      { rootMargin: '0px 0px -70% 0px' },
    )
    for (const h of headings) {
      const el = findBlock(h.id)
      if (el !== null) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [headings])

  // Esc đóng lớp phủ.
  useEffect(() => {
    if (!sheetOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [sheetOpen])

  // Focus khi mở/đóng lớp phủ. KHÔNG dựng focus trap đầy đủ (Tab vòng trong
  // sheet) — chi phí không xứng với một lớp phủ chỉ chứa vài mục bấm được, và
  // `aria-modal="true"` đã bị BỎ ở dưới đúng vì lý do này: khai `aria-modal`
  // mà không chặn Tab thoát ra ngoài là hứa với trợ năng một điều không đúng,
  // còn tệ hơn không khai gì cả. Vẫn làm hai việc rẻ và đúng: đưa focus vào
  // nút đóng khi mở, trả focus về nút đã kích hoạt (FAB) khi đóng.
  useEffect(() => {
    if (!sheetOpen) return
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButtonRef.current?.focus()
    return () => {
      const previous = previousFocusRef.current
      if (previous !== null && document.contains(previous)) previous.focus()
    }
  }, [sheetOpen])

  // Người đọc vừa tự chọn chỗ muốn tới thì deep-link hết phận sự: khoá guard để
  // nhịp heading tới muộn không kéo họ về mục ghi trong hash lúc mở trang.
  const selectFromRail = useCallback((id: string) => {
    didJumpToHash.current = true
    scrollToBlock(id)
    setHashInPlace(id)
  }, [])

  const selectFromSheet = useCallback((id: string) => {
    didJumpToHash.current = true
    scrollToBlock(id)
    setHashInPlace(id)
    setSheetOpen(false)
  }, [])

  // Bài không có heading nào thì mục lục rỗng là nhiễu thuần tuý.
  if (headings.length === 0) return null

  return (
    <>
      <nav className="public-toc" data-testid="public-toc" aria-label={t('congKhai.mucLuc.ten')}>
        <TocList headings={headings} activeId={activeId} onSelect={selectFromRail} />
      </nav>

      <button
        type="button"
        className="public-toc-fab"
        data-testid="public-toc-fab"
        aria-label={t('congKhai.mucLuc.mo')}
        title={t('congKhai.mucLuc.ten')}
        onClick={() => setSheetOpen(true)}
      >
        ≡
      </button>

      {sheetOpen && (
        <div
          className="public-toc-overlay"
          data-testid="public-toc-overlay"
          // Click ra nền đóng lớp phủ; click vào chính tấm mục lục thì không.
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="public-toc-sheet"
            role="dialog"
            aria-label={t('congKhai.mucLuc.ten')}
            // KHÔNG khai aria-modal="true": lớp phủ này không dựng focus trap
            // (Tab vẫn thoát ra ngoài được, xem effect focus phía trên), nên
            // khai aria-modal là hứa sai với trợ năng rằng phần còn lại của
            // trang đã bị vô hiệu — khai sai còn tệ hơn không khai.
            onClick={(e) => e.stopPropagation()}
          >
            <div className="public-toc-sheet-head">
              <span className="public-toc-sheet-title">{t('congKhai.mucLuc.ten')}</span>
              <button
                type="button"
                ref={closeButtonRef}
                className="public-toc-close"
                aria-label={t('congKhai.mucLuc.dong')}
                onClick={() => setSheetOpen(false)}
              >
                ×
              </button>
            </div>
            <TocList headings={headings} activeId={activeId} onSelect={selectFromSheet} />
          </div>
        </div>
      )}
    </>
  )
}
