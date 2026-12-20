// Inline 16px glyphs: the graph chunk must not pull an icon library.
const props = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

export const IconPhong = () => (
  <svg {...props}><path d="M8 3v10M3 8h10" /></svg>
)
export const IconThu = () => (
  <svg {...props}><path d="M3 8h10" /></svg>
)
export const IconVuaKhung = () => (
  <svg {...props}><path d="M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3" /></svg>
)
export const IconTim = () => (
  <svg {...props}><circle cx="7" cy="7" r="4" /><path d="M10 10l3.5 3.5" /></svg>
)
export const IconMuiTen = () => (
  <svg {...props}><path d="M4 6l4 4 4-4" /></svg>
)
