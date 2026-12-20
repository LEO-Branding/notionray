/** Số px quy đổi cho MỘT "dòng" khi trình duyệt báo `deltaMode = DOM_DELTA_LINE`
 *  (Firefox mặc định dùng chế độ này). Không quy đổi thì một nấc lăn của Firefox
 *  chỉ ra delta 3 → cuộn 3px, gần như đứng yên. 16 là cỡ chữ gốc mặc định. */
const LINE_HEIGHT_PX = 16

/** Đúng phần WheelEvent mà thuật toán cần — nhận interface hẹp thay vì
 *  WheelEvent để test dựng được đối tượng thường, không cần jsdom. */
export interface WheelLike {
  deltaX: number
  deltaY: number
  /** 0 = pixel, 1 = line, 2 = page (hằng số DOM_DELTA_* của WheelEvent). */
  deltaMode: number
  /** Ctrl+lăn là cử chỉ ZOOM của trình duyệt — không bao giờ được chiếm. */
  ctrlKey: boolean
}

/** Số đo của vùng cuộn ngang tại thời điểm nhận sự kiện. */
export interface ScrollMetrics {
  scrollLeft: number
  clientWidth: number
  scrollWidth: number
}

/**
 * Quy đổi một nấc lăn chuột ĐỨNG thành lượng cuộn NGANG cho một dải tab.
 *
 * Trả `null` nghĩa là KHÔNG được chiếm sự kiện (đừng preventDefault, đừng đổi
 * scrollLeft) — để trình duyệt xử lý như bình thường. Đây là phần quan trọng
 * hơn cả phần cuộn: hàng tab nằm trong sidebar cuộn dọc được, nên chiếm sự kiện
 * vô điều kiện sẽ biến hàng tab thành cái bẫy — người dùng lăn chuột ở đó thì
 * sidebar đứng im mà không hiểu vì sao.
 *
 * Bốn ca nhường lại:
 * - Ctrl+lăn: cử chỉ zoom của trình duyệt.
 * - Dải tab vừa khít (không có gì để cuộn ngang).
 * - Trackpad đang cuộn NGANG thật (|deltaX| > |deltaY|): trình duyệt tự cuộn
 *   ngang đúng rồi, chiếm thêm là cộng dồn hai lần.
 * - Đã chạm biên theo hướng đang lăn: nhường cho sidebar cuộn dọc tiếp, thay vì
 *   nuốt sự kiện rồi không làm gì.
 */
export function horizontalWheelDelta(event: WheelLike, box: ScrollMetrics): number | null {
  if (event.ctrlKey) return null

  const maxScrollLeft = box.scrollWidth - box.clientWidth
  // 1px dung sai cho sai số làm tròn subpixel — cùng lý do với vệt mờ trong
  // CategoryTabs.updateFade, và ở đây còn quan trọng hơn: lệch 0,5px sẽ khiến
  // dải "vừa khít" bị coi là cuộn được và nuốt mất cuộn dọc của sidebar.
  if (maxScrollLeft <= 1) return null

  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return null

  let delta = event.deltaY
  if (event.deltaMode === 1) delta *= LINE_HEIGHT_PX
  else if (event.deltaMode === 2) delta *= box.clientWidth
  if (delta === 0) return null

  if (delta < 0 && box.scrollLeft <= 0) return null
  if (delta > 0 && box.scrollLeft >= maxScrollLeft - 1) return null

  return delta
}
