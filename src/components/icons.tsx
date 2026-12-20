import type { SVGProps } from 'react'

/** Bộ icon đơn sắc dùng trong sidebar — stroke theo currentColor để tự ăn màu
 * chữ của nút (emoji render MÀU theo font hệ thống, lạc tông calm).
 * Tự vẽ vài path đơn giản thay vì kéo thư viện icon (cùng tinh thần quyết định
 * "không thư viện emoji picker" của IconPicker). aria-hidden: icon luôn đi kèm
 * aria-label/label chữ trên nút, không tự mang ngữ nghĩa. */
function svgProps(props: SVGProps<SVGSVGElement>): SVGProps<SVGSVGElement> {
  return {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: false,
    ...props,
  }
}

export function IconSearch(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20.5 20.5-4.5-4.5" />
    </svg>
  )
}

/** Mũi tên xuống + lên — xuất / nhập dữ liệu. */
export function IconData(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M8 4v13" />
      <path d="m4.5 13.5 3.5 4 3.5-4" />
      <path d="M16 20V7" />
      <path d="m12.5 10.5 3.5-4 3.5 4" />
    </svg>
  )
}

export function IconCloud(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M17.5 18.5h-10a4 4 0 0 1-.9-7.9 6 6 0 0 1 11.7-1.6 4.5 4.5 0 0 1-.8 9.5z" />
    </svg>
  )
}

/** Ổ khoá — badge "chia sẻ riêng", cùng nét với IconCloud. */
export function IconLock(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <rect x="6" y="11" width="12" height="9" rx="2" />
      <path d="M9 11V8a3 3 0 0 1 6 0v3" />
    </svg>
  )
}

export function IconTag(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </svg>
  )
}

export function IconGraph(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="18" cy="8" r="2.5" />
      <circle cx="9" cy="18" r="2.5" />
      <path d="M8.3 7 15.7 7.6M7.2 8.2 8.4 15.6M11.3 17 16.2 10" />
    </svg>
  )
}

export function IconSun(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8" />
    </svg>
  )
}

export function IconMoon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M20 13.5A8 8 0 1 1 10.5 4a6.5 6.5 0 0 0 9.5 9.5z" />
    </svg>
  )
}

/** Nửa đặc nửa rỗng — chế độ "Hệ thống" (tự theo OS). */
export function IconThemeAuto(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconTrash(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M3.5 6h17" />
      <path d="M8.5 6V4.5A1.5 1.5 0 0 1 10 3h4a1.5 1.5 0 0 1 1.5 1.5V6" />
      <path d="m18.5 6-.9 13a2 2 0 0 1-2 1.9H8.4a2 2 0 0 1-2-1.9L5.5 6" />
      <path d="M10 10.5v6M14 10.5v6" />
    </svg>
  )
}

export function IconShare(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="17.5" cy="5.5" r="2.5" />
      <circle cx="17.5" cy="18.5" r="2.5" />
      <path d="m8.2 10.8 7-4M8.2 13.2l7 4" />
    </svg>
  )
}

/** Tờ giấy + mũi tên xuống — nút xuất file (MD/PDF phân biệt bằng nhãn chữ cạnh icon). */
export function IconFileDown(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M13.5 3H7a1.5 1.5 0 0 0-1.5 1.5v15A1.5 1.5 0 0 0 7 21h10a1.5 1.5 0 0 0 1.5-1.5V8z" />
      <path d="M13.5 3v5h5" />
      <path d="M12 11v6M9.5 14.8 12 17.3l2.5-2.5" />
    </svg>
  )
}

/** Đồng hồ + mũi tên quay ngược — lịch sử phiên bản (thay emoji 🕘 render màu
 *  theo font hệ thống, lạc tông với các nút topbar còn lại). */
export function IconHistory(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v4.5h4.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  )
}

export function IconChevronsLeft(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="m11.5 17-5-5 5-5M17.5 17l-5-5 5-5" />
    </svg>
  )
}

export function IconChevronsRight(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="m6.5 7 5 5-5 5M12.5 7l5 5-5 5" />
    </svg>
  )
}

export function IconMenu(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  )
}

export function IconClose(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  )
}

/** Ba chấm ngang — nút ⋯ "Thêm" trên topbar, gom các việc ít dùng của trang.
 * `svgProps` đặt `fill: none` cho cả bộ icon nét, nên ba chấm phải tự tô —
 * không thì `r=1.5` với stroke 1.8 vẽ ra ba VÒNG rỗng chứ không phải chấm. */
export function IconDots(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)} stroke="none">
      <circle cx="5" cy="12" r="2" fill="currentColor" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <circle cx="19" cy="12" r="2" fill="currentColor" />
    </svg>
  )
}

/** Bảng kẹp giấy — mục "Form" (danh sách form của workspace). */
export function IconClipboard(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <rect x="5.5" y="4.5" width="13" height="16.5" rx="1.5" />
      <path d="M9 4.5V3h6v1.5" />
      <path d="M9 10h6M9 13.5h6M9 17h3.5" />
    </svg>
  )
}

/** Hộp thư đến — mục "Phản hồi" (phản hồi đã nhận của form). */
export function IconInbox(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...svgProps(props)}>
      <path d="M3.5 13.5V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5v-4.5" />
      <path d="M3.5 13.5 6.2 5.4A1.5 1.5 0 0 1 7.6 4.5h8.8a1.5 1.5 0 0 1 1.4.9l2.7 8.1" />
      <path d="M3.5 13.5h5l1.2 2.2h4.6l1.2-2.2h5" />
    </svg>
  )
}
