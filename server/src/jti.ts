// Job dọn bảng `sso_jti` thuộc lõi: bảng và job ở lại dù không bật plugin đăng nhập nào.

/** Hai máy khác nhau, đồng hồ có thể lệch vài giây — token 5 phút không chịu nổi lệch lớn hơn. */
export const DO_LECH_GIO_S = 30

/**
 * Mốc dùng để dọn bảng `sso_jti` — LÙI LẠI
 * `DO_LECH_GIO_S` trước khi dọn: plugin đăng nhập xác minh JWT với
 * `clockTolerance: DO_LECH_GIO_S`, nên một token có `exp` đã qua
 * chưa tới chừng đó giây vẫn được jose coi là còn hợp lệ (đồng hồ hai máy
 * lệch nhau). Dọn theo `now` trần sẽ xoá dòng jti của đúng những token "còn
 * sống nhờ dung sai" đó SỚM HƠN hạn thật — mở lại cửa sổ dùng lại một token
 * đã bị `ghiJti` chặn một lần.
 *
 * Tách hàm THUẦN ra khỏi `index.ts` (entrypoint chạy server thật, không có
 * harness test) để khoá được phép tính bằng test (`jti.test.ts`) — một đột
 * biến bỏ phép trừ, đổi dấu, hay quên nhân `1000` phải làm test đỏ.
 */
export function mocDonJti(now: Date): Date {
  return new Date(now.getTime() - DO_LECH_GIO_S * 1000)
}
