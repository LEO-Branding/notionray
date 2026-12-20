import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as Y from 'yjs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from './app.js'
import { loadConfig } from './config.js'
import { LOI_QUET_TREO, type Db } from './db.js'
import { createKeyDb } from './keyAuth.js'
import { workspaceDocName } from './orphanGc.js'

/** Trần tệp dùng trong test này — khớp `TRAN_TEP_MB_MOI_USER` truyền cho `taoApp()`. */
const TRAN_TEP_MB = 1
const MAX_OWNER_BYTES = TRAN_TEP_MB * 1024 * 1024
/** Trần hệ thống dùng trong test này — khớp TRAN_TEP_MB_HE_THONG truyền cho `taoApp()`. */
const MAX_HE_THONG_BYTES = 2 * 1024 * 1024

const ssoGia = async (): Promise<never> => {
  throw new Error('test này không đi qua SSO')
}

/** Copy của `workspaceState` trong orphanGc.test.ts (không có helper dùng chung).
 *  `thung-rac` luôn được gán `deletedAt` — dùng để dựng ca "trang trong thùng
 *  rác vẫn tính là sống" (`song` khớp GC, không khớp UI thùng rác). */
function workspaceState(pageIds: string[]): Uint8Array {
  const doc = new Y.Doc()
  const pages = doc.getMap('pages')
  doc.transact(() => {
    for (const id of pageIds) {
      const entry = new Y.Map<unknown>()
      entry.set('title', `Trang ${id}`)
      entry.set('order', 0)
      entry.set('createdAt', '2026-08-01T00:00:00.000Z')
      if (id === 'thung-rac') entry.set('deletedAt', '2026-09-20T00:00:00.000Z')
      pages.set(id, entry)
    }
  })
  const update = Y.encodeStateAsUpdate(doc)
  doc.destroy()
  return update
}

/**
 * Fake Db tối giản cho route files — cùng khuôn fake của app.test.ts (chỉ
 * implement method mà đường test này gọi: keyAuth cho bearer + method file).
 */
function fakeDb() {
  const keys: { username: string; hash: string }[] = []
  const files: {
    id: string
    owner: string
    mime: string
    name: string
    size: number
    data: Uint8Array
    sha256: string | null
    createdAt?: Date
    lastSeenAt?: Date
  }[] = []
  const refs: { fileId: string; owner: string; pageId: string; videoId: string | null; giong: string | null }[] = []
  /** Mọi lượt gọi `danhDauDaThay` — đường dedupe phải bump `last_seen_at`. */
  const daThay: { ids: string[]; luc: Date }[] = []
  // Vai trò global cho test (không phân biệt theo owner tra cứu) — đủ dùng vì
  // mỗi test chỉ cần một user admin. `let` + getter/setter bên dưới để test
  // gán `db.role = 'admin'` đổi được giá trị closure này.
  let role: 'admin' | 'user' | null = null
  /** Vai trò theo từng username, ưu tiên hơn `role` — cho ca admin gọi thay mặt user thường. */
  const roles = new Map<string, 'admin' | 'user'>()
  const tasks = new Map<string, { username: string; trangThai: 'dang_chay' | 'xong' | 'loi'; loi?: string }>()
  const db = {
    async hasApiKey(username: string, hash: string) {
      return keys.some((k) => k.username === username && k.hash === hash)
    },
    async insertApiKey(username: string, _id: string, hash: string) {
      keys.push({ username, hash })
    },
    // Không có dòng nguoi_dung nào trong test này trừ khi `role` được set —
    // kiemTran (tran.ts) phải áp trần như user thường khi tra cứu trả null
    // (key cấp trước SSO).
    async docNguoiDung(username?: string) {
      const rieng = username === undefined ? undefined : roles.get(username)
      if (rieng !== undefined) return { role: rieng }
      return role === null ? null : { role }
    },
    async layChuTask(id: string) {
      const t = tasks.get(id)
      return t ? { username: t.username, trangThai: t.trangThai } : null
    },
    async layTask(username: string, id: string) {
      const t = tasks.get(id)
      return t && t.username === username ? { id, trangThai: t.trangThai, loi: t.loi ?? null } : null
    },
    async insertFile(id: string, owner: string, mime: string, name: string, data: Uint8Array, sha256: string | null) {
      files.push({ id, owner, mime, name, size: data.byteLength, data, sha256 })
    },
    async readFile(id: string) {
      const f = files.find((x) => x.id === id)
      return f ? { mime: f.mime, name: f.name, data: f.data } : null
    },
    async sumFileBytes(owner: string) {
      return files.filter((f) => f.owner === owner).reduce((s, f) => s + f.size, 0)
    },
    async timFileTheoHash(owner: string, sha256: string) {
      const f = files.find((x) => x.owner === owner && x.sha256 === sha256)
      return f ? { id: f.id, name: f.name, mime: f.mime, size: f.size } : null
    },
    async sumFileBytesToanBo() {
      return files.reduce((s, f) => s + f.size, 0)
    },
    async danhDauDaThay(ids: string[], luc: Date) {
      daThay.push({ ids, luc })
      for (const f of files) if (ids.includes(f.id)) f.lastSeenAt = luc
    },
    async layFileAudio(owner: string) {
      return files
        .filter((f) => f.owner === owner && f.mime.startsWith('audio/'))
        .map((f) => ({
          id: f.id,
          name: f.name,
          mime: f.mime,
          size: f.size,
          sha256: f.sha256,
          createdAt: f.createdAt ?? new Date(0),
          lastSeenAt: f.lastSeenAt ?? new Date(0),
          refs: refs
            .filter((r) => r.fileId === f.id)
            .map((r) => ({ pageId: r.pageId, videoId: r.videoId, giong: r.giong })),
        }))
    },
    async xoaFiles(owner: string, ids: string[]) {
      const daXoa: string[] = []
      for (const id of ids) {
        const idx = files.findIndex((f) => f.id === id && f.owner === owner)
        if (idx !== -1) {
          files.splice(idx, 1)
          daXoa.push(id)
        }
      }
      // Cascade — cùng ngữ nghĩa ON DELETE CASCADE của file_refs thật.
      for (let i = refs.length - 1; i >= 0; i -= 1) {
        if (daXoa.includes(refs[i].fileId)) refs.splice(i, 1)
      }
      return daXoa
    },
    async fetchDocument(name: string) {
      return name === workspaceDocName('leo') ? workspaceState(['p1', 'thung-rac']) : null
    },
  }
  return {
    files,
    refs,
    daThay,
    roles,
    tasks,
    get role() {
      return role
    },
    set role(v: 'admin' | 'user' | null) {
      role = v
    },
    db: db as unknown as Db,
  }
}

let dir: string
let db: ReturnType<typeof fakeDb>
let key: string

function taoApp() {
  const config = loadConfig({
    BASE_URL: 'https://notes.example.com',
    SSO_JWKS_URL: 'https://id.example.com/api/auth/jwks',
    SSO_ISSUER: 'https://id.example.com',
    SSO_AUDIENCE: 'https://id.example.com',
    DATA_DIR: dir,
    DATABASE_URL: 'postgres://unused',
    PUBLIC_SHELL_PATH: './public.html',
    TRAN_TEP_MB_MOI_USER: String(TRAN_TEP_MB),
    TRAN_TRANG_MOI_USER: '500',
    TRAN_LINK_CONG_KHAI_MOI_USER: '100',
    TRAN_TEP_MB_HE_THONG: '2',
  })
  return buildApp({ db: db.db, config, xacMinhDangNhap: ssoGia, telegram: null })
}

const auth = () => ({ Authorization: `Bearer ${key}` })
const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

const audio = (id: string, owner: string) => ({
  id, owner, mime: 'audio/mp4', name: `${id}.m4a`, size: 3, data: pngBytes, sha256: null,
  createdAt: new Date('2026-09-20T00:00:00Z'), lastSeenAt: new Date('2026-09-21T00:00:00Z'),
})
const img = (id: string, owner: string) => ({ ...audio(id, owner), mime: 'image/png', name: `${id}.png` })
const keyCua = async (user: string) => ({ Authorization: `Bearer ${(await createKeyDb(db.db, user, 'test', new Date())).key}` })

function postFile(
  app: ReturnType<typeof taoApp>,
  body: BodyInit,
  contentType: string,
  name = 'ảnh.png',
  headers: Record<string, string> = auth(),
) {
  return app.request(`/api/files?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': contentType },
    body,
  })
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nt-files-'))
  db = fakeDb()
  key = (await createKeyDb(db.db, 'leo', 'test', new Date())).key
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('POST /api/files', () => {
  it('không bearer → 401, không lưu gì', async () => {
    const res = await taoApp().request('/api/files', { method: 'POST', body: pngBytes })
    expect(res.status).toBe(401)
    expect(db.files).toHaveLength(0)
  })

  it('có bearer → 201 với url dạng /api/files/<id 32 ký tự base64url>, ghi owner đúng', async () => {
    const res = await postFile(taoApp(), pngBytes, 'image/png')
    expect(res.status).toBe(201)
    const body = (await res.json()) as { id: string; url: string; name: string; mime: string; size: number }
    expect(body.url).toMatch(/^\/api\/files\/[A-Za-z0-9_-]{32}$/)
    expect(body).toMatchObject({ name: 'ảnh.png', mime: 'image/png', size: pngBytes.byteLength })
    expect(db.files[0]).toMatchObject({ owner: 'leo', mime: 'image/png' })
  })

  it('body rỗng → 400', async () => {
    const res = await postFile(taoApp(), new Uint8Array(0), 'image/png')
    expect(res.status).toBe(400)
  })

  it('mime nguy hiểm (text/html, image/svg+xml) bị hạ xuống application/octet-stream NGAY LÚC GHI', async () => {
    // Lá chắn XSS: file phục vụ same-origin với app (localStorage đang giữ
    // apiKey) — html/svg được echo đúng mime là đường chạy script. Lọc lúc GHI
    // để một hàng cũ trong DB không bao giờ trở nên nguy hiểm khi route đổi.
    const app = taoApp()
    // Bytes khác nhau mỗi vòng lặp — nếu trùng bytes, lượt thứ hai sẽ trúng
    // dedupe (trả 200 hàng cũ) thay vì thật sự ghi mới nên không kiểm được lọc
    // mime độc lập cho từng lượt.
    for (const [i, mime] of ['text/html', 'image/svg+xml'].entries()) {
      const res = await postFile(app, new Uint8Array([...pngBytes, i]), mime, 'x.bin')
      expect(res.status).toBe(201)
      expect(((await res.json()) as { mime: string }).mime).toBe('application/octet-stream')
    }
    expect(db.files).toHaveLength(2)
    expect(db.files.every((f) => f.mime === 'application/octet-stream')).toBe(true)
  })

  it('đúng BẰNG quota (used + size == MAX) vẫn được phép — trần dùng >, không phải >=', async () => {
    db.files.push({
      id: 'x'.repeat(32),
      owner: 'leo',
      mime: 'application/octet-stream',
      name: 'to.bin',
      size: MAX_OWNER_BYTES - pngBytes.byteLength,
      data: new Uint8Array(0),
      sha256: null,
    })
    const res = await postFile(taoApp(), pngBytes, 'image/png')
    expect(res.status).toBe(201)
  })

  it('vượt quota owner → 413 kèm thông điệp tiếng Việt, không lưu', async () => {
    db.files.push({
      id: 'x'.repeat(32),
      owner: 'leo',
      mime: 'application/octet-stream',
      name: 'to.bin',
      size: MAX_OWNER_BYTES - 3,
      data: new Uint8Array(0),
      sha256: null,
    })
    const res = await postFile(taoApp(), pngBytes, 'image/png')
    expect(res.status).toBe(413)
    const body = (await res.json()) as { message: string }
    expect(body.message).toMatch(/1 MB per account/)
    expect(db.files).toHaveLength(1)
  })
})

describe('POST /api/files — dedupe sha256 + trần hệ thống', () => {
  it('lần đầu 201; cùng byte cùng owner → 200 trung:true, KHÔNG thêm hàng, KHÔNG cộng quota', async () => {
    const app = taoApp()
    const a = await postFile(app, pngBytes, 'image/png')
    expect(a.status).toBe(201)
    const { id } = (await a.json()) as { id: string }
    const b = await postFile(app, pngBytes, 'image/png', 'khác-tên.png')
    expect(b.status).toBe(200)
    expect(await b.json()).toEqual({ id, url: `/api/files/${id}`, name: 'ảnh.png', mime: 'image/png', size: pngBytes.byteLength, trung: true })
    expect(db.files).toHaveLength(1)
  })
  // Worker upload sprite TRƯỚC, `/xong` mới nối nó vào trang.
  // Nếu byte trùng một file mồ côi đã 29,9 ngày tuổi, `trung:true` trả lại
  // chính id đó — không bump `last_seen_at` thì tick GC chen vào giữa upload
  // và `/xong` sẽ xoá mất file worker vừa nhận.
  it('đường dedupe bump last_seen_at của file được trả lại; đường 201 thì không', async () => {
    const app = taoApp()
    expect((await postFile(app, pngBytes, 'image/png')).status).toBe(201)
    expect(db.daThay).toEqual([])
    const truoc = Date.now()
    const b = await postFile(app, pngBytes, 'image/png', 'khác-tên.png')
    const { id } = (await b.json()) as { id: string }
    expect(db.daThay).toHaveLength(1)
    expect(db.daThay[0].ids).toEqual([id])
    expect(db.daThay[0].luc.getTime()).toBeGreaterThanOrEqual(truoc)
  })
  it('cùng byte KHÁC owner → hàng riêng (không dedupe chéo tài khoản)', async () => {
    const app = taoApp()
    await postFile(app, pngBytes, 'image/png')
    const keyBob = (await createKeyDb(db.db, 'bob', 'test', new Date())).key
    const res = await postFile(app, pngBytes, 'image/png', 'x.png', { Authorization: `Bearer ${keyBob}` })
    expect(res.status).toBe(201)
    expect(db.files).toHaveLength(2)
  })
  it('tổng hệ thống chạm trần → quota-exceeded mang loai he_thong + mb để client dựng câu', async () => {
    db.files.push({ id: 'z', owner: 'ai-do', mime: 'image/png', name: 'z', size: MAX_HE_THONG_BYTES, data: pngBytes, sha256: null })
    const res = await postFile(taoApp(), pngBytes, 'image/png')
    expect(await res.json()).toMatchObject({ error: 'quota-exceeded', loai: 'he_thong', mb: 2 })
  })
  it('tổng hệ thống chạm trần → 413 quota-exceeded kể cả khi owner còn chỗ', async () => {
    db.files.push({ id: 'z', owner: 'ai-do', mime: 'image/png', name: 'z', size: MAX_HE_THONG_BYTES, data: pngBytes, sha256: null })
    const res = await postFile(taoApp(), pngBytes, 'image/png')
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ error: 'quota-exceeded', message: expect.stringContaining('system') })
  })
})

describe('POST /api/files?taskId= — sprite của worker về chủ task', () => {
  const postTask = (taskId: string) =>
    taoApp().request(`/api/files?name=s.png&taskId=${taskId}`, {
      method: 'POST',
      headers: { ...auth(), 'Content-Type': 'image/png' },
      body: pngBytes,
    })

  beforeEach(() => {
    db.roles.set('leo', 'admin')
    db.tasks.set('t1', { username: 'bob', trangThai: 'dang_chay' })
  })

  it('admin + task đang chạy của bob → 201, file thuộc bob', async () => {
    const res = await postTask('t1')
    expect(res.status).toBe(201)
    expect(db.files).toHaveLength(1)
    expect(db.files[0].owner).toBe('bob')
  })

  it('cùng byte hai lần → lần hai trung:true dưới bob, không thêm hàng', async () => {
    const a = (await (await postTask('t1')).json()) as { id: string }
    const res = await postTask('t1')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: a.id, trung: true })
    expect(db.files).toHaveLength(1)
    expect(db.files[0].owner).toBe('bob')
  })

  it('trần tệp của bob áp dụng (admin gọi vẫn không được lách)', async () => {
    db.roles.set('bob', 'user')
    db.files.push({
      id: 'x'.repeat(32), owner: 'bob', mime: 'application/octet-stream', name: 'to.bin',
      size: MAX_OWNER_BYTES - 3, data: new Uint8Array(0), sha256: null,
    })
    const res = await postTask('t1')
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ error: 'quota-exceeded' })
    expect(db.files).toHaveLength(1)
  })

  it('task đã xong → 400 invalid_body, KHÔNG lưu dưới admin', async () => {
    db.tasks.set('t2', { username: 'bob', trangThai: 'xong' })
    const res = await postTask('t2')
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_body' })
    expect(db.files).toHaveLength(0)
  })

  it('task bị job quét lật sang loi theo TTL → vẫn 201 dưới bob (/xong còn nhận task này)', async () => {
    db.tasks.set('t3', { username: 'bob', trangThai: 'loi', loi: LOI_QUET_TREO })
    const res = await postTask('t3')
    expect(res.status).toBe(201)
    expect(db.files[0].owner).toBe('bob')
  })

  it('task loi do worker tự báo → 400, KHÔNG lưu', async () => {
    db.tasks.set('t4', { username: 'bob', trangThai: 'loi', loi: 'hỏng' })
    const res = await postTask('t4')
    expect(res.status).toBe(400)
    expect(db.files).toHaveLength(0)
  })

  it('caller không phải admin → 400', async () => {
    db.roles.set('leo', 'user')
    const res = await postTask('t1')
    expect(res.status).toBe(400)
    expect(db.files).toHaveLength(0)
  })

  it('caller không có dòng người dùng → 400 (coi như không phải admin)', async () => {
    db.roles.delete('leo')
    const res = await postTask('t1')
    expect(res.status).toBe(400)
    expect(db.files).toHaveLength(0)
  })

  it('taskId lạ → 400', async () => {
    const res = await postTask('khong-co')
    expect(res.status).toBe(400)
    expect(db.files).toHaveLength(0)
  })

  it('taskId rỗng (?taskId=) → 400, không rơi về admin', async () => {
    const res = await postTask('')
    expect(res.status).toBe(400)
    expect(db.files).toHaveLength(0)
  })

  it('không có taskId → owner là người gọi', async () => {
    const res = await postFile(taoApp(), pngBytes, 'image/png')
    expect(res.status).toBe(201)
    expect(db.files[0].owner).toBe('leo')
  })
})

describe('GET /api/files/:id', () => {
  it('trả đúng bytes với Content-Type đã lọc, cache immutable, nosniff, inline — KHÔNG cần auth (capability URL)', async () => {
    const app = taoApp()
    const { url } = (await (await postFile(app, pngBytes, 'image/png')).json()) as { url: string }
    const res = await app.request(url) // không Authorization
    expect(res.status).toBe(200)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(pngBytes)
    expect(res.headers.get('Content-Type')).toContain('image/png')
    expect(res.headers.get('Cache-Control')).toContain('immutable')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('Content-Disposition')).toContain('inline')
  })

  it('file mime octet-stream → Content-Disposition attachment (không bao giờ render trong tab)', async () => {
    const app = taoApp()
    const { url } = (await (await postFile(app, pngBytes, 'text/html', 'trang.html')).json()) as { url: string }
    const res = await app.request(url)
    expect(res.headers.get('Content-Type')).toContain('application/octet-stream')
    expect(res.headers.get('Content-Disposition')).toContain('attachment')
  })

  it('id không tồn tại → 404', async () => {
    const res = await taoApp().request(`/api/files/${'a'.repeat(32)}`)
    expect(res.status).toBe(404)
  })
})

describe('GET /api/files?loai=audio', () => {
  it('không bearer → 401', async () => {
    expect((await taoApp().request('/api/files?loai=audio')).status).toBe(401)
  })
  it('loai thiếu hoặc lạ → 400 invalid_query', async () => {
    const app = taoApp()
    expect((await app.request('/api/files', { headers: auth() })).status).toBe(400)
    expect((await app.request('/api/files?loai=anh', { headers: auth() })).status).toBe(400)
  })
  it('chỉ audio của owner, kèm refs với tiêu đề trang, song và moCoi tính theo workspace (thùng rác = sống)', async () => {
    db.files.push(audio('f1', 'leo'), audio('f2', 'leo'), audio('f3', 'bob'), img('i1', 'leo'), audio('f4', 'leo'))
    db.refs.push({ fileId: 'f1', owner: 'leo', pageId: 'p1', videoId: 'v', giong: 'alloy' })
    db.refs.push({ fileId: 'f2', owner: 'leo', pageId: 'chet', videoId: 'v', giong: 'alloy' })
    db.refs.push({ fileId: 'f4', owner: 'leo', pageId: 'thung-rac', videoId: 'v', giong: 'alloy' })
    const res = await taoApp().request('/api/files?loai=audio', { headers: auth() })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { files: { id: string; moCoi: boolean; refs: unknown[] }[]; dung: unknown }
    expect(body.files.map((f) => [f.id, f.moCoi])).toEqual([['f1', false], ['f2', true], ['f4', false]])
    expect(body.files[0].refs).toEqual([{ pageId: 'p1', tieuDe: 'Trang p1', videoId: 'v', giong: 'alloy', song: true }])
    expect(body.files[1].refs).toEqual([{ pageId: 'chet', tieuDe: null, videoId: 'v', giong: 'alloy', song: false }])
    expect(body.dung).toEqual({ daDung: 12, tran: TRAN_TEP_MB * 1024 * 1024 })
  })
  // `moCoi` KHÔNG pha thời gian vào — một
  // sprite vừa tải lên mà chưa có ref sống vẫn là mồ côi ngay, vì kịch bản S10
  // đọc đúng nhãn này ngay sau khi lượt lồng tiếng thứ hai thay khối. Cửa sổ
  // ân hạn 2 h sống ở nút "Xoá tất cả mồ côi" (QuanLyAudioModal).
  it('audio chưa có ref nhưng vừa tải lên → vẫn moCoi:true (nhãn không phụ thuộc thời gian)', async () => {
    db.files.push({ ...audio('moi', 'leo'), createdAt: new Date(Date.now() - 5 * 60_000) })
    const res = await taoApp().request('/api/files?loai=audio', { headers: auth() })
    const body = (await res.json()) as { files: { id: string; moCoi: boolean }[] }
    expect(body.files.map((f) => [f.id, f.moCoi])).toEqual([['moi', true]])
  })

  it('owner chưa có workspace → mọi ref song:false, moCoi:true, vẫn 200', async () => {
    db.files.push(audio('f1', 'bob'))
    db.refs.push({ fileId: 'f1', owner: 'bob', pageId: 'p1', videoId: null, giong: null })
    const res = await taoApp().request('/api/files?loai=audio', { headers: await keyCua('bob') })
    const body = (await res.json()) as { files: { moCoi: boolean }[] }
    expect(body.files[0].moCoi).toBe(true)
  })
  it('admin thấy thêm dung.heThong với trần TRAN_TEP_MB_HE_THONG', async () => {
    db.role = 'admin'
    db.files.push(audio('z', 'ai-do'))
    const body = (await (await taoApp().request('/api/files?loai=audio', { headers: auth() })).json()) as { dung: { heThong?: unknown } }
    expect(body.dung.heThong).toEqual({ daDung: 3, tran: MAX_HE_THONG_BYTES })
  })
})

describe('DELETE /api/files', () => {
  it('DELETE /:id không bearer → 401 (GET /:id vẫn mở)', async () => {
    db.files.push(audio('f1', 'leo'))
    const app = taoApp()
    expect((await app.request('/api/files/f1', { method: 'DELETE' })).status).toBe(401)
    expect((await app.request('/api/files/f1')).status).toBe(200)
  })
  it('DELETE /:id của owner → 200 daXoa 1 + dung; refs biến mất', async () => {
    db.files.push(audio('f1', 'leo'), audio('f2', 'leo'))
    db.refs.push({ fileId: 'f1', owner: 'leo', pageId: 'p1', videoId: null, giong: null })
    const res = await taoApp().request('/api/files/f1', { method: 'DELETE', headers: auth() })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ daXoa: 1, dung: { daDung: 3, tran: TRAN_TEP_MB * 1024 * 1024 } })
    expect(db.files.map((f) => f.id)).toEqual(['f2'])
    expect(db.refs).toEqual([])
  })
  it('DELETE /:id của người khác hoặc không tồn tại → 404, không xoá gì', async () => {
    db.files.push(audio('f3', 'bob'))
    const app = taoApp()
    expect((await app.request('/api/files/f3', { method: 'DELETE', headers: auth() })).status).toBe(404)
    expect((await app.request('/api/files/nope', { method: 'DELETE', headers: auth() })).status).toBe(404)
    expect(db.files).toHaveLength(1)
  })
  it('DELETE body {ids} xoá nhiều; id lạ hoặc của người khác vào boQua', async () => {
    db.files.push(audio('f1', 'leo'), audio('f2', 'leo'), audio('f3', 'bob'))
    const res = await taoApp().request('/api/files', {
      method: 'DELETE', headers: { ...auth(), 'content-type': 'application/json' }, body: JSON.stringify({ ids: ['f1', 'f2', 'f3', 'x'] }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ daXoa: 2, boQua: ['f3', 'x'], dung: { daDung: 0, tran: TRAN_TEP_MB * 1024 * 1024 } })
    expect(db.files.map((f) => f.id)).toEqual(['f3'])
  })
  it('body không phải {ids: string[]}, rỗng, hoặc > 200 id → 400', async () => {
    const app = taoApp()
    const goi = (body: string) => app.request('/api/files', { method: 'DELETE', headers: { ...auth(), 'content-type': 'application/json' }, body })
    expect((await goi('nope')).status).toBe(400)
    expect((await goi(JSON.stringify({ ids: [] }))).status).toBe(400)
    expect((await goi(JSON.stringify({ ids: [1] }))).status).toBe(400)
    expect((await goi(JSON.stringify({ ids: Array.from({ length: 201 }, (_, i) => `f${i}`) }))).status).toBe(400)
  })
})
