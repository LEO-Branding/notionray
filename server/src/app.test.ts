import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import { GIA_HAN_DUYET_MS, type Db, type KeyRow, type NguoiDungRow, type PublicLinkRow, type SnapshotSlot } from './db.js'
import { createKeyDb } from './keyAuth.js'
import { xoaCacheCay } from './publicTreeCache.js'
import { LoiXacMinh, type DanhTinhNgoai, type XacMinhDangNhap } from './plugins/kieu.js'
import { TUOI_THIET_BI_MS } from './thietBi.js'

const ssoGia = async (): Promise<never> => {
  throw new Error('test này không đi qua SSO')
}

/**
 * Fake Db tối giản đủ cho các route app.ts gọi — không cần Postgres. keyAuth
 * có fake riêng của nó (keyAuth.test.ts); fake ở đây dùng chung cho mọi test
 * trong file này để bearer key tạo qua createKeyDb verify lại được.
 */
function fakeDb() {
  const keys: { username: string; id: string; hash: string; label: string; createdAt: string }[] = []
  const thietBi = new Map<string, { deviceHash: string; userCode: string; hostname: string; hetHan: Date; key: string | null; keyId: string | null; keyOwner: string | null; label: string | null; daGiao: boolean }>()
  // Errors `taoThietBiCho` throws on its next calls (one per call, FIFO) and the
  // user codes each attempt carried — lets a test pin the retry loop of
  // POST /api/device/start without touching randomness.
  const loiTaoThietBi: unknown[] = []
  const userCodeDaThu: string[] = []
  const slots: { kind: 'hourly' | 'daily'; name: string; docs: { docName: string; data: Uint8Array }[] }[] = []
  // Công tắc cho test route /api/health — mặc định DB khoẻ.
  let pingOk = true
  const datPing = (v: boolean) => {
    pingOk = v
  }
  // Năm trường `cheDo`/`yeuCauDanhTinh`/`dongNhan` (F1) + `thongBao` (F4) +
  // `phamVi` (F2) không phải trọng tâm của các test route ở file này — để
  // Partial rồi lấp mặc định qua `dayDu` thay vì bắt mọi `db.links.push(...)`
  // rải rác dưới đây khai đủ năm trường.
  type LinkTest = Omit<PublicLinkRow, 'cheDo' | 'yeuCauDanhTinh' | 'dongNhan' | 'thongBao' | 'phamVi'> &
    Partial<Pick<PublicLinkRow, 'cheDo' | 'yeuCauDanhTinh' | 'dongNhan' | 'thongBao' | 'phamVi'>>
  const links: LinkTest[] = []
  const dayDuLink = (l: LinkTest): PublicLinkRow => ({
    cheDo: 'trang', yeuCauDanhTinh: false, dongNhan: false, thongBao: true, phamVi: 'cong_khai', ...l,
  })
  // Bảng nguoi_dung + sso_jti (route /api/sso/*) và files (chỉ cần
  // cho sumFileBytes ở GET /api/sso/me) — Map/mảng trong bộ nhớ, cùng khuôn
  // với `keys`/`links` phía trên.
  const nguoiDungMap = new Map<string, NguoiDungRow>()
  const jtiDaDung = new Map<string, Date>()
  const files: { owner: string; bytes: number }[] = []
  // Workspace/page doc cho route trang CON (/p/:slug/:pageId) — cùng khuôn
  // `docs` của publicLinks.test.ts.
  // Mốc sửa đổi đi kèm, vì `docCay` cache theo `updated_at`: Map trần luôn báo
  // cùng một mốc nên cache không bao giờ mất hiệu lực và test seed lại cây giữa
  // chừng sẽ đọc phải bản cũ.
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
  // Đếm số lần route chạm vào NỘI DUNG tài liệu. Phải luôn bằng 0 ở /p/:slug.
  let soLanDocNoiDung = 0
  // Đếm RIÊNG số lần chạm vào doc nội dung của một TRANG (`<owner>/page:<id>`),
  // tách khỏi workspace doc. Route vỏ HTML trang con THẬT SỰ cần workspace doc
  // (để biết cây), nhưng nó không bao giờ được cần nội dung trang — mở khoá
  // `datChoDocTrangCon` vì thế đã nới cả hai thứ cùng lúc và làm mất lưới.
  // Con đếm này giữ lại vế thứ hai: nó sống sót qua MỌI catch, nên một
  // `og:description` "best-effort" thêm sau này vẫn bị bắt dù nó nuốt lỗi.
  let soLanDocTrangRieng = 0
  // Công tắc cho test route /p/:slug (ca "DB ném") — mặc định đọc êm.
  let nemKhiDocLink = false
  const datNemKhiDocLink = (v: boolean) => {
    nemKhiDocLink = v
  }
  // Công tắc MỞ KHOÁ đọc nội dung tài liệu — mặc định ĐÓNG (ngược hướng với
  // datNemKhiDocLink ở trên). /p/:slug/:pageId (trang con) là route DUY NHẤT
  // được phép gọi fetchDocument, và test của nó phải tự mở khoá tường minh.
  // Mặc định đóng nghĩa là bất kỳ test /p/:slug nào (kể cả những ca chỉ assert
  // status/body) mà lỡ chạm route đọc nội dung — vd một og:description
  // "best-effort" thêm sau này — sẽ ném ngay, rơi xuống 500 và tự đỏ, không
  // cần một assert riêng nào canh chừng.
  let choDocTrangCon = false
  const datChoDocTrangCon = (v: boolean) => {
    choDocTrangCon = v
  }
  const db: Pick<
    Db,
    | 'hasApiKey'
    | 'insertApiKey'
    | 'listApiKeys'
    | 'deleteApiKey'
    | 'listSnapshotSlots'
    | 'listSnapshotDocs'
    | 'readSnapshotDoc'
    | 'listSnapshotsForDoc'
    | 'ping'
    | 'readPublicLinkBySlug'
    | 'listDocNameLinkRieng'
    | 'fetchDocument'
    // Danh sách này phải liệt kê đủ method mà fake bên dưới khai — nếu thiếu
    // một method (như `fetchDocumentUpdatedAt`) thì lỗi lọt, vì `tsc` không phủ file test.
    | 'fetchDocumentUpdatedAt'
    | 'upsertNguoiDung'
    | 'docNguoiDung'
    | 'ghiJti'
    | 'demLinkCongKhai'
    | 'sumFileBytes'
    | 'taoThietBiCho'
    | 'docThietBiCho'
    | 'duyetThietBiCho'
    | 'layKeyThietBiCho'
    | 'donThietBiChoHetHan'
  > = {
    async hasApiKey(username, hash) {
      return keys.some((k) => k.username === username && k.hash === hash)
    },
    async insertApiKey(username, id, hash, label, createdAt) {
      keys.push({ username, id, hash, label, createdAt: createdAt.toISOString() })
    },
    async listApiKeys(username): Promise<KeyRow[]> {
      // Same `ORDER BY created_at` as Postgres: the rotation rule picks "the first
      // auto-labelled key", so a fake that returned insertion order would let a
      // test pass while pinning nothing about which key is oldest.
      return keys
        .filter((k) => k.username === username)
        .map(({ id, label, createdAt }) => ({ id, label, createdAt }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    },
    async deleteApiKey(username, id) {
      const idx = keys.findIndex((k) => k.username === username && k.id === id)
      if (idx === -1) return false
      keys.splice(idx, 1)
      return true
    },
    // Fake lọc theo chủ sở hữu ĐÚNG như bản Postgres (split_part trên '/').
    // Fake bỏ qua bước lọc thì test không thể phát hiện endpoint quên truyền
    // username — chính là lỗ rò chéo-người-dùng cần khoá lại.
    async listSnapshotSlots(owner): Promise<SnapshotSlot[]> {
      return slots
        .filter((s) => s.docs.some((d) => d.docName.split('/')[0] === owner))
        .map(({ kind, name }) => ({ kind, name }))
    },
    async listSnapshotDocs(kind, name, owner) {
      const docs = slots.find((s) => s.kind === kind && s.name === name)?.docs ?? []
      return docs
        .filter((d) => d.docName.split('/')[0] === owner)
        .map((d) => ({ docName: d.docName, bytes: d.data.length, takenAt: '2026-08-01T00:00:00.000Z' }))
    },
    async readSnapshotDoc(kind, name, docName, owner) {
      if (docName.split('/')[0] !== owner) return null
      const docs = slots.find((s) => s.kind === kind && s.name === name)?.docs ?? []
      return docs.find((d) => d.docName === docName)?.data ?? null
    },
    // Cùng hàng rào owner như bản Postgres. Hash giả = chuỗi byte nối bằng '-'
    // (đủ để test "cùng data → cùng hash"). takenAt lấy theo thứ tự slot trong
    // mảng `slots` (index càng lớn càng mới) rồi đảo để "mới nhất trước".
    async listSnapshotsForDoc(docName, owner) {
      if (docName.split('/')[0] !== owner) return []
      const ra: { kind: 'hourly' | 'daily'; name: string; takenAt: string; bytes: number; hash: string }[] = []
      slots.forEach((s, i) => {
        const d = s.docs.find((x) => x.docName === docName)
        if (d === undefined) return
        ra.push({
          kind: s.kind, name: s.name, bytes: d.data.length,
          takenAt: new Date(Date.UTC(2026, 7, 1, i)).toISOString(),
          hash: Array.from(d.data).join('-'),
        })
      })
      return ra.reverse()
    },
    async ping() {
      return pingOk
    },
    async readPublicLinkBySlug(slug) {
      if (nemKhiDocLink) throw new Error('DB im lặng')
      const l = links.find((x) => x.slug === slug)
      return l === undefined ? null : dayDuLink(l)
    },
    async listDocNameLinkRieng(owner) {
      return links.filter((l) => l.docName.split('/')[0] === owner && dayDuLink(l).phamVi === 'dich_danh').map((l) => l.docName)
    },
    // Test khoá lời hứa riêng tư: route /p/:slug KHÔNG được giải mã Y.Doc.
    // HAI lớp khoá, PHÂN VAI KHÁC NHAU: (1) ném mặc định bắt lời gọi TRẦN,
    // không bọc try/catch riêng — nó văng thẳng ra ngoài, tự làm test đó đỏ
    // ngay, không cần assert riêng; (2) con đếm sống sót qua MỌI catch — đây
    // mới là lớp bắt được lời gọi bị NUỐT trong một try/catch riêng của route
    // (vd một og:description "best-effort, đừng làm sập trang nếu doc thiếu"),
    // vì khi đó ném đã bị chặn lại ở ngay chỗ gọi, status vẫn đúng như kỳ
    // vọng — chỉ còn con đếm là canh được. Hai ca cụ thể đã assert
    // `demDocNoiDung() === 0` trên đường 200. Route /p/:slug/:pageId (trang
    // con) THẬT SỰ cần đọc workspace doc nên test của route đó phải tự mở
    // khoá bằng datChoDocTrangCon(true).
    async fetchDocument(name) {
      soLanDocNoiDung += 1
      if (name.includes('/page:')) soLanDocTrangRieng += 1
      if (!choDocTrangCon) throw new Error('route /p/:slug không được đọc nội dung tài liệu')
      return docs.get(name) ?? null
    },
    // Chỉ đọc MỐC, không phải nội dung — nên không tính vào hai con đếm trên.
    // Vẫn tôn trọng `nemKhiDocLink`-style công tắc thì thừa: ca DB hỏng của
    // route con được dựng qua `fetchDocument` ném.
    async fetchDocumentUpdatedAt(name) {
      const moc = docs.moc.get(name)
      return moc === undefined ? null : new Date(moc)
    },
    async upsertNguoiDung(u, now) {
      const cu = nguoiDungMap.get(u.id)
      nguoiDungMap.set(u.id, { id: u.id, email: u.email, role: u.role, taoLuc: cu?.taoLuc ?? now, dangNhapCuoi: now })
    },
    async docNguoiDung(id) {
      return nguoiDungMap.get(id) ?? null
    },
    async ghiJti(jti, hetHan) {
      // ON CONFLICT DO NOTHING của bản Postgres: jti đã có thì KHÔNG ghi đè
      // hetHan, chỉ báo false — cùng ngữ nghĩa "token đã dùng".
      if (jtiDaDung.has(jti)) return false
      jtiDaDung.set(jti, hetHan)
      return true
    },
    async taoThietBiCho(r) {
      userCodeDaThu.push(r.userCode)
      const loi = loiTaoThietBi.shift()
      if (loi !== undefined) throw loi
      for (const t of thietBi.values()) if (t.userCode === r.userCode) throw Object.assign(new Error('user_code trùng'), { code: '23505' })
      thietBi.set(r.deviceHash, { ...r, key: null, keyId: null, keyOwner: null, label: null, daGiao: false })
    },
    async docThietBiCho(userCode, now) {
      for (const t of thietBi.values()) {
        if (t.userCode === userCode && t.hetHan > now) return { deviceHash: t.deviceHash, hostname: t.hostname, daDuyet: t.key !== null || t.daGiao }
      }
      return null
    },
    async duyetThietBiCho(userCode, key, keyId, owner, label, now) {
      for (const t of thietBi.values()) {
        if (t.userCode === userCode && t.hetHan > now && t.key === null && !t.daGiao) {
          t.key = key
          t.keyId = keyId
          t.keyOwner = owner
          t.label = label
          // GREATEST(het_han, now + grace) of the Postgres version.
          t.hetHan = new Date(Math.max(t.hetHan.getTime(), now.getTime() + GIA_HAN_DUYET_MS))
          return true
        }
      }
      return false
    },
    async layKeyThietBiCho(deviceHash, now) {
      const t = thietBi.get(deviceHash)
      if (t === undefined || t.hetHan <= now) return { trangThai: 'khong-thay' }
      if (t.daGiao) return { trangThai: 'da-giao', label: t.label ?? '' }
      if (t.key === null) return { trangThai: 'cho' }
      // Tombstone, not delete: the row stays (key nulled) so a re-poll can be told
      // that the key already went out — same shape as the Postgres CTE.
      const key = t.key
      t.key = null
      t.daGiao = true
      return { trangThai: 'san_sang', key, label: t.label ?? '', id: t.keyId ?? '' }
    },
    async donThietBiChoHetHan(now) {
      // Mirrors the Postgres sweep: a row approved but never
      // polled (key_id set, daGiao false) also drops its orphaned api_keys row.
      let n = 0
      for (const [h, t] of thietBi) {
        if (t.hetHan > now) continue
        if (t.keyId !== null && t.keyOwner !== null && !t.daGiao) {
          const idx = keys.findIndex((k) => k.username === t.keyOwner && k.id === t.keyId)
          if (idx !== -1) keys.splice(idx, 1)
        }
        thietBi.delete(h)
        n++
      }
      return n
    },
    async demLinkCongKhai(owner) {
      return links.filter((l) => l.docName.split('/')[0] === owner).length
    },
    async sumFileBytes(owner) {
      return files.filter((f) => f.owner === owner).reduce((tong, f) => tong + f.bytes, 0)
    },
  }
  return {
    keys,
    slots,
    thietBi,
    loiTaoThietBi,
    userCodeDaThu,
    datPing,
    links,
    docs,
    files,
    nguoiDungMap,
    jtiDaDung,
    datNemKhiDocLink,
    datChoDocTrangCon,
    demDocNoiDung: () => soLanDocNoiDung,
    demDocTrangRieng: () => soLanDocTrangRieng,
    db: db as unknown as Db,
  }
}

/**
 * Seed workspace doc của một owner — nguồn sự thật về cây trang ở server.
 * Chép từ publicLinks.test.ts (file đó test route JSON `/api/public/doc/:slug/:pageId`
 * dựng trên cùng `docCayTrang`; ở đây cần lại để test vỏ HTML của cùng cây).
 */
function seedWorkspace(
  db: ReturnType<typeof fakeDb>,
  owner: string,
  pages: { id: string; title?: string; icon?: string; parentId?: string; deletedAt?: string }[],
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
    map.set(p.id, entry)
  }
  db.docs.set(`${owner}/workspace`, Y.encodeStateAsUpdate(doc))
}

let dir: string
let db: ReturnType<typeof fakeDb>
let key: string

function taoAppVoi(xacMinhDangNhap: XacMinhDangNhap | null = ssoGia, now?: () => number, envThem: Record<string, string> = {}) {
  const config = loadConfig({
    NOTIONRAY_DUBBING: '1',
    ...envThem,
    BASE_URL: 'https://notes.example.com',
    SSO_JWKS_URL: 'https://id.example.com/api/auth/jwks',
    SSO_ISSUER: 'https://id.example.com',
    SSO_AUDIENCE: 'https://id.example.com',
    DATA_DIR: dir,
    DATABASE_URL: 'postgres://unused',
    PUBLIC_SHELL_PATH: './public.html',
  })
  return buildApp({ db: db.db, config, xacMinhDangNhap, telegram: null, ...(now !== undefined ? { now } : {}) })
}
const taoApp = taoAppVoi

const auth = () => ({ Authorization: `Bearer ${key}` })

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nt-app-'))
  db = fakeDb()
  // Cache cây sống ở cấp MODULE — không dọn thì ca sau nhận cây của ca trước.
  xoaCacheCay()
  key = (await createKeyDb(db.db, 'leo', 'test', new Date())).key
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('bearer auth', () => {
  it('thiếu/sai key → 401 cho cả hai prefix', async () => {
    const app = taoApp()
    for (const path of ['/api/state', '/api/snapshots']) {
      const res = await app.request(path, { headers: { Authorization: 'Bearer nk:leo:' + '0'.repeat(64) } })
      expect(res.status).toBe(401)
    }
  })
  // Key ĐÚNG nhưng thiếu tiền tố `Bearer ` (hoặc viết thường)
  // vẫn 401 — middleware không được đoán scheme, key trần trong header không phải Bearer.
  it('key đúng nhưng Authorization không có tiền tố "Bearer " → 401', async () => {
    const app = taoApp()
    const { key } = await createKeyDb(db.db, 'leo', 'test', new Date())
    expect((await app.request('/api/state', { headers: { Authorization: `Bearer ${key}` } })).status).not.toBe(401)
    for (const header of [key, `bearer ${key}`, `Basic ${key}`, `Bearer${key}`]) {
      expect((await app.request('/api/state', { headers: { Authorization: header } })).status, header).toBe(401)
    }
  })
})

describe('GET /api/state (legacy, chỉ-đọc)', () => {
  it('không có state.json → 404 empty', async () => {
    const app = taoApp()
    expect((await app.request('/api/state', { headers: auth() })).status).toBe(404)
  })
  it('có fixture state.json trên đĩa → trả về state với rev 0, writerDeviceId null', async () => {
    const userDir = join(dir, 'users', 'leo')
    mkdirSync(userDir, { recursive: true })
    const state = { version: 2, pages: [], activePageId: null }
    writeFileSync(join(userDir, 'state.json'), JSON.stringify(state), 'utf8')
    const app = taoApp()
    const res = await app.request('/api/state', { headers: auth() })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ state, rev: 0, writerDeviceId: null })
  })

  it('state.json hỏng → 500 kèm mã corrupt-legacy-state, phân biệt được với 404 "không có dữ liệu"', async () => {
    const userDir = join(dir, 'users', 'leo')
    mkdirSync(userDir, { recursive: true })
    writeFileSync(join(userDir, 'state.json'), '{ hỏng', 'utf8')
    const loi = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const res = await taoApp().request('/api/state', { headers: auth() })
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual({ error: 'corrupt-legacy-state' })
    } finally {
      loi.mockRestore()
    }
  })
})

describe('snapshots qua HTTP (fake Db, slot cố định)', () => {
  const data = new TextEncoder().encode(JSON.stringify({ nhan: 1 }))

  it('liệt kê slot, rồi liệt kê metadata tài liệu trong slot (không kèm nội dung)', async () => {
    db.slots.push({ kind: 'daily', name: '2026-08-01', docs: [{ docName: 'leo/page:1', data }] })
    const app = taoApp()
    const list = (await (await app.request('/api/snapshots', { headers: auth() })).json()) as {
      snapshots: { kind: string; name: string }[]
    }
    expect(list.snapshots).toEqual([{ kind: 'daily', name: '2026-08-01' }])

    const snap = await app.request('/api/snapshots/daily/2026-08-01', { headers: auth() })
    const body = (await snap.json()) as {
      name: string
      kind: string
      docs: { docName: string; bytes: number; takenAt: string }[]
    }
    expect(body.docs).toEqual([
      { docName: 'leo/page:1', bytes: data.length, takenAt: '2026-08-01T00:00:00.000Z' },
    ])
    // Nội dung KHÔNG đi kèm danh sách — nếu không, một slot vài chục trang là
    // vài chục megabyte base64 dựng trọn trong RAM trước khi gửi.
    expect(JSON.stringify(body)).not.toContain('dataBase64')
  })

  it('?doc=<tên> trả đúng một tài liệu kèm nội dung base64', async () => {
    db.slots.push({ kind: 'daily', name: '2026-08-01', docs: [{ docName: 'leo/page:1', data }] })
    const app = taoApp()
    const res = await app.request('/api/snapshots/daily/2026-08-01?doc=leo/page:1', { headers: auth() })
    expect(await res.json()).toEqual({
      name: '2026-08-01',
      kind: 'daily',
      docName: 'leo/page:1',
      dataBase64: Buffer.from(data).toString('base64'),
    })
  })

  it('không thấy và không đọc được snapshot của người khác', async () => {
    db.slots.push({ kind: 'daily', name: '2026-08-01', docs: [{ docName: 'mai/page:rieng-tu', data }] })
    const app = taoApp()
    const list = (await (await app.request('/api/snapshots', { headers: auth() })).json()) as {
      snapshots: unknown[]
    }
    expect(list.snapshots).toEqual([])
    const listDocs = await app.request('/api/snapshots/daily/2026-08-01', { headers: auth() })
    expect(((await listDocs.json()) as { docs: unknown[] }).docs).toEqual([])
    const doc = await app.request('/api/snapshots/daily/2026-08-01?doc=mai/page:rieng-tu', { headers: auth() })
    expect(doc.status).toBe(404)
  })

  it('kind lạ hoặc slot không tồn tại → 404 / mảng rỗng', async () => {
    const app = taoApp()
    expect((await app.request('/api/snapshots/weekly/x', { headers: auth() })).status).toBe(404)
    const res = await app.request('/api/snapshots/daily/khong-co', { headers: auth() })
    expect(((await res.json()) as { docs: unknown[] }).docs).toEqual([])
  })
})

describe('snapshots theo trang — GET /api/snapshots/trang/:pageId', () => {
  const a = new Uint8Array([1, 2])
  const b = new Uint8Array([3])

  it('liệt kê mọi bản của đúng trang, mới nhất trước, kèm bytes + hash, KHÔNG kèm data', async () => {
    db.slots.push({ kind: 'hourly', name: '2026-08-01T10', docs: [{ docName: 'leo/page:p1', data: a }, { docName: 'leo/page:p2', data: b }] })
    db.slots.push({ kind: 'daily', name: '2026-08-01', docs: [{ docName: 'leo/page:p1', data: a }] })
    db.slots.push({ kind: 'hourly', name: '2026-08-01T11', docs: [{ docName: 'leo/page:p1', data: b }] })
    const res = await taoApp().request('/api/snapshots/trang/p1', { headers: auth() })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { moc: { kind: string; name: string; bytes: number; hash: string; takenAt: string }[] }
    expect(body.moc.map((m) => m.name)).toEqual(['2026-08-01T11', '2026-08-01', '2026-08-01T10'])
    expect(body.moc[0]).toMatchObject({ kind: 'hourly', bytes: 1 })
    expect(body.moc[1].hash).toBe(body.moc[2].hash)
    expect(JSON.stringify(body)).not.toContain('dataBase64')
  })

  it('trang chưa có bản nào → 200 { moc: [] }, không phải 404', async () => {
    const res = await taoApp().request('/api/snapshots/trang/chua-co', { headers: auth() })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ moc: [] })
  })

  it('không thấy bản của người khác', async () => {
    db.slots.push({ kind: 'daily', name: '2026-08-01', docs: [{ docName: 'mai/page:p1', data: a }] })
    const res = await taoApp().request('/api/snapshots/trang/p1', { headers: auth() })
    expect(await res.json()).toEqual({ moc: [] })
    const mot = await taoApp().request('/api/snapshots/trang/p1/daily/2026-08-01', { headers: auth() })
    expect(mot.status).toBe(404)
  })

  it('pageId sai định dạng → 400 invalid_page_id (cả hai route)', async () => {
    const app = taoApp()
    const r1 = await app.request('/api/snapshots/trang/a%2Fb', { headers: auth() })
    expect(r1.status).toBe(400)
    expect(await r1.json()).toEqual({ error: 'invalid_page_id' })
    const r2 = await app.request(`/api/snapshots/trang/${'x'.repeat(65)}/daily/2026-08-01`, { headers: auth() })
    expect(r2.status).toBe(400)
  })

  it('tải một bản: dataBase64 giải mã đúng byte đã seed; kind lạ → 404; thiếu Bearer → 401', async () => {
    db.slots.push({ kind: 'daily', name: '2026-08-01', docs: [{ docName: 'leo/page:p1', data: a }] })
    const app = taoApp()
    const res = await app.request('/api/snapshots/trang/p1/daily/2026-08-01', { headers: auth() })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { kind: string; name: string; dataBase64: string }
    expect(body.kind).toBe('daily')
    expect(body.name).toBe('2026-08-01')
    expect(Array.from(Buffer.from(body.dataBase64, 'base64'))).toEqual([1, 2])
    expect((await app.request('/api/snapshots/trang/p1/weekly/2026-08-01', { headers: auth() })).status).toBe(404)
    expect((await app.request('/api/snapshots/trang/p1')).status).toBe(401)
    // `hourly` qua route theo trang — mutant siết `kind` về chỉ 'daily' phải đỏ ở đây.
    db.slots.push({ kind: 'hourly', name: '2026-08-01T10', docs: [{ docName: 'leo/page:p1', data: a }] })
    const gio = await app.request('/api/snapshots/trang/p1/hourly/2026-08-01T10', { headers: auth() })
    expect(gio.status).toBe(200)
    expect(((await gio.json()) as { kind: string }).kind).toBe('hourly')
  })

  it('route mới KHÔNG che route cũ /api/snapshots/:kind/:name', async () => {
    db.slots.push({ kind: 'hourly', name: '2026-08-01T10', docs: [{ docName: 'leo/page:p1', data: a }] })
    const res = await taoApp().request('/api/snapshots/hourly/2026-08-01T10', { headers: auth() })
    const body = (await res.json()) as { docs: { docName: string }[] }
    expect(body.docs.map((d) => d.docName)).toEqual(['leo/page:p1'])
  })
})

describe('POST /api/keys — cấp key phụ bằng bearer', () => {
  it('không header Authorization → 401', async () => {
    const app = taoApp()
    expect((await app.request('/api/keys', { method: 'POST' })).status).toBe(401)
  })
  it('bearer hợp lệ → 200, key mới dùng được để gọi route khác', async () => {
    const app = taoApp()
    const res = await app.request('/api/keys', {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'laptop' }),
    })
    expect(res.status).toBe(200)
    const { key: rawKey } = (await res.json()) as { key: string }
    expect((await app.request('/api/state', { headers: { Authorization: `Bearer ${rawKey}` } })).status).toBe(404) // 404 empty = auth qua
  })
  it('label dài 500 ký tự → lưu bản đã cắt còn 100', async () => {
    const app = taoApp()
    const res = await app.request('/api/keys', {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'l'.repeat(500) }),
    })
    expect(res.status).toBe(200)
    expect((await res.json() as { label: string }).label).toHaveLength(100)
    const listado = await db.db.listApiKeys('leo')
    expect(listado.at(-1)?.label).toHaveLength(100)
  })

  // A hand-made label matching an auto shape would be rotated
  // like an auto key at the cap (NHAN_KEY_TU_DONG_RE), contradicting the
  // docblock promise that hand keys are never touched. Reject at creation.
  it('label trùng khuôn tự động ("Máy YYYY-MM-DD" hoặc "MCP <máy> YYYY-MM-DD") → 400 nhan-tu-dong, không tạo key', async () => {
    const app = taoApp()
    for (const label of ['Máy 2026-09-20', 'MCP laptop-1 2026-09-20']) {
      const res = await app.request('/api/keys', {
        method: 'POST',
        headers: { ...auth(), 'content-type': 'application/json' },
        body: JSON.stringify({ label }),
      })
      expect(res.status, label).toBe(400)
      expect(await res.json()).toMatchObject({ error: 'nhan-tu-dong' })
    }
    expect(await db.db.listApiKeys('leo')).toHaveLength(1) // chỉ key seed ở beforeEach
  })
  it('label KHÔNG khớp trọn khuôn tự động (thiếu/thừa phần) vẫn tạo được bình thường', async () => {
    const app = taoApp()
    for (const label of ['Máy 2026-09-20 (cty)', 'máy 2026-09-20', 'MCP 2026-09-20']) {
      const res = await app.request('/api/keys', {
        method: 'POST',
        headers: { ...auth(), 'content-type': 'application/json' },
        body: JSON.stringify({ label }),
      })
      expect(res.status, label).toBe(200)
    }
  })

  // `verifyKeyDb` gọi `db.hasApiKey`, một SELECT có điều kiện, KHÔNG đọc lại
  // toàn bộ danh sách key — không trần thì một bearer key hợp lệ tự cấp vô hạn key phụ, mỗi
  // key một dòng trong `api_keys` — vô trần là số dòng phình không giới hạn
  // theo thời gian, không cần khai thác gì thêm ngoài chính bearer key đang có.
  it('đã đủ 20 key (trần TRAN_KEY_MOI_USER) → 409 qua-tran-key, không cấp thêm', async () => {
    const app = taoApp()
    // beforeEach đã seed 1 key ('test') cho 'leo' — cấp thêm 19 để chạm trần 20.
    for (let i = 0; i < 19; i++) await createKeyDb(db.db, 'leo', `may-${i}`, new Date())
    expect(await db.db.listApiKeys('leo')).toHaveLength(20)
    const res = await app.request('/api/keys', {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'may thu 21' }),
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'qua-tran-key', tran: 20 })
    expect(await db.db.listApiKeys('leo')).toHaveLength(20)
  })
})

describe('GET /api/keys', () => {
  it('không header Authorization → 401', async () => {
    const app = taoApp()
    expect((await app.request('/api/keys')).status).toBe(401)
  })
  it('bearer hợp lệ → 200 kèm danh sách key của đúng username', async () => {
    const app = taoApp()
    // Key của user KHÁC — không được lọt vào danh sách của 'leo'.
    await createKeyDb(db.db, 'mai', 'điện thoại của mai', new Date())
    const res = await app.request('/api/keys', { headers: auth() })
    expect(res.status).toBe(200)
    const { keys } = (await res.json()) as { keys: { label: string }[] }
    expect(keys.some((k) => k.label === 'test')).toBe(true) // key seed ở beforeEach
    expect(keys.some((k) => k.label === 'điện thoại của mai')).toBe(false)
  })
})

describe('DELETE /api/keys/:id', () => {
  it('không header Authorization → 401', async () => {
    const app = taoApp()
    expect((await app.request('/api/keys/abc', { method: 'DELETE' })).status).toBe(401)
  })
  it('bearer hợp lệ: xoá đúng id → 200 và key cũ hết dùng được; xoá lại id đã xoá → 404', async () => {
    const app = taoApp()
    const create = await app.request('/api/keys', {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json' },
      body: JSON.stringify({ label: 'laptop' }),
    })
    const { key: rawKey, id } = (await create.json()) as { key: string; id: string }
    const del = await app.request(`/api/keys/${id}`, { method: 'DELETE', headers: auth() })
    expect(del.status).toBe(200)
    expect((await app.request('/api/state', { headers: { Authorization: `Bearer ${rawKey}` } })).status).toBe(401)
    const delLai = await app.request(`/api/keys/${id}`, { method: 'DELETE', headers: auth() })
    expect(delLai.status).toBe(404)
  })
})

describe('SSO exchange + me', () => {
  // `/api/sso/me` đếm trần trang từ workspace doc (`demTrangSong`) — đây là
  // route đã xác thực, được phép đọc nội dung; lưới "route /p/ không đọc doc"
  // của fake không nhắm vào nó.
  beforeEach(() => db.datChoDocTrangCon(true))
  const danhTinh: DanhTinhNgoai = {
    id: 'Ab3xYz9Qw8Er7Ty6Ui5Op4As3Df2Gh1J', email: 'leo@x.vn', role: 'admin',
    jti: 'j-1', hetHan: new Date(Date.now() + 300_000),
  }
  // `taoAppVoi` (bí danh `taoApp`) đã nhận `xacMinhDangNhap` làm tham số đầu — dùng
  // thẳng nó, không dựng thêm một hàm bọc trùng lặp.
  const appSso = (xacMinh: XacMinhDangNhap = async () => danhTinh) => taoAppVoi(xacMinh)

  it('token hợp lệ → cấp key nk:<id>:hex, role, upsert nguoi_dung; key dùng được ngay', async () => {
    const app = appSso()
    const res = await app.request('/api/sso/exchange', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }),
    })
    expect(res.status).toBe(200)
    // Response mang API key sống (bí mật ngang mật
    // khẩu, xem docblock saoChepKey ở SyncSection.tsx); thiếu no-store thì một
    // proxy/browser cache trung gian có thể giữ lại body này.
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = await res.json() as { apiKey: string; apiKeyId: string; label: string; role: string }
    expect(body.apiKey).toMatch(new RegExp(`^nk:${danhTinh.id}:[0-9a-f]{64}$`))
    expect(body.role).toBe('admin')
    expect(body.label).toMatch(/^Máy /)
    const me = await app.request('/api/sso/me', { headers: { Authorization: `Bearer ${body.apiKey}` } })
    expect(me.status).toBe(200)
    expect(await me.json()).toMatchObject({ id: danhTinh.id, email: 'leo@x.vn', role: 'admin', tran: { tepMb: 200, trang: 500, linkCongKhai: 100, phanHoiMoiForm: 1000 } })
  })

  it('cùng jti lần hai → 401, không cấp key', async () => {
    const app = appSso()
    const goi = () => app.request('/api/sso/exchange', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }),
    })
    expect((await goi()).status).toBe(200)
    const res = await goi()
    expect(res.status).toBe(401)
    const than = await res.json() as { message: string; lyDo?: string }
    expect(than.message).toContain('already used')
    expect(than.lyDo).toBe('da-dung')
  })

  it('xacMinhDangNhap ném LoiXacMinh → 401 kèm thông điệp tiếng Việt; lỗi khác → 500', async () => {
    // Cả hai nhánh đều log (route console.warn ở nhánh LoiSso, Hono
    // errorHandler mặc định console.error ở nhánh 500) — chặn lại để output
    // test sạch, đúng nếp các test 'X hỏng → 500' khác trong file này.
    const loiWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const loiError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const app401 = appSso(async () => { throw new LoiXacMinh('token_hong', 'x') })
      const r1 = await app401.request('/api/sso/exchange', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }) })
      expect(r1.status).toBe(401)
      expect((await r1.json() as { message: string }).message).toContain('sign-in')
      const app500 = appSso(async () => { throw new Error('jwks down') })
      const r2 = await app500.request('/api/sso/exchange', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }) })
      expect(r2.status).toBe(500)
      // JWKS không liên lạc được KHÔNG phải lỗi của người dùng: 503 + câu bảo
      // "thử lại sau", KHÔNG phải 401 "đăng nhập lại" (họ sẽ bấm lại vô ích);
      // và phải console.error kèm lỗi gốc để người vận hành thấy được nguyên nhân.
      const goc = new TypeError('fetch failed')
      const app503 = appSso(async () => { throw new LoiXacMinh('khong_lien_lac_duoc', 'JWKS', { cause: goc }) })
      const r3 = await app503.request('/api/sso/exchange', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }) })
      expect(r3.status).toBe(503)
      expect((await r3.json() as { message: string }).message).toContain('try again')
      expect(loiError.mock.calls.some((c) => c.includes(goc))).toBe(true)
    } finally {
      loiWarn.mockRestore()
      loiError.mockRestore()
    }
  })

  it('xacMinhDangNhap = null → /api/sso/exchange không tồn tại (404), không có plugin đăng nhập thì lõi không mở route này', async () => {
    const app = taoAppVoi(null)
    const res = await app.request('/api/sso/exchange', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }),
    })
    expect(res.status).toBe(404)
  })

  it('thiếu token / body không JSON → 400', async () => {
    const app = appSso()
    expect((await app.request('/api/sso/exchange', { method: 'POST', body: 'x' })).status).toBe(400)
    expect((await app.request('/api/sso/exchange', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(400)
  })

  // User THƯỜNG không có "Quản lý key" (UI ẩn nút đó với role user), nên 409
  // cứng ở đường exchange khoá cứng họ ngoài sync vĩnh viễn sau đúng 20 lượt
  // đăng nhập, không có đường tự gỡ nào từ UI. Vì vậy đủ trần thì XOAY — thu
  // hồi key CŨ NHẤT rồi vẫn cấp key mới.
  // `POST /api/keys` (route CÓ "Quản lý key" để tự gỡ) vẫn giữ 409.
  //
  // Xoay "bất kỳ key nào cũ nhất" sẽ đụng luôn key CẤP TAY — vd key
  // của một worker tự động đứng yên hàng
  // tháng, luôn thành "cũ nhất" và bị xoay mất LẶNG LẼ, đứt cả tuyến phụ thuộc
  // nó (tuyến phát hành bài). Nên CHỈ xoay key mang đúng nhãn tự động của route
  // này (`Máy YYYY-MM-DD`, xem biến `label` bên dưới); key cấp tay/nhãn khác
  // không bao giờ là ứng viên. Hết ứng viên SSO để xoay (toàn key cấp tay) thì 409
  // — ca cực hiếm, đúng lúc đó cần người có quyền server tự dọn tay.
  it('user đủ 20 key, key CŨ NHẤT là key cấp tay (nhãn không khớp mẫu SSO) → CHỈ xoay key SSO cũ nhất, key cấp tay không bị đụng', async () => {
    const app = appSso()
    await createKeyDb(db.db, danhTinh.id, 'workflow dispatcher', new Date(2026, 0, 1)) // cũ nhất tuyệt đối, cấp TAY
    const nhanSsoCuNhat = 'Máy 2026-01-02'
    for (let i = 0; i < 19; i++) {
      await createKeyDb(db.db, danhTinh.id, `Máy 2026-01-${String(2 + i).padStart(2, '0')}`, new Date(2026, 0, 2 + i))
    }
    expect(await db.db.listApiKeys(danhTinh.id)).toHaveLength(20)
    const res = await app.request('/api/sso/exchange', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }),
    })
    expect(res.status).toBe(200)
    const keysConLai = await db.db.listApiKeys(danhTinh.id)
    expect(keysConLai).toHaveLength(20)
    expect(keysConLai.some((k) => k.label === 'workflow dispatcher')).toBe(true) // KHÔNG bị đụng dù cũ nhất tuyệt đối
    expect(keysConLai.some((k) => k.label === nhanSsoCuNhat)).toBe(false) // key SSO cũ nhất mới là ứng viên bị xoay
  })

  it('user đủ 20 key TOÀN key cấp tay (không nhãn nào khớp mẫu SSO) → 409 qua-tran-key (hết ứng viên xoay), KHÔNG đốt jti', async () => {
    const app = appSso()
    for (let i = 0; i < 20; i++) {
      await createKeyDb(db.db, danhTinh.id, `workflow dispatcher ${i}`, new Date(2026, 0, 1 + i))
    }
    expect(await db.db.listApiKeys(danhTinh.id)).toHaveLength(20)
    const res = await app.request('/api/sso/exchange', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }),
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'qua-tran-key', tran: 20 })
    expect(await db.db.listApiKeys(danhTinh.id)).toHaveLength(20)
    // jti CHƯA bị đốt — token còn dùng được nếu user tự dọn tay rồi thử lại
    // trong 5 phút sống của chính token này.
    expect(await db.db.ghiJti(danhTinh.jti, danhTinh.hetHan)).toBe(true)
  })

  // Nếu `deleteApiKey` (xoay key cũ nhất) chạy TRƯỚC `ghiJti`, một token ĐÃ
  // DÙNG (đồng bộ mạng gửi lại, tab cũ replay...) khi user đang đủ trần sẽ bị
  // xoá MẤT một key SSO cũ nhất trước khi lộ ra 401 "đã dùng lại" — lặp lại vài
  // lần là mất dần key mà không cấp được gì bù lại. Nhánh 409 (hết ứng viên)
  // nằm TRƯỚC ghiJti (không đốt jti oan), còn DELETE thật sự chỉ chạy SAU khi
  // ghiJti xác nhận token còn mới.
  it('user đủ trần, token ĐÃ DÙNG (ghiJti false) → 401, KHÔNG xoá key nào (deleteApiKey dời ra SAU ghiJti)', async () => {
    const app = appSso()
    await createKeyDb(db.db, danhTinh.id, 'Máy 2026-01-01', new Date(2026, 0, 1)) // cũ nhất, ứng viên xoay
    for (let i = 0; i < 19; i++) {
      await createKeyDb(db.db, danhTinh.id, `Máy 2026-01-${String(2 + i).padStart(2, '0')}`, new Date(2026, 0, 2 + i))
    }
    expect(await db.db.listApiKeys(danhTinh.id)).toHaveLength(20)
    // Giả lập token ĐÃ DÙNG: ghi jti trước khi gọi route — `ghiJti` bên trong
    // route sẽ trả `false`, đúng nhánh 401 "đã dùng lại".
    await db.db.ghiJti(danhTinh.jti, danhTinh.hetHan)
    const res = await app.request('/api/sso/exchange', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }),
    })
    expect(res.status).toBe(401)
    const keysConLai = await db.db.listApiKeys(danhTinh.id)
    expect(keysConLai).toHaveLength(20) // KHÔNG mất key nào dù đã tìm ra ứng viên xoay
    expect(keysConLai.some((k) => k.label === 'Máy 2026-01-01')).toBe(true) // ứng viên xoay vẫn còn nguyên
  })

  // `demTrangSong` parse workspace Y.Doc nên có thể ném. Workspace hỏng thì
  // route này (gọi ở MỌI lần mở app) không được 500 câm: 503 + console.error,
  // cùng nếp `/p/:slug` khi doc hỏng. Client (`nguoiDungStore`) giữ cache với 5xx nên nút AI không nháy mất.
  it('/api/sso/me khi workspace doc HỎNG (bytes rác) → 503 kèm thông điệp, có console.error, không 500 câm', async () => {
    const app = appSso()
    const ex = await app.request('/api/sso/exchange', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 't' }),
    })
    const { apiKey } = await ex.json() as { apiKey: string }
    db.docs.set(`${danhTinh.id}/workspace`, new Uint8Array([255, 255, 255, 255, 255]))
    const loiError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const me = await app.request('/api/sso/me', { headers: { Authorization: `Bearer ${apiKey}` } })
      expect(me.status).toBe(503)
      expect((await me.json() as { message: string }).message).toContain('try again')
      expect(loiError).toHaveBeenCalled()
    } finally {
      loiError.mockRestore()
    }
  })

  it('/api/sso/me không bearer → 401; key cũ chưa có nguoi_dung → role user, daDung đếm được', async () => {
    const app = appSso()
    expect((await app.request('/api/sso/me')).status).toBe(401)
    const me = await app.request('/api/sso/me', { headers: auth() })
    expect(await me.json()).toMatchObject({ role: 'user', email: '', daDung: { trang: 0, linkCongKhai: 0, tepMb: 0 } })
  })

  it('/api/me và alias /api/sso/me trả cùng một body; không bearer → cả hai 401', async () => {
    const app = appSso()
    expect((await app.request('/api/me')).status).toBe(401)
    expect((await app.request('/api/sso/me')).status).toBe(401)
    const me = await app.request('/api/me', { headers: auth() })
    const alias = await app.request('/api/sso/me', { headers: auth() })
    expect(me.status).toBe(200)
    expect(alias.status).toBe(200)
    expect(await me.json()).toEqual(await alias.json())
  })

  it('/api/sso/me.dubbing: admin luôn true; user chỉ true khi DUBBING_MO_CHO_USER=1', async () => {
    const tuyenMe = async (app: ReturnType<typeof taoAppVoi>) =>
      (await (await app.request('/api/sso/me', { headers: auth() })).json()) as { dubbing: boolean }

    expect((await tuyenMe(taoAppVoi(ssoGia))).dubbing).toBe(false)
    expect((await tuyenMe(taoAppVoi(ssoGia, undefined, { DUBBING_MO_CHO_USER: '1' }))).dubbing).toBe(true)

    db.nguoiDungMap.set('leo', { id: 'leo', email: 'leo@x.vn', role: 'admin', taoLuc: new Date(), dangNhapCuoi: new Date() })
    expect((await tuyenMe(taoAppVoi(ssoGia))).dubbing).toBe(true)
  })

  it('NOTIONRAY_DUBBING tắt: /api/me luôn dubbing=false, oembed và demo 404; bật thì route sống lại', async () => {
    db.nguoiDungMap.set('leo', { id: 'leo', email: 'leo@x.vn', role: 'admin', taoLuc: new Date(), dangNhapCuoi: new Date() })
    const tat = taoAppVoi(ssoGia, undefined, { NOTIONRAY_DUBBING: '0', DUBBING_MO_CHO_USER: '1' })
    const me = (await (await tat.request('/api/me', { headers: auth() })).json()) as { dubbing: boolean }
    expect(me.dubbing).toBe(false)
    expect((await tat.request('/api/dubbing/oembed?v=dQw4w9WgXcQ', { headers: auth() })).status).toBe(404)
    expect((await tat.request('/api/dubbing/demo')).status).toBe(404)
    expect((await tat.request('/api/dubbing/demo/x')).status).toBe(404)

    const bat = taoAppVoi(ssoGia, undefined, { NOTIONRAY_DUBBING: '1' })
    expect(((await (await bat.request('/api/me', { headers: auth() })).json()) as { dubbing: boolean }).dubbing).toBe(true)
    expect((await bat.request('/api/dubbing/demo')).status).not.toBe(404)
    expect((await bat.request('/api/dubbing/oembed?v=dQw4w9WgXcQ', { headers: auth() })).status).not.toBe(404)
  })
})

// `chiAdmin` chặn AI trong editor cho user thường — hai đường
// TỐN TOKEN LLM không được để free user đốt hạn ngạch của chủ site. Route
// /api/agent/* không có mặt trong app dựng ở đây (taoAppVoi không truyền
// `deps.agent`, xem docblock AppDeps — thiếu bundle chuyển đổi thì nhóm route
// đó không đăng ký) nên ca 403 của nó nằm ở agentApi.test.ts, nơi `agent` đã
// được tiêm đầy đủ; ca dưới đây phủ đúng route LUÔN có mặt: /api/ai/*.
describe('chiAdmin trên /api/ai/*', () => {
  it('key của user thường (chưa có dòng nguoi_dung) → 403 kèm thông điệp tiếng Việt', async () => {
    const app = taoApp()
    const res = await app.request('/api/ai/stream', { method: 'POST', headers: auth() })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'forbidden', message: 'This feature is for administrators only.' })
  })

  it('role user (có dòng nguoi_dung nhưng không phải admin) → 403', async () => {
    db.nguoiDungMap.set('leo', { id: 'leo', email: 'leo@x.vn', role: 'user', taoLuc: new Date(), dangNhapCuoi: new Date() })
    const app = taoApp()
    const res = await app.request('/api/ai/stream', { method: 'POST', headers: auth() })
    expect(res.status).toBe(403)
  })

  it('role admin → đi qua chiAdmin (không còn 403; llm chưa cấu hình nên 503 ai_chua_cau_hinh)', async () => {
    db.nguoiDungMap.set('leo', { id: 'leo', email: 'leo@x.vn', role: 'admin', taoLuc: new Date(), dangNhapCuoi: new Date() })
    const app = taoApp()
    const res = await app.request('/api/ai/stream', { method: 'POST', headers: auth() })
    expect(res.status).not.toBe(403)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'ai_chua_cau_hinh' })
  })
})

describe('GET /api/health', () => {
  it('DB khoẻ + vỏ OK → 200, không cần header auth', async () => {
    const res = await taoAppCoVo().request('/api/health')
    expect(res.status).toBe(200)
    // agentLyDo: null — `taoAppCoVo` không truyền deps `agent`
    // (agent luôn false ở toàn describe này), nên không có lý do bundle nào.
    expect(await res.json()).toEqual({ status: 'ok', db: true, shell: true, agent: false, agentLyDo: null })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('DB không trả lời → 503 chứ không phải 200 kèm cờ', async () => {
    // 503 là điều kiện DUY NHẤT sensor release-smoke đọc được. Trả 200 kèm
    // {db:false} thì probe vẫn xanh và cả finding F2 chưa được vá.
    db.datPing(false)
    const res = await taoAppCoVo().request('/api/health')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ status: 'degraded', db: false, shell: true, agent: false, agentLyDo: null })
  })

  it('vỏ đọc được → shell true', async () => {
    const body = await (await taoAppCoVo().request('/api/health')).json()
    expect(body).toEqual({ status: 'ok', db: true, shell: true, agent: false, agentLyDo: null })
  })

  it('vỏ không đọc được → 503 dù DB vẫn khoẻ', async () => {
    // Đây là cách coupling mới (Node phải biết đường dẫn vỏ) bị bắt ở gate
    // deploy thay vì bởi người nhận link.
    const res = await taoAppCoVo(async () => {
      throw new Error('ENOENT')
    }).request('/api/health')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ status: 'degraded', db: true, shell: false, agent: false, agentLyDo: null })
  })

  it('vỏ đọc được nhưng thiếu </head> → 503 shell:false (renderShell sẽ ném)', async () => {
    // Bắt đúng kịch bản PUBLIC_SHELL_PATH trỏ nhầm sang một file đọc-được-
    // nhưng-không-phải-vỏ: readShell() không ném, nhưng renderShell() sẽ ném
    // vì thiếu mốc </head>. Health phải khớp đúng điều kiện đó chứ không chỉ
    // kiểm "đọc được file".
    const res = await taoAppCoVo(async () => '<html><body>x</body></html>').request('/api/health')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ status: 'degraded', db: true, shell: false, agent: false, agentLyDo: null })
  })

  it('không lộ gì ngoài status, db, shell, agent, agentLyDo', async () => {
    // Endpoint công khai — version/cấu hình/tên bảng đều không được ra ngoài.
    const body = (await (await taoAppCoVo().request('/api/health')).json()) as Record<string, unknown>
    expect(Object.keys(body).sort()).toEqual(['agent', 'agentLyDo', 'db', 'shell', 'status'])
  })
})

const VO_GIA = `<!doctype html>
<html lang="vi">
  <head>
    <meta name="robots" content="noindex" />
    <title>Trang công khai</title>
    <script type="module" src="/assets/public-abc.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`

function taoAppCoVo(readShell: () => Promise<string> = async () => VO_GIA) {
  const config = loadConfig({
    BASE_URL: 'https://notes.example.com',
    SSO_JWKS_URL: 'https://id.example.com/api/auth/jwks',
    SSO_ISSUER: 'https://id.example.com',
    SSO_AUDIENCE: 'https://id.example.com',
    DATA_DIR: dir,
    DATABASE_URL: 'postgres://unused',
    PUBLIC_SHELL_PATH: './public.html',
  })
  return buildApp({ db: db.db, config, xacMinhDangNhap: ssoGia, readShell, telegram: null })
}

describe('GET /p/:slug', () => {
  it('slug có thật → 200 kèm tiêu đề và og do SERVER chèn', async () => {
    db.links.push({
      slug: 'ghi-chu', docName: 'leo/page:p1', title: 'Ghi chú của tôi',
      icon: '📘', createdAt: '2026-08-07T00:00:00.000Z',
    })
    const res = await taoAppCoVo().request('/p/ghi-chu')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>📘 Ghi chú của tôi</title>')
    expect(html).toContain('content="https://notes.example.com/p/ghi-chu"')
    expect(html).toContain('/assets/public-abc.js')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    // Lời hứa riêng tư, khoá bằng CON ĐẾM chứ không bằng việc fake ném: một
    // lời gọi fetchDocument bọc trong try/catch riêng vẫn đi lọt nếu chỉ dựa
    // vào ném, còn con đếm thì không catch nào giấu được.
    expect(db.demDocNoiDung()).toBe(0)
  })

  it('slug không có → 404 và KHÔNG có thẻ og (link chết không có preview)', async () => {
    const res = await taoAppCoVo().request('/p/khong-ton-tai', { headers: { 'Accept-Language': 'vi-VN' } })
    expect(res.status).toBe(404)
    expect(res.headers.get('Vary')).toContain('Accept-Language')
    const html = await res.text()
    expect(html).toContain('Không tìm thấy trang')
    expect(html).not.toContain('og:title')
  })

  it('<html lang> của vỏ theo Accept-Language; thiếu header thì en', async () => {
    const vi = await (await taoAppCoVo().request('/p/khong-ton-tai', { headers: { 'Accept-Language': 'vi-VN' } })).text()
    expect(vi).toContain('<html lang="vi">')
    const en = await (await taoAppCoVo().request('/p/khong-ton-tai')).text()
    expect(en).toContain('<html lang="en">')
  })

  it('không có Accept-Language → vỏ 404 tiếng Anh; ?lang=vi thắng', async () => {
    const en = await (await taoAppCoVo().request('/p/khong-ton-tai')).text()
    expect(en).toContain('<title>Page not found</title>')
    const vi = await (await taoAppCoVo().request('/p/khong-ton-tai?lang=vi')).text()
    expect(vi).toContain('Không tìm thấy trang')
  })

  it('link dich_danh → 200 vỏ với tiêu đề chung, KHÔNG title thật, KHÔNG og, không đọc nội dung — cả route trang con', async () => {
    db.links.push({ slug: 'rieng', docName: 'leo/page:p1', title: 'Bí mật', icon: '🔒', createdAt: '2026-09-15T00:00:00.000Z', phamVi: 'dich_danh' })
    for (const duong of ['/p/rieng', '/p/rieng/c1']) {
      const res = await taoAppCoVo().request(duong, { headers: { 'Accept-Language': 'vi-VN' } })
      expect(res.status).toBe(200)
      const html = await res.text()
      expect(html).toContain('<title>Trang được chia sẻ riêng — NotionRay</title>')
      expect(html).not.toContain('Bí mật')
      expect(html).not.toContain('og:title')
      expect(html).not.toContain('🔒')
      // Bất biến riêng tư ở en: mặc định của bot/unfurl, đúng đối tượng cần chặn.
      const resEn = await taoAppCoVo().request(duong)
      expect(resEn.status).toBe(200)
      expect(resEn.headers.get('Vary')).toContain('Accept-Language')
      const htmlEn = await resEn.text()
      expect(htmlEn).toContain('<title>Privately shared page — NotionRay</title>')
      expect(htmlEn).not.toContain('Bí mật')
      expect(htmlEn).not.toContain('🔒')
      expect(htmlEn).not.toContain('og:title')
    }
    expect(db.demDocNoiDung()).toBe(0)
  })

  it('DB ném → 503, KHÁC hẳn 404, và không lộ chi tiết lỗi', async () => {
    db.datNemKhiDocLink(true)
    const res = await taoAppCoVo().request('/p/ghi-chu')
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('DB im lặng')
  })

  it('không đọc được vỏ → 503 kèm HTML tự chứa, không tham chiếu asset', async () => {
    const res = await taoAppCoVo(async () => {
      throw new Error('ENOENT')
    }).request('/p/ghi-chu')
    expect(res.status).toBe(503)
    expect(await res.text()).not.toContain('/assets/')
  })

  it('vỏ thiếu </head> → 503 kèm HTML tự chứa, không phải 500 trần', async () => {
    // renderShell ném khi vỏ thiếu </head>. Hai lời gọi renderShell trong route
    // này (404 và 200) phải nằm trong try — nếu không, lỗi rơi xuống handler
    // mặc định của Hono thành 500 trần thay vì 503 HTML_LOI_TOI_GIAN như 2 nhánh 503 kia.
    db.links.push({
      slug: 'ghi-chu', docName: 'leo/page:p1', title: 'Ghi chú của tôi',
      icon: null, createdAt: '2026-08-07T00:00:00.000Z',
    })
    const res = await taoAppCoVo(async () => '<html><body>x</body></html>').request('/p/ghi-chu')
    expect(res.status).toBe(503)
    const html = await res.text()
    expect(html).not.toContain('/assets/')
  })

  it('HEAD được phục vụ — trình unfurl thường gửi HEAD trước GET', async () => {
    db.links.push({
      slug: 'ghi-chu', docName: 'leo/page:p1', title: 'Ghi chú của tôi',
      icon: null, createdAt: '2026-08-07T00:00:00.000Z',
    })
    const res = await taoAppCoVo().request('/p/ghi-chu', { method: 'HEAD' })
    expect(res.status).toBe(200)
  })

  it('slug có dấu / ở cuối vẫn ra trang, KHÔNG phải 404 text trần', async () => {
    // Hono chạy strict routing (mặc định) nên '/p/ghi-chu/' không khớp
    // '/p/:slug'. Trước khi /p/* đi qua Node, Caddy khớp `path /p/*` theo TIỀN
    // TỐ nên dạng này mở được bình thường — đổi sang Node mà không đăng ký
    // thêm đường này là làm hỏng một hình dạng URL đang chạy tốt, và hỏng theo
    // kiểu tệ nhất: 404 text trần, không vỏ, không og, SPA không bao giờ chạy.
    // publicSlug.ts CỐ Ý chấp nhận dạng này (có test riêng), nhưng test đó chỉ
    // gọi hàm thuần nên nó vẫn xanh trong khi tầng định tuyến đã hỏng.
    db.links.push({
      slug: 'ghi-chu', docName: 'leo/page:p1', title: 'Ghi chú của tôi',
      icon: null, createdAt: '2026-08-07T00:00:00.000Z',
    })
    const res = await taoAppCoVo().request('/p/ghi-chu/')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>Ghi chú của tôi</title>')
    // og:url giữ dạng chuẩn KHÔNG có dấu / ở cuối, để hai hình dạng URL không
    // sinh ra hai bản ghi khác nhau ở phía trình unfurl.
    expect(html).toContain('content="https://notes.example.com/p/ghi-chu"')
    expect(db.demDocNoiDung()).toBe(0)
  })

  it('slug có dấu / ở cuối mà link đã chết → 404 kèm vỏ, vẫn không có og', async () => {
    const res = await taoAppCoVo().request('/p/khong-ton-tai/', { headers: { 'Accept-Language': 'vi-VN' } })
    expect(res.status).toBe(404)
    const html = await res.text()
    expect(html).toContain('Không tìm thấy trang')
    expect(html).not.toContain('og:title')
  })
})

describe('GET /p/:slug/:pageId — vỏ HTML trang con', () => {
  // F2. `datChoDocTrangCon(true)` nới khoá cho CẢ workspace doc lẫn doc nội
  // dung trang, nên lưới "vỏ HTML không bao giờ đọc nội dung" — thứ route
  // /p/:slug có và được khoá bằng con đếm — biến mất trên route con. Con đếm
  // riêng này dựng lại vế đó: vỏ cần cây (workspace doc), không bao giờ cần
  // nội dung trang. Nếu ai thêm og:description "best-effort" đọc page doc, ca
  // này đỏ kể cả khi lời gọi đó nuốt lỗi và status vẫn 200.
  it('KHÔNG đọc doc nội dung của trang nào — chỉ workspace doc', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [
      { id: 'goc', title: 'Sổ tay' },
      { id: 'con', title: 'Chương 1', parentId: 'goc' },
    ])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/p/so-tay/con')
    expect(res.status).toBe(200)
    expect(db.demDocTrangRieng()).toBe(0)
  })

  // Cùng luật với route JSON, qua CHUNG hàm `quyetDinhDocTrang`. Trước đây vỏ
  // tính quyền độc lập bằng sentinel `title === null` nên gốc trong thùng rác
  // vẫn nhận 200 + og:title thật — đúng thứ trình unfurl đọc — trong khi JSON
  // đã 404. Hai route nói hai điều khác nhau về cùng một trang.
  it('gốc bị xoá mềm → 404 và KHÔNG rò tiêu đề vào vỏ', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [
      { id: 'goc', title: 'Sổ tay', deletedAt: '2026-08-08T00:00:00.000Z' },
      { id: 'con', title: 'TUYETMATCHUONG1', parentId: 'goc' },
    ])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/p/so-tay/con')
    expect(res.status).toBe(404)
    expect(await res.text()).not.toContain('TUYETMATCHUONG1')
  })

  it('gốc bị xoá mềm → chính URL trang GỐC cũng 404, không còn og:title', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [
      { id: 'goc', title: 'Sổ tay', deletedAt: '2026-08-08T00:00:00.000Z' },
    ])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/p/so-tay/goc')
    expect(res.status).toBe(404)
    expect(await res.text()).not.toContain('og:title')
  })

  it('trả 200 kèm title và og:title của TRANG CON', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [
      { id: 'goc', title: 'Sổ tay' },
      { id: 'con', title: 'Chương 1', parentId: 'goc' },
    ])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/p/so-tay/con')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>Chương 1</title>')
    expect(html).toContain('og:title')
  })

  // Trang con có link riêng cắt nhánh cây công
  // khai — vỏ HTML qua slug tổ tiên không được khoe title/og:title của nó (đúng
  // thứ trình unfurl đọc), phải cùng quyết định với route JSON (404).
  it('trang con có link dich_danh → qua slug tổ tiên là 404 vỏ, KHÔNG title thật, KHÔNG og:title; cả cháu dưới nó', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [
      { id: 'goc', title: 'Sổ tay' },
      { id: 'rieng', title: 'Lương thưởng', parentId: 'goc' },
      { id: 'chau', title: 'Bảng lương Q3', parentId: 'rieng' },
    ])
    db.links.push({ slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null, createdAt: '2026-08-08T00:00:00.000Z' })
    db.links.push({ slug: 'hr', docName: 'leo/page:rieng', title: 'Lương thưởng', icon: '🔒', createdAt: '2026-09-15T00:00:00.000Z', phamVi: 'dich_danh' })
    for (const duong of ['/p/so-tay/rieng', '/p/so-tay/chau']) {
      const res = await app.request(duong)
      expect(res.status).toBe(404)
      const html = await res.text()
      expect(html).not.toContain('Lương thưởng')
      expect(html).not.toContain('Bảng lương Q3')
      expect(html).not.toContain('og:title')
    }
  })

  it('dạng có dấu / ở cuối vẫn ra trang con, og:url giữ dạng chuẩn KHÔNG có / cuối', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [
      { id: 'goc', title: 'Sổ tay' },
      { id: 'con', title: 'Chương 1', parentId: 'goc' },
    ])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/p/so-tay/con/')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>Chương 1</title>')
    expect(html).toContain('content="https://notes.example.com/p/so-tay/con"')
  })

  it('trang ngoài cây → 404 nhưng vẫn là vỏ HTML (SPA chạy được), không text trần', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [{ id: 'goc', title: 'Sổ tay' }, { id: 'ngoai', title: 'Riêng' }])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/p/so-tay/ngoai')
    expect(res.status).toBe(404)
    const html = await res.text()
    expect(html).toContain('<title>')
    expect(html).not.toContain('og:title')
  })

  it('không rò tiêu đề trang ngoài cây vào vỏ HTML', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [
      { id: 'goc', title: 'Sổ tay' },
      { id: 'ngoai', title: 'TUYETMATKHONGDUOCLO' },
    ])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    expect(await (await app.request('/p/so-tay/ngoai')).text()).not.toContain('TUYETMATKHONGDUOCLO')
  })

  it('slug không tồn tại → 404 vỏ HTML', async () => {
    expect((await taoAppCoVo().request('/p/bia/con')).status).toBe(404)
  })

  // HỒI QUY: trangConCongKhai phải bọc readPublicLinkBySlug, fetchDocument và
  // docCayTrang — nếu để ném trần, DB blip trên route con này rơi xuống 500
  // trần của Hono (không vỏ, không header, cacheable) thay vì cùng nếp 503
  // HTML_LOI_TOI_GIAN mà route cha (/p/:slug) có.
  it('DB ném khi đọc link → 503 HTML tự chứa, KHÔNG phải 500 trần (cùng nếp với /p/:slug)', async () => {
    const app = taoAppCoVo()
    db.datNemKhiDocLink(true)
    const res = await app.request('/p/so-tay/con')
    expect(res.status).toBe(503)
    const html = await res.text()
    expect(html).not.toContain('/assets/')
    expect(html).not.toContain('DB im lặng')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('workspace doc hỏng bytes (docCayTrang ném) → 503 HTML tự chứa, KHÔNG phải 500 trần', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    // Bytes không phải update Yjs hợp lệ — Y.applyUpdate bên trong docCayTrang
    // ném "Unexpected end of array" thay vì trả về cây rỗng.
    db.docs.set('leo/workspace', new Uint8Array([255, 255, 255, 255, 255]))
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/p/so-tay/con')
    expect(res.status).toBe(503)
    const html = await res.text()
    expect(html).not.toContain('/assets/')
  })

  // HỒI QUY: route JSON chị em (publicLinks.ts:140) luôn cho đọc trang GỐC dù
  // workspace doc chưa kịp đồng bộ lên server — vỏ HTML phải nói cùng một điều,
  // nếu không chủ trang vừa bật chia sẻ sẽ thấy chính link của mình là 404.
  it('trang GỐC luôn đọc được dù workspace doc chưa tồn tại', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    // CỐ Ý không seedWorkspace — mô phỏng workspace doc chưa đồng bộ lên server.
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: '📗',
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const res = await app.request('/p/so-tay/goc')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>📗 Sổ tay</title>')
    expect(html).toContain('og:title')
  })

  it('/p/:slug và /p/:slug/:rootPageId thống nhất cùng một <title>', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [{ id: 'goc', title: 'Sổ tay' }])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: '📗',
      createdAt: '2026-08-08T00:00:00.000Z',
    })
    const htmlGoc = await (await app.request('/p/so-tay')).text()
    const htmlRoot = await (await app.request('/p/so-tay/goc')).text()
    expect(htmlGoc).toContain('<title>📗 Sổ tay</title>')
    expect(htmlRoot).toContain('<title>📗 Sổ tay</title>')
  })

  // F1: chế độ form không lộ cây con — đối chứng trực tiếp với ca 200 đầu
  // describe này (cùng seed, chỉ khác `cheDo`).
  it('cheDo = form → vỏ HTML trang con 404 dù con nằm trong cây', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [
      { id: 'goc', title: 'Sổ tay' },
      { id: 'con', title: 'Chương 1', parentId: 'goc' },
    ])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: null,
      createdAt: '2026-08-08T00:00:00.000Z', cheDo: 'form',
    })
    const res = await app.request('/p/so-tay/con')
    expect(res.status).toBe(404)
  })

  // Lớp JSON đã có ca này (publicLinks.test); vỏ HTML phải nói cùng
  // một điều — URL 2-segment của form là 404 VÔ ĐIỀU KIỆN, kể cả khi pageId
  // trùng chính rootPageId (đối chứng: link `trang` ở ca "trang GỐC luôn đọc
  // được" phía trên trả 200 cho đúng URL này). Không og, không title thật.
  it('cheDo = form → /p/:slug/:rootPageId cũng 404 dù trỏ về CHÍNH gốc', async () => {
    const app = taoAppCoVo()
    db.datChoDocTrangCon(true)
    seedWorkspace(db, 'leo', [{ id: 'goc', title: 'Sổ tay' }])
    db.links.push({
      slug: 'so-tay', docName: 'leo/page:goc', title: 'Sổ tay', icon: '📗',
      createdAt: '2026-08-08T00:00:00.000Z', cheDo: 'form',
    })
    const res = await app.request('/p/so-tay/goc')
    expect(res.status).toBe(404)
    const html = await res.text()
    expect(html).not.toContain('Sổ tay')
    expect(html).not.toContain('og:title')
    // Đối chứng cùng seed: URL 1-segment của form vẫn 200 kèm title.
    const goc = await app.request('/p/so-tay')
    expect(goc.status).toBe(200)
    expect(await goc.text()).toContain('<title>📗 Sổ tay</title>')
  })
})

describe('rate limit đường công khai vô danh', () => {
  const xff = (ip: string) => ({ headers: { 'X-Forwarded-For': ip } })
  // Số lượt phải đốt để chắc chắn đã chạm trần. Chỉ dùng cho các ca CẦN một
  // request bị chặn; ca khoá trần ngay dưới đây cố ý viết thẳng số 300.
  const DU_DE_CHAM_TRAN = 300

  it('vượt 300 request/phút từ một IP → 429 kèm Retry-After', async () => {
    // 300 chứ không phải 60: một lượt xem trang kéo theo nhiều request, và vài
    // người cùng văn phòng sau CGNAT ăn chung một xô.
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    for (let i = 0; i < 300; i += 1) {
      const res = await app.request('/p/khong-ton-tai', xff('203.0.113.9'))
      // Điều đang đo là ĐƯỢC ĐI QUA, không phải mã cụ thể: slug không có trong
      // fake Db nên route trả 404, còn nếu cwd chạy test không đọc được
      // ./public.html thì trả 503 — cả hai đều nghĩa là request đã tới handler.
      expect(res.status).not.toBe(429)
    }
    const res = await app.request('/p/khong-ton-tai', xff('203.0.113.9'))
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
  })

  it('/p/* và /api/public/doc/* dùng CHUNG một xô (một lượt xem tốn 2 request)', async () => {
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) {
      await app.request('/p/khong-ton-tai', xff('203.0.113.9'))
    }
    // Cùng khách, cùng cửa sổ — lời gọi API của trang phải nằm cùng xô với vỏ HTML.
    expect((await app.request('/api/public/doc/khong-ton-tai', xff('203.0.113.9'))).status).toBe(429)
  })

  it('chạm trần trên /p/ trả TRANG có hình thức, kèm Retry-After', async () => {
    // Người xem gõ vào /p/ là người thật đang mở trình duyệt — trả một dòng
    // chữ trần trông như trang hỏng, không như một thông báo có chủ ý.
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    const xffVi = { headers: { ...xff('198.51.100.7').headers, 'Accept-Language': 'vi-VN' } }
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) {
      await app.request('/p/khong-ton-tai', xff('198.51.100.7'))
    }
    const res = await app.request('/p/khong-ton-tai', xffVi)
    expect(res.status).toBe(429)
    expect(res.headers.get('Content-Type')).toContain('text/html')
    expect(res.headers.get('Retry-After')).toBe('60')
    expect(await res.text()).toContain('Đang có quá nhiều lượt xem')
  })

  it('trang 429 theo Accept-Language: vi có header, en khi thiếu', async () => {
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) {
      await app.request('/p/khong-ton-tai', xff('198.51.100.9'))
    }
    const en = await app.request('/p/khong-ton-tai', xff('198.51.100.9'))
    expect(en.status).toBe(429)
    expect(en.headers.get('Vary')).toContain('Accept-Language')
    expect(await en.text()).toContain('Too many visitors right now')
    const vi = await app.request('/p/khong-ton-tai', { headers: { ...xff('198.51.100.9').headers, 'Accept-Language': 'vi-VN' } })
    expect(await vi.text()).toContain('Đang có quá nhiều lượt xem')
  })

  it('chạm trần trên /api/public/doc/ vẫn trả text thuần — đó là API', async () => {
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) {
      await app.request('/api/public/doc/khong-ton-tai', xff('198.51.100.8'))
    }
    const res = await app.request('/api/public/doc/khong-ton-tai', xff('198.51.100.8'))
    expect(res.status).toBe(429)
    expect(res.headers.get('Content-Type')).not.toContain('text/html')
    expect(await res.text()).not.toContain('<html')
  })

  it('XFF bịa ở đầu không né được trần', async () => {
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) {
      await app.request('/p/khong-ton-tai', xff(`10.0.0.${i}, 203.0.113.9`))
    }
    expect((await app.request('/p/khong-ton-tai', xff('192.0.2.99, 203.0.113.9'))).status).toBe(429)
  })

  it('/api/health KHÔNG bị áp trần — uptime monitor không được tự chuốc 429', async () => {
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    for (let i = 0; i < 100; i += 1) {
      const res = await app.request('/api/health', xff('203.0.113.9'))
      // Assert theo ĐÚNG thứ đang đo: "không bị chặn". Mã cụ thể (200 hay 503)
      // phụ thuộc việc đọc được ./public.html ở cwd chạy test — đó là chuyện của
      // describe 'GET /api/health', đừng buộc test này vào nó.
      expect(res.status).not.toBe(429)
    }
  })

  it('/api/state (đã xác thực) KHÔNG bị áp trần — client tự đồng bộ không tự khoá mình', async () => {
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    for (let i = 0; i < 100; i += 1) {
      const res = await app.request('/api/state', { headers: { ...auth(), 'X-Forwarded-For': '203.0.113.9' } })
      expect(res.status).not.toBe(429)
    }
  })

  it('dấu / ở cuối không né được trần — matcher /p/* phải phủ cả biến thể có slash', async () => {
    // Nếu ai đó đổi app.use('/p/*', ...) thành app.use('/p/:slug', ...), dạng
    // có dấu / cuối sẽ lách qua middleware rate limit dù vẫn khớp route (xem
    // test 'slug có dấu / ở cuối...' phía trên) — test này khoá matcher lại.
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) {
      await app.request('/p/khong-ton-tai', xff('203.0.113.9'))
    }
    const res = await app.request('/p/khong-ton-tai/', xff('203.0.113.9'))
    expect(res.status).toBe(429)
  })

  it('POST /api/sso/exchange cũng vô danh → chung trần, 429 sau khi vượt', async () => {
    // Đường đổi token lấy key KHÔNG có bearer (đó chính là lý do nó tồn tại) —
    // cùng bán kính lộ thiên với /p/* và /api/public/doc/*, phải chung một xô.
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    const goi = () => app.request('/api/sso/exchange', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Forwarded-For': '198.51.100.99' },
      body: JSON.stringify({ token: 't' }),
    })
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) {
      // ssoGia ném ngay khi được gọi (test này không đi qua SSO thật) — điều
      // đang đo là ĐƯỢC ĐI QUA middleware trần, không phải mã cụ thể của lỗi
      // SSO phía sau, cùng nếp với các ca /p/* phía trên.
      expect((await goi()).status).not.toBe(429)
    }
    const res = await goi()
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
    expect(res.headers.get('Content-Type')).not.toContain('text/html')
  })

  // Both device-login endpoints are anonymous (the CLI has no key yet) and
  // share the public bucket — a lost `app.use` for either one would silently
  // hand an attacker an unmetered user-code oracle.
  it('POST /api/device/start và /api/device/poll vô danh → chung trần, 429 sau khi vượt', async () => {
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    const goi = (path: string, body: unknown) => app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Forwarded-For': '198.51.100.98' },
      body: JSON.stringify(body),
    })
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) {
      // half start, half poll: the two must burn the SAME bucket
      const res = i % 2 === 0 ? await goi('/api/device/start', { hostname: 'x' }) : await goi('/api/device/poll', { deviceCode: 'f'.repeat(64) })
      expect(res.status).not.toBe(429)
    }
    for (const [path, body] of [['/api/device/start', { hostname: 'x' }], ['/api/device/poll', { deviceCode: 'f'.repeat(64) }]] as const) {
      const res = await goi(path, body)
      expect(res.status, path).toBe(429)
      expect(res.headers.get('Retry-After')).toBe('60')
      expect(res.headers.get('Content-Type')).not.toContain('text/html')
    }
  })

  // Approve is no longer admin-only: every signed-in account can call it, so it is
  // metered like the other two device endpoints instead of being an unmetered
  // user-code oracle for any account holder.
  it('POST /api/device/approve cũng chung trần công khai → 429 sau khi vượt', async () => {
    const app = taoAppVoi(ssoGia, () => 1_000_000)
    const goi = () => app.request('/api/device/approve', {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json', 'X-Forwarded-For': '198.51.100.97' },
      body: JSON.stringify({ userCode: 'ZZZZ-ZZZZ' }),
    })
    for (let i = 0; i < DU_DE_CHAM_TRAN; i += 1) expect((await goi()).status).toBe(404)
    const res = await goi()
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
  })
})

describe('device login (/api/device/*)', () => {
  const json = (body: unknown, headers: Record<string, string> = {}) => ({
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  })
  const start = async (app: ReturnType<typeof taoApp>, hostname: unknown = 'LEO-PC') => {
    const res = await app.request('/api/device/start', json({ hostname }))
    expect(res.status).toBe(200)
    // deviceCode redeems into a live key — same no-store invariant as /api/sso/exchange (see app.ts).
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    return (await res.json()) as { deviceCode: string; userCode: string; hetHanSauMs: number }
  }
  beforeEach(() => {
    db.nguoiDungMap.set('leo', { id: 'leo', email: 'leo@x.vn', role: 'admin', taoLuc: new Date(), dangNhapCuoi: new Date() })
  })

  it('start: returns a 64-hex device code, an XXXX-XXXX user code and 10-minute TTL; stores only the hash', async () => {
    const app = taoApp()
    const b = await start(app)
    expect(b.deviceCode).toMatch(/^[0-9a-f]{64}$/)
    expect(b.userCode).toMatch(/^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/)
    expect(b.hetHanSauMs).toBe(10 * 60 * 1000)
    expect(db.thietBi.has(b.deviceCode)).toBe(false)
    expect([...db.thietBi.values()][0]).toMatchObject({ userCode: b.userCode, hostname: 'LEO-PC', key: null })
  })
  it('start: hostname is sanitised; garbage body still starts (hostname optional)', async () => {
    const app = taoApp()
    await start(app, 'má y!!')
    expect([...db.thietBi.values()][0].hostname).toBe('my')
    const res = await app.request('/api/device/start', { method: 'POST', body: 'not json' })
    expect(res.status).toBe(200)
  })
  it('poll: "cho" before approve, key exactly once after, then 410 da-giao naming the label; approve after delivery → 409', async () => {
    const app = taoApp()
    const b = await start(app)
    expect(await (await app.request('/api/device/poll', json({ deviceCode: b.deviceCode }))).json()).toEqual({ trangThai: 'cho' })
    const ok = await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))
    expect(ok.status).toBe(200)
    expect(await ok.json()).toMatchObject({ ok: true, label: expect.stringMatching(/^MCP LEO-PC \d{4}-\d{2}-\d{2}$/) })
    const lan1 = await app.request('/api/device/poll', json({ deviceCode: b.deviceCode }))
    // clone() must run before the body stream is consumed — Response.clone()
    // throws "Body has already been consumed" once .json() below has read it.
    const lan1Clone = lan1.clone()
    const body = (await lan1.json()) as { trangThai: string; key: string; label: string }
    expect(body.trangThai).toBe('san_sang')
    expect(body.key).toMatch(/^nk:leo:[0-9a-f]{64}$/)
    // the response body carries a live key — same no-store invariant as /api/sso/exchange (see app.ts).
    expect(lan1.headers.get('Cache-Control')).toBe('no-store')
    // the delivered key is a real api_keys row usable as Bearer
    const me = await app.request('/api/keys', { headers: { Authorization: `Bearer ${body.key}` } })
    expect(me.status).toBe(200)
    expect((await lan1Clone.json()).label).toBe(body.label)
    // The row is a tombstone now (key nulled, label kept): a re-poll — the first
    // response never reached the CLI — must say WHICH key went out, not 404, so
    // the user can revoke it instead of leaving an orphan `MCP …` key behind.
    const lan2 = await app.request('/api/device/poll', json({ deviceCode: b.deviceCode }))
    expect(lan2.status).toBe(410)
    const loi = (await lan2.json()) as { error: string; message: string }
    expect(loi.error).toBe('da-giao')
    expect(loi.message).toContain(`"${body.label}"`)
    expect(loi.message).toContain('Manage keys')
    expect([...db.thietBi.values()][0]).toMatchObject({ key: null, label: body.label, daGiao: true })
    // approve on the tombstone → 409, no second key minted
    const lai = await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))
    expect(lai.status).toBe(409)
    expect(await lai.json()).toMatchObject({ error: 'da-duyet' })
    expect(db.keys.filter((k) => k.username === 'leo')).toHaveLength(2) // seed + the delivered one
  })
  it('poll: unknown or malformed device code → 404', async () => {
    const app = taoApp()
    expect((await app.request('/api/device/poll', json({ deviceCode: 'f'.repeat(64) }))).status).toBe(404)
    expect((await app.request('/api/device/poll', json({ deviceCode: 'zzz' }))).status).toBe(404)
    expect((await app.request('/api/device/poll', json({}))).status).toBe(404)
  })
  it('poll: past the 10-minute TTL without approve → 404 khong-thay-ma', async () => {
    let t = Date.parse('2026-09-19T10:00:00Z')
    const app = taoAppVoi(ssoGia, () => t)
    const b = await start(app)
    t += 10 * 60 * 1000 - 1
    expect(await (await app.request('/api/device/poll', json({ deviceCode: b.deviceCode }))).json()).toEqual({ trangThai: 'cho' })
    t += 2
    const res = await app.request('/api/device/poll', json({ deviceCode: b.deviceCode }))
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ error: 'khong-thay-ma' })
  })
  it('approve in the last second of the TTL: the key is still pollable up to 60 s later (approve extends het_han)', async () => {
    // Without the grace the browser says "đã cấp" while the CLI, polling 2 s
    // later, gets 404 — the key sits orphaned in api_keys.
    let t = Date.parse('2026-09-19T10:00:00Z')
    const app = taoAppVoi(ssoGia, () => t)
    const b = await start(app)
    t += 10 * 60 * 1000 - 1000
    expect((await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))).status).toBe(200)
    t += 1000 + 30_000
    const res = await app.request('/api/device/poll', json({ deviceCode: b.deviceCode }))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ trangThai: 'san_sang', key: expect.stringMatching(/^nk:leo:/) })
  })
  it('start: user_code collision (23505) is retried with a fresh code; any other DB error → 500 on the first attempt', async () => {
    const app = taoApp()
    db.loiTaoThietBi.push(Object.assign(new Error('duplicate key'), { code: '23505' }))
    const b = await start(app)
    expect(db.userCodeDaThu).toHaveLength(2)
    expect(db.userCodeDaThu[0]).not.toBe(db.userCodeDaThu[1])
    expect(b.userCode).toBe(db.userCodeDaThu[1])
    db.userCodeDaThu.length = 0
    db.loiTaoThietBi.push(new Error('connection reset'))
    const loiError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const res = await app.request('/api/device/start', json({ hostname: 'x' }))
      expect(res.status).toBe(500)
    } finally {
      loiError.mockRestore()
    }
    expect(db.userCodeDaThu).toHaveLength(1)
  })
  it('approve: needs bearer (401); a non-admin user approves and the key belongs to that user', async () => {
    const app = taoApp()
    const b = await start(app)
    expect((await app.request('/api/device/approve', json({ userCode: b.userCode }))).status).toBe(401)
    db.nguoiDungMap.set('leo', { id: 'leo', email: 'leo@x.vn', role: 'user', taoLuc: new Date(), dangNhapCuoi: new Date() })
    const res = await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, label: expect.stringMatching(/^MCP LEO-PC /) })
    const poll = await (await app.request('/api/device/poll', json({ deviceCode: b.deviceCode }))).json()
    expect(poll).toMatchObject({ trangThai: 'san_sang', key: expect.stringMatching(/^nk:leo:/) })
    expect(db.keys.filter((k) => k.username === 'leo')).toHaveLength(2) // seed key + the new one
    // The id lets the app revoke this key itself on "Disable sync".
    const moi = db.keys.find((k) => k.username === 'leo' && k.label.startsWith('MCP LEO-PC '))
    expect(poll.id).toBe(moi?.id)
    // Approving as a role=user account mints a role=user key: admin-only routes stay closed.
    const res403 = await app.request('/api/ai/stream', { method: 'POST', headers: { Authorization: `Bearer ${poll.key}` } })
    expect(res403.status).toBe(403)
  })
  it('approve: unknown/expired code → 404 khong-thay-ma; second approve → 409 da-duyet', async () => {
    let t = Date.parse('2026-09-19T10:00:00Z')
    const app = taoAppVoi(ssoGia, () => t)
    const b = await start(app)
    expect((await app.request('/api/device/approve', json({ userCode: 'ZZZZ-ZZZZ' }, auth()))).status).toBe(404)
    expect((await app.request('/api/device/approve', json({ userCode: 'lowercase' }, auth()))).status).toBe(404)
    expect((await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))).status).toBe(200)
    const lai = await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))
    expect(lai.status).toBe(409)
    expect(await lai.json()).toMatchObject({ error: 'da-duyet' })
    const c = await start(app)
    t += 10 * 60 * 1000 + 1
    expect((await app.request('/api/device/approve', json({ userCode: c.userCode }, auth()))).status).toBe(404)
  })
  it('approve at the 20-key cap rotates the OLDEST auto-labelled key across both shapes (Máy … and MCP …), never a hand-made one', async () => {
    const app = taoApp()
    // seed key 'test' exists; add 16 hand-made (older than every auto key) + 3
    // auto keys inserted OUT of date order so "oldest" means created_at, not
    // insertion order or label shape.
    for (let i = 0; i < 16; i++) await createKeyDb(db.db, 'leo', `tay ${i}`, new Date('2025-12-01T00:00:00Z'))
    await createKeyDb(db.db, 'leo', 'Máy 2026-03-01', new Date('2026-03-01T00:00:00Z'))
    const { id: idCu } = await createKeyDb(db.db, 'leo', 'MCP old-pc 2026-01-02', new Date('2026-01-02T00:00:00Z'))
    await createKeyDb(db.db, 'leo', 'Máy 2026-02-01', new Date('2026-02-01T00:00:00Z'))
    expect(db.keys.filter((k) => k.username === 'leo')).toHaveLength(20)
    const b = await start(app)
    expect((await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))).status).toBe(200)
    const con = db.keys.filter((k) => k.username === 'leo')
    expect(con).toHaveLength(20)
    expect(con.some((k) => k.id === idCu)).toBe(false)
    expect(con.filter((k) => k.label.startsWith('Máy ')).map((k) => k.label).sort()).toEqual(['Máy 2026-02-01', 'Máy 2026-03-01'])
    expect(con.filter((k) => k.label.startsWith('tay ')).length).toBe(16)
  })
  it('approve at the cap with only hand-made keys → 409 qua-tran-key, nothing created', async () => {
    const app = taoApp()
    for (let i = 0; i < 19; i++) await createKeyDb(db.db, 'leo', `tay ${i}`, new Date())
    const b = await start(app)
    const res = await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'qua-tran-key', tran: 20 })
    expect(db.keys.filter((k) => k.username === 'leo')).toHaveLength(20)
    expect(await (await app.request('/api/device/poll', json({ deviceCode: b.deviceCode }))).json()).toEqual({ trangThai: 'cho' })
  })
  it('approve at the cap with a "Máy YYYY-MM-DD" key as the only auto key rotates it (NHAN_KEY_TU_DONG_RE covers both shapes)', async () => {
    const app = taoApp()
    for (let i = 0; i < 18; i++) await createKeyDb(db.db, 'leo', `tay ${i}`, new Date())
    const { id: idMay } = await createKeyDb(db.db, 'leo', 'Máy 2026-01-01', new Date('2026-01-01T00:00:00Z'))
    const b = await start(app)
    expect((await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))).status).toBe(200)
    expect(db.keys.some((k) => k.id === idMay)).toBe(false)
  })
  // Losing the race in duyetThietBiCho (row claimed by a concurrent approve
  // between the cap check and the UPDATE) must NOT cost the user the rotation
  // candidate: deleting it BEFORE confirming the approve would lose both the
  // candidate and (as rollback) the freshly minted key, leaving the user one
  // key short with nothing minted.
  it('approve at the cap losing the race in duyetThietBiCho: rotation candidate survives, minted key is rolled back (no net key loss)', async () => {
    const app = taoApp()
    for (let i = 0; i < 18; i++) await createKeyDb(db.db, 'leo', `tay ${i}`, new Date('2025-12-01T00:00:00Z'))
    const { id: idCu } = await createKeyDb(db.db, 'leo', 'Máy 2026-01-01', new Date('2026-01-01T00:00:00Z'))
    expect(db.keys.filter((k) => k.username === 'leo')).toHaveLength(20)
    const b = await start(app)
    const spy = vi.spyOn(db.db, 'duyetThietBiCho').mockResolvedValueOnce(false)
    try {
      const res = await app.request('/api/device/approve', json({ userCode: b.userCode }, auth()))
      expect(res.status).toBe(409)
      expect(await res.json()).toMatchObject({ error: 'da-duyet' })
    } finally {
      spy.mockRestore()
    }
    const con = db.keys.filter((k) => k.username === 'leo')
    expect(con).toHaveLength(20)
    expect(con.some((k) => k.id === idCu)).toBe(true) // rotation candidate untouched by the lost race
  })
  // A code approved but never polled (CLI killed after the
  // browser click) leaves a live api_keys row nobody can reach; the hourly
  // sweep (donThietBiChoHetHan) must reclaim it once the mailbox row expires.
  it('approved-but-never-polled row: donThietBiChoHetHan reclaims the orphaned key once it expires; a delivered key is never touched', async () => {
    let t = Date.parse('2026-09-20T10:00:00Z')
    const app = taoAppVoi(ssoGia, () => t)
    // Mồ côi: approve rồi KHÔNG bao giờ poll.
    const orphan = await start(app, 'orphan-pc')
    const okOrphan = await app.request('/api/device/approve', json({ userCode: orphan.userCode }, auth()))
    expect(okOrphan.status).toBe(200)
    // Đã giao: approve rồi poll ngay — không được đụng tới key này.
    const delivered = await start(app, 'delivered-pc')
    expect((await app.request('/api/device/approve', json({ userCode: delivered.userCode }, auth()))).status).toBe(200)
    const polled = await app.request('/api/device/poll', json({ deviceCode: delivered.deviceCode }))
    const { key: deliveredKey } = (await polled.json()) as { key: string }
    const soKeyTruocKhiDon = db.keys.filter((k) => k.username === 'leo').length // seed + mồ côi + đã giao = 3
    t += TUOI_THIET_BI_MS + GIA_HAN_DUYET_MS + 1
    const soDon = await db.db.donThietBiChoHetHan(new Date(t))
    expect(soDon).toBe(2) // cả hai hàng thiet_bi_cho hết hạn
    expect(db.keys.filter((k) => k.username === 'leo')).toHaveLength(soKeyTruocKhiDon - 1) // chỉ mất key mồ côi
    // Key đã giao vẫn dùng được như Bearer bình thường.
    expect((await app.request('/api/keys', { headers: { Authorization: `Bearer ${deliveredKey}` } })).status).toBe(200)
  })
  // A browser SSO login must NEVER revoke another
  // machine's MCP key. An MCP key is minted once and then left alone, so if it were
  // a rotation candidate it would almost always be the oldest auto key and get
  // revoked by an unrelated login — `Máy` keys are self-replenishing, MCP keys are not.
  it('/api/sso/exchange at the cap with an "MCP …" key as the only auto key → 409 qua-tran-key, MCP key untouched', async () => {
    const danhTinh: DanhTinhNgoai = { id: 'leo', email: 'leo@x.vn', role: 'admin', jti: 'j-mcp', hetHan: new Date(Date.now() + 300_000) }
    const app = taoAppVoi(async () => danhTinh)
    for (let i = 0; i < 18; i++) await createKeyDb(db.db, 'leo', `tay ${i}`, new Date())
    const { id: idMcp } = await createKeyDb(db.db, 'leo', 'MCP old-pc 2026-01-02', new Date('2026-01-02T00:00:00Z'))
    expect(db.keys.filter((k) => k.username === 'leo')).toHaveLength(20)
    const res = await app.request('/api/sso/exchange', json({ token: 't' }))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ error: 'qua-tran-key', tran: 20 })
    expect(db.keys.some((k) => k.id === idMcp)).toBe(true)
    expect(db.keys.filter((k) => k.username === 'leo')).toHaveLength(20)
  })
})

describe('CORS cho /api/*', () => {
  const origin = 'https://app.example.com'
  const taoAppCors = () => taoAppVoi(ssoGia, undefined, { CORS_ORIGINS: origin })

  it('preflight từ origin trong danh sách → 204, không cho credentials', async () => {
    const res = await taoAppCors().request('/api/me', {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
    })
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin)
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Authorization')
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBeNull()
  })
  it('GET có key → 200 kèm ACAO', async () => {
    const res = await taoAppCors().request('/api/keys', { headers: { ...auth(), Origin: origin } })
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin)
  })
  it('GET không key → 401 vẫn kèm ACAO để trình duyệt đọc được lỗi', async () => {
    const res = await taoAppCors().request('/api/me', { headers: { Origin: origin } })
    expect(res.status).toBe(401)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin)
  })
  it('origin ngoài danh sách → không ACAO', async () => {
    const res = await taoAppCors().request('/api/me', { headers: { ...auth(), Origin: 'https://evil.example.net' } })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
  it('ngoài /api/* không có CORS', async () => {
    const res = await taoAppCors().request('/p/khong-co', {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' },
    })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
  it('không đặt CORS_ORIGINS → giữ hành vi cũ, không mở gì', async () => {
    const res = await taoApp().request('/api/me', {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'GET' },
    })
    expect(res.status).not.toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
})
