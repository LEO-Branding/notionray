import type { MiddlewareHandler } from 'hono'
import { chonNgonNguHttp } from './ngonNguHttp.js'
import { trang429Html } from './trang429.js'

export interface RateLimitOptions {
  /** Số request tối đa cho mỗi IP trong một cửa sổ. */
  soRequest: number
  /** Độ dài cửa sổ, tính bằng ms. */
  cuaSoMs: number
  /** Tiêm đồng hồ cho test; mặc định `Date.now`. */
  now?: () => number
  /**
   * Đường nào nhận phản hồi HTML thay vì text thuần. Mặc định: không đường nào.
   *
   * Là một HÀM chứ không phải hai middleware riêng: hai middleware là hai Map
   * đếm riêng, tức trần thực tế nhân đôi cho cùng một người xem — mà một lượt
   * xem trang công khai vốn đã tốn cả `/p/*` lẫn `/api/public/doc/*`.
   */
  duongTraHtml?: (path: string) => boolean
  /**
   * Đường nào nhận phản hồi JSON `{ error: 'qua-tai' }` thay vì text thuần.
   * Mặc định: không đường nào. Dành cho các route API JSON (vd
   * `POST /api/public/form/:slug/nop`) — client của chúng đọc JSON, một
   * chuỗi text/plain buộc nó phải tự đoán hình dạng lỗi thay vì phân biệt
   * được với các nhánh lỗi JSON khác của cùng route.
   */
  duongJson?: (path: string) => boolean
}

/** Middleware kèm một cửa sổ quan sát dành riêng cho test. */
export type RateLimitMiddleware = MiddlewareHandler & {
  /** Số IP đang giữ trong bộ nhớ — chỉ dùng để khoá hành vi dọn. */
  soIpDangGiuChoTest(): number
}

/**
 * Khoá đếm của một request: IP THẬT của khách.
 *
 * Takes the LAST element of `X-Forwarded-For`, never the first. When a tunnel
 * sits in front of Caddy, Caddy's TCP peer is always the tunnel client on
 * loopback; every `reverse_proxy` block therefore overwrites the header with
 * `{client_ip}`, which Caddy reads from the tunnel's client-IP header for
 * loopback peers only. Without a tunnel the peer is the client itself, and
 * `{client_ip}` is that peer. A proxy block missing that override makes Caddy append its peer
 * (127.0.0.1) instead, and the last element puts every visitor in one bucket.
 * The first element is whatever the client sent, so reading it would let the
 * client pick its own bucket. The server binds 127.0.0.1 by default (`BIND_HOST`); the compose stack binds it
 * on a private network with no published port, so in both cases only the proxy can set this header.
 *
 * Không có header (gọi thẳng loopback: test, `curl` trên VPS) → một xô chung
 * tên `unknown`.
 *
 * ĐÃ CÂN NHẮC và giữ nguyên: gom chung nghĩa là một kẻ gọi thẳng
 * có thể làm cạn xô đó và chặn lây mọi request khác cùng cảnh. Vẫn chọn gom
 * chung vì chặt hơn là an toàn hơn, và vì sau proxy mọi request THẬT đều đi
 * qua Caddy có đặt header — xô `unknown` gần như luôn rỗng, nên rủi ro chặn oan
 * là lý thuyết. Hai lựa chọn kia đã loại: cho qua không đếm là mở đường vòng
 * cho chính ca ta muốn chặn; chặn thẳng thì một thay đổi hạ tầng nhỏ (đổi
 * proxy, thêm health check nội bộ) là chặn oan hàng loạt. Hành vi này được khoá
 * bằng ca test trong `rateLimit.test.ts`.
 */
export function ipTuXff(xff: string | undefined): string {
  if (xff === undefined) return 'unknown'
  const phan = xff
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
  return phan.length === 0 ? 'unknown' : phan[phan.length - 1]
}

/**
 * Trần request theo IP, cửa sổ cố định, đếm trong bộ nhớ tiến trình.
 *
 * Chỉ dành cho các đường VÔ DANH. Không áp cho `/api/*` đã xác thực: client của
 * chính người dùng dồn dập lúc đồng bộ sẽ tự khoá mình ra ngoài.
 *
 * Một tiến trình một Map là đủ: `notion-sync` chạy một tiến trình duy nhất
 * (đơn vị dịch vụ của server). Nếu sau này chạy nhiều tiến trình thì
 * trần thực tế nhân lên theo số tiến trình — lúc đó mới cần chỗ đếm dùng chung.
 */
export function taoRateLimit(opts: RateLimitOptions): RateLimitMiddleware {
  const now = opts.now ?? (() => Date.now())
  const xo = new Map<string, { dem: number; moCuaLuc: number }>()
  let lanDonCuoi = now()

  const mw: MiddlewareHandler = async (c, next) => {
    const bayGio = now()
    // Dọn CƠ HỘI, không `setInterval`: interval giữ event loop sống và làm tiến
    // trình không thoát sạch lúc systemd restart. Ràng buộc thời gian ở đây giữ
    // chi phí quét ở mức O(n) một lần mỗi cửa sổ, không phải mỗi request.
    if (bayGio - lanDonCuoi >= opts.cuaSoMs) {
      for (const [ip, v] of xo) {
        if (bayGio - v.moCuaLuc >= opts.cuaSoMs) xo.delete(ip)
      }
      lanDonCuoi = bayGio
    }

    const ip = ipTuXff(c.req.header('X-Forwarded-For'))
    const cu = xo.get(ip)
    if (cu === undefined || bayGio - cu.moCuaLuc >= opts.cuaSoMs) {
      xo.set(ip, { dem: 1, moCuaLuc: bayGio })
      return next()
    }
    cu.dem += 1
    if (cu.dem > opts.soRequest) {
      const conLaiMs = opts.cuaSoMs - (bayGio - cu.moCuaLuc)
      const conLaiGiay = Math.ceil(conLaiMs / 1000)
      const header = {
        'Retry-After': String(conLaiGiay),
        'Cache-Control': 'no-store',
      }
      if (opts.duongTraHtml?.(c.req.path) === true) {
        const lang = chonNgonNguHttp(new URL(c.req.url), c.req.header('Accept-Language'))
        return c.html(trang429Html(conLaiGiay, lang), 429, { ...header, Vary: 'Accept-Language' })
      }
      if (opts.duongJson?.(c.req.path) === true) {
        return c.json({ error: 'qua-tai' }, 429, header)
      }
      return c.text('Too many requests — try again in a few minutes.', 429, header)
    }
    return next()
  }

  return Object.assign(mw, { soIpDangGiuChoTest: () => xo.size })
}
