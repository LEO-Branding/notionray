import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import type { Db, FormRow, PhamVi, PhanHoiRow, PublicLinkRow } from './db.js'
import { MAX_KY_TU_TRA_LOI } from './formCauHoi.js'
import { GIOI_HAN_PHAN_HOI_MAC_DINH, GIOI_HAN_PHAN_HOI_TOI_DA, TRAN_XOA_PHAN_HOI, maHoaCursor } from './formPhanHoi.js'
import { createKeyDb } from './keyAuth.js'
import { xoaCacheCay } from './publicTreeCache.js'
import type { Telegram } from './telegram.js'

const ssoGia = async (): Promise<never> => {
  throw new Error('test này không đi qua SSO')
}

// `cheDo`/`yeuCauDanhTinh`/`dongNhan` (F1) + `thongBao` (F4) + `phamVi` (F2)
// là năm trường thêm sau — hầu hết test cũ ở file này không quan tâm chúng,
// nên để Partial rồi lấp mặc định qua `dayDu` thay vì bắt MỌI literal
// `links.push` trong file khai đủ năm. Khai ở CẤP MODULE (không phải trong
// `fakeDb`) để describe F1 phía dưới dùng lại được.
//
// Chép nguyên từ `publicLinks.test.ts` — KHÔNG import chéo
// giữa hai file test, mỗi file phải tự đứng vững một mình.
type LinkTest = Omit<PublicLinkRow, 'cheDo' | 'yeuCauDanhTinh' | 'dongNhan' | 'thongBao' | 'phamVi'> &
  Partial<Pick<PublicLinkRow, 'cheDo' | 'yeuCauDanhTinh' | 'dongNhan' | 'thongBao' | 'phamVi'>> & {
    owner: string
    /** Chỉ để quan sát `luuTelegramChatId` có reset mốc gửi hay không (F4) — không phải cột thật. */
    thongBaoGuiLuc?: string
  }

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
    async insertPublicLink(slug: string, docName: string, owner: string, title: string, icon: string | null, cheDo: 'trang' | 'form' = 'trang') {
      if (links.some((l) => l.slug === slug || l.docName === docName)) return false
      links.push({ slug, docName, owner, title, icon, createdAt: '2026-08-03T00:00:00.000Z', cheDo })
      return true
    },
    async readPublicLinkBySlug(slug: string) {
      const l = links.find((x) => x.slug === slug)
      return l === undefined ? null : dayDu(l)
    },
    async readPublicLinkByDoc(docName: string) {
      if (nemKhi.readByDoc.has(docName)) throw new Error(`giả lập DB hỏng khi tra ${docName}`)
      const l = links.find((x) => x.docName === docName)
      return l === undefined ? null : dayDu(l)
    },
    async listPublicLinks(owner: string) {
      return links.filter((l) => l.owner === owner).map(dayDu)
    },
    async updatePublicLinkCauHinh(slug: string, owner: string, patch: { cheDo?: 'trang' | 'form'; yeuCauDanhTinh?: boolean; dongNhan?: boolean; thongBao?: boolean }) {
      const l = links.find((x) => x.slug === slug && x.owner === owner)
      if (l === undefined) return false
      if (patch.cheDo !== undefined) l.cheDo = patch.cheDo
      if (patch.yeuCauDanhTinh !== undefined) l.yeuCauDanhTinh = patch.yeuCauDanhTinh
      if (patch.dongNhan !== undefined) l.dongNhan = patch.dongNhan
      if (patch.thongBao !== undefined) l.thongBao = patch.thongBao
      return true
    },
    async deletePublicLink(slug: string, owner: string) {
      const i = links.findIndex((x) => x.slug === slug && x.owner === owner)
      if (i < 0) return false
      links.splice(i, 1)
      return true
    },
    /** Trần route truyền xuống ở từng lượt INSERT — test khoá route không quên `tranMoiForm`. */
    tranDaNhan: [] as (number | undefined)[],
    async insertPhanHoi(r: { id: string; docName: string; owner: string; ten: string | null; email: string | null; cauHoi: PhanHoiRow['cauHoi']; traLoi: PhanHoiRow['traLoi']; nguoiDungId?: string | null; phamViLucNop?: PhamVi; tranMoiForm?: number }) {
      this.tranDaNhan.push(r.tranMoiForm)
      // Trần cứng: đếm + ghi một lượt, cùng ngữ nghĩa db.ts thật.
      if (r.tranMoiForm !== undefined && phanHoi.filter((p) => p.docName === r.docName).length >= r.tranMoiForm) return false
      const nguoiDungId = r.nguoiDungId ?? null
      const phamViLucNop = r.phamViLucNop ?? 'cong_khai'
      // Mô phỏng ĐÚNG điều kiện của unique index partial — kể cả mã lỗi pg.
      if (nguoiDungId !== null && phamViLucNop === 'dich_danh' && phanHoi.some((p) => p.docName === r.docName && p.nguoiDungId === nguoiDungId && p.phamViLucNop === 'dich_danh')) {
        throw Object.assign(new Error('duplicate key value violates unique constraint "form_phan_hoi_mot_lan_idx"'), { code: '23505', constraint: 'form_phan_hoi_mot_lan_idx' })
      }
      phanHoi.push({ ...r, nopLuc: '2026-09-13T00:00:00.000Z', nguoiDungId, phamViLucNop })
      return true
    },
    // Fake giữ đúng ngữ nghĩa cursor của SQL: (nopLuc, id) < (sau) theo thứ tự
    // DESC; `nopLucTho` của fake chính là chuỗi ISO (so lexicographic đúng).
    trangPhanHoi(owner: string, docName: string, t: { gioiHan: number; sau: { nopLucTho: string; id: string } | null }) {
      const sapXep = phanHoi
        .filter((p) => p.owner === owner && p.docName === docName)
        .sort((a, b) => (a.nopLuc === b.nopLuc ? (a.id < b.id ? 1 : -1) : a.nopLuc < b.nopLuc ? 1 : -1))
        .filter((p) => t.sau === null || p.nopLuc < t.sau.nopLucTho || (p.nopLuc === t.sau.nopLucTho && p.id < t.sau.id))
      const trang = sapXep.slice(0, t.gioiHan)
      const cuoi = trang[trang.length - 1]
      return { trang, tiep: sapXep.length > t.gioiHan && cuoi !== undefined ? { nopLucTho: cuoi.nopLuc, id: cuoi.id } : null }
    },
    async listPhanHoi(owner: string, docName: string, t: { gioiHan: number; sau: { nopLucTho: string; id: string } | null }) {
      const { trang, tiep } = this.trangPhanHoi(owner, docName, t)
      // Cùng khuôn `phamViLucNopTuHang` phía db.ts thật: cột NOT NULL DEFAULT 'cong_khai'.
      return { phanHoi: trang.map(({ id, ten, email, nopLuc, nguoiDungId, phamViLucNop }) => ({ id, ten, email, nopLuc, nguoiDungId, phamViLucNop: phamViLucNop ?? 'cong_khai' })), tiep }
    },
    async listPhanHoiChiTiet(owner: string, docName: string, t: { gioiHan: number; sau: { nopLucTho: string; id: string } | null }) {
      const { trang, tiep } = this.trangPhanHoi(owner, docName, t)
      return { phanHoi: trang.map(({ owner: _o, ...r }) => { void _o; return r }), tiep }
    },
    async readPhanHoi(owner: string, docName: string, id: string) {
      return phanHoi.find((p) => p.owner === owner && p.docName === docName && p.id === id) ?? null
    },
    async deletePhanHoi(owner: string, docName: string, id: string) {
      const i = phanHoi.findIndex((p) => p.owner === owner && p.docName === docName && p.id === id)
      if (i < 0) return false
      phanHoi.splice(i, 1)
      return true
    },
    async demPhanHoi(docName: string) {
      return phanHoi.filter((p) => p.docName === docName).length
    },
    async xoaPhanHoiCuaDocs(owner: string, docNames: readonly string[]) {
      const bo = new Set(docNames)
      let n = 0
      for (let i = phanHoi.length - 1; i >= 0; i -= 1) {
        if (phanHoi[i].owner === owner && bo.has(phanHoi[i].docName)) { phanHoi.splice(i, 1); n += 1 }
      }
      for (const d of bo) this.daXem.delete(`${owner}|${d}`)
      return n
    },
    async listForms(owner: string) {
      const dem = new Map<string, number>()
      for (const p of phanHoi) if (p.owner === owner) dem.set(p.docName, (dem.get(p.docName) ?? 0) + 1)
      const cuaToi = links.filter((l) => l.owner === owner).map(dayDu)
      const ra: FormRow[] = cuaToi
        .filter((l) => l.cheDo === 'form' || (dem.get(l.docName) ?? 0) > 0)
        .map((l) => ({ slug: l.slug, docName: l.docName, title: l.title, icon: l.icon, createdAt: l.createdAt, cheDo: l.cheDo, yeuCauDanhTinh: l.yeuCauDanhTinh, dongNhan: l.dongNhan, thongBao: l.thongBao, soPhanHoi: dem.get(l.docName) ?? 0, phamVi: l.phamVi }))
      for (const [docName, n] of dem) {
        // Doc đã thu hồi link, không còn gì để gate → coi là cong_khai (cùng khuôn listForms thật).
        if (!cuaToi.some((l) => l.docName === docName)) ra.push({ slug: null, docName, title: '', icon: null, createdAt: null, cheDo: null, yeuCauDanhTinh: false, dongNhan: false, thongBao: false, soPhanHoi: n, phamVi: 'cong_khai' })
      }
      return ra
    },
    daXem: new Map<string, string>(), // `${owner}|${docName}` → ISO
    async demChuaXem(owner: string) {
      const dem = new Map<string, number>()
      for (const p of phanHoi) {
        if (p.owner !== owner) continue
        const moc = this.daXem.get(`${owner}|${p.docName}`)
        if (moc === undefined || p.nopLuc > moc) dem.set(p.docName, (dem.get(p.docName) ?? 0) + 1)
      }
      return [...dem].map(([docName, so]) => ({ docName, so }))
    },
    async danhDauDaXem(owner: string, docName: string) {
      this.daXem.set(`${owner}|${docName}`, '9999-12-31T00:00:00.000Z')
    },
    chatIds: new Map<string, string>(),
    async docTelegramChatId(owner: string) { return this.chatIds.get(owner) ?? null },
    async luuTelegramChatId(owner: string, chatId: string | null) {
      if (chatId === null) this.chatIds.delete(owner)
      else this.chatIds.set(owner, chatId)
      for (const l of links) if (l.owner === owner) l.thongBaoGuiLuc = 'reset'
    },
  }
  // `db as unknown as Db` che kiểu nên test không chạm được `chatIds` qua
  // biến `db` — trả riêng ra ngoài để describe F4 thao tác thẳng `store.chatIds`.
  return { links, phanHoi, docs, nemKhi, moi, nguoiDung, chatIds: db.chatIds, tranDaNhan: db.tranDaNhan, db: db as unknown as Db }
}

let dir: string
let store: ReturnType<typeof fakeDb>
let key: string

/** `overrides` cho phép ca trần siết `TRAN_LINK_CONG_KHAI_MOI_USER`/
 *  `TRAN_PHAN_HOI_MOI_FORM` riêng mà không ảnh hưởng các ca khác — mặc định
 *  rộng rãi để không vô tình chạm trần ở những ca không cố ý kiểm trần.
 *  `now` tiêm cố định (không dùng đồng hồ thật) để test rate-limit theo cửa
 *  sổ 60s không bao giờ tự "trôi" qua cửa sổ mới giữa chừng chạy test. */
function taoApp(overrides: Record<string, string> = {}, telegram: Telegram | null = null) {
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
  return buildApp({ db: store.db, config, xacMinhDangNhap: ssoGia, now: () => 1_000_000, telegram })
}

const auth = () => ({ Authorization: `Bearer ${key}` })
/** Key của một user KHÁC chủ, có hàng nguoi_dung (email) — người được mời hoặc kẻ lạ. `email: null` = key namespace cũ. */
async function keyCua(id: string, email: string | null) {
  if (email !== null) store.nguoiDung.set(id, { id, email, role: 'user' })
  return (await createKeyDb(store.db, id, 'test', new Date())).key
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nt-form-phan-hoi-'))
  store = fakeDb()
  // Cache cây sống ở cấp MODULE nên nó đi xuyên qua ranh giới test — dọn để
  // không lệ thuộc thứ tự chạy, dù route ở đây không tự chạm `docCay`.
  xoaCacheCay()
  key = (await createKeyDb(store.db, 'leo', 'test', new Date())).key
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Seed trang có 2 câu hỏi theo hình dạng dây BlockNote (xem formCauHoi.test.ts). */
function seedForm(docName: string, q1Over: Record<string, unknown> = {}, q2Over: Record<string, unknown> = {}) {
  const doc = new Y.Doc()
  const fragment = doc.getXmlFragment('document-store')
  const group = new Y.XmlElement('blockGroup')
  fragment.insert(0, [group])
  const them = (id: string, data: Record<string, unknown>) => {
    const c = new Y.XmlElement('blockContainer')
    c.setAttribute('id', id)
    const q = new Y.XmlElement('formQuestion')
    q.setAttribute('data', JSON.stringify({ key: '', prompt: '', kind: 'text', options: [], answer: ['bí mật của chủ'], note: '', unit: '', scaleMax: 5, ...data }))
    c.insert(0, [q])
    group.insert(group.length, [c])
  }
  them('q1', { prompt: 'Chọn?', kind: 'single', options: [{ id: 'o1', label: 'A' }], ...q1Over })
  them('q2', { prompt: 'Ghi?', kind: 'text', ...q2Over })
  store.docs.set(docName, Y.encodeStateAsUpdate(doc))
}
const link = (over: Partial<LinkTest> = {}) => store.links.push({
  slug: 'f', docName: 'leo/page:p1', owner: 'leo', title: 'F', icon: null,
  createdAt: '2026-09-13T00:00:00.000Z', cheDo: 'form', ...over,
})
const nop = (app: ReturnType<typeof taoApp>, body: unknown, slug = 'f', headers: Record<string, string> = {}) =>
  app.request(`/api/public/form/${slug}/nop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.7', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

describe('POST /api/public/form/:slug/nop', () => {
  it('201: lưu snapshot câu hỏi (không có answer của chủ) + trả lời; không cần Bearer', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1')
    const res = await nop(app, { traLoi: { q1: ['o1'], q2: ['xin chào'] } })
    expect(res.status).toBe(201)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const { id } = (await res.json()) as { id: string }
    const r = store.phanHoi.find((p) => p.id === id)
    expect(r).toMatchObject({ docName: 'leo/page:p1', owner: 'leo', ten: null, email: null, traLoi: { q1: ['o1'], q2: ['xin chào'] } })
    expect(r?.cauHoi.map((c) => c.blockId)).toEqual(['q1', 'q2'])
    expect(JSON.stringify(r?.cauHoi)).not.toContain('bí mật của chủ')
  })
  it('404 chung: slug lạ, link chế độ trang', async () => {
    const app = taoApp(); seedForm('leo/page:p1')
    expect((await nop(app, { traLoi: {} }, 'khong-co')).status).toBe(404)
    link({ cheDo: 'trang' })
    expect((await nop(app, { traLoi: {} })).status).toBe(404)
  })
  it('409 da-dong khi đóng — ưu tiên TRƯỚC lỗi danh tính (ca trộn)', async () => {
    const app = taoApp(); link({ dongNhan: true, yeuCauDanhTinh: true }); seedForm('leo/page:p1')
    const res = await nop(app, { traLoi: {} })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'da-dong' })
  })
  it('400 thieu-danh-tinh khi bắt buộc: thiếu tên, email sai dạng; đủ thì lưu tên/email đã trim', async () => {
    const app = taoApp(); link({ yeuCauDanhTinh: true }); seedForm('leo/page:p1')
    expect((await nop(app, { email: 'a@b.vn', traLoi: {} })).status).toBe(400)
    expect((await nop(app, { ten: ' ', email: 'a@b.vn', traLoi: {} })).status).toBe(400)
    expect((await nop(app, { ten: 'An', email: 'không-phải-email', traLoi: {} })).status).toBe(400)
    const ok = await nop(app, { ten: '  An ', email: 'an@b.vn', traLoi: {} })
    expect(ok.status).toBe(201)
    expect(store.phanHoi[0]).toMatchObject({ ten: 'An', email: 'an@b.vn' })
  })
  it('ẩn danh: tên gửi kèm vẫn được lưu, không bắt buộc', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1')
    expect((await nop(app, { ten: 'Bình', traLoi: {} })).status).toBe(201)
    expect(store.phanHoi[0].ten).toBe('Bình')
  })
  it('404 chua-dong-bo khi doc trang chưa có', async () => {
    const app = taoApp(); link()
    const res = await nop(app, { traLoi: {} })
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ error: 'chua-dong-bo' })
  })
  it('400 cau-hoi-la / tra-loi-sai kèm blockId; body không JSON → 400', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1')
    expect(await (await nop(app, { traLoi: { q9: ['x'] } })).json()).toMatchObject({ error: 'cau-hoi-la', blockId: 'q9' })
    expect(await (await nop(app, { traLoi: { q1: ['o9'] } })).json()).toMatchObject({ error: 'tra-loi-sai', blockId: 'q1' })
    expect((await nop(app, { traLoi: 5 })).status).toBe(400)
    expect((await nop(app, '{rác')).status).toBe(400)
  })
  it('413 khi body > 64 KB', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1')
    const res = await nop(app, JSON.stringify({ traLoi: { q2: ['x'.repeat(70_000)] } }))
    expect(res.status).toBe(413)
  })
  it('429 qua-tran khi đủ TRAN_PHAN_HOI_MOI_FORM', async () => {
    const app = taoApp({ TRAN_PHAN_HOI_MOI_FORM: '1' }); link(); seedForm('leo/page:p1')
    expect((await nop(app, { traLoi: {} })).status).toBe(201)
    const res = await nop(app, { traLoi: {} })
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ error: 'qua-tran' })
  })
  // Trần CỨNG nằm trong INSERT (đếm + ghi một transaction). Bịt kiểm đọc
  // `demPhanHoi` để lượt này lọt qua tiền kiểm như một tab song song → INSERT từ
  // chối → vẫn 429 qua-tran cùng thông điệp, không 503, không ghi.
  it('429 qua-tran khi INSERT từ chối vì trần dù tiền kiểm đếm chưa đầy (trần cứng)', async () => {
    const app = taoApp({ TRAN_PHAN_HOI_MOI_FORM: '1' }); link(); seedForm('leo/page:p1')
    expect((await nop(app, { traLoi: {} })).status).toBe(201)
    const demThat = store.db.demPhanHoi
    store.db.demPhanHoi = async () => 0
    const res = await nop(app, { traLoi: {} })
    store.db.demPhanHoi = demThat
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'qua-tran', message: 'This form has reached the maximum number of responses allowed — the owner needs to delete some before it can accept more.' })
    expect(store.phanHoi).toHaveLength(1)
    // Route truyền đúng trần cấu hình xuống db — mutant "quên tranMoiForm" là trần mềm quay lại.
    expect(store.tranDaNhan).toEqual([1, 1])
  })
  it('rate limit riêng 10/phút/IP → 429 JSON qua-tai ở lần 11, IP khác không bị', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1')
    for (let i = 0; i < 10; i += 1) expect((await nop(app, { traLoi: {} })).status).toBe(201)
    const res = await nop(app, { traLoi: {} })
    expect(res.status).toBe(429)
    // Client của route này đọc JSON, không phải text/HTML như /p/*.
    expect(await res.json()).toEqual({ error: 'qua-tai' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect((await nop(app, { traLoi: {} }, 'f', { 'X-Forwarded-For': '203.0.113.8' })).status).toBe(201)
  })
  it('câu trả lời > 4000 ký tự bị CẮT ở MAX_KY_TU_TRA_LOI trước khi lưu', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1')
    const res = await nop(app, { traLoi: { q2: ['y'.repeat(5000)] } })
    expect(res.status).toBe(201)
    expect(store.phanHoi[0].traLoi.q2[0]).toHaveLength(MAX_KY_TU_TRA_LOI)
  })
  // Cột `text` của Postgres từ chối NUL, jsonb từ chối surrogate lẻ: lọt tới
  // INSERT là 503 + `console.error` cho mỗi request — một khách vãng lai spam
  // được log lỗi. Chuẩn hoá ở tầng validate cho MỌI chuỗi đi vào DB, không chỉ `traLoi`.
  it('NUL / surrogate lẻ trong tên, email, câu trả lời → 201 với chuỗi đã chuẩn hoá, không 503', async () => {
    const app = taoApp(); link({ yeuCauDanhTinh: true }); seedForm('leo/page:p1')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await nop(app, { ten: 'A\u0000n ', email: 'an@b.vn \u0000', traLoi: { q2: ['x\ud800y'] } })
    expect(res.status).toBe(201)
    expect(spy).not.toHaveBeenCalled()
    expect(store.phanHoi[0]).toMatchObject({ ten: 'An', email: 'an@b.vn' })
    expect(Buffer.from(store.phanHoi[0].traLoi.q2[0], 'utf8').toString('utf8')).toBe(store.phanHoi[0].traLoi.q2[0])
    expect(store.phanHoi[0].traLoi.q2[0]).not.toContain('\u0000')
    spy.mockRestore()
  })
  // Đường GHI cũng phải hỏi `quyetDinhDocTrang` như đường đọc: trang form vào
  // thùng rác thì `/api/public/doc/:slug` đã 404, nhưng bot giữ sẵn blockId vẫn
  // POST được 201 tới khi đầy trần — khôi phục trang là thấy cả đống phản hồi lạ.
  it('404 khi trang gốc của form đã xoá mềm (link chết cả chiều ghi)', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1')
    const ws = new Y.Doc()
    const trang = new Y.Map<unknown>()
    trang.set('title', 'F'); trang.set('order', 0); trang.set('createdAt', '2026-09-13T00:00:00.000Z')
    trang.set('deletedAt', '2026-09-13T01:00:00.000Z')
    ws.getMap('pages').set('p1', trang)
    store.docs.set('leo/workspace', Y.encodeStateAsUpdate(ws))
    const res = await nop(app, { traLoi: {} })
    expect(res.status).toBe(404)
    expect(store.phanHoi).toHaveLength(0)
    // đối chứng: khôi phục (bỏ deletedAt) thì nhận lại
    trang.delete('deletedAt')
    store.docs.set('leo/workspace', Y.encodeStateAsUpdate(ws))
    expect((await nop(app, { traLoi: {} })).status).toBe(201)
  })
  it('không log tên/email/câu trả lời khi lỗi validate', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const spyWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await nop(app, { ten: 'TÊN-MẬT', email: 'mat@x.vn', traLoi: { q1: ['GIÁ-TRỊ-MẬT'] } })
    const log = JSON.stringify([...spy.mock.calls, ...spyWarn.mock.calls])
    expect(log).not.toContain('TÊN-MẬT'); expect(log).not.toContain('mat@x.vn'); expect(log).not.toContain('GIÁ-TRỊ-MẬT')
    spy.mockRestore(); spyWarn.mockRestore()
  })
  it('400 thieu-bat-buoc khi câu bắt buộc chưa trả lời; đủ thì 201 và snapshot ghi batBuoc', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1', { batBuoc: true })
    const thieu = await nop(app, { traLoi: { q2: ['x'] } })
    expect(thieu.status).toBe(400)
    expect(await thieu.json()).toEqual({ error: 'thieu-bat-buoc', blockId: 'q1', blockIds: ['q1'] })
    expect(store.phanHoi).toHaveLength(0)
    const du = await nop(app, { traLoi: { q1: ['o1'] } })
    expect(du.status).toBe(201)
    expect(store.phanHoi[0].cauHoi.map((c) => c.batBuoc)).toEqual([true, false])
  })
  // Body 400 mang ĐỦ danh sách câu thiếu để khách sửa một vòng;
  // `blockId` (câu đầu theo thứ tự tài liệu) giữ nguyên cho client cũ.
  it('400 thieu-bat-buoc liệt kê MỌI câu bắt buộc còn thiếu trong blockIds, blockId vẫn là câu đầu', async () => {
    const app = taoApp(); link(); seedForm('leo/page:p1', { batBuoc: true }, { batBuoc: true })
    const thieu = await nop(app, { traLoi: {} })
    expect(thieu.status).toBe(400)
    expect(await thieu.json()).toEqual({ error: 'thieu-bat-buoc', blockId: 'q1', blockIds: ['q1', 'q2'] })
    // Mã lỗi khác KHÔNG kèm blockIds — chỉ `thieu-bat-buoc` mới có danh sách.
    expect(await (await nop(app, { traLoi: { q1: ['o9'], q2: ['x'] } })).json()).toEqual({ error: 'tra-loi-sai', blockId: 'q1' })
  })
})

describe('F2 — nộp form đích danh', () => {
  const rieng = (over: Partial<LinkTest> = {}) => link({ phamVi: 'dich_danh', ...over })
  it('khách → 401 can-dang-nhap; key không được mời → 403; key sai → 401 unauthorized; không lượt nào được ghi', async () => {
    const app = taoApp(); rieng(); seedForm('leo/page:p1'); store.moi.set('leo/page:p1', ['an@x.vn'])
    const khach = await nop(app, { traLoi: {} })
    expect(khach.status).toBe(401)
    expect(await khach.json()).toEqual({ error: 'can-dang-nhap' })
    const la = await nop(app, { traLoi: {} }, 'f', { Authorization: `Bearer ${await keyCua('U9', 'la@x.vn')}` })
    expect(la.status).toBe(403)
    expect(await la.json()).toEqual({ error: 'khong-duoc-moi', email: 'la@x.vn' })
    expect((await nop(app, { traLoi: {} }, 'f', { Authorization: 'Bearer nk:U1:sai' })).status).toBe(401)
    expect(store.phanHoi).toHaveLength(0)
  })
  it('người được mời: bỏ qua ten/email tự khai, lưu email SSO + nguoiDungId + phamViLucNop; yeuCauDanhTinh bị bỏ qua', async () => {
    const app = taoApp(); rieng({ yeuCauDanhTinh: true }); seedForm('leo/page:p1'); store.moi.set('leo/page:p1', ['an@x.vn'])
    const res = await nop(app, { ten: 'Giả', email: 'gia@x.vn', traLoi: { q2: ['ok'] } }, 'f', { Authorization: `Bearer ${await keyCua('U1', 'An@x.vn')}` })
    expect(res.status).toBe(201)
    expect(store.phanHoi[0]).toMatchObject({ ten: null, email: 'An@x.vn', nguoiDungId: 'U1', phamViLucNop: 'dich_danh' })
  })
  it('nộp lần hai → 409 da-nop; thứ tự: sau da-dong, trước qua-tran; đua hai tab → 23505 cũng thành 409', async () => {
    // TRAN=2 để trần cứng trong INSERT không chen vào ca đua bên dưới (nó đứng
    // TRƯỚC unique index trong cùng câu lệnh — form đầy thì không có hàng nào
    // được thử ghi, tức không có 23505).
    const app = taoApp({ TRAN_PHAN_HOI_MOI_FORM: '2' }); rieng(); seedForm('leo/page:p1'); store.moi.set('leo/page:p1', ['an@x.vn'])
    const h = { Authorization: `Bearer ${await keyCua('U1', 'an@x.vn')}` }
    expect((await nop(app, { traLoi: {} }, 'f', h)).status).toBe(201)
    const lai = await nop(app, { traLoi: {} }, 'f', h)
    expect(lai.status).toBe(409)
    expect(await lai.json()).toEqual({ error: 'da-nop', message: 'You have already submitted this form.' })
    // Bịt kiểm đọc `daNop` để lượt này lọt tới INSERT như tab thứ hai trong cuộc
    // đua → fake ném 23505 → vẫn 409 da-nop, không 503.
    const daNopThat = store.db.daNop
    store.db.daNop = async () => false
    expect(await (await nop(app, { traLoi: {} }, 'f', h)).json()).toMatchObject({ error: 'da-nop' })
    store.db.daNop = daNopThat
    store.links[0].dongNhan = true
    expect(await (await nop(app, { traLoi: {} }, 'f', h)).json()).toMatchObject({ error: 'da-dong' })
  })
  // Chỉ unique index MỘT-LẦN mới là "đã nộp". Một 23505 khác
  // (vd trùng khoá chính `id` — randomUUID va chạm, hay một index thêm sau này)
  // mà cũng thành 409 da-nop là nói dối người nộp; nó phải rơi xuống 503 như mọi lỗi lạ.
  it('23505 của constraint KHÁC form_phan_hoi_mot_lan_idx → 503 unavailable, không phải da-nop', async () => {
    const app = taoApp(); rieng(); seedForm('leo/page:p1'); store.moi.set('leo/page:p1', ['an@x.vn'])
    const insertThat = store.db.insertPhanHoi
    store.db.insertPhanHoi = async () => {
      throw Object.assign(new Error('duplicate key value violates unique constraint "form_phan_hoi_pkey"'), { code: '23505', constraint: 'form_phan_hoi_pkey' })
    }
    const res = await nop(app, { traLoi: {} }, 'f', { Authorization: `Bearer ${await keyCua('U1', 'an@x.vn')}` })
    store.db.insertPhanHoi = insertThat
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'unavailable' })
  })
  // Đua hai tab mà lượt thắng cũng là lượt LẤP ĐẦY form: tab thua bị trần cứng
  // từ chối TRƯỚC khi unique index kịp nói gì. Người đó vừa nộp xong (ở tab kia)
  // nên phải nghe "bạn đã nộp", không phải "form đầy" — thứ tự da-nop > qua-tran
  // phải giữ nguyên cả ở nhánh trần cứng.
  it('trần cứng từ chối nhưng người gọi đã nộp (đua với chính mình) → 409 da-nop, không 429', async () => {
    const app = taoApp({ TRAN_PHAN_HOI_MOI_FORM: '1' }); rieng(); seedForm('leo/page:p1'); store.moi.set('leo/page:p1', ['an@x.vn'])
    const h = { Authorization: `Bearer ${await keyCua('U1', 'an@x.vn')}` }
    expect((await nop(app, { traLoi: {} }, 'f', h)).status).toBe(201)
    // Tiền kiểm (daNop + demPhanHoi) thấy trạng thái TRƯỚC khi tab kia commit; INSERT thấy sau.
    const daNopThat = store.db.daNop
    const demThat = store.db.demPhanHoi
    let lanDaNop = 0
    store.db.daNop = async (d, u) => (lanDaNop++ === 0 ? false : daNopThat.call(store.db, d, u))
    store.db.demPhanHoi = async () => 0
    const res = await nop(app, { traLoi: {} }, 'f', h)
    store.db.daNop = daNopThat
    store.db.demPhanHoi = demThat
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'da-nop' })
    expect(store.phanHoi).toHaveLength(1)
  })
  it('chủ form dich_danh nộp được (không cần mời); cong_khai + Bearer ghi nguoiDungId nhưng KHÔNG chặn trùng và vẫn đòi tự khai', async () => {
    const app = taoApp(); rieng(); seedForm('leo/page:p1')
    expect((await nop(app, { traLoi: {} }, 'f', auth())).status).toBe(201)
    store.links.length = 0; store.phanHoi.length = 0
    link({ yeuCauDanhTinh: true })
    const h = { Authorization: `Bearer ${await keyCua('U1', 'an@x.vn')}` }
    expect((await nop(app, { traLoi: {} }, 'f', h)).status).toBe(400) // vẫn thieu-danh-tinh: cong_khai không yêu cầu đăng nhập nên vẫn đòi tên/email tự khai
    expect((await nop(app, { ten: 'An', email: 'an@x.vn', traLoi: {} }, 'f', h)).status).toBe(201)
    expect((await nop(app, { ten: 'An', email: 'an@x.vn', traLoi: {} }, 'f', h)).status).toBe(201)
    expect(store.phanHoi.map((p) => [p.nguoiDungId, p.phamViLucNop])).toEqual([['U1', 'cong_khai'], ['U1', 'cong_khai']])
  })
  it('GET /api/form trả phamVi theo link', async () => {
    const app = taoApp(); rieng()
    const res = await app.request('/api/form', { headers: auth() })
    expect(((await res.json()) as { forms: { phamVi: string }[] }).forms[0]?.phamVi).toBe('dich_danh')
  })
})

describe('GET/DELETE /api/form/:pageId/phan-hoi', () => {
  const seedPh = (owner: string, id: string, nopLuc = '2026-09-13T00:00:00.000Z') =>
    store.phanHoi.push({ id, docName: `${owner}/page:p1`, owner, ten: 'An', email: null, cauHoi: [], traLoi: { q1: ['o1'] }, nopLuc, nguoiDungId: null, phamViLucNop: 'cong_khai' })
  it('list rút gọn của chính mình; ?id= trả chi tiết; của người khác → 404; không Bearer → 401', async () => {
    const app = taoApp(); seedPh('leo', 'r1'); seedPh('ke', 'r2')
    const ds = await app.request('/api/form/p1/phan-hoi', { headers: auth() })
    expect(ds.status).toBe(200)
    expect(ds.headers.get('Cache-Control')).toBe('no-store')
    expect(await ds.json()).toEqual({ phanHoi: [{ id: 'r1', ten: 'An', email: null, nopLuc: '2026-09-13T00:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' }], tong: 1, tiep: null })
    const ct = await app.request('/api/form/p1/phan-hoi?id=r1', { headers: auth() })
    expect(ct.headers.get('Cache-Control')).toBe('no-store')
    expect(((await ct.json()) as { traLoi: unknown }).traLoi).toEqual({ q1: ['o1'] })
    expect((await app.request('/api/form/p1/phan-hoi?id=r2', { headers: auth() })).status).toBe(404)
    expect((await app.request('/api/form/p1/phan-hoi')).status).toBe(401)
  })
  it('không gioiHan → 50 dòng + tong thật + tiep; lật bằng ?sau tới hết không trùng/sót', async () => {
    const app = taoApp()
    // 3 dòng/mốc với trang 50 → ranh giới trang RƠI GIỮA một nhóm cùng mốc
    // (50 = 16×3 + 2), nên nhánh tie `(nopLuc === sau.nopLucTho && id < sau.id)`
    // của fake (và của SQL thật ở db.test) thật sự được đi qua.
    for (let i = 0; i < 120; i += 1) seedPh('leo', `r${String(i).padStart(3, '0')}`, `2026-09-13T00:00:${String(Math.floor(i / 3)).padStart(2, '0')}.000Z`)
    const thay: string[] = []
    let sau: string | null = null
    for (let n = 0; n < 10; n += 1) {
      const res = await app.request(`/api/form/p1/phan-hoi${sau === null ? '' : `?sau=${encodeURIComponent(sau)}`}`, { headers: auth() })
      expect(res.status).toBe(200)
      const body = (await res.json()) as { phanHoi: { id: string }[]; tong: number; tiep: string | null }
      expect(body.tong).toBe(120)
      if (n === 0) expect(body.phanHoi).toHaveLength(GIOI_HAN_PHAN_HOI_MAC_DINH)
      thay.push(...body.phanHoi.map((p) => p.id))
      if (body.tiep === null) break
      sau = body.tiep
    }
    expect(thay).toHaveLength(120)
    expect(new Set(thay).size).toBe(120)
  })
  it('gioiHan kẹp 1..200; chiTiet=1 kèm cauHoi/traLoi; sau hỏng → 400 cursor-hong', async () => {
    const app = taoApp()
    for (let i = 0; i < 250; i += 1) seedPh('leo', `r${String(i).padStart(3, '0')}`)
    const to = (await (await app.request('/api/form/p1/phan-hoi?gioiHan=999', { headers: auth() })).json()) as { phanHoi: unknown[] }
    expect(to.phanHoi).toHaveLength(GIOI_HAN_PHAN_HOI_TOI_DA)
    const mot = (await (await app.request('/api/form/p1/phan-hoi?gioiHan=0', { headers: auth() })).json()) as { phanHoi: unknown[] }
    expect(mot.phanHoi).toHaveLength(1)
    // Đúng biên trần (200 giữ, 201 kẹp) và `gioiHan=abc` (NaN) → mặc định 50, không 400/503.
    for (const [q, n] of [['200', GIOI_HAN_PHAN_HOI_TOI_DA], ['201', GIOI_HAN_PHAN_HOI_TOI_DA], ['abc', GIOI_HAN_PHAN_HOI_MAC_DINH], ['', GIOI_HAN_PHAN_HOI_MAC_DINH]] as const) {
      const res = await app.request(`/api/form/p1/phan-hoi?gioiHan=${q}`, { headers: auth() })
      expect(res.status, q).toBe(200)
      expect(((await res.json()) as { phanHoi: unknown[] }).phanHoi, q).toHaveLength(n)
    }
    const ct = (await (await app.request('/api/form/p1/phan-hoi?gioiHan=2&chiTiet=1', { headers: auth() })).json()) as { phanHoi: { traLoi: unknown; cauHoi: unknown }[] }
    expect(ct.phanHoi[0]).toMatchObject({ traLoi: { q1: ['o1'] }, cauHoi: [] })
    const gon = (await (await app.request('/api/form/p1/phan-hoi?gioiHan=2', { headers: auth() })).json()) as { phanHoi: Record<string, unknown>[] }
    expect(gon.phanHoi[0]).not.toHaveProperty('traLoi')
    // Ba ca đầu rơi vào nhánh "không có `|`"/regex ngày; ba ca sau
    // chạm riêng từng điều kiện còn lại của `giaiMaCursor`: id RỖNG (`|` ở
    // cuối), id chứa `|` thứ hai, id quá 64 ký tự.
    const mocUtc = '2026-09-13T10:00:00.123456Z'
    const b64 = (s: string) => encodeURIComponent(Buffer.from(s).toString('base64url'))
    // Ngày/giờ HỢP CÚ PHÁP nhưng ngoài dải (30/02, 25:00, phút 60) qua
    // được regex mà `$3::timestamptz` của Postgres ném → 503 + console.error
    // mỗi request từ một cursor bịa. Phải 400 như cursor hỏng.
    for (const hong of ['abc', b64('khong-co-dau-gach'), b64('2026-x|r1'), b64(`${mocUtc}|`), b64(`${mocUtc}|r1|r2`), b64(`${mocUtc}|${'x'.repeat(65)}`),
      b64('2026-02-30T10:00:00.123456Z|r1'), b64('2026-09-13T25:00:00Z|r1'), b64('2026-09-13 10:60:00+00|r1'), b64('2026-13-01T00:00:00Z|r1'), b64('2026-09-13T10:00:00+99|r1')]) {
      const res = await app.request(`/api/form/p1/phan-hoi?sau=${hong}`, { headers: auth() })
      expect(res.status, hong).toBe(400)
      expect(await res.json()).toEqual({ error: 'cursor-hong' })
    }
    // Năm nhuận thật vẫn qua (29/02/2028) — kiểm dải không được siết quá tay.
    expect((await app.request(`/api/form/p1/phan-hoi?sau=${b64('2028-02-29T23:59:59.999999Z|r1')}`, { headers: auth() })).status).toBe(200)
    expect((await app.request(`/api/form/p1/phan-hoi?sau=${b64('2026-09-13 10:00:00+07:00|r1')}`, { headers: auth() })).status).toBe(200)
    // Snapshot CŨ (jsonb không có batBuoc — không hồi tố) đi qua chiTiet=1 nguyên vẹn, không ném
    store.phanHoi.push({ id: 'cu', docName: 'leo/page:p1', owner: 'leo', ten: null, email: null, cauHoi: [{ blockId: 'q9', key: '', prompt: 'Cũ', kind: 'text', options: [], unit: '', scaleMax: 5 } as unknown as PhanHoiRow['cauHoi'][number]], traLoi: {}, nopLuc: '2026-09-14T00:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' })
    const cu = (await (await app.request('/api/form/p1/phan-hoi?gioiHan=1&chiTiet=1', { headers: auth() })).json()) as { phanHoi: { id: string; cauHoi: { batBuoc?: unknown }[] }[] }
    expect(cu.phanHoi[0].id).toBe('cu')
    expect(cu.phanHoi[0].cauHoi[0].batBuoc).toBeUndefined()
    // cursor hợp lệ do chính server mã hoá
    expect((await app.request(`/api/form/p1/phan-hoi?sau=${encodeURIComponent(maHoaCursor({ nopLucTho: '2026-09-13 00:00:00+00', id: 'r100' }))}`, { headers: auth() })).status).toBe(200)
  })
  it('DELETE của mình → 204 và biến mất; của người khác → 404', async () => {
    const app = taoApp(); seedPh('leo', 'r1'); seedPh('ke', 'r2')
    const xoa = await app.request('/api/form/p1/phan-hoi/r1', { method: 'DELETE', headers: auth() })
    expect(xoa.status).toBe(204)
    expect(xoa.headers.get('Cache-Control')).toBe('no-store')
    expect(store.phanHoi.map((p) => p.id)).toEqual(['r2'])
    expect((await app.request('/api/form/p1/phan-hoi/r2', { method: 'DELETE', headers: auth() })).status).toBe(404)
  })
  it('pageId không hợp lệ theo DOC_NAME → 400', async () => {
    const app = taoApp()
    expect((await app.request('/api/form/kh%C3%B4ng%20h%E1%BB%A3p/phan-hoi', { headers: auth() })).status).toBe(400)
  })
})

describe('GET /api/form — danh sách form của chủ (F3)', () => {
  it('trangThai theo che_do/dong_nhan; doc có phản hồi nhưng không còn link form → khong-con-form; không Bearer → 401; no-store', async () => {
    const app = taoApp()
    link({ slug: 'mo', docName: 'leo/page:mo' })
    link({ slug: 'dong', docName: 'leo/page:dong', dongNhan: true })
    link({ slug: 'trang', docName: 'leo/page:trang', cheDo: 'trang' })
    link({ slug: 'trang-ph', docName: 'leo/page:trang-ph', cheDo: 'trang' })
    link({ slug: 'ke', docName: 'ke/page:x', owner: 'ke' })
    store.phanHoi.push(
      { id: 'a', docName: 'leo/page:mo', owner: 'leo', ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc: '2026-09-13T00:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' },
      { id: 'b', docName: 'leo/page:trang-ph', owner: 'leo', ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc: '2026-09-13T00:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' },
      { id: 'c', docName: 'leo/page:thu-hoi', owner: 'leo', ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc: '2026-09-13T00:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' },
    )
    expect((await app.request('/api/form')).status).toBe(401)
    const res = await app.request('/api/form', { headers: auth() })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const { forms } = (await res.json()) as { forms: Record<string, unknown>[] }
    const theoId = new Map(forms.map((f) => [f.pageId as string, f]))
    expect([...theoId.keys()].sort()).toEqual(['dong', 'mo', 'thu-hoi', 'trang-ph'])
    expect(theoId.get('mo')).toEqual({ pageId: 'mo', slug: 'mo', title: 'F', icon: null, yeuCauDanhTinh: false, dongNhan: false, thongBao: true, phamVi: 'cong_khai', soPhanHoi: 1, taoLuc: '2026-09-13T00:00:00.000Z', trangThai: 'mo' })
    expect(theoId.get('dong')).toMatchObject({ trangThai: 'dong', soPhanHoi: 0 })
    expect(theoId.get('trang-ph')).toMatchObject({ trangThai: 'khong-con-form', slug: 'trang-ph', soPhanHoi: 1 })
    expect(theoId.get('thu-hoi')).toMatchObject({ trangThai: 'khong-con-form', slug: null, title: '', taoLuc: null, soPhanHoi: 1 })
  })
})

describe('F4 — chưa xem / đã xem / thongBao trong GET /api/form', () => {
  const nopPhanHoi = (id: string, docName: string, nopLuc: string) =>
    store.phanHoi.push({ id, docName, owner: 'leo', ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc, nguoiDungId: null, phamViLucNop: 'cong_khai' })
  it('401 không Bearer cho cả hai route', async () => {
    const app = taoApp()
    expect((await app.request('/api/form/chua-xem')).status).toBe(401)
    expect((await app.request('/api/form/p1/da-xem', { method: 'PATCH' })).status).toBe(401)
  })
  it('chua-xem: map pageId → số, chỉ của chủ, chỉ số > 0, no-store; da-xem → 204 rồi về 0', async () => {
    const app = taoApp()
    nopPhanHoi('r1', 'leo/page:p1', '2026-09-14T01:00:00.000Z')
    nopPhanHoi('r2', 'leo/page:p1', '2026-09-14T02:00:00.000Z')
    nopPhanHoi('r3', 'leo/page:p2', '2026-09-14T02:00:00.000Z')
    store.phanHoi.push({ id: 'k', docName: 'an/page:p9', owner: 'an', ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc: '2026-09-14T02:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' })
    const res = await app.request('/api/form/chua-xem', { headers: auth() })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ p1: 2, p2: 1 })
    const daXem = await app.request('/api/form/p1/da-xem', { method: 'PATCH', headers: auth() })
    expect(daXem.status).toBe(204)
    // 204 cũng phải theo quy ước `no-store` của file, không chỉ nhánh JSON.
    expect(daXem.headers.get('Cache-Control')).toBe('no-store')
    expect(await (await app.request('/api/form/chua-xem', { headers: auth() })).json()).toEqual({ p2: 1 })
  })
  // PK của form_da_xem là (owner, doc_name) — chủ A đánh dấu pageId
  // trùng với form của chủ B không được chạm mốc của B.
  it('da-xem chéo owner: leo đánh dấu p1 không đổi số chưa xem của an trên cùng pageId', async () => {
    const app = taoApp()
    const keyAn = await keyCua('an', 'an@x.vn')
    nopPhanHoi('r1', 'leo/page:p1', '2026-09-14T01:00:00.000Z')
    store.phanHoi.push({ id: 'k', docName: 'an/page:p1', owner: 'an', ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc: '2026-09-14T02:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' })
    expect((await app.request('/api/form/p1/da-xem', { method: 'PATCH', headers: auth() })).status).toBe(204)
    expect(await (await app.request('/api/form/chua-xem', { headers: auth() })).json()).toEqual({})
    expect(await (await app.request('/api/form/chua-xem', { headers: { Authorization: `Bearer ${keyAn}` } })).json()).toEqual({ p1: 1 })
  })
  it('da-xem: pageId làm docName không hợp lệ → 400', async () => {
    const app = taoApp()
    expect((await app.request('/api/form/a%2Fb/da-xem', { method: 'PATCH', headers: auth() })).status).toBe(400)
  })
  it('GET /api/form trả thongBao theo link; dòng khong-con-form → false', async () => {
    const app = taoApp(); link({ thongBao: false })
    nopPhanHoi('r1', 'leo/page:p7', '2026-09-14T01:00:00.000Z')
    const { forms } = (await (await app.request('/api/form', { headers: auth() })).json()) as { forms: { pageId: string; thongBao: boolean }[] }
    expect(forms.find((f) => f.pageId === 'p1')?.thongBao).toBe(false)
    expect(forms.find((f) => f.pageId === 'p7')?.thongBao).toBe(false)
  })
})

describe('POST /api/form/xoa-phan-hoi — xoá vĩnh viễn trang dọn phản hồi theo lô', () => {
  const nop = (id: string, docName: string, owner = 'leo') =>
    store.phanHoi.push({ id, docName, owner, ten: null, email: null, cauHoi: [], traLoi: {}, nopLuc: '2026-09-14T01:00:00.000Z', nguoiDungId: null, phamViLucNop: 'cong_khai' })
  const goi = (app: ReturnType<typeof taoApp>, body: unknown, headers: Record<string, string> = auth()) =>
    app.request('/api/form/xoa-phan-hoi', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  it('401 không Bearer', async () => {
    const app = taoApp()
    expect((await app.request('/api/form/xoa-phan-hoi', { method: 'POST', body: '{"pageIds":["p1"]}' })).status).toBe(401)
  })
  it('xoá phản hồi + mốc đã xem của MỌI pageId trong lô, chỉ của chủ; trả daXoa; GET /api/form không còn dòng', async () => {
    const app = taoApp()
    nop('r1', 'leo/page:p1'); nop('r2', 'leo/page:p1'); nop('r3', 'leo/page:p2'); nop('r4', 'leo/page:p3')
    nop('k', 'an/page:p1', 'an')
    store.db.danhDauDaXem('leo', 'leo/page:p1')
    const res = await goi(app, { pageIds: ['p1', 'p2', 'p-khong-co'] })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ daXoa: 3 })
    expect(store.phanHoi.map((p) => p.id).sort()).toEqual(['k', 'r4'])
    expect(await (await app.request('/api/form/chua-xem', { headers: auth() })).json()).toEqual({ p3: 1 })
    const { forms } = (await (await app.request('/api/form', { headers: auth() })).json()) as { forms: { pageId: string }[] }
    expect(forms.map((f) => f.pageId)).toEqual(['p3'])
  })
  it('lô rỗng → 200 daXoa 0, không chạm DB', async () => {
    const app = taoApp()
    nop('r1', 'leo/page:p1')
    expect(await (await goi(app, { pageIds: [] })).json()).toEqual({ daXoa: 0 })
    expect(store.phanHoi).toHaveLength(1)
  })
  it('body sai dạng / pageId không hợp lệ / quá trần → 400, không xoá gì', async () => {
    const app = taoApp()
    nop('r1', 'leo/page:p1')
    expect((await goi(app, { pageIds: 'p1' })).status).toBe(400)
    expect((await goi(app, { pageIds: ['p1', 7] })).status).toBe(400)
    expect((await goi(app, { pageIds: ['a/b'] })).status).toBe(400)
    expect((await goi(app, { pageIds: Array.from({ length: TRAN_XOA_PHAN_HOI + 1 }, (_, i) => `p${i}`) })).status).toBe(400)
    expect((await app.request('/api/form/xoa-phan-hoi', { method: 'POST', headers: auth(), body: 'không phải json' })).status).toBe(400)
    expect(store.phanHoi).toHaveLength(1)
  })
  it('DB hỏng → 503 no-store', async () => {
    const app = taoApp()
    const goc = store.db.xoaPhanHoiCuaDocs
    store.db.xoaPhanHoiCuaDocs = async () => { throw new Error('pg chết') }
    const res = await goi(app, { pageIds: ['p1'] })
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    store.db.xoaPhanHoiCuaDocs = goc
  })
})

describe('F4 — /api/thong-bao/telegram', () => {
  const tgGia = (kq: { ok: true } | { ok: false; ma: 'telegram' | 'mang' }) => {
    const tin: [string, string][] = []
    const tg: Telegram = { async guiTin(c, t) { tin.push([c, t]); return kq } }
    return { tg, tin }
  }
  const put = (app: ReturnType<typeof taoApp>, body: unknown) =>
    app.request('/api/thong-bao/telegram', { method: 'PUT', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

  it('401 không Bearer cho cả ba route', async () => {
    const app = taoApp()
    expect((await app.request('/api/thong-bao/telegram')).status).toBe(401)
    expect((await app.request('/api/thong-bao/telegram', { method: 'PUT', body: '{}' })).status).toBe(401)
    expect((await app.request('/api/thong-bao/telegram/thu', { method: 'POST' })).status).toBe(401)
  })
  it('GET: chatId null + botSanSang theo deps; PUT hợp lệ (dương/âm/trim) → 204 và reset mốc; rỗng/null → gỡ', async () => {
    const app = taoApp({}, tgGia({ ok: true }).tg)
    link()
    let res = await app.request('/api/thong-bao/telegram', { headers: auth() })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).toEqual({ chatId: null, botSanSang: true })
    const luu = await put(app, { chatId: ' -1001234 ' })
    expect(luu.status).toBe(204)
    expect(luu.headers.get('Cache-Control')).toBe('no-store')
    expect(await (await app.request('/api/thong-bao/telegram', { headers: auth() })).json()).toMatchObject({ chatId: '-1001234' })
    expect(store.links[0]?.thongBaoGuiLuc).toBe('reset')
    expect((await put(app, { chatId: '' })).status).toBe(204)
    expect(await (await app.request('/api/thong-bao/telegram', { headers: auth() })).json()).toMatchObject({ chatId: null })
    expect((await put(app, { chatId: null })).status).toBe(204)
  })
  it('PUT sai: chữ, quá dài, số kiểu number, body không phải object → 400', async () => {
    const app = taoApp()
    // Biên ĐÚNG 20 chữ số (dư sức cho int64) là hợp lệ — mutant `\d{1,19}` phải đỏ.
    expect((await put(app, { chatId: '1'.repeat(20) })).status).toBe(204)
    expect((await put(app, { chatId: `-${'9'.repeat(20)}` })).status).toBe(204)
    // `{}` (vắng chatId) là 400, KHÔNG phải "gỡ": vắng ≠ null (quy ước "rỗng = xoá" là của người gọi, memory).
    for (const body of [{ chatId: 'abc' }, { chatId: '1'.repeat(21) }, { chatId: 12 }, {}, [], 'x']) {
      expect((await put(app, body)).status, JSON.stringify(body)).toBe(400)
    }
    expect((await app.request('/api/thong-bao/telegram', { method: 'PUT', headers: auth(), body: '{' })).status).toBe(400)
  })
  it('botSanSang=false khi không có telegram; thu → 503 bot-chua-cau-hinh', async () => {
    const app = taoApp()
    expect(await (await app.request('/api/thong-bao/telegram', { headers: auth() })).json()).toEqual({ chatId: null, botSanSang: false })
    const res = await app.request('/api/thong-bao/telegram/thu', { method: 'POST', headers: auth() })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'bot-chua-cau-hinh' })
  })
  it('thu: chưa có chat_id → 400; có → gửi tới đúng chat với tin thử; Telegram lỗi → 502 không kèm mô tả', async () => {
    const { tg, tin } = tgGia({ ok: true })
    const app = taoApp({ NOTIONRAY_LANG: 'vi' }, tg)
    let res = await app.request('/api/thong-bao/telegram/thu', { method: 'POST', headers: auth() })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'chua-co-chat-id' })
    await put(app, { chatId: '42' })
    res = await app.request('/api/thong-bao/telegram/thu', { method: 'POST', headers: auth() })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(tin).toEqual([['42', 'Tin thử từ NotionRay — kênh thông báo phản hồi form đã nối.']])
    const appLoi = taoApp({}, tgGia({ ok: false, ma: 'telegram' }).tg)
    store.chatIds.set('leo', '42')
    res = await appLoi.request('/api/thong-bao/telegram/thu', { method: 'POST', headers: auth() })
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'telegram' })
  })
  it('thu: mặc định en → tin thử tiếng Anh', async () => {
    const { tg, tin } = tgGia({ ok: true })
    const app = taoApp({}, tg)
    await put(app, { chatId: '42' })
    const res = await app.request('/api/thong-bao/telegram/thu', { method: 'POST', headers: auth() })
    expect(res.status).toBe(200)
    expect(tin).toEqual([['42', 'Test message from NotionRay — the form response notification channel is connected.']])
  })
  it('route nộp KHÔNG chạm telegram: telegram giả ném vẫn 201', async () => {
    const tg: Telegram = { async guiTin() { throw new Error('không được gọi') } }
    const app = taoApp({}, tg); link(); seedForm('leo/page:p1')
    store.chatIds.set('leo', '42')
    expect((await nop(app, { traLoi: { q1: ['o1'], q2: ['ok'] } })).status).toBe(201)
  })
})
