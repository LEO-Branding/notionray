import { describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { taoMcpServer, TEN_TOOL, HUONG_DAN_LAY_KEY, HUONG_DAN_401, CHUNG_403_ADMIN, TRAN_MCP, TRAN_CHO_MS } from './server.js'
// Cross-package import (mcp → server), INTENTIONAL, same precedent as
// `agentApi.test.ts` (server → app): `mcp` uses `moduleResolution: nodenext`;
// adding the `.js` extension to satisfy nodenext would pull server's whole
// import graph (agentApi → collab → db, userId, publicTree, cauHinhCot…)
// into the `mcp` program and break `rootDir` (TS6059). Dropping the `.js`
// extension makes `tsc` fail to resolve — that error is swallowed by
// `@ts-expect-error` — but Vite/vitest still resolve it correctly at runtime.
import {
  TRAN_CATEGORY, TRAN_NHAN_MANG, TRAN_NHAN_MUC, TRAN_O_BANG, TRAN_TITLE,
  // @ts-expect-error — cross-package import mcp → server, see the comment block right above
} from '../../server/src/agentApi'

/** fetch giả: ghi lại mọi lời gọi, trả theo hàng đợi. */
function fetchGia(traLoi: Array<{ status: number; body: unknown }>) {
  const goi: Array<{ url: string; method: string; headers: Record<string, string>; body: string | undefined }> = []
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const h = new Headers(init?.headers)
    const headers: Record<string, string> = {}
    h.forEach((v, k) => { headers[k] = v })
    goi.push({ url, method: init?.method ?? 'GET', headers, body: typeof init?.body === 'string' ? init.body : undefined })
    const tl = traLoi.shift() ?? { status: 500, body: { error: 'het_hang_doi' } }
    return new Response(JSON.stringify(tl.body), { status: tl.status, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { f, goi }
}

async function dungClient(traLoi: Array<{ status: number; body: unknown }>) {
  const { f, goi } = fetchGia(traLoi)
  const server = taoMcpServer({ baseUrl: 'https://notion.test', key: 'nk:alice:abc', fetch: f })
  const [cl, sv] = InMemoryTransport.createLinkedPair()
  await server.connect(sv)
  const client = new Client({ name: 'test', version: '0' })
  await client.connect(cl)
  const goiTool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args })
    const text = (r.content as Array<{ type: string; text?: string }>).find((c) => c.type === 'text')?.text ?? ''
    return { isError: r.isError === true, json: text === '' ? null : JSON.parse(text) as unknown, text }
  }
  return { goi, goiTool, client, dong: async () => { await client.close(); await server.close() } }
}

describe('taoMcpServer — khuôn', () => {
  it('TEN_TOOL có đúng 12 tên (9 tool trang + 3 tool hàng bảng); mọi tool trong TEN_TOOL đều được đăng ký', async () => {
    const { client, dong } = await dungClient([])
    const { tools } = await client.listTools()
    expect(TEN_TOOL).toHaveLength(12)
    expect(tools.map((t) => t.name).sort()).toEqual([...TEN_TOOL].sort())
    await dong()
  })
  it('HUONG_DAN_LAY_KEY nhắc đủ: Sync, Manage keys, NOTION_AGENT_KEY', () => {
    for (const tu of ['login', 'Sync', 'Manage keys', 'NOTION_AGENT_KEY']) expect(HUONG_DAN_LAY_KEY).toContain(tu)
  })
})

describe('liet_ke_trang', () => {
  it('GET /api/agent/pages với Bearer; có nhan → ?nhan=; trả JSON nguyên văn', async () => {
    const { goi, goiTool, dong } = await dungClient([
      { status: 200, body: { pages: [{ id: 'a', title: 'A' }] } },
      { status: 200, body: { pages: [] } },
    ])
    const r1 = await goiTool('liet_ke_trang')
    expect(r1.isError).toBe(false)
    expect(r1.json).toEqual({ pages: [{ id: 'a', title: 'A' }] })
    expect(goi[0].url).toBe('https://notion.test/api/agent/pages')
    expect(goi[0].method).toBe('GET')
    expect(goi[0].headers.authorization).toBe('Bearer nk:alice:abc')
    expect(goi[0].body).toBeUndefined()
    expect(goi[0].headers['content-type']).toBeUndefined()
    await goiTool('liet_ke_trang', { nhan: 'kinh doanh' })
    expect(goi[1].url).toBe('https://notion.test/api/agent/pages?nhan=kinh+doanh')
    await dong()
  })
  it('401 → isError, payload nguyên văn kèm status VÀ huongDan (key sai/thu hồi)', async () => {
    const { goiTool, dong } = await dungClient([{ status: 401, body: { error: 'unauthorized' } }])
    const r = await goiTool('liet_ke_trang')
    expect(r.isError).toBe(true)
    expect(r.json).toEqual({ status: 401, error: 'unauthorized', huongDan: HUONG_DAN_401 })
    // `HUONG_DAN_LAY_KEY` chỉ in khi THIẾU key; key sai hoặc bị thu hồi phải
    // được chỉ đường tương tự ngay trong thân lỗi.
    expect(HUONG_DAN_401).toMatch(/revoked/)
    expect(HUONG_DAN_401).toMatch(/Manage keys/)
    await dong()
  })
  // Body lỗi mang field `status` riêng (proxy/WAF chen vào, hoặc server đổi
  // hình dạng) không được CHE mã HTTP thật.
  it('thân lỗi có field status riêng → mã HTTP thật thắng', async () => {
    const { goiTool, dong } = await dungClient([{ status: 502, body: { status: 'error', error: 'bad_gateway' } }])
    const r = await goiTool('liet_ke_trang')
    expect(r.isError).toBe(true)
    expect(r.json).toEqual({ status: 502, error: 'bad_gateway' })
    await dong()
  })
})

describe('doc_trang', () => {
  it('GET /api/agent/pages/:id (id được encode) → { meta, markdown, matMat }', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: { meta: { id: 'x y' }, markdown: '# T', matMat: [] } }])
    const r = await goiTool('doc_trang', { id: 'x y' })
    expect(r.json).toEqual({ meta: { id: 'x y' }, markdown: '# T', matMat: [] })
    expect(goi[0].url).toBe('https://notion.test/api/agent/pages/x%20y')
    await dong()
  })
  it('404 → isError { status: 404, error: not_found }', async () => {
    const { goiTool, dong } = await dungClient([{ status: 404, body: { error: 'not_found' } }])
    const r = await goiTool('doc_trang', { id: 'k' })
    expect(r.isError).toBe(true)
    expect(r.json).toEqual({ status: 404, error: 'not_found' })
    await dong()
  })
  it('503 agent_unavailable KHÔNG kèm lyDo (còn đang nạp) → hướng dẫn "bundle is not ready, try again in a few seconds"', async () => {
    const { goiTool, dong } = await dungClient([{ status: 503, body: { error: 'agent_unavailable', lyDo: null } }])
    const r = await goiTool('doc_trang', { id: 'k' })
    expect(r.isError).toBe(true)
    expect(r.json).toMatchObject({ status: 503, error: 'agent_unavailable' })
    expect(r.text).toContain('bundle is not ready')
    expect(r.text).toContain('try again in a few seconds')
    await dong()
  })
  // Hai ca 503 không được đọc CHUNG một câu "thử lại sau vài giây": câu đó SAI
  // với ca lệch/hỏng bundle, nơi thử lại vô ích và cần người vận hành chạy
  // build lại bundle. `lyDo` (có mặt = lượt nạp ĐÃ XONG và hỏng)
  // phải đổi hẳn câu hướng dẫn, không chỉ nối thêm.
  it('503 agent_unavailable KÈM lyDo (bundle lệch/hỏng) → hướng dẫn build lại bundle, KHÔNG nói "try again in a few seconds"', async () => {
    const { goiTool, dong } = await dungClient([
      { status: 503, body: { error: 'agent_unavailable', lyDo: 'bundle contract version mismatch: the bundle has 0, the server requires 1' } },
    ])
    const r = await goiTool('doc_trang', { id: 'k' })
    expect(r.isError).toBe(true)
    expect(r.json).toMatchObject({ status: 503, error: 'agent_unavailable', lyDo: 'bundle contract version mismatch: the bundle has 0, the server requires 1' })
    expect(r.text).toContain('npm run build:agent')
    expect(r.text).not.toContain('install-vps')
    expect(r.text).toContain('bundle contract version mismatch: the bundle has 0, the server requires 1')
    expect(r.text).not.toContain('try again in a few seconds')
    await dong()
  })
  it('thân không phải JSON (ví dụ Caddy chặn 413 text/plain TRƯỚC app — app tự nó trả JSON payload_too_large) → isError { status, error: "khong_phai_json", text }', async () => {
    const { f } = { f: (async () => new Response('Request Entity Too Large', { status: 413 })) as typeof fetch }
    const server = taoMcpServer({ baseUrl: 'https://notion.test', key: 'k', fetch: f })
    const [cl, sv] = InMemoryTransport.createLinkedPair()
    await server.connect(sv)
    const client = new Client({ name: 't', version: '0' })
    await client.connect(cl)
    const r = await client.callTool({ name: 'doc_trang', arguments: { id: 'k' } })
    expect(r.isError).toBe(true)
    const text = (r.content as Array<{ type: string; text?: string }>)[0]?.text ?? ''
    expect(JSON.parse(text)).toMatchObject({ status: 413, error: 'khong_phai_json' })
    await client.close(); await server.close()
  })
})

describe('tim_trang', () => {
  it('GET /search?q=; noiDung=true → &noiDung=1; q được encode', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: { pages: [] } }, { status: 200, body: { pages: [] } }])
    await goiTool('tim_trang', { q: 'kế hoạch' })
    expect(goi[0].url).toBe('https://notion.test/api/agent/search?q=k%E1%BA%BF+ho%E1%BA%A1ch')
    await goiTool('tim_trang', { q: 'dau tu', noiDung: true })
    expect(goi[1].url).toBe('https://notion.test/api/agent/search?q=dau+tu&noiDung=1')
    await dong()
  })
  it('400 (q > 200) → isError nguyên văn', async () => {
    const { goiTool, dong } = await dungClient([{ status: 400, body: { error: 'invalid_body' } }])
    const r = await goiTool('tim_trang', { q: 'x'.repeat(201) })
    expect(r.isError).toBe(true); expect(r.json).toEqual({ status: 400, error: 'invalid_body' })
    await dong()
  })
})

describe('tao_trang', () => {
  it('POST /pages body đủ trường được truyền, KHÔNG thêm trường lạ; 201 → { id }', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 201, body: { id: 'moi' } }])
    const r = await goiTool('tao_trang', { title: 'T', markdown: '# a', nhan: ['nguon'], tomTat: 'tt', parentId: 'p', categoryId: 'c', icon: '📄' })
    expect(r.json).toEqual({ id: 'moi' })
    expect(goi[0].method).toBe('POST')
    expect(goi[0].url).toBe('https://notion.test/api/agent/pages')
    // đúng chữ charset=utf-8 — đây là lý do tồn tại của W5 (thoát bẫy argv ANSI); regex lỏng sẽ để mutant bỏ charset lọt
    expect(goi[0].headers['content-type']).toBe('application/json; charset=utf-8')
    expect(JSON.parse(goi[0].body!)).toEqual({ title: 'T', markdown: '# a', nhan: ['nguon'], tomTat: 'tt', parentId: 'p', categoryId: 'c', icon: '📄' })
    await dong()
  })
  it('chỉ title → body chỉ có title (không gửi undefined thành null)', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 201, body: { id: 'moi' } }])
    await goiTool('tao_trang', { title: 'T' })
    expect(JSON.parse(goi[0].body!)).toEqual({ title: 'T' })
    await dong()
  })
  it('404 parentId lạ → isError', async () => {
    const { goiTool, dong } = await dungClient([{ status: 404, body: { error: 'not_found' } }])
    expect((await goiTool('tao_trang', { title: 'T', parentId: 'k' })).json).toEqual({ status: 404, error: 'not_found' })
    await dong()
  })
  // `sua_meta` DẠY agent quy ước `tomTat: ""` = gỡ, và server PATCH đúng vậy.
  // Áp quy ước đó sang POST (hoặc chỉ render template ra chuỗi rỗng vì biến
  // undefined) thì `agentApi.ts` trả 400 `invalid_body` KHÔNG nói field nào sai,
  // mà POST vốn không có ngữ nghĩa "gỡ" nên agent không có manh mối tự chữa và
  // sẽ lặp lại đúng lỗi. Đây là lập luận PR đã tự viết cho `icon` ở `sua_meta`,
  // chỉ chưa áp ngược cho `tomTat` của `tao_trang`.
  it('tomTat rỗng bị chặn NGAY ở schema, không tốn một lượt 400 mù', async () => {
    const { goi, client, dong } = await dungClient([])
    // KHÔNG dùng `goiTool`: lỗi schema về dưới dạng text protocol của SDK
    // (`MCP error -32602: …`), KHÔNG phải JSON như hợp đồng lỗi HTTP — đó là
    // hành vi thật và ca này khoá luôn nó, để người đọc sau không tưởng mọi
    // đường lỗi đều parse được bằng JSON.parse.
    const r = await client.callTool({ name: 'tao_trang', arguments: { title: 'T', tomTat: '' } })
    expect(r.isError).toBe(true)
    // Chặn ở schema nghĩa là KHÔNG gửi gì lên server.
    expect(goi).toHaveLength(0)
    // Và phải gọi tên field, khác hẳn 400 invalid_body mù của agentApi.
    expect((r.content as Array<{ type: string; text?: string }>)[0]?.text ?? '').toContain('tomTat')
    await dong()
  })
})

// Schema tool LỎNG hơn server thì agent nhận `400 invalid_body` KHÔNG nói field
// nào sai. Chặn ở zod để lỗi gọi tên field và không tốn một
// lượt HTTP. Mọi ca dưới gọi `client.callTool` thẳng (lỗi schema là text
// protocol `-32602`, không phải JSON) và khẳng định `goi` rỗng.
describe('schema tool khớp trần server', () => {
  const loiSchema = async (name: string, args: Record<string, unknown>) => {
    const { goi, client, dong } = await dungClient([])
    const r = await client.callTool({ name, arguments: args })
    const text = (r.content as Array<{ type: string; text?: string }>)[0]?.text ?? ''
    await dong()
    return { isError: r.isError === true, text, goi }
  }
  it('trần MCP chép từ agentApi.ts không trôi lệch', () => {
    expect(TRAN_MCP).toEqual({
      nhanMang: TRAN_NHAN_MANG, nhanMuc: TRAN_NHAN_MUC, category: TRAN_CATEGORY,
      oBang: TRAN_O_BANG, tieuDeBang: TRAN_TITLE,
    })
  })
  it('nhan: mục rỗng, mục toàn khoảng trắng, mục > 40 ký tự, trùng theo hoa/thường → lỗi schema gọi tên nhan, không gửi request', async () => {
    // Mục CHỈ khoảng trắng (`' '`) qua lọt `.min(1)` (length 1)
    // nhưng server tự trim (`chuanHoaMotNhan`) rồi coi là rỗng → 400 mù. Phải
    // chặn ở schema như mục rỗng thật (`''`).
    for (const nhan of [[''], [' '], ['\t\n'], ['x'.repeat(41)], ['Wiki', 'wiki'], ['a  b', 'A B']]) {
      const r = await loiSchema('sua_meta', { id: 'a', nhan })
      expect(r.isError, JSON.stringify(nhan)).toBe(true)
      expect(r.text).toContain('nhan')
      expect(r.goi).toHaveLength(0)
      const r2 = await loiSchema('tao_trang', { title: 'T', nhan })
      expect(r2.isError, JSON.stringify(nhan)).toBe(true)
      expect(r2.goi).toHaveLength(0)
    }
  })
  it('nhan hợp lệ ở biên (40 ký tự, 20 mục, khác nhau theo hoa/thường sau chuẩn hoá) vẫn đi qua', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: {} }])
    const nhan = Array.from({ length: 20 }, (_, i) => `n${i}`.padEnd(40, 'x'))
    const r = await goiTool('sua_meta', { id: 'a', nhan })
    expect(r.isError).toBe(false)
    expect(JSON.parse(goi[0].body!)).toEqual({ nhan })
    await dong()
  })
  // `nhan` của liet_ke_trang là chuỗi lọc ĐƠN (khác mảng ở trên):
  // server `khoaNhan` trim RỒI so, nên một chuỗi toàn khoảng trắng qua lọt
  // `.min(1)` nhưng bị server coi là "không lọc" (`k === ''`) và trả TOÀN BỘ
  // trang — âm thầm hơn cả 400, agent tưởng đã lọc mà nhận nguyên kho.
  it('liet_ke_trang: nhan toàn khoảng trắng → lỗi schema, không gửi request (đừng để server âm thầm trả toàn bộ trang)', async () => {
    for (const nhan of [' ', '\t', '   \n  ']) {
      const r = await loiSchema('liet_ke_trang', { nhan })
      expect(r.isError, JSON.stringify(nhan)).toBe(true)
      expect(r.text).toContain('nhan')
      expect(r.goi).toHaveLength(0)
    }
  })
  it('categoryId > 64 ký tự → lỗi schema; đúng 64 vẫn đi qua', async () => {
    const r = await loiSchema('tao_trang', { title: 'T', categoryId: 'c'.repeat(65) })
    expect(r.isError).toBe(true)
    expect(r.text).toContain('categoryId')
    expect(r.goi).toHaveLength(0)
    const { goi, goiTool, dong } = await dungClient([{ status: 201, body: { id: 'x' } }])
    expect((await goiTool('tao_trang', { title: 'T', categoryId: 'c'.repeat(64) })).isError).toBe(false)
    expect(goi).toHaveLength(1)
    await dong()
  })
  it('markdown/q toàn khoảng trắng → lỗi schema (server sẽ 400 mù); có chữ thì đi qua nguyên văn', async () => {
    for (const [name, args, field] of [
      ['noi_them', { id: 'a', markdown: ' \n\t ' }, 'markdown'],
      ['thay_noi_dung', { id: 'a', markdown: '   ' }, 'markdown'],
      ['tao_trang', { title: 'T', markdown: '\n' }, 'markdown'],
      ['tim_trang', { q: '  ' }, 'q'],
    ] as const) {
      const r = await loiSchema(name, args)
      expect(r.isError, name).toBe(true)
      expect(r.text, name).toContain(field)
      expect(r.goi, name).toHaveLength(0)
    }
    // Không `.trim()` giá trị gửi đi: khoảng trắng đầu/cuối là markdown thật
    // (thụt đầu dòng của code block), server tự quyết.
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: {} }])
    await goiTool('noi_them', { id: 'a', markdown: '  code\n' })
    expect(JSON.parse(goi[0].body!)).toEqual({ markdown: '  code\n' })
    await dong()
  })
})

describe('body tiếng Việt đi qua nguyên vẹn (lý do lớn nhất của W5)', () => {
  it('noi_them với markdown có dấu → body UTF-8 đúng byte, không ?/U+FFFD', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: {} }])
    const md = 'Đoạn này có dấu: ắ ằ ẵ ặ — và emoji 🚀'
    await goiTool('noi_them', { id: 'a', markdown: md })
    const body = goi[0].body!
    expect(JSON.parse(body)).toEqual({ markdown: md })
    expect(body).not.toContain('\uFFFD')
    expect(Buffer.byteLength(body, 'utf8')).toBe(Buffer.byteLength(JSON.stringify({ markdown: md }), 'utf8'))
    expect(goi[0].url).toBe('https://notion.test/api/agent/pages/a/append')
    expect(goi[0].method).toBe('POST')
    // Header dùng chung cho mọi method có body, nhưng ca này mang tên "đi qua
    // nguyên vẹn" nên phải tự khẳng định charset thay vì mượn ca tao_trang.
    expect(goi[0].headers['content-type']).toBe('application/json; charset=utf-8')
    await dong()
  })
  // `noi_them` là tool được mô tả là "cách an toàn duy nhất để ghi vào trang
  // của người", nhưng trước đây chỉ có ca thành công — một bản nuốt lỗi HTTP
  // sẽ sống sót. 413 là ca lỗi thật của nó (403/409 thì không bao giờ xảy ra).
  it('noi_them 413 payload_too_large → isError, payload nguyên văn kèm status', async () => {
    const { goiTool, dong } = await dungClient([{ status: 413, body: { error: 'payload_too_large' } }])
    const r = await goiTool('noi_them', { id: 'a', markdown: 'x' })
    expect(r.isError).toBe(true)
    expect(r.json).toEqual({ status: 413, error: 'payload_too_large' })
    await dong()
  })
})

describe('thay_noi_dung', () => {
  it('PUT /pages/:id/content; cờ chỉ gửi khi true', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: {} }, { status: 200, body: {} }])
    await goiTool('thay_noi_dung', { id: 'a', markdown: 'm' })
    expect(goi[0].method).toBe('PUT')
    expect(goi[0].url).toBe('https://notion.test/api/agent/pages/a/content')
    expect(JSON.parse(goi[0].body!)).toEqual({ markdown: 'm' })
    await goiTool('thay_noi_dung', { id: 'a', markdown: 'm', chapNhanMatMat: true, chapNhanGhiDe: true })
    expect(JSON.parse(goi[1].body!)).toEqual({ markdown: 'm', chapNhanMatMat: true, chapNhanGhiDe: true })
    await dong()
  })
  it('403 khong_phai_trang_wiki kèm nhan, 403 trang_nguon_chi_append, 409 lossy_overwrite kèm matMat — giữ nguyên payload', async () => {
    const { goiTool, dong } = await dungClient([
      { status: 403, body: { error: 'khong_phai_trang_wiki', nhan: ['kinh doanh'] } },
      { status: 403, body: { error: 'trang_nguon_chi_append', nhan: ['nguon'] } },
      { status: 409, body: { error: 'lossy_overwrite', matMat: ['callout'] } },
    ])
    expect((await goiTool('thay_noi_dung', { id: 'a', markdown: 'm' })).json).toEqual({ status: 403, error: 'khong_phai_trang_wiki', nhan: ['kinh doanh'] })
    expect((await goiTool('thay_noi_dung', { id: 'a', markdown: 'm' })).json).toEqual({ status: 403, error: 'trang_nguon_chi_append', nhan: ['nguon'] })
    const r = await goiTool('thay_noi_dung', { id: 'a', markdown: 'm' })
    expect(r.isError).toBe(true); expect(r.json).toEqual({ status: 409, error: 'lossy_overwrite', matMat: ['callout'] })
    await dong()
  })
})

describe('sua_meta', () => {
  it('PATCH /pages/:id chỉ với trường được truyền; null gỡ; KHÔNG có trường blog trong schema', async () => {
    const { goi, goiTool, dong, client } = await dungClient([{ status: 200, body: {} }, { status: 200, body: {} }])
    await goiTool('sua_meta', { id: 'a', title: 'Mới', nhan: ['wiki', 'x'], tomTat: 'tt' })
    expect(goi[0].method).toBe('PATCH')
    expect(JSON.parse(goi[0].body!)).toEqual({ title: 'Mới', nhan: ['wiki', 'x'], tomTat: 'tt' })
    await goiTool('sua_meta', { id: 'a', icon: null, nhan: null, chapNhanGhiDe: true })
    expect(JSON.parse(goi[1].body!)).toEqual({ icon: null, nhan: null, chapNhanGhiDe: true })
    const { tools } = await client.listTools()
    const schema = JSON.stringify(tools.find((x) => x.name === 'sua_meta')?.inputSchema)
    for (const cam of ['trangThaiBai', 'seo', 'dichPhatHanh', 'ghiChuPhatHanh']) expect(schema).not.toContain(cam)
    await dong()
  })
  // Ca trên chỉ chứng minh trường blog VẮNG trong JSON Schema gửi cho agent —
  // tức tài liệu. Ca này khoá HÀNH VI: agent cố tình gửi trường blog thì thân
  // request đi lên server phải sạch. Chặn thật nằm ở zod (object mặc định
  // `strip`), nên nếu nâng cấp SDK làm đổi sang passthrough, ca trên vẫn xanh
  // còn ca này đỏ — đó là điểm khác nhau giữa hai ca.
  it('agent gửi kèm trường blog → bị loại khỏi thân request, không rò lên server', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: {} }])
    const r = await goiTool('sua_meta', { id: 'a', title: 'Mới', trangThaiBai: 'da_dang', seo: { title: 'x' } })
    expect(r.isError).toBe(false)
    expect(JSON.parse(goi[0].body!)).toEqual({ title: 'Mới' })
    expect(goi[0].body).not.toContain('trangThaiBai')
    expect(goi[0].body).not.toContain('seo')
    await dong()
  })
  it('sua_meta không có trường nào ngoài id → tool tự trả isError (không gọi server)', async () => {
    const { goi, goiTool, dong } = await dungClient([])
    const r = await goiTool('sua_meta', { id: 'a' })
    expect(r.isError).toBe(true)
    expect(goi).toHaveLength(0)
    // tool tự chặn, KHÔNG bịa status HTTP cho request chưa từng gửi
    expect(r.json).toEqual({ error: 'invalid_body', huongDan: 'sua_meta needs at least one of title/icon/tomTat/nhan' })
    await dong()
  })
  it('403 khi PATCH nhan thêm wiki lên trang của người → payload nguyên văn', async () => {
    const { goiTool, dong } = await dungClient([{ status: 403, body: { error: 'khong_phai_trang_wiki', nhan: [] } }])
    expect((await goiTool('sua_meta', { id: 'a', nhan: ['wiki'] })).json).toEqual({ status: 403, error: 'khong_phai_trang_wiki', nhan: [] })
    await dong()
  })
})

describe('backlinks và liet_ke_nhom', () => {
  it('GET /pages/:id/backlinks; GET /categories', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: { pages: [] } }, { status: 200, body: { categories: [] } }])
    await goiTool('backlinks', { id: 'a' })
    expect(goi[0].url).toBe('https://notion.test/api/agent/pages/a/backlinks')
    await goiTool('liet_ke_nhom')
    expect(goi[1].url).toBe('https://notion.test/api/agent/categories')
    await dong()
  })
  // Khoá cả PAYLOAD chứ không chỉ cờ `isError`: mọi ca lỗi khác trong file này
  // đều `toEqual` nguyên văn, riêng ca này từng chỉ kiểm `isError === true` nên
  // `ketQua` bịa/đánh rơi trường riêng cho đường backlinks vẫn xanh.
  it('backlinks 404 → isError, payload nguyên văn kèm status', async () => {
    const { goiTool, dong } = await dungClient([{ status: 404, body: { error: 'not_found' } }])
    const r = await goiTool('backlinks', { id: 'k' })
    expect(r.isError).toBe(true)
    expect(r.json).toEqual({ status: 404, error: 'not_found' })
    await dong()
  })
  // `liet_ke_nhom` không nhận tham số nào nên rất dễ bị bỏ quên ca lỗi — mà
  // đường lỗi của nó vẫn đi qua đúng `goi`/`ketQua` như tám tool kia.
  it('liet_ke_nhom 401 → isError, payload nguyên văn kèm status', async () => {
    const { goiTool, dong } = await dungClient([{ status: 401, body: { error: 'unauthorized' } }])
    const r = await goiTool('liet_ke_nhom')
    expect(r.isError).toBe(true)
    expect(r.json).toEqual({ status: 401, error: 'unauthorized', huongDan: HUONG_DAN_401 })
    await dong()
  })
})

describe('mô tả tool nhúng luật của skill', () => {
  it('thay_noi_dung nhắc 403/409/append; sua_meta nhắc "thay toàn phần" và gate; tao_trang nhắc ?page=', async () => {
    const { client, dong } = await dungClient([])
    const { tools } = await client.listTools()
    const mo = (n: string) => tools.find((x) => x.name === n)?.description ?? ''
    expect(mo('thay_noi_dung')).toMatch(/403/); expect(mo('thay_noi_dung')).toMatch(/409/); expect(mo('thay_noi_dung')).toMatch(/noi_them/)
    expect(mo('sua_meta')).toMatch(/toàn phần/); expect(mo('sua_meta')).toMatch(/chapNhanGhiDe/)
    expect(mo('tao_trang')).toMatch(/\?page=/)
    expect(mo('liet_ke_trang')).toMatch(/luu-tru/)
    // Lọc `nhan` là lọc PHẲNG — cha không nhãn vắng mặt, agent dựng cây sẽ
    // thấy cha treo.
    expect(mo('liet_ke_trang')).toMatch(/PHẲNG/)
    expect(mo('liet_ke_trang')).toMatch(/parentId/)
    await dong()
  })
  // Ca trên khớp /403/ mà chuỗi đó đã có sẵn trong mô tả GỐC của
  // `thay_noi_dung`, nên `moTa = (s) => s` (bỏ hẳn hậu tố cảnh báo) vẫn xanh —
  // và khi đó agent mất hướng dẫn "403 forbidden = key không phải admin", quay
  // sang `noi_them`, lại 403, rồi báo người dùng chẩn đoán sai. Khoá theo TỪNG
  // tool để thêm tool thứ mười mà quên bọc `moTa` cũng đỏ.
  it('MỌI mô tả tool đều mang cảnh báo 403 forbidden = key không phải admin', async () => {
    const { client, dong } = await dungClient([])
    const { tools } = await client.listTools()
    expect(tools).toHaveLength(12)
    for (const t of tools) expect(t.description ?? '').toContain(CHUNG_403_ADMIN)
    await dong()
  })
  // `gateSuaNhan` (agentApi.ts) mở đầu bằng `if (chapNhanGhiDe) return null`,
  // nên gỡ nhãn `nguon` ĐƯỢC phép; sau đó `gateGhiDe` chỉ chặn khi
  // `laTrangNguon` còn đúng. Tức chuỗi hai bước sua_meta → thay_noi_dung ghi đè
  // được trọn trang nguồn. Đó là chủ ý (có warn phía server),
  // KHÔNG phải lỗ để vá bằng code — nhưng mô tả cũ hứa "không cờ nào mở" như
  // một bất biến của hệ thống, và mô tả tool là prompt agent đọc lúc chạy.
  it('mô tả không hứa "không cờ nào mở" như bất biến — nói rõ đường vòng gỡ nguon và điều kiện dùng', async () => {
    const { client, dong } = await dungClient([])
    const { tools } = await client.listTools()
    const mo = (n: string) => tools.find((x) => x.name === n)?.description ?? ''
    // `thay_noi_dung` phải giới hạn lời hứa vào chính nó và trỏ đường vòng có thật.
    expect(mo('thay_noi_dung')).toMatch(/sua_meta/)
    expect(mo('thay_noi_dung')).toMatch(/append-only/)
    // `sua_meta` phơi `chapNhanGhiDe` nên phải tự cảnh báo hệ quả của việc gỡ `nguon`.
    expect(mo('sua_meta')).toMatch(/append-only/)
    await dong()
  })
  // `baoRa` (agentApi.ts) VẪN trả trangThaiBai/seo/dichPhatHanh/ghiChuPhatHanh
  // ở mọi đường ĐỌC. Câu "không lộ trường blog" chỉ đúng cho GHI; đọc thành
  // "các trường đó không tồn tại" thì agent bỏ qua trạng thái phát hành khi triage.
  it('sua_meta nói rõ trường blog chỉ bị chặn GHI, vẫn ĐỌC được trong meta', async () => {
    const { client, dong } = await dungClient([])
    const { tools } = await client.listTools()
    const m = tools.find((x) => x.name === 'sua_meta')?.description ?? ''
    expect(m).toMatch(/không GHI được/)
    expect(m).toMatch(/vẫn ĐỌC được/)
    await dong()
  })
})

describe('hạn chờ HTTP (AbortSignal.timeout / TRAN_CHO_MS)', () => {
  it('TRAN_CHO_MS thấp hơn hạn mặc định 60s của client MCP, để lỗi kịp mang hình dạng JSON', () => {
    expect(TRAN_CHO_MS).toBeLessThan(60_000)
    expect(TRAN_CHO_MS).toBeGreaterThan(0)
  })
  it('mọi lượt fetch mang AbortSignal chưa huỷ', async () => {
    let signal: unknown
    const f = (async (_u: string | URL | Request, init?: RequestInit) => {
      signal = init?.signal
      return new Response('{}', { status: 200 })
    }) as typeof fetch
    const server = taoMcpServer({ baseUrl: 'https://notion.test', key: 'k', fetch: f })
    const [cl, sv] = InMemoryTransport.createLinkedPair()
    await server.connect(sv)
    const client = new Client({ name: 't', version: '0' })
    await client.connect(cl)
    await client.callTool({ name: 'liet_ke_nhom', arguments: {} })
    expect(signal).toBeInstanceOf(AbortSignal)
    expect((signal as AbortSignal).aborted).toBe(false)
    await client.close(); await server.close()
  })
  // Backend TREO (không chết hẳn): fetch chỉ kết thúc khi signal huỷ. Hạn
  // tiêm qua `tranChoMs` để test không chờ 50 s thật; đường mã đi qua đúng
  // `AbortSignal.timeout` như production.
  it('backend treo quá hạn → isError JSON khong_goi_duoc nêu TimeoutError, không phải lỗi protocol trần', async () => {
    const f = ((_u: string | URL | Request, init?: RequestInit) => new Promise<Response>((_res, rej) => {
      init?.signal?.addEventListener('abort', () => rej(init.signal?.reason))
    })) as typeof fetch
    const server = taoMcpServer({ baseUrl: 'https://notion.test', key: 'k', fetch: f, tranChoMs: 20 })
    const [cl, sv] = InMemoryTransport.createLinkedPair()
    await server.connect(sv)
    const client = new Client({ name: 't', version: '0' })
    await client.connect(cl)
    const r = await client.callTool({ name: 'doc_trang', arguments: { id: 'p1' } })
    expect(r.isError).toBe(true)
    const text = (r.content as Array<{ type: string; text?: string }>)[0]?.text ?? ''
    expect(JSON.parse(text)).toMatchObject({ error: 'khong_goi_duoc', baseUrl: 'https://notion.test' })
    expect(text).toMatch(/TimeoutError|timeout|timed out/i)
    await client.close(); await server.close()
  })
})

describe('fetch ném (mạng/DNS/cert) — vẫn phải là isError dạng JSON, không phá hợp đồng', () => {
  it('TypeError fetch failed kèm cause → { error: "khong_goi_duoc", message, cause, baseUrl }', async () => {
    const f = (async () => {
      throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND notion.test') })
    }) as unknown as typeof fetch
    const server = taoMcpServer({ baseUrl: 'https://notion.test', key: 'nk:alice:bimat0123', fetch: f })
    const [cl, sv] = InMemoryTransport.createLinkedPair()
    await server.connect(sv)
    const client = new Client({ name: 't', version: '0' })
    await client.connect(cl)
    const r = await client.callTool({ name: 'liet_ke_trang', arguments: {} })
    expect(r.isError).toBe(true)
    const text = (r.content as Array<{ type: string; text?: string }>)[0]?.text ?? ''
    expect(JSON.parse(text)).toEqual({
      error: 'khong_goi_duoc', message: 'fetch failed', cause: 'Error: getaddrinfo ENOTFOUND notion.test', baseUrl: 'https://notion.test',
    })
    // Payload lỗi KHÔNG được mang theo Bearer. Hôm nay đúng vì chỉ trả
    // message/cause/baseUrl, nhưng đó là đúng do may — một lần thêm `init`
    // hay một `String(e)` giàu thông tin hơn là đủ để rò key admin ra transcript.
    expect(text).not.toContain('bimat0123')
    await client.close(); await server.close()
  })

  // Kết nối MỞ được rồi mới đứt lúc đọc thân (proxy cắt, VPS chết giữa
  // response) — undici ném ở `res.text()`, KHÔNG ở `fetch()`. Nhánh này từng
  // nằm ngoài try nên lọt tới lớp bắt cuối của SDK và trả text THÔ, phá đúng
  // hợp đồng "text lỗi luôn là JSON" mà mô tả tool và agent-api.md cam kết.
  it('res.text() ném giữa chừng → vẫn isError dạng JSON khong_goi_duoc, không phải chuỗi lỗi thô', async () => {
    const f = (async () => ({
      ok: true,
      status: 200,
      text: async () => { throw new TypeError('terminated', { cause: new Error('aborted') }) },
    })) as unknown as typeof fetch
    const server = taoMcpServer({ baseUrl: 'https://notion.test', key: 'k', fetch: f })
    const [cl, sv] = InMemoryTransport.createLinkedPair()
    await server.connect(sv)
    const client = new Client({ name: 't', version: '0' })
    await client.connect(cl)
    const r = await client.callTool({ name: 'doc_trang', arguments: { id: 'p1' } })
    expect(r.isError).toBe(true)
    const text = (r.content as Array<{ type: string; text?: string }>)[0]?.text ?? ''
    expect(JSON.parse(text)).toEqual({
      error: 'khong_goi_duoc', message: 'terminated', cause: 'Error: aborted', baseUrl: 'https://notion.test',
    })
    await client.close(); await server.close()
  })
})

describe('doc_bang / sua_hang / xoa_hang', () => {
  it('doc_bang: GET /pages/:id/bang?tieuDe= (id và tieuDe được encode)', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: { cot: ['A'], hang: [], khoaTrung: [] } }])
    const r = await goiTool('doc_bang', { id: 'x y', tieuDe: 'Giá & phí' })
    expect(r.isError).toBe(false)
    expect(goi[0].method).toBe('GET')
    expect(goi[0].url).toBe('https://notion.test/api/agent/pages/x%20y/bang?tieuDe=Gi%C3%A1+%26+ph%C3%AD')
    await dong()
  })
  it('sua_hang: PATCH /pages/:id/bang, body bỏ ifMatch undefined', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: { khoa: 'k', rev: 'r', taoMoi: true } }, { status: 200, body: {} }])
    await goiTool('sua_hang', { id: 'p', tieuDe: 'T', khoa: 'k', o: { Giá: '5' } })
    expect(goi[0].method).toBe('PATCH')
    expect(goi[0].url).toBe('https://notion.test/api/agent/pages/p/bang')
    expect(JSON.parse(goi[0].body!)).toEqual({ tieuDe: 'T', khoa: 'k', o: { Giá: '5' } })
    await goiTool('sua_hang', { id: 'p', tieuDe: 'T', khoa: 'k', o: { Giá: '5' }, ifMatch: 'r1' })
    expect(JSON.parse(goi[1].body!)).toEqual({ tieuDe: 'T', khoa: 'k', o: { Giá: '5' }, ifMatch: 'r1' })
    await dong()
  })
  it('xoa_hang: PATCH với xoa:true, không có o', async () => {
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: { khoa: 'k', daXoa: true } }, { status: 200, body: {} }])
    await goiTool('xoa_hang', { id: 'p', tieuDe: 'T', khoa: 'k' })
    expect(goi[0].method).toBe('PATCH')
    expect(JSON.parse(goi[0].body!)).toEqual({ tieuDe: 'T', khoa: 'k', xoa: true })
    await goiTool('xoa_hang', { id: 'p', tieuDe: 'T', khoa: 'k', ifMatch: 'r1' })
    expect(JSON.parse(goi[1].body!)).toEqual({ tieuDe: 'T', khoa: 'k', xoa: true, ifMatch: 'r1' })
    await dong()
  })
  it('sua_hang: ô có \n hoặc > 2000 ký tự → lỗi schema, không gửi request', async () => {
    for (const o of [{ Giá: 'a'+String.fromCharCode(10)+'b' }, { Giá: 'x'.repeat(2001) }]) {
      const { goi, client, dong } = await dungClient([])
      const r = await client.callTool({ name: 'sua_hang', arguments: { id: 'p', tieuDe: 'T', khoa: 'k', o } })
      expect(r.isError).toBe(true)
      expect(goi).toHaveLength(0)
      await dong()
    }
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: {} }])
    expect((await goiTool('sua_hang', { id: 'p', tieuDe: 'T', khoa: 'k', o: { Giá: 'x'.repeat(2000) } })).isError).toBe(false)
    expect(goi).toHaveLength(1)
    await dong()
  })
  it('khoa có \n hoặc > 2000 ký tự → lỗi schema ở sua_hang và xoa_hang', async () => {
    for (const name of ['sua_hang', 'xoa_hang']) {
      for (const khoa of ['a'+String.fromCharCode(10)+'b', 'x'.repeat(2001)]) {
        const { goi, client, dong } = await dungClient([])
        const r = await client.callTool({ name, arguments: { id: 'p', tieuDe: 'T', khoa, ...(name === 'sua_hang' ? { o: { Giá: 'v' } } : {}) } })
        expect(r.isError, name).toBe(true)
        expect(goi, name).toHaveLength(0)
        await dong()
      }
    }
  })
  // Server answers each of these with a blind 400 invalid_body (`tieuDeBangHopLe`,
  // blank `khoa`, upsert with no cell), so they are stopped here where zod names the field.
  it('tieuDe > 200, khoa toàn khoảng trắng, o rỗng → lỗi schema gọi tên field, không gửi request', async () => {
    const ca: Array<[string, Record<string, unknown>, string]> = [
      ['doc_bang', { id: 'p', tieuDe: 'x'.repeat(201) }, 'tieuDe'],
      ['sua_hang', { id: 'p', tieuDe: 'x'.repeat(201), khoa: 'k', o: { Giá: 'v' } }, 'tieuDe'],
      ['xoa_hang', { id: 'p', tieuDe: 'x'.repeat(201), khoa: 'k' }, 'tieuDe'],
      ['sua_hang', { id: 'p', tieuDe: 'T', khoa: ' ', o: { Giá: 'v' } }, 'khoa'],
      ['sua_hang', { id: 'p', tieuDe: 'T', khoa: '', o: { Giá: 'v' } }, 'khoa'],
      ['xoa_hang', { id: 'p', tieuDe: 'T', khoa: ' \t' }, 'khoa'],
      ['sua_hang', { id: 'p', tieuDe: 'T', khoa: 'k', o: {} }, 'o'],
    ]
    for (const [name, args, field] of ca) {
      const { goi, client, dong } = await dungClient([])
      const r = await client.callTool({ name, arguments: args })
      const text = (r.content as Array<{ type: string; text?: string }>)[0]?.text ?? ''
      expect(r.isError, `${name} ${field}`).toBe(true)
      expect(text, `${name} ${field}`).toContain(field)
      expect(goi, `${name} ${field}`).toHaveLength(0)
      await dong()
    }
    const { goi, goiTool, dong } = await dungClient([{ status: 200, body: {} }])
    expect((await goiTool('doc_bang', { id: 'p', tieuDe: 'x'.repeat(200) })).isError).toBe(false)
    expect(goi).toHaveLength(1)
    await dong()
  })
  it('mô tả dạy hành vi an toàn: rev_lech, rev null, công thức, khoaTrung', async () => {
    const { client, dong } = await dungClient([])
    const { tools } = await client.listTools()
    const mt = (n: string) => tools.find((t) => t.name === n)?.description ?? ''
    for (const n of ['sua_hang', 'xoa_hang']) {
      expect(mt(n)).toContain('rev_lech')
      expect(mt(n)).toContain('doc_bang')
      expect(mt(n)).toContain('wiki')
    }
    expect(mt('sua_hang')).toContain('công thức')
    expect(mt('sua_hang')).toContain('rev: null')
    expect(mt('doc_bang')).toContain('khoaTrung')
    // hang[].o carries the key column too, and sua_hang rejects it: a verbatim round trip is a 400.
    expect(mt('doc_bang')).toContain('bỏ cột khoá')
    await dong()
  })
})
