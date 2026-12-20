/**
 * Danh sách chọn nhanh giá trị cho một ô bảng.
 *
 * MỞ BẰNG CÚ BẤM VÀO CHÍNH Ô, không có nút trung gian. Một nút 18×18 treo
 * ở mép phải ô **che ký tự cuối dòng ở cột hẹp** (`elementFromPoint` tại tâm
 * chữ trả về chính nút) và còn treo lại sau khi con trỏ đã đi nơi khác, nên
 * không có nút: ô thuộc cột có khai lựa chọn thì bấm vào là danh sách bung ra.
 *
 * KHÔNG import gì từ `@blocknote/*` hay prosemirror — module này chỉ là DOM
 * thuần nhận vào mấy callback, nên test được ở jsdom mà không mount editor và
 * phần nối vào ProseMirror (`cotExtension.ts`) mỏng đúng bằng phần đó.
 *
 * POPOVER NẰM Ở `document.body`, KHÔNG trong cây của editor — hai lý do đã ghi
 * ở `codeBlockToolbar`:
 *  - ProseMirror quan sát mọi DOM mutation bên trong view; mở/đóng menu là hàng
 *    chục mutation, để trong view thì phải nhờ `ignoreMutation` chặn đúng.
 *  - Phần tử nhận phím nằm trong vùng contenteditable sẽ tranh phím với PM.
 * Đổi lại phải tự định vị — xem `tinhViTriPopover()`.
 *
 * MENU KHÔNG NHẬN FOCUS. Đây là ràng buộc sống còn của thiết kế này, không
 * phải chi tiết: con trỏ phải ở nguyên trong ô để người dùng gõ tay tiếp được
 * (dropdown là LỐI TẮT, không phải ràng buộc). Gọi
 * `list.focus()` thì hậu quả là bấm Escape xong focus rơi về
 * `<body>`, gõ tiếp không vào ô nữa. Hệ quả: phím KHÔNG tới đây qua listener
 * DOM mà do `cotExtension` chuyển vào bằng `xuLyPhim()` từ `handleKeyDown`.
 */

import { t } from '../../i18n/dich'

export interface MenuChonOptions {
  /** Danh sách mục, đã bỏ mục rỗng bởi `luaChonTheoCot`. */
  luaChon: string[]
  /** Giá trị đang có trong ô. Gọi LÚC MỞ và mỗi lượt `capNhat`, không đọc lúc
   *  dựng: ô đổi nội dung liên tục trong khi menu vẫn đang mở. */
  giaTriHienTai: () => string
  onChon: (giaTri: string) => void
  /** Rect của Ô để neo popover, `null` khi ô không còn trong DOM (bảng vừa bị
   *  xoá, view vừa vẽ lại) — lúc đó menu tự đóng thay vì neo vào hư không. */
  neo: () => DOMRect | null
  /**
   * Phần tử ĐANG GIỮ FOCUS (trong app là `view.dom` của ProseMirror), nơi đặt
   * các thuộc tính ARIA của combobox.
   *
   * Phải là phần tử có focus chứ không phải `<ul>` của menu: trình đọc màn hình
   * chỉ đọc `aria-activedescendant` trên phần tử đang giữ focus, mà menu này CỐ
   * Ý không nhận focus. `<ul>` lại nằm ở `body`, ngoài cây editor, nên cũng cần
   * `aria-owns` bắc cầu tới. Bỏ trống thì menu chạy bình thường nhưng câm với
   * trình đọc màn hình — chỉ dùng cho test đơn vị.
   */
  phanTuAria?: HTMLElement
}

export interface MenuChon {
  /**
   * Mở, hoặc vẽ lại nếu đang mở. Đóng menu khi `neo()` trả `null`.
   *
   * `dieuHuong` = mở bằng BÀN PHÍM (Alt+↓): chỉ khi đó menu mới giành ↑/↓/
   * Home/End/Enter của ô — xem docblock đầu file. Gọi `mo(true)` trên một menu
   * đang mở sẵn bằng chuột sẽ chuyển nó sang chế độ giành phím.
   */
  mo: (dieuHuong?: boolean) => void
  dong: () => void
  dangMo: () => boolean
  /**
   * Sự kiện này có thuộc popover không — dùng NỘI BỘ cho `onPointerDownNgoai`
   * để biết một cú bấm ra ngoài có thật sự "ngoài" menu hay không.
   */
  owns: (target: EventTarget | null) => boolean
  /** Trả `true` nếu menu đã nuốt phím (bên gọi trả tiếp `true` cho ProseMirror). */
  xuLyPhim: (event: KeyboardEvent) => boolean
  /** Vẽ lại danh sách theo giá trị ô hiện tại và đặt lại vị trí theo ô. */
  capNhat: () => void
  destroy: () => void
}

let demInstance = 0

/** Khe hở giữa ô và popover. */
const KHE = 4
/** Lề tối thiểu tới mép viewport. */
const LE = 8

/**
 * Toạ độ `position: fixed` cho popover, tách thành HÀM THUẦN để test được.
 *
 * jsdom trả `getBoundingClientRect()` toàn 0 nên không ca test nào chạm tới
 * phép tính này khi nó còn nằm lẫn trong hàm đọc DOM — và kiểm tay
 * đã bắt đúng một lỗi ở đây: nhánh "lật lên trên" vẫn cho toạ độ tràn đáy khi
 * chính Ô bị đẩy ra ngoài viewport (cửa sổ vừa bị thu nhỏ trong lúc menu mở).
 * Vì vậy có phép KẸP CUỐI, không chỉ hai nhánh trên/dưới.
 */
export function tinhViTriPopover(
  neo: DOMRect,
  hop: { width: number; height: number },
  vpW: number,
  vpH: number,
): { top: number; left: number } {
  let top = neo.bottom + KHE
  if (top + hop.height > vpH - LE) {
    const tren = neo.top - hop.height - KHE
    top = tren >= LE ? tren : vpH - hop.height - LE
  }
  // Kẹp cuối: cả hai nhánh trên đều dựa vào `neo`, mà `neo` có thể nằm ngoài
  // viewport. `Math.max(LE, …)` ở vế phải để popover cao hơn cả màn hình thì
  // dính mép trên chứ không nhảy sang toạ độ âm.
  top = Math.min(Math.max(LE, top), Math.max(LE, vpH - hop.height - LE))
  const left = Math.min(Math.max(LE, neo.left), Math.max(LE, vpW - hop.width - LE))
  return { top, left }
}

export function taoMenuChon({
  luaChon,
  giaTriHienTai,
  onChon,
  neo,
  phanTuAria,
}: MenuChonOptions): MenuChon {
  const uid = `cot-chon-${++demInstance}`

  const popover = document.createElement('div')
  popover.className = 'cot-chon-popover'

  const list = document.createElement('ul')
  list.className = 'cot-chon-list'
  list.id = `${uid}-list`
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-label', t('editor.chrome.giaTriO'))
  popover.appendChild(list)

  // Trạng thái mở ĐỌC TỪ DOM, không giữ cờ boolean song song — hai nguồn sự
  // thật là hai thứ lệch nhau được (bài học đã trả giá ở `codeBlockToolbar`).
  const dangMo = () => popover.isConnected
  let dangChon = -1
  /**
   * Menu này có đang giành phím của ô không.
   *
   * Chỉ bật khi người dùng CHỦ ĐỘNG mở bằng bàn phím (Alt+↓). Mở bằng chuột thì
   * `false`: danh sách là bảng gợi ý bấm-để-chọn, mọi phím vẫn thuộc về ô. Lý
   * do đầy đủ ở docblock đầu file.
   */
  let daDieuHuong = false

  function idMuc(i: number): string {
    return `${uid}-muc-${i}`
  }

  function datHoatDong(i: number): void {
    dangChon = i
    for (const [j, el] of Array.from(list.children).entries()) {
      const hoatDong = j === i
      el.classList.toggle('is-active', hoatDong)
      // `.cot-chon-popover` có `max-height` + `overflow-y: auto`, và trần
      // `MAX_LUA_CHON = 20` mục vượt khỏi tầm nhìn — không cuộn thì mục hoạt
      // động biến mất khỏi khung nhìn khi ArrowDown/ArrowUp quá xa, hoặc khi
      // mở menu ngay tại mục ở cuối danh sách. Cùng khuôn và cùng lý do dùng
      // `?.` với `codeBlockToolbar.ts` (`item?.scrollIntoView`): jsdom không
      // implement hàm này, `src/test/setup.ts` đã stub toàn cục cho test.
      if (hoatDong) (el as HTMLElement).scrollIntoView?.({ block: 'nearest' })
    }
    // ARIA đặt trên phần tử ĐANG GIỮ FOCUS, không phải trên `<ul>` — xem
    // `MenuChonOptions.phanTuAria`.
    if (i < 0) phanTuAria?.removeAttribute('aria-activedescendant')
    else phanTuAria?.setAttribute('aria-activedescendant', idMuc(i))
  }

  /**
   * Mục nào là mục hoạt động sau một lượt vẽ.
   *
   * Không điều hướng → KHÔNG mục nào (`-1`): có một mục sáng sẵn trong khi Enter
   * không áp nó là hứa suông với người dùng.
   * Đang điều hướng và chỉ vẽ lại (`giu`) → giữ nguyên lựa chọn: `capNhat()` chạy
   * ở MỌI transaction, kể cả của một peer collab sửa ô khác, và tính lại từ đầu
   * là cướp mất lựa chọn bàn phím giữa chừng.
   */
  function mucHoatDong(hienTai: string, giu: boolean): number {
    if (luaChon.length === 0 || !daDieuHuong) return -1
    if (giu && dangChon >= 0) return Math.min(dangChon, luaChon.length - 1)
    // Ô mang giá trị lạ (gõ tay, hoàn toàn hợp lệ) thì bắt đầu từ mục đầu.
    return Math.max(0, luaChon.indexOf(hienTai))
  }

  function veDanhSach(giu = false): void {
    const hienTai = giaTriHienTai().trim()
    list.replaceChildren(
      ...luaChon.map((giaTri, i) => {
        const li = document.createElement('li')
        li.className = 'cot-chon-muc'
        li.id = idMuc(i)
        li.setAttribute('role', 'option')
        li.setAttribute('aria-selected', String(giaTri === hienTai))
        li.dataset.index = String(i)
        li.textContent = giaTri
        return li
      }),
    )
    datHoatDong(mucHoatDong(hienTai, giu))
  }

  function datViTri(): void {
    const o = neo()
    if (o === null) {
      dong()
      return
    }
    const hop = popover.getBoundingClientRect()
    const { top, left } = tinhViTriPopover(
      o,
      { width: hop.width, height: hop.height },
      window.innerWidth,
      window.innerHeight,
    )
    popover.style.top = `${Math.round(top)}px`
    popover.style.left = `${Math.round(left)}px`
  }

  function onPointerDownNgoai(event: Event): void {
    if (owns(event.target)) return
    dong()
  }

  function mo(dieuHuong = false): void {
    if (dangMo()) {
      // Đang mở bằng chuột mà người dùng bấm Alt+↓: nâng lên chế độ giành phím
      // ngay tại chỗ, không bắt họ đóng rồi mở lại.
      if (dieuHuong && !daDieuHuong) daDieuHuong = true
      capNhat()
      return
    }
    // Ô không còn trong DOM thì không có gì để neo vào — mở ra là một hộp lơ
    // lửng ở góc màn hình.
    if (neo() === null) return
    daDieuHuong = dieuHuong
    document.body.appendChild(popover)
    phanTuAria?.setAttribute('aria-expanded', 'true')
    phanTuAria?.setAttribute('aria-controls', list.id)
    // `aria-owns` vì `<ul>` sống ở `body`: không có nó thì không đường nào nối
    // phần tử có focus với danh sách.
    phanTuAria?.setAttribute('aria-owns', list.id)
    veDanhSach()
    datViTri()
    // `capture: true` để bắt cả cú bấm bị component khác `stopPropagation`.
    document.addEventListener('pointerdown', onPointerDownNgoai, true)
    window.addEventListener('resize', datViTri)
    // Cuộn ở BẤT KỲ tầng nào cũng làm ô đi chỗ khác — `capture` là cách duy
    // nhất nghe được scroll của phần tử con.
    window.addEventListener('scroll', datViTri, true)
  }

  function capNhat(): void {
    if (!dangMo()) return
    veDanhSach(true)
    datViTri()
  }

  function dong(): void {
    if (!dangMo()) return
    popover.remove()
    daDieuHuong = false
    dangChon = -1
    for (const attr of ['aria-expanded', 'aria-controls', 'aria-owns', 'aria-activedescendant']) {
      phanTuAria?.removeAttribute(attr)
    }
    document.removeEventListener('pointerdown', onPointerDownNgoai, true)
    window.removeEventListener('resize', datViTri)
    window.removeEventListener('scroll', datViTri, true)
  }

  function chon(i: number): void {
    const giaTri = luaChon[i]
    if (giaTri === undefined) return
    // Đóng TRƯỚC khi báo ra ngoài: `onChon` dispatch transaction, ProseMirror
    // vẽ lại và có thể gọi tiếp vào đây ngay trong cùng nhịp.
    dong()
    onChon(giaTri)
  }

  function owns(target: EventTarget | null): boolean {
    if (target === null || !(target instanceof Node)) return false
    return popover.contains(target)
  }

  function nuot(event: KeyboardEvent): boolean {
    event.preventDefault()
    return true
  }

  function xuLyPhim(event: KeyboardEvent): boolean {
    if (!dangMo()) return false
    const n = luaChon.length
    switch (event.key) {
      // Năm phím dưới đây CHỈ thuộc về menu khi người dùng đã chủ động mở nó
      // bằng bàn phím. Menu mở bằng chuột mà giành chúng là ba lỗi đã đo được:
      // Enter xoá chữ vừa gõ tay, Home/End không về đầu-cuối dòng, ↑/↓ không
      // sang được hàng khác của bảng.
      case 'ArrowDown':
        if (!daDieuHuong) return false
        if (n > 0) datHoatDong((dangChon + 1 + n) % n)
        return nuot(event)
      case 'ArrowUp':
        if (!daDieuHuong) return false
        if (n > 0) datHoatDong((dangChon - 1 + n) % n)
        return nuot(event)
      case 'Home':
        if (!daDieuHuong) return false
        datHoatDong(n === 0 ? -1 : 0)
        return nuot(event)
      case 'End':
        if (!daDieuHuong) return false
        datHoatDong(n - 1)
        return nuot(event)
      case 'Enter':
        // `dangChon < 0` là trạng thái thường trực khi mở bằng chuột — Enter
        // phải chảy vào ô như một phím bình thường.
        if (!daDieuHuong || dangChon < 0) return false
        chon(dangChon)
        return nuot(event)
      case 'Escape':
        dong()
        return nuot(event)
      case 'Tab':
        // Tab nghĩa là người dùng rời ô — đóng menu nhưng KHÔNG nuốt, để
        // ProseMirror nhảy sang ô kế như thường.
        dong()
        return false
      default:
        // MỌI phím khác chảy tiếp vào ô. Nuốt nhầm ở đây là người dùng gõ chữ
        // mà ô không nhận — đúng thứ thiết kế này phải giữ bằng được.
        return false
    }
  }

  // Cú bấm vào popover nằm NGOÀI vùng contenteditable: không chặn thì trình
  // duyệt dời focus khỏi editor và con trỏ trong ô biến mất trước khi `click`
  // kịp chạy. Đặt trên POPOVER (không riêng `list`) để trúng cả vùng đệm.
  popover.addEventListener('mousedown', (event: MouseEvent) => {
    event.preventDefault()
  })

  // Rê chuột dời luôn con trỏ chọn: `cot.css` cố ý KHÔNG có `:hover` riêng, vì
  // hai chỉ báo song song cho hai dòng cùng sáng và người dùng không biết Enter
  // sẽ áp dòng nào.
  list.addEventListener('mouseover', (event: MouseEvent) => {
    const li = (event.target as HTMLElement | null)?.closest<HTMLElement>('.cot-chon-muc')
    if (li?.dataset.index !== undefined) datHoatDong(Number(li.dataset.index))
  })

  list.addEventListener('click', (event: MouseEvent) => {
    const li = (event.target as HTMLElement | null)?.closest<HTMLElement>('.cot-chon-muc')
    if (li?.dataset.index !== undefined) chon(Number(li.dataset.index))
  })

  return {
    mo,
    dong,
    dangMo,
    owns,
    xuLyPhim,
    capNhat,
    destroy: () => {
      dong()
      // Phòng ca popover còn dính vào body mà `dong()` không chạy: `remove()`
      // trên node chưa gắn là no-op.
      popover.remove()
    },
  }
}
