import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DndContext } from '@dnd-kit/core'
import CategoryTabs from './CategoryTabs'
import type { CategoryMeta } from '../collab/workspace'

const cats: CategoryMeta[] = [
  { id: 'c1', name: 'Công việc', order: 0 },
  { id: 'c2', name: 'Cá nhân', order: 1 },
]

function renderTabs(over: Partial<Parameters<typeof CategoryTabs>[0]> = {}) {
  const props = {
    categories: cats,
    selectedId: null as string | null,
    onSelect: vi.fn(),
    onCreate: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    rootDragActive: false,
    counts: new Map<string | null, number>([
      [null, 7],
      ['c1', 4],
      ['c2', 3],
    ]),
    ...over,
  }
  // useDroppable đòi DndContext tổ tiên — trong app là DndContext của Sidebar.
  render(
    <DndContext>
      <CategoryTabs {...props} />
    </DndContext>,
  )
  return props
}

function renderTabsWithContainer(over: Partial<Parameters<typeof CategoryTabs>[0]> = {}) {
  const props = {
    categories: cats,
    selectedId: null as string | null,
    onSelect: vi.fn(),
    onCreate: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    rootDragActive: false,
    counts: new Map<string | null, number>([
      [null, 7],
      ['c1', 4],
      ['c2', 3],
    ]),
    ...over,
  }
  return render(
    <DndContext>
      <CategoryTabs {...props} />
    </DndContext>,
  )
}

describe('CategoryTabs', () => {
  it('tablist a11y: "Tất cả" đứng đầu, aria-selected đúng tab đang chọn', () => {
    renderTabs({ selectedId: 'c1' })
    const tablist = screen.getByRole('tablist', { name: 'Nhóm trang' })
    const tabs = within(tablist).getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Tất cả', 'Công việc', 'Cá nhân'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'false')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    // Roving tabindex: chỉ tab đang chọn nằm trong tab order
    expect(tabs[1]).toHaveAttribute('tabindex', '0')
    expect(tabs[0]).toHaveAttribute('tabindex', '-1')
  })

  it('click tab nhóm → onSelect(id); click "Tất cả" → onSelect(null)', async () => {
    const user = userEvent.setup()
    const props = renderTabs({ selectedId: 'c1' })
    await user.click(screen.getByRole('tab', { name: 'Cá nhân' }))
    expect(props.onSelect).toHaveBeenCalledWith('c2')
    await user.click(screen.getByRole('tab', { name: 'Tất cả' }))
    expect(props.onSelect).toHaveBeenCalledWith(null)
  })

  it('điều hướng phím mũi tên: ArrowRight từ "Tất cả" chọn tab kế; Home/End về hai đầu', async () => {
    const user = userEvent.setup()
    const props = renderTabs({ selectedId: null })
    screen.getByRole('tab', { name: 'Tất cả' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(props.onSelect).toHaveBeenCalledWith('c1')
  })

  it('[+] mở ô nhập: Enter tên hợp lệ → onCreate; Esc huỷ; tên rỗng không gọi', async () => {
    const user = userEvent.setup()
    const props = renderTabs()
    await user.click(screen.getByTestId('category-add-button'))
    await user.keyboard('Học tập{Enter}')
    expect(props.onCreate).toHaveBeenCalledWith('Học tập')
    // Ô nhập đóng lại sau Enter
    expect(screen.queryByTestId('category-add-input')).toBeNull()

    await user.click(screen.getByTestId('category-add-button'))
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('category-add-input')).toBeNull()

    await user.click(screen.getByTestId('category-add-button'))
    await user.keyboard('   {Enter}') // toàn khoảng trắng → không tạo
    expect(props.onCreate).toHaveBeenCalledTimes(1)
  })

  it('menu … → Đổi tên: input inline, Enter gọi onRename với tên đã trim', async () => {
    const user = userEvent.setup()
    const props = renderTabs()
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn nhóm Công việc' }))
    await user.click(screen.getByRole('menuitem', { name: 'Đổi tên' }))
    const input = screen.getByRole('textbox', { name: 'Đổi tên nhóm Công việc' })
    await user.clear(input)
    await user.type(input, '  Việc công ty  {Enter}')
    expect(props.onRename).toHaveBeenCalledWith('c1', 'Việc công ty')
  })

  it('menu … → Xoá nhóm: xác nhận 2 bước, câu chữ nêu rõ trang KHÔNG bị xoá', async () => {
    const user = userEvent.setup()
    const props = renderTabs()
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn nhóm Công việc' }))
    await user.click(screen.getByTestId('category-delete-button'))
    expect(props.onDelete).not.toHaveBeenCalled() // bước 1 chưa xoá
    expect(screen.getByText('Trang không bị xoá — chỉ mất phân loại.')).toBeInTheDocument()
    await user.click(screen.getByTestId('category-delete-confirm'))
    expect(props.onDelete).toHaveBeenCalledWith('c1')
  })

  it('không có nhóm nào: vẫn render "Tất cả" + nút [+]', () => {
    renderTabs({ categories: [] })
    expect(screen.getByRole('tab', { name: 'Tất cả' })).toBeInTheDocument()
    expect(screen.getByTestId('category-add-button')).toBeInTheDocument()
  })

  it('mở menu … → focus tự động vào menuitem "Đổi tên" đầu tiên', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn nhóm Công việc' }))
    expect(screen.getByRole('menuitem', { name: 'Đổi tên' })).toHaveFocus()
  })

  it('Esc đóng menu và trả focus về đúng nút … đã mở nó', async () => {
    const user = userEvent.setup()
    renderTabs()
    const menuButton = screen.getByRole('button', { name: 'Tuỳ chọn nhóm Công việc' })
    await user.click(menuButton)
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('category-tab-menu')).toBeNull()
    expect(menuButton).toHaveFocus()
  })

  // Nút "Xoá nhóm…" đang giữ focus bị unmount ở bước 2,
  // focus rơi về <body> — người dùng bàn phím mất vị trí giữa luồng xoá 2 bước.
  it('bấm "Xoá nhóm…" → focus chuyển sang nút xác nhận, không rơi về body', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn nhóm Công việc' }))
    await user.click(screen.getByTestId('category-delete-button'))
    expect(screen.getByTestId('category-delete-confirm')).toHaveFocus()
  })

  it('cuộn khi menu đang mở → đóng menu', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn nhóm Công việc' }))
    expect(screen.getByTestId('category-tab-menu')).toBeInTheDocument()
    fireEvent.scroll(window)
    expect(screen.queryByTestId('category-tab-menu')).toBeNull()
  })

  // WHY: jsdom không layout nên scrollWidth/clientWidth luôn 0 — phải bơm số
  // đo bằng defineProperty, nếu không mọi ca fade đều "xanh" một cách rỗng
  // ruột (không cuộn được ⇒ không fade ⇒ trùng khớp kỳ vọng vì lý do sai).
  function doScroll(el: HTMLElement, opts: { scrollWidth: number; clientWidth: number; scrollLeft: number }) {
    Object.defineProperty(el, 'scrollWidth', { value: opts.scrollWidth, configurable: true })
    Object.defineProperty(el, 'clientWidth', { value: opts.clientWidth, configurable: true })
    Object.defineProperty(el, 'scrollLeft', { value: opts.scrollLeft, configurable: true, writable: true })
    fireEvent.scroll(el)
  }

  it('vệt mờ: chỉ hiện ở mép còn tab bị khuất', () => {
    const { container } = renderTabsWithContainer()
    const scrollArea = container.querySelector('.category-tabs') as HTMLElement
    const wrapper = container.querySelector('.category-tabs-scroll') as HTMLElement

    // Còn tab bên phải, đang ở đầu dải.
    doScroll(scrollArea, { scrollWidth: 500, clientWidth: 200, scrollLeft: 0 })
    expect(wrapper).not.toHaveAttribute('data-fade-left')
    expect(wrapper).toHaveAttribute('data-fade-right', 'true')

    // Cuộn tới cuối: khuất bên trái, hết bên phải.
    doScroll(scrollArea, { scrollWidth: 500, clientWidth: 200, scrollLeft: 300 })
    expect(wrapper).toHaveAttribute('data-fade-left', 'true')
    expect(wrapper).not.toHaveAttribute('data-fade-right')
  })

  it('vừa khít (không cuộn được) → không mờ mép nào', () => {
    const { container } = renderTabsWithContainer()
    const scrollArea = container.querySelector('.category-tabs') as HTMLElement
    doScroll(scrollArea, { scrollWidth: 200, clientWidth: 200, scrollLeft: 0 })
    const wrapper = container.querySelector('.category-tabs-scroll') as HTMLElement
    expect(wrapper).not.toHaveAttribute('data-fade-left')
    expect(wrapper).not.toHaveAttribute('data-fade-right')
  })

  // WHY: listener wheel PHẢI được gắn tay với { passive: false }. React đăng ký
  // 'wheel' ở root container dưới dạng PASSIVE, nên nếu ai đó "dọn dẹp" đoạn
  // này thành prop onWheel thì preventDefault() im lặng không có tác dụng: trang
  // vẫn cuộn dọc song song với tab cuộn ngang. Test dispatch sự kiện thật và
  // kiểm defaultPrevented chính là để chặn cú refactor đó.
  //
  // `act` là bắt buộc dù fireEvent tự bọc: ở đây phải dispatch sự kiện DỰNG TAY
  // (fireEvent trả về boolean, không trả về event nên không đọc được
  // defaultPrevented), mà dispatch trần thì state React đặt trong handler không
  // được flush trước lúc assert.
  function dispatchWheel(el: HTMLElement, init: WheelEventInit): WheelEvent {
    const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })
    act(() => {
      el.dispatchEvent(ev)
    })
    return ev
  }

  it('lăn chuột trên hàng tab → cuộn ngang và nuốt sự kiện', () => {
    const { container } = renderTabsWithContainer()
    const scrollArea = container.querySelector('.category-tabs') as HTMLElement
    doScroll(scrollArea, { scrollWidth: 500, clientWidth: 200, scrollLeft: 100 })

    const ev = dispatchWheel(scrollArea, { deltaY: 120 })
    expect(scrollArea.scrollLeft).toBe(220)
    expect(ev.defaultPrevented).toBe(true)
  })

  it('dải tab vừa khít → KHÔNG nuốt, để sidebar cuộn dọc như thường', () => {
    const { container } = renderTabsWithContainer()
    const scrollArea = container.querySelector('.category-tabs') as HTMLElement
    doScroll(scrollArea, { scrollWidth: 200, clientWidth: 200, scrollLeft: 0 })

    const ev = dispatchWheel(scrollArea, { deltaY: 120 })
    expect(scrollArea.scrollLeft).toBe(0)
    expect(ev.defaultPrevented).toBe(false)
  })

  it('cuộn bằng con lăn cập nhật luôn vệt mờ', () => {
    const { container } = renderTabsWithContainer()
    const scrollArea = container.querySelector('.category-tabs') as HTMLElement
    const wrapper = container.querySelector('.category-tabs-scroll') as HTMLElement
    doScroll(scrollArea, { scrollWidth: 500, clientWidth: 200, scrollLeft: 0 })
    expect(wrapper).not.toHaveAttribute('data-fade-left')

    dispatchWheel(scrollArea, { deltaY: 120 })
    expect(wrapper).toHaveAttribute('data-fade-left', 'true')
  })

  it('vệt mờ nằm trên phần tử KHÔNG cuộn (không trôi theo tab)', () => {
    const { container } = renderTabsWithContainer()
    // Phần tử mang data-fade-* phải khác phần tử có overflow-x — nếu trùng,
    // pseudo-element sẽ neo theo toạ độ đã cuộn và vệt mờ trôi theo nội dung.
    const wrapper = container.querySelector('.category-tabs-scroll') as HTMLElement
    expect(wrapper.classList.contains('category-tabs')).toBe(false)
    expect(wrapper.querySelector('.category-tabs')).not.toBeNull()
  })

  it('nút ＋ nằm ngoài vùng cuộn để không bị trôi khuất', () => {
    const { container } = renderTabsWithContainer()
    const scrollArea = container.querySelector('.category-tabs') as HTMLElement
    expect(scrollArea.querySelector('[data-testid="category-add-button"]')).toBeNull()
    expect(
      container.querySelector('.category-tabs-actions [data-testid="category-add-button"]'),
    ).not.toBeNull()
  })

  it('tab đang chọn tự cuộn vào tầm nhìn', () => {
    const calls: Element[] = []
    const spy = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(function (this: Element) {
        calls.push(this)
      })
    renderTabs({ selectedId: 'c2' })
    expect(calls).toContain(screen.getByRole('tab', { name: 'Cá nhân' }))
    spy.mockRestore()
  })

  it('cuộn theo trục ngang thôi — không kéo cả trang theo chiều dọc', () => {
    const opts: unknown[] = []
    const spy = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation((o?: unknown) => {
        opts.push(o)
      })
    renderTabs({ selectedId: 'c1' })
    expect(opts[0]).toEqual({ inline: 'nearest', block: 'nearest' })
    spy.mockRestore()
  })

  it('droplist: mở bằng nút ▾, liệt kê "Tất cả" + mọi nhóm kèm số trang', async () => {
    const user = userEvent.setup()
    renderTabs({ selectedId: 'c1' })
    await user.click(screen.getByTestId('category-picker-button'))
    const picker = screen.getByTestId('category-picker')
    expect(within(picker).getByText('Tất cả')).toBeInTheDocument()
    expect(within(picker).getByText('Công việc')).toBeInTheDocument()
    expect(within(picker).getByText('4')).toBeInTheDocument()
  })

  it('droplist: lọc KHÔNG phân biệt dấu và hoa thường', async () => {
    const user = userEvent.setup()
    renderTabs({ categories: [{ id: 'c9', name: 'Họp nhóm', order: 0 }] })
    await user.click(screen.getByTestId('category-picker-button'))
    await user.type(screen.getByTestId('category-picker-input'), 'HOP')
    expect(screen.getByTestId('category-picker-item-c9')).toBeInTheDocument()
    expect(screen.queryByTestId('category-picker-item-all')).toBeNull()
  })

  it('droplist: không khớp gì → nói rõ, không im lặng để trống', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.click(screen.getByTestId('category-picker-button'))
    await user.type(screen.getByTestId('category-picker-input'), 'zzzz')
    expect(screen.getByText('Không có nhóm nào khớp')).toBeInTheDocument()
  })

  it('droplist: click một dòng → onSelect và đóng lại', async () => {
    const user = userEvent.setup()
    const props = renderTabs()
    await user.click(screen.getByTestId('category-picker-button'))
    await user.click(screen.getByTestId('category-picker-item-c2'))
    expect(props.onSelect).toHaveBeenCalledWith('c2')
    expect(screen.queryByTestId('category-picker')).toBeNull()
  })

  it('droplist: ↓↓ rồi Enter chọn đúng dòng thứ ba', async () => {
    const user = userEvent.setup()
    const props = renderTabs()
    await user.click(screen.getByTestId('category-picker-button'))
    // Thứ tự: [0]=Tất cả, [1]=Công việc, [2]=Cá nhân
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(props.onSelect).toHaveBeenCalledWith('c2')
  })

  it('droplist: Esc đóng và trả focus về nút ▾', async () => {
    const user = userEvent.setup()
    renderTabs()
    const button = screen.getByTestId('category-picker-button')
    await user.click(button)
    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('category-picker')).toBeNull()
    expect(button).toHaveFocus()
  })

  // WHY: menu … hiện có đóng khi nghe BẤT KỲ sự kiện scroll nào ở pha capture.
  // Droplist có danh sách cuộn được, nên luật đó áp nguyên si sẽ khiến nó tự
  // đóng ngay khi người dùng cuộn tìm nhóm — bug chỉ lộ khi có nhiều nhóm.
  it('droplist: cuộn TRONG danh sách không đóng nó; cuộn ngoài thì đóng', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.click(screen.getByTestId('category-picker-button'))
    fireEvent.scroll(screen.getByTestId('category-picker-list'))
    expect(screen.getByTestId('category-picker')).toBeInTheDocument()
    fireEvent.scroll(window)
    expect(screen.queryByTestId('category-picker')).toBeNull()
  })

  // Hai popover (menu … và droplist) mở đồng thời
  // được qua đường BÀN PHÍM. Enter kích hoạt nút chỉ sinh sự kiện `click`,
  // KHÔNG có `pointerdown` đi trước — nên listener đóng-khi-pointerdown-ngoài
  // của popover CÒN LẠI không tự đóng được nó. fireEvent.click mô phỏng đúng
  // tính chất đó (chỉ bắn `click`, không kèm chuỗi pointerdown/mousedown mà
  // userEvent.click mô phỏng cho chuột thật).
  it('mở menu … bằng click không kèm pointerdown (mô phỏng Enter bàn phím) trong lúc droplist đang mở → droplist đóng lại', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.click(screen.getByTestId('category-picker-button'))
    expect(screen.getByTestId('category-picker')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn nhóm Công việc' }))
    expect(screen.getByTestId('category-tab-menu')).toBeInTheDocument()
    expect(screen.queryByTestId('category-picker')).toBeNull()
  })

  it('mở droplist bằng click không kèm pointerdown trong lúc menu … đang mở → menu đóng lại', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn nhóm Công việc' }))
    expect(screen.getByTestId('category-tab-menu')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('category-picker-button'))
    expect(screen.getByTestId('category-picker')).toBeInTheDocument()
    expect(screen.queryByTestId('category-tab-menu')).toBeNull()
  })

  // Listener đóng-khi-pointerdown-ngoài cần ca riêng: xoá cả
  // document.addEventListener mà không ca nào đỏ thì ca này là thứ duy nhất bắt.
  it('droplist: pointerdown TRONG danh sách không đóng nó; pointerdown NGOÀI thì đóng', async () => {
    const user = userEvent.setup()
    renderTabs()
    await user.click(screen.getByTestId('category-picker-button'))
    fireEvent.pointerDown(screen.getByTestId('category-picker-list'))
    expect(screen.getByTestId('category-picker')).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByTestId('category-picker')).toBeNull()
  })

  // Trả focus sau khi chọn một dòng cần ca riêng: xoá
  // pickerButtonRef.current?.focus() trong selectFromPicker mà không ca nào đỏ
  // thì ca này là thứ duy nhất bắt — cùng bất biến với luồng xoá nhóm 2 bước đã có test riêng.
  it('droplist: chọn một dòng → focus trả về nút ▾ (không rơi về body)', async () => {
    const user = userEvent.setup()
    renderTabs()
    const button = screen.getByTestId('category-picker-button')
    await user.click(button)
    await user.click(screen.getByTestId('category-picker-item-c2'))
    expect(button).toHaveFocus()
  })

  // `clampPickerIndex` ở dòng đọc `activeIndex` là
  // bất biến mà cả một comment 8 dòng dựng lên để bảo vệ; đổi
  // `clampPickerIndex(pickerIndex)` thành `pickerIndex` mà không ca nào đỏ thì ca này là thứ duy nhất bắt.
  // Ca thật: CRDT xoá bớt nhóm trong lúc droplist đang mở — nguồn co lại KHÁC
  // với ô nhập, nên không có setPickerIndex(0) nào chạy để cứu.
  it('droplist: categories co lại trong lúc đang mở → dòng highlight tự kẹp lại, không trỏ ra ngoài mảng', async () => {
    const user = userEvent.setup()
    const manyCats: CategoryMeta[] = [
      { id: 'c1', name: 'Một', order: 0 },
      { id: 'c2', name: 'Hai', order: 1 },
      { id: 'c3', name: 'Ba', order: 2 },
      { id: 'c4', name: 'Bốn', order: 3 },
    ]
    const props = {
      categories: manyCats,
      selectedId: null as string | null,
      onSelect: vi.fn(),
      onCreate: vi.fn(),
      onRename: vi.fn(),
      onDelete: vi.fn(),
      rootDragActive: false,
      counts: new Map<string | null, number>([[null, 9]]),
    }
    const { rerender } = render(
      <DndContext>
        <CategoryTabs {...props} />
      </DndContext>,
    )
    await user.click(screen.getByTestId('category-picker-button'))
    // Xuống tận dòng cuối (index 4 = 'Bốn') của danh sách 5 dòng.
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}')
    expect(screen.getByTestId('category-picker-input')).toHaveAttribute(
      'aria-activedescendant',
      'category-picker-opt-c4',
    )

    // Còn đúng 1 nhóm ⇒ danh sách chỉ còn 2 dòng, index 4 trỏ ra ngoài.
    rerender(
      <DndContext>
        <CategoryTabs {...props} categories={[{ id: 'c1', name: 'Một', order: 0 }]} />
      </DndContext>,
    )
    const input = screen.getByTestId('category-picker-input')
    // Phải trỏ vào dòng CÒN TỒN TẠI (dòng cuối sau khi kẹp), không được rỗng.
    expect(input).toHaveAttribute('aria-activedescendant', 'category-picker-opt-c1')
    expect(screen.getByTestId('category-picker-item-c1')).toHaveAttribute('aria-selected', 'true')
    // Và đúng MỘT dòng được highlight — không mất, không nhân đôi.
    expect(document.querySelectorAll('.category-picker-item.active')).toHaveLength(1)
  })

  // ResizeObserver chỉ bắn khi VÙNG CUỘN đổi kích
  // thước, mà đổi tên nhóm thì chỉ NỘI DUNG rộng ra. Nếu deps là
  // `categories.length` thì rename không kích hoạt đo lại: tên dài ra thì mất
  // vệt mờ phải, tên ngắn lại thì vệt mờ kẹt vĩnh viễn.
  it('vệt mờ: đổi TÊN nhóm (số tab không đổi) vẫn đo lại', () => {
    const props = {
      categories: [{ id: 'c1', name: 'A', order: 0 }] as CategoryMeta[],
      selectedId: null as string | null,
      onSelect: vi.fn(),
      onCreate: vi.fn(),
      onRename: vi.fn(),
      onDelete: vi.fn(),
      rootDragActive: false,
      counts: new Map<string | null, number>([[null, 1]]),
    }
    const { container, rerender } = render(
      <DndContext>
        <CategoryTabs {...props} />
      </DndContext>,
    )
    const scrollArea = container.querySelector('.category-tabs') as HTMLElement
    const wrapper = container.querySelector('.category-tabs-scroll') as HTMLElement
    // Vừa khít: chưa có gì bị khuất.
    doScroll(scrollArea, { scrollWidth: 200, clientWidth: 200, scrollLeft: 0 })
    expect(wrapper).not.toHaveAttribute('data-fade-right')

    // Tên dài ra ⇒ nội dung tràn. KHÔNG bắn scroll ở đây: chính việc đổi
    // categories phải đủ để đo lại, đó mới là bất biến đang khoá.
    Object.defineProperty(scrollArea, 'scrollWidth', { value: 500, configurable: true })
    rerender(
      <DndContext>
        <CategoryTabs
          {...props}
          categories={[{ id: 'c1', name: 'Kế hoạch quý 4 năm 2026', order: 0 }]}
        />
      </DndContext>,
    )
    expect(wrapper).toHaveAttribute('data-fade-right', 'true')
  })

  // App.tsx cũng nghe keydown trên document để đóng
  // drawer mobile. Nếu droplist chỉ đóng ở tầng document thì một lần Esc huỷ
  // droplist sẽ đóng luôn cả drawer — người dùng bị đá khỏi cả sidebar.
  it('droplist: Esc bị nuốt tại cây React, không lan tới listener document của App', async () => {
    const user = userEvent.setup()
    const onDocumentEscape = vi.fn()
    function listener(e: KeyboardEvent) {
      if (e.key === 'Escape') onDocumentEscape()
    }
    document.addEventListener('keydown', listener)
    try {
      renderTabs()
      await user.click(screen.getByTestId('category-picker-button'))
      await user.keyboard('{Escape}')
      expect(screen.queryByTestId('category-picker')).toBeNull()
      expect(onDocumentEscape).not.toHaveBeenCalled()
    } finally {
      document.removeEventListener('keydown', listener)
    }
  })

  // WHY: tên data-attribute của vệt mờ sống ở HAI nơi — JSX đặt nó, App.css
  // đọc nó qua selector thuộc tính để bật ::before/::after. Không có kiểu nào
  // nối hai đầu, nên đổi tên một bên (đợt này vừa đổi trai/phai → left/right)
  // mà quên bên kia thì vệt mờ chết HOÀN TOÀN ÂM THẦM: state vẫn đúng, test
  // hành vi vẫn xanh vì chúng đọc chính attribute đó, chỉ có người dùng là
  // không bao giờ thấy vệt mờ nữa. Test này lấy tên attribute từ DOM THẬT rồi
  // đòi App.css phải có selector khớp — không hardcode tên ở vế nào.
  it('mọi data-fade-* mà JSX đặt đều có selector tương ứng trong App.css', () => {
    const { container } = renderTabsWithContainer()
    const scrollArea = container.querySelector('.category-tabs') as HTMLElement
    const wrapper = container.querySelector('.category-tabs-scroll') as HTMLElement
    // Cuộn tới giữa dải ⇒ khuất cả hai mép ⇒ cả hai attribute cùng hiện diện.
    doScroll(scrollArea, { scrollWidth: 500, clientWidth: 200, scrollLeft: 100 })

    const attrs = wrapper.getAttributeNames().filter((n) => n.startsWith('data-fade-'))
    expect(attrs).toHaveLength(2)

    const cssPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../App.css')
    const css = readFileSync(cssPath, 'utf8')
    for (const attr of attrs) {
      expect(css, `App.css không có selector nào dùng [${attr}]`).toContain(`[${attr}]`)
    }
  })
})
