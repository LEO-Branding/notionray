import { mkdtempSync, rmSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll } from 'vitest'
import * as Y from 'yjs'
import { Server } from '@hocuspocus/server'
import { taoExtensionsPersist } from './collab.js'
import { ensureDom } from './domGia.js'
import type { AgentDb, BoChuyenDoi } from './agentApi.js'
import type { TaskDb } from './agentTasks.js'
import { buildApp, type AppDeps } from './app.js'
import { loadConfig } from './config.js'
import { LOI_QUET_TREO_CHAP_NHAN, type AgentTask, type AgentTaskGon, type Db } from './db.js'
import { createKeyDb } from './keyAuth.js'
import { bamBang } from './bangHash.js'

// Sao chép TỪ agentApi.test.ts — trùng lặp CÓ CHỦ ĐÍCH: không refactor file
// test cũ, không tách helper chung.
export let chuyenDoi: BoChuyenDoi
beforeAll(async () => {
  ensureDom()
  // @ts-expect-error — import chéo server → app; xem khối comment dài ở
  // `contract.test.ts` (nodenext ⇄ bundler, thêm đuôi `.js` là kéo cả cây
  // import của app vào chương trình server).
  const mod = await import('../../src/agent/chuyenDoiHeadless')
  chuyenDoi = mod as unknown as BoChuyenDoi
})

const ssoGia = async (): Promise<never> => {
  throw new Error('test này không đi qua SSO')
}

/** Chép từ agentApi.test.ts — store dùng CHUNG cho Hocuspocus và fake Db. */
export function taoStore() {
  const docs = new Map<string, Uint8Array>()
  const mocs = new Map<string, Date>()
  let dongHo = 0
  return {
    docs,
    mocs,
    ghi(name: string, data: Uint8Array) {
      docs.set(name, data)
      mocs.set(name, new Date(++dongHo))
    },
  }
}
export type Store = ReturnType<typeof taoStore>

/** Task in-memory implement `TaskDb` — mô phỏng UPDATE điều kiện của Postgres
 *  thật (`nhanTask`/`doiTrangThaiTask` chỉ đổi khi đang ở đúng trạng thái
 *  NGUỒN mà lời gọi yêu cầu — cùng ngữ nghĩa `WHERE trang_thai = tu` của
 *  `db.ts`, chứ không chỉ khoá cứng 'dang_chay' như bản `ketThucTask` cũ). */
export function taoTaskStore() {
  const tasks = new Map<string, AgentTask & { username: string; claimedAt?: string; dungLaiTu?: string | null }>()
  // Mô phỏng bảng `files`: `/xong` long_tieng chỉ được ghi ref lên id có trong
  // tập này (khớp docstring `Db.locFileCuaOwner` trong db.ts — id phải tồn tại
  // VÀ thuộc owner). `refs` mô phỏng `file_refs`.
  const files = new Set<string>()
  const refs: { fileId: string; owner?: string; pageId: string; taskId: string | null; videoId: string | null; giong: string | null; bangHash?: string | null }[] = []
  // Đọc TẠI LƯỢT GỌI (không snapshot) — cùng khuôn cờ `hong` của `dungApp()`
  // (markdownNem/suaNoiDungNem/storeHong): test bật cờ SAU khi task đã
  // tạo/nhan để mô phỏng Postgres ném đúng lúc `/xong` gọi ghi/xoá refs.
  const loiRefs = { ghi: false, xoa: false, dongBo: false, hash: false, tra: false, loc: false, tam: false }
  // Runs inside `ghiKetQuaTam` before its compare: a test stores another post's
  // manifest here to lose the race the way two overlapping /tien-do posts do.
  const chenGhiTam: { truoc: ((id: string) => void) | null } = { truoc: null }
  const daThay: string[] = []
  // Mô phỏng bảng `giong_local`; `daHoiGiongLocal` ghi lại id đã tra để test
  // khẳng định giọng OpenAI không đụng tới bảng này.
  const giongLocal = new Set<string>(['local:giong-a', 'local:giong-b', 'local:giong-c', 'local:giong-d', 'local:giong-e', 'local:giong-f'])
  const daHoiGiongLocal: string[] = []
  const roles: Record<string, 'admin' | 'user'> = { alice: 'admin', bob: 'admin', carol: 'user', dave: 'user' }
  // `TaskDb` không có `layTasksTheoTrang` (route dùng nó là `/api/ai/tasks`,
  // không phải nhóm route `/api/agent/tasks` mà các `agentTasks.*.test.ts` test) — nhưng
  // `fakeDb` bên dưới spread `taskDb` vào `db` rồi ép `as unknown as Db`, mà
  // `Db` CÓ đòi method này. Nới kiểu tường minh ở đây thay vì để object
  // literal bị tsc excess-property check chặn khi gán thêm method lạ vào một
  // biến khai kiểu `TaskDb`.
  const taskDb: TaskDb & { layTasksTheoTrang: Db['layTasksTheoTrang']; demTaskWorker24h: Db['demTaskWorker24h'] } = {
    async taoTask(t) {
      const trangThai = t.trangThai ?? 'cho'
      tasks.set(t.id, {
        id: t.id, loai: t.loai, pageId: t.pageId, prompt: t.prompt,
        trangThai, loi: null, createdAt: new Date().toISOString(),
        username: t.username, duLieu: t.duLieu ?? null, bangHash: t.bangHash ?? null, ketQuaTam: null,
        dungLaiTu: t.dungLaiTu ?? null,
        ...(trangThai === 'dang_chay' ? { claimedAt: new Date().toISOString() } : {}),
      })
    },
    async layTasksCho(username) {
      return [...tasks.values()].filter((t) => t.username === username && t.trangThai === 'cho')
    },
    async layTasksChoMoiChu() {
      return [...tasks.values()].filter((t) => t.trangThai === 'cho')
    },
    async layChuTask(id) {
      const t = tasks.get(id)
      return t === undefined ? null : { username: t.username, trangThai: t.trangThai }
    },
    async layTasksTheoTrang(username, pageId): Promise<AgentTaskGon[]> {
      return [...tasks.values()]
        .filter((t) => t.username === username && t.pageId === pageId)
        .map((t): AgentTaskGon => {
          // `layTasksTheoTrang` KHÔNG trả `prompt` — bỏ tường minh
          // cả `prompt` lẫn hai trường chỉ có ở store in-memory này.
          const { prompt: _prompt, username: _username, claimedAt: _claimedAt, duLieu: _d, bangHash: _h, dungLaiTu: _n, ketQuaTam: _k, ...gon } = t
          void _k
          void _prompt
          void _username
          void _claimedAt
          void _d
          void _h
          void _n
          return gon
        })
    },
    async layTask(username, id) {
      const t = tasks.get(id)
      return t !== undefined && t.username === username ? t : null
    },
    async nhanTask(username, id) {
      const t = tasks.get(id)
      if (t === undefined || t.username !== username || t.trangThai !== 'cho') return false
      t.trangThai = 'dang_chay'
      t.claimedAt = new Date().toISOString()
      return true
    },
    async doiTrangThaiTask(username, id, chuyen) {
      const t = tasks.get(id)
      if (t === undefined || t.username !== username || t.trangThai !== chuyen.tu) return false
      if (chuyen.tu === 'loi' && t.loi !== chuyen.loiHienTai) return false
      // Gán cả cụm thay vì từng field: `AgentTask` là union theo `trangThai`
      // nên `t.trangThai = …` rời rạc sẽ để hàng ở trạng thái lai (đã 'loi'
      // nhưng `loi` còn null) — đúng thứ union sinh ra để chặn.
      Object.assign(t, chuyen.den === 'loi'
        ? { trangThai: 'loi' as const, loi: chuyen.loi, ketQuaTam: null }
        : { trangThai: chuyen.den, loi: null, ketQuaTam: null })
      return true
    },
    async ghiKetQuaTam(username, id, manifest, cu) {
      if (loiRefs.tam) throw new Error('Postgres chết lúc ghi ket_qua_tam')
      const chen = chenGhiTam.truoc
      chenGhiTam.truoc = null
      chen?.(id)
      const t = tasks.get(id)
      if (t === undefined || t.username !== username || t.trangThai !== 'dang_chay' || t.loai !== 'long_tieng') return false
      if (!isDeepStrictEqual(t.ketQuaTam, cu)) return false
      t.ketQuaTam = manifest
      return true
    },
    async locFileCuaOwner(_owner, ids) {
      if (loiRefs.loc) throw new Error('Postgres chết lúc lọc file của owner')
      return ids.filter((id) => files.has(id))
    },
    // `ON CONFLICT (file_id, page_id) DO NOTHING` của `Db.ghiFileRefs` thật:
    // hàng đã có giữ nguyên `taskId` để rollback của task khác không xoá nhầm.
    async ghiFileRefs(moi) {
      if (loiRefs.ghi) throw new Error('Postgres chết lúc ghi file_refs')
      for (const r of moi) {
        if (!files.has(r.fileId)) continue
        if (refs.some((x) => x.fileId === r.fileId && x.pageId === r.pageId)) continue
        refs.push({ fileId: r.fileId, owner: r.owner, pageId: r.pageId, taskId: r.taskId, videoId: r.videoId, giong: r.giong })
      }
    },
    async xoaFileRefsTheoTask(taskId) {
      if (loiRefs.xoa) throw new Error('Postgres chết lúc xoá file_refs')
      for (let i = refs.length - 1; i >= 0; i--) if (refs[i].taskId === taskId) refs.splice(i, 1)
    },
    // Mô phỏng `Db.dongBoFileRefsCuaTrang` thật (db.ts): xoá ref thừa của
    // ĐÚNG trang này, chèn ref thiếu (chỉ file còn tồn tại) kiểu `ON CONFLICT
    // DO NOTHING` — không đụng ref đã có (giữ nguyên `taskId` cũ, /xong vừa
    // ghi trước đó). Hàng `refs` mang `owner` nhưng chỉ hai hàm kho lồng tiếng
    // lọc theo nó; ở đây chỉ lọc theo `pageId` vì mọi test /xong chỉ
    // dùng alice, cùng cách `ghiFileRefs`/`xoaFileRefsTheoTask` ở trên.
    async dongBoFileRefsCuaTrang(_owner, pageId, moi) {
      if (loiRefs.dongBo) throw new Error('Postgres chết lúc đồng bộ file_refs')
      for (let i = refs.length - 1; i >= 0; i--) {
        if (refs[i].pageId === pageId && !moi.some((r) => r.fileId === refs[i].fileId)) refs.splice(i, 1)
      }
      for (const r of moi) {
        if (!files.has(r.fileId)) continue
        if (refs.some((x) => x.fileId === r.fileId && x.pageId === pageId)) continue
        refs.push({ fileId: r.fileId, owner: r.owner, pageId, taskId: r.taskId, videoId: r.videoId, giong: r.giong })
      }
    },
    // `Db.timNguonDubtrack`: insertion order of `refs` stands in for `created_at`.
    async timNguonDubtrack(owner, videoId, giong, bangHash, truPageId) {
      if (loiRefs.tra) throw new Error('Postgres chết lúc tra kho lồng tiếng')
      const theoTrang = new Map<string, { fileIds: string[]; moi: number }>()
      refs.forEach((r, i) => {
        if (r.owner !== owner || r.videoId !== videoId || r.giong !== giong || r.bangHash !== bangHash || r.pageId === truPageId || !files.has(r.fileId)) return
        const g = theoTrang.get(r.pageId) ?? { fileIds: [], moi: -1 }
        g.fileIds.push(r.fileId)
        g.moi = i
        theoTrang.set(r.pageId, g)
      })
      return [...theoTrang.entries()].sort((a, b) => b[1].moi - a[1].moi).slice(0, 3)
        .map(([pageId, g]) => ({ pageId, fileIds: [...g.fileIds].sort() }))
    },
    async datBangHashChoRefs(owner, pageId, fileIds, bangHash) {
      if (loiRefs.hash) throw new Error('Postgres chết lúc ghi bang_hash')
      for (const r of refs) if (r.owner === owner && r.pageId === pageId && fileIds.includes(r.fileId)) r.bangHash = bangHash
    },
    async danhDauDaThay(fileIds) {
      daThay.push(...fileIds)
    },
    async coGiongLocal(id) {
      daHoiGiongLocal.push(id)
      return giongLocal.has(id)
    },
    // `chiAdmin` chặn `/api/agent/*` cho user thường; alice/bob là admin để các
    // test route task không dính 403 không liên quan, carol là user thường.
    async docNguoiDung(id) {
      const role = roles[id]
      return role === undefined ? null : { id, email: '', role, taoLuc: new Date(), dangNhapCuoi: new Date() }
    },
    // Same filter as `Db.demTaskWorker24h`: only long_tieng, minus reused rows (`dungLaiTu`) and failures /xong cannot revive.
    // Count + insert run with no await in between, which stands in for the advisory lock of `Db.taoTaskTrongTranNgay`.
    async taoTaskTrongTranNgay(t, gioiHan) {
      if (await this.demTaskWorker24h(t.username) >= gioiHan) return false
      await this.taoTask(t)
      return true
    },
    async demTaskWorker24h(username) {
      const tu = Date.now() - 24 * 60 * 60_000
      return [...tasks.values()].filter((t) => t.username === username && t.loai === 'long_tieng'
        && (t.dungLaiTu ?? null) === null && new Date(t.createdAt).getTime() > tu
        && (t.trangThai !== 'loi' || LOI_QUET_TREO_CHAP_NHAN.includes(t.loi ?? ''))).length
    },
  }
  // Mô phỏng in-memory của `Db.quetTaskTreo` (db.ts) — cùng ngữ nghĩa hai
  // nhóm độc lập (xem docstring ở đó), dùng `createdAt`/`claimedAt` đã có sẵn
  // trên hàng thay vì `now() - make_interval(...)` của Postgres thật.
  async function quetTaskTreo(phutDangChay: number, phutCho: number): Promise<number> {
    const now = Date.now()
    let dem = 0
    for (const t of tasks.values()) {
      if (t.trangThai === 'dang_chay' && t.claimedAt !== undefined
        && now - new Date(t.claimedAt).getTime() > phutDangChay * 60_000) {
        Object.assign(t, { trangThai: 'loi' as const, loi: 'Worker không phản hồi' })
        dem++
      } else if (t.trangThai === 'cho' && now - new Date(t.createdAt).getTime() > phutCho * 60_000) {
        Object.assign(t, { trangThai: 'loi' as const, loi: 'Chưa có worker nhận việc' })
        dem++
      }
    }
    return dem
  }
  return { tasks, taskDb, quetTaskTreo, files, refs, loiRefs, chenGhiTam, daThay, giongLocal, daHoiGiongLocal, roles }
}

/** Chép từ agentApi.test.ts, MỞ RỘNG thêm method `TaskDb`: `buildApp` (đường
 *  production thật, `app.ts`) tự đăng ký `registerTaskRoutes(app, { agent,
 *  taskDb: db })` bằng đúng `db` này — fake phải mang cả hai bề mặt thì mới đi
 *  đúng đường thật, không tự đăng ký route task riêng ở test này. */
export function fakeDb(store: Store, taskDb: TaskDb) {
  const keys: { username: string; hash: string }[] = []
  const db = {
    async hasApiKey(u: string, h: string) {
      return keys.some((k) => k.username === u && k.hash === h)
    },
    async insertApiKey(u: string, _id: string, h: string) {
      keys.push({ username: u, hash: h })
    },
    async fetchDocument(name: string) {
      return store.docs.get(name) ?? null
    },
    async fetchDocumentUpdatedAt(name: string) {
      return store.mocs.get(name) ?? null
    },
    async fetchDocumentsUpdatedAt(names: string[]) {
      const ra = new Map<string, Date>()
      for (const n of names) {
        const moc = store.mocs.get(n)
        if (moc !== undefined) ra.set(n, moc)
      }
      return ra
    },
    async storeDocument(name: string, data: Uint8Array) {
      store.ghi(name, data)
    },
    async ping() {
      return true
    },
    async docGiongLocal() {
      return []
    },
    ...taskDb,
  }
  // `as unknown as Db` bên dưới là cần thiết (`Db` có hàng chục method fake
  // không cần), nhưng nó cũng che việc fake THIẾU method mà route agent gọi —
  // Gán tường minh vào `AgentDb` để bề mặt agent (gồm `fetchDocumentsUpdatedAt`)
  // được tsc đối chiếu, không qua cast.
  const agentDb: AgentDb = db
  void agentDb
  return { db: db as unknown as Db }
}

export interface HongTuyChon {
  storeHong?: boolean
  /** `suaNoiDungUpdate` ném — khe "gốc fragment không phải blockGroup" đã biết
   *  (xem `src/agent/chuyenDoiHeadless.ts`). Khác `storeHong`: lỗi này NÉM ra
   *  khỏi `ghiDoc` thay vì làm nó trả `false` sạch. */
  suaNoiDungNem?: boolean
  /** `markdownToBlocks` ném — parser markdown của BlockNote gặp đầu vào bệnh hoạn. */
  markdownNem?: boolean
  /** `taoTrangUpdate` ném — the child page meta write of /xong viet_bai fails. */
  taoTrangNem?: boolean
  /** `suaMetaUpdate` ném — the title/SEO write of /xong viet_bai fails. */
  suaMetaNem?: boolean
  /** Runs inside `taoTrangUpdate` (the child page write of /xong viet_bai), i.e. after the
   *  page snapshot and before the replace — simulates the user editing the page meanwhile. */
  trongTaoTrang?: () => void
  /** Runs at each `suaNoiDungUpdate` call, before the real one; may throw to fail that call only. */
  trongSuaNoiDung?: (cheDo: 'append' | 'replace') => void
}

/** Chép từ agentApi.test.ts. */
export function taoCollab(store: Store, hong: HongTuyChon = {}) {
  return new Server({
    extensions: taoExtensionsPersist({
      fetch: async (documentName) => store.docs.get(documentName) ?? null,
      store: (documentName, state) => {
        if (hong.storeHong === true) throw new Error('Postgres chết lúc store')
        store.ghi(documentName, state)
      },
    }),
  })
}

let dir: string
let collabServer: Server | null = null

/** Every describe's afterEach: importers cannot reassign the `dir`/`collabServer` bindings above. */
export async function donDungApp(): Promise<void> {
  await collabServer?.destroy()
  collabServer = null
  rmSync(dir, { recursive: true, force: true })
}

/** Chép khuôn `dungApp()` của agentApi.test.ts — route task được `buildApp`
 *  tự đăng ký (xem `fakeDb` ở trên), không đăng ký thêm ở đây. */
export async function dungApp(
  hong: HongTuyChon = {},
  taskWebhook: AppDeps['taskWebhook'] = null,
  tuyChon: { dubbing?: boolean; dubbingMoChoUser?: boolean; longTiengNgay?: number; oembedFetch?: typeof fetch } = {},
) {
  dir = mkdtempSync(join(tmpdir(), 'nt-agent-tasks-'))
  const store = taoStore()
  const { tasks, taskDb, quetTaskTreo, files, refs, loiRefs, chenGhiTam, daThay, giongLocal, daHoiGiongLocal, roles } = taoTaskStore()
  const { db } = fakeDb(store, taskDb)
  const config = loadConfig({
    BASE_URL: 'https://notes.example.com',
    DATA_DIR: dir,
    DATABASE_URL: 'postgres://unused',
    PUBLIC_SHELL_PATH: './public.html',
    // Default on: the dubbing routes and tasks are what most suites exercise.
    ...(tuyChon.dubbing === false ? {} : { NOTIONRAY_DUBBING: '1' }),
    ...(tuyChon.dubbingMoChoUser === true ? { DUBBING_MO_CHO_USER: '1' } : {}),
    ...(tuyChon.longTiengNgay === undefined ? {} : { TRAN_LONG_TIENG_NGAY_MOI_USER: String(tuyChon.longTiengNgay) }),
  })
  const server = taoCollab(store, hong)
  collabServer = server
  const agent = {
    collab: server.hocuspocus,
    db,
    // Bọc theo cờ `hong` để mô phỏng hai đường NÉM của bundle chuyển đổi —
    // đọc cờ tại mỗi lượt gọi (không snapshot) nên test bật được cờ SAU khi
    // task đã tạo/nhan, cùng khuôn `storeHong`.
    layChuyenDoi: (): BoChuyenDoi => ({
      ...chuyenDoi,
      markdownToBlocks: (markdown) => {
        if (hong.markdownNem === true) throw new Error('parser markdown gãy')
        return chuyenDoi.markdownToBlocks(markdown)
      },
      suaNoiDungUpdate: (hienTai, blocks, cheDo) => {
        if (hong.suaNoiDungNem === true) throw new Error('fragment gốc không phải blockGroup')
        hong.trongSuaNoiDung?.(cheDo)
        return chuyenDoi.suaNoiDungUpdate(hienTai, blocks, cheDo)
      },
      taoTrangUpdate: (hienTai, meta) => {
        if (hong.taoTrangNem === true) throw new Error('workspace doc gãy')
        hong.trongTaoTrang?.()
        return chuyenDoi.taoTrangUpdate(hienTai, meta)
      },
      suaMetaUpdate: (hienTai, id, thayDoi) => {
        if (hong.suaMetaNem === true) throw new Error('workspace doc gãy')
        return chuyenDoi.suaMetaUpdate(hienTai, id, thayDoi)
      },
    }),
    // Fixture này luôn có bundle sống (layChuyenDoi không bao giờ
    // null), nên không có lý do bundle nào để báo.
    layLyDoBundle: () => null,
  }
  const app = buildApp({ db, config, xacMinhDangNhap: ssoGia, agent, telegram: null, taskWebhook, oembedFetch: tuyChon.oembedFetch })
  const aliceKey = (await createKeyDb(db, 'alice', 'test', new Date())).key
  const bobKey = (await createKeyDb(db, 'bob', 'test', new Date())).key
  const carolKey = (await createKeyDb(db, 'carol', 'test', new Date())).key
  const daveKey = (await createKeyDb(db, 'dave', 'test', new Date())).key
  return {
    roles,
    taskDb,
    agent,
    config,
    coKeyCarol: { Authorization: `Bearer ${carolKey}` },
    coKeyDave: { Authorization: `Bearer ${daveKey}` },
    app,
    // `tasks`/`files`/`refs` gộp vào `store` để test long_tieng đọc/khẳng định
    // qua một fixture duy nhất (`store.tasks`/`store.files`/`store.refs`),
    // cạnh `docs`/`mocs` vốn có — `tasks` riêng bên dưới giữ nguyên cho hai
    // describe khác đã destructure nó tách biệt.
    store: Object.assign(store, { files, refs, tasks, loiRefs, chenGhiTam, daThay, giongLocal, daHoiGiongLocal }),
    tasks,
    quetTaskTreo,
    hocuspocus: server.hocuspocus,
    coKeyAlice: { Authorization: `Bearer ${aliceKey}` },
    coKeyBob: { Authorization: `Bearer ${bobKey}` },
  }
}

export async function taoTrang(
  app: Awaited<ReturnType<typeof dungApp>>['app'],
  coKeyAlice: Record<string, string>,
  markdown = 'Nội dung mồi',
): Promise<string> {
  const res = await app.request('/api/agent/pages', {
    method: 'POST', headers: { ...coKeyAlice, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Trang', markdown }),
  })
  return (await res.json()).id as string
}

/** Soft-xoá một trang ĐÃ TỒN TẠI thẳng qua direct connection — `taoTrangUpdate`
 *  là UPSERT theo id (`upsertPageMeta`, src/collab/workspace.ts), gọi lại với
 *  cùng `id` và `deletedAt` set là đủ để `danhSachSong` không còn thấy trang
 *  này, không cần route xoá nào (agent API không có route xoá trang). */
export async function xoaTrangMem(
  hocuspocus: Server['hocuspocus'], user: string, id: string,
): Promise<void> {
  const conn = await hocuspocus.openDirectConnection(`${user}/workspace`)
  await conn.transact((d) => {
    Y.applyUpdate(d, chuyenDoi.taoTrangUpdate(Y.encodeStateAsUpdate(d), {
      id, title: 'Trang', order: 0, createdAt: new Date().toISOString(),
      deletedAt: new Date().toISOString(),
    }))
  })
  await conn.disconnect()
}

/** Shared dub store: a page with a youtube block and its subtitle table. */
export const VID = 'dQw4w9WgXcQ'
export const HANG_DUB = ['| 00:00.0–00:04.2 | Hello | Xin chào |', '| 00:04.2–00:06.0 | Bye | Tạm biệt |']
export const trangBang = (hang: string[], them = '') => [
  '```youtube', JSON.stringify({ url: `https://youtu.be/${VID}`, videoId: VID }), '```', '',
  '| Thời gian | Gốc | Tiếng Việt |', '| --- | --- | --- |', ...hang, '', them,
].join('\n')
export const trangDub = (viet = 'Xin chào', them = '') => trangBang([`| 00:00.0–00:04.2 | Hello | ${viet} |`, HANG_DUB[1]], them)
export const hashCua = (viet = 'Xin chào') => bamBang([
  { batDauMs: 0, ketThucMs: 4200, goc: 'Hello', viet }, { batDauMs: 4200, ketThucMs: 6000, goc: 'Bye', viet: 'Tạm biệt' },
])
/** A `long_tieng` result whose single segment may carry `batDauMs`. */
/** `phienBan` defaults to the current pipeline (3) so reuse tests see a reusable dub; `null` = absent (old pipeline). */
export const manifestDub = (ids: string[], giong = 'alloy', batDauMs?: number, phienBan: number | null = 3) => '## Lồng tiếng\n\n```dubtrack\n' + JSON.stringify({
  videoId: VID, giong, taoLuc: '2026-09-21T00:00:00.000Z', ...(phienBan === null ? {} : { phienBan }),
  files: ids.map((id) => ({ id, url: '/api/files/' + id, ms: 1000 })),
  segments: [{ i: 0, file: 0, offset: 0, dur: 1000, playStart: 0, playDur: 1000, ...(batDauMs === undefined ? {} : { batDauMs }) }],
}) + '\n```\n'
