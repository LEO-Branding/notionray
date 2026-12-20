import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import type { CauHinhLinkPatch, Db, PhamVi, PhanHoiRow, PublicLinkRow } from './db.js'
import { createKeyDb } from './keyAuth.js'
import { xoaCacheCay } from './publicTreeCache.js'

const ssoGia = async (): Promise<never> => {
  throw new Error('test này không đi qua SSO')
}

// `cheDo`/`yeuCauDanhTinh`/`dongNhan` (F1) + `thongBao` (F4) + `phamVi` (F2)
// là năm trường thêm sau — hầu hết test cũ ở file này không quan tâm chúng,
// nên để Partial rồi lấp mặc định qua `dayDu` thay vì bắt MỌI literal
// `links.push` trong file khai đủ năm. Khai ở CẤP MODULE (không phải trong
// `fakeDb`) để describe F1 phía dưới dùng lại được.
type LinkTest = Omit<PublicLinkRow, 'cheDo' | 'yeuCauDanhTinh' | 'dongNhan' | 'thongBao' | 'phamVi'> &
  Partial<Pick<PublicLinkRow, 'cheDo' | 'yeuCauDanhTinh' | 'dongNhan' | 'thongBao' | 'phamVi'>> & { owner: string }

/** Fake Db tối giản — cùng khuôn files.test.ts, chỉ implement method đường này gọi. */
function fakeDb() {
  const keys: { username: string; hash: string }[] = []
  const links: LinkTest[] = []
  const dayDu = (l: LinkTest): PublicLinkRow & { owner: string } => ({
    cheDo: 'trang', yeuCauDanhTinh: false, dongNhan: false, thongBao: true, phamVi: 'cong_khai', ...l,
  })
  const phanHoi: (PhanHoiRow & { owner: string; phamViLucNop?: PhamVi })[] = []
  // Map có mốc sửa đổi, vì `docCay` cache theo `updated_at`: một Map trần sẽ
  // luôn báo cùng một mốc, cache không bao giờ mất hiệu lực, và test seed lại
  // cây giữa chừng sẽ đọc phải bản cũ. Mốc là số đếm tăng dần — đủ để phân
  // biệt trước/sau mà không phụ thuộc đồng hồ thật (hai lần ghi trong cùng
  // mili-giây là chuyện thường trong test).
  class DocStore extends Map<string, Uint8Array> {
    readonly moc = new Map<string, number>()
    private dem = 0
    override set(name: string, data: Uint8Array) {
      this.moc.set(name, ++this.dem)
      return super.set(name, data)
    }
    override delete(name: string) {
      this.moc.delete(name)
      return super.delete(name)
    }
  }
  const docs = new DocStore()
  // Điều khiển lỗi DB theo TỪNG tên doc/docName thay vì một cờ chung: các test
  // dưới cần "lời tra mention này hỏng, mọi thứ khác vẫn khoẻ" — một cờ chung
  // sẽ làm hỏng luôn bước đọc nội dung và test không còn phân biệt được
  // "mất phần trang trí" với "mất cả bài".
  const nemKhi = { fetch: new Set<string>(), readByDoc: new Set<string>() }
  // F2: danh sách email được mời theo docName, và hàng nguoi_dung tối giản
  // (chỉ đủ trường quyetDinhNguoiXem/route cần) — cùng khuôn `docs`/`links`.
  const moi = new Map<string, string[]>()
  const nguoiDung = new Map<string, { id: string; email: string; role: 'admin' | 'user' }>()
  const db = {
    async hasApiKey(u: string, h: string) {
      return keys.some((k) => k.username === u && k.hash === h)
    },
    async insertApiKey(u: string, _id: string, h: string) {
      keys.push({ username: u, hash: h })
    },
    // Chỉ có dòng nguoi_dung do `keyCua` tạo; key không có dòng vẫn phải chịu trần user thường.
    async docNguoiDung(id: string) {
      const n = nguoiDung.get(id)
      return n === undefined ? null : { ...n, taoLuc: new Date(0), dangNhapCuoi: new Date(0) }
    },
    async duocMoi(docName: string, email: string) { return (moi.get(docName) ?? []).includes(email) },
    async docDanhSachMoi(docName: string) { return moi.get(docName) ?? [] },
    async datDanhSachMoi(docName: string, emails: string[]) { moi.set(docName, [...emails]) },
    async daNop(docName: string, nguoiDungId: string) {
      return phanHoi.some((p) => p.docName === docName && p.nguoiDungId === nguoiDungId && p.phamViLucNop === 'dich_danh')
    },
    async demLinkCongKhai(owner: string) {
      return links.filter((l) => l.owner === owner).length
    },
    async fetchDocument(name: string) {
      if (nemKhi.fetch.has(name)) throw new Error(`giả lập DB hỏng khi đọc ${name}`)
      return docs.get(name) ?? null
    },
    async fetchDocumentUpdatedAt(name: string) {
      if (nemKhi.fetch.has(name)) throw new Error(`giả lập DB hỏng khi đọc mốc ${name}`)
      const moc = docs.moc.get(name)
      return moc === undefined ? null : new Date(moc)
    },
    async insertPublicLink(slug: string, docName: string, owner: string, title: string, icon: string | null, cheDo: 'trang' | 'form' = 'trang', phamVi: PhamVi = 'cong_khai') {
      if (links.some((l) => l.slug === slug || l.docName === docName)) return false
      links.push({ slug, docName, owner, title, icon, createdAt: '2026-08-03T00:00:00.000Z', cheDo, phamVi })
      return true
    },
    async readPublicLinkBySlug(slug: string) {
      const l = links.find((x) => x.slug === slug)
      return l === undefined ? null : dayDu(l)
    },
    async listDocNameLinkRieng(owner: string) {
      return links.filter((l) => l.owner === owner && dayDu(l).phamVi === 'dich_danh').map((l) => l.docName)
    },
    async readPublicLinkByDoc(docName: string) {
      if (nemKhi.readByDoc.has(docName)) throw new Error(`giả lập DB hỏng khi tra ${docName}`)
      const l = links.find((x) => x.docName === docName)
      return l === undefined ? null : dayDu(l)
    },
    async listPublicLinks(owner: string) {
      return links.filter((l) => l.owner === owner).map(dayDu)
    },
    /** Mỗi lời gọi PATCH xuống db — test khoá route gộp meta + cấu hình vào MỘT lời gọi. */
    patchDaNhan: [] as CauHinhLinkPatch[],
    async updatePublicLinkCauHinh(slug: string, owner: string, patch: CauHinhLinkPatch) {
      this.patchDaNhan.push(patch)
      const l = links.find((x) => x.slug === slug && x.owner === owner)
      if (l === undefined) return false
      if (patch.meta !== undefined) { l.title = patch.meta.title; l.icon = patch.meta.icon }
      if (patch.cheDo !== undefined) l.cheDo = patch.cheDo
      if (patch.yeuCauDanhTinh !== undefined) l.yeuCauDanhTinh = patch.yeuCauDanhTinh
      if (patch.dongNhan !== undefined) l.dongNhan = patch.dongNhan
      if (patch.thongBao !== undefined) l.thongBao = patch.thongBao
      if (patch.phamVi !== undefined) l.phamVi = patch.phamVi
      return true
    },
    async deletePublicLink(slug: string, owner: string) {
      const i = links.findIndex((x) => x.slug === slug && x.owner === owner)
      if (i < 0) return false
      moi.delete(links[i].docName)
      links.splice(i, 1)
      return true
    },
    // Route phản hồi (nộp/đọc/xoá) test ở formPhanHoi.test.ts — file này chỉ cần
    // `phanHoi` cho `daNop`/`demPhanHoi` của route link; fake `listPhanHoi` 3
    // tham số sẽ là mã chết nên không khai ở đây.
    async demPhanHoi(docName: string) {
      return phanHoi.filter((p) => p.docName === docName).length
    },
  }
  return { links, phanHoi, docs, nemKhi, moi, nguoiDung, patchDaNhan: db.patchDaNhan, db: db as unknown as Db }
}

/** Seed workspace doc của owner — nguồn sự thật về cây trang ở server. */
function seedWorkspace(
  store: ReturnType<typeof fakeDb>,
  owner: string,
  pages: {
    id: string
    title?: string
    icon?: string
    parentId?: string
    deletedAt?: string
    layout?: 'doc'
    accent?: string
    cauHinhCot?: string
  }[],
) {
  const doc = new Y.Doc()
  const map = doc.getMap('pages')
  for (const p of pages) {
    const entry = new Y.Map<unknown>()
    entry.set('title', p.title ?? `Trang ${p.id}`)
    entry.set('order', 0)
    entry.set('createdAt', '2026-08-08T00:00:00.000Z')
    if (p.icon !== undefined) entry.set('icon', p.icon)
    if (p.parentId !== undefined) entry.set('parentId', p.parentId)
    if (p.deletedAt !== undefined) entry.set('deletedAt', p.deletedAt)
    if (p.layout !== undefined) entry.set('layout', p.layout)
    if (p.accent !== undefined) entry.set('accent', p.accent)
    if (p.cauHinhCot !== undefined) entry.set('cauHinhCot', p.cauHinhCot)
    map.set(p.id, entry)
  }
  store.docs.set(`${owner}/workspace`, Y.encodeStateAsUpdate(doc))
}

/** Seed nội dung một trang, kèm các mention @trang nếu có. */
function seedNoiDung(
  store: ReturnType<typeof fakeDb>,
  docName: string,
  text: string,
  mention: string[] = [],
) {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('document-store')
  const p = new Y.XmlElement('paragraph')
  p.insert(0, [new Y.XmlText(text)])
  for (const id of mention) {
    const link = new Y.XmlElement('pageLink')
    link.setAttribute('pageId', id)
    p.insert(p.length, [link])
  }
  fragment.insert(0, [p])
  store.docs.set(docName, Y.encodeStateAsUpdate(doc))
}

let dir: string
let store: ReturnType<typeof fakeDb>
let key: string

/** `overrides` cho phép ca trần siết `TRAN_LINK_CONG_KHAI_MOI_USER` riêng mà
 *  không ảnh hưởng các ca khác — mặc định rộng rãi (100) để không vô tình
 *  chạm trần ở những test đã có từ trước (vd "đụng slug" tạo 2 link). */
function taoApp(overrides: Record<string, string> = {}) {
  const config = loadConfig({
    BASE_URL: 'https://notes.example.com',
    SSO_JWKS_URL: 'https://id.example.com/api/auth/jwks',
    SSO_ISSUER: 'https://id.example.com',
    SSO_AUDIENCE: 'https://id.example.com',
    DATA_DIR: dir,
    DATABASE_URL: 'postgres://unused',
    PUBLIC_SHELL_PATH: './public.html',
    TRAN_TEP_MB_MOI_USER: '200',
    TRAN_TRANG_MOI_USER: '500',
    TRAN_LINK_CONG_KHAI_MOI_USER: '100',
    ...overrides,
  })
  return buildApp({ db: store.db, config, xacMinhDangNhap: ssoGia, telegram: null })
}

const auth = () => ({ Authorization: `Bearer ${key}` })

/** Key của một user KHÁC chủ, có hàng nguoi_dung (email) — người được mời hoặc kẻ lạ. `email: null` = key namespace cũ. */
async function keyCua(id: string, email: string | null) {
  if (email !== null) store.nguoiDung.set(id, { id, email, role: 'user' })
  return (await createKeyDb(store.db, id, 'test', new Date())).key
}
const linkRieng = (over: Partial<LinkTest> = {}) => store.links.push({
  slug: 'rieng', docName: 'leo/page:p1', owner: 'leo', title: 'Riêng', icon: '🔒',
  createdAt: '2026-09-15T00:00:00.000Z', phamVi: 'dich_danh', ...over,
})

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nt-public-'))
  store = fakeDb()
  // Cache cây sống ở cấp MODULE nên nó đi xuyên qua ranh giới test: không dọn
  // thì ca sau nhận cây của ca trước (cùng docName 'leo/workspace'), và test
  // đỏ/xanh phụ thuộc thứ tự chạy.
  xoaCacheCay()
  key = (await createKeyDb(store.db, 'leo', 'test', new Date())).key
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('route quản lý public link', () => {
  it('POST không kèm Bearer → 401', async () => {
    const app = taoApp()
    const res = await app.request('/api/public', { method: 'POST', body: '{}' })
    expect(res.status).toBe(401)
  })

  it('POST sinh slug từ title và trả url', async () => {
    const app = taoApp()
    const res = await app.request('/api/public', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: 'p1', title: 'Ghi chú họp', icon: '📝' }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ slug: 'ghi-chu-hop', url: '/p/ghi-chu-hop', cheDo: 'trang', phamVi: 'cong_khai' })
    // doc_name do SERVER ghép từ username của token — client không gửi lên
    expect(store.links[0].docName).toBe('leo/page:p1')
  })

  it('POST với cheDo: "form" ngay lần đầu → trả cheDo: "form"', async () => {
    const app = taoApp()
    const res = await app.request('/api/public', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: 'p1', title: 'Form khảo sát', cheDo: 'form' }),
    })
    expect(await res.json()).toMatchObject({ cheDo: 'form' })
    expect(store.links[0].cheDo).toBe('form')
  })

  it('POST lần hai cùng trang trả về ĐÚNG link cũ, không đẻ link thứ hai; gửi cheDo khác ở lần hai KHÔNG âm thầm đổi link đang sống', async () => {
    const app = taoApp()
    const h = { ...auth(), 'Content-Type': 'application/json' }
    await app.request('/api/public', { method: 'POST', headers: h, body: JSON.stringify({ pageId: 'p1', title: 'Ghi chú họp' }) })
    const res = await app.request('/api/public', {
      method: 'POST', headers: h,
      body: JSON.stringify({ pageId: 'p1', title: 'Ghi chú họp', cheDo: 'form' }),
    })
    expect(await res.json()).toEqual({ slug: 'ghi-chu-hop', url: '/p/ghi-chu-hop', cheDo: 'trang', phamVi: 'cong_khai' })
    expect(store.links).toHaveLength(1)
    expect(store.links[0].cheDo).toBe('trang')
  })

  it('đụng slug → thêm hậu tố, không ghi đè link của trang khác', async () => {
    const app = taoApp()
    const h = { ...auth(), 'Content-Type': 'application/json' }
    await app.request('/api/public', {
      method: 'POST', headers: h,
      body: JSON.stringify({ pageId: 'p1', title: 'Ghi chú' }),
    })
    const res = await app.request('/api/public', {
      method: 'POST', headers: h,
      body: JSON.stringify({ pageId: 'p2', title: 'Ghi chú' }),
    })
    const { slug } = (await res.json()) as { slug: string }
    expect(slug).toMatch(/^ghi-chu-[0-9a-f]{4}$/)
    expect(store.links).toHaveLength(2)
  })

  it('GET /api/public liệt kê link của chủ, kèm pageId đã tách sẵn', async () => {
    const app = taoApp()
    await app.request('/api/public', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: 'p1', title: 'Ghi chú', icon: '📝' }),
    })
    const res = await app.request('/api/public', { headers: auth() })
    expect(await res.json()).toEqual({
      links: [
        {
          pageId: 'p1',
          slug: 'ghi-chu',
          title: 'Ghi chú',
          icon: '📝',
          createdAt: '2026-08-03T00:00:00.000Z',
          cheDo: 'trang',
          yeuCauDanhTinh: false,
          dongNhan: false,
          phamVi: 'cong_khai',
        },
      ],
    })
  })

  it('PATCH cập nhật title/icon nhưng KHÔNG đổi slug', async () => {
    const app = taoApp()
    const h = { ...auth(), 'Content-Type': 'application/json' }
    await app.request('/api/public', {
      method: 'POST', headers: h,
      body: JSON.stringify({ pageId: 'p1', title: 'Ghi chú' }),
    })
    const res = await app.request('/api/public/link/ghi-chu', {
      method: 'PATCH', headers: h,
      body: JSON.stringify({ title: 'Tên hoàn toàn khác', icon: '🎯' }),
    })
    expect(res.status).toBe(200)
    expect(store.links[0]).toMatchObject({ slug: 'ghi-chu', title: 'Tên hoàn toàn khác', icon: '🎯' })
  })

  it('DELETE thu hồi link', async () => {
    const app = taoApp()
    const h = { ...auth(), 'Content-Type': 'application/json' }
    await app.request('/api/public', {
      method: 'POST', headers: h,
      body: JSON.stringify({ pageId: 'p1', title: 'Ghi chú' }),
    })
    const res = await app.request('/api/public/link/ghi-chu', { method: 'DELETE', headers: auth() })
    expect(res.status).toBe(200)
    expect(store.links).toHaveLength(0)
  })

  // 404 chứ KHÔNG 403: 403 là lời xác nhận "slug này có tồn tại".
  it('PATCH/DELETE lên link của người khác → 404 và không đổi gì', async () => {
    const app = taoApp()
    store.links.push({
      slug: 'cua-nguoi-khac', docName: 'mai/page:p9', owner: 'mai',
      title: 'Riêng tư', icon: null, createdAt: '2026-08-03T00:00:00.000Z',
    })
    const del = await app.request('/api/public/link/cua-nguoi-khac', { method: 'DELETE', headers: auth() })
    expect(del.status).toBe(404)
    const patch = await app.request('/api/public/link/cua-nguoi-khac', {
      method: 'PATCH',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Bị chiếm' }),
    })
    expect(patch.status).toBe(404)
    expect(store.links[0]).toMatchObject({ title: 'Riêng tư' })
  })

  it('cắt title 200 và icon 16 ký tự', async () => {
    const app = taoApp()
    await app.request('/api/public', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: 'p1', title: 'x'.repeat(500), icon: 'y'.repeat(50) }),
    })
    expect(store.links[0].title).toHaveLength(200)
    expect(store.links[0].icon).toHaveLength(16)
  })

  it('pageId không hợp lệ → 400', async () => {
    const app = taoApp()
    const res = await app.request('/api/public', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: 'có/dấu gạch chéo', title: 'X' }),
    })
    expect(res.status).toBe(400)
  })

  it('link thứ (trần+1) → 409, link đã có vẫn trả slug cũ (idempotent trước trần)', async () => {
    const app = taoApp({ TRAN_LINK_CONG_KHAI_MOI_USER: '1' })
    const h = { ...auth(), 'Content-Type': 'application/json' }
    const res1 = await app.request('/api/public', {
      method: 'POST', headers: h,
      body: JSON.stringify({ pageId: 'p1', title: 'Một' }),
    })
    expect(res1.status).toBe(200)

    const res2 = await app.request('/api/public', {
      method: 'POST', headers: h,
      body: JSON.stringify({ pageId: 'p2', title: 'Hai' }),
    })
    expect(res2.status).toBe(409)
    const loi = (await res2.json()) as { message: string; error: string; loai: string; tran: number }
    expect(loi.message).toContain('1 public links')
    expect(loi).toMatchObject({ error: 'quota-exceeded', loai: 'link', tran: 1 })
    expect(store.links).toHaveLength(1)

    // Link ĐÃ CÓ (p1) vẫn idempotent dù đã đủ trần: nhánh "đã có" trả về TRƯỚC
    // khi kiểm trần — không được biến một thao tác vô hại (mở lại trang đã
    // công khai) thành lỗi vì trần.
    const res3 = await app.request('/api/public', {
      method: 'POST', headers: h,
      body: JSON.stringify({ pageId: 'p1', title: 'Một' }),
    })
    expect(res3.status).toBe(200)
    expect(await res3.json()).toEqual({ slug: 'mot', url: '/p/mot', cheDo: 'trang', phamVi: 'cong_khai' })
  })
})

describe('GET /api/public/doc/:slug', () => {
  it('không cần Bearer, trả title + nội dung base64', async () => {
    const app = taoApp()
    store.docs.set('leo/page:p1', new Uint8Array(Y.encodeStateAsUpdate(new Y.Doc())))
    store.links.push({
      slug: 'ghi-chu', docName: 'leo/page:p1', owner: 'leo',
      title: 'Ghi chú', icon: '📝', createdAt: '2026-08-03T00:00:00.000Z',
    })
    const res = await app.request('/api/public/doc/ghi-chu')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = (await res.json()) as { title: string; icon: string | null; dataBase64: string }
    expect(body.title).toBe('Ghi chú')
    expect(body.icon).toBe('📝')
    expect(typeof body.dataBase64).toBe('string')
  })

  it('slug không tồn tại → 404', async () => {
    const app = taoApp()
    expect((await app.request('/api/public/doc/khong-co')).status).toBe(404)
  })

  // Chiều ngược của "thu hồi phải hiệu lực tức thì": một trang vừa được kéo
  // VÀO cây hoặc khôi phục khỏi thùng rác không được kẹt 404 trong cache của
  // trình duyệt người xem — nhánh 404 phải mang cùng cặp header no-store với
  // nhánh 200.
  it('404 cũng mang Cache-Control: no-store + X-Content-Type-Options: nosniff', async () => {
    const app = taoApp()
    const res = await app.request('/api/public/doc/khong-co')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
  })

  it('link còn nhưng document đã biến mất → 404, không 500', async () => {
    const app = taoApp()
    store.links.push({
      slug: 'mo-coi', docName: 'leo/page:p9', owner: 'leo',
      title: 'X', icon: null, createdAt: '2026-08-03T00:00:00.000Z',
    })
    expect((await app.request('/api/public/doc/mo-coi')).status).toBe(404)
  })

  // TEST THEN CHỐT CỦA CẢ THIẾT KẾ. Y.Doc mang theo lịch sử xoá; trả bytes thô
  // ra internet là trả luôn thứ đã gõ rồi xoá. Phải chứng minh, không được suy đoán.
  it('KHÔNG rò rỉ nội dung đã xoá', async () => {
    const app = taoApp()
    const doc = new Y.Doc()
    // Seed đúng hình dạng dữ liệu thật: app lưu nội dung trong
    // getXmlFragment('document-store'), KHÔNG phải Y.Text trần — xoá một block
    // là xoá NGUYÊN một Y.XmlElement khỏi fragment, không phải xoá ký tự lẻ.
    const fragment = doc.getXmlFragment('document-store')
    const congKhai = new Y.XmlElement('paragraph')
    congKhai.insert(0, [new Y.XmlText('CÔNG KHAI')])
    const biMat = new Y.XmlElement('paragraph')
    biMat.insert(0, [new Y.XmlText('TUYETMATKHONGDUOCLO')])
    fragment.insert(0, [congKhai, biMat])
    fragment.delete(1, 1)
    store.docs.set('leo/page:p1', Y.encodeStateAsUpdate(doc))
    store.links.push({
      slug: 'ghi-chu', docName: 'leo/page:p1', owner: 'leo',
      title: 'Ghi chú', icon: null, createdAt: '2026-08-03T00:00:00.000Z',
    })

    const res = await app.request('/api/public/doc/ghi-chu')
    const { dataBase64 } = (await res.json()) as { dataBase64: string }
    const bytes = Buffer.from(dataBase64, 'base64')
    expect(bytes.includes(Buffer.from('TUYETMATKHONGDUOCLO', 'utf8'))).toBe(false)
    // Kiểm chứng ngược: nội dung còn sống vẫn phải có mặt, nếu không thì test
    // trên xanh một cách rỗng ruột (vd server trả bytes rỗng).
    expect(bytes.includes(Buffer.from('CÔNG KHAI', 'utf8'))).toBe(true)
  })

  it('trả layout/accent của TRANG GỐC cho mọi trang trong cây', async () => {
    // Kiểu trình bày đặt ở gốc link và áp cho cả cây — người xem bấm qua lại
    // giữa cha và con không được thấy hai bộ mặt khác nhau.
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'p1', title: 'Sổ tay', layout: 'doc', accent: '#112233' },
      { id: 'p2', title: 'Chương 1', parentId: 'p1' },
    ])
    seedNoiDung(store, 'leo/page:p1', 'nội dung gốc')
    seedNoiDung(store, 'leo/page:p2', 'nội dung con')
    await app.request('/api/public', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: 'p1', title: 'Sổ tay' }),
    })
    xoaCacheCay()

    const goc = (await (await app.request('/api/public/doc/so-tay')).json()) as {
      layout: string
      accent: string | null
    }
    expect(goc.layout).toBe('doc')
    expect(goc.accent).toBe('#112233')

    const con = (await (await app.request('/api/public/doc/so-tay/p2')).json()) as {
      layout: string
      accent: string | null
    }
    expect(con.layout).toBe('doc')
    expect(con.accent).toBe('#112233')
  })

  // HỒI QUY. Khác hẳn `layout`/`accent` ở test ngay
  // trên (lấy từ node GỐC, áp chung cho cả cây): `cauHinhCot` phải lấy từ node
  // của TRANG ĐANG XEM, vì mỗi trang có bảng và luật tô màu riêng — áp luật
  // của gốc cho trang con là tô nhầm màu lên bảng của người khác.
  // Nếu thiếu ca này, không test server nào phân biệt được hai đường đọc: đổi
  // `node?.cauHinhCot` ở `publicLinks.ts` thành `cay.get(rootPageId)?.cauHinhCot`
  // (đúng biến `layout`/`accent` phía trên đang dùng) vẫn để mọi test khác xanh
  // nguyên. Ca này PHẢI ĐỎ nếu ai đó "gộp" nhầm hai đường đọc lại với nhau.
  it('trả cauHinhCot của TRANG ĐANG XEM, không phải của trang gốc', async () => {
    const app = taoApp()
    const cauHinhGoc = JSON.stringify({
      luat: [{ cot: 'Hạn', phep: 'truocHomNay', giaTri: '', giaTri2: '', mau: '#d92d20', to: 'nen' }],
      luaChon: [],
    })
    const cauHinhCon = JSON.stringify({
      luat: [{ cot: 'Trạng thái', phep: 'khongRong', giaTri: '', giaTri2: '', mau: '#12b76a', to: 'nen' }],
      luaChon: [],
    })
    seedWorkspace(store, 'leo', [
      { id: 'p1', title: 'Sổ tay', cauHinhCot: cauHinhGoc },
      { id: 'p2', title: 'Chương 1', parentId: 'p1', cauHinhCot: cauHinhCon },
    ])
    seedNoiDung(store, 'leo/page:p1', 'nội dung gốc')
    seedNoiDung(store, 'leo/page:p2', 'nội dung con')
    await app.request('/api/public', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: 'p1', title: 'Sổ tay' }),
    })
    xoaCacheCay()

    const goc = (await (await app.request('/api/public/doc/so-tay')).json()) as { cauHinhCot: string | null }
    expect(goc.cauHinhCot).toBe(cauHinhGoc)

    const con = (await (await app.request('/api/public/doc/so-tay/p2')).json()) as { cauHinhCot: string | null }
    expect(con.cauHinhCot).toBe(cauHinhCon)
  })

  it('workspace doc chưa đồng bộ (cây rỗng) → note, không ném', async () => {
    // Ca thật: chủ trang bật chia sẻ rồi mở link ngay ở máy khác. Hàng
    // public_links đã có, workspace doc chưa lên tới server.
    const app = taoApp()
    seedNoiDung(store, 'leo/page:p1', 'nội dung gốc')
    await app.request('/api/public', {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId: 'p1', title: 'Sổ tay' }),
    })
    xoaCacheCay()

    const res = await app.request('/api/public/doc/so-tay')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { layout: string; accent: string | null }
    expect(body.layout).toBe('note')
    expect(body.accent).toBeNull()
  })
})

describe('GET /api/public/doc/:slug/:pageId — quyền suy từ cây', () => {
  function seedCay() {
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'goc', title: 'Sổ tay', icon: '📗' },
      { id: 'con', title: 'Chương 1', parentId: 'goc' },
      { id: 'chau', title: 'Mục 1.1', parentId: 'con' },
      { id: 'ngoai', title: 'Riêng tư' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'NOI DUNG GOC')
    seedNoiDung(store, 'leo/page:con', 'NOI DUNG CON')
    seedNoiDung(store, 'leo/page:chau', 'NOI DUNG CHAU')
    seedNoiDung(store, 'leo/page:ngoai', 'NOI DUNG NGOAI')
    store.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', owner: 'leo',
      title: 'Sổ tay', icon: '📗', createdAt: '2026-08-08T00:00:00.000Z',
    })
    return app
  }

  it('con trực tiếp đọc được qua slug của cha', async () => {
    const app = seedCay()
    const res = await app.request('/api/public/doc/so-tay/con')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { title: string; pageId: string; rootTitle: string }
    expect(body.title).toBe('Chương 1')
    expect(body.pageId).toBe('con')
    expect(body.rootTitle).toBe('Sổ tay')
  })

  it('cháu đọc được (không chỉ con trực tiếp)', async () => {
    expect((await seedCay().request('/api/public/doc/so-tay/chau')).status).toBe(200)
  })

  it('trang NGOÀI cây → 404, không 403 (403 xác nhận nó tồn tại)', async () => {
    const res = await seedCay().request('/api/public/doc/so-tay/ngoai')
    expect(res.status).toBe(404)
  })

  it('pageId bịa → 404', async () => {
    expect((await seedCay().request('/api/public/doc/so-tay/khong-co')).status).toBe(404)
  })

  it('slug không tồn tại → 404 dù pageId hợp lệ', async () => {
    expect((await seedCay().request('/api/public/doc/bia-ra/con')).status).toBe(404)
  })

  it('trang ngoài cây → 404 cũng mang Cache-Control: no-store + nosniff', async () => {
    const res = await seedCay().request('/api/public/doc/so-tay/ngoai')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
  })

  it('trang bị xoá mềm → 404 (thùng rác không rò ra internet)', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'goc' },
      { id: 'con', parentId: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'GOC')
    seedNoiDung(store, 'leo/page:con', 'CON')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    expect((await app.request('/api/public/doc/s/con')).status).toBe(404)
  })

  it('không leo ngang sang trang của chủ sở hữu khác', async () => {
    const app = seedCay()
    seedWorkspace(store, 'mai', [{ id: 'rieng', title: 'Của Mai' }])
    seedNoiDung(store, 'mai/page:rieng', 'CUA MAI')
    expect((await app.request('/api/public/doc/so-tay/rieng')).status).toBe(404)
  })

  it('giữ no-store và không rò nội dung đã xoá trên route con', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'goc' }, { id: 'con', parentId: 'goc' }])
    seedNoiDung(store, 'leo/page:goc', 'GOC')
    const doc = new Y.Doc()
    const fragment = doc.getXmlFragment('document-store')
    const song = new Y.XmlElement('paragraph')
    song.insert(0, [new Y.XmlText('CON SONG')])
    const chet = new Y.XmlElement('paragraph')
    chet.insert(0, [new Y.XmlText('BIMATCUATRANGCON')])
    fragment.insert(0, [song, chet])
    fragment.delete(1, 1)
    store.docs.set('leo/page:con', Y.encodeStateAsUpdate(doc))
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/api/public/doc/s/con')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const { dataBase64 } = (await res.json()) as { dataBase64: string }
    const bytes = Buffer.from(dataBase64, 'base64')
    expect(bytes.includes(Buffer.from('BIMATCUATRANGCON', 'utf8'))).toBe(false)
    expect(bytes.includes(Buffer.from('CON SONG', 'utf8'))).toBe(true)
  })
})

describe('links và children trong response công khai', () => {
  it('children liệt kê con trực tiếp còn sống', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'goc' },
      { id: 'c1', title: 'Một', parentId: 'goc' },
      { id: 'c2', title: 'Hai', parentId: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'GOC')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const body = (await (await app.request('/api/public/doc/s')).json()) as {
      children: { id: string; title: string }[]
    }
    expect(body.children).toEqual([{ id: 'c1', title: 'Một', icon: null }])
  })

  it('mention trong cây → href sang trang con', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'goc' }, { id: 'con', title: 'Chương 1', parentId: 'goc' }])
    seedNoiDung(store, 'leo/page:goc', 'Xem ', ['con'])
    store.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const body = (await (await app.request('/api/public/doc/so-tay')).json()) as {
      links: Record<string, { title: string; href: string | null }>
    }
    expect(body.links.con).toEqual({ title: 'Chương 1', icon: null, href: '/p/so-tay/con' })
  })

  it('mention tới trang có link công khai RIÊNG → href sang slug riêng', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'goc' }, { id: 'kia', title: 'Trang kia' }])
    seedNoiDung(store, 'leo/page:goc', 'Xem ', ['kia'])
    store.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    store.links.push({
      slug: 'trang-kia', docName: 'leo/page:kia', owner: 'leo',
      title: 'Trang kia', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const body = (await (await app.request('/api/public/doc/so-tay')).json()) as {
      links: Record<string, { href: string | null }>
    }
    expect(body.links.kia.href).toBe('/p/trang-kia')
  })

  // F2: link riêng của trang được nhắc KHÔNG được lộ slug ra khách vãng lai —
  // họ không mở được nó (403/401), và slug là thứ duy nhất vỏ HTML còn giữ
  // kín cho một link dich_danh. Tên/icon vẫn hiện như link công khai (không
  // đổi hành vi "chưa chia sẻ" thành "chia sẻ riêng" — client không phân biệt).
  it('mention tới trang có link RIÊNG (dich_danh) → có tên, href null (không lộ slug)', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'goc' }, { id: 'kia', title: 'Trang riêng' }])
    seedNoiDung(store, 'leo/page:goc', 'Xem ', ['kia'])
    store.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    store.links.push({
      slug: 'trang-kia', docName: 'leo/page:kia', owner: 'leo',
      title: 'Trang riêng', icon: null, createdAt: '2026-08-08T00:00:00.000Z', phamVi: 'dich_danh',
    })
    const body = (await (await app.request('/api/public/doc/so-tay')).json()) as {
      links: Record<string, { title: string; href: string | null }>
    }
    expect(body.links.kia).toEqual({ title: 'Trang riêng', icon: null, href: null })
  })

  it('mention tới trang chưa chia sẻ → có tên, href null', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'goc' }, { id: 'rieng', title: 'Sổ tay riêng', icon: '📓' }])
    seedNoiDung(store, 'leo/page:goc', 'Xem ', ['rieng'])
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const body = (await (await app.request('/api/public/doc/s')).json()) as {
      links: Record<string, { title: string; icon: string | null; href: string | null }>
    }
    expect(body.links.rieng).toEqual({ title: 'Sổ tay riêng', icon: '📓', href: null })
  })

  // TEST BẢO MẬT THEN CHỐT: links chỉ được chứa pageId THẬT SỰ có trong nội
  // dung. Nếu nó trả cả workspace, mọi tiêu đề trang riêng tư ra internet.
  it('KHÔNG liệt kê trang không được nhắc trong nội dung', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'goc' },
      { id: 'khong-nhac', title: 'TUYETMATKHONGDUOCLO' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'không nhắc ai cả')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const raw = await (await app.request('/api/public/doc/s')).text()
    expect(raw).not.toContain('TUYETMATKHONGDUOCLO')
  })

  it('mention tới trang trong thùng rác → không có trong links', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'goc' },
      { id: 'rac', title: 'Đã xoá', deletedAt: '2026-08-08T00:00:00.000Z' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'Xem ', ['rac'])
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const body = (await (await app.request('/api/public/doc/s')).json()) as {
      links: Record<string, unknown>
    }
    expect(body.links.rac).toBeUndefined()
  })

  it('workspace doc chưa tồn tại → route gốc vẫn chạy, links/children rỗng', async () => {
    const app = taoApp()
    seedNoiDung(store, 'leo/page:goc', 'GOC')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/api/public/doc/s')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { children: unknown[]; links: Record<string, unknown> }
    expect(body.children).toEqual([])
    expect(body.links).toEqual({})
  })

  // HỒI QUY: gốc bị xoá mềm (vd thu hồi link lỗi mạng sau khi cây đã xoá —
  // App.tsx gọi thu hồi KHÔNG await trước khi xoá cây) nhưng hàng public_links
  // vẫn còn sống.
  //
  // Hành vi "vẫn 200, chỉ children/links rỗng" sẽ mâu thuẫn với chính docblock
  // của `trongCayCongKhai` ("trang trong thùng rác không được rò ra
  // internet") và với bảng bảo mật của tính năng: nội dung trang gốc — thứ
  // nặng ký nhất — vẫn đi ra đủ. Nên gốc đã vào thùng rác thì link chết, 404
  // như mọi ca từ chối khác.
  it('gốc bị xoá mềm nhưng link còn sống → 404, KHÔNG trả nội dung trang trong thùng rác', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' }])
    seedNoiDung(store, 'leo/page:goc', 'NOIDUNGTRONGTHUNGRAC')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/api/public/doc/s')
    expect(res.status).toBe(404)
    // Nội dung nằm trong dataBase64 nên không so chuỗi thô được — khẳng định
    // thẳng rằng thân response KHÔNG mang trường đó.
    expect(await res.json()).toEqual({ error: 'not-found' })
  })

  it('gốc bị xoá mềm nhưng link còn sống → không rò tiêu đề con', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
      { id: 'con', title: 'MATKHAUNGANHANGCUACON', parentId: 'goc' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'GOC')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/api/public/doc/s')
    expect(res.status).toBe(404)
    expect(await res.text()).not.toContain('MATKHAUNGANHANGCUACON')
  })

  // HỒI QUY: cùng ca gốc-xoá-mềm-nhưng-link-còn-sống ở trên,
  // nhưng lần này gốc còn `@`-nhắc một trang khác trong CHÍNH nội dung của nó.
  it('gốc bị xoá mềm nhưng link còn sống → không rò tiêu đề trang được nhắc', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'goc', deletedAt: '2026-08-08T00:00:00.000Z' },
      { id: 'duoc-nhac', title: 'BIMATCUATRANGDUOCNHAC' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'Xem ', ['duoc-nhac'])
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/api/public/doc/s')
    expect(res.status).toBe(404)
    expect(await res.text()).not.toContain('BIMATCUATRANGDUOCNHAC')
  })

  // Cạnh còn lại của cùng một fix: "gốc đã xoá mềm" phải phân biệt được với
  // "không tra được cây". Workspace doc chưa đồng bộ lên server ⇒ cây RỖNG ⇒
  // `cay.get(rootPageId)` là undefined, KHÔNG phải deleted. Siết nhầm chỗ này
  // là giết tính năng: chủ trang vừa bấm chia sẻ đã thấy link của mình 404.
  it('workspace doc chưa đồng bộ → trang gốc VẪN đọc được (không nhầm với xoá mềm)', async () => {
    const app = taoApp()
    seedNoiDung(store, 'leo/page:goc', 'NOI DUNG GOC')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'G', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/api/public/doc/s')
    expect(res.status).toBe(200)
    expect((await res.json()) as { title: string }).toMatchObject({ title: 'G' })
  })
})

describe('route đọc công khai — chứa lỗi và suy biến từng phần', () => {
  /** Cây chuẩn cho nhóm này: gốc → con → cháu, kèm hàng public_links của gốc. */
  function seedCayChuan() {
    seedWorkspace(store, 'leo', [
      { id: 'goc', title: 'Goc' },
      { id: 'con', title: 'Con', parentId: 'goc' },
      { id: 'chau', title: 'Chau', parentId: 'con' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'NOI DUNG GOC')
    seedNoiDung(store, 'leo/page:con', 'NOI DUNG CON')
    seedNoiDung(store, 'leo/page:chau', 'NOI DUNG CHAU')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'Goc', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
  }

  // Lớp chứa lỗi. Route vỏ HTML chị em (`/p/:slug/:pageId`) đã bọc try/catch từ
  // sớm; hai route JSON này thì chưa, nên một DB blip rơi xuống handler mặc
  // định của Hono: 500 text/plain, MẤT cả `Cache-Control: no-store` lẫn
  // `X-Content-Type-Options` mà `headerDocCongKhai` vừa bỏ công đưa vào cả
  // nhánh 200 lẫn 404. Đáng nói hơn: một workspace doc hỏng bytes nằm
  // trên đường đi của MỌI request nên phải suy biến êm chứ không được kéo cả
  // route xuống.
  it('lỗi đọc workspace doc → 503 có header, KHÔNG phải 500 text trần', async () => {
    const app = taoApp()
    seedCayChuan()
    store.nemKhi.fetch.add('leo/workspace')
    const res = await app.request('/api/public/doc/s')
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
  })

  it('lỗi đọc workspace doc trên route con → 503 có header', async () => {
    const app = taoApp()
    seedCayChuan()
    store.nemKhi.fetch.add('leo/workspace')
    const res = await app.request('/api/public/doc/s/con')
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  // Suy biến TỪNG PHẦN. `links` là phần trang trí: tên hiển thị của các `@trang`.
  // Nội dung bài đã đọc và encode xong TRƯỚC khi tra tới chúng, nên để một lời
  // tra metadata hỏng kéo sập cả bài là đặt lớp chứa lỗi quá rộng.
  //
  // Và mention hỏng phải BIẾN MẤT khỏi `links`, không được ghi `href: null`:
  // `href: null` làm client hiện "Trang chưa được chia sẻ công khai" — khẳng
  // định đúng cái điều vừa không tra được. Vắng mặt thì client rơi về nhánh
  // "Trang riêng tư" sẵn có, đúng nghĩa "không biết".
  it('một mention tra hỏng → vẫn 200, bài viết còn nguyên, mention đó vắng khỏi links', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [
      { id: 'goc', title: 'Goc' },
      { id: 'ngoai-cay-ok', title: 'NgoaiCayOk' },
      { id: 'ngoai-cay-hong', title: 'NgoaiCayHong' },
    ])
    seedNoiDung(store, 'leo/page:goc', 'Xem ', ['ngoai-cay-ok', 'ngoai-cay-hong'])
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'Goc', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    store.nemKhi.readByDoc.add('leo/page:ngoai-cay-hong')
    const res = await app.request('/api/public/doc/s')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      dataBase64: string
      links: Record<string, { href: string | null }>
    }
    expect(body.dataBase64.length).toBeGreaterThan(0)
    expect(Object.keys(body.links)).toEqual(['ngoai-cay-ok'])
  })

  // Trang NẰM TRONG cây công khai nhưng chưa có hàng `documents`: hoàn toàn bình
  // thường, vì doc riêng của một trang chỉ được tạo khi trang đó được MỞ ít nhất
  // một lần kể từ khi bật đồng bộ (openDoc chỉ chạy cho trang đang active). Ai
  // dùng app cục bộ một thời gian rồi mới bật sync sẽ có cả loạt trang như vậy.
  //
  // Gộp ca này vào 404 'not-found' là nói dối: client hiện "không tồn tại hoặc
  // đã được thu hồi", tức đổ cho chủ trang cắt quyền đúng lúc quyền vẫn còn.
  // Quyền ĐÃ được chứng minh trước khi tới đây nên tách mã riêng không lộ gì thêm.
  it('trang trong cây nhưng chưa có doc trên server → 404 mã chua-dong-bo', async () => {
    const app = taoApp()
    seedCayChuan()
    store.docs.delete('leo/page:con')
    const res = await app.request('/api/public/doc/s/con')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'chua-dong-bo' })
  })

  it('trang NGOÀI cây vẫn là not-found trơn, không lộ mã chua-dong-bo', async () => {
    const app = taoApp()
    seedCayChuan()
    const res = await app.request('/api/public/doc/s/khong-he-ton-tai')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not-found' })
  })

  // Nếu mọi assertion về `children` chỉ bắn vào route GỐC, nơi
  // `pageId === rootPageId` nên `conTrucTiep(cay, pageId)` và
  // `conTrucTiep(cay, rootPageId)` cho cùng kết quả — mutation `pageId` →
  // `rootPageId` sống sót cả bộ test. Điều hướng theo cây là tính năng chính
  // mà lại không có lưới nào.
  it('children của trang CON là con của chính nó, không phải con của gốc', async () => {
    const app = taoApp()
    seedCayChuan()
    const res = await app.request('/api/public/doc/s/con')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { pageId: string; children: { id: string }[] }
    expect(body.pageId).toBe('con')
    expect(body.children.map((c) => c.id)).toEqual(['chau'])
  })

  // F3: URL 2-segment trỏ vào CHÍNH trang gốc do sản phẩm tự sinh ra — một
  // `@trang` nhắc ngược về gốc nhận href `/p/<slug>/<rootPageId>`. Vỏ HTML có
  // test cho ca này, lớp JSON đằng sau thì không.
  it('/api/public/doc/:slug/:rootPageId trả cùng title với route 1 segment', async () => {
    const app = taoApp()
    seedCayChuan()
    const mot = (await (await app.request('/api/public/doc/s')).json()) as { title: string }
    const hai = (await (await app.request('/api/public/doc/s/goc')).json()) as { title: string }
    expect(hai.title).toBe(mot.title)
  })

  it('/api/public/doc/:slug/:rootPageId đọc được cả khi workspace doc chưa đồng bộ', async () => {
    const app = taoApp()
    seedNoiDung(store, 'leo/page:goc', 'NOI DUNG GOC')
    store.links.push({
      slug: 's', docName: 'leo/page:goc', owner: 'leo',
      title: 'Goc', icon: null, createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/api/public/doc/s/goc')
    expect(res.status).toBe(200)
  })
})

describe('chế độ form trên link công khai (F1)', () => {
  const link = (over: Partial<LinkTest> = {}) => store.links.push({
    slug: 'f', docName: 'leo/page:p1', owner: 'leo', title: 'F', icon: null,
    createdAt: '2026-09-13T00:00:00.000Z', ...over,
  })
  const post = (app: ReturnType<typeof taoApp>, body: unknown) =>
    app.request('/api/public', { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const patch = (app: ReturnType<typeof taoApp>, body: unknown, slug = 'f') =>
    app.request(`/api/public/link/${slug}`, { method: 'PATCH', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  it('POST nhận cheDo=form; giá trị lạ → 400; mặc định trang', async () => {
    const app = taoApp()
    expect((await post(app, { pageId: 'p1', title: 'Khảo sát', cheDo: 'form' })).status).toBe(200)
    expect(store.links[0].cheDo).toBe('form')
    expect((await post(app, { pageId: 'p2', title: 'B' })).status).toBe(200)
    expect(store.links[1].cheDo).toBe('trang')
    expect((await post(app, { pageId: 'p3', title: 'C', cheDo: 'la' })).status).toBe(400)
  })
  it('GET /api/public trả cheDo/yeuCauDanhTinh/dongNhan từng link', async () => {
    const app = taoApp(); link({ cheDo: 'form', yeuCauDanhTinh: true, dongNhan: true })
    const body = (await (await app.request('/api/public', { headers: auth() })).json()) as
      { links: { cheDo: string; yeuCauDanhTinh: boolean; dongNhan: boolean }[] }
    expect(body.links[0]).toMatchObject({ cheDo: 'form', yeuCauDanhTinh: true, dongNhan: true })
  })
  // Thiếu phamVi ở danh sách thì app coi link riêng là "công
  // khai": badge 🌐 trên cả cây riêng, dialog kéo-thả nói "làm trang này công khai".
  it('GET /api/public trả phamVi từng link (cong_khai mặc định; dich_danh giữ nguyên)', async () => {
    const app = taoApp(); link(); link({ slug: 'r', docName: 'leo/page:p2', phamVi: 'dich_danh' })
    const body = (await (await app.request('/api/public', { headers: auth() })).json()) as { links: { slug: string; phamVi: string }[] }
    expect(body.links.map((l) => [l.slug, l.phamVi])).toEqual([['f', 'cong_khai'], ['r', 'dich_danh']])
  })
  it('PATCH chỉ trường mới: không đụng title/icon; sai kiểu → 400; sai owner → 404', async () => {
    const app = taoApp(); link({ title: 'Giữ', icon: '📝' })
    expect((await patch(app, { cheDo: 'form', dongNhan: true })).status).toBe(200)
    expect(store.links[0]).toMatchObject({ title: 'Giữ', icon: '📝', cheDo: 'form', dongNhan: true })
    expect((await patch(app, { yeuCauDanhTinh: 'có' })).status).toBe(400)
    expect((await patch(app, { cheDo: 'la' })).status).toBe(400)
    link({ slug: 'g', docName: 'ke/page:p9', owner: 'ke' })
    expect((await patch(app, { dongNhan: true }, 'g')).status).toBe(404)
  })
  it('PATCH thongBao boolean → cập nhật; không boolean → 400; GET link trả thongBao', async () => {
    const app = taoApp()
    store.links.push({ slug: 's1', docName: 'leo/page:p1', owner: 'leo', title: 'T', icon: null, createdAt: '2026-09-13T00:00:00.000Z', cheDo: 'form' })
    const res = await app.request('/api/public/link/s1', { method: 'PATCH', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ thongBao: false }) })
    expect(res.status).toBe(200)
    expect(store.links[0]?.thongBao).toBe(false)
    expect((await app.request('/api/public/link/s1', { method: 'PATCH', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ thongBao: 'x' }) })).status).toBe(400)
    const get = await app.request('/api/public/link/s1', { headers: auth() })
    expect(await get.json()).toMatchObject({ thongBao: false })
  })
  it('PATCH có title như cũ vẫn ghi title (hành vi cũ giữ nguyên)', async () => {
    const app = taoApp(); link({ title: 'Cũ' })
    await patch(app, { title: 'Mới' })
    expect(store.links[0].title).toBe('Mới')
  })
  // Meta và cấu hình trong CÙNG body phải xuống db trong MỘT lời gọi
  // (một UPDATE) — hai lời gọi là cửa sổ "title đã đổi, dongNhan chưa" khi lời sau lỗi.
  it('PATCH title + cấu hình cùng body → đúng MỘT lời gọi db mang cả meta lẫn cấu hình; vắng title/icon → không có meta', async () => {
    const app = taoApp(); link({ title: 'Cũ', icon: '📗' })
    expect((await patch(app, { title: 'Mới', dongNhan: true })).status).toBe(200)
    expect(store.patchDaNhan).toEqual([{ meta: { title: 'Mới', icon: null }, dongNhan: true }])
    expect(store.links[0]).toMatchObject({ title: 'Mới', icon: null, dongNhan: true })
    expect((await patch(app, { cheDo: 'form' })).status).toBe(200)
    expect(store.patchDaNhan[1]).toEqual({ cheDo: 'form' })
    expect(store.links[0]).toMatchObject({ title: 'Mới', cheDo: 'form' })
  })
  it('GET /api/public/link/:slug trả cấu hình + soPhanHoi; của người khác → 404; không Bearer → 401', async () => {
    const app = taoApp(); link({ cheDo: 'form', yeuCauDanhTinh: true })
    store.phanHoi.push({ id: 'r1', docName: 'leo/page:p1', owner: 'leo', ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc: '2026-09-13T00:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' })
    const res = await app.request('/api/public/link/f', { headers: auth() })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ slug: 'f', pageId: 'p1', title: 'F', icon: null, cheDo: 'form', yeuCauDanhTinh: true, dongNhan: false, thongBao: true, phamVi: 'cong_khai', soPhanHoi: 1 })
    link({ slug: 'g', docName: 'ke/page:p9', owner: 'ke' })
    expect((await app.request('/api/public/link/g', { headers: auth() })).status).toBe(404)
    expect((await app.request('/api/public/link/f')).status).toBe(401)
  })
  it('GET doc gốc của form: trả cheDo/yeuCauDanhTinh/dongNhan và children rỗng dù có con', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'p1' }, { id: 'c1', parentId: 'p1' }])
    seedNoiDung(store, 'leo/page:p1', 'x')
    link({ cheDo: 'form', dongNhan: true })
    const body = (await (await app.request('/api/public/doc/f')).json()) as Record<string, unknown>
    expect(body).toMatchObject({ cheDo: 'form', dongNhan: true, yeuCauDanhTinh: false, children: [] })
  })
  it('form KHÔNG lộ cây con: /api/public/doc/:slug/:pageId → 404 dù con nằm trong cây', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'p1' }, { id: 'c1', parentId: 'p1' }])
    seedNoiDung(store, 'leo/page:c1', 'con')
    link({ cheDo: 'form' })
    expect((await app.request('/api/public/doc/f/c1')).status).toBe(404)
    // đối chứng: cùng cây, chế độ trang thì đọc được
    store.links[0].cheDo = 'trang'
    expect((await app.request('/api/public/doc/f/c1')).status).toBe(200)
  })
  // "Form không lộ cây con" phải phủ cả `links`: con trong cây được @mention
  // từ trang gốc không được nhận href `/p/<slug>/<id>` — chính route đó đã 404
  // ở chế độ form. Mention của form đi nhánh "ngoài cây": có link công khai
  // RIÊNG thì trỏ sang slug riêng, không thì `href: null`.
  it('form: mention trang con trong cây KHÔNG trỏ /p/<slug>/<id>; có link riêng thì sang slug riêng', async () => {
    const app = taoApp()
    seedWorkspace(store, 'leo', [{ id: 'p1' }, { id: 'c1', title: 'Con', parentId: 'p1' }, { id: 'c2', title: 'Con 2', parentId: 'p1' }])
    seedNoiDung(store, 'leo/page:p1', 'Xem ', ['c1', 'c2'])
    link({ cheDo: 'form' })
    store.links.push({
      slug: 'con-hai', docName: 'leo/page:c2', owner: 'leo',
      title: 'Con 2', icon: null, createdAt: '2026-09-13T00:00:00.000Z',
    })
    const body = (await (await app.request('/api/public/doc/f')).json()) as {
      links: Record<string, { title: string; href: string | null }>
    }
    expect(body.links.c1).toEqual({ title: 'Con', icon: null, href: null })
    expect(body.links.c2.href).toBe('/p/con-hai')
    // đối chứng: chế độ trang thì con trong cây vẫn trỏ theo slug của cha
    store.links[0].cheDo = 'trang'
    const trang = (await (await app.request('/api/public/doc/f')).json()) as { links: Record<string, { href: string | null }> }
    expect(trang.links.c1.href).toBe('/p/f/c1')
  })
  // Quy tắc: route JSON 2-segment của link form trả 404 VÔ ĐIỀU KIỆN, kể cả
  // khi pageId trùng chính rootPageId — khác route 1-segment (luôn 200 cho gốc).
  it('form: URL 2-segment trỏ về CHÍNH gốc vẫn 404 (route 1-segment vẫn 200)', async () => {
    const app = taoApp()
    seedNoiDung(store, 'leo/page:p1', 'goc')
    link({ cheDo: 'form' })
    expect((await app.request('/api/public/doc/f/p1')).status).toBe(404)
    expect((await app.request('/api/public/doc/f')).status).toBe(200)
  })
})

describe('F2 — gate đích danh trên GET /api/public/doc', () => {
  beforeEach(() => {
    store.docs.set('leo/page:p1', new Uint8Array(Y.encodeStateAsUpdate(new Y.Doc())))
    seedWorkspace(store, 'leo', [{ id: 'p1' }, { id: 'c1', parentId: 'p1' }])
    store.docs.set('leo/page:c1', new Uint8Array(Y.encodeStateAsUpdate(new Y.Doc())))
  })
  it('cong_khai: khách 200 kèm phamVi/laChu=false/daNop=false/nguoiNop=null; chủ có key → laChu=true', async () => {
    const app = taoApp()
    store.links.push({ slug: 'ck', docName: 'leo/page:p1', owner: 'leo', title: 'A', icon: null, createdAt: '2026-09-15T00:00:00.000Z' })
    const khach = await app.request('/api/public/doc/ck')
    expect(khach.status).toBe(200)
    expect(await khach.json()).toMatchObject({ phamVi: 'cong_khai', laChu: false, daNop: false, nguoiNop: null })
    const chu = await app.request('/api/public/doc/ck', { headers: auth() })
    expect(await chu.json()).toMatchObject({ laChu: true })
  })
  it('dich_danh: khách → 401 can-dang-nhap body tối giản, no-store; cả route 2 segment', async () => {
    const app = taoApp(); linkRieng()
    for (const duong of ['/api/public/doc/rieng', '/api/public/doc/rieng/c1']) {
      const res = await app.request(duong)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'can-dang-nhap' })
      expect(res.headers.get('Cache-Control')).toBe('no-store')
    }
  })
  it('dich_danh: key hợp lệ không được mời → 403 kèm email CỦA CHÍNH người gọi; namespace cũ → email null', async () => {
    const app = taoApp(); linkRieng(); store.moi.set('leo/page:p1', ['an@x.vn'])
    const la = await app.request('/api/public/doc/rieng', { headers: { Authorization: `Bearer ${await keyCua('U9', 'la@x.vn')}` } })
    expect(la.status).toBe(403)
    expect(await la.json()).toEqual({ error: 'khong-duoc-moi', email: 'la@x.vn' })
    const cu = await app.request('/api/public/doc/rieng', { headers: { Authorization: `Bearer ${await keyCua('cu', null)}` } })
    expect(cu.status).toBe(403)
    expect(await cu.json()).toEqual({ error: 'khong-duoc-moi', email: null })
  })
  it('dich_danh: email được mời (claim viết HOA) → 200, laChu=false; chủ → 200 laChu=true dù không tự mời', async () => {
    const app = taoApp(); linkRieng(); store.moi.set('leo/page:p1', ['an@x.vn'])
    const moi = await app.request('/api/public/doc/rieng', { headers: { Authorization: `Bearer ${await keyCua('U1', 'An@X.vn')}` } })
    expect(moi.status).toBe(200)
    expect(await moi.json()).toMatchObject({ phamVi: 'dich_danh', laChu: false, title: 'Riêng' })
    const chu = await app.request('/api/public/doc/rieng', { headers: auth() })
    expect(await chu.json()).toMatchObject({ laChu: true })
  })
  it('key sai trên route công khai → 401 unauthorized thường, KHÔNG rơi về khách (cả với link cong_khai)', async () => {
    const app = taoApp()
    store.links.push({ slug: 'ck', docName: 'leo/page:p1', owner: 'leo', title: 'A', icon: null, createdAt: '2026-09-15T00:00:00.000Z' })
    const res = await app.request('/api/public/doc/ck', { headers: { Authorization: 'Bearer nk:leo:sai' } })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized' })
  })
  it('gate đích danh đứng TRƯỚC gate cây: gốc đã xoá mềm + khách → 401 chứ không 404; người được mời vẫn ăn 404 của quyetDinhDocTrang', async () => {
    const app = taoApp(); linkRieng()
    seedWorkspace(store, 'leo', [{ id: 'p1', deletedAt: '2026-09-15T00:00:00.000Z' }])
    expect((await app.request('/api/public/doc/rieng')).status).toBe(401)
    store.moi.set('leo/page:p1', ['an@x.vn'])
    expect((await app.request('/api/public/doc/rieng', { headers: { Authorization: `Bearer ${await keyCua('U1', 'an@x.vn')}` } })).status).toBe(404)
  })
  it('form dich_danh: daNop/nguoiNop theo người gọi; form cong_khai có key → nguoiNop null, daNop luôn false', async () => {
    const app = taoApp(); linkRieng({ cheDo: 'form' }); store.moi.set('leo/page:p1', ['an@x.vn'])
    const k = await keyCua('U1', 'an@x.vn')
    let res = await app.request('/api/public/doc/rieng', { headers: { Authorization: `Bearer ${k}` } })
    expect(await res.json()).toMatchObject({ cheDo: 'form', daNop: false, nguoiNop: { email: 'an@x.vn' } })
    store.phanHoi.push({ id: 'r1', docName: 'leo/page:p1', owner: 'leo', ten: null, email: 'an@x.vn', cauHoi: [], traLoi: {}, nopLuc: '2026-09-15T00:00:00.000Z', nguoiDungId: 'U1', phamViLucNop: 'dich_danh' })
    res = await app.request('/api/public/doc/rieng', { headers: { Authorization: `Bearer ${k}` } })
    expect(await res.json()).toMatchObject({ daNop: true })
    store.links.push({ slug: 'ck', docName: 'leo/page:c1', owner: 'leo', title: 'F', icon: null, createdAt: '2026-09-15T00:00:00.000Z', cheDo: 'form' })
    store.phanHoi.push({ id: 'r2', docName: 'leo/page:c1', owner: 'leo', ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc: '2026-09-15T00:00:00.000Z', nguoiDungId: 'U1', phamViLucNop: 'cong_khai' })
    res = await app.request('/api/public/doc/ck', { headers: { Authorization: `Bearer ${k}` } })
    expect(await res.json()).toMatchObject({ phamVi: 'cong_khai', daNop: false, nguoiNop: null })
  })
  // Route nộp BỎ QUA ten/email tự khai với mọi Bearer trên link
  // dich_danh — kể cả chủ dùng key namespace cũ (email null, nên `nguoiNop` null
  // và client sẽ đòi tên/email rồi server vứt). Body đọc hạ `yeuCauDanhTinh` về
  // false đúng ở nhánh đó để client không hiện ô tự khai vô ích.
  it('form dich_danh + yeuCauDanhTinh: chủ không email → nguoiNop null NHƯNG yeuCauDanhTinh=false; form cong_khai + key → giữ true', async () => {
    const app = taoApp(); linkRieng({ cheDo: 'form', yeuCauDanhTinh: true })
    const chu = await app.request('/api/public/doc/rieng', { headers: auth() })
    expect(await chu.json()).toMatchObject({ laChu: true, nguoiNop: null, yeuCauDanhTinh: false })
    store.links.push({ slug: 'ck', docName: 'leo/page:c1', owner: 'leo', title: 'F', icon: null, createdAt: '2026-09-15T00:00:00.000Z', cheDo: 'form', yeuCauDanhTinh: true })
    const khach = await app.request('/api/public/doc/ck')
    expect(await khach.json()).toMatchObject({ yeuCauDanhTinh: true })
    const coKey = await app.request('/api/public/doc/ck', { headers: { Authorization: `Bearer ${await keyCua('U1', 'an@x.vn')}` } })
    expect(await coKey.json()).toMatchObject({ yeuCauDanhTinh: true, nguoiNop: null })
  })
})

// Tạo link đích danh ngay từ POST — không còn cửa sổ "công khai
// rồi mới PATCH phạm vi". Cùng luật với PATCH: chỉ hai giá trị, lạ → 400; và
// giống `cheDo`, gửi kèm ở lần POST thứ hai KHÔNG đổi link đang sống.
describe('F2 — POST /api/public với phamVi', () => {
  const post = (app: ReturnType<typeof taoApp>, body: unknown) =>
    app.request('/api/public', { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  it('phamVi: dich_danh ngay lần đầu → hàng lưu dich_danh, response trả phamVi; vắng → cong_khai', async () => {
    const app = taoApp()
    const res = await post(app, { pageId: 'p1', title: 'Riêng', phamVi: 'dich_danh' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ slug: 'rieng', url: '/p/rieng', cheDo: 'trang', phamVi: 'dich_danh' })
    expect(store.links[0].phamVi).toBe('dich_danh')
    expect(await (await post(app, { pageId: 'p2', title: 'Thường' })).json()).toMatchObject({ phamVi: 'cong_khai' })
    expect(store.links[1].phamVi).toBe('cong_khai')
  })
  it('phamVi lạ / sai kiểu → 400, không tạo link', async () => {
    const app = taoApp()
    expect((await post(app, { pageId: 'p1', title: 'A', phamVi: 'rieng' })).status).toBe(400)
    expect((await post(app, { pageId: 'p1', title: 'A', phamVi: true })).status).toBe(400)
    expect(store.links).toHaveLength(0)
  })
  it('POST lần hai cùng trang với phamVi khác → trả phamVi THẬT của hàng đang có, không đổi', async () => {
    const app = taoApp()
    await post(app, { pageId: 'p1', title: 'A' })
    expect(await (await post(app, { pageId: 'p1', title: 'A', phamVi: 'dich_danh' })).json()).toMatchObject({ slug: 'a', phamVi: 'cong_khai' })
    expect(store.links).toHaveLength(1)
    expect(store.links[0].phamVi).toBe('cong_khai')
  })
})

// Whitelist PATCH ở server và kiểu `patch` của
// `capNhatCauHinhLink` (client) chép tay hai nơi — client thêm field mà quên
// server thì PATCH vẫn 200 và field âm thầm rơi. Hai tsconfig không import chéo
// được nên đọc NGUỒN client bằng đường dẫn (khuôn `src/chatIdReContract.test.ts`)
// rồi bắn từng key qua route thật, khẳng định nó tới được `db`.
describe('hợp đồng PATCH /api/public/link/:slug — mọi field client gửi đều được server nhận', () => {
  /** Giá trị hợp lệ cho từng field client — field mới phải thêm mẫu ở đây (test đỏ nói rõ). */
  const mau: Record<string, unknown> = { cheDo: 'form', yeuCauDanhTinh: true, dongNhan: true, thongBao: false, phamVi: 'dich_danh' }
  function keyPatchClient(): string[] {
    const src = readFileSync(fileURLToPath(new URL('../../src/share/publicLinksApi.ts', import.meta.url)), 'utf8')
    const m = /function capNhatCauHinhLink\([\s\S]*?patch: \{([^}]*)\}/.exec(src)
    if (m === null) throw new Error('Không tìm thấy `capNhatCauHinhLink(slug, patch: { … })` trong src/share/publicLinksApi.ts')
    return m[1].split(';').map((s) => s.trim()).filter((s) => s !== '').map((s) => s.replace(/\?.*$/, ''))
  }
  it('từng key trong kiểu patch của client → PATCH 200 và patch xuống db mang đúng key đó', async () => {
    const app = taoApp()
    store.links.push({ slug: 'a', docName: 'leo/page:p1', owner: 'leo', title: 'A', icon: null, createdAt: '2026-09-15T00:00:00.000Z' })
    const keys = keyPatchClient()
    expect(keys.length).toBeGreaterThanOrEqual(5)
    for (const k of keys) {
      if (!(k in mau)) throw new Error(`Client gửi field \`${k}\` mà test chưa có giá trị mẫu — thêm vào \`mau\` VÀ whitelist ở server/src/publicLinks.ts`)
      const res = await app.request('/api/public/link/a', { method: 'PATCH', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ [k]: mau[k] }) })
      expect(res.status, `PATCH { ${k} }`).toBe(200)
      expect(store.patchDaNhan.at(-1), `server bỏ rơi field \`${k}\``).toEqual({ [k]: mau[k] })
    }
  })
})

describe('F2 — PATCH/GET /api/public/link/:slug với phamVi', () => {
  it('PATCH phamVi hợp lệ → ok và GET trả phamVi; giá trị lạ / sai kiểu → 400; đổi về cong_khai KHÔNG xoá danh sách mời', async () => {
    const app = taoApp()
    store.links.push({ slug: 'a', docName: 'leo/page:p1', owner: 'leo', title: 'A', icon: null, createdAt: '2026-09-15T00:00:00.000Z' })
    store.moi.set('leo/page:p1', ['an@x.vn'])
    const h = { ...auth(), 'Content-Type': 'application/json' }
    expect((await app.request('/api/public/link/a', { method: 'PATCH', headers: h, body: JSON.stringify({ phamVi: 'dich_danh' }) })).status).toBe(200)
    expect(await (await app.request('/api/public/link/a', { headers: auth() })).json()).toMatchObject({ phamVi: 'dich_danh' })
    expect((await app.request('/api/public/link/a', { method: 'PATCH', headers: h, body: JSON.stringify({ phamVi: 'rieng' }) })).status).toBe(400)
    expect((await app.request('/api/public/link/a', { method: 'PATCH', headers: h, body: JSON.stringify({ phamVi: true }) })).status).toBe(400)
    expect((await app.request('/api/public/link/a', { method: 'PATCH', headers: h, body: JSON.stringify({ phamVi: 'cong_khai' }) })).status).toBe(200)
    expect(store.moi.get('leo/page:p1')).toEqual(['an@x.vn'])
  })
})

describe('F2 — GET/PUT /api/public/link/:slug/moi', () => {
  const h = () => ({ ...auth(), 'Content-Type': 'application/json' })
  beforeEach(() => {
    store.links.push({ slug: 'a', docName: 'leo/page:p1', owner: 'leo', title: 'A', icon: null, createdAt: '2026-09-15T00:00:00.000Z', phamVi: 'dich_danh' })
  })
  it('PUT chuẩn hoá (trim+lowercase) + dedupe, giữ thứ tự; GET trả đúng; mảng rỗng hợp lệ (xoá hết)', async () => {
    const app = taoApp()
    const put = await app.request('/api/public/link/a/moi', { method: 'PUT', headers: h(), body: JSON.stringify({ emails: [' B@x.vn ', 'a@x.vn', 'b@X.VN'] }) })
    expect(put.status).toBe(204)
    expect(await (await app.request('/api/public/link/a/moi', { headers: auth() })).json()).toEqual({ emails: ['b@x.vn', 'a@x.vn'] })
    expect((await app.request('/api/public/link/a/moi', { method: 'PUT', headers: h(), body: JSON.stringify({ emails: [] }) })).status).toBe(204)
    expect(await (await app.request('/api/public/link/a/moi', { headers: auth() })).json()).toEqual({ emails: [] })
  })
  it('PUT từ chối: không phải mảng, phần tử không phải chuỗi, sai dạng email (kèm email đầu tiên sai), > 254 ký tự, > 200 email — không ghi gì', async () => {
    const app = taoApp()
    const goi = (body: unknown) => app.request('/api/public/link/a/moi', { method: 'PUT', headers: h(), body: JSON.stringify(body) })
    expect((await goi({ emails: 'a@x.vn' })).status).toBe(400)
    expect((await goi({ emails: [1] })).status).toBe(400)
    // Body không phải JSON → 400, không 503.
    expect((await app.request('/api/public/link/a/moi', { method: 'PUT', headers: h(), body: '{rác' })).status).toBe(400)
    const sai = await goi({ emails: ['ok@x.vn', 'khong-phai-email', 'cung-sai'] })
    expect(sai.status).toBe(400)
    expect(await sai.json()).toEqual({ error: 'bad-request', email: 'khong-phai-email' })
    expect((await goi({ emails: [`${'a'.repeat(250)}@x.vn`] })).status).toBe(400)
    const qua = await goi({ emails: Array.from({ length: 201 }, (_, i) => `u${i}@x.vn`) })
    expect(qua.status).toBe(400)
    expect(await qua.json()).toEqual({ error: 'qua-tran', tran: 200 })
    expect(store.moi.get('leo/page:p1') ?? []).toEqual([])
    // Biên ĐÚNG trần được chấp nhận (đổi `>` thành `>=` phải đỏ).
    expect((await goi({ emails: Array.from({ length: 200 }, (_, i) => `u${i}@x.vn`) })).status).toBe(204)
    expect(store.moi.get('leo/page:p1')).toHaveLength(200)
    expect((await goi({ emails: [`${'a'.repeat(249)}@x.vn`] })).status).toBe(204)
    // Không phải chủ + body sai → vẫn 404, không lộ 400 (kiểm chủ đứng trước kiểm body).
    expect((await app.request('/api/public/link/khong-co/moi', { method: 'PUT', headers: h(), body: JSON.stringify({ emails: 'x' }) })).status).toBe(404)
  })
  it('GET/PUT của người khác hoặc slug lạ → 404 (không xác nhận tồn tại); không Bearer → 401', async () => {
    const app = taoApp()
    const kKhac = await keyCua('U9', 'la@x.vn')
    expect((await app.request('/api/public/link/a/moi', { headers: { Authorization: `Bearer ${kKhac}` } })).status).toBe(404)
    expect((await app.request('/api/public/link/a/moi', { method: 'PUT', headers: { Authorization: `Bearer ${kKhac}`, 'Content-Type': 'application/json' }, body: '{"emails":[]}' })).status).toBe(404)
    expect((await app.request('/api/public/link/khong-co/moi', { headers: auth() })).status).toBe(404)
    expect((await app.request('/api/public/link/a/moi')).status).toBe(401)
  })
})

// Link đích danh CẮT NHÁNH cây công khai. Nếu gate chỉ xét hàng của slug đang
// gọi và `quyetDinhDocTrang` chỉ leo cha–con, thì khi trang B đặt "Chỉ người
// được mời" mà tổ tiên A chia sẻ công khai theo cây, ai cầm /p/<A> vẫn đọc
// trọn B qua /p/<A>/<B>, thấy B trong `children`, và mention @B nhận href tới
// đúng slug mà nhánh ngoài cây cố giấu.
describe('F2 — link đích danh cắt nhánh cây công khai của tổ tiên', () => {
  beforeEach(() => {
    seedWorkspace(store, 'leo', [
      { id: 'p1', title: 'A công khai' },
      { id: 'b', parentId: 'p1', title: 'B riêng' },
      { id: 'b1', parentId: 'b', title: 'B1 dưới B' },
      { id: 'c', parentId: 'p1', title: 'C thường' },
    ])
    for (const id of ['p1', 'b', 'b1', 'c']) store.docs.set(`leo/page:${id}`, new Uint8Array(Y.encodeStateAsUpdate(new Y.Doc())))
    store.links.push({ slug: 'a', docName: 'leo/page:p1', owner: 'leo', title: 'A', icon: null, createdAt: '2026-09-15T00:00:00.000Z' })
    linkRieng({ slug: 'b-rieng', docName: 'leo/page:b', title: 'B' })
    store.moi.set('leo/page:b', ['an@x.vn'])
  })
  it('khách qua slug tổ tiên: B và cả B1 dưới B → 404 (không 401 — không lộ B có link riêng); C thường vẫn 200', async () => {
    const app = taoApp()
    for (const id of ['b', 'b1']) {
      const res = await app.request(`/api/public/doc/a/${id}`)
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'not-found' })
    }
    expect((await app.request('/api/public/doc/a/c')).status).toBe(200)
  })
  it('`children` của A không liệt kê B; mention @B trong A → href null (title vẫn hiện như mention ngoài cây)', async () => {
    seedNoiDung(store, 'leo/page:p1', 'nhắc', ['b', 'c'])
    const app = taoApp()
    const body = await (await app.request('/api/public/doc/a')).json() as { children: { id: string }[]; links: Record<string, { href: string | null }> }
    expect(body.children.map((c) => c.id)).toEqual(['c'])
    expect(body.links.b).toMatchObject({ href: null })
    expect(body.links.c).toMatchObject({ href: '/p/a/c' })
  })
  it('người được mời qua CHÍNH slug của B → 200, B1 dưới B vẫn đọc được (gốc không tự cắt mình)', async () => {
    const app = taoApp()
    const h = { headers: { Authorization: `Bearer ${await keyCua('U1', 'an@x.vn')}` } }
    expect((await app.request('/api/public/doc/b-rieng', h)).status).toBe(200)
    expect((await app.request('/api/public/doc/b-rieng/b1', h)).status).toBe(200)
  })
  it('chủ trang cầm key qua slug tổ tiên cũng KHÔNG đọc được B (cắt theo cây, không theo vai)', async () => {
    const app = taoApp()
    expect((await app.request('/api/public/doc/a/b', { headers: auth() })).status).toBe(404)
  })
})
