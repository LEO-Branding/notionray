/**
 * Minh hoạ empty state — line-art mảnh, KHÔNG mảng đặc.
 *
 * WHY line-art: điểm nhấn vàng chỉ chấm vào chi tiết hành động nên không chói
 * ở theme sáng (vàng nhạt trên nền trắng gần như vô hình), và vẽ
 * thêm minh hoạ mới về sau rất dễ giữ đồng bộ vì chỉ có 3 tham số: viewBox 64,
 * stroke-width 1.6 cho thân, 1.9 cho điểm nhấn.
 *
 * Thân dùng `currentColor` nên tự theo màu chữ của ngữ cảnh; điểm nhấn dùng
 * var(--accent-text) nên tự đổi theo theme.
 */

const KHUNG = {
  viewBox: '0 0 64 64',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: 'false',
} as const

/** Chưa có trang nào — tờ giấy có góc gấp + dấu cộng vàng. */
export function ArtNoPages() {
  return (
    <svg {...KHUNG} className="empty-state-art">
      <g opacity="0.55">
        <path d="M17 8h19l11 11v37a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V11a3 3 0 0 1 3-3Z" />
        <path d="M36 8v11h11" />
        <path d="M22 32h20M22 39h20M22 46h12" opacity="0.7" />
      </g>
      <g stroke="var(--accent-text)" strokeWidth="1.9">
        {/* fill=var(--bg) để chấm tròn khoét nền, không bị nét giấy chạy xuyên qua */}
        <circle cx="47" cy="47" r="9" fill="var(--bg)" />
        <path d="M47 43.5v7M43.5 47h7" />
      </g>
    </svg>
  )
}

/** Thùng rác trống — thùng rỗng, hai vạch bên trong đứt nét cho cảm giác "trống". */
export function ArtEmptyTrash() {
  return (
    <svg {...KHUNG} className="empty-state-art">
      <g opacity="0.55">
        <path d="M13 18h38" />
        <path d="M26 18v-4a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v4" />
        <path d="M18 18l2.2 32a3 3 0 0 0 3 2.8h17.6a3 3 0 0 0 3-2.8L46 18" />
        <path d="M27 28v16M37 28v16" opacity="0.45" strokeDasharray="2 5" />
      </g>
      <g stroke="var(--accent-text)" strokeWidth="1.9">
        <circle cx="32" cy="36.5" r="4" />
        <path d="M30.2 36.5h3.6" />
      </g>
    </svg>
  )
}

/** Không tìm thấy kết quả — kính lúp rỗng + tia vàng. */
export function ArtNoResults() {
  return (
    <svg {...KHUNG} className="empty-state-art">
      <g opacity="0.55">
        <circle cx="28" cy="27" r="15" />
        <path d="M39 38l12 12" />
        <path d="M22 27h12" opacity="0.6" />
      </g>
      <g stroke="var(--accent-text)" strokeWidth="1.9">
        <path d="M46 14l1.6 4.4L52 20l-4.4 1.6L46 26l-1.6-4.4L40 20l4.4-1.6z" />
      </g>
    </svg>
  )
}
