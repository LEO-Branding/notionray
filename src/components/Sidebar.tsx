import { useMemo, useState, type ReactNode } from 'react'
import {
  SIDEBAR_WIDTH_MIN,
  clampSidebarWidth,
  effectiveSidebarMaxWidth,
  readSidebarWidth,
  writeSidebarWidth,
} from './sidebarPrefs'
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { CategoryMeta, PageMeta } from '../collab/workspace'
import { buildPageTree, filterPagesByCategory, flattenTree, type FlatPageRow } from '../utils/pageTree'
import { IconChevronsLeft, IconClose, IconCloud, IconLock, IconSearch, IconTrash } from './icons'
import {
  categoryDropTarget,
  sidebarCollisionDetection,
  CATEGORY_DROP_PREFIX,
  projectDrop,
} from '../utils/treeDnd'
import { useExpandedPages } from './useExpandedPages'
import Tip from './Tip'
import CategoryTabs from './CategoryTabs'
import { nhanTrangThai } from './BadgeTrangThaiBai'
import MenuNhan from './MenuNhan'
import { locTrangTheoNhan, type ThongKeNhan } from '../collab/nhan'
import { t, tSo } from '../i18n/dich'

// Khớp `calc(--depth * 16px)` trong App.css — indent mỗi cấp cây trong sidebar
export const TREE_INDENT_PX = 16

interface SidebarProps {
  pages: PageMeta[]
  activePageId: string | null
  onSelectPage: (pageId: string) => void
  onCreatePage: () => void
  /** Mở hộp thoại chọn mẫu. Vắng mặt = không hiện nút (ví dụ ở chế độ chỉ đọc). */
  onCreateFromTemplate?: () => void
  onDeletePage: (pageId: string) => void
  onMovePage: (pageId: string, parentId: string | null, orderedSiblingIds: string[]) => void
  /**
   * pageId → đường dẫn công khai, cho mọi trang đọc được qua link công khai
   * (trang chia sẻ trực tiếp VÀ hậu duệ của chúng — quyền suy từ cây ở server).
   * App tính bằng `hrefCongKhaiTheoCay`; sidebar vẽ dấu 🌐 theo tập khoá và
   * dùng luôn giá trị làm đích cho link "mở trang công khai".
   */
  publicHrefs: ReadonlyMap<string, string>
  /**
   * pageId → đường dẫn của cây được chia sẻ ĐÍCH DANH
   * (gốc có link `dich_danh` và hậu duệ, cắt ở gốc công khai). Vẽ badge riêng
   * (🔒) — KHÔNG phải 🌐: người đọc phải được mời. Trang có mặt ở cả hai bản đồ
   * thì 🌐 thắng (công khai là mức lộ rộng hơn).
   */
  riengHrefs: ReadonlyMap<string, string>
  /** Mở modal tìm kiếm toàn văn (Ctrl+K). */
  onOpenSearch: () => void
  /** Tạo trang con mới trong trang cha có id truyền vào. */
  onCreateChildPage: (parentId: string) => void
  /** Mở modal thùng rác. */
  onOpenTrash: () => void
  /** Số trang hiện có trong thùng rác. */
  trashCount: number
  /** Drawer mobile đang mở (Phase 7) — desktop (≥768px) CSS bỏ qua class này. */
  mobileOpen: boolean
  /** Đóng drawer mobile — nút đóng trong sidebar, CSS ẩn trên desktop. */
  onCloseMobile: () => void
  /** Thu gọn sidebar trên desktop (nút «) — optional, CSS ẩn nút dưới 768px. */
  onCollapse?: () => void
  /** Đang thu gọn (desktop) — CSS display:none từ 768px; drawer mobile không bị ảnh hưởng. */
  collapsed?: boolean
  /** Các nút icon công cụ (Dữ liệu/Sync/Theme…) trên hàng đầu sidebar, cạnh icon tìm kiếm. */
  tools?: ReactNode
  /** Danh sách nhóm (tab) hiện có. */
  categories: CategoryMeta[]
  /** id nhóm đang chọn — null = tab "Tất cả". */
  selectedCategoryId: string | null
  /** Chuyển tab đang chọn. */
  onSelectCategory: (id: string | null) => void
  /** Tạo nhóm mới với tên truyền vào. */
  onCreateCategory: (name: string) => void
  /** Đổi tên nhóm có id truyền vào. */
  onRenameCategory: (id: string, name: string) => void
  /** Xoá nhóm — trang thuộc nhóm KHÔNG bị xoá, chỉ mất phân loại. */
  onDeleteCategory: (id: string) => void
  /** Gán/gỡ nhóm cho trang gốc (categoryId=null = gỡ). */
  onSetPageCategory: (pageId: string, categoryId: string | null) => void
  /** Mọi nhãn trong kho kèm số trang — App tính bằng `tatCaNhan`. */
  danhSachNhan: readonly ThongKeNhan[]
  /** Nhãn đang lọc, null = không lọc (state React ở App, KHÔNG lưu). */
  nhanDangLoc: string | null
  /** Đặt/bỏ nhãn đang lọc. */
  onLocNhan: (nhan: string | null) => void
}

interface SortablePageItemProps {
  row: FlatPageRow
  activePageId: string | null
  isExpanded: boolean
  /**
   * Đường dẫn công khai của trang này, `null` = chưa chia sẻ (không vẽ dấu 🌐).
   */
  hrefCongKhai: string | null
  /** Đường dẫn cây chia sẻ đích danh, `null` = không (chỉ vẽ khi `hrefCongKhai` null). */
  hrefRieng: string | null
  onToggle: (id: string) => void
  onSelectPage: (pageId: string) => void
  onDeletePage: (pageId: string) => void
  onCreateChildPage: (parentId: string) => void
  /** Đang lọc theo nhãn — danh sách phẳng không phải cây, tắt kéo thả để
   *  onMovePage không nhận sibling sai. */
  keoThaTat: boolean
}

function SortablePageItem({
  row,
  activePageId,
  isExpanded,
  hrefCongKhai,
  hrefRieng,
  onToggle,
  onSelectPage,
  onDeletePage,
  onCreateChildPage,
  keoThaTat,
}: SortablePageItemProps) {
  const { page } = row
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: page.id,
    disabled: keoThaTat,
  })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    ['--depth' as string]: row.depth,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      // isDragging chỉ đúng ở phần tử NGUỒN đang bị kéo (dnd-kit còn dựng
      // thêm một DragOverlay riêng theo con trỏ) — className thêm .dragging
      // để đổ bóng --shadow-2 (App.css) cho nó nổi khỏi mặt phẳng danh sách.
      className={isDragging ? 'page-item dragging' : 'page-item'}
      data-depth={row.depth}
    >
      <button
        type="button"
        className="page-toggle"
        data-testid={`page-toggle-${page.id}`}
        aria-label={t(isExpanded ? 'khung.sidebar.thuGonTrang' : 'khung.sidebar.moRongTrang', { ten: page.title })}
        aria-expanded={isExpanded}
        disabled={!row.hasChildren}
        onClick={() => onToggle(page.id)}
      >
        {row.hasChildren ? (isExpanded ? '▾' : '▸') : '•'}
      </button>
      <button
        type="button"
        className="page-drag-handle"
        data-testid={`page-drag-handle-${page.id}`}
        {...attributes}
        {...listeners}
        // Sau spread để thắng attributes của useSortable — nút chỉ có ký tự ⠿,
        // screen reader không đọc được gì nếu thiếu nhãn.
        aria-label={t('khung.sidebar.keoTrang', { ten: page.title })}
        disabled={keoThaTat}
      >
        ⠿
      </button>
      <button
        type="button"
        className={page.id === activePageId ? 'page-button active' : 'page-button'}
        // Cùng ngữ nghĩa với aria-current của Breadcrumb — hai nơi điều hướng
        // phải khai giống nhau.
        aria-current={page.id === activePageId ? 'page' : undefined}
        onClick={() => onSelectPage(page.id)}
      >
        {page.trangThaiBai !== undefined && (
          <span
            className="page-status-dot"
            data-trang-thai={page.trangThaiBai}
            data-testid={`page-status-dot-${page.id}`}
            role="img"
            aria-label={nhanTrangThai(page.trangThaiBai)}
            title={nhanTrangThai(page.trangThaiBai)}
          />
        )}
        {page.icon !== undefined && <span className="page-icon">{page.icon}</span>}
        {page.title}
      </button>
      {/* NGOÀI .page-button chứ không trong: nút có ellipsis nên tên trang dài
          sẽ cắt mất dấu, emoji lọt vào accessible name của nút điều hướng, và
          <a> lồng trong <button> là HTML không hợp lệ.
          <a> thật (không phải window.open) để còn chuột giữa / chuột phải /
          chép địa chỉ; target="_blank" đi kèm rel="noopener noreferrer" vì tab
          mới nếu không sẽ giữ tham chiếu `window.opener` tới app. */}
      {hrefCongKhai !== null && (
        <a
          className="page-public-badge"
          data-testid={`page-public-link-${page.id}`}
          href={hrefCongKhai}
          target="_blank"
          rel="noopener noreferrer"
          // Kéo <a> mặc định khởi động drag-link của trình duyệt (ảnh ma URL)
          // ngay giữa một hàng vốn để kéo sắp xếp — hai phép kéo chồng nhau.
          draggable={false}
          title={t('khung.sidebar.congKhaiTitle')}
          // Vừa TRẠNG THÁI vừa HÀNH ĐỘNG: đây là chỗ duy nhất nói ra "trang này
          // đang lộ ra ngoài", bỏ vế đó thì người dùng screen reader quét sidebar
          // chỉ còn suy đoán.
          aria-label={t('khung.sidebar.congKhaiAria', { ten: page.title })}
        >
          <IconCloud />
        </a>
      )}
      {hrefCongKhai === null && hrefRieng !== null && (
        <a
          className="page-public-badge is-rieng"
          data-testid={`page-rieng-link-${page.id}`}
          href={hrefRieng}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
          title={t('khung.sidebar.riengTitle')}
          aria-label={t('khung.sidebar.riengAria', { ten: page.title })}
        >
          <IconLock />
        </a>
      )}
      <button
        type="button"
        className="create-child-button"
        data-testid={`create-child-button-${page.id}`}
        aria-label={t('khung.sidebar.taoCon', { ten: page.title })}
        onClick={() => onCreateChildPage(page.id)}
      >
        ＋
      </button>
      <button
        type="button"
        className="page-delete-button"
        data-testid={`delete-page-button-${page.id}`}
        aria-label={t('khung.sidebar.xoaTrang', { ten: page.title })}
        onClick={() => onDeletePage(page.id)}
      >
        <IconTrash width={14} height={14} />
      </button>
    </li>
  )
}

function Sidebar({
  pages,
  activePageId,
  onSelectPage,
  onCreatePage,
  onCreateFromTemplate,
  onDeletePage,
  onMovePage,
  publicHrefs,
  riengHrefs,
  onOpenSearch,
  onCreateChildPage,
  onOpenTrash,
  trashCount,
  mobileOpen,
  onCloseMobile,
  onCollapse,
  collapsed = false,
  tools,
  categories,
  selectedCategoryId,
  onSelectCategory,
  onCreateCategory,
  onRenameCategory,
  onDeleteCategory,
  onSetPageCategory,
  danhSachNhan,
  nhanDangLoc,
  onLocNhan,
}: SidebarProps) {
  const sensors = useSensors(useSensor(PointerSensor))
  const { expanded, toggle } = useExpandedPages(activePageId, pages)
  // Cây chỉ hiện trang thuộc tab đang chọn (lọc theo GỐC nhánh — tập kết quả
  // đóng, không sinh mồ côi). `expanded` vẫn tính trên toàn bộ pages để trạng
  // thái mở/đóng không mất khi chuyển tab.
  //
  // useMemo KHÔNG phải tối ưu vi mô: handleDragMove setState theo mỗi
  // pointermove, nên thiếu memo thì cả lượt lọc + dựng cây chạy lại mỗi frame
  // suốt thao tác kéo. Deps là ĐẦU VÀO (pages, selectedCategoryId) chứ không
  // dựa vào identity của kết quả — nhánh "Tất cả" trả mảng MỚI mỗi lần gọi.
  const visiblePages = useMemo(
    () => filterPagesByCategory(pages, selectedCategoryId),
    [pages, selectedCategoryId],
  )
  const dangLocNhan = nhanDangLoc !== null
  // Đang lọc theo nhãn: danh sách PHẲNG mọi cấp (nhãn cắt ngang cây, không kế
  // thừa) — depth 0, không con, không kéo thả. Không lọc: cây theo tab như cũ.
  const rows = useMemo<FlatPageRow[]>(
    () =>
      nhanDangLoc !== null
        ? locTrangTheoNhan(pages, nhanDangLoc).map((p) => ({ page: p, depth: 0, hasChildren: false }))
        : flattenTree(buildPageTree(visiblePages), expanded),
    [pages, nhanDangLoc, visiblePages, expanded],
  )
  // Số nhánh gốc mỗi tab hiển thị — đúng con số người dùng thấy khi bấm vào
  // tab đó, nên đếm bằng chính đường tính của cây (lọc theo GỐC nhánh rồi dựng
  // cây) chứ không đếm thô `parentId === undefined`: trang mồ côi do CRDT merge
  // cũng là một nhánh gốc trên màn hình.
  const categoryCounts = useMemo(() => {
    const m = new Map<string | null, number>()
    m.set(null, buildPageTree(pages).length)
    for (const cat of categories) {
      m.set(cat.id, buildPageTree(filterPagesByCategory(pages, cat.id)).length)
    }
    return m
  }, [pages, categories])
  // Bề rộng sidebar (desktop) — đi qua CSS var --sidebar-width nên media query
  // mobile (đặt width tường minh, không tham chiếu var) tự thắng, không cần
  // !important hay đo viewport trong JS. Trần hiệu dụng = 45% viewport (yêu
  // cầu UX); CSS còn kẹp min(var, 45vw) phòng giá trị lưu từ màn hình to.
  const [sidebarWidth, setSidebarWidth] = useState(() =>
    clampSidebarWidth(readSidebarWidth(), effectiveSidebarMaxWidth(window.innerWidth)),
  )
  const maxWidth = effectiveSidebarMaxWidth(window.innerWidth)

  function startResize(event: React.PointerEvent) {
    // Chỉ chuột trái / chạm chính — nút phải để dành cho context menu.
    if (event.button !== 0) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = sidebarWidth
    const max = effectiveSidebarMaxWidth(window.innerWidth)
    function onMove(ev: PointerEvent) {
      setSidebarWidth(clampSidebarWidth(startWidth + ev.clientX - startX, max))
    }
    function onUp(ev: PointerEvent) {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      writeSidebarWidth(clampSidebarWidth(startWidth + ev.clientX - startX, max))
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function resizeByKeyboard(event: React.KeyboardEvent) {
    const delta = event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0
    if (delta === 0) return
    event.preventDefault()
    const next = clampSidebarWidth(sidebarWidth + delta, effectiveSidebarMaxWidth(window.innerWidth))
    setSidebarWidth(next)
    writeSidebarWidth(next)
  }
  // Offset ngang hiện tại của thao tác kéo — dùng để chiếu độ sâu (projectDrop);
  // reset về 0 khi kéo kết thúc/huỷ để lần kéo sau không kế thừa giá trị cũ.
  const [dragOffsetX, setDragOffsetX] = useState(0)
  // Trang đang kéo — tab chỉ nhận drop khi đó là TRANG GỐC.
  const [draggingPageId, setDraggingPageId] = useState<string | null>(null)
  const rootDragActive =
    draggingPageId !== null && pages.some((p) => p.id === draggingPageId && p.parentId === undefined)

  function handleDragStart(event: DragStartEvent) {
    setDraggingPageId(String(event.active.id))
  }

  function handleDragMove(event: DragMoveEvent) {
    setDragOffsetX(event.delta.x)
  }

  function handleDragCancel() {
    setDragOffsetX(0)
    setDraggingPageId(null)
  }

  function handleDragEnd(event: DragEndEvent) {
    setDragOffsetX(0)
    setDraggingPageId(null)
    if (dangLocNhan) return
    if (event.over === null) return
    const overId = String(event.over.id)
    // Thả lên tab nhóm — nhận diện bằng tiền tố; projectDrop KHÔNG hiểu id tab
    // (truyền vào chỉ trả null im lặng), nên phải rẽ nhánh TRƯỚC.
    if (overId.startsWith(CATEGORY_DROP_PREFIX)) {
      const drop = categoryDropTarget(pages, String(event.active.id), overId)
      if (drop !== null) onSetPageCategory(String(event.active.id), drop.categoryId)
      return
    }
    if (event.active.id === event.over.id) return
    const target = projectDrop(rows, String(event.active.id), overId, dragOffsetX, TREE_INDENT_PX, pages)
    if (target !== null) onMovePage(String(event.active.id), target.parentId, target.orderedSiblingIds)
  }

  return (
    <aside
      data-testid="sidebar"
      className={['sidebar', mobileOpen ? 'mobile-open' : '', collapsed ? 'collapsed' : '']
        .filter(Boolean)
        .join(' ')}
      style={{ ['--sidebar-width' as string]: `${sidebarWidth}px` }}
    >
      {/* Vùng cuộn DUY NHẤT của sidebar — tách khỏi <aside> để scrollbar chạy
          suốt chiều cao sidebar (yêu cầu UX) mà tay kéo resize (absolute, con
          trực tiếp của aside) không trôi theo nội dung khi cuộn. */}
      <div className="sidebar-scroll">
        {/* Chỉ hiện dưới 768px (CSS) — vùng chạm ≥44px, thoát bẫy bàn phím
            cùng lớp với Escape ở App.tsx. */}
        <button
          type="button"
          className="mobile-close-button"
          data-testid="mobile-close-button"
          aria-label={t('khung.sidebar.dongMenu')}
          onClick={onCloseMobile}
        >
          <IconClose />
        </button>
        {/* Khối đầu ghim (sticky), hai hàng kiểu Notion: (1) heading + nút thu
            gọn, (2) dãy công cụ icon+label — label chỉ hiện khi sidebar đủ
            rộng (container query trong App.css). */}
        <div className="sidebar-top">
          <div className="sidebar-top-row">
            <h2 className="sidebar-heading">{t('khung.sidebar.trang')}</h2>
            {onCollapse !== undefined && (
              <Tip label={t('khung.sidebar.thuGon')}>
                <button
                  type="button"
                  className="sidebar-collapse-button"
                  data-testid="sidebar-collapse-button"
                  aria-label={t('khung.sidebar.thuGon')}
                  onClick={onCollapse}
                >
                  <IconChevronsLeft />
                </button>
              </Tip>
            )}
          </div>
          <div className="sidebar-top-actions">
            <Tip label={t('khung.sidebar.timKiem')} shortcut="Ctrl+K">
              <button
                type="button"
                className="sidebar-tool-button"
                data-testid="open-search-button"
                aria-label={t('khung.sidebar.timKiemAria')}
                onClick={onOpenSearch}
              >
                <span className="sidebar-tool-icon">
                  <IconSearch />
                </span>
                <span className="sidebar-tool-label">{t('khung.sidebar.timKiem')}</span>
              </button>
            </Tip>
            <MenuNhan danhSach={danhSachNhan} nhanDangLoc={nhanDangLoc} onChon={onLocNhan} />
            {tools}
          </div>
        </div>
        <DndContext
          sensors={sensors}
          // Tab nhóm phải chọn theo CON TRỎ: mặc định (rectIntersection) đo
          // diện tích giao với rect của HÀNG ĐANG KÉO — hàng này rộng bằng cả
          // sidebar nên phủ mọi tab cùng lúc và tab to nhất thắng, bất kể con
          // trỏ đang ở đâu. Xem sidebarCollisionDetection (treeDnd.ts) — cây
          // trang vẫn giữ nguyên luật cũ.
          collisionDetection={sidebarCollisionDetection}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          {dangLocNhan ? (
            <div className="loc-nhan-bar" data-testid="loc-nhan-bar">
              <span className="loc-nhan-text" role="status">{tSo('khung.sidebar.dangLoc', rows.length, { nhan: nhanDangLoc })}</span>
              <button
                type="button"
                className="loc-nhan-bo"
                data-testid="loc-nhan-bo"
                aria-label={t('khung.sidebar.boLocNhan')}
                onClick={() => onLocNhan(null)}
              >
                <IconClose />
              </button>
            </div>
          ) : (
            <CategoryTabs
              categories={categories}
              selectedId={selectedCategoryId}
              onSelect={onSelectCategory}
              onCreate={onCreateCategory}
              onRename={onRenameCategory}
              onDelete={onDeleteCategory}
              rootDragActive={rootDragActive}
              counts={categoryCounts}
            />
          )}
          <div className="create-page-row">
            <button
              type="button"
              className="create-page-button"
              data-testid="create-page-button"
              onClick={onCreatePage}
            >
              {t('khung.sidebar.trangMoi')}
            </button>
            {onCreateFromTemplate === undefined ? null : (
              <button
                type="button"
                className="create-from-template-button"
                data-testid="create-from-template-button"
                onClick={onCreateFromTemplate}
              >
                {t('khung.sidebar.tuMau')}
              </button>
            )}
          </div>
          <SortableContext items={rows.map((row) => row.page.id)} strategy={verticalListSortingStrategy}>
            <ul className="page-list">
              {rows.map((row) => (
                <SortablePageItem
                  key={row.page.id}
                  row={row}
                  activePageId={activePageId}
                  isExpanded={expanded.has(row.page.id)}
                  hrefCongKhai={publicHrefs.get(row.page.id) ?? null}
                  hrefRieng={riengHrefs.get(row.page.id) ?? null}
                  onToggle={toggle}
                  onSelectPage={onSelectPage}
                  onDeletePage={onDeletePage}
                  onCreateChildPage={onCreateChildPage}
                  keoThaTat={dangLocNhan}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        <button type="button" className="trash-open-button" data-testid="open-trash-button" onClick={onOpenTrash}>
          <IconTrash /> {t('khung.sidebar.thungRac')}{trashCount > 0 ? ` (${trashCount})` : ''}
        </button>
      </div>
      {/* Tay kéo đổi bề rộng (desktop) — role=separator có aria-value* là
          pattern chuẩn cho window splitter; bàn phím ←/→ chỉnh 16px một nấc. */}
      <div
        className="sidebar-resize-handle"
        data-testid="sidebar-resize-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('khung.sidebar.doRong')}
        aria-valuenow={sidebarWidth}
        aria-valuemin={SIDEBAR_WIDTH_MIN}
        aria-valuemax={maxWidth}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={resizeByKeyboard}
      />
    </aside>
  )
}

export default Sidebar
