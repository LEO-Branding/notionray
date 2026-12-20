import { describe, expect, it, vi } from 'vitest'
import { dangNhap, docThamSoLogin, lamSach, DEVICE_CODE_RE, USER_CODE_RE, type PhuThuocDangNhap } from './login.js'

const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const resVanBan = (status: number, text: string) => new Response(text, { status, headers: { 'content-type': 'text/html' } })

function fetchGia(poll: Array<() => Response>) {
  let i = 0
  // Cast to `typeof fetch`: the global signature takes `string | URL | Request`,
  // narrower than this mock's `string` — same fix as `server.test.ts`'s `fetchGia`.
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/device/start')) {
      expect(JSON.parse(init?.body as string)).toEqual({ hostname: 'LEO-PC' })
      return res(200, { deviceCode: 'd'.repeat(64), userCode: 'ABCD-2345', hetHanSauMs: 600_000 })
    }
    if (url.endsWith('/api/device/poll')) {
      expect(JSON.parse(init?.body as string)).toEqual({ deviceCode: 'd'.repeat(64) })
      return (poll[i++] ?? poll[poll.length - 1])()
    }
    throw new Error(`url lạ ${url}`)
  }) as unknown as typeof fetch
}

function deps(over: Partial<PhuThuocDangNhap> = {}): PhuThuocDangNhap & { out: string[]; daLuu: string[]; daMo: string[] } {
  const out: string[] = []; const daLuu: string[] = []; const daMo: string[] = []
  let t = 0
  return {
    baseUrl: 'https://notion.example', hostname: 'LEO-PC',
    fetch: fetchGia([() => res(200, { trangThai: 'cho' }), () => res(200, { trangThai: 'san_sang', key: 'nk:leo:abc', label: 'MCP LEO-PC 2026-09-19' })]),
    ghi: (s) => { out.push(s) },
    moTrinhDuyet: async (u) => { daMo.push(u) },
    ngu: async (ms) => { t += ms },
    now: () => t,
    luuKey: (k) => { daLuu.push(k); return '/h/.notionray/agent-key' },
    chuKyPollMs: 2000,
    out, daLuu, daMo,
    ...over,
  }
}

describe('docThamSoLogin', () => {
  it('requires --url or NOTION_AGENT_URL, honours both, --no-open, rejects unknown flags', () => {
    expect(docThamSoLogin([], {})).toMatchObject({ loi: expect.stringMatching(/--url is required/) })
    expect(docThamSoLogin(['--url'], {})).toMatchObject({ loi: expect.stringMatching(/--url is required/) })
    expect(docThamSoLogin(['--url', 'https://notes.example.com'], {})).toEqual({ baseUrl: 'https://notes.example.com', moTrinhDuyet: true })
    expect(docThamSoLogin([], { NOTION_AGENT_URL: 'https://x.test/' })).toMatchObject({ baseUrl: 'https://x.test' })
    expect(docThamSoLogin(['--url', 'http://localhost:8787', '--no-open'], {})).toEqual({ baseUrl: 'http://localhost:8787', moTrinhDuyet: false })
    expect(docThamSoLogin(['--gi-do'], {})).toMatchObject({ loi: expect.stringContaining('--gi-do') })
    expect(docThamSoLogin(['--url', 'http://khong-https.example'], {})).toMatchObject({ loi: expect.stringContaining('https') })
    // `new URL('http://[::1]:8787').hostname` keeps the brackets — the allowlist must match that shape.
    expect(docThamSoLogin(['--url', 'http://[::1]:8787'], {})).toMatchObject({ baseUrl: 'http://[::1]:8787' })
  })
  // Gained from `kiemTraBaseUrl` (shared with `docCauHinh`, index.ts) — before
  // that extraction `docThamSoLogin` let query/fragment and userinfo through.
  it('rejects query/fragment and user:password@ in --url, same gate as docCauHinh', () => {
    expect(docThamSoLogin(['--url', 'https://x.test/base?x=1'], {})).toMatchObject({ loi: expect.stringContaining('query') })
    const url = ['https://user', 'matkhau-bi-mat'].join(':') + '@x.test'
    const r = docThamSoLogin(['--url', url], {})
    expect(r).toMatchObject({ loi: expect.stringContaining('user') })
    expect(JSON.stringify(r)).not.toContain('matkhau-bi-mat')
  })
})

// `server/src/thietBi.ts` is the source of truth for both shapes (`taoUserCode`
// generates against `USER_CODE_RE`'s alphabet, the device endpoints against
// `DEVICE_CODE_RE`'s hex length). `mcp/src/login.ts` cannot import it (the
// "thin PC process" guard in `index.test.ts`), so this pins the duplicate —
// `src/share/thietBiCho.ts` carries the same guard for the web copy.
describe('USER_CODE_RE / DEVICE_CODE_RE — mirror server/src/thietBi.ts, must not drift', () => {
  it('matches the server source of truth exactly', () => {
    expect(USER_CODE_RE.source).toBe('^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$')
    expect(DEVICE_CODE_RE.source).toBe('^[0-9a-f]{64}$')
  })
})

// `label`/`message` are server-controlled (`--url` can point at a
// hostile/compromised host) and land raw in a template literal handed to
// `ghi` (stderr) — an ANSI escape there could move the cursor, recolor the
// terminal, or worse on emulators that execute OSC payloads.
describe('lamSach', () => {
  it('strips C0/C1 control chars (incl. ESC, so no CSI/OSC sequence survives) and DEL, keeps everything else incl. Vietnamese diacritics', () => {
    expect(lamSach('MCP LEO-PC \x1b[31mđỏ\x1b[0m\x07')).toBe('MCP LEO-PC [31mđỏ[0m')
    expect(lamSach('Đã hết hạn — thử lại')).toBe('Đã hết hạn — thử lại')
    expect(lamSach('a\x7fb\x9bc')).toBe('abc')
  })
})

describe('dangNhap', () => {
  it('prints code + URL, opens the browser, polls until san_sang, saves the key, never prints it, exit 0', async () => {
    const d = deps()
    expect(await dangNhap(d)).toBe(0)
    const text = d.out.join('')
    expect(text).toContain('ABCD-2345')
    expect(text).toContain('https://notion.example/?thietBi=ABCD-2345')
    expect(text).toContain('/h/.notionray/agent-key')
    expect(text).not.toContain('nk:leo:abc')
    expect(d.daMo).toEqual(['https://notion.example/?thietBi=ABCD-2345'])
    expect(d.daLuu).toEqual(['nk:leo:abc'])
    expect(d.fetch).toHaveBeenCalledTimes(3)
  })
  it('server label containing ANSI escapes is sanitised before it reaches stderr', async () => {
    const d = deps({
      fetch: fetchGia([
        () => res(200, { trangThai: 'cho' }),
        () => res(200, { trangThai: 'san_sang', key: 'nk:leo:abc', label: 'MCP LEO-PC\x1b[2J\x07' }),
      ]),
    })
    expect(await dangNhap(d)).toBe(0)
    const text = d.out.join('')
    expect(text).toContain('MCP LEO-PC')
    expect(text).not.toContain('\x1b')
    expect(text).not.toContain('\x07')
  })
  it('--no-open: no browser call, still succeeds', async () => {
    const d = deps({ moTrinhDuyet: null })
    expect(await dangNhap(d)).toBe(0)
    expect(d.daMo).toEqual([])
  })
  it('browser launcher throwing is reported, flow continues', async () => {
    const d = deps({ moTrinhDuyet: async () => { throw new Error('no xdg-open') } })
    expect(await dangNhap(d)).toBe(0)
    expect(d.out.join('')).toContain('mở tay')
  })
  it('404 while polling → exit 1 with a message, nothing saved', async () => {
    const d = deps({ fetch: fetchGia([() => res(404, { error: 'khong-thay-ma', message: 'hết hạn' })]) })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('hết hạn')
    expect(d.daLuu).toEqual([])
  })
  // 410 = key đã bị giao ở một lượt poll trước mà phản hồi không tới được máy
  // này (mất gói, tiến trình bị kill giữa chừng) — khác nguyên nhân với 404
  // nên có câu mặc định riêng, nhưng cùng lớp "mã hết tác dụng, đừng lặp".
  it('410 while polling → prints server message, exit 1, nothing saved', async () => {
    const d = deps({ fetch: fetchGia([() => res(410, { error: 'da-giao', message: 'Key đã đi rồi' })]) })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('Key đã đi rồi')
    expect(d.daLuu).toEqual([])
  })
  it('server message containing ANSI escapes is sanitised before it reaches stderr', async () => {
    const d = deps({ fetch: fetchGia([() => res(410, { error: 'da-giao', message: 'Key đã đi rồi\x1b[31m\x07' })]) })
    expect(await dangNhap(d)).toBe(1)
    const text = d.out.join('')
    expect(text).toContain('Key đã đi rồi')
    expect(text).not.toContain('\x1b')
    expect(text).not.toContain('\x07')
  })
  it('410 without a server message → falls back to the revoke-and-retry text', async () => {
    const d = deps({ fetch: fetchGia([() => res(410, { error: 'da-giao' })]) })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('thu hồi key đó ở Đồng bộ → Quản lý key')
  })
  it('unknown trangThai while polling → exit 1, never loops on it', async () => {
    const d = deps({ fetch: fetchGia([() => res(200, { trangThai: 'la-gi' })]) })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('không hợp lệ (poll)')
    expect(d.daLuu).toEqual([])
  })
  it('san_sang without a key while polling → exit 1, nothing saved', async () => {
    const d = deps({ fetch: fetchGia([() => res(200, { trangThai: 'san_sang', label: 'MCP LEO-PC 2026-09-19' })]) })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('không hợp lệ (poll)')
    expect(d.daLuu).toEqual([])
  })
  it('start returns 500 → exit 1, message names the failing step', async () => {
    const d = deps({
      fetch: vi.fn(async (url: string) => {
        if (url.endsWith('/api/device/start')) return res(500, {})
        throw new Error('không nên gọi poll')
      }) as unknown as typeof fetch,
    })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('trả HTTP 500 khi bắt đầu')
  })
  it('poll returns 500 → exit 1, message names the failing step', async () => {
    const d = deps({ fetch: fetchGia([() => res(500, {})]) })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('trả HTTP 500 khi chờ duyệt')
  })
  it('start responds 2xx with a non-JSON body → exit 1, names --url / NOTION_AGENT_URL', async () => {
    const d = deps({
      fetch: vi.fn(async (url: string) => {
        if (url.endsWith('/api/device/start')) return resVanBan(200, '<html>không phải JSON</html>')
        throw new Error('không nên gọi poll')
      }) as unknown as typeof fetch,
    })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('không phải JSON')
    expect(d.out.join('')).toContain('--url / NOTION_AGENT_URL')
  })
  it('poll responds 2xx with a non-JSON body → exit 1, names --url / NOTION_AGENT_URL', async () => {
    const d = deps({ fetch: fetchGia([() => resVanBan(200, '<html>không phải JSON</html>')]) })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('không phải JSON')
    expect(d.daLuu).toEqual([])
  })
  it('gives up after hetHanSauMs of "cho" → exit 1, message names the real minute count', async () => {
    const d = deps({ fetch: fetchGia([() => res(200, { trangThai: 'cho' })]) })
    expect(await dangNhap(d)).toBe(1)
    // hetHanSauMs = 600 000 → 10 phút (GIA_HAN_DUYET_MS gia hạn vòng lặp,
    // không đổi con số hiển thị — xem test "grace" bên dưới).
    expect(d.out.join('')).toContain('quá hạn 10 phút')
    // (600 000 hetHanSauMs + 60 000 GIA_HAN_DUYET_MS) / 2 000 = 330 polls + 1 start
    expect(d.fetch).toHaveBeenCalledTimes(331)
  })
  // Server gia hạn TTL của hàng 60s khi duyệt; client phải chờ QUA hetHan gốc
  // để không bỏ lỡ một lượt duyệt đến sát biên.
  it('approve delivered at hetHan + 30s (within the 60s grace) still succeeds', async () => {
    // hetHanSauMs = 4000 → hetHan = 4000. Poll mỗi 1000ms; lượt poll thứ 34
    // xảy ra ở t = 34 000 = hetHan + 30 000 — QUÁ hetHan gốc nhưng còn trong
    // hạn gia hạn 60s (GIA_HAN_DUYET_MS) mà client mirror từ server.
    let pollI = 0
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/device/start')) {
        expect(JSON.parse(init?.body as string)).toEqual({ hostname: 'LEO-PC' })
        return res(200, { deviceCode: 'd'.repeat(64), userCode: 'ABCD-2345', hetHanSauMs: 4000 })
      }
      if (url.endsWith('/api/device/poll')) {
        pollI++
        if (pollI < 34) return res(200, { trangThai: 'cho' })
        return res(200, { trangThai: 'san_sang', key: 'nk:leo:abc', label: 'MCP LEO-PC 2026-09-19' })
      }
      throw new Error(`url lạ ${url}`)
    }) as unknown as typeof fetch
    const d = deps({ chuKyPollMs: 1000, fetch: fetchMock })
    expect(await dangNhap(d)).toBe(0)
    expect(d.daLuu).toEqual(['nk:leo:abc'])
    // 1 start + 34 poll (33 lần "cho" trước khi san_sang đến ở poll thứ 34)
    expect(d.fetch).toHaveBeenCalledTimes(35)
  })
  it('network error on start → exit 1, message names the base URL', async () => {
    const d = deps({ fetch: vi.fn(async () => { throw new Error('ECONNREFUSED') }) })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('https://notion.example')
  })
  // `bd.userCode` flows straight into the URL handed to `cmd /c start "" <url>`
  // on Windows; libuv only quotes spawn args with whitespace/quotes, so a
  // compromised or spoofed server returning `userCode: 'AB&calc'` could run
  // arbitrary commands via `cmd`. Must block BEFORE opening the browser or saving anything.
  it('userCode not matching the shape (shell-injection risk) → exit 1, no browser open, nothing saved', async () => {
    const d = deps({
      fetch: vi.fn(async (url: string) => {
        if (url.endsWith('/api/device/start')) return res(200, { deviceCode: 'd'.repeat(64), userCode: 'AB&calc', hetHanSauMs: 600_000 })
        throw new Error('không nên gọi poll')
      }) as unknown as typeof fetch,
    })
    expect(await dangNhap(d)).toBe(1)
    expect(d.daMo).toEqual([])
    expect(d.daLuu).toEqual([])
    expect(d.out.join('')).toContain('không hợp lệ')
  })
  it('missing hetHanSauMs in the start response → exit 1 instead of silent NaN', async () => {
    const d = deps({
      fetch: vi.fn(async (url: string) => {
        if (url.endsWith('/api/device/start')) return res(200, { deviceCode: 'd'.repeat(64), userCode: 'ABCD-2345' })
        throw new Error('không nên gọi poll')
      }) as unknown as typeof fetch,
    })
    expect(await dangNhap(d)).toBe(1)
    expect(d.out.join('')).toContain('không hợp lệ')
  })
  it('429 while polling (rate limiter shared with public pages) is not an error — loop continues until san_sang, notice printed once', async () => {
    const d = deps({
      fetch: fetchGia([
        () => res(429, {}),
        () => res(429, {}),
        () => res(200, { trangThai: 'cho' }),
        () => res(200, { trangThai: 'san_sang', key: 'nk:leo:abc', label: 'MCP LEO-PC 2026-09-19' }),
      ]),
    })
    expect(await dangNhap(d)).toBe(0)
    expect(d.daLuu).toEqual(['nk:leo:abc'])
    const soLanBaoGioiHan = d.out.filter((s) => s.includes('giới hạn tần suất')).length
    expect(soLanBaoGioiHan).toBe(1)
  })
  // One-shot delivery: the server already deleted the key row by the time
  // `luuKey` runs, so a write failure (e.g. EACCES on ~/.notion-test) loses
  // the key for good unless the user is told to revoke and retry.
  it('luuKey throws → exit 1, message says the key must be revoked, key never printed', async () => {
    const d = deps({ luuKey: () => { throw new Error('EACCES') } })
    expect(await dangNhap(d)).toBe(1)
    const text = d.out.join('')
    expect(text).toContain('không lưu được')
    expect(text).not.toContain('nk:leo:abc')
  })
})
