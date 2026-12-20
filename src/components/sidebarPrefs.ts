/** Sở thích bố cục sidebar (bề rộng, thu gọn) — cùng triết lý
 * themePreference.ts: là sở thích THIẾT BỊ, không phải dữ liệu tài liệu,
 * nên nằm ngoài app state / export-import / persistence. */

export const SIDEBAR_WIDTH_KEY = 'notion-test:sidebar-width'
export const SIDEBAR_COLLAPSED_KEY = 'notion-test:sidebar-collapsed'

export const SIDEBAR_WIDTH_DEFAULT = 240
export const SIDEBAR_WIDTH_MIN = 200
/** Trần TUYỆT ĐỐI cho giá trị lưu — trần hiệu dụng lúc chạy là 45% viewport
 * (effectiveSidebarMaxWidth); CSS còn kẹp thêm min(var, 45vw) đề phòng giá trị
 * lưu từ màn hình to mở lại trên màn hình nhỏ. Hai con số 0.45 và 45vw là MỘT
 * quyết định viết ở hai nơi — sidebarWidthTokens.test.ts khoá chúng khớp nhau. */
export const SIDEBAR_WIDTH_MAX = 900
export const SIDEBAR_MAX_VIEWPORT_RATIO = 0.45

/** Trần kéo giãn theo màn hình hiện tại: 45% viewport, kẹp trong [MIN, MAX]. */
export function effectiveSidebarMaxWidth(viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth)) return SIDEBAR_WIDTH_MAX
  return Math.max(
    SIDEBAR_WIDTH_MIN,
    Math.min(SIDEBAR_WIDTH_MAX, Math.round(viewportWidth * SIDEBAR_MAX_VIEWPORT_RATIO)),
  )
}

export function clampSidebarWidth(width: number, maxWidth: number = SIDEBAR_WIDTH_MAX): number {
  if (!Number.isFinite(width)) return SIDEBAR_WIDTH_DEFAULT
  return Math.min(maxWidth, Math.max(SIDEBAR_WIDTH_MIN, Math.round(width)))
}

export function readSidebarWidth(): number {
  // try/catch cùng lý do themePreference: localStorage có thể ném, sở thích
  // hỏng không được chặn app mở.
  try {
    const raw = localStorage.getItem(SIDEBAR_WIDTH_KEY)
    if (raw === null) return SIDEBAR_WIDTH_DEFAULT
    return clampSidebarWidth(Number(raw))
  } catch {
    return SIDEBAR_WIDTH_DEFAULT
  }
}

export function writeSidebarWidth(width: number): void {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clampSidebarWidth(width)))
  } catch {
    // Mất persist thì bề rộng chỉ sống trong phiên — không đáng chặn thao tác.
  }
}

export function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '1')
    else localStorage.removeItem(SIDEBAR_COLLAPSED_KEY)
  } catch {
    // Như trên.
  }
}

/** Tab nhóm đang chọn — sở thích THIẾT BỊ như các key trên, không vào
 * CRDT/export. Vắng mặt = "Tất cả". id trỏ nhóm đã xoá được App tự coi là
 * "Tất cả" lúc đọc (không ghi đè ở đây — nhóm có thể sync tới sau). */
export const SIDEBAR_CATEGORY_KEY = 'notion-test:sidebar-category'

export function readSidebarCategory(): string | null {
  try {
    return localStorage.getItem(SIDEBAR_CATEGORY_KEY)
  } catch {
    return null
  }
}

export function writeSidebarCategory(id: string | null): void {
  try {
    if (id === null) localStorage.removeItem(SIDEBAR_CATEGORY_KEY)
    else localStorage.setItem(SIDEBAR_CATEGORY_KEY, id)
  } catch {
    // Mất persist thì tab chỉ sống trong phiên — không đáng chặn thao tác.
  }
}
