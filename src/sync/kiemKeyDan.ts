// Khớp định dạng server cấp (`nk:<userId>:<64 hex>`); sai định dạng thì khỏi tốn một request.
const KHUON_KEY = /^nk:[^:\s]+:[0-9a-f]{64}$/

export function chuanHoaKeyDan(raw: string): string | null {
  const key = raw.trim()
  return KHUON_KEY.test(key) ? key : null
}
