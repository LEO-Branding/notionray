/**
 * Ngày hôm nay dạng `'YYYY-MM-DD'` theo giờ ĐỊA PHƯƠNG.
 *
 * Không dùng `toISOString()`: nó đổi sang UTC, nên ở múi giờ +07 mọi thời điểm
 * trước 7 giờ sáng sẽ trả về ngày HÔM QUA — một task đến hạn hôm nay bỗng hiện
 * quá hạn suốt buổi sáng.
 *
 * Sống ở module riêng để test mock được: mọi hàm tính toán tiến độ đều nhận
 * "hôm nay" như tham số, và đây là nơi DUY NHẤT đọc đồng hồ thật.
 */
export function homNayISO(): string {
  const now = new Date()
  const thang = String(now.getMonth() + 1).padStart(2, '0')
  const ngay = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${thang}-${ngay}`
}
