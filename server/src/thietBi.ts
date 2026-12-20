import { randomBytes } from 'node:crypto'

/** No 0/O, 1/I/L: the user reads this code off a terminal and compares it in a browser. */
export const BANG_CHU_USER_CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const USER_CODE_RE = /^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/
export const TUOI_THIET_BI_MS = 10 * 60 * 1000

export function taoUserCode(ngauNhien: (n: number) => Uint8Array = randomBytes): string {
  const bytes = ngauNhien(8)
  let s = ''
  for (let i = 0; i < 8; i++) s += BANG_CHU_USER_CODE[bytes[i] % BANG_CHU_USER_CODE.length]
  return `${s.slice(0, 4)}-${s.slice(4)}`
}

/** Hostname is display-only (goes into the key label); strip anything outside a safe charset. */
export function chuanHoaHostname(raw: unknown): string {
  if (typeof raw !== 'string') return 'may-khong-ten'
  const sach = raw.replace(/[^A-Za-z0-9.-]/g, '').slice(0, 40)
  return sach === '' ? 'may-khong-ten' : sach
}

export function nhanKeyThietBi(hostname: string, luc: Date): string {
  return `MCP ${hostname} ${luc.toISOString().slice(0, 10)}`
}
