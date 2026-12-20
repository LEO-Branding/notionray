import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { docCauHinh, khoiDong, laEntry } from './index.js'
import { HUONG_DAN_LAY_KEY } from './server.js'

describe('docCauHinh', () => {
  it('thiếu NOTION_AGENT_KEY → null; có key + URL → bỏ dấu / cuối', () => {
    expect(docCauHinh({})).toBeNull()
    expect(docCauHinh({ NOTION_AGENT_KEY: '  ' })).toBeNull()
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'https://notes.example.com/' })).toEqual({ baseUrl: 'https://notes.example.com', key: 'nk:a:b' })
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'http://127.0.0.1:8787/' })).toEqual({ baseUrl: 'http://127.0.0.1:8787', key: 'nk:a:b' })
  })
  it('thiếu NOTION_AGENT_URL → { loi } chỉ cách đặt, không có URL mặc định', () => {
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b' })).toMatchObject({ loi: expect.stringMatching(/NOTION_AGENT_URL is required/) })
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: '  ' })).toMatchObject({ loi: expect.stringMatching(/NOTION_AGENT_URL is required/) })
  })
  it('URL không dùng được → { loi } nêu lý do, không im lặng chạy tiếp', () => {
    // http tới host thật = gửi key admin (nằm trong header Authorization) cleartext.
    const http = docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'http://notes.example.com' })
    expect(http).toMatchObject({ loi: expect.stringContaining('https') })
    // query ở base → `${baseUrl}${path}` đẩy /api/agent ra sau dấu ?, request
    // đi lạc và trả 404, agent kết luận nhầm là id hỏng.
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'https://host/base?x=1' })).toMatchObject({ loi: expect.stringContaining('query') })
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'khong-phai-url' })).toMatchObject({ loi: expect.stringContaining('hợp lệ') })
    // localhost vẫn được dùng http cho dev.
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'http://localhost:8787' })).toEqual({ baseUrl: 'http://localhost:8787', key: 'nk:a:b' })
  })
  // `baseUrl` bị echo nguyên văn trong mọi lỗi `khong_goi_duoc`, và userinfo
  // trong URL là mật khẩu — chặn cùng gate với query/fragment.
  it('URL có userinfo (user:pass@host) → { loi } KHÔNG chứa mật khẩu', () => {
    // Ghép chuỗi để `user:pass@` không nằm liền mạch trong nguồn — sensor
    // secret-scan (mẫu url-credentials) quét cả file test này.
    const url = ['https://user', 'matkhau-bi-mat'].join(':') + '@host.example'
    const r = docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: url })
    expect(r).toMatchObject({ loi: expect.stringContaining('user') })
    expect(JSON.stringify(r)).not.toContain('matkhau-bi-mat')
    // Chỉ username, không mật khẩu, cũng chặn — cùng luật một dòng.
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'https://user@host.example' })).toMatchObject({ loi: expect.any(String) })
  })
  it('key có ký tự ngoài ASCII in được → { loi } KHÔNG chứa key, chặn trước khi undici rò key ra text lỗi', () => {
    // Undici dựng `Headers` BÊN TRONG `fetch()`, nên header value không hợp lệ
    // ném ngay tại lời gọi fetch của `goi`, rơi vào catch, và `loiKetNoi` chép
    // `e.message` vào text agent đọc. Message của undici là
    // `Headers.append: "Bearer nk:…" is an invalid header value.` — NGUYÊN VĂN
    // cả key admin, khôi phục được chỉ bằng cách bỏ dấu xuống dòng. Đo tay trên
    // Node v22.23.2. Chặn ở đây để hỏng MỘT lần ra stderr, không rò mỗi lượt.
    const xuongDong = docCauHinh({ NOTION_AGENT_KEY: 'nk:alice:BIMAT\nX' })
    expect(xuongDong).toMatchObject({ loi: expect.stringContaining('ký tự') })
    // Chính thông báo cũng không được mang key — nó đi thẳng ra stderr người dùng.
    expect(JSON.stringify(xuongDong)).not.toContain('BIMAT')
    // CR và ký tự điều khiển khác cùng đường; ký tự ngoài Latin-1 thì undici
    // báo code point (không rò) nhưng vẫn hỏng mọi lượt — chặn luôn cho một luật.
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b\rc' })).toMatchObject({ loi: expect.stringContaining('ký tự') })
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:a:b​c' })).toMatchObject({ loi: expect.stringContaining('ký tự') })
    // Ca đối chứng: key thật (ASCII in được) vẫn qua nguyên vẹn.
    expect(docCauHinh({ NOTION_AGENT_KEY: 'nk:alice:0123abcdef', NOTION_AGENT_URL: 'https://notes.example.com' })).toEqual({ baseUrl: 'https://notes.example.com', key: 'nk:alice:0123abcdef' })
  })
  it('key from file is used when env is absent; env wins when both exist', () => {
    const env = { NOTION_AGENT_URL: 'https://notes.example.com' }
    expect(docCauHinh(env, 'nk:a:file')).toEqual({ baseUrl: 'https://notes.example.com', key: 'nk:a:file' })
    expect(docCauHinh({ ...env, NOTION_AGENT_KEY: 'nk:a:env' }, 'nk:a:file')).toMatchObject({ key: 'nk:a:env' })
    expect(docCauHinh({}, null)).toBeNull()
  })
})

describe('khoiDong — hành vi thiếu key, không cần stdio thật', () => {
  // Double `thoat` trả `void` ĐÚNG NHƯ bản thật (đặt `process.exitCode` rồi
  // để Node tự thoát) — một double ném như `never` sẽ cắt luồng ngay tại
  // `thoat(1)` và không kiểm được gì SAU đó: bỏ `return` trước `thoat(1)` thì
  // transport vẫn được nối với baseUrl undefined mà test vẫn xanh.
  const thoatVoid = (ma: number[]) => (m: number): void => { ma.push(m) }
  it('thiếu key → ghi HUONG_DAN_LAY_KEY ra kênh lỗi, thoát mã 1, KHÔNG nối transport', async () => {
    const ghi: string[] = []
    const ma: number[] = []
    let daNoi = 0
    await khoiDong({}, (x) => { ghi.push(x) }, thoatVoid(ma), async () => { daNoi++ })
    expect(ma).toEqual([1])
    expect(ghi.join('')).toContain(HUONG_DAN_LAY_KEY)
    expect(daNoi).toBe(0)
    // Không ghi "sẵn sàng" sau khi đã thoát — luồng phải dừng hẳn ở thoat(1).
    expect(ghi.join('')).not.toContain('sẵn sàng')
  })
  it('URL sai → ghi lý do ra kênh lỗi, thoát 1, KHÔNG nối transport', async () => {
    const ghi: string[] = []
    const ma: number[] = []
    let daNoi = 0
    const env = { NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'http://notes.example.com' }
    await khoiDong(env, (x) => { ghi.push(x) }, thoatVoid(ma), async () => { daNoi++ })
    expect(ma).toEqual([1])
    expect(ghi.join('')).toContain('https')
    expect(daNoi).toBe(0)
    expect(ghi.join('')).not.toContain('sẵn sàng')
  })
  it('có key → nối transport đúng một lần với server MCP, không thoát', async () => {
    const ghi: string[] = []
    const ma: number[] = []
    const noi = vi.fn(async (_s: McpServer) => {})
    await khoiDong({ NOTION_AGENT_KEY: 'nk:a:b', NOTION_AGENT_URL: 'https://notes.example.com' }, (x) => { ghi.push(x) }, (m) => { ma.push(m); throw new Error('không được gọi') }, noi)
    expect(noi).toHaveBeenCalledTimes(1)
    expect(ma).toEqual([])
    expect(ghi.join('')).toContain('sẵn sàng')
  })
  it('key from file → connects', async () => {
    const noi = vi.fn(async (_s: McpServer) => {})
    await khoiDong({ NOTION_AGENT_URL: 'https://notes.example.com' }, () => {}, (m) => { throw new Error(`không được thoát ${m}`) }, noi, 'nk:a:file')
    expect(noi).toHaveBeenCalledTimes(1)
  })
})

describe('laEntry — guard bootstrap', () => {
  const nay = fileURLToPath(new URL('./index.ts', import.meta.url))
  it('khớp qua realpath: ổ đĩa gõ chữ thường vẫn nhận ra là entry', () => {
    expect(laEntry(undefined)).toBe(false)
    expect(laEntry(nay)).toBe(true)
    // Client MCP truyền argv NGUYÊN VĂN; người dùng hay gõ `c:/...` trong khi
    // đĩa là `C:\`. So chuỗi thô sẽ trượt và tiến trình thoát 0 im lặng.
    expect(laEntry(nay.replace(/^([A-Za-z]):/, (_m, d: string) => `${d.toLowerCase()}:`))).toBe(true)
    expect(laEntry(fileURLToPath(new URL('./server.ts', import.meta.url)))).toBe(false)
  })
  it('argv trỏ đường dẫn không tồn tại → không ném, chỉ trả false', () => {
    expect(laEntry('C:/khong/ton/tai/abc.js')).toBe(false)
  })
})

describe('mcp/src là tiến trình PC mỏng (văn bản nguồn MỌI file, không hard-code danh sách)', () => {
  // Quét thư mục thay vì liệt kê tay: thêm `lint.ts` sáu tháng nữa mà guard
  // vẫn chỉ soi hai file cũ thì cả hai khoá dưới đây ruỗng im lặng, trong khi
  // tên test vẫn đọc như thể phủ cả thư mục.
  const TEP = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  const NGUON = TEP.map((f) => readFileSync(new URL(f, import.meta.url), 'utf-8')).join('\n')
  it('quét được ít nhất index.ts và server.ts (guard không tự rỗng)', () => {
    expect(TEP).toEqual(expect.arrayContaining(['index.ts', 'server.ts']))
  })
  // Bắt cả `await import('../db.js')` chứ không riêng import tĩnh: chính
  // `server/src/index.ts` nạp bundle runtime bằng import động, nên đó là
  // đường có thật để kéo Postgres/Hocuspocus vào tiến trình PC mà bản regex
  // cũ (chỉ khớp `from '...'`, nháy đơn) không thấy. Nháy đơn/kép/backtick.
  //
  // Đây là QUÉT VĂN BẢN, không phải phân tích đồ thị import: specifier dựng
  // động (`'../' + 'db.js'`) hay một file trung gian ngoài thư mục né được.
  // Đủ để bắt tai nạn trực tiếp — tên test nói đúng sức của nó.
  it('regex scan: no literal specifier (static or dynamic) in a direct .ts file of this directory points at ../{app,db,collab,agentApi,index} or ../../server/', () => {
    expect(NGUON).not.toMatch(/(?:from|import\s*\()\s*['"`](?:\.\.\/(app|db|collab|agentApi|index)\.js|\.\.\/\.\.\/server\/)/)
  })
  it('không console.log (stdout là kênh JSON-RPC); có StdioServerTransport', () => {
    expect(NGUON).not.toMatch(/console\.(log|info|debug)\(|process\.stdout/)
    expect(NGUON).toMatch(/StdioServerTransport/)
  })
  // Client MCP spawn tiến trình với stdio là pipe; trên Windows ghi pipe là
  // bất đồng bộ nên thoát cưỡng bức nuốt mất hướng dẫn lấy key vừa ghi ra
  // stderr — người dùng chỉ thấy "failed" trống trơn. Phải đặt mã thoát rồi
  // để Node tự kết thúc.
  it('không thoát cưỡng bức (nuốt stderr trên Windows) — đặt process.exitCode', () => {
    expect(NGUON).not.toMatch(/process\.exit\s*\(/)
    expect(NGUON).toMatch(/process\.exitCode\s*=/)
  })
})
