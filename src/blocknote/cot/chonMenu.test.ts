import { afterEach, describe, expect, it, vi } from 'vitest'
import { taoMenuChon, tinhViTriPopover, type MenuChon } from './chonMenu'

const MUC = ['Chưa làm', 'Đang làm', 'Xong']

let menu: MenuChon | null = null

/** Rect giả cho ô neo — jsdom trả toàn 0 nên phải tự dựng, và chính vì vậy mọi
 *  phép tính vị trí đã tách sang `tinhViTriPopover` (hàm thuần) để test được. */
function rectO(): DOMRect {
  return new DOMRect(120, 200, 160, 36)
}

function dung(hienTai = 'Đang làm', onChon = vi.fn(), neo: () => DOMRect | null = rectO) {
  menu = taoMenuChon({ luaChon: MUC, giaTriHienTai: () => hienTai, onChon, neo })
  return { menu, onChon }
}

function popover(): HTMLElement | null {
  return document.querySelector('.cot-chon-popover')
}

function mucList(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.cot-chon-muc'))
}

/** Bắn phím ĐÚNG đường production: `cotExtension` gọi `xuLyPhim` từ
 *  `handleKeyDown` của ProseMirror, KHÔNG có listener DOM nào trên popover.
 *  Bắn `dispatchEvent` vào popover sẽ xanh rỗng ruột vì chẳng ai nghe. */
function phim(key: string): { nuot: boolean; event: KeyboardEvent } {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  return { nuot: menu!.xuLyPhim(event), event }
}

afterEach(() => {
  menu?.destroy()
  menu = null
  document.body.replaceChildren()
})

/**
 * MENU MỞ BẰNG CHUỘT KHÔNG GIÀNH PHÍM NÀO.
 *
 * Vì không còn nút, danh sách bung ra ở MỌI cú bấm vào ô — kể cả khi
 * người dùng chỉ định đặt con trỏ để sửa chữ. Giữ hợp đồng phím của combobox
 * trong trạng thái đó gây ba lỗi đã đo được trên editor thật:
 *  - Enter XOÁ chữ vừa gõ tay và thay bằng mục đầu danh sách (gõ `Trễ hạn` →
 *    Enter → ô thành `Chưa làm`). Doc là CRDT nên giá trị sai lan sang mọi máy.
 *  - Home/End không đưa con trỏ về đầu/cuối dòng nữa.
 *  - ↑/↓ không di chuyển được sang hàng trên/dưới của bảng.
 * Nên: menu chỉ giành phím sau khi người dùng CHỦ ĐỘNG mở nó bằng bàn phím
 * (Alt+↓ — `mo(true)`), vì `↓` trần là phím di
 * chuyển con trỏ. Mở bằng chuột thì danh sách chỉ là bảng gợi ý bấm-để-chọn.
 */
describe('menu mở bằng CHUỘT — không giành phím của ô', () => {
  it('Enter KHÔNG bị nuốt và KHÔNG chọn gì — chữ gõ tay phải sống sót', () => {
    const { menu, onChon } = dung('Trễ hạn')
    menu.mo()
    expect(phim('Enter').nuot).toBe(false)
    expect(onChon).not.toHaveBeenCalled()
  })

  it('Home/End/↑/↓ KHÔNG bị nuốt — vẫn là phím của ô', () => {
    const { menu } = dung()
    menu.mo()
    for (const key of ['Home', 'End', 'ArrowDown', 'ArrowUp']) {
      expect(phim(key).nuot, `${key} phải chảy tiếp vào ô`).toBe(false)
    }
  })

  it('không mục nào được đánh dấu hoạt động — không có gì để Enter áp vào', () => {
    const { menu } = dung('Xong')
    menu.mo()
    expect(mucList().filter((li) => li.classList.contains('is-active'))).toHaveLength(0)
  })

  it('vẫn chọn được BẰNG CHUỘT — đó là lối dùng chính của menu mở bằng chuột', () => {
    const { menu, onChon } = dung()
    menu.mo()
    mucList()[2].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onChon).toHaveBeenCalledWith('Xong')
  })

  it('Escape vẫn đóng và vẫn nuốt — người dùng cần một đường tắt bảng gợi ý', () => {
    const { menu } = dung()
    menu.mo()
    expect(phim('Escape').nuot).toBe(true)
    expect(popover()).toBeNull()
  })
})

describe('menu mở bằng BÀN PHÍM (Alt+↓) — giành phím như combobox', () => {
  it('↓ và Enter chọn được, và cả hai đều bị nuốt', () => {
    const { menu, onChon } = dung('Chưa làm')
    menu.mo(true)
    expect(phim('ArrowDown').nuot).toBe(true)
    expect(phim('Enter').nuot).toBe(true)
    expect(onChon).toHaveBeenCalledWith('Đang làm')
  })

  it('mở ra là mục khớp giá trị ô đã hoạt động sẵn', () => {
    const { menu, onChon } = dung('Xong')
    menu.mo(true)
    phim('Enter')
    expect(onChon).toHaveBeenCalledWith('Xong')
  })

  it('giá trị ô NGOÀI danh sách → bắt đầu từ mục đầu', () => {
    const { menu, onChon } = dung('Trễ hạn')
    menu.mo(true)
    phim('Enter')
    expect(onChon).toHaveBeenCalledWith('Chưa làm')
  })

  it('Home/End giành được phím ở trạng thái này', () => {
    const { menu, onChon } = dung('Đang làm')
    menu.mo(true)
    expect(phim('End').nuot).toBe(true)
    phim('Enter')
    expect(onChon).toHaveBeenCalledWith('Xong')
  })

  // Menu đang mở sẵn bằng chuột rồi người dùng bấm Alt+↓ để chuyển sang điều
  // hướng bằng bàn phím — không được bắt họ đóng rồi mở lại.
  it('đang mở bằng chuột, gọi mo(true) thì chuyển sang giành phím', () => {
    const { menu, onChon } = dung('Chưa làm')
    menu.mo()
    expect(phim('Enter').nuot).toBe(false)
    menu.mo(true)
    expect(phim('Enter').nuot).toBe(true)
    expect(onChon).toHaveBeenCalledWith('Chưa làm')
  })
})

describe('vòng đời — những thứ đột biến từng sống sót', () => {
  /**
   * 5 ca `tinhViTriPopover` khoá phép tính rất chắc, nhưng KHÔNG ca nào chứng
   * minh kết quả được GHI vào DOM: đột biến xoá cả hai dòng
   * `popover.style.top/left = …` vẫn cho 62/62 xanh. Số dưới đây tính tay từ
   * `rectO()`: `neo.bottom = 200 + 36 = 236`, cộng `KHE = 4` → 240.
   */
  it('mo() ÁP toạ độ đã tính vào style — không chỉ tính rồi bỏ', () => {
    dung().menu.mo()
    expect(popover()!.style.top).toBe('240px')
    expect(popover()!.style.left).toBe('120px')
  })

  it('dong() gỡ HẾT listener — không còn nghe resize/scroll/pointerdown', () => {
    const neo = vi.fn(rectO)
    menu = taoMenuChon({ luaChon: MUC, giaTriHienTai: () => 'Xong', onChon: vi.fn(), neo })
    menu.mo()
    menu.dong()
    neo.mockClear()
    window.dispatchEvent(new Event('resize'))
    window.dispatchEvent(new Event('scroll'))
    document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(neo, 'menu đã đóng mà vẫn còn listener sống').not.toHaveBeenCalled()
  })

  it('destroy() khi ĐANG MỞ cũng gỡ hết listener', () => {
    const neo = vi.fn(rectO)
    menu = taoMenuChon({ luaChon: MUC, giaTriHienTai: () => 'Xong', onChon: vi.fn(), neo })
    menu.mo()
    menu.destroy()
    menu = null
    neo.mockClear()
    window.dispatchEvent(new Event('resize'))
    expect(neo).not.toHaveBeenCalled()
  })

  // Bảng bị một peer collab xoá trong lúc menu đang mở: ô neo biến mất khỏi
  // DOM, popover phải tự đóng chứ không treo lơ lửng giữa màn hình.
  it('neo() chuyển sang null SAU khi đã mở → capNhat tự đóng', () => {
    let coO = true
    menu = taoMenuChon({
      luaChon: MUC,
      giaTriHienTai: () => 'Xong',
      onChon: vi.fn(),
      neo: () => (coO ? rectO() : null),
    })
    menu.mo()
    expect(popover()).not.toBeNull()
    coO = false
    menu.capNhat()
    expect(popover()).toBeNull()
    expect(menu.dangMo()).toBe(false)
  })

  /**
   * `capNhat()` chạy ở MỌI transaction (kể cả transaction sửa một ô khác, hoặc
   * của một peer collab). Vẽ lại mà tính lại mục hoạt động từ đầu là xoá sạch
   * lựa chọn bàn phím của người dùng: đo được `↓ ↓` rồi một transaction ở ô
   * khác → Enter áp mục 0 thay vì mục 2.
   */
  it('capNhat() GIỮ mục đang chọn — transaction ở chỗ khác không cướp lựa chọn', () => {
    const { menu, onChon } = dung('Chưa làm')
    menu.mo(true)
    phim('ArrowDown')
    phim('ArrowDown')
    menu.capNhat()
    phim('Enter')
    expect(onChon).toHaveBeenCalledWith('Xong')
  })
})

describe('một con trỏ chọn duy nhất cho cả chuột lẫn bàn phím', () => {
  // `cot.css` bỏ hẳn `:hover` riêng: gộp `:hover` với `.is-active` trong cùng
  // một khai báo KHÔNG hợp nhất chúng, và hai dòng cùng sáng thì người dùng
  // không biết Enter sẽ áp dòng nào.
  it('rê chuột lên một mục dời .is-active sang đúng mục đó, không để hai dòng sáng', () => {
    const { menu } = dung('Chưa làm')
    menu.mo(true)
    mucList()[2].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    expect(mucList().map((li) => li.classList.contains('is-active'))).toEqual([false, false, true])
  })

  it('rê chuột rồi bấm Enter áp đúng mục đang rê', () => {
    const { menu, onChon } = dung('Chưa làm')
    menu.mo(true)
    mucList()[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    phim('Enter')
    expect(onChon).toHaveBeenCalledWith('Đang làm')
  })
})

describe('a11y — combobox không nhận focus', () => {
  function dungCoAria() {
    const host = document.createElement('div')
    host.contentEditable = 'true'
    document.body.appendChild(host)
    menu = taoMenuChon({
      luaChon: MUC,
      giaTriHienTai: () => 'Chưa làm',
      onChon: vi.fn(),
      neo: rectO,
      phanTuAria: host,
    })
    return { menu, host }
  }

  /**
   * Menu CỐ Ý không nhận focus (ràng buộc sống còn — xem docblock `chonMenu`),
   * nên `aria-activedescendant` phải nằm trên phần tử ĐANG GIỮ focus, tức chính
   * vùng contenteditable của editor. Đặt nó trên `<ul>` ở `body` như bản đầu là
   * vô hiệu: trình đọc màn hình chỉ đọc thuộc tính này trên phần tử có focus, và
   * `<ul>` đó lại nằm ngoài cây editor nên cũng không có đường `aria-owns` tới.
   */
  it('khi mở: phần tử giữ focus mang aria-expanded và trỏ tới danh sách', () => {
    const { menu, host } = dungCoAria()
    menu.mo()
    expect(host.getAttribute('aria-expanded')).toBe('true')
    const idList = document.querySelector('.cot-chon-list')!.id
    expect(host.getAttribute('aria-controls')).toBe(idList)
    expect(host.getAttribute('aria-owns')).toBe(idList)
  })

  it('điều hướng bàn phím báo mục hoạt động qua aria-activedescendant', () => {
    const { menu, host } = dungCoAria()
    menu.mo(true)
    phim('ArrowDown')
    expect(host.getAttribute('aria-activedescendant')).toBe(mucList()[1].id)
  })

  it('đóng lại thì dọn sạch mọi thuộc tính ARIA đã đặt', () => {
    const { menu, host } = dungCoAria()
    menu.mo(true)
    menu.dong()
    for (const attr of ['aria-expanded', 'aria-controls', 'aria-owns', 'aria-activedescendant']) {
      expect(host.hasAttribute(attr), `còn sót ${attr}`).toBe(false)
    }
  })
})

describe('tinhViTriPopover', () => {
  const HOP = { width: 170, height: 106 }

  it('đủ chỗ bên dưới → nằm ngay dưới ô, thẳng mép trái ô', () => {
    const v = tinhViTriPopover(new DOMRect(120, 200, 160, 36), HOP, 1440, 900)
    expect(v).toEqual({ top: 240, left: 120 })
  })

  it('chật bên dưới nhưng rộng bên trên → lật LÊN trên ô', () => {
    const v = tinhViTriPopover(new DOMRect(120, 700, 160, 36), HOP, 1440, 800)
    expect(v.top).toBe(700 - 106 - 4)
  })

  it('ô sát mép phải → kẹp lại để chừa lề 8px, không tràn ngang', () => {
    const v = tinhViTriPopover(new DOMRect(1350, 200, 80, 36), HOP, 1440, 900)
    expect(v.left).toBe(1440 - 170 - 8)
  })

  // Thu cửa sổ tới mức chính Ô nằm ngoài
  // viewport thì nhánh "lật lên" cho ra toạ độ vẫn tràn đáy 29px — thiếu phép
  // kẹp cuối. Không ca nào trong jsdom bắt được nếu phép tính còn nằm trong
  // hàm đọc `getBoundingClientRect()`.
  it('ô bị đẩy RA NGOÀI viewport → popover vẫn nằm trọn trong viewport', () => {
    const v = tinhViTriPopover(new DOMRect(120, 353, 160, 36), HOP, 1440, 320)
    expect(v.top).toBeGreaterThanOrEqual(8)
    expect(v.top + HOP.height).toBeLessThanOrEqual(320 - 8)
  })

  it('viewport thấp hơn cả popover → dính mép trên, không toạ độ âm', () => {
    const v = tinhViTriPopover(new DOMRect(120, 40, 160, 36), { width: 170, height: 400 }, 1440, 300)
    expect(v.top).toBe(8)
  })
})

describe('taoMenuChon', () => {
  it('khởi đầu ĐÓNG — không dựng sẵn phần tử nào trong tài liệu', () => {
    const { menu } = dung()
    expect(menu.dangMo()).toBe(false)
    expect(popover()).toBeNull()
    // Không còn nút: cả tính năng chỉ là popover, mở bằng cú bấm vào chính ô.
    expect(document.querySelector('.cot-chon-nut')).toBeNull()
  })

  it('mo() gắn popover vào BODY', () => {
    const { menu } = dung()
    menu.mo()
    expect(popover()).not.toBeNull()
    expect(popover()!.parentElement).toBe(document.body)
    expect(menu.dangMo()).toBe(true)
  })

  // Ràng buộc SỐNG CÒN của thiết kế mới: con trỏ phải ở nguyên trong ô để gõ
  // tay tiếp được, nên menu KHÔNG được kéo focus đi. Bản cũ gọi `list.focus()`
  // và kiểm tay bắt được hậu quả: Escape xong focus rơi về body, gõ tiếp không
  // vào ô nữa.
  it('mo() KHÔNG cướp focus — chỗ đang gõ giữ nguyên', () => {
    const o = document.createElement('input')
    document.body.appendChild(o)
    o.focus()
    expect(document.activeElement).toBe(o)
    dung().menu.mo()
    expect(document.activeElement).toBe(o)
  })

  it('hiện đủ số mục, đúng thứ tự đã khai', () => {
    dung().menu.mo()
    expect(mucList().map((m) => m.textContent)).toEqual(MUC)
  })

  it('mục trùng giá trị đang có trong ô được đánh dấu aria-selected', () => {
    dung('Xong').menu.mo()
    expect(mucList().map((m) => m.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true'])
  })

  it('giá trị ô đọc LÚC MỞ, không phải lúc dựng', () => {
    let hienTai = 'Chưa làm'
    menu = taoMenuChon({ luaChon: MUC, giaTriHienTai: () => hienTai, onChon: vi.fn(), neo: rectO })
    hienTai = 'Xong'
    menu.mo()
    expect(mucList().map((m) => m.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true'])
  })

  it('capNhat() vẽ lại theo giá trị ô MỚI — gõ tay trong lúc menu đang mở', () => {
    let hienTai = 'Chưa làm'
    menu = taoMenuChon({ luaChon: MUC, giaTriHienTai: () => hienTai, onChon: vi.fn(), neo: rectO })
    menu.mo()
    expect(mucList().map((m) => m.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false'])
    hienTai = 'Xong'
    menu.capNhat()
    expect(mucList().map((m) => m.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true'])
  })

  it('ô không còn trong DOM (neo trả null) → không mở', () => {
    const { menu } = dung('Đang làm', vi.fn(), () => null)
    menu.mo()
    expect(popover()).toBeNull()
    expect(menu.dangMo()).toBe(false)
  })

  it('bấm một mục → gọi onChon đúng giá trị VÀ đóng menu', () => {
    const { menu, onChon } = dung()
    menu.mo()
    mucList()[2].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onChon).toHaveBeenCalledTimes(1)
    expect(onChon).toHaveBeenCalledWith('Xong')
    expect(popover()).toBeNull()
  })

  // Cú bấm vào mục nằm NGOÀI vùng contenteditable: không chặn thì trình duyệt
  // dời focus khỏi editor và con trỏ trong ô biến mất trước khi `click` chạy.
  it('mousedown trong popover bị preventDefault — không kéo focus khỏi ô', () => {
    dung().menu.mo()
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    mucList()[0].dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  // `mo(true)` ở bốn ca dưới đây KHÔNG phải chi tiết cho vui: menu chỉ
  // giành ↑/↓/Home/End/Enter khi được mở bằng BÀN PHÍM. Mở bằng chuột thì mọi
  // phím thuộc về ô — xem cụm "menu mở bằng CHUỘT" ở trên.
  it('mũi tên + Enter chọn đúng mục, không cần chuột', () => {
    const { menu, onChon } = dung('Chưa làm')
    menu.mo(true)
    expect(phim('ArrowDown').nuot).toBe(true)
    expect(phim('Enter').nuot).toBe(true)
    expect(onChon).toHaveBeenCalledTimes(1)
    expect(onChon).toHaveBeenCalledWith('Đang làm')
  })

  it('mũi tên chạy VÒNG, không kẹt ở hai đầu', () => {
    const { menu, onChon } = dung('Chưa làm')
    menu.mo(true)
    phim('ArrowUp')
    phim('Enter')
    expect(onChon).toHaveBeenCalledWith('Xong')
  })

  it('Home nhảy về mục ĐẦU, End nhảy về mục CUỐI', () => {
    const { menu, onChon } = dung('Đang làm')
    menu.mo(true)
    phim('Home')
    phim('Enter')
    expect(onChon).toHaveBeenNthCalledWith(1, 'Chưa làm')

    menu.mo(true)
    phim('End')
    phim('Enter')
    expect(onChon).toHaveBeenNthCalledWith(2, 'Xong')
  })

  it('Escape đóng, KHÔNG chọn gì, và nuốt phím', () => {
    const { menu, onChon } = dung()
    menu.mo()
    expect(phim('Escape').nuot).toBe(true)
    expect(popover()).toBeNull()
    expect(onChon).not.toHaveBeenCalled()
  })

  // Cốt lõi của "dropdown là lối tắt, không phải ràng buộc": mọi phím không
  // phải phím điều hướng phải chảy tiếp vào ô. Nuốt nhầm là người dùng gõ chữ
  // mà ô không nhận.
  it('phím thường KHÔNG bị nuốt và menu vẫn mở — gõ tay tiếp được', () => {
    const { menu } = dung()
    menu.mo()
    expect(phim('a').nuot).toBe(false)
    expect(phim('Backspace').nuot).toBe(false)
    expect(popover()).not.toBeNull()
  })

  it('Tab đóng menu nhưng KHÔNG nuốt — để editor nhảy sang ô kế', () => {
    const { menu } = dung()
    menu.mo()
    expect(phim('Tab').nuot).toBe(false)
    expect(popover()).toBeNull()
  })

  it('menu đang ĐÓNG thì không nuốt phím nào', () => {
    dung()
    expect(phim('ArrowDown').nuot).toBe(false)
    expect(phim('Escape').nuot).toBe(false)
  })

  it('bấm ra ngoài đóng menu; bấm TRONG popover thì không', () => {
    const { menu } = dung()
    menu.mo()
    popover()!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(popover()).not.toBeNull()
    document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(popover()).toBeNull()
  })

  it('owns() nhận popover và mục trong nó — dùng nội bộ để nhận biết bấm ra ngoài', () => {
    const { menu } = dung()
    menu.mo()
    expect(menu.owns(mucList()[0])).toBe(true)
    expect(menu.owns(popover())).toBe(true)
    expect(menu.owns(document.body)).toBe(false)
    expect(menu.owns(null)).toBe(false)
  })

  it('destroy gỡ CẢ popover đang mở khỏi body', () => {
    const { menu } = dung()
    menu.mo()
    menu.destroy()
    expect(popover()).toBeNull()
  })

  // 20 mục vượt
  // `max-height` của popover, không cuộn thì mục hoạt động biến mất khỏi tầm mắt.
  it('ArrowDown cuộn mục hoạt động vào tầm nhìn', () => {
    const spy = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { menu } = dung('Chưa làm')
    menu.mo(true)
    spy.mockClear()
    phim('ArrowDown')
    expect(spy).toHaveBeenCalledWith({ block: 'nearest' })
    expect(spy.mock.instances[0]).toBe(mucList()[1])
    spy.mockRestore()
  })
})
