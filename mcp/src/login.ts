import { z } from 'zod'
import { kiemTraBaseUrl, LOI_THIEU_URL_LOGIN } from './hangSo.js'

export interface PhuThuocDangNhap {
  baseUrl: string
  hostname: string
  fetch: typeof fetch
  ghi: (s: string) => void
  moTrinhDuyet: ((url: string) => Promise<void>) | null
  ngu: (ms: number) => Promise<void>
  now: () => number
  luuKey: (key: string) => string
  chuKyPollMs?: number
}

export function docThamSoLogin(argv: string[], env: NodeJS.ProcessEnv): { baseUrl: string; moTrinhDuyet: boolean } | { loi: string } {
  let baseUrl = env.NOTION_AGENT_URL?.trim() ?? ''
  let moTrinhDuyet = true
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--url') { baseUrl = argv[++i] ?? ''; continue }
    if (a === '--no-open') { moTrinhDuyet = false; continue }
    return { loi: `Tham số không hợp lệ: ${a}. Dùng: login [--url <base>] [--no-open]` }
  }
  if (baseUrl.trim() === '') return { loi: LOI_THIEU_URL_LOGIN }
  const kt = kiemTraBaseUrl(baseUrl, '--url')
  if ('loi' in kt) return kt
  return { baseUrl: kt.baseUrl, moTrinhDuyet }
}

// Mirrors `server/src/thietBi.ts`'s `USER_CODE_RE` — duplicated, not imported
// (the `index.test.ts` guard forbids `mcp/src/*.ts` from importing server internals).
export const USER_CODE_RE = /^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/
export const DEVICE_CODE_RE = /^[0-9a-f]{64}$/

// `bd.userCode` flows straight into the URL handed to `cmd /c start "" <url>`
// on Windows; libuv only quotes spawn args with whitespace/quotes, so an
// unvalidated `&`/`|`/`^`/`%VAR%` from a hostile or compromised server lets it
// run arbitrary commands. The regexes above (enforced by the schema below)
// validate the whole shape before any use, including the browser launch.
const schemaBatDau = z.object({
  deviceCode: z.string().regex(DEVICE_CODE_RE),
  userCode: z.string().regex(USER_CODE_RE),
  hetHanSauMs: z.number().finite().positive(),
})
type BatDau = z.infer<typeof schemaBatDau>

// Discriminated on `trangThai` so a value the client doesn't recognise (server
// rolled forward, client stayed old) fails closed immediately instead of
// falling through every `if` and looping silently until the timeout.
const schemaPoll = z.discriminatedUnion('trangThai', [
  z.object({ trangThai: z.literal('cho') }),
  z.object({ trangThai: z.literal('san_sang'), key: z.string(), label: z.string() }),
])

// Mirrors the server's TTL extension on approve (the row gets ~60s more so a
// poll landing right at the edge still observes `san_sang` instead of racing
// its own expiry) — keep polling past the client's own `hetHan` by the same
// amount, or a legitimately-approved key can be missed by a hair.
const GIA_HAN_DUYET_MS = 60_000

// `label`/`message` below come from the server response body and land raw in
// a template literal handed to `ghi` (stderr) — a hostile or compromised
// `--url` host (or an MITM on plain http to a `localhost` dev target) could
// inject ANSI escapes (cursor moves, color codes, OSC sequences some
// terminals execute) through those fields. Strip C0/C1 controls — this
// removes ESC itself, so no CSI/OSC sequence can be interpreted even if a
// stray parameter fragment like "31m" is left behind as harmless text.
// Vietnamese letters sit outside these ranges and pass through untouched.
export function lamSach(s: string): string {
  // eslint-disable-next-line no-control-regex -- lọc control char là mục đích của hàm
  return s.replace(/[\x00-\x1f\x7f-\x9f]/g, '')
}

/** A 2xx response that isn't valid JSON (wrong --url pointing at a proxy/WAF
 *  page, misconfigured NOTION_AGENT_URL) would otherwise surface as a bare
 *  `Unexpected token` from `JSON.parse` deep in a catch block. Name the fix. */
async function docJsonAnToan(r: Response, baseUrl: string, ghi: (s: string) => void): Promise<{ ok: true; json: unknown } | { ok: false }> {
  try {
    return { ok: true, json: await r.json() }
  } catch {
    ghi(`❌ Server tại ${baseUrl} trả về không phải JSON — kiểm tra --url / NOTION_AGENT_URL.\n`)
    return { ok: false }
  }
}

export async function dangNhap(p: PhuThuocDangNhap): Promise<number> {
  const chuKy = p.chuKyPollMs ?? 2000
  let bd: BatDau
  try {
    const r = await p.fetch(`${p.baseUrl}/api/device/start`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hostname: p.hostname }),
    })
    if (!r.ok) { p.ghi(`❌ ${p.baseUrl} trả HTTP ${r.status} khi bắt đầu đăng nhập.\n`); return 1 }
    const than = await docJsonAnToan(r, p.baseUrl, p.ghi)
    if (!than.ok) return 1
    const parsed = schemaBatDau.safeParse(than.json)
    if (!parsed.success) { p.ghi('❌ Phản hồi từ server không hợp lệ.\n'); return 1 }
    bd = parsed.data
  } catch (e) {
    p.ghi(`❌ Không gọi được ${p.baseUrl}: ${e instanceof Error ? e.message : String(e)}\n`)
    return 1
  }
  const url = `${p.baseUrl}/?thietBi=${bd.userCode}`
  p.ghi(`Mã thiết bị: ${bd.userCode}\nMở trang này, kiểm tra mã trùng rồi bấm "Cho phép":\n  ${url}\n`)
  if (p.moTrinhDuyet !== null) {
    try { await p.moTrinhDuyet(url) } catch { p.ghi('(Không tự mở được trình duyệt — mở tay link trên.)\n') }
  }
  // A hostile server could return a huge hetHanSauMs (e.g. 1e12) and keep the
  // poll loop running near-forever against that host; clamp regardless of
  // what the server claims.
  const hetHanSauMs = Math.min(bd.hetHanSauMs, 15 * 60_000)
  const hetHan = p.now() + hetHanSauMs
  let da429 = false
  while (p.now() < hetHan + GIA_HAN_DUYET_MS) {
    await p.ngu(chuKy)
    let r: Response
    try {
      r = await p.fetch(`${p.baseUrl}/api/device/poll`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ deviceCode: bd.deviceCode }),
      })
    } catch (e) {
      p.ghi(`❌ Mất kết nối tới ${p.baseUrl}: ${e instanceof Error ? e.message : String(e)}\n`)
      return 1
    }
    // 410 = the key was handed out by an earlier poll whose response never
    // reached this machine (dropped packet, client killed mid-flight). Same
    // "code is spent" class as 404, but the default text differs because the
    // remedy differs: that key must be revoked, not just retried.
    if (r.status === 404 || r.status === 410) {
      const macDinh = r.status === 410
        ? 'Key đã được cấp ở lần poll trước nhưng không tới máy này — thu hồi key đó ở Đồng bộ → Quản lý key rồi chạy lại lệnh login.'
        : 'Mã không còn hiệu lực.'
      const b = (await r.json().catch(() => ({}))) as { message?: unknown }
      p.ghi(`❌ ${typeof b.message === 'string' ? lamSach(b.message) : macDinh}\n`)
      return 1
    }
    // A 429 from the rate limiter shared with the public pages is not a real
    // error — treat it like 'cho' and let the loop continue; the TTL above
    // still caps it from hanging forever. Print the notice once so a long
    // rate-limited stretch doesn't spam the terminal every `chuKy`.
    if (r.status === 429) {
      if (!da429) { p.ghi('(Server đang giới hạn tần suất, vẫn chờ…)\n'); da429 = true }
      continue
    }
    if (!r.ok) { p.ghi(`❌ ${p.baseUrl} trả HTTP ${r.status} khi chờ duyệt.\n`); return 1 }
    const than = await docJsonAnToan(r, p.baseUrl, p.ghi)
    if (!than.ok) return 1
    const parsed = schemaPoll.safeParse(than.json)
    if (!parsed.success) { p.ghi('❌ Phản hồi từ server không hợp lệ (poll).\n'); return 1 }
    const b = parsed.data
    if (b.trangThai === 'san_sang') {
      // One-shot delivery: the server already nulled the key on its side
      // (tombstone), so a failure here (e.g. EACCES on ~/.notionray) loses
      // it for good unless the user is told to revoke and retry.
      let duongDan: string
      try {
        duongDan = p.luuKey(b.key)
      } catch (e) {
        p.ghi(`❌ Key đã được cấp nhưng không lưu được (${e instanceof Error ? e.message : String(e)}) — thu hồi ở Đồng bộ → Quản lý key rồi chạy lại lệnh login.\n`)
        return 1
      }
      p.ghi(`✓ Đã cấp key "${lamSach(b.label)}" và lưu vào ${duongDan}\nKhởi động lại Claude Code (hoặc MCP) để dùng.\n`)
      return 0
    }
  }
  const phut = Math.round(hetHanSauMs / 60_000)
  p.ghi(`❌ Đã quá hạn ${phut} phút mà chưa được duyệt — chạy lại lệnh login.\n`)
  return 1
}
