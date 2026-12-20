import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import type { CategoryMeta } from '../collab/workspace'
import { normalizeForSearch } from '../utils/searchPages'
import { CATEGORY_DROP_PREFIX, CATEGORY_DROP_ALL_ID } from '../utils/treeDnd'
import { horizontalWheelDelta } from '../utils/horizontalWheel'
import { t } from '../i18n/dich'

/** Bề rộng droplist (px) — CHỈ dùng trong JS: openPicker căn mép phải theo
 *  nó (rect.right - PICKER_WIDTH) và style inline width của .category-picker
 *  đặt bằng nó. App.css KHÔNG hardcode số 220 ở đâu cả — .category-picker chỉ
 *  định vị qua left/top/width inline, stylesheet không có width cố định. */
const PICKER_WIDTH = 220

/** Một dòng trong droplist chọn nhóm. `id === null` là mục "Tất cả" — cùng quy
 *  ước null với `selectedId`/`counts`, không phải một sentinel riêng. */
interface PickerItem {
  id: string | null
  name: string
}

/** Quy ước `null → 'all'` khi dựng DOM id cho một dòng droplist. Một nơi định
 *  nghĩa duy nhất: id này vừa gắn lên chính dòng đó, vừa được ô nhập trỏ tới
 *  qua `aria-activedescendant` — hai chỗ viết tay hai lần thì lệch nhau lúc nào
 *  không hay, và TypeScript không bắt được vì cả hai đều là string hợp lệ. */
function pickerDomId(id: string | null): string {
  return `category-picker-opt-${id ?? 'all'}`
}

interface CategoryTabsProps {
  categories: CategoryMeta[]
  /** id nhóm đang chọn (App đã kiểm tra còn tồn tại) — null = "Tất cả". */
  selectedId: string | null
  onSelect: (id: string | null) => void
  onCreate: (name: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  /** Đang kéo một TRANG GỐC — chỉ khi đó tab nhận drop (gán nhóm). */
  rootDragActive: boolean
  /** id nhóm (null = "Tất cả") → số nhánh gốc hiện trong tab đó. Hiện trong
   *  droplist để chọn nhóm không phải đoán nhóm nào còn trang. */
  counts: ReadonlyMap<string | null, number>
}

interface CategoryTabProps {
  droppableId: string
  label: string
  selected: boolean
  rootDragActive: boolean
  testid: string
  onSelect: () => void
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void
  tabRef: (el: HTMLButtonElement | null) => void
  /** Nút … (chỉ tab nhóm thật, "Tất cả" không có). */
  menuButton?: React.ReactNode
}

function CategoryTab({
  droppableId,
  label,
  selected,
  rootDragActive,
  testid,
  onSelect,
  onKeyDown,
  tabRef,
  menuButton,
}: CategoryTabProps) {
  // disabled khi không kéo trang gốc: dnd-kit bỏ qua droppable → tab không
  // sáng VÀ over.id không bao giờ là tab (thả trang con rơi vào no-op).
  const { isOver, setNodeRef } = useDroppable({ id: droppableId, disabled: !rootDragActive })
  return (
    <div
      ref={setNodeRef}
      className={
        isOver && rootDragActive ? 'category-tab-wrap drop-target' : 'category-tab-wrap'
      }
    >
      <button
        ref={tabRef}
        type="button"
        role="tab"
        aria-selected={selected}
        // Roving tabindex: một tab duy nhất trong tab-order, mũi tên di chuyển.
        tabIndex={selected ? 0 : -1}
        data-testid={testid}
        className={selected ? 'category-tab active' : 'category-tab'}
        onClick={onSelect}
        onKeyDown={onKeyDown}
      >
        {label}
      </button>
      {menuButton}
    </div>
  )
}

interface MenuState {
  id: string
  x: number
  y: number
  confirmingDelete: boolean
}

export default function CategoryTabs({
  categories,
  selectedId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  rootDragActive,
  counts,
}: CategoryTabsProps) {
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const tabRefs = useRef(new Map<string | null, HTMLButtonElement>())
  const menuRef = useRef<HTMLDivElement | null>(null)
  // Nút … đã mở menu hiện tại — dùng để trả focus lại khi đóng bằng Esc.
  const menuAnchorRef = useRef<HTMLElement | null>(null)
  const menuId = menu?.id ?? null

  const scrollRef = useRef<HTMLDivElement | null>(null)
  // Còn tab bị khuất ở mép nào — quyết định vệt mờ. Tính từ số đo thật chứ
  // không mờ vô điều kiện: chỉ có 2 nhóm mà vẫn mờ hai mép là nói dối người
  // dùng rằng còn nội dung để cuộn tới.
  const [fade, setFade] = useState({ left: false, right: false })

  const updateFade = useCallback(() => {
    const el = scrollRef.current
    if (el === null) return
    const left = el.scrollLeft > 0
    // -1: bù sai số làm tròn subpixel khi cuộn hết cỡ, tránh vệt mờ phải kẹt
    // lại vĩnh viễn ở cuối dải.
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setFade((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])

  // Phải quan sát CẢ vùng cuộn LẪN từng tab con, và deps phải là `categories`
  // (không phải `categories.length`) + `editingId`:
  //
  // - Vùng cuộn đổi kích thước CHỈ khi sidebar bị kéo giãn. Nội dung tràn ra
  //   không làm border-box của nó to lên (nó là con của .category-tabs-scroll
  //   với flex: 1 1 auto), nên một mình `ro.observe(el)` mù với mọi thay đổi
  //   bề rộng NỘI DUNG.
  // - Đổi TÊN nhóm giữ nguyên số tab: `categories.length` không đổi, vùng cuộn
  //   không đổi → nếu chỉ dựa vào hai tín hiệu đó thì tên dài ra sẽ mất vệt mờ
  //   phải, còn tên ngắn lại để vệt mờ KẸT LẠI vĩnh viễn — đúng cái "nói dối
  //   người dùng" mà comment trên vừa cấm.
  // - `editingId` thay tab bằng ô nhập rộng cố định (App.css .category-name-
  //   input) nên cũng đổi scrollWidth.
  // - Quan sát tab con còn phủ nốt ca web font nạp xong SAU lần đo đầu: chữ
  //   đổi bề rộng mà không có state nào của React đổi theo.
  useEffect(() => {
    updateFade()
    const el = scrollRef.current
    if (el === null) return
    const ro = new ResizeObserver(updateFade)
    ro.observe(el)
    for (const child of el.children) ro.observe(child)
    return () => ro.disconnect()
  }, [updateFade, categories, editingId])

  // Con lăn chuột đứng trên hàng tab → cuộn NGANG dải tab. Luật "khi nào được nuốt sự kiện" nằm trong horizontalWheelDelta
  // — xem chú thích ở đó, phần nhường lại quan trọng hơn phần cuộn.
  //
  // Phải addEventListener tay với `{ passive: false }`, KHÔNG được đổi thành
  // prop onWheel: React đăng ký 'wheel' ở root container dưới dạng passive nên
  // preventDefault() trong handler của React im lặng không có tác dụng — sidebar
  // sẽ cuộn dọc SONG SONG với tab cuộn ngang.
  useEffect(() => {
    const el = scrollRef.current
    if (el === null) return
    function onWheel(event: WheelEvent) {
      const target = event.currentTarget as HTMLDivElement
      const delta = horizontalWheelDelta(event, {
        scrollLeft: target.scrollLeft,
        clientWidth: target.clientWidth,
        scrollWidth: target.scrollWidth,
      })
      if (delta === null) return
      event.preventDefault()
      target.scrollLeft += delta
      // Gọi thẳng thay vì chờ sự kiện scroll: trình duyệt có bắn scroll thật,
      // nhưng updateFade tự chốt state nếu không đổi nên gọi hai lần vô hại —
      // đổi lại vệt mờ không phụ thuộc thời điểm scroll được gửi.
      updateFade()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [updateFade])

  const [picker, setPicker] = useState<{ x: number; y: number } | null>(null)
  const [pickerQuery, setPickerQuery] = useState('')
  const [pickerIndex, setPickerIndex] = useState(0)
  const pickerButtonRef = useRef<HTMLButtonElement | null>(null)

  // Đọc ngoài useMemo để đổi ngôn ngữ làm danh sách tính lại.
  const nhanTatCa = t('khung.sidebar.nhom.tatCa')
  const pickerItems = useMemo(() => {
    const allItems: PickerItem[] = [
      { id: null, name: nhanTatCa },
      ...categories.map((c) => ({ id: c.id, name: c.name })),
    ]
    const q = normalizeForSearch(pickerQuery.trim())
    // Bỏ dấu cả hai vế: gõ "hop" phải ra "Họp" — dùng lại đúng hàm chuẩn hoá
    // của ô tìm kiếm toàn văn để hai chỗ không lệch luật nhau.
    return q === '' ? allItems : allItems.filter((it) => normalizeForSearch(it.name).includes(q))
  }, [categories, pickerQuery, nhanTatCa])

  // Kẹp về miền hợp lệ MỖI KHI ĐỌC pickerIndex — không tin state luôn hợp lệ.
  // pickerItems có thể co lại từ nguồn KHÁC ô nhập (vd categories đổi qua CRDT
  // trong lúc droplist đang mở): đọc thẳng index cũ lúc đó trỏ ra ngoài mảng,
  // mất dòng highlight, mất aria-activedescendant, Enter hoá phím chết. Rỗng
  // (length 0) kẹp về 0 — pickerItems[0] trên mảng rỗng vẫn là undefined nên
  // an toàn y hệt -1 nhưng không để index rơi ra ngoài miền [0, length).
  function clampPickerIndex(i: number): number {
    return Math.max(0, Math.min(i, pickerItems.length - 1))
  }
  const activeIndex = clampPickerIndex(pickerIndex)

  useEffect(() => {
    if (picker === null) return
    function onPointerDown(event: PointerEvent) {
      const target = event.target instanceof Element ? event.target : null
      if (target === null) {
        setPicker(null)
        return
      }
      if (
        target.closest('.category-picker') === null &&
        target.closest('.category-picker-button') === null
      ) {
        setPicker(null)
      }
    }
    // LƯỚI AN TOÀN cho ca focus đã lọt ra ngoài cây React (vd click vào vùng
    // trống của droplist rồi bấm Esc). Đường CHÍNH là closePickerOnEscape gắn
    // trên .category-picker — xem comment ở đó về lý do phải chặn tại React.
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setPicker(null)
        pickerButtonRef.current?.focus()
      }
    }
    // Cuộn NGOÀI droplist thì đóng (popover fixed không bám theo nút). Cuộn
    // TRONG danh sách thì KHÔNG — danh sách có max-height nên nó cuộn được, và
    // luật "mọi scroll đều đóng" của menu … sẽ khiến nó tự đóng chính mình.
    function onScroll(event: Event) {
      const target = event.target instanceof Element ? event.target : null
      if (target !== null && target.closest('.category-picker') !== null) return
      setPicker(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [picker])

  function openPicker(anchor: HTMLElement) {
    const rect = anchor.getBoundingClientRect()
    // Đóng menu … nếu đang mở: hai popover cùng lúc là bug có thật qua BÀN
    // PHÍM — Enter kích hoạt nút chỉ sinh `click`, không có `pointerdown` đi
    // trước, nên listener đóng-khi-pointerdown-ngoài của MENU không tự đóng
    // được nó (đường chuột "ổn" chỉ vì tác dụng phụ tình cờ của
    // pointerdown, không phải vì có ai chủ động hoà giải hai popover).
    setMenu(null)
    setPickerQuery('')
    setPickerIndex(0)
    // Căn mép PHẢI của droplist theo mép phải nút: nút nằm cuối sidebar nên căn
    // trái sẽ đẩy droplist tràn ra ngoài cột.
    setPicker({ x: Math.max(8, rect.right - PICKER_WIDTH), y: rect.bottom + 4 })
  }

  function selectFromPicker(id: string | null) {
    onSelect(id)
    setPicker(null)
    // Không trả focus thì nó rơi về <body> và người dùng bàn phím mất vị trí —
    // cùng lý do với bước 2 của luồng xoá nhóm.
    pickerButtonRef.current?.focus()
  }

  // Esc phải được nuốt TẠI CÂY REACT, không phải chỉ ở listener document:
  // App.tsx cũng nghe `keydown` trên document để đóng drawer mobile, nên nếu
  // droplist chỉ đóng ở tầng document thì một lần Esc huỷ droplist sẽ đóng luôn
  // cả drawer — người dùng bị đá khỏi cả sidebar.
  //
  // `stopPropagation()` NGAY TRONG listener document kia không cứu được: hai
  // listener nằm cùng node, cùng phase, và listener của droplist đăng ký SAU
  // (drawer mở trước) nên chạy sau. React 18 gắn listener ở root container —
  // nằm DƯỚI document — nên chặn ở đây thì sự kiện native dừng trước khi lên
  // tới listener của App.
  function closePickerOnEscape(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    setPicker(null)
    pickerButtonRef.current?.focus()
  }

  function handlePickerKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      // Kẹp CẢ TRƯỚC lẫn SAU bước +1: danh sách rỗng có clampPickerIndex(i) =
      // 0, +1 = 1, kẹp lại về 0 — không còn đường nào ra số âm.
      setPickerIndex((i) => clampPickerIndex(clampPickerIndex(i) + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setPickerIndex((i) => clampPickerIndex(clampPickerIndex(i) - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const item = pickerItems[activeIndex]
      if (item !== undefined) selectFromPicker(item.id)
    }
  }

  // Tab đang chọn phải nằm trong tầm nhìn — đổi tab bằng phím mũi tên, hoặc mở
  // một trang từ ô tìm kiếm khiến App chuyển sang nhóm khác, đều có thể chọn
  // một tab đang bị cuộn khuất. `block: 'nearest'` là BẮT BUỘC: thiếu nó trình
  // duyệt cuộn cả trang theo chiều dọc để đưa tab vào giữa màn hình.
  useEffect(() => {
    tabRefs.current.get(selectedId)?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [selectedId])

  // Đóng menu khi click ra ngoài, Esc, hoặc cuộn (scroll) bất kỳ container nào
  // — popover position:fixed không tự bám nút … khi cuộn nên phải đóng thay vì
  // để nó tách rời. Nút … tự toggle trong onClick của nó (được miễn ở listener
  // này) — không thì pointerdown đóng rồi click mở lại.
  useEffect(() => {
    if (menu === null) return
    function onPointerDown(event: PointerEvent) {
      const target = event.target instanceof Element ? event.target : null
      if (target === null) {
        setMenu(null)
        return
      }
      if (target.closest('.category-tab-menu') === null && target.closest('.category-tab-menu-button') === null) {
        setMenu(null)
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenu(null)
        // Trả focus về đúng nút … đã mở menu — không làm vậy khi đóng bằng
        // click ra ngoài (chuột đã ở nơi khác, người dùng không cần focus đó).
        menuAnchorRef.current?.focus()
      }
    }
    // capture: true để bắt cả scroll của container con (.category-tabs cuộn
    // ngang) — sự kiện scroll không bubble nên phải nghe ở pha capture.
    function onScroll() {
      setMenu(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [menu])

  // Focus vào menuitem đầu tiên ("Đổi tên") khi menu vừa mở — chuẩn ARIA menu.
  // Dep chỉ theo menuId (không theo cả object menu) để không bị kéo focus về
  // lại mỗi lần confirmingDelete đổi (bước 2 xác nhận xoá vẫn giữ menu mở).
  useEffect(() => {
    if (menuId === null) return
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')
    first?.focus()
  }, [menuId])

  // Bước 2 của xác nhận xoá: nút "Xoá nhóm…" đang giữ focus bị unmount, nút xác
  // nhận thế chỗ. Không focus tường minh thì focus rơi về <body> và người dùng
  // bàn phím mất vị trí giữa chừng luồng xoá (effect ở trên chỉ chạy theo menuId).
  const confirmingDelete = menu?.confirmingDelete ?? false
  useEffect(() => {
    if (!confirmingDelete) return
    menuRef.current?.querySelector<HTMLElement>('[data-testid="category-delete-confirm"]')?.focus()
  }, [confirmingDelete])

  // Thứ tự tab cho điều hướng mũi tên — "Tất cả" (null) luôn đứng đầu.
  const tabOrder: (string | null)[] = [null, ...categories.map((c) => c.id)]

  function openMenuAt(id: string, anchor: HTMLElement) {
    const rect = anchor.getBoundingClientRect()
    // Đối xứng với openPicker — xem comment ở đó: đóng droplist nếu đang mở
    // để hai popover không cùng hiện (ca bàn phím: Enter trên nút ▾ không
    // sinh pointerdown nên listener của droplist không tự đóng được nó).
    setPicker(null)
    menuAnchorRef.current = anchor
    setMenu({ id, x: rect.left, y: rect.bottom + 4, confirmingDelete: false })
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, id: string | null) {
    // Phím menu (ContextMenu) mở menu tuỳ chọn của tab nhóm.
    if (event.key === 'ContextMenu' && id !== null) {
      event.preventDefault()
      openMenuAt(id, event.currentTarget)
      return
    }
    const current = tabOrder.indexOf(selectedId)
    let next: number | null = null
    if (event.key === 'ArrowRight') next = Math.min(tabOrder.length - 1, current + 1)
    else if (event.key === 'ArrowLeft') next = Math.max(0, current - 1)
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabOrder.length - 1
    if (next === null || next === current) return
    event.preventDefault()
    // Activation-follows-focus: mũi tên vừa chọn vừa dời focus.
    onSelect(tabOrder[next])
    tabRefs.current.get(tabOrder[next])?.focus()
  }

  function makeTabRef(id: string | null) {
    return (el: HTMLButtonElement | null) => {
      if (el === null) tabRefs.current.delete(id)
      else tabRefs.current.set(id, el)
    }
  }

  function submitName(value: string, commit: (name: string) => void, close: () => void) {
    const name = value.trim()
    if (name !== '') commit(name)
    close()
  }

  const menuCategory = menu !== null ? (categories.find((c) => c.id === menu.id) ?? null) : null

  return (
    <div className="category-tabs-row">
      <div
        className="category-tabs-scroll"
        data-fade-left={fade.left ? 'true' : undefined}
        data-fade-right={fade.right ? 'true' : undefined}
      >
        <div
          ref={scrollRef}
          className="category-tabs"
          role="tablist"
          aria-label={t('khung.sidebar.nhom.nhomTrang')}
          onScroll={updateFade}
        >
          <CategoryTab
            droppableId={CATEGORY_DROP_ALL_ID}
            label={nhanTatCa}
            selected={selectedId === null}
            rootDragActive={rootDragActive}
            testid="category-tab-all"
            onSelect={() => onSelect(null)}
            onKeyDown={(e) => handleTabKeyDown(e, null)}
            tabRef={makeTabRef(null)}
          />
          {categories.map((cat) =>
            editingId === cat.id ? (
              <input
                key={cat.id}
                className="category-name-input"
                defaultValue={cat.name}
                aria-label={t('khung.sidebar.nhom.doiTenNhom', { ten: cat.name })}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    submitName(e.currentTarget.value, (name) => onRename(cat.id, name), () => setEditingId(null))
                  }
                  if (e.key === 'Escape') setEditingId(null)
                }}
                onBlur={() => setEditingId(null)}
              />
            ) : (
              <CategoryTab
                key={cat.id}
                droppableId={`${CATEGORY_DROP_PREFIX}${cat.id}`}
                label={cat.name}
                selected={selectedId === cat.id}
                rootDragActive={rootDragActive}
                testid={`category-tab-${cat.id}`}
                onSelect={() => onSelect(cat.id)}
                onKeyDown={(e) => handleTabKeyDown(e, cat.id)}
                tabRef={makeTabRef(cat.id)}
                menuButton={
                  <button
                    type="button"
                    className="category-tab-menu-button"
                    data-testid={`category-menu-button-${cat.id}`}
                    aria-label={t('khung.sidebar.nhom.tuyChonNhom', { ten: cat.name })}
                    aria-haspopup="menu"
                    aria-expanded={menu?.id === cat.id}
                    onClick={(e) => {
                      if (menu !== null && menu.id === cat.id) {
                        setMenu(null)
                        return
                      }
                      openMenuAt(cat.id, e.currentTarget)
                    }}
                  >
                    …
                  </button>
                }
              />
            ),
          )}
        </div>
      </div>
      <div className="category-tabs-actions">
        {adding ? (
          <input
            className="category-name-input"
            data-testid="category-add-input"
            aria-label={t('khung.sidebar.nhom.tenNhomMoi')}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                submitName(e.currentTarget.value, onCreate, () => setAdding(false))
              }
              if (e.key === 'Escape') setAdding(false)
            }}
            onBlur={() => setAdding(false)}
          />
        ) : (
          <button
            type="button"
            className="category-add-button"
            data-testid="category-add-button"
            aria-label={t('khung.sidebar.nhom.themNhom')}
            onClick={() => setAdding(true)}
          >
            ＋
          </button>
        )}
        <button
          ref={pickerButtonRef}
          type="button"
          className="category-picker-button"
          data-testid="category-picker-button"
          aria-label={t('khung.sidebar.nhom.timVaChon')}
          aria-haspopup="listbox"
          aria-expanded={picker !== null}
          onClick={(e) => {
            if (picker !== null) {
              setPicker(null)
              return
            }
            openPicker(e.currentTarget)
          }}
        >
          ▾
        </button>
      </div>
      {picker !== null && (
        // position:fixed cùng lý do với .category-tab-menu — TỔ TIÊN
        // .sidebar-scroll (overflow-y:auto) sẽ cắt absolute, không phải
        // .category-tabs: div này là con trực tiếp của .category-tabs-row,
        // không nằm trong .category-tabs. Mobile: .sidebar
        // transform:translateX() làm nó thành containing block của fixed nên
        // vẫn bị overflow:hidden của .sidebar cắt ở đó.
        <div
          className="category-picker"
          data-testid="category-picker"
          style={{ left: picker.x, top: picker.y, width: PICKER_WIDTH }}
          onKeyDown={closePickerOnEscape}
        >
          <input
            className="category-picker-input"
            data-testid="category-picker-input"
            role="combobox"
            aria-expanded
            aria-controls="category-picker-list"
            aria-activedescendant={
              pickerItems[activeIndex] === undefined
                ? undefined
                : pickerDomId(pickerItems[activeIndex].id)
            }
            aria-label={t('khung.sidebar.nhom.timNhom')}
            placeholder={t('khung.sidebar.nhom.timNhomPh')}
            autoFocus
            value={pickerQuery}
            onChange={(e) => {
              setPickerQuery(e.target.value)
              setPickerIndex(0)
            }}
            onKeyDown={handlePickerKeyDown}
          />
          <div
            id="category-picker-list"
            className="category-picker-list"
            data-testid="category-picker-list"
            role="listbox"
            aria-label={t('khung.sidebar.nhom.nhomTrang')}
          >
            {pickerItems.length === 0 ? (
              // role="presentation": con trực tiếp của role="listbox" phải là
              // "option" theo đặc tả ARIA — <p> thông báo không phải option,
              // thiếu role này vài screen reader sẽ bỏ qua không đọc câu báo.
              <p className="category-picker-empty" role="presentation">
                {t('khung.sidebar.nhom.khongKhop')}
              </p>
            ) : (
              pickerItems.map((it, i) => (
                <div
                  key={it.id ?? '__all__'}
                  id={pickerDomId(it.id)}
                  role="option"
                  aria-selected={i === activeIndex}
                  data-testid={`category-picker-item-${it.id ?? 'all'}`}
                  className={
                    i === activeIndex ? 'category-picker-item active' : 'category-picker-item'
                  }
                  onClick={() => selectFromPicker(it.id)}
                  onMouseEnter={() => setPickerIndex(i)}
                >
                  <span className="category-picker-check">{it.id === selectedId ? '✓' : ''}</span>
                  <span className="category-picker-name">{it.name}</span>
                  <span className="category-picker-count">{counts.get(it.id) ?? 0}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {menu !== null && menuCategory !== null && (
        // position:fixed (toạ độ từ nút …) — KHÔNG absolute: TỔ TIÊN
        // .sidebar-scroll (overflow-y:auto) sẽ cắt, không phải .category-tabs
        // (div này là con trực tiếp của .category-tabs-row, không nằm trong
        // .category-tabs). Mobile: .sidebar transform:translateX() làm nó
        // thành containing block của fixed nên vẫn bị overflow:hidden của
        // .sidebar cắt ở đó.
        <div
          ref={menuRef}
          className="category-tab-menu"
          role="menu"
          data-testid="category-tab-menu"
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            type="button"
            role="menuitem"
            className="category-tab-menu-item"
            onClick={() => {
              setEditingId(menu.id)
              setMenu(null)
            }}
          >
            {t('khung.sidebar.nhom.doiTen')}
          </button>
          {menu.confirmingDelete ? (
            <>
              {/* Câu chữ BẮT BUỘC nêu rõ hệ quả: trang không bị xoá. */}
              <p className="category-tab-confirm-text">{t('khung.sidebar.nhom.trangKhongBiXoa')}</p>
              <button
                type="button"
                role="menuitem"
                className="category-tab-menu-item danger"
                data-testid="category-delete-confirm"
                onClick={() => {
                  onDelete(menu.id)
                  setMenu(null)
                }}
              >
                {t('khung.sidebar.nhom.xoaNhom')}
              </button>
            </>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="category-tab-menu-item"
              data-testid="category-delete-button"
              onClick={() => setMenu({ ...menu, confirmingDelete: true })}
            >
              {t('khung.sidebar.nhom.xoaNhomHoi')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
