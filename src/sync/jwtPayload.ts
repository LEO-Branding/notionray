/**
 * Giải mã (KHÔNG verify chữ ký) phần payload của một JWT dạng compact
 * (`header.payload.signature`) — CHỈ dùng ở client để đọc `sub` mà quyết định
 * có cần đổi token SSO lấy key hay không (SyncSection.tsx: máy đã có key thì
 * so `sub` của token với chủ khoá hiện tại, cùng chủ thì bỏ qua token thay vì
 * tốn một lượt exchange đốt jti).
 *
 * Xác thực THẬT (chữ ký, issuer, audience, exp, thuật toán) luôn nằm ở server
 * (`taoXacMinhSso` của plugin SSO) — hàm này KHÔNG được dùng cho bất kỳ
 * quyết định bảo mật nào, chỉ để tránh một round-trip mạng không cần thiết.
 * Mọi lỗi giải mã (thiếu phần, base64 hỏng, JSON hỏng, không phải object) đều
 * trả `null` — không bao giờ ném. Nơi gọi coi `null` là FAIL-CLOSED: không
 * biết token thuộc ai thì KHÔNG hỏi xác nhận, KHÔNG exchange, chỉ báo toast
 * (SyncSection.tsx) — không "coi là khác chủ rồi tiếp tục".
 */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const phan = token.split('.')
  if (phan.length < 3) return null
  const payloadB64Url = phan[1]
  if (payloadB64Url === undefined || payloadB64Url === '') return null
  try {
    const base64 = payloadB64Url.replace(/-/g, '+').replace(/_/g, '/')
    const doDemThieu = (4 - (base64.length % 4)) % 4
    const nhiPhan = atob(base64 + '='.repeat(doDemThieu))
    const bytes = Uint8Array.from(nhiPhan, (ch) => ch.charCodeAt(0))
    const json = new TextDecoder('utf-8').decode(bytes)
    const parsed: unknown = JSON.parse(json)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** Tiện ích: lấy thẳng `sub` (chuỗi) từ token, `null` nếu thiếu/sai kiểu/giải mã lỗi. */
export function subTuJwt(token: string): string | null {
  const payload = decodeJwtPayload(token)
  if (payload === null) return null
  return typeof payload.sub === 'string' ? payload.sub : null
}
